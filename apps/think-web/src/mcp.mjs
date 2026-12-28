import { coachingPlan } from './mentor.mjs';

// Intentionally anonymous and stateless. This endpoint never reads or writes user accounts.
const problems=[
 {id:'pair-distance',topic:'Arrays',title:'Nearest repeated value',statement:'Given an array of integers, return the smallest positive distance between two equal values. Return -1 if every value is unique.',examples:[{input:[4,1,4,4,2],output:1},{input:[1,2,3],output:-1}],hints:['What information about a value would be useful when you encounter it again?','Store the most recent index for each value in a map; compare the current index against it.'],solution:'Scan left to right with a map from value to latest index. For each value already in the map, minimize the best distance with i - last[value]. Update last[value] to i. Return -1 if no match was found. O(n) expected time, O(n) space.'},
 {id:'first-high-day',topic:'Binary search',title:'First qualifying day',statement:'An array of daily totals is sorted in nondecreasing order. Given a threshold, return the first index whose total is at least the threshold, or -1 if none qualifies.',examples:[{input:{totals:[3,5,5,9],threshold:5},output:1},{input:{totals:[],threshold:4},output:-1}],hints:['If the middle total qualifies, could there still be an earlier qualifying day?','Maintain a half-open search interval and move the right endpoint to the middle when it qualifies.'],solution:'Set lo=0 and hi=n. While lo<hi, let mid=floor((lo+hi)/2). If totals[mid]>=threshold, set hi=mid; otherwise lo=mid+1. Return lo when lo<n, otherwise -1. O(log n) time, O(1) extra space.'},
 {id:'island-queue',topic:'Graphs',title:'Reachable rooms',statement:'You have rooms numbered 0 through n-1 and undirected corridors between pairs. Starting at room 0, count distinct rooms reachable without revisiting a room.',examples:[{input:{n:5,corridors:[[0,1],[1,2],[3,4]]},output:3}],hints:['How would you avoid counting a room twice when there is a cycle?','Build adjacency lists, then use a queue or stack and mark a room visited as soon as you add it.'],solution:'Build adjacency lists. If n is zero return zero. Start a queue with room zero and mark it visited. Repeatedly pop a room, add each not-yet-visited neighbor, and mark it immediately. Return visited size. O(n+e) time and space.'},
];
const byId=id=>problems.find(p=>p.id===id);
const enumIds=problems.map(p=>p.id);
const modeEnum=['guide','hint','solution'];
const readOnly={readOnlyHint:true,destructiveHint:false,idempotentHint:true,openWorldHint:false};
const shape=(properties,required=[])=>({type:'object',properties,required,additionalProperties:false});
export const tools=[
 {name:'get_coaching_plan',title:'Get a THINK coaching plan',description:'Get a learning-first response plan for a programming question. For a first request choose guide. If the learner asks for a hint choose hint. If they explicitly request the full answer after guidance (or choose a direct solution), choose solution. Does not receive or store code, personal data, or conversations.',inputSchema:shape({mode:{type:'string',enum:modeEnum}},['mode']),annotations:readOnly},
 {name:'list_practice_challenges',title:'List practice challenges',description:'List original small programming exercises in THINK’s free practice collection. Use when the learner asks for a practice problem.',inputSchema:shape({}),annotations:readOnly},
 {name:'get_practice_challenge',title:'Open a practice challenge',description:'Return the statement and examples for a selected THINK exercise without revealing its solution.',inputSchema:shape({id:{type:'string',enum:enumIds}},['id']),annotations:readOnly},
 {name:'get_practice_hint',title:'Reveal one practice hint',description:'Return one concrete hint for a selected challenge. Use only the requested level; start at level one.',inputSchema:shape({id:{type:'string',enum:enumIds},level:{type:'integer',minimum:1,maximum:2}},['id','level']),annotations:readOnly},
 {name:'get_practice_solution',title:'Reveal practice solution',description:'Return the algorithm explanation for a challenge only when the learner explicitly requests a complete solution. Never force continued questioning.',inputSchema:shape({id:{type:'string',enum:enumIds},explicitlyRequested:{type:'boolean'}},['id','explicitlyRequested']),annotations:readOnly}
];
const response=value=>({content:[{type:'text',text:JSON.stringify(value)}],structuredContent:value});
const fail=message=>({isError:true,content:[{type:'text',text:message}]});
export function callTool(name,args={}) {
  if(!args || typeof args!=='object'||Array.isArray(args))return fail('Invalid input.');
  const spec=tools.find(t=>t.name===name)?.inputSchema;
  if(!spec)return fail('Unknown tool.');
  if(Object.keys(args).some(k=>!Object.hasOwn(spec.properties,k))||spec.required.some(k=>!Object.hasOwn(args,k)))return fail('Invalid tool arguments.');
  if(name==='get_coaching_plan'){
    if(!modeEnum.includes(args.mode))return fail('Select guide, hint, or solution.');
    return response({mode:args.mode,plan:coachingPlan(args.mode),note:'Use the host model to tailor this plan to the user’s question. Do not claim that the session was saved.'});
  }
  if(name==='list_practice_challenges')return response({challenges:problems.map(({id,title,topic})=>({id,title,topic}))});
  const p=byId(args.id);
  if(!p)return fail('Unknown practice challenge.');
  if(name==='get_practice_challenge'){
    const {id,title,topic,statement,examples}=p;
    return response({id,title,topic,statement,examples});
  }
  if(name==='get_practice_hint')return [1,2].includes(args.level)?response({id:p.id,level:args.level,hint:p.hints[args.level-1]}):fail('Hint level must be 1 or 2.');
  if(name==='get_practice_solution')return args.explicitlyRequested===true?response({id:p.id,solution:p.solution}):fail('Offer a hint unless the learner asks for the solution.');
  return fail('Unknown tool.');
}
const versions=['2025-11-25','2025-06-18','2025-03-26','2024-11-05'];
export function handleMcp(message) {
  const id=message?.id??null,err=(code,msg)=>({jsonrpc:'2.0',id,error:{code,message:msg}}),ok=result=>({jsonrpc:'2.0',id,result});
  if(!message||Array.isArray(message)||message.jsonrpc!=='2.0'||typeof message.method!=='string') return err(-32600,'Invalid Request');
  if(message.id===undefined)return null;
  switch(message.method){
    case 'initialize':return ok({protocolVersion:versions.includes(message.params?.protocolVersion)?message.params.protocolVersion:versions[0],capabilities:{tools:{listChanged:false}},serverInfo:{name:'think-mentor',version:'0.1.0'},instructions:'THINK is a free learning-first programming mentor. Use coaching plans or practice tools to guide first and offer a direct solution on explicit request. No account or learning history is saved by these tools.'});
    case 'ping':return ok({});
    case 'tools/list':return ok({tools});
    case 'tools/call':return typeof message.params?.name==='string'?ok(callTool(message.params.name,message.params.arguments??{})):err(-32602,'Invalid tool arguments');
    default:return err(-32601,'Method not found');
  }
}
