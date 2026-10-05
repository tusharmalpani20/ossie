import {expect,test,spyOn} from 'bun:test';
import type {CaptureSnapshot} from '../src/capture-ui-types';
import type {ConnectionState} from '../src/extension-types';
import type {CaptureFinishDestinationReview,CaptureDestination} from '@ossie/shared';
import {CaptureFinishReviewClient} from '../src/capture-finish-review-client';
const id=(n:number)=>String(n).padStart(26,'0');
function fixture(kind:'document'|'demo'='document',empty=false){
 const destination:Extract<CaptureDestination,{type:'existing'}>=kind==='document'
  ?{type:'existing',kind,contentId:id(10),expectedGeneration:2,expectedRevision:7,placement:{sectionId:id(11),previousBlockId:empty?null:id(12),nextBlockId:empty?null:id(13)}}
  :{type:'existing',kind,contentId:id(10),expectedGeneration:2,expectedRevision:7,placement:{chapterId:id(11),previousScreenId:empty?null:id(12),nextScreenId:empty?null:id(13)}};
 const connection:ConnectionState={instance:{id:id(4),origin:'https://fixture.example',label:'Local',protocolMajor:1,capture:true},
  user:{id:id(1),name:'Author',email:'test@example.test'},sessionExpiresAt:'2099-01-01T00:00:00Z',organization:null,project:null,
  pendingSignIn:false,exchangeUnknown:false,signoutUnknown:false};
 const capture:CaptureSnapshot={scope:{instanceId:id(4),origin:'https://fixture.example',actorId:id(1),organizationId:id(2),projectId:id(3),
  kind,instanceLabel:'Local',organizationName:'Original Organization',projectName:'Original Project',destination},
  session:{id:id(5),state:'paused',revision:4,confirmedCount:2,contentId:null},status:'reviewing',pending:false,finishUnknown:false,
  error:null,shortcut:null,saved:null};
 const receipt:CaptureFinishDestinationReview={captureSessionId:id(5),captureRevision:4,confirmedCount:2,destination:{...destination,expectedGeneration:3,expectedRevision:9},
  review:{content:{id:id(10),projectId:id(3),kind,title:' Current saved Draft ',generation:3,revision:9},gap:{kind,parent:{id:id(11),title:' Review sources ',position:1},position:empty?1:2,
   previous:empty?null:{id:id(12),type:kind==='document'?'step':'screen',title:'Open sources',position:1,ordinal:1},
   next:empty?null:{id:id(13),type:kind==='document'?'step':'screen',title:'Compare sources',position:2,ordinal:2}}}};
 return {connection,capture,receipt};
}
function deferred(){let resolve!:(raw:unknown)=>void,reject!:(error:unknown)=>void;const promise=new Promise<unknown>((yes,no)=>{resolve=yes;reject=no;});return {promise,resolve,reject};}
const failure=(status:number)=>Object.assign(new Error('private diagnostic'),{status});

test('both kinds check only the original session and copy refreshed fences, native labels and empty/populated gaps',async()=>{
 for(const kind of ['document','demo'] as const)for(const empty of [false,true]){
  const f=fixture(kind,empty),calls:unknown[]=[];
  const client=new CaptureFinishReviewClient(f.connection,f.capture,()=>{},()=>{},async(action,args)=>{calls.push([action,args]);return f.receipt;});
  expect(client.view.status).toBe('idle');expect(client.view.review).toBeNull();
  await client.check();expect(calls).toEqual([['captureFinishDestinationReview',{}]]);
  expect(client.view.status).toBe('ready');expect(client.view.review).toEqual(f.receipt);
  client.view.review!.review.content.title='Mutated';expect(client.view.review!.review.content.title).toBe(' Current saved Draft ');
  expect(f.capture.scope.destination!.expectedRevision).toBe(7);
  client.dispose();expect(client.view.review).toBeNull();
 }
});
test('original context is owned before reads; caller mutation cannot change its binding',async()=>{
 const f=fixture(),pending=deferred();const client=new CaptureFinishReviewClient(f.connection,f.capture,()=>{},()=>{},()=>pending.promise);
 const check=client.check();f.capture.scope.projectId=id(30);f.capture.session!.revision=6;f.capture.scope.destination!.contentId=id(30);
 f.connection.user!.id=id(30);pending.resolve(f.receipt);await check;
 expect(client.view.status).toBe('ready');expect(client.view.review).toEqual(f.receipt);
});
test('pending, finished, wrong author/instance/origin, expired sign-in and malformed original bindings do not read',async()=>{
 const base=fixture();let calls=0;
 const captures=[null,{...base.capture,pending:true},{...base.capture,finishUnknown:true},{...base.capture,status:'recording'},
  {...base.capture,saved:{id:id(10),kind:'document',title:'Saved',portalPath:'/saved'}},
  {...base.capture,session:{...base.capture.session,state:'finished'}},{...base.capture,session:{...base.capture.session,confirmedCount:0}},
  {...base.capture,scope:{...base.capture.scope,destination:{type:'new',kind:'document'}}}];
 for(const capture of captures){const client=new CaptureFinishReviewClient(base.connection,capture as CaptureSnapshot|null,()=>{},()=>{},async()=>{calls++;return base.receipt;});
  await client.check();expect(client.view.status).toBe('unavailable');expect(client.view.review).toBeNull();}
 for(const patch of [{user:null},{user:{...base.connection.user,id:id(30)}},{signoutUnknown:true},{pendingSignIn:true},{exchangeUnknown:true},
  {sessionExpiresAt:'2020-01-01T00:00:00Z'},{instance:{...base.connection.instance,id:id(30)}},{instance:{...base.connection.instance,origin:'https://other.example'}}]){
  const client=new CaptureFinishReviewClient({...base.connection,...patch} as ConnectionState,base.capture,()=>{},()=>{},async()=>{calls++;return base.receipt;});
  await client.check();expect(client.view.status).toBe('unavailable');}
 expect(calls).toBe(0);
});
test('capture or authentication replacement clears details and retires late success and failure',async()=>{
 for(const reject of [false,true])for(const replacement of ['capture','connection','dispose']){
  const f=fixture(),pending=deferred();let notifications=0;
  const client=new CaptureFinishReviewClient(f.connection,f.capture,()=>{notifications++;},()=>{},()=>pending.promise);
  const check=client.check();
  if(replacement==='dispose')client.dispose();else if(replacement==='capture')client.setContext(f.connection,{...f.capture,session:{...f.capture.session!,revision:5}});
  else client.setContext({...f.connection,user:null},f.capture);
  const count=notifications;if(reject)pending.reject(failure(403));else pending.resolve(f.receipt);await check;
  expect(notifications).toBe(count);expect(client.view.review).toBeNull();expect(client.view.status).not.toBe('loading');
 }
});
test('superseding a check clears the old review and only admits the latest result',async()=>{
 const f=fixture(),first=deferred(),second=deferred();let count=0;
 const client=new CaptureFinishReviewClient(f.connection,f.capture,()=>{},()=>{},()=>++count===1?first.promise:second.promise);
 const old=client.check(),current=client.check();first.resolve({...f.receipt,review:{...f.receipt.review,content:{...f.receipt.review.content,title:'Old'}}});await old;
 expect(client.view.review).toBeNull();second.resolve(f.receipt);await current;expect(client.view.review).toEqual(f.receipt);
});
test('deadline retires noncooperative runtime reads and clears stale details before explicit retry',async()=>{
 const f=fixture(),late=deferred();let expire!:()=>void,cancelled=0,reads=0;
 const client=new CaptureFinishReviewClient(f.connection,f.capture,()=>{},()=>{},()=>++reads===1?late.promise:Promise.resolve(f.receipt),
  callback=>{expire=callback;return()=>{cancelled++;};});
 const check=client.check();expire();await check;expect(client.view.status).toBe('error');expect(cancelled).toBe(1);
 late.resolve(f.receipt);await Promise.resolve();expect(client.view.review).toBeNull();
 await client.check();expect(client.view.status).toBe('ready');expect(cancelled).toBe(2);
});
test('known denial, expiry, stale capture and malformed/private responses clear details without forwarding diagnostics',async()=>{
 for(const status of [401,403,404,410,409,503]){
  const f=fixture();let deny=false,lost=0;
  const client=new CaptureFinishReviewClient(f.connection,f.capture,()=>{},()=>{lost++;},async()=>{if(deny)throw failure(status);return f.receipt;});
  await client.check();deny=true;await client.check();expect(client.view.review).toBeNull();expect(client.view.error).not.toContain('private diagnostic');
  expect(client.view.status).toBe([401,403,404].includes(status)?'denied':status===410?'expired':status===409?'stale':'error');
  expect(lost).toBe([401,403,404,410].includes(status)?1:0);deny=false;await client.check();expect(client.view.status).toBe('ready');
 }
 const f=fixture();for(const raw of [null,{...f.receipt,private:'private diagnostic'},{...f.receipt,captureRevision:5},
  {...f.receipt,confirmedCount:1},{...f.receipt,destination:{...f.receipt.destination,contentId:id(30)}}]){
  const client=new CaptureFinishReviewClient(f.connection,f.capture,()=>{},()=>{},async()=>raw);await client.check();
  expect(client.view.review).toBeNull();expect(client.view.status).toBe('error');expect(client.view.error).not.toContain('private diagnostic');
 }
});
test('irrelevant current selected Project cannot retarget or discard an original checked capture',async()=>{
 const f=fixture();let reads=0;const client=new CaptureFinishReviewClient(f.connection,f.capture,()=>{},()=>{},async()=>{reads++;return f.receipt;});
 await client.check();client.setContext({...f.connection,project:{id:id(30),organizationId:id(31),name:'Other',slug:'other',role:'member'}},f.capture);
 expect(client.view.review).toEqual(f.receipt);expect(reads).toBe(1);
});
test('reentrant context retirement during notification stops the read before dispatch',async()=>{
 const f=fixture();let reads=0,retire=false;
 const client=new CaptureFinishReviewClient(f.connection,f.capture,()=>{if(retire)client.setContext({...f.connection,user:null},f.capture);},()=>{},async()=>{reads++;return f.receipt;});
 retire=true;await client.check();expect(reads).toBe(0);expect(client.view.review).toBeNull();expect(client.view.status).toBe('unavailable');
});

test('expired sign-in withholds already checked details and rejects a response arriving after expiry',async()=>{
 const f=fixture();const client=new CaptureFinishReviewClient(f.connection,f.capture,()=>{},()=>{},async()=>f.receipt);
 await client.check();expect(client.view.status).toBe('ready');
 const now=spyOn(Date,'now');
 try{now.mockReturnValue(Date.parse('2100-01-01T00:00:00Z'));expect(client.view.status).toBe('unavailable');expect(client.view.review).toBeNull();}
 finally{now.mockRestore();}
 const late=deferred();const waiting=new CaptureFinishReviewClient(f.connection,f.capture,()=>{},()=>{},()=>late.promise);
 const check=waiting.check();const clock=spyOn(Date,'now');
 try{clock.mockReturnValue(Date.parse('2100-01-01T00:00:00Z'));late.resolve(f.receipt);await check;expect(waiting.view.status).toBe('unavailable');expect(waiting.view.review).toBeNull();}
 finally{clock.mockRestore();waiting.dispose();client.dispose();}
});

test('sign-in expiry during notification prevents obsolete dispatch and access loss',async()=>{
 const originalNow=Date.now;let time=Date.parse('2030-01-01T00:00:00Z');Date.now=()=>time;
 try{
  for(const kind of ['document','demo'] as const){
   time=Date.parse('2030-01-01T00:00:00Z');const f=fixture(kind);f.connection.sessionExpiresAt=new Date(time+1000).toISOString();let reads=0;
   const beforeDispatch=new CaptureFinishReviewClient(f.connection,f.capture,()=>{time+=1001;},()=>{},async()=>{reads++;return f.receipt;});
   await beforeDispatch.check();expect(reads).toBe(0);expect(beforeDispatch.view.status).toBe('unavailable');beforeDispatch.dispose();
   for(const status of [403,410]){
    time=Date.parse('2030-01-01T00:00:00Z');let lost=0;
    const beforeCallback=new CaptureFinishReviewClient(f.connection,f.capture,()=>{
     if(['denied','expired'].includes(beforeCallback.view.status))time+=1001;
    },()=>{lost++;},async()=>{throw failure(status);});
    await beforeCallback.check();expect(beforeCallback.view.status).toBe('unavailable');expect(lost).toBe(0);beforeCallback.dispose();
   }
  }
 }finally{Date.now=originalNow;}
});
