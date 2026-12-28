import {createServer} from 'node:http';
import {readFile,stat} from 'node:fs/promises';
import {resolve,extname,sep} from 'node:path';
import {fileURLToPath,pathToFileURL} from 'node:url';
import {Store} from './store.mjs';
import {chooseMode,providerFromEnv,topicOf} from './mentor.mjs';
import {handleMcp} from './mcp.mjs';

const publicDir=fileURLToPath(new URL('../public/',import.meta.url));
const defaultDb=fileURLToPath(new URL('../../../data/think.sqlite',import.meta.url));
class HttpError extends Error { constructor(status,message){super(message);this.status=status} }
const check=(cond,status,message)=>{if(!cond)throw new HttpError(status,message)};
const emailOf=v=>typeof v==='string'?v.trim().toLowerCase():'';
const validEmail=v=>v.length<=254&&/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v);
const validPassword=v=>typeof v==='string'&&v.length>=10&&v.length<=128;
const Cookie='think_session';
function json(res,status,data,headers={}){res.writeHead(status,{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store',...headers});res.end(JSON.stringify(data))}
function cookieValue(req){return req.headers.cookie?.split(';').map(v=>v.trim()).find(v=>v.startsWith(Cookie+'='))?.slice(Cookie.length+1)}
function cookie(token,secure,age=604800){return Cookie+'='+token+'; HttpOnly; SameSite=Strict; Path=/; Max-Age='+age+(secure?'; Secure':'')}
async function body(req){
  check(req.headers['content-type']?.split(';')[0].trim().toLowerCase()==='application/json',415,'JSON request required.');
  const chunks=[];let size=0;
  for await(const chunk of req){size+=chunk.length;check(size<=65536,413,'Request too large.');chunks.push(chunk)}
  let value;try{value=JSON.parse(Buffer.concat(chunks).toString('utf8'))}catch{throw new HttpError(400,'Invalid JSON.')}
  check(value&&typeof value==='object'&&!Array.isArray(value),400,'JSON object required.');return value;
}
const types={'.html':'text/html; charset=utf-8','.css':'text/css; charset=utf-8','.js':'text/javascript; charset=utf-8','.mjs':'text/javascript; charset=utf-8','.png':'image/png','.svg':'image/svg+xml','.ico':'image/x-icon','.webp':'image/webp','.woff2':'font/woff2','.json':'application/json'};
export function createThinkServer({dbPath=process.env.THINK_DB_PATH_WEB||defaultDb,provider=providerFromEnv(),secure=process.env.NODE_ENV==='production',publicOrigin=process.env.THINK_PUBLIC_ORIGIN||'',challenge=process.env.THINK_OPENAI_CHALLENGE||'',store=new Store(dbPath)}={}){
  if(secure&&(!publicOrigin||new URL(publicOrigin).protocol!=='https:'))throw Error('Production requires THINK_PUBLIC_ORIGIN with HTTPS');
  if(publicOrigin&&new URL(publicOrigin).origin!==publicOrigin)throw Error('THINK_PUBLIC_ORIGIN must be an origin without a path or trailing slash.');
  const usage=new Map(),busy=new Set();
  const quota=(name,defaultValue)=>{const value=Number(process.env[name]||defaultValue);if(!Number.isSafeInteger(value)||value<1||value>100000)throw Error('Invalid quota '+name);return value};
  const perUserQuota=quota('THINK_MODEL_DAILY_USER_LIMIT',30),globalQuota=quota('THINK_MODEL_DAILY_GLOBAL_LIMIT',200);
  function limit(key,max,windowMs=60000){
    const t=Date.now(),old=usage.get(key);
    if(old&&old.until>t){if(old.count>=max)throw new HttpError(429,'Too many requests. Try again later.');old.count++}
    else{if(usage.size>=10000){for(const [k,v] of usage)if(v.until<=t)usage.delete(k);if(usage.size>=10000)throw new HttpError(429,'Server temporarily busy.')}usage.set(key,{count:1,until:t+windowMs})}
  }
  const server=createServer(async(req,res)=>{
    res.setHeader('X-Content-Type-Options','nosniff');res.setHeader('Referrer-Policy','no-referrer');res.setHeader('X-Frame-Options','DENY');
    res.setHeader('Permissions-Policy','camera=(), microphone=(), geolocation=()');
    res.setHeader('Content-Security-Policy',"default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; connect-src 'self'; font-src 'self'; object-src 'none'; base-uri 'none'; frame-ancestors 'none'; form-action 'self'");
    try{
      const url=new URL(req.url,'http://localhost'),path=url.pathname,method=req.method;
      const ip=req.socket.remoteAddress||'unknown';
      const origin=req.headers.origin;
      const localOrigin=origin&&/^http:\/\/(localhost|127\.0\.0\.1|\[::1\])(?::\d+)?$/.test(origin);
      const ownOrigin=origin&&(publicOrigin?origin===publicOrigin:!secure&&localOrigin&&new URL(origin).host===req.headers.host);
      const extensionOrigin=origin&&/^chrome-extension:\/\/[a-p]{32}$/.test(origin);
      if(path.startsWith('/api/')){
        // Explicit bearer-only CORS for browser extensions. Cookies remain same-origin.
        if(extensionOrigin){
          res.setHeader('Access-Control-Allow-Origin',origin);
          res.setHeader('Vary','Origin');
          res.setHeader('Access-Control-Allow-Methods','GET, POST, DELETE, OPTIONS');
          res.setHeader('Access-Control-Allow-Headers','Authorization, Content-Type');
          if(method==='OPTIONS'){res.writeHead(204);res.end();return}
        }
        if(origin&&!ownOrigin&&!extensionOrigin)throw new HttpError(403,'Origin not allowed.');
        if(req.headers['sec-fetch-site']==='cross-site'&&!extensionOrigin)throw new HttpError(403,'Cross-site request blocked.');
        limit('api:'+ip,180);
      }
      if(path==='/mcp'){
        check(!origin||ownOrigin||origin==='https://chatgpt.com'||(!secure&&localOrigin),403,'Origin not allowed.');
        limit('mcp:'+ip,120);
        if(method!=='POST'){res.writeHead(405,{Allow:'POST'});res.end();return}
        const result=handleMcp(await body(req));if(result===null){res.writeHead(202);res.end();return}
        json(res,200,result);return;
      }
      if(path==='/.well-known/openai-apps-challenge'&&method==='GET'&&challenge){res.writeHead(200,{'Content-Type':'text/plain','Cache-Control':'no-store'});res.end(challenge);return}
      if(path==='/api/health'&&method==='GET'){json(res,200,{ok:true,modelConfigured:!!provider,version:'0.1.0'});return}
      if((path==='/api/auth/register'||path==='/api/auth/login')&&method==='POST'){
        check(!extensionOrigin,403,'Sign in on the THINK website.');
        limit('auth:'+ip,10,60000);
        const b=await body(req),email=emailOf(b.email);
        check(validEmail(email)&&validPassword(b.password),400,'Use a valid email and a password of 10–128 characters.');
        let user;
        if(path.endsWith('register')){
          check(!secure||process.env.THINK_ALLOW_REGISTRATION==='1',403,'Registration is closed for this beta.');
          limit('register:'+ip,5,3600000);
          try{user=store.register(email,b.password)}catch(e){if(String(e.message).includes('UNIQUE'))throw new HttpError(409,'Account already exists. Sign in instead.');throw e}
        }else{
          limit('login:'+email,15,600000);
          user=store.login(email,b.password);check(user,401,'Incorrect email or password.');
        }
        const old=cookieValue(req);if(old)store.revoke(old);
        json(res,path.endsWith('register')?201:200,{user},{'Set-Cookie':cookie(store.createToken(user.id),secure)});return
      }
      if(path.startsWith('/api/')){
        const bearer=req.headers.authorization?.match(/^Bearer ([A-Za-z0-9_-]+)$/i)?.[1];
        const currentCookie=cookieValue(req);
        if(extensionOrigin&&!bearer)throw new HttpError(401,'Use a personal token.');
        const user=bearer?store.authenticate(bearer,'personal'):store.authenticate(currentCookie,'session');
        check(user,401,'Sign in to THINK.');
        const cookieOnly=()=>check(!bearer&&!extensionOrigin,403,'Manage your account on the THINK website.');
        if(path==='/api/me'&&method==='GET'){json(res,200,{user});return}
        if(path==='/api/auth/logout'&&method==='POST'){cookieOnly();store.revoke(currentCookie);json(res,200,{ok:true},{'Set-Cookie':cookie('',secure,0)});return}
        if(path==='/api/tokens'&&method==='POST'){cookieOnly();limit('tokens:'+user.id,5,60000);json(res,201,{token:store.createToken(user.id,'personal'),expiresInDays:30});return}
        if(path==='/api/tokens'&&method==='DELETE'){cookieOnly();store.revokePersonal(user.id);json(res,200,{ok:true});return}
        if(path==='/api/export'&&method==='GET'){cookieOnly();json(res,200,store.export(user.id));return}
        if(path==='/api/me'&&method==='DELETE'){cookieOnly();const b=await body(req);check(validPassword(b.password)&&store.deleteUser(user.id,b.password),403,'Incorrect password.');json(res,200,{ok:true},{'Set-Cookie':cookie('',secure,0)});return}
        if(path==='/api/analytics'&&method==='GET'){json(res,200,store.analytics(user.id,user.analyticsEnabled));return}
        if(path==='/api/learning/catalog'&&method==='GET'){json(res,200,{tracks:[{name:'Arrays & hashing',topics:['Arrays','Hashing','Strings']},{name:'Algorithmic patterns',topics:['Binary search','Recursion','Dynamic programming']},{name:'Connected data',topics:['Trees','Graphs']}]});return}
        if(path==='/api/sessions'&&method==='GET'){json(res,200,{sessions:store.sessions(user.id)});return}
        if(path==='/api/sessions'&&method==='POST'){limit('sessions:'+user.id,20,60000);const b=await body(req);check(typeof b.title==='string'&&b.title.trim().length>0&&b.title.trim().length<=120,400,'Title must be 1–120 characters.');json(res,201,{session:store.createSession(user.id,b.title.trim())});return}
        const match=path.match(/^\/api\/sessions\/([\w-]+)(?:\/(messages|attempt))?$/);
        if(match){
          const [,id,action]=match,session=store.getSession(user.id,id);
          check(session,404,'Session not found.');
          if(!action&&method==='GET'){json(res,200,{session,messages:store.messages(id)});return}
          if(action==='messages'&&method==='POST'){
            check(provider,503,'No model configured. Connect an OpenAI-compatible model on the server to use the mentor.');
            limit('mentor:'+user.id,15,60000);
            const b=await body(req);check(typeof b.text==='string'&&b.text.trim().length>0&&b.text.length<=12000,400,'Message must be 1–12,000 characters.');
            check(['ask','hint','solution'].includes(b.action),400,'Invalid teaching action.');
            check(!busy.has(id),409,'A response is already in progress.');busy.add(id);
            try{
              const history=store.messages(id,32),mode=chooseMode(b.action,b.text,history);
              let result;
              check(store.consumeModelQuota(user.id,perUserQuota,globalQuota),429,'Daily model request limit reached. Try again tomorrow.');
              try{result=await provider.reply({text:b.text,history,mode})}catch{throw new HttpError(502,'The configured model is unavailable. Try again shortly.')}
              check(typeof result==='string'&&result.trim().length>0,502,'The model returned no answer.');
              // An obvious fenced full implementation in guide/hint mode is replaced with a usable fallback.
              if(mode!=='solution'&&/\`\`\`[\s\S]*?\`\`\`/.test(result))result=mode==='hint'?'Try identifying the state you need to remember, then walk through the smallest example. What changes after each iteration?':'Before writing the full implementation, describe your approach in one or two sentences. What is the simplest case you can test?';
              // Recheck after awaiting external provider; account/session may have been deleted.
              check(store.getSession(user.id,id),404,'Session no longer exists.');
              const message=store.addExchange(user.id,id,b.text,result.slice(0,24000),mode,topicOf(session.title+' '+b.text));
              json(res,200,{message,mode});return;
            }finally{busy.delete(id)}
          }
          if(action==='attempt'&&method==='POST'){
            limit('attempt:'+user.id,30,60000);const b=await body(req);
            check(typeof b.topic==='string'&&b.topic.trim().length>0&&b.topic.length<=80&&typeof b.correct==='boolean',400,'Topic and self-reported correct flag required.');
            json(res,200,store.attempt(user.id,id,b.topic.trim(),b.correct));return
          }
        }
        throw new HttpError(404,'API endpoint not found.');
      }
      if(method!=='GET'&&method!=='HEAD')throw new HttpError(405,'Method not allowed.');
      const aliases={'/':'index.html','/app':'index.html','/privacy':'privacy.html','/terms':'terms.html','/support':'support.html'};
      const requested=aliases[path]??decodeURIComponent(path.slice(1));
      const filename=resolve(publicDir,requested);
      check(filename.startsWith(resolve(publicDir)+sep),404,'Not found.');
      let data;
      try{const s=await stat(filename);check(s.isFile(),404,'Not found.');data=await readFile(filename)}catch(e){if(e instanceof HttpError)throw e;throw new HttpError(404,'Not found.')}
      res.writeHead(200,{'Content-Type':types[extname(filename)]||'application/octet-stream','Cache-Control':'no-cache'});res.end(method==='HEAD'?undefined:data);
    }catch(e){
      if(!res.headersSent)json(res,e instanceof HttpError?e.status:500,{error:e instanceof HttpError?e.message:'Unexpected server error.'});
      else res.end();
    }
  });
  server.requestTimeout=60000;server.headersTimeout=10000;
  return {server,store};
}

if(process.argv[1]&&import.meta.url===pathToFileURL(resolve(process.argv[1])).href){
  const {server,store}=createThinkServer();
  const port=Number(process.env.PORT||8787),host=process.env.THINK_HOST||'127.0.0.1';
  server.listen(port,host,()=>console.log('THINK listening on '+host+':'+port));
  for(const sig of ['SIGINT','SIGTERM'])process.once(sig,()=>server.close(()=>{store.close();process.exit(0)}));
}
