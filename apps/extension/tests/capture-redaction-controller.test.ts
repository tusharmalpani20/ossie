import {expect,test} from 'bun:test';
import {createHash} from 'node:crypto';
import {canonicalCaptureRedactionProposal,type CaptureRedactionProposal} from '@ossie/shared';
import {CaptureController} from '../src/capture-controller';
import {CaptureStorage,CAPTURE_STORAGE_KEY,type CaptureStorageAdapter} from '../src/capture-storage';
import {CaptureError,type CaptureTransport} from '../src/capture-transport';
import type {CaptureRecord,CaptureScope,PageBinding} from '../src/capture-types';
const id=(n:number)=>'01K6DECKBR89TE8WT9PS'+String(n).padStart(6,'0');
const uuid='abcdef12-3456-7890-abcd-ef1234567890';
const proposal=():CaptureRedactionProposal=>({actionId:id(6),sourceAssetId:id(7),region:{x:.1,y:.2,width:.3,height:.4},confirmation:true});
function deferred<T>(){let resolve!:(value:T)=>void;const promise=new Promise<T>(yes=>resolve=yes);return {resolve,promise};}
async function fixture(kind:'document'|'demo'='document',existing=false){
 const destination=kind==='document'?{type:'existing' as const,kind,contentId:id(10),expectedGeneration:1,expectedRevision:1,placement:{sectionId:id(11),previousBlockId:null,nextBlockId:null}}
  :{type:'existing' as const,kind,contentId:id(10),expectedGeneration:1,expectedRevision:1,placement:{chapterId:id(11),previousScreenId:null,nextScreenId:null}};
 const scope:CaptureScope={instanceId:id(1),origin:'http://localhost:4000',actorId:id(2),organizationId:id(3),projectId:id(4),kind,
  instanceLabel:'Local',organizationName:'Org',projectName:'Project',...(existing?{destination}:{})};
 const server={id:id(5),instanceId:scope.instanceId,origin:scope.origin,organizationId:scope.organizationId,projectId:scope.projectId,kind,state:'paused' as const,
  revision:1,confirmedCount:1,startedAt:'2026-10-08T00:00:00.000Z',updatedAt:'2026-10-08T00:00:00.000Z',recoveryDeadline:'2099-10-08T00:00:00.000Z',contentId:null,finishedAt:null,...(existing?{destination}:{})};
 const initial:CaptureRecord={version:1,scope,serverReceipt:server,createOperationId:uuid,localState:'reviewing',pendingAction:null,finish:null,saved:null,error:null};
 let stored:Record<string,unknown>={};let quota=false;
 const control={offline:false,write:async(_value:Record<string,unknown>)=>{},post:async(_operation:string,_proposal:CaptureRedactionProposal):Promise<unknown>=>null,
  get:async():Promise<unknown>=>({operation:null}),read:async()=>{},session:server};
 const adapter:CaptureStorageAdapter={get:async()=>{await control.read();return structuredClone(stored);},set:async value=>{if(quota)throw Error('quota');stored=structuredClone(value);await control.write(value);},remove:async key=>{delete stored[key];}};
 const storage=new CaptureStorage(adapter);await storage.save(initial,null);
 const calls:{action:string;body?:unknown}[]=[];
 function receipt(operationId:string,p:CaptureRedactionProposal){return {operationId,captureSessionId:server.id,actionId:p.actionId,sourceAssetId:p.sourceAssetId,assetId:id(8),
  proposalDigest:createHash('sha256').update(canonicalCaptureRedactionProposal({captureSessionId:server.id,...p})).digest('hex'),width:20,height:12,createdAt:'2026-10-08T00:00:00.000Z'};}
 control.post=async(operationId,p)=>({operation:receipt(operationId,p),recovered:false});
 const network={json:async<T>(actual:CaptureScope,path:string,body?:unknown):Promise<T>=>{
  expect(actual).toEqual(scope);calls.push({action:path,body:structuredClone(body)});
  if(control.offline)throw new CaptureError('Offline');
  if(path.endsWith('/destination-review'))return {captureSessionId:server.id,captureRevision:1,confirmedCount:1,destination,
   review:{content:{id:destination.contentId,projectId:scope.projectId,kind,title:'Draft',generation:1,revision:1},
    gap:{kind,parent:{id:id(11),title:'Parent',position:1},position:1,previous:null,next:null}}} as T;
  if(path.endsWith('/finish')){expect((await storage.read())!.finish!.proposal).toEqual(body);return {content:{id:existing?destination.contentId:id(10),projectId:scope.projectId,kind,title:'Saved'}} as T;}
  return {captureSession:structuredClone(control.session)} as T;
 },createRedaction:async(actual:CaptureScope,session:string,operation:string,p:CaptureRedactionProposal)=>{
  expect(actual).toEqual(scope);expect(session).toBe(server.id);calls.push({action:'POST',body:structuredClone(p)});
  expect((await storage.read())!.redaction!.pending).toEqual({operationId:operation,proposal:p});return control.post(operation,p);
 },checkRedaction:async(actual:CaptureScope,session:string,operation:string,p:CaptureRedactionProposal)=>{
  expect(actual).toEqual(scope);expect(session).toBe(server.id);calls.push({action:'GET',body:{operation,p:structuredClone(p)}});return control.get();
 },preview:async(_scope:CaptureScope,_session:string,action:string,operation?:string)=>{calls.push({action:'preview',body:{action,operation}});return {dataUrl:'data:image/png;base64,test',width:20,height:12};}};
 let binding!:PageBinding,pixels=0;
 const snapshot={href:'https://synthetic.test/',title:'Synthetic',viewport:{width:20,height:12},scroll:{x:0,y:0}};
 const browser={currentTab:async()=>({id:7,windowId:9,url:snapshot.href,title:'Synthetic'}),
  bindCapturePage:async(tabId:number,windowId:number,nonce:string)=>{binding={tabId,windowId,nonce,documentId:'synthetic'};return {binding,snapshot};},
  setCapturePageEnabled:async()=>{},capturePagePixels:async()=>{pixels++;return 'data:image/png;base64,iVBORw0KGgo=';}};
 const controller=()=>new CaptureController(storage,network as unknown as CaptureTransport,async()=>scope,browser);
 return {storage,controller,control,calls,initial,receipt,destination,binding:()=>binding,pixels:()=>pixels,clear:()=>storage.clear(uuid),quota:()=>{quota=true;},inject:(value:CaptureRecord)=>{stored[CAPTURE_STORAGE_KEY]=structuredClone(value);}};
}
test('both-kind creation persists owned intent before POST and exposes copied results for new/existing captures',async()=>{
 for(const kind of ['document','demo'] as const)for(const existing of [false,true]){
  const f=await fixture(kind,existing),c=f.controller(),p=proposal(),gate=deferred<void>();let waiting=true;
  f.control.read=async()=>{if(waiting){waiting=false;await gate.promise;}};
  const job=c.createRedaction(id(5),p);p.region.x=.9;gate.resolve();
  const state=await job;expect(state!.redaction!.results[0]!.assetId).toBe(id(8));expect(f.calls.find(call=>call.action==='POST')!.body).toEqual(proposal());
  state!.redaction!.results[0]!.assetId=id(99);expect((await f.storage.read())!.redaction!.results[0]!.assetId).toBe(id(8));
  expect((await f.storage.read())!.redaction!.pending).toBeNull();
 }
});
test('malformed creation and failed pending persistence never submit or replace durable state',async()=>{
 const f=await fixture(),c=f.controller();
 for(const bad of [null,{...proposal(),confirmation:false},{...proposal(),assetId:id(8)}])await expect(c.createRedaction(id(5),bad)).rejects.toThrow();
 expect(f.calls).toHaveLength(0);f.quota();await expect(c.createRedaction(id(5),proposal())).rejects.toThrow();expect(f.calls.some(call=>call.action==='POST')).toBe(false);
});
test('lost success retains exact pending and restart Check recovers by GET without another POST',async()=>{
 const f=await fixture(),c=f.controller();let saved:unknown;
 f.control.post=async(operation,p)=>{saved={operation:f.receipt(operation,p)};throw new CaptureError('Lost response');};
 await expect(c.createRedaction(id(5),proposal())).rejects.toThrow();const pending=(await f.storage.read())!.redaction!.pending!;
 await expect(c.createRedaction(id(5),{...proposal(),region:{x:0,y:0,width:1,height:1}})).rejects.toThrow();
 f.control.get=async()=>saved;const state=await f.controller().check();expect(state!.redaction!.pending).toBeNull();
 expect(f.calls.filter(call=>call.action==='POST')).toHaveLength(1);expect(f.calls.filter(call=>call.action==='GET')).toHaveLength(1);
 expect(f.calls.find(call=>call.action==='GET')!.body).toEqual({operation:pending.operationId,p:pending.proposal});
});
test('ordinary Check records failure on its pending item and never changes a replacement capture',async()=>{
 const f=await fixture(),c=f.controller();f.control.post=async()=>{throw new CaptureError('Lost');};await expect(c.createRedaction(id(5),proposal())).rejects.toThrow();
 const pending=structuredClone((await f.storage.read())!.redaction!.pending);
 f.control.get=async()=>{throw new CaptureError('Offline exact check');};await expect(c.check()).rejects.toThrow();
 expect((await f.storage.read())!.redaction!.pending).toEqual(pending);expect((await f.storage.read())!.error).toBe('The redaction result could not be confirmed. Check the original capture and your access before creating another copy.');
 const gate=deferred<void>(),entered=deferred<void>();f.control.get=async()=>{entered.resolve();await gate.promise;return {operation:null};};
 const job=c.check();await entered.promise;const next={...f.initial,createOperationId:'abcdef12-3456-7890-abcd-ef1234567891'};f.inject(next);gate.resolve();
 await expect(job).rejects.toThrow();expect(await f.storage.read()).toEqual(next);
});
test('explicit missing check and definitive rejection require another explicit Create without automatic POST',async()=>{
 for(const status of [0,409,422]){
  const f=await fixture(),c=f.controller();f.control.post=async()=>{throw new CaptureError('Refused',status);};
  if(status===0){await expect(c.createRedaction(id(5),proposal())).rejects.toThrow();await c.checkRedaction(id(5));}
  else await c.createRedaction(id(5),proposal());
  const value=(await f.storage.read())!;expect(value.redaction!.pending).toBeNull();expect(value.error).toContain('explicit');expect(value.localState).toBe('reviewing');
  expect(f.calls.filter(call=>call.action==='POST')).toHaveLength(1);expect(f.calls.filter(call=>call.action==='GET')).toHaveLength(1);
 }
});
test('foreign or malformed results and unavailable GET retain pending, while late replaced captures remain untouched',async()=>{
 for(const alteration of [{captureSessionId:id(99)},{actionId:id(99)},{sourceAssetId:id(99)},{proposalDigest:'a'.repeat(64)},{assetId:id(7)}]){
  const f=await fixture(),c=f.controller();f.control.post=async(operation,p)=>({operation:{...f.receipt(operation,p),...alteration},recovered:false});
  await expect(c.createRedaction(id(5),proposal())).rejects.toThrow();expect((await f.storage.read())!.redaction!.pending).not.toBeNull();
  f.control.get=async()=>{throw new CaptureError('Offline');};await expect(c.checkRedaction(id(5))).rejects.toThrow();expect((await f.storage.read())!.redaction!.pending).not.toBeNull();
 }
 const f=await fixture(),c=f.controller(),gate=deferred<void>(),entered=deferred<void>();f.control.post=async(operation,p)=>{entered.resolve();await gate.promise;return {operation:f.receipt(operation,p),recovered:false};};
 const job=c.createRedaction(id(5),proposal());await entered.promise;const next={...f.initial,createOperationId:'abcdef12-3456-7890-abcd-ef1234567891'};f.inject(next);gate.resolve();
 await expect(job).rejects.toThrow();expect(await f.storage.read()).toEqual(next);
 expect(f.calls.filter(call=>call.action==='GET')).toHaveLength(0);
});
test('a live recording rejects Create without pausing, and pending recovery blocks bound capture events before pixels',async()=>{
 const old=globalThis.chrome;(globalThis as unknown as {chrome:unknown}).chrome={runtime:{id:'synthetic-extension'}};
 try{
  const f=await fixture();await f.clear();const c=f.controller();await c.start('document');const binding=f.binding();
  const sender={id:'synthetic-extension',tab:{id:7,windowId:9},frameId:0,documentId:'synthetic'} as chrome.runtime.MessageSender;
  await expect(c.createRedaction(id(5),proposal())).rejects.toThrow();expect(c.heartbeat(sender,binding.nonce).recording).toBe(true);
  const record=(await f.storage.read())!;record.localState='paused';record.redaction={pending:{operationId:uuid,proposal:proposal()},results:[]};f.inject(record);
  await expect(c.event({action:'captureEvent',nonce:binding.nonce,event:'click',
   metadata:{instruction:'Click',pageTitle:'Synthetic',sourceUrl:'https://synthetic.test/',viewport:{width:20,height:12},click:{x:0,y:0},target:{tag:'button',role:null},capturedAt:'2026-10-08T00:00:00.000Z'},
   snapshot:{href:'https://synthetic.test/',title:'Synthetic',viewport:{width:20,height:12},scroll:{x:0,y:0}}},sender)).rejects.toThrow();
  expect(f.pixels()).toBe(0);expect((await f.storage.read())!.redaction!.pending!.operationId).toBe(uuid);
 }finally{(globalThis as unknown as {chrome:unknown}).chrome=old;}
});
test('a stale redaction Check cannot pause replacement recording, and a current check without pending work leaves recording active',async()=>{
 const old=globalThis.chrome;(globalThis as unknown as {chrome:unknown}).chrome={runtime:{id:'synthetic-extension'}};
 try{
  const f=await fixture();await f.clear();f.control.session={...f.control.session,id:id(99)};
  const c=f.controller();await c.start('document');const binding=f.binding();
  const sender={id:'synthetic-extension',tab:{id:7,windowId:9},frameId:0,documentId:'synthetic'} as chrome.runtime.MessageSender;
  await expect(c.checkRedaction(id(5))).rejects.toThrow();
  expect(c.heartbeat(sender,binding.nonce).recording).toBe(true);expect((await c.state())!.status).toBe('recording');
  expect((await c.checkRedaction(id(99)))!.status).toBe('recording');expect(c.heartbeat(sender,binding.nonce).recording).toBe(true);
  expect(f.calls.filter(call=>call.action==='GET')).toHaveLength(0);
 }finally{(globalThis as unknown as {chrome:unknown}).chrome=old;}
});
test('pending work blocks Resume, Finish and Review while explicit offline discard remains available',async()=>{
 const f=await fixture(),c=f.controller();f.control.post=async()=>{throw new CaptureError('Lost');};await expect(c.createRedaction(id(5),proposal())).rejects.toThrow();
 await expect(c.resume()).rejects.toThrow();await expect(c.review()).rejects.toThrow();await expect(c.finish({title:'Draft',summary:'',actions:[{actionId:id(6),instruction:'Click',altText:'Image'}]})).rejects.toThrow();
 f.control.offline=true;expect(await c.discard()).toBeNull();expect(await f.storage.read()).toBeNull();
});
test('derived preview requires a known same-action receipt and both-kind Finish freezes its selection then clears recovery',async()=>{
 for(const kind of ['document','demo'] as const)for(const existing of [false,true]){
 const f=await fixture(kind,existing),c=f.controller();await c.createRedaction(id(5),proposal());const operation=(await f.storage.read())!.redaction!.results[0]!.operationId;
 await expect(c.preview(id(6),uuid)).rejects.toThrow();await expect(c.preview(id(99),operation)).rejects.toThrow();await c.preview(id(6),operation);await c.preview(id(6));
 const actions=[{actionId:id(6),instruction:'Click',altText:'Image',redactionOperationId:operation}];
 const p=existing?{destination:f.destination,actions}:{title:'Draft',summary:'',actions};const gate=deferred<void>();let first=true;
 f.control.read=async()=>{if(first){first=false;await gate.promise;}};const job=c.finish(p);p.actions[0]!.redactionOperationId=uuid;gate.resolve();await job;
 const body=f.calls.find(call=>call.action.endsWith('/finish'))!.body as {actions:{redactionOperationId:string}[]};expect(body.actions[0]!.redactionOperationId).toBe(operation);
 expect(Object.hasOwn((await f.storage.read())!,'redaction')).toBe(false);
 }
});
test('creation refuses stale session, closed capture and recording state before submitting',async()=>{
 for(const expected of ['invalid',id(99)]){const f=await fixture();await expect(f.controller().createRedaction(expected,proposal())).rejects.toThrow();expect(f.calls).toHaveLength(0);}
 const replaced=await fixture();replaced.control.session={...replaced.control.session,id:id(99)};
 await expect(replaced.controller().createRedaction(id(5),proposal())).rejects.toThrow();expect((await replaced.storage.read())!.redaction).toBeUndefined();
 for(const localState of ['recording','paused','interrupted','finalizing'] as const){
  const f=await fixture();f.inject({...f.initial,localState});await expect(f.controller().createRedaction(id(5),proposal())).rejects.toThrow();expect(f.calls.some(call=>call.action==='POST')).toBe(false);
 }
 const expired=await fixture();expired.control.session={...expired.control.session,recoveryDeadline:'2020-01-01T00:00:00.000Z'};
 await expect(expired.controller().createRedaction(id(5),proposal())).rejects.toThrow();expect((await expired.storage.read())!.redaction).toBeUndefined();
});
test('queued persistence cannot revise intent and a later confirmed receipt replaces only its action',async()=>{
 const f=await fixture(),c=f.controller(),p=proposal(),gate=deferred<void>(),entered=deferred<void>();let blocked=false;
 f.control.write=async value=>{if(!blocked&&(value[CAPTURE_STORAGE_KEY] as CaptureRecord).redaction?.pending){blocked=true;entered.resolve();await gate.promise;}};
 const job=c.createRedaction(id(5),p);await entered.promise;p.region.width=.9;gate.resolve();await job;
 expect(f.calls.find(call=>call.action==='POST')!.body).toEqual(proposal());
 f.control.post=async(operation,p)=>({operation:{...f.receipt(operation,p),assetId:id(9)},recovered:false});await c.createRedaction(id(5),proposal());
 expect((await f.storage.read())!.redaction!.results).toHaveLength(1);expect((await f.storage.read())!.redaction!.results[0]!.assetId).toBe(id(9));
});
