import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {Store} from '../src/store.mjs';
import {chooseMode,providerFromEnv} from '../src/mentor.mjs';
import {handleMcp,callTool,tools} from '../src/mcp.mjs';
import {createThinkServer} from '../src/index.mjs';

test('Learning-first policy and explicit override',()=>{
 const history=[{role:'assistant',content:'Try a map.'}];
 assert.equal(chooseMode('ask','Give me the full code',[]),'guide');
 assert.equal(chooseMode('ask','Give me the full code',history),'solution');
 assert.equal(chooseMode('ask','Give me the code',history),'solution');
 assert.equal(chooseMode('hint','Help',history),'hint');
 assert.equal(chooseMode('solution','Please',[]),'solution');
 assert.equal(chooseMode('ask','What does recursion mean?',[]),'guide');
});

test('persistence, own-record access, token scope, quotas, entitlement and deletion',()=>{
 const dir=mkdtempSync(join(tmpdir(),'think-test-'));
 const db=join(dir,'data.sqlite');
 let s=new Store(db);
 try {
  const a=s.register('a@example.com','safe-password-01');
  const b=s.register('b@example.com','safe-password-02');
  assert.equal(s.login(a.email,'wrong-password'),null);
  assert.equal(s.login(a.email,'safe-password-01').id,a.id);
  const sessionToken=s.createToken(a.id);
  const personal=s.createToken(a.id,'personal');
  assert.equal(s.authenticate(personal,'session'),null);
  assert.equal(s.authenticate(personal,'personal').id,a.id);
  assert.equal(s.authenticate(sessionToken,'session').id,a.id);
  const one=s.createSession(a.id,'Arrays');
  const two=s.createSession(a.id,'Hashing');
  assert.equal(s.getSession(b.id,one.id),null);
  s.attempt(a.id,one.id,'Arrays',false);
  s.attempt(a.id,one.id,'Arrays',true);
  assert.equal(s.attempt(a.id,one.id,'Arrays',true).recorded,false);
  s.addExchange(a.id,two.id,'help','hint','hint','Hashing');
  s.attempt(a.id,two.id,'Hashing',true);
  assert.equal(s.analytics(a.id,false).premium,null);
  assert.equal(s.analytics(a.id,true).premium.independentRate,50);
  assert.equal(s.analytics(a.id,true).basic.independentSolves,1);
  assert.equal(s.analytics(a.id,true).basic.assistedSolves,1);
  assert.equal(s.analytics(a.id,true).basic.attempts,3);
  assert.equal(s.consumeModelQuota(a.id,1,2),true);
  assert.equal(s.consumeModelQuota(a.id,1,2),false);
  assert.equal(s.consumeModelQuota(b.id,2,2),true);
  assert.equal(s.consumeModelQuota(b.id,2,2),false);
  s.entitlement(a.email,true);assert.equal(s.byId(a.id).analyticsEnabled,true);
  s.close();s=new Store(db);
  assert.equal(s.getSession(a.id,one.id).title,'Arrays');
  assert.equal(s.export(a.id).sessions.length,2);
  s.revokePersonal(a.id);assert.equal(s.authenticate(personal,'personal'),null);
  assert.equal(s.deleteUser(a.id,'wrong-password'),false);
  assert.equal(s.deleteUser(a.id,'safe-password-01'),true);
  assert.equal(s.byId(a.id),null); assert.equal(s.authenticate(sessionToken,'session'),null); assert.equal(s.getSession(a.id,one.id),null); assert.ok(s.byId(b.id));
 } finally {s.close();rmSync(dir,{recursive:true,force:true})}
});
test('anonymous practice MCP never exposes solution until requested',()=>{
 const init=handleMcp({jsonrpc:'2.0',id:1,method:'initialize',params:{protocolVersion:'2025-03-26'}});
 assert.equal(init.result.protocolVersion,'2025-03-26');
 assert.equal(handleMcp({jsonrpc:'2.0',method:'notifications/initialized'}),null);
 assert.ok(tools.every(t=>t.annotations.readOnlyHint));
 const list=callTool('list_practice_challenges').structuredContent.challenges;
 assert.ok(list.length>=3);
 const p=callTool('get_practice_challenge',{id:list[0].id}).structuredContent;
 assert.equal(p.solution,undefined);assert.equal(p.hints,undefined);
 assert.ok(callTool('get_practice_hint',{id:list[0].id,level:1}).structuredContent.hint);
 assert.equal(callTool('get_practice_solution',{id:list[0].id,explicitlyRequested:false}).isError,true);
 assert.ok(callTool('get_practice_solution',{id:list[0].id,explicitlyRequested:true}).structuredContent.solution);
 assert.equal(callTool('get_practice_challenge',{id:'bad'}).isError,true);
});
test('configured model requires safe explicit endpoint',()=>{
 assert.equal(providerFromEnv({}),null);
 assert.throws(()=>providerFromEnv({THINK_MODEL_BASE_URL:'http://example.com/v1',THINK_MODEL_ID:'x'}));
 assert.ok(providerFromEnv({THINK_MODEL_BASE_URL:'http://127.0.0.1:1234/v1',THINK_MODEL_ID:'test'}));
});
test('HTTP flow, account isolation, premium gate, no credential management through token',async()=>{
 const {server,store}=createThinkServer({dbPath:':memory:',provider:{reply:async({mode})=>mode==='solution'?'Full answer':'What data structure could retain earlier values?'}});
 await new Promise(r=>server.listen(0,'127.0.0.1',r));
 const base='http://127.0.0.1:'+server.address().port;
 async function req(path,method='GET',data,auth={},extra={}){
  const res=await fetch(base+path,{method,headers:{...(data!==undefined?{'content-type':'application/json'}:{}),...auth,...extra},...(data!==undefined?{body:JSON.stringify(data)}:{})});
  return {status:res.status,data:await res.json(),cookie:res.headers.get('set-cookie')?.split(';')[0]};
 }
 try{
  const a=await req('/api/auth/register','POST',{email:'a@example.com',password:'test-password-1'});
  const b=await req('/api/auth/register','POST',{email:'b@example.com',password:'test-password-2'});
  assert.equal(a.status,201);assert.equal(b.status,201);
  const aa={cookie:a.cookie},bb={cookie:b.cookie};
  assert.equal((await req('/api/me','GET',undefined,aa)).data.user.email,'a@example.com');
  assert.equal((await req('/api/me','GET',undefined,{})).status,401);
  assert.equal((await req('/api/sessions','POST',{title:'Bad'},aa,{origin:'https://evil.example'})).status,403);
  const s=await req('/api/sessions','POST',{title:'Two Sum'},aa);
  const id=s.data.session.id;
  assert.equal((await req('/api/sessions/'+id,'GET',undefined,bb)).status,404);
  const guide=await req('/api/sessions/'+id+'/messages','POST',{text:'Give me full code',action:'ask'},aa);
  assert.equal(guide.data.mode,'guide');
  assert.equal((await req('/api/sessions/'+id+'/messages','POST',{text:'Give me full code',action:'ask'},aa)).data.mode,'solution');
  assert.equal((await req('/api/sessions/'+id+'/attempt','POST',{topic:'Hashing',correct:true},aa)).data.assistance,'solution');
  const stats=await req('/api/analytics','GET',undefined,aa);
  assert.equal(stats.data.premium,null);assert.equal(stats.data.basic.assistedSolves,1);
  store.entitlement('a@example.com',true);
  assert.equal((await req('/api/analytics','GET',undefined,aa)).data.premium.independentRate,0);
  const {data:{token}}=await req('/api/tokens','POST',undefined,aa);
  const pat={authorization:'Bearer '+token};
  assert.equal((await req('/api/me','GET',undefined,pat)).status,200);
  assert.equal((await req('/api/tokens','POST',undefined,pat)).status,403);
  assert.equal((await req('/api/export','GET',undefined,pat)).status,403);
  assert.equal((await req('/api/export','GET',undefined,aa)).data.sessions.length,1);
  assert.equal((await req('/api/tokens','DELETE',undefined,aa)).status,200);
  assert.equal((await req('/api/me','GET',undefined,pat)).status,401);
  assert.equal((await req('/mcp','POST',{jsonrpc:'2.0',id:1,method:'tools/list'})).data.result.tools.length,5);
  assert.equal((await req('/api/me','DELETE',{password:'test-password-1'},aa)).status,200);
  assert.equal((await req('/api/me','GET',undefined,aa)).status,401);
  assert.equal((await req('/api/me','GET',undefined,bb)).status,200);
 }finally{await new Promise(r=>server.close(r));store.close()}
});
test('missing provider fails truthfully without fake learning response',async()=>{
 const {server,store}=createThinkServer({dbPath:':memory:',provider:null});
 const u=store.register('test@example.com','safe-password-01');
 const t=store.createToken(u.id,'personal'),s=store.createSession(u.id,'Arrays');
 await new Promise(r=>server.listen(0,'127.0.0.1',r));
 try{
  const r=await fetch('http://127.0.0.1:'+server.address().port+'/api/sessions/'+s.id+'/messages',{method:'POST',headers:{authorization:'Bearer '+t,'content-type':'application/json'},body:JSON.stringify({text:'Help',action:'ask'})});
  assert.equal(r.status,503);assert.equal(store.messages(s.id).length,0);
 }finally{await new Promise(r=>server.close(r));store.close()}
});

test('OpenAI-compatible adapter sends configured model and mode-specific guidance to a mock endpoint',async()=>{
 const {createServer}=await import('node:http');
 let observed;
 const mock=createServer(async(req,res)=>{
  const data=[];for await(const c of req)data.push(c);
  observed={path:req.url,auth:req.headers.authorization,body:JSON.parse(Buffer.concat(data))};
  res.writeHead(200,{'content-type':'application/json'});res.end(JSON.stringify({choices:[{message:{content:'Mock mentor reply'}}]}));
 });
 await new Promise(r=>mock.listen(0,'127.0.0.1',r));
 try{
  const p=providerFromEnv({THINK_MODEL_BASE_URL:'http://127.0.0.1:'+mock.address().port+'/v1',THINK_MODEL_ID:'mock-model',THINK_MODEL_API_KEY:'test-placeholder'});
  assert.equal(await p.reply({text:'Help with trees',history:[],mode:'guide'}),'Mock mentor reply');
  assert.equal(observed.path,'/v1/chat/completions');assert.equal(observed.auth,'Bearer test-placeholder');
  assert.equal(observed.body.model,'mock-model');assert.match(observed.body.messages[0].content,/No full solution/);
  await p.reply({text:'Show the full solution',history:[{role:'assistant',content:'Think about traversal.'}],mode:'solution'});
  assert.match(observed.body.messages[0].content,/Give the direct requested answer now/);
  assert.equal(observed.body.messages[1].content,'Think about traversal.');
 }finally{await new Promise(r=>mock.close(r))}
});
