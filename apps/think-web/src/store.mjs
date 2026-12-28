import { DatabaseSync } from 'node:sqlite';
import { randomBytes, randomUUID, createHash, scryptSync, timingSafeEqual } from 'node:crypto';
import { mkdirSync } from 'node:fs';
import { dirname } from 'node:path';

export const digest = value => createHash('sha256').update(value).digest('hex');
const token = () => randomBytes(32).toString('base64url');
const now = () => new Date().toISOString();
const passwordHash = (password, salt = randomBytes(16).toString('hex')) => {
  return salt + ':' + scryptSync(password, salt, 64).toString('hex');
};
const checkPassword = (password, stored) => {
  const salt = stored.split(':')[0];
  return timingSafeEqual(Buffer.from(passwordHash(password, salt)), Buffer.from(stored));
};
export class Store {
  constructor(path) {
    if (path !== ':memory:') mkdirSync(dirname(path), {recursive:true,mode:0o700});
    this.db = new DatabaseSync(path);
    this.db.exec(`
      PRAGMA foreign_keys=ON;
      PRAGMA journal_mode=WAL;
      PRAGMA busy_timeout=5000;
      CREATE TABLE IF NOT EXISTS users(id TEXT PRIMARY KEY,email TEXT NOT NULL UNIQUE,password_hash TEXT NOT NULL,analytics_enabled INTEGER NOT NULL DEFAULT 0,created_at TEXT NOT NULL);
      CREATE TABLE IF NOT EXISTS tokens(hash TEXT PRIMARY KEY,user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,kind TEXT NOT NULL CHECK(kind IN ('session','personal')),expires_at INTEGER NOT NULL,created_at TEXT NOT NULL);
      CREATE TABLE IF NOT EXISTS sessions(id TEXT PRIMARY KEY,user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,title TEXT NOT NULL,created_at TEXT NOT NULL,updated_at TEXT NOT NULL);
      CREATE TABLE IF NOT EXISTS messages(id TEXT PRIMARY KEY,session_id TEXT NOT NULL REFERENCES sessions(id) ON DELETE CASCADE,role TEXT NOT NULL,content TEXT NOT NULL,mode TEXT,created_at TEXT NOT NULL);
      CREATE TABLE IF NOT EXISTS events(id TEXT PRIMARY KEY,user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,session_id TEXT NOT NULL REFERENCES sessions(id) ON DELETE CASCADE,kind TEXT NOT NULL,topic TEXT,correct INTEGER,assistance TEXT,created_at TEXT NOT NULL);
      CREATE INDEX IF NOT EXISTS session_user ON sessions(user_id,updated_at);
      CREATE INDEX IF NOT EXISTS message_session ON messages(session_id,created_at);
      CREATE INDEX IF NOT EXISTS event_user ON events(user_id,created_at);
      CREATE INDEX IF NOT EXISTS token_user ON tokens(user_id,kind);
      CREATE TABLE IF NOT EXISTS model_quota(day TEXT NOT NULL,subject TEXT NOT NULL,used INTEGER NOT NULL,PRIMARY KEY(day,subject));
    `);
  }
  user(row) { return row ? {id:row.id,email:row.email,analyticsEnabled:!!row.analytics_enabled} : null; }
  register(email,password) {
    const id=randomUUID();
    this.db.prepare('INSERT INTO users(id,email,password_hash,created_at) VALUES(?,?,?,?)').run(id,email,passwordHash(password),now());
    return this.byId(id);
  }
  byId(id) { return this.user(this.db.prepare('SELECT * FROM users WHERE id=?').get(id)); }
  login(email,password) {
    const r=this.db.prepare('SELECT * FROM users WHERE email=?').get(email);
    // Hash even when the user does not exist to reduce account enumeration by timing.
    const valid=checkPassword(password,r?.password_hash ?? '00000000000000000000000000000000:'+'0'.repeat(128));
    return valid && r ? this.user(r) : null;
  }
  createToken(userId,kind='session') {
    const value=token(),expires=Date.now()+(kind==='session'?7:30)*86400000;
    this.db.prepare('INSERT INTO tokens VALUES(?,?,?,?,?)').run(digest(value),userId,kind,expires,now());
    return value;
  }
  authenticate(value,kind) {
    if(!value || value.length>128) return null;
    const r=this.db.prepare('SELECT u.*,t.kind FROM tokens t JOIN users u ON t.user_id=u.id WHERE t.hash=? AND t.expires_at>? AND t.kind=?').get(digest(value),Date.now(),kind);
    return this.user(r);
  }
  revoke(value) { if(value) this.db.prepare('DELETE FROM tokens WHERE hash=?').run(digest(value)); }
  revokePersonal(id) { this.db.prepare("DELETE FROM tokens WHERE user_id=? AND kind='personal'").run(id); }
  deleteUser(id,password) {
    const r=this.db.prepare('SELECT password_hash FROM users WHERE id=?').get(id);
    if(!r || !checkPassword(password,r.password_hash)) return false;
    this.db.exec('BEGIN IMMEDIATE');
    try {
      this.db.prepare('DELETE FROM model_quota WHERE subject=?').run(id);
      this.db.prepare('DELETE FROM users WHERE id=?').run(id);
      this.db.exec('COMMIT'); return true;
    }catch(e){this.db.exec('ROLLBACK');throw e}
  }
  consumeModelQuota(id,perUser,global) {
    const day=now().slice(0,10);
    this.db.exec('BEGIN IMMEDIATE');
    try {
      const read=subject=>this.db.prepare('SELECT used FROM model_quota WHERE day=? AND subject=?').get(day,subject)?.used??0;
      if(read(id)>=perUser||read('global')>=global){this.db.exec('COMMIT');return false}
      for(const subject of [id,'global'])this.db.prepare('INSERT INTO model_quota(day,subject,used) VALUES(?,?,1) ON CONFLICT(day,subject) DO UPDATE SET used=used+1').run(day,subject);
      this.db.prepare("DELETE FROM model_quota WHERE day < date('now','-7 days')").run();
      this.db.exec('COMMIT');return true;
    }catch(e){this.db.exec('ROLLBACK');throw e}
  }
  entitlement(email,enabled) { return this.db.prepare('UPDATE users SET analytics_enabled=? WHERE email=?').run(enabled?1:0,email).changes; }
  session(row) { return row?{id:row.id,title:row.title,createdAt:row.created_at,updatedAt:row.updated_at}:null; }
  sessions(userId) { return this.db.prepare('SELECT * FROM sessions WHERE user_id=? ORDER BY updated_at DESC LIMIT 200').all(userId).map(r=>this.session(r)); }
  getSession(userId,id) { return this.session(this.db.prepare('SELECT * FROM sessions WHERE id=? AND user_id=?').get(id,userId)); }
  createSession(userId,title) {
    const id=randomUUID(),t=now();
    this.db.prepare('INSERT INTO sessions VALUES(?,?,?,?,?)').run(id,userId,title,t,t);
    return this.getSession(userId,id);
  }
  messages(id,limit=500) {
    return this.db.prepare('SELECT * FROM (SELECT rowid,* FROM messages WHERE session_id=? ORDER BY rowid DESC LIMIT ?) ORDER BY rowid').all(id,limit).map(r=>({id:r.id,role:r.role,content:r.content,mode:r.mode,createdAt:r.created_at}));
  }
  event(userId,id,kind,{topic=null,correct=null,assistance=null}={}) {
    this.db.prepare('INSERT INTO events VALUES(?,?,?,?,?,?,?,?)').run(randomUUID(),userId,id,kind,topic,correct,assistance,now());
  }
  addExchange(userId,id,text,response,mode,topic) {
    const t=now(),outId=randomUUID();
    this.db.exec('BEGIN IMMEDIATE');
    try {
      this.db.prepare('INSERT INTO messages VALUES(?,?,?,?,?,?)').run(randomUUID(),id,'user',text,null,t);
      this.db.prepare('INSERT INTO messages VALUES(?,?,?,?,?,?)').run(outId,id,'assistant',response,mode,t);
      this.event(userId,id,mode,{topic});
      this.db.prepare('UPDATE sessions SET updated_at=? WHERE id=? AND user_id=?').run(t,id,userId);
      this.db.exec('COMMIT');
      return {id:outId,role:'assistant',content:response,mode,createdAt:t};
    } catch(e) { this.db.exec('ROLLBACK'); throw e; }
  }
  attempt(userId,id,topic,correct) {
    // Outcomes are self-reported, not verified by test cases. One completed outcome per session.
    this.db.exec('BEGIN IMMEDIATE');
    try {
      const prior=this.db.prepare("SELECT kind FROM events WHERE session_id=? ORDER BY rowid").all(id).map(e=>e.kind);
      const assistance=prior.includes('solution')?'solution':prior.includes('hint')||prior.includes('guide')?'guided':'independent';
      const already=this.db.prepare("SELECT id FROM events WHERE session_id=? AND kind='attempt' AND correct=1").get(id);
      if (already && correct) { this.db.exec('COMMIT'); return {recorded:false,assistance,verified:false}; }
      this.event(userId,id,'attempt',{topic,correct:correct?1:0,assistance});
      this.db.exec('COMMIT');return {recorded:true,assistance,verified:false};
    } catch(e) { this.db.exec('ROLLBACK');throw e; }
  }
  analytics(userId,premium) {
    const ev=this.db.prepare('SELECT * FROM events WHERE user_id=? ORDER BY created_at').all(userId);
    const count=k=>ev.filter(x=>x.kind===k).length;
    const attempts=ev.filter(x=>x.kind==='attempt');
    const solves=attempts.filter(x=>x.correct===1);
    const independent=solves.filter(x=>x.assistance==='independent').length;
    const basic={sessions:Number(this.db.prepare('SELECT count(*) n FROM sessions WHERE user_id=?').get(userId).n),questions:count('guide')+count('hint')+count('solution'),hints:count('hint'),solutions:count('solution'),independentSolves:independent,assistedSolves:solves.length-independent,attempts:attempts.length};
    if(!premium)return {basic,premium:null};
    const byTopic=Object.create(null);
    const weekly={};
    const since=new Date(Date.now()-6*86400000).toISOString().slice(0,10);
    let activeMs=0,prev=null;
    for(const e of ev) {
      if(e.topic) {
        const t=byTopic[e.topic]??(byTopic[e.topic]={attempts:0,solved:0,hints:0,solutions:0});
        if(e.kind==='attempt'){t.attempts++;t.solved+=Number(e.correct===1)}
        if(e.kind==='hint')t.hints++;
        if(e.kind==='solution')t.solutions++;
      }
      const day=e.created_at.slice(0,10);
      if(day>=since) weekly[day]=(weekly[day]??0)+1;
      // Conservative engagement proxy: only intervals between events in same session, capped at 2 min.
      if(prev?.session_id===e.session_id)activeMs+=Math.min(120000,Math.max(0,Date.parse(e.created_at)-Date.parse(prev.created_at)));
      prev=e;
    }
    const distinctProblems=new Set(attempts.map(a=>a.session_id)).size;
    return {basic,premium:{byTopic:Object.entries(byTopic).map(([topic,v])=>({topic,...v})),weekly:Object.entries(weekly).map(([date,count])=>({date,count})),independentRate:distinctProblems?Math.round(independent/distinctProblems*100):null,activeMinutes:Math.round(activeMs/60000),measurement:'Self-reported outcomes; active time is estimated from engagement intervals, not measured study hours.'}};
  }
  export(id) {
    return {user:this.byId(id),sessions:this.db.prepare('SELECT * FROM sessions WHERE user_id=?').all(id).map(r=>({...this.session(r),messages:this.messages(r.id,1000000)})),events:this.db.prepare('SELECT id,session_id,kind,topic,correct,assistance,created_at FROM events WHERE user_id=?').all(id)};
  }
  close(){this.db.close()}
}
