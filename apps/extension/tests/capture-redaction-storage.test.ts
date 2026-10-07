import {expect,test} from 'bun:test';
import {CaptureStorage,CAPTURE_STORAGE_KEY,validateCaptureRecord,type CaptureStorageAdapter} from '../src/capture-storage';
import type {CaptureRecord} from '../src/capture-types';
const id=(n:number)=>'01K6DECKBR89TE8WT9PS'+String(n).padStart(6,'0');
const uuid='abcdef12-3456-7890-abcd-ef1234567890';
const other='abcdef12-3456-7890-abcd-ef1234567891';
function base():CaptureRecord {
 const scope={instanceId:id(1),origin:'http://localhost:4000',actorId:id(2),organizationId:id(3),projectId:id(4),kind:'document' as const,
  instanceLabel:'Local',organizationName:'Org',projectName:'Project'};
 return {version:1,scope,createOperationId:uuid,localState:'reviewing',pendingAction:null,finish:null,saved:null,error:null,
  serverReceipt:{id:id(5),instanceId:scope.instanceId,origin:scope.origin,organizationId:scope.organizationId,projectId:scope.projectId,kind:scope.kind,
   state:'paused',revision:1,confirmedCount:1,startedAt:'2026-10-08T00:00:00.000Z',updatedAt:'2026-10-08T00:00:00.000Z',
   recoveryDeadline:'2026-11-08T00:00:00.000Z',contentId:null,finishedAt:null}};
}
const pending=()=>({operationId:uuid,proposal:{actionId:id(6),sourceAssetId:id(7),region:{x:.1,y:.2,width:.3,height:.4},confirmation:true as const}});
const result=()=>({operationId:uuid,captureSessionId:id(5),actionId:id(6),sourceAssetId:id(7),assetId:id(8),proposalDigest:'a'.repeat(64),
 width:20,height:12,createdAt:'2026-10-08T00:00:00.000Z'});
function recovery(p:unknown=pending(),results:unknown=[]){return {...base(),redaction:{pending:p,results}};}
function fixture(){
 let stored:Record<string,unknown>={};let fail=false;const writes:unknown[]=[];
 const adapter:CaptureStorageAdapter={get:async()=>structuredClone(stored),set:async value=>{if(fail)throw Error('quota');stored=structuredClone(value);writes.push(value);},remove:async key=>{delete stored[key];}};
 return {store:new CaptureStorage(adapter),adapter,writes,fail:()=>{fail=true;}};
}
test('redaction restart preserves legacy absence, pending intent and confirmed receipts with owned copies',async()=>{
 for(const raw of [base(),recovery(),recovery(null,[result()]),recovery(null,[])]){
  const f=fixture(),original=JSON.stringify(raw);await f.store.save(raw as CaptureRecord,null);
  const restarted=(await new CaptureStorage(f.adapter).read({restart:true}))!;
  expect(JSON.stringify(restarted)).toBe(original);expect(Object.hasOwn(restarted,'redaction')).toBe(Object.hasOwn(raw,'redaction'));
  if('redaction' in raw){
   const changed=raw as ReturnType<typeof recovery>;changed.redaction.results=[{...result(),assetId:id(9)}];
   const copied=restarted as ReturnType<typeof recovery>;copied.redaction.results=[{...result(),assetId:id(10)}];
   expect(JSON.stringify(await f.store.read())).toBe(original);
  }
 }
});
test('pending recovery survives review interruptions but rejects incompatible authority and simultaneous work',()=>{
 for(const localState of ['reviewing','interrupted','paused'] as const)expect(validateCaptureRecord({...recovery(),localState})).toEqual({...recovery(),localState});
 const raw=recovery();
 for(const altered of [
  ...['recording','finalizing','saved'].map(localState=>({...raw,localState})),
  {...raw,serverReceipt:null},...['discarded','expired','finished'].map(state=>({...raw,serverReceipt:{...raw.serverReceipt,state}})),
  {...raw,pendingAction:{operationId:uuid,metadata:{instruction:'Click',pageTitle:'',sourceUrl:null,viewport:{width:20,height:12},click:{x:0,y:0},target:{tag:'button',role:null},capturedAt:'2026-10-08T00:00:00.000Z'},pngDataUrl:'data:image/png;base64,iVBORw0KGgo='}},
  {...raw,finish:{operationId:uuid,proposal:{operationId:uuid,revision:1,destination:{type:'new',kind:'document'},title:'Capture',summary:'',actions:[{actionId:id(6),instruction:'Click',altText:'Page'}]}}}
 ])expect(()=>validateCaptureRecord(altered)).toThrow();
});
test('strict pending intent refuses private authority, missing confirmation and malformed geometry before persistence',async()=>{
 const p=pending();const {confirmation:_,...unconfirmed}=p.proposal;
 for(const bad of [undefined,{}, {...p,operationId:'bad'}, {...p,proposal:unconfirmed},{...p,proposal:{...p.proposal,confirmation:false}},
  {...p,proposal:{...p.proposal,assetId:id(8)}},{...p,proposal:{...p.proposal,region:{...p.proposal.region,width:0}}},
  {...p,proposal:{...p.proposal,region:{...p.proposal.region,secret:'private'}}},{...p,pixels:'private'},
  {...p,proposal:{...p.proposal,sourceAssetId:'bad'}}]){
  const f=fixture(),raw=recovery();raw.redaction.pending=bad;
  await expect(f.store.save(raw as CaptureRecord,null)).rejects.toThrow();expect(f.writes).toHaveLength(0);
 }
});
test('stored results bind the original session and validate distinct bounded receipt identities',()=>{
 const r=result();
 for(const results of [null,{},[r,r],[r,{...r,operationId:other,assetId:id(9)}],[r,{...r,actionId:id(10),sourceAssetId:id(11),assetId:id(12)}],
  [{...r,captureSessionId:id(99)}],[{...r,sourceAssetId:r.assetId}],[{...r,width:0}],[{...r,height:32769}],
  [{...r,proposalDigest:'bad'}],[{...r,createdAt:'yesterday'}],[{...r,credential:'private'}],
  Array.from({length:201},()=>r)])expect(()=>validateCaptureRecord(recovery(null,results))).toThrow();
 expect(()=>validateCaptureRecord({...recovery(null,[r]),serverReceipt:null})).toThrow();
 expect(()=>validateCaptureRecord({...recovery(null,[]),redaction:null})).toThrow();
 let read=false;const getter={...r};Object.defineProperty(getter,'assetId',{enumerable:true,get:()=>{read=true;return id(8);}});
 expect(()=>validateCaptureRecord(recovery(null,[getter]))).toThrow();
 expect(read).toBe(false);
 const accessor=base();Object.defineProperty(accessor,'redaction',{enumerable:true,get:()=>{read=true;return {pending:null,results:[]};}});
 expect(()=>validateCaptureRecord(accessor)).toThrow();expect(read).toBe(false);
 const hidden={...r};Object.defineProperty(hidden,'pixels',{value:'private'});
 for(const altered of [hidden,{...r,[Symbol('private')]:'private'},Object.assign(Object.create({private:true}),r)])
  expect(()=>validateCaptureRecord(recovery(null,[altered]))).toThrow();
 const maximum=Array.from({length:200},(_,n)=>({...r,actionId:id(n+100),operationId:`abcdef12-3456-7890-abcd-${String(n).padStart(12,'0')}`}));
 expect((validateCaptureRecord(recovery(null,maximum)).redaction!.results)).toHaveLength(200);
});
test('pending bytes and confirmed map stay frozen until settlement, without replacing a different capture',async()=>{
 const f=fixture(),confirmed=recovery(null,[result()]) as CaptureRecord;await f.store.save(confirmed,null);
 const raw=recovery(pending(),[result()]) as CaptureRecord;await f.store.save(raw,uuid);
 const original=JSON.stringify(await f.store.read()),writes=f.writes.length;
 for(const altered of [recovery({...pending(),operationId:other},[result()]),recovery({...pending(),proposal:{...pending().proposal,region:{x:0,y:0,width:1,height:1}}},[result()]),
  recovery(pending(),[{...result(),assetId:id(9)}]),{...raw,createOperationId:other}]){
  await expect(f.store.save(altered as CaptureRecord,uuid)).rejects.toThrow();
 }
 expect(JSON.stringify(await f.store.read())).toBe(original);expect(f.writes.length).toBe(writes);
 const settled=recovery(null,[{...result(),assetId:id(9)}]) as CaptureRecord;await f.store.save(settled,uuid);
 const next=recovery({...pending(),operationId:other},settled.redaction!.results) as CaptureRecord;await f.store.save(next,uuid);
 f.fail();await expect(f.store.save({...next,error:'Retry needed'},uuid)).rejects.toThrow();expect(await f.store.read()).toEqual(next);
});
