import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createThinkServer} from '../src/index.mjs';
const html=readFileSync(new URL('../public/index.html',import.meta.url),'utf8');
const script=readFileSync(new URL('../public/app.js',import.meta.url),'utf8');
test('landing page and app IDs and imperative selectors are unique and present',()=>{
 const ids=[...html.matchAll(/\bid="([^"]+)"/g)].map(m=>m[1]);
 assert.equal(ids.length,new Set(ids).size);
 const selectors=[...script.matchAll(/\$\(["']#([\w-]+)["']\)/g)].map(m=>m[1]);
 for(const id of selectors)assert.ok(ids.includes(id),'Missing #'+id);
 assert.match(html,/think beyond/i);
 assert.match(html,/Illustrative/);
 assert.ok(!/<script[^>]*>[^\s<]/i.test(html),'Unexpected inline script');
});
test('website, legal drafts, health and local static assets are served',async()=>{
 const {server,store}=createThinkServer({dbPath:':memory:',provider:null});
 await new Promise(r=>server.listen(0,'127.0.0.1',r));
 const base='http://127.0.0.1:'+server.address().port;
 try{
  for(const path of ['/','/app','/styles.css','/app.js','/privacy','/terms','/support']){
   const res=await fetch(base+path);assert.equal(res.status,200,path);assert.ok((await res.text()).length>50,path);
   assert.equal(res.headers.get('x-content-type-options'),'nosniff');
  }
  const health=await fetch(base+'/api/health');assert.equal((await health.json()).modelConfigured,false);
  assert.equal((await fetch(base+'/%2E%2E%2Fsrc%2Fstore.mjs')).status,404);
 }finally{await new Promise(r=>server.close(r));store.close()}
});
