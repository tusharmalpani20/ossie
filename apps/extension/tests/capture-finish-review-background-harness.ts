// Actual worker and protected storage grammar; only Chrome APIs and HTTP are modeled.
import assert from 'node:assert/strict';
import type { CaptureRecord } from '../src/capture-types';
const scenario = Bun.argv[2];
const id = (n: number) => String(n).padStart(26, '0');
const extensionId = 'a'.repeat(32), origin = 'https://fixture.example', credential = 'A'.repeat(43);
const popup = `chrome-extension://${extensionId}/popup.html`;
const baseConnection = {
 version: 1, instance: {id:id(4), origin, label:'Fixture', protocolMajor:1, capture:true},
 user:{id:id(1),name:'Fixture author'}, credential, sessionExpiresAt:'2099-01-01T00:00:00.000Z',
 organization:{id:id(20),name:'Other selection'}, project:{id:id(21),organizationId:id(20),name:'Other Project'},
 handoff:null, signoutUnknown:false,
};
function fixture(kind: 'document'|'demo' = 'document', empty = false) {
 const placement = kind === 'document' ? {sectionId:id(11),previousBlockId:empty?null:id(12),nextBlockId:empty?null:id(13)}
  : {chapterId:id(11),previousScreenId:empty?null:id(12),nextScreenId:empty?null:id(13)};
 const destination = {type:'existing' as const,kind,contentId:id(10),expectedGeneration:2,expectedRevision:7,placement};
 const record = {version:1,scope:{instanceId:id(4),origin,actorId:id(1),organizationId:id(2),projectId:id(3),kind,
  instanceLabel:'Fixture',organizationName:'Original Organization',projectName:'Original Project',destination},
  createOperationId:'3b749df4-2b8a-45b1-89e4-a11f9ce4e612',serverReceipt:{id:id(5),instanceId:id(4),origin,
  organizationId:id(2),projectId:id(3),kind,state:'paused',revision:4,confirmedCount:2,
  startedAt:'2026-01-01T00:00:00.000Z',updatedAt:'2026-01-01T00:00:00.000Z',recoveryDeadline:'2099-01-01T00:00:00.000Z',
  contentId:null,finishedAt:null,destination},localState:'reviewing',pendingAction:null,finish:null,saved:null,error:null} as CaptureRecord;
 const fresh = {...destination, expectedGeneration:3,expectedRevision:9};
 const wire = {captureSessionId:id(5),captureRevision:4,confirmedCount:2,destination:fresh,review:{
  content:{id:id(10),projectId:id(3),kind,title:'  Current Draft  ',generation:3,revision:9},
  gap:{kind,parent:{id:id(11),title:'Source checks',position:1},position:empty?1:2,
   previous:empty?null:{id:id(12),type:kind==='document'?'step':'screen',title:'Open source',position:1,ordinal:1},
   next:empty?null:{id:id(13),type:kind==='document'?'step':'screen',title:'Compare',position:2,ordinal:2}}}};
 return {record,wire};
}
const storage: Record<string, unknown> = {'ossie.connection':structuredClone(baseConnection),'ossie.capture':fixture().record};
let wire: unknown = fixture().wire, status = 200, reads = 0, writes = 0, requests = 0;
type Reply = {ok:boolean;data?:unknown;error?:string;status?:number;fields?:unknown};
type Sender = {id:string;url:string};
let listener!: (message:unknown,sender:Sender,respond:(reply:Reply)=>void)=>boolean;
let started: (()=>void)|null = null, release: (()=>void)|null = null;
let holdFinalRead = false;
(globalThis as unknown as {chrome:unknown}).chrome = {
 storage:{local:{setAccessLevel:async()=>{},get:async(key:string|string[])=>{reads++;
  if(holdFinalRead && (reads===4 || Array.isArray(key))){started!();await new Promise<void>(resolve=>release=resolve);}
  return structuredClone(storage);},
  set:async()=>{writes++;throw new Error('Unexpected write');},remove:async()=>{writes++;throw new Error('Unexpected removal');}}},
 permissions:{contains:async({origins}:{origins:string[]})=>{assert.deepEqual(origins,[`${origin}/*`]);return scenario!=='permission';}},
 commands:{getAll:async()=>[]},runtime:{id:extensionId,getURL:(path:string)=>`chrome-extension://${extensionId}/${path}`,
 onMessage:{addListener:(fn:typeof listener)=>listener=fn}},
};
globalThis.fetch = (async(input:RequestInfo|URL,options?:RequestInit)=>{
 requests++; assert.equal(String(input),`${origin}/api/extension/capture-sessions/${id(5)}/destination-review`);
 assert.equal(options?.method,'GET');assert.equal(options?.credentials,'omit');assert.equal(options?.redirect,'error');
 assert.equal(options?.body,undefined);assert.equal(new Headers(options?.headers).get('Authorization'),`Bearer ${credential}`);
 assert(options?.signal instanceof AbortSignal);
 if(scenario==='network')throw new Error(`private diagnostic ${credential}`);
 if(started && scenario!=='final-auth'){started();await new Promise<void>(resolve=>release=resolve);}
 if(scenario==='oversized')return new Response('x'.repeat(262145));
 if(scenario==='malformed')return new Response('{invalid');
 return Response.json(wire,{status});
}) as typeof fetch;
await import('../src/background.ts');
function dispatch(extra:Record<string,unknown>={},sender={id:extensionId,url:popup}) {
 return new Promise<Reply>(resolve=>listener({action:'captureFinishDestinationReview',...extra},sender,resolve));
}
function failure(reply:Reply){
 assert.equal(reply.ok,false);assert.equal(reply.data,undefined);
 assert(!JSON.stringify(reply).includes(credential));assert(!JSON.stringify(reply).includes('private diagnostic'));
 assert(!reply.fields||Object.keys(reply.fields as object).length===0);
}
async function conserved(job:()=>Promise<Reply>){const before=JSON.stringify(storage);const result=await job();assert.equal(JSON.stringify(storage),before);return result;}
if(scenario==='valid'){
 for(const kind of ['document','demo'] as const)for(const empty of [false,true]){
  const f=fixture(kind,empty);storage['ossie.capture']=f.record;wire=f.wire;
  const reply=await conserved(()=>dispatch({}, {id:extensionId,url:`chrome-extension://${extensionId}/${kind==='document'?'popup':'sidepanel'}.html?review#capture`}));
  assert.equal(reply.ok,true);assert.deepEqual(reply.data,wire);
  (reply.data as typeof f.wire).review.content.title='Mutated reply';assert.equal(f.wire.review.content.title,'  Current Draft  ');
 }
 // Current selection is unrelated to the frozen destination; the request still uses the original session.
 storage['ossie.connection']={...baseConnection,organization:null,project:null};wire=fixture().wire;storage['ossie.capture']=fixture().record;
 assert.equal((await conserved(()=>dispatch())).ok,true);
}else if(scenario==='sender'){
 for(const sender of [{id:extensionId,url:origin},{id:'b'.repeat(32),url:popup},{id:extensionId,url:`chrome-extension://${extensionId}/content.html`}])failure(await dispatch({},sender));
 assert.equal(reads,0);assert.equal(requests,0);
}else if(scenario==='arguments'){
 for(const extra of [{captureSessionId:id(30)},{destination:fixture().wire.destination},{projectId:id(30)},{origin:'https://foreign.example'},
  {credential:'foreign'},{revision:4},{fallback:true}])failure(await conserved(()=>dispatch(extra)));
 assert.equal(reads,0);assert.equal(requests,0);
}else if(scenario==='record'){
 const base=fixture().record;
 const variants: unknown[]=[undefined,null,{...base,serverReceipt:null}, {...base,localState:'recording'}, {...base,localState:'finalizing'},
  {...base,saved:{id:id(10),kind:'document',title:'Saved',portalPath:'/contents/'+id(10)}},
  {...base,scope:{...base.scope,destination:undefined}},
  ...[{state:'expired'},{state:'discarded'},{recoveryDeadline:'2020-01-01T00:00:00.000Z'},{confirmedCount:0},
   {confirmedCount:201},{destination:{...base.scope.destination,contentId:id(30)}}].map(patch=>({...base,serverReceipt:{...base.serverReceipt,...patch}})),
  {...base,pendingAction:{operationId:'3b749df4-2b8a-45b1-89e4-a11f9ce4e612',pngDataUrl:'data:image/png;base64,iVBORw0KGgo=',
   metadata:{instruction:'Click',pageTitle:'Page',sourceUrl:null,viewport:{width:100,height:100},click:{x:0.5,y:0.5},
    target:{tag:'button',role:'button'},capturedAt:'2026-01-01T00:00:00.000Z'}}},
 ];
 for(const record of variants){storage['ossie.capture']=record;failure(await conserved(()=>dispatch()));}assert.equal(requests,0);
}else if(scenario==='scope'){
 for(const patch of [{instance:null},{user:null},{credential:null},{signoutUnknown:true},
  {instance:{...baseConnection.instance,id:id(30)}},{user:{id:id(30),name:'Other actor'}}]){
  storage['ossie.connection']={...baseConnection,...patch};failure(await conserved(()=>dispatch()));
 }assert.equal(requests,0);
}else if(scenario==='late-record'||scenario==='late-auth'){
 const base=fixture().record;
 const changes=scenario==='late-record'?[undefined,{...base,createOperationId:'4b749df4-2b8a-45b1-89e4-a11f9ce4e612'},
  {...base,localState:'recording'},{...base,serverReceipt:{...base.serverReceipt,revision:5}},
  {...base,serverReceipt:{...base.serverReceipt,confirmedCount:3}}, {...base,scope:{...base.scope,projectId:id(30)}},
  {...base,error:'Interrupted while reading'}]
  :[{...baseConnection,credential:'B'.repeat(43)},{...baseConnection,signoutUnknown:true},
   {...baseConnection,user:{id:id(30),name:'Other'}},{...baseConnection,instance:{...baseConnection.instance,id:id(30)}},
   {...baseConnection,instance:{...baseConnection.instance,origin:'https://changed.example'}}];
 for(const change of changes){
  const waiting=new Promise<void>(resolve=>started=resolve);const pending=dispatch();await waiting;
  storage[scenario==='late-record'?'ossie.capture':'ossie.connection']=change;release!();started=null;
  const before=JSON.stringify(storage);failure(await pending);assert.equal(JSON.stringify(storage),before);
  storage['ossie.capture']=structuredClone(base);storage['ossie.connection']=structuredClone(baseConnection);
 }
 }else if(scenario==='final-auth'){
 holdFinalRead=true;
 const waiting=new Promise<void>(resolve=>started=resolve);
 // Hold only the last storage read, rather than the HTTP request.
 const callback=started;started=null;
 const pending=dispatch();started=callback;
 // HTTP must not use the storage-read rendezvous.
 await waiting;storage['ossie.connection']={...baseConnection,signoutUnknown:true};release!();
 const before=JSON.stringify(storage);failure(await pending);assert.equal(JSON.stringify(storage),before);
}else if(scenario==='invalid'){
 const f=fixture();
 for(const bad of [null,{...f.wire,private:'private diagnostic'},
  ...[{captureSessionId:id(30)},{captureRevision:3},{captureRevision:5},{confirmedCount:1},{confirmedCount:3}].map(p=>({...f.wire,...p})),
  {...f.wire,destination:{...f.wire.destination,contentId:id(30)}},
  {...f.wire,review:{...f.wire.review,content:{...f.wire.review.content,projectId:id(30)}}},
  {...f.wire,review:{...f.wire.review,gap:{...f.wire.review.gap,previous:null}}}]){
  wire=bad;failure(await conserved(()=>dispatch()));
 }
}else if(scenario==='denied'){
 for(const code of [401,403,404,409,410,503]){status=code;wire={error:`private diagnostic ${credential}`,fields:{secret:'private diagnostic'}};
  const reply=await conserved(()=>dispatch());failure(reply);assert.equal(reply.status,code);}
}else{
 assert(['permission','network','oversized','malformed'].includes(scenario!));failure(await conserved(()=>dispatch()));
 assert.equal(requests,scenario==='permission'?0:1);
}
assert.equal(writes,0);console.log(JSON.stringify({passed:true,scenario}));
