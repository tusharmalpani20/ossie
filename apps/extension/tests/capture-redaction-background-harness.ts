// Actual background/controller/storage grammar; Chrome and HTTP alone are modeled.
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import type {CaptureRecord} from '../src/capture-types';
const scenario=Bun.argv[2],id=(n:number)=>String(n).padStart(26,'0'),extensionId='a'.repeat(32),origin='https://fixture.example',credential='A'.repeat(43),popup=`chrome-extension://${extensionId}/popup.html`;
const proposal={actionId:id(6),sourceAssetId:id(7),region:{x:.25,y:.25,width:.5,height:.5},confirmation:true as const},knownOperation='3b749df4-2b8a-45b1-89e4-a11f9ce4e613';
const baseConnection={version:1,instance:{id:id(4),origin,label:'Fixture',protocolMajor:1,capture:true},user:{id:id(1),name:'Fixture author'},credential,sessionExpiresAt:'2099-01-01T00:00:00.000Z',organization:{id:id(20),name:'Other Organization'},project:{id:id(21),organizationId:id(20),name:'Other Project'},handoff:null,signoutUnknown:false};
const baseRecord:CaptureRecord={version:1,scope:{instanceId:id(4),origin,actorId:id(1),organizationId:id(2),projectId:id(3),kind:'document',instanceLabel:'Fixture',organizationName:'Original Organization',projectName:'Original Project'},createOperationId:'3b749df4-2b8a-45b1-89e4-a11f9ce4e612',serverReceipt:{id:id(5),instanceId:id(4),origin,organizationId:id(2),projectId:id(3),kind:'document',state:'paused',revision:2,confirmedCount:1,startedAt:'2026-01-01T00:00:00.000Z',updatedAt:'2026-01-01T00:00:00.000Z',recoveryDeadline:'2099-01-01T00:00:00.000Z',contentId:null,finishedAt:null},localState:'reviewing',pendingAction:null,finish:null,saved:null,error:null};
const receipt=(operationId:string,p=proposal)=>({operationId,captureSessionId:id(5),actionId:p.actionId,sourceAssetId:p.sourceAssetId,assetId:id(8),proposalDigest:createHash('sha256').update(JSON.stringify({captureSessionId:id(5),...p})).digest('hex'),width:800,height:600,createdAt:'2026-10-08T00:00:00.000Z'});
const storage:Record<string,unknown>={'ossie.connection':structuredClone(baseConnection),'ossie.capture':structuredClone(baseRecord)};
let reads=0,writes=0,paired=0,posts=0,checks=0,requests=0,failWrite=false,loseResponse=false, httpStatus=0;
let holdResponse=false,holdFinal=false,started:(()=>void)|null=null,release:(()=>void)|null=null;
let lastReceipt:ReturnType<typeof receipt>|null=null;
type Reply={ok:boolean;data?:unknown;error?:string;status?:number;fields?:unknown};type Sender={id:string;url:string;tab?:{id:number};frameId?:number};let listener!:(message:unknown,sender:Sender,respond:(r:Reply)=>void)=>boolean;
(globalThis as unknown as {chrome:unknown}).chrome={storage:{local:{setAccessLevel:async()=>{},get:async(keys:string|string[])=>{reads++;if(Array.isArray(keys)){assert.deepEqual(keys,['ossie.connection','ossie.capture']);paired++;if(holdFinal&&paired===2){started!();await new Promise<void>(resolve=>release=resolve);}}return structuredClone(storage);},set:async(value:Record<string,unknown>)=>{writes++;if(failWrite&&Object.hasOwn(value,'ossie.capture'))throw Error(`private device diagnostic ${credential}`);Object.assign(storage,structuredClone(value));},remove:async(key:string)=>{delete storage[key];}}},permissions:{contains:async()=>true},commands:{getAll:async()=>[]},runtime:{id:extensionId,getURL:(path:string)=>`chrome-extension://${extensionId}/${path}`,onMessage:{addListener:(fn:typeof listener)=>listener=fn}}};
globalThis.fetch=(async(input:RequestInfo|URL,options?:RequestInit)=>{
 requests++;const url=new URL(String(input));assert.equal(url.origin,origin);assert.equal(options?.credentials,'omit');assert.equal(options?.redirect,'error');
 if(url.pathname==='/.well-known/ossie')return Response.json({instance:{id:id(4),origin},protocol:{major:1}});
 assert.equal(new Headers(options?.headers).get('Authorization'),`Bearer ${credential}`);
 if(url.pathname===`/api/extension/capture-sessions/${id(5)}`)return Response.json({captureSession:(storage['ossie.capture'] as CaptureRecord).serverReceipt});
 const redaction=/\/redactions\/([0-9a-f-]+)$/.exec(url.pathname);
 if(redaction){const operationId=redaction[1]!;const record=storage['ossie.capture'] as CaptureRecord;
  assert.equal(record.redaction?.pending?.operationId,operationId,'proposal must be durably stored before request');
  if(options?.method==='POST'){posts++;if(httpStatus)return Response.json({error:`private rejected ${credential} ${origin}/secret`},{status:httpStatus});const sent=JSON.parse(String(options.body));assert.deepEqual(sent,proposal);lastReceipt=receipt(operationId,sent);if(loseResponse){loseResponse=false;throw Error(`private network diagnostic ${credential} ${origin}/secret`);}}
  else{checks++;assert.deepEqual([...url.searchParams.keys()].sort(),['actionId','proposalDigest','sourceAssetId']);assert.equal(url.searchParams.get('proposalDigest'),receipt(operationId).proposalDigest);assert.equal(options?.method,'GET');}
  if(holdResponse){started!();await new Promise<void>(resolve=>release=resolve);}
  return Response.json(options?.method==='POST'?{operation:lastReceipt,recovered:false}:{operation:lastReceipt});
 }
 if(url.pathname===`/api/extension/capture-sessions/${id(5)}/actions/${id(6)}/redactions/${knownOperation}/thumbnail`){if(holdResponse){started!();await new Promise<void>(resolve=>release=resolve);}return new Response(new Uint8Array([1,2,3]),{headers:{'Content-Type':'image/webp','X-Ossie-Source-Width':'800','X-Ossie-Source-Height':'600'}});}
 if(url.pathname===`/api/extension/capture-sessions/${id(5)}/actions/${id(6)}/thumbnail`)return new Response(new Uint8Array([1,2,3]),{headers:{'Content-Type':'image/webp'}});
 throw Error(`Unexpected modeled route ${url.pathname}`);
}) as typeof fetch;
await import('../src/background.ts');
const create=()=>({action:'captureCreateRedaction',captureSessionId:id(5),proposal:structuredClone(proposal)}),check=()=>({action:'captureCheckRedaction',captureSessionId:id(5)}),preview=()=>({action:'capturePreview',captureSessionId:id(5),actionId:id(6),redactionOperationId:knownOperation});
function dispatch(message:unknown,sender:Sender={id:extensionId,url:popup}){return new Promise<Reply>(resolve=>listener(message,sender,resolve));}
function failure(reply:Reply){assert.equal(reply.ok,false);assert.equal(reply.data,undefined);assert(!JSON.stringify(reply).includes(credential));assert(!JSON.stringify(reply).includes('private '));assert(!JSON.stringify(reply).includes('/secret'));}
function known(){storage['ossie.capture']={...structuredClone(baseRecord),redaction:{pending:null,results:[receipt(knownOperation)]}};}
if(scenario==='valid'){
 const reply=await dispatch(create(),{id:extensionId,url:`chrome-extension://${extensionId}/sidepanel.html?review#capture`});assert.equal(reply.ok,true);const state=reply.data as {scope:CaptureRecord['scope'];redaction:CaptureRecord['redaction']};assert.equal(state.scope.projectId,id(3));assert.deepEqual(state.redaction?.results,[lastReceipt]);assert.equal(state.redaction?.pending,null);assert.equal(posts,1);assert.equal(checks,0);assert.equal(paired,2);assert(!JSON.stringify(reply).includes(credential));
}else if(scenario==='sender'){
 for(const sender of [{id:extensionId,url:origin,tab:{id:1},frameId:1},{id:'b'.repeat(32),url:popup},{id:extensionId,url:`chrome-extension://${extensionId}/content.html`}])failure(await dispatch(create(),sender));assert.equal(reads,0);assert.equal(requests,0);
}else if(scenario==='arguments'){
 let getters=0;const accessor=Object.defineProperty(create(),'proposal',{enumerable:true,get(){getters++;return proposal;}}),actionGetter=Object.defineProperty(create(),'action',{enumerable:true,get(){getters++;return 'captureCreateRedaction';}});
 for(const message of [{...create(),credential:'private'},{...create(),captureSessionId:'../session'},{...create(),proposal:{...proposal,assetId:id(9)}},{...create(),proposal:{...proposal,confirmation:false}},{...create(),proposal:{...proposal,region:{...proposal.region,width:0}}},{...check(),proposal},{...preview(),path:'/arbitrary'},{...preview(),redactionOperationId:'../operation'},accessor,actionGetter,Object.assign(Object.create({custom:true}),create())])failure(await dispatch(message));assert.equal(getters,0);assert.equal(reads,0);assert.equal(requests,0);
}else if(scenario==='scope'){
 for(const patch of [{credential:null},{user:null},{signoutUnknown:true},{sessionExpiresAt:'2020-01-01T00:00:00.000Z'},{handoff:{verifier:credential,credential,challenge:credential,credentialDigest:'0'.repeat(64),exchangeUnknown:false}},{instance:{...baseConnection.instance,id:id(30)}},{user:{id:id(30),name:'Other'}}]){storage['ossie.connection']={...baseConnection,...patch};failure(await dispatch(create()));}assert.equal(requests,0);
}else if(scenario==='record'){
 for(const record of [undefined,{...baseRecord,serverReceipt:{...baseRecord.serverReceipt!,id:id(30)}},{...baseRecord,serverReceipt:{...baseRecord.serverReceipt!,recoveryDeadline:'2020-01-01T00:00:00.000Z'}},{...baseRecord,localState:'recording'}]){storage['ossie.capture']=record;failure(await dispatch(create()));}assert.equal(requests,0);
}else if(scenario==='recovery'){
 loseResponse=true;failure(await dispatch(create()));const pending=(storage['ossie.capture'] as CaptureRecord).redaction?.pending;assert(pending);assert.equal(posts,1);const reply=await dispatch(check());assert.equal(reply.ok,true);assert.equal(posts,1);assert.equal(checks,1);assert.equal((reply.data as {redaction:CaptureRecord['redaction']}).redaction?.pending,null);
}else if(scenario==='null-recovery'){
 loseResponse=true;failure(await dispatch(create()));lastReceipt=null;const reply=await dispatch(check());assert.equal(reply.ok,true);assert.equal(posts,1);assert.equal(checks,1);assert.equal((reply.data as {redaction:CaptureRecord['redaction']}).redaction?.pending,null);assert.deepEqual((storage['ossie.capture'] as CaptureRecord).redaction?.results,[]);
}else if(scenario==='http-error'){
 httpStatus=403;const reply=await dispatch(create());failure(reply);assert.equal(reply.status,403);assert.equal(posts,1);
 const state=await dispatch({action:'captureState'});assert.equal(state.ok,true);assert(!JSON.stringify(state).includes(credential),'saved state must not expose the credential');assert(!JSON.stringify(state).includes('/secret'),'saved state must not expose authenticated URLs');assert(!JSON.stringify(state).includes('private rejected'));assert((state.data as {redaction:CaptureRecord['redaction']}).redaction?.pending);
}else if(scenario==='preview'){
 known();const before=JSON.stringify(storage),reply=await dispatch(preview());assert.equal(reply.ok,true);assert.deepEqual(reply.data,{dataUrl:'data:image/webp;base64,AQID',source:{width:800,height:600}});assert.equal(JSON.stringify(storage),before);assert.equal(paired,2);assert.equal(writes,0);
 const count=requests;for(const message of [{...preview(),redactionOperationId:'3b749df4-2b8a-45b1-89e4-a11f9ce4e614'},{...preview(),actionId:id(30)}])failure(await dispatch(message));assert.equal(requests,count);
 assert.equal((await dispatch({action:'capturePreview',actionId:id(6)})).ok,true);
}else if(scenario==='storage-fail'){
 failWrite=true;failure(await dispatch(create()));assert.equal(posts,0);assert.equal((storage['ossie.capture'] as CaptureRecord).redaction,undefined);
}else if(scenario==='copied'){
 const message=create(),job=dispatch(message);message.proposal.region.x=.125;message.proposal.actionId=id(30);assert.equal((await job).ok,true);assert.equal(posts,1);
}else if(['create-final-auth','create-final-record','check-final-auth','check-final-record'].includes(scenario!)){
 if(scenario!.startsWith('check')){loseResponse=true;failure(await dispatch(create()));}paired=0;holdFinal=true;
 const wait=new Promise<void>(resolve=>started=resolve),job=dispatch(scenario!.startsWith('check')?check():create());await wait;
 if(scenario!.endsWith('auth'))storage['ossie.connection']={...baseConnection,credential:'B'.repeat(43)};else storage['ossie.capture']={...(storage['ossie.capture'] as CaptureRecord),error:'Changed after controller save'};
 release!();failure(await job);assert.equal(posts,1);assert.equal(checks,scenario!.startsWith('check')?1:0);
}else if(['late-auth','late-record','final-auth','final-record'].includes(scenario!)){
 known();holdResponse=scenario!.startsWith('late');holdFinal=scenario!.startsWith('final');const wait=new Promise<void>(resolve=>started=resolve),job=dispatch(preview());await wait;
 if(scenario!.endsWith('auth'))storage['ossie.connection']={...baseConnection,credential:'B'.repeat(43)};else storage['ossie.capture']={...(storage['ossie.capture'] as CaptureRecord),error:'Changed during private preview'};
 release!();failure(await job);assert.equal(writes,0);
}else throw Error(`Unknown scenario ${scenario}`);
console.log(JSON.stringify({passed:true,scenario}));
