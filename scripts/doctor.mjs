import {access} from 'node:fs/promises';
import {fileURLToPath} from 'node:url';
const root=fileURLToPath(new URL('../',import.meta.url));
const flags=[];
const version=process.versions.node.split('.').map(Number);
flags.push({component:'Node.js',ok:version[0]>22||(version[0]===22&&version[1]>=13),detail:process.version});
flags.push({component:'mentor model config',ok:!!(process.env.THINK_MODEL_BASE_URL&&process.env.THINK_MODEL_ID),detail:'Optional locally; required for actual web mentor replies.'});
for(const [name,relative] of [['web UI','apps/think-web/public/index.html'],['Chrome','apps/plugin/chrome/manifest.json'],['VS Code','apps/plugin/vscode/package.json'],['THINK skill','packages/skills/bundled/think-mentor/SKILL.md']]){
 try{await access(root+relative);flags.push({component:name,ok:true,detail:'source present'})}catch{flags.push({component:name,ok:false,detail:'missing source'})}
}
try{
 const {allHosts}=await import('../packages/hosts/dist/index.js');
 for(const host of allHosts()){
  try{
   if(!await host.detect()){flags.push({component:host.label,ok:null,detail:'not detected; no changes made'});continue}
   const cfg=await host.readConfig();
   flags.push({component:host.label,ok:true,detail:Object.keys(cfg.servers).length+' configured servers; no changes made'});
  }catch{flags.push({component:host.label,ok:false,detail:'configuration could not be parsed; no changes made'})}
 }
}catch{flags.push({component:'legacy host registry',ok:null,detail:'not built; run pnpm install and pnpm build:packages to inspect detected hosts'})}
console.log(JSON.stringify(flags,null,2));
if(flags.some(f=>f.ok===false&&f.component!=='mentor model config'))process.exitCode=1;
