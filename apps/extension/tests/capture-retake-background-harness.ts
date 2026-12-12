// Production background/controller/storage; Chrome and HTTP are modeled transport boundaries.
import assert from 'node:assert/strict';
import type {CaptureRecord} from '../src/capture-types';
const scenario=Bun.argv[2],id=(n:number)=>String(n).padStart(26,'0'),extensionId='a'.repeat(32),origin='https://fixture.example',credential='A'.repeat(43),popup=`chrome-extension://${extensionId}/popup.html`,op='3b749df4-2b8a-45b1-89e4-a11f9ce4e613';
const connection={version:1,instance:{id:id(4),origin,label:'Fixture',protocolMajor:1,capture:true},user:{id:id(1),name:'Fixture'},credential,sessionExpiresAt:'2099-01-01T00:00:00.000Z',organization:{id:id(20),name:'Other'},project:{id:id(21),organizationId:id(20),name:'Other'},handoff:null,signoutUnknown:false};
const base:CaptureRecord={version:1,scope:{instanceId:id(4),origin,actorId:id(1),organizationId:id(2),projectId:id(3),kind:'document',instanceLabel:'Fixture',organizationName:'Original',projectName:'Original'},createOperationId:'3b749df4-2b8a-45b1-89e4-a11f9ce4e612',serverReceipt:{id:id(5),instanceId:id(4),origin,organizationId:id(2),projectId:id(3),kind:'document',state:'paused',revision:2,confirmedCount:2,startedAt:'2026-01-01T00:00:00.000Z',updatedAt:'2026-01-01T00:00:00.000Z',recoveryDeadline:'2099-01-01T00:00:00.000Z',contentId:null,finishedAt:null},localState:'reviewing',pendingAction:null,finish:null,saved:null,error:null,
 retake:{review:{title:'Edited',summary:'',actions:[{actionId:id(6),instruction:'Old',altText:'Old description',annotations:[]}],excluded:[],selectedActionId:id(6)},pending:null,results:[{sourceActionId:id(6),candidateActionId:id(7),operationId:op,choice:null}]}};
const storage:Record<string,unknown>={'ossie.connection':structuredClone(connection),'ossie.capture':structuredClone(base)};
let reads=0,writes=0,paired=0,requests=0,holdAt=0,started:(()=>void)|undefined,release:(()=>void)|undefined;
type Reply={ok:boolean;data?:unknown;error?:string;status?:number};type Sender={id:string;url:string;tab?:{id:number;windowId:number};frameId?:number;documentId?:string};let listener!:(m:unknown,s:Sender,r:(v:Reply)=>void)=>boolean;
(globalThis as unknown as {chrome:unknown}).chrome={storage:{local:{setAccessLevel:async()=>{},get:async(keys:string|string[])=>{reads++;if(Array.isArray(keys)){assert.deepEqual(keys,['ossie.connection','ossie.capture']);paired++;if(paired===holdAt){started!();await new Promise<void>(resolve=>release=resolve);}}return structuredClone(storage);},set:async(value:Record<string,unknown>)=>{writes++;Object.assign(storage,structuredClone(value));},remove:async(key:string)=>{delete storage[key];}}},permissions:{contains:async()=>true},commands:{getAll:async()=>[]},runtime:{id:extensionId,getURL:(path:string)=>`chrome-extension://${extensionId}/${path}`,onMessage:{addListener:(fn:typeof listener)=>listener=fn}}};
let boundNonce='';
const tab={id:11,windowId:12,url:'https://example.test/',title:'Synthetic',active:true,status:'complete',discarded:false};
const chromeFixture=(globalThis as unknown as {chrome:Record<string,unknown>}).chrome;
chromeFixture.tabs={query:async()=>[tab],get:async()=>tab};chromeFixture.windows={get:async()=>({id:12,focused:true}),getLastFocused:async()=>({id:12,focused:true})};
chromeFixture.scripting={executeScript:async(options:{args:unknown[];target:{frameIds?:number[]}} )=>{if(options.target.frameIds)boundNonce=String(options.args[0]);return [{documentId:'fixture-document',frameId:0,result:options.args.length===2&&!options.target.frameIds?true:{href:tab.url,title:tab.title,viewport:{width:800,height:600},scroll:{x:0,y:0}}}];}};
globalThis.fetch=(async(input:RequestInfo|URL,options?:RequestInit)=>{
 requests++;const url=new URL(String(input));assert.equal(url.origin,origin);assert.equal(options?.credentials,'omit');assert.equal(options?.redirect,'error');
 if(url.pathname==='/.well-known/ossie')return Response.json({instance:{id:id(4),origin},protocol:{major:1}});
 assert.equal(new Headers(options?.headers).get('Authorization'),`Bearer ${credential}`);
 if(url.pathname==='/api/extension/session')return Response.json({session:{id:id(40),expiresAt:'2099-01-01T00:00:00.000Z'},user:connection.user});
 if(url.pathname===`/api/extension/organizations/${id(2)}`)return Response.json({organization:{id:id(2),name:'Original'}});
 if(url.pathname===`/api/extension/projects/${id(3)}`)return Response.json({project:{id:id(3),organizationId:id(2),name:'Original'}});
 if(url.pathname===`/api/extension/projects/${id(3)}/capture-sessions`)return Response.json({captureSession:{...base.serverReceipt,state:'active'}});
 if(url.pathname===`/api/extension/capture-sessions/${id(5)}/pause`||url.pathname===`/api/extension/capture-sessions/${id(5)}/resume`){const receipt=(storage['ossie.capture'] as CaptureRecord).serverReceipt!;return Response.json({captureSession:{...receipt,state:url.pathname.endsWith('/pause')?'paused':'active',revision:receipt.revision+1}});}
 if(url.pathname===`/api/extension/capture-sessions/${id(5)}`)return Response.json({captureSession:(storage['ossie.capture'] as CaptureRecord).serverReceipt});
 if(url.pathname===`/api/extension/capture-sessions/${id(5)}/actions`)return Response.json({items:[6,7].map((n,i)=>({id:id(n),assetId:id(n+10),sequence:i+1,instruction:'Fresh '+n,pageTitle:'Page',sourceUrl:'https://example.test/',viewport:{width:800,height:600},click:{x:.1*n,y:.2},capturedAt:'2026-10-05T00:00:00.000Z'})),total:2,totalAll:2,page:1,pageSize:25});
 throw Error(`private unexpected ${credential} ${url.pathname}`);
}) as typeof fetch;
await import('../src/background.ts');
const choose=()=>({action:'captureChooseRetake',captureSessionId:id(5),operationId:op,choice:'candidate',replacement:{instruction:'New instruction',altText:'New description',includeSourceLink:false}});
const cancel=(operationId=op)=>({action:'captureCancelRetake',captureSessionId:id(5),operationId});
const arm=()=>({action:'captureArmRetake',captureSessionId:id(5),sourceActionId:id(6),review:structuredClone(base.retake!.review)});
function dispatch(message:unknown,sender:Sender={id:extensionId,url:popup}){return new Promise<Reply>(resolve=>listener(message,sender,resolve));}
function failure(reply:Reply){assert.equal(reply.ok,false);assert.equal(reply.data,undefined);assert(!JSON.stringify(reply).includes(credential));assert(!JSON.stringify(reply).includes('private '));}
function armed(){storage['ossie.capture']={...structuredClone(base),localState:'recording',retake:{...structuredClone(base.retake!),results:[],pending:{sourceActionId:id(6),operationId:op}}};}
if(['arm-recording','final-arm-auth','final-arm-scope','stale-arm-recording','late-arm-new-epoch'].includes(scenario!)){
 delete storage['ossie.capture'];storage['ossie.connection']={...connection,organization:{id:id(2),name:'Original'},project:{id:id(3),organizationId:id(2),name:'Original'}};
 const start=await dispatch({action:'captureStart',kind:'document',reviewedScope:{instanceId:id(4),origin,actorId:id(1),organizationId:id(2),projectId:id(3)}});assert.equal(start.ok,true,start.error);assert.equal((await dispatch({action:'captureReview'})).ok,true);
 const command=arm();command.review.excluded=[{actionId:id(7),instruction:'Excluded',altText:''}];
 if(scenario!.startsWith('final-arm-')||scenario==='late-arm-new-epoch'){
  paired=0;holdAt=2;const wait=new Promise<void>(resolve=>started=resolve),job=dispatch(command);await wait;
  const retained=structuredClone((storage['ossie.capture'] as CaptureRecord).retake!);const writesBefore=writes,requestsBefore=requests;
  if(scenario==='late-arm-new-epoch'){
   const stale = cancel(retained.pending!.operationId);
   assert.equal((await dispatch(stale)).ok,true);const newer=await dispatch(command);assert.equal(newer.ok,true);
   const current=structuredClone((storage['ossie.capture'] as CaptureRecord).retake!);assert.notEqual(current.pending!.operationId,retained.pending!.operationId);
   failure(await dispatch(stale));
   release!();failure(await job);const heartbeat=await dispatch({action:'captureHeartbeat',nonce:boundNonce},{id:extensionId,url:tab.url,tab:{id:11,windowId:12},frameId:0,documentId:'fixture-document'});
   assert.equal(heartbeat.ok,true);assert.deepEqual(heartbeat.data,{recording:true});assert.deepEqual((storage['ossie.capture'] as CaptureRecord).retake,current);
  }else {
  if(scenario==='final-arm-auth')storage['ossie.connection']={...(storage['ossie.connection'] as object),credential:'B'.repeat(43)};
  else {const record=storage['ossie.capture'] as CaptureRecord;record.scope.projectId=id(30);record.serverReceipt!.projectId=id(30);}
  release!();failure(await job);
  const heartbeat=await dispatch({action:'captureHeartbeat',nonce:boundNonce},{id:extensionId,url:tab.url,tab:{id:11,windowId:12},frameId:0,documentId:'fixture-document'});
  assert.equal(heartbeat.ok,true);assert.deepEqual(heartbeat.data,{recording:false});
  assert.deepEqual((storage['ossie.capture'] as CaptureRecord).retake,retained);assert.equal(writes,writesBefore);assert.equal(requests,requestsBefore);
  }
 }else {
 const reply=await dispatch(command);assert.equal(reply.ok,true);const state=reply.data as {status:string;retake:CaptureRecord['retake']};assert.equal(state.status,'recording');assert.equal(state.retake!.pending!.sourceActionId,id(6));assert.equal(state.retake!.results.length,0);assert.equal((storage['ossie.capture'] as CaptureRecord).localState,'recording');
 if(scenario==='stale-arm-recording'){
  failure(await dispatch({...command,captureSessionId:id(30)}));
  const heartbeat=await dispatch({action:'captureHeartbeat',nonce:boundNonce},{id:extensionId,url:tab.url,tab:{id:11,windowId:12},frameId:0,documentId:'fixture-document'});assert.equal(heartbeat.ok,true);assert.deepEqual(heartbeat.data,{recording:true});
 }
 }
}else if(scenario==='choose'){
 const reply=await dispatch(choose(),{id:extensionId,url:`chrome-extension://${extensionId}/sidepanel.html?review#capture`});assert.equal(reply.ok,true);
 const state=reply.data as {retake:CaptureRecord['retake'];scope:CaptureRecord['scope'];status:string};assert.equal(state.status,'reviewing');assert.equal(state.scope.projectId,id(3));assert.deepEqual(state.retake!.review.actions,[{actionId:id(7),instruction:'New instruction',altText:'New description',includeSourceLink:false}]);assert.equal(state.retake!.results[0]!.choice,'candidate');assert.equal(paired,2);
}else if(scenario==='cancel-recording'){
 armed();const reply=await dispatch(cancel());assert.equal(reply.ok,true);assert.equal((storage['ossie.capture'] as CaptureRecord).localState,'reviewing');assert.equal((storage['ossie.capture'] as CaptureRecord).retake!.pending,null);assert.equal(requests,0);
}else if(scenario==='cancel-png'){
 armed();(storage['ossie.capture'] as CaptureRecord).pendingAction={operationId:op,metadata:{instruction:'Fresh',pageTitle:'',sourceUrl:null,viewport:{width:800,height:600},click:{x:.2,y:.3},target:{tag:'button',role:null},capturedAt:'2026-10-05T00:00:00.000Z'},pngDataUrl:'data:image/png;base64,iVBORw0KGgo='};failure(await dispatch(cancel()));assert((storage['ossie.capture'] as CaptureRecord).pendingAction);assert((storage['ossie.capture'] as CaptureRecord).retake!.pending);assert.equal((storage['ossie.capture'] as CaptureRecord).localState,'paused');assert.equal(writes,1);
}else if(scenario==='sender'){
 for(const sender of [{id:extensionId,url:origin},{id:'b'.repeat(32),url:popup},{id:extensionId,url:`chrome-extension://${extensionId}/content.html`}])failure(await dispatch(choose(),sender));assert.equal(reads,0);assert.equal(requests,0);
}else if(scenario==='arguments'){
 let getters=0;const getter=Object.defineProperty(choose(),'replacement',{enumerable:true,get(){getters++;return choose().replacement;}});
 for(const message of [{...choose(),credential:'secret'},{...cancel(),captureSessionId:'../id'},{...arm(),review:{...arm().review,secret:true}},getter])failure(await dispatch(message));assert.equal(getters,0);assert.equal(reads,0);assert.equal(requests,0);
}else if(scenario==='scope'){
 for(const patch of [{credential:null},{user:null},{signoutUnknown:true},{sessionExpiresAt:'2020-01-01T00:00:00.000Z'},{handoff:{exchangeUnknown:true}},{instance:{...connection.instance,id:id(30)}},{user:{id:id(30),name:'Other'}}]){storage['ossie.connection']={...connection,...patch};failure(await dispatch(choose()));}assert.equal(requests,0);assert.equal(writes,0);
}else if(scenario==='record'){
 for(const record of [undefined,{...base,serverReceipt:{...base.serverReceipt!,id:id(30)}},{...base,serverReceipt:{...base.serverReceipt!,recoveryDeadline:'2020-01-01T00:00:00.000Z'}}]){storage['ossie.capture']=record;failure(await dispatch(choose()));}assert.equal(requests,0);assert.equal(writes,0);
}else if(scenario==='arm-restart'){
 storage['ossie.capture']={...structuredClone(base),retake:{...structuredClone(base.retake!),results:[]}};failure(await dispatch(arm()));assert.equal(writes,0);assert.equal(requests,0);
}else if(scenario==='copied'){
 holdAt=1;const wait=new Promise<void>(resolve=>started=resolve),message=choose(),job=dispatch(message);await wait;message.replacement.instruction='Mutated';message.replacement.includeSourceLink=true;release!();assert.equal((await job).ok,true);assert.equal((storage['ossie.capture'] as CaptureRecord).retake!.review.actions[0]!.instruction,'New instruction');assert.equal((storage['ossie.capture'] as CaptureRecord).retake!.review.actions[0]!.includeSourceLink,false);
}else if(['final-auth','final-record','final-scope'].includes(scenario!)){
 holdAt=2;const wait=new Promise<void>(resolve=>started=resolve),job=dispatch(choose());await wait;
 if(scenario==='final-auth')storage['ossie.connection']={...connection,credential:'B'.repeat(43)};
 else if(scenario==='final-record')(storage['ossie.capture'] as CaptureRecord).error='Changed after controller save';
 else {const record=storage['ossie.capture'] as CaptureRecord;record.scope.projectId=id(30);record.serverReceipt!.projectId=id(30);}
 release!();failure(await job);
}else throw Error(`Unknown scenario ${scenario}`);
console.log(JSON.stringify({passed:true,scenario}));
