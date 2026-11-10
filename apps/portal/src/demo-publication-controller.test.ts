import type { DemoScreen, DemoScreenshotScreen } from '@ossie/shared';
function requireScreenshot(screen: DemoScreen): DemoScreenshotScreen {
  if ('cardKind' in screen) throw Error('Expected captured Screenshot fixture');
  return screen;
}
import { requireGuide } from "../../../packages/shared/src/test-demo-guide";
import { expect, test } from 'bun:test';
import { buildCaptureDraft, createId, demoPublicationReadiness, type DemoDraft, type DemoPublicationOperation, type DemoPublicationReview } from '@ossie/shared';
import { ApiError } from './api';
import { DemoPublicationController, type DemoPublicationRequest, type DemoPublicationDeadline } from './demo-publication-controller';
const hash = async (value:unknown) => [...new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(JSON.stringify(value))))].map(x=>x.toString(16).padStart(2,'0')).join('');
async function fixture(change?:(draft:DemoDraft)=>void, defaultTransport = false, deadline?:DemoPublicationDeadline) {
 const contentId=createId(),projectId=createId(),actorId=createId();
 const draft=buildCaptureDraft('demo','Find an article','Follow the saved flow',[{assetId:createId(),width:800,height:600,instruction:'Finish the flow',altText:'Article search results',sourceUrl:null,click:{x:.5,y:.5}}]).canonical as DemoDraft;
 change?.(draft);
 const source={generation:2,revision:7,draftDigest:await hash(draft)};
 const review:DemoPublicationReview={content:{id:contentId,projectId,kind:'demo',title:draft.title,generation:2,revision:7},draft,source,
  readiness:demoPublicationReadiness(draft),canPublish:true,publications:[],latestPublication:null,changedSincePublication:null};
 let current:typeof source|null={...source},online=true,readable=true,canPublish=true,actor:string|null=actorId,onChange=()=>{};
 const calls:{path:string;body:unknown;signal:AbortSignal|undefined}[]=[];
 let handler:(path:string,body?:unknown,options?:{signal:AbortSignal})=>Promise<unknown>=async()=>structuredClone(review);
 const request:DemoPublicationRequest=async<T>(path:string,body?:unknown,options?:{signal:AbortSignal})=>{calls.push({path,body,signal:options?.signal});return await handler(path,body,options) as T;};
 const controller=new DemoPublicationController(contentId,projectId,{source:()=>current,online:()=>online,canPublish:()=>canPublish,canRead:()=>readable,actorId:()=>actor},()=>onChange(),defaultTransport ? undefined : request,deadline);
 const receipt=(operationId:string):DemoPublicationOperation=>({operationId,publication:{id:createId(),contentId,projectId,kind:'demo',title:draft.title,summary:draft.summary,publishedAt:'2026-10-04T10:00:00.000Z',publishedBy:{id:actorId,name:'Owner'},source:{...source},...review.readiness.counts}});
 return {controller,review,source,calls,receipt,actorId,setHandler:(h:typeof handler)=>{handler=h;},setChanged:(h:()=>void)=>{onChange=h;},
  peer:()=>{current={...source,revision:8};},unsaved:()=>{current=null;},offline:()=>{online=false;},demote:()=>{canPublish=false;},deny:()=>{readable=false;},switchActor:()=>{actor=createId();}};
}

test('freezes reviewed Demo source and actor UUID before callbacks, submits once, and confirms exact counts',async()=>{
 const f=await fixture();expect(await f.controller.review()).toEqual(f.review);
 const source=structuredClone(f.source),title=f.review.draft.title;
 f.controller.view.review!.source.revision=99;
 let reentrant:Promise<unknown>|undefined;
 f.setChanged(()=>{if(f.controller.view.phase==='pending')reentrant=f.controller.publish();});
 f.setHandler(async path=>({operation:f.receipt(path.split('/').at(-1)!)}));
 const result=await f.controller.publish();await reentrant;
 expect(result?.publication.title).toBe(title);expect(result?.publication.screenCount).toBe(1);
 expect(f.calls).toHaveLength(2);expect(f.calls[1]!.body).toEqual(source);expect(f.controller.view.phase).toBe('confirmed');
});

test('Demo navigation issues require exact local locations and cannot authorize Publish',async()=>{
 for(const kind of ['missing','cycle'] as const){
  const f=await fixture(d=>{const s=requireScreenshot(d.chapters[0]!.screens[0]!);requireGuide(s.overlays[0]!).destination={type:'screen',screenId:kind==='cycle'?s.id:createId()};});
  expect(await f.controller.review()).toEqual(f.review);expect(await f.controller.publish()).toBeNull();expect(f.calls).toHaveLength(1);
  const bad=structuredClone(f.review);Object.assign(bad.readiness.issues[0]!.location,{screenId:createId()});
  f.setHandler(async()=>bad);expect(await f.controller.review()).toBeNull();expect(f.controller.view.review).toBeNull();
 }
});

test('contained Guide crop reviews and publishes the exact retained immutable source',async()=>{
 const crop={x:.1,y:.1,width:.7,height:.7},f=await fixture(d=>{requireScreenshot(d.chapters[0]!.screens[0]!).crop=crop;});
 expect(f.review.readiness.ready).toBe(true);expect(await f.controller.review()).toEqual(f.review);
 f.setHandler(async path=>({operation:f.receipt(path.split('/').at(-1)!)}));
 expect((await f.controller.publish())?.publication.source).toEqual(f.source);
 expect(f.calls[1]!.body).toEqual(f.source);expect(requireScreenshot(f.review.draft.chapters[0]!.screens[0]!).crop).toEqual(crop);
});

test('rejects malformed Draft, wrong scope, counts, canonical SHA and omitted or forged navigation issues',async()=>{
 for(const kind of ['scope','count','digest','draft-extra','duplicate-id','issues','projection-omitted'] as const){
  const f=await fixture(kind==='issues'?d=>{requireGuide(requireScreenshot(d.chapters[0]!.screens[0]!).overlays[0]!).destination={type:'screen',screenId:createId()};}:kind==='projection-omitted'?d=>{const s=requireScreenshot(d.chapters[0]!.screens[0]!);s.crop={x:0,y:0,width:1e-14,height:1};requireGuide(s.overlays[0]!).point={x:5e-15,y:.5};}:undefined);
  const bad=structuredClone(f.review);
  if(kind==='scope')bad.content.projectId=createId();
  if(kind==='count')bad.readiness.counts.overlayCount++;
  if(kind==='digest')bad.draft.summary='Unreviewed content';
  if(kind==='draft-extra'){Object.assign(requireScreenshot(bad.draft.chapters[0]!.screens[0]!),{unexpected:true});bad.source.draftDigest=await hash(bad.draft);}
  if(kind==='duplicate-id'){requireScreenshot(bad.draft.chapters[0]!.screens[0]!).id=bad.draft.chapters[0]!.id;bad.source.draftDigest=await hash(bad.draft);}
  if(kind==='issues'||kind==='projection-omitted'){bad.readiness.issues=[];bad.readiness.ready=true;}
  f.setHandler(async()=>bad);expect(await f.controller.review()).toBeNull();expect(await f.controller.publish()).toBeNull();expect(f.calls).toHaveLength(1);
 }
});

test('unknown outcome preserves exact attempt across source/role changes and Check only GETs its original UUID',async()=>{
 const f=await fixture();await f.controller.review();f.setHandler(async()=>{throw new ApiError('Connection ended');});
 await f.controller.publish();const path=f.calls[1]!.path;expect(f.controller.view.phase).toBe('unknown');
 f.peer();f.demote();f.controller.sourceChanged();expect(await f.controller.publish()).toBeNull();expect(await f.controller.review()).toBeNull();
 f.setHandler(async()=>({operation:f.receipt(path.split('/').at(-1)!)}));expect(await f.controller.check()).not.toBeNull();
 expect(f.calls).toHaveLength(3);expect(f.calls[2]!.body).toBeUndefined();expect(f.calls[2]!.path).toBe(path);expect(f.controller.view.publishDenied).toBe(true);
});

test('forged UUID/source/actor/count receipt stays unknown and failed Check never establishes absence',async()=>{
 for(const kind of ['uuid','source','actor','count'] as const){
  const f=await fixture();await f.controller.review();f.setHandler(async path=>{const r=f.receipt(path.split('/').at(-1)!);
   if(kind==='uuid')r.operationId=crypto.randomUUID();if(kind==='source')r.publication.source.revision++;if(kind==='actor')r.publication.publishedBy.id=createId();if(kind==='count')r.publication.overlayCount++;
   return {operation:r};});
  expect(await f.controller.publish()).toBeNull();expect(f.controller.view.phase).toBe('unknown');expect(f.controller.view.operation).toBeNull();
  f.setHandler(async()=>{throw new ApiError('Read unavailable',409);});await f.controller.check();expect(await f.controller.publish()).toBeNull();expect(f.calls).toHaveLength(3);
 }
});

test('definite rejection and authoritative absence require fresh review before another explicit UUID',async()=>{
 for(const status of [409,422,0]){
  const f=await fixture();await f.controller.review();f.setHandler(async()=>{throw new ApiError('Rejected',status);});await f.controller.publish();
  const path=f.calls[1]!.path;
  if(!status){f.setHandler(async()=>({operation:null}));await f.controller.check();}
  expect(f.controller.view.stale).toBe(true);expect(await f.controller.publish()).toBeNull();
  f.setHandler(async()=>structuredClone(f.review));expect(await f.controller.review()).not.toBeNull();
  f.setHandler(async p=>({operation:f.receipt(p.split('/').at(-1)!)}));expect(await f.controller.publish()).not.toBeNull();expect(f.calls.at(-1)!.path).not.toBe(path);
 }
});

test('full access or actor loss clears private state and ignores late review/Publish; disposal aborts transport',async()=>{
 for(const stage of ['review','publish'] as const)for(const action of ['deny','switchActor','destroy'] as const){
  const f=await fixture();if(stage==='publish')await f.controller.review();let resolve!:(v:unknown)=>void;
  f.setHandler(()=>new Promise(r=>{resolve=r;}));const pending=stage==='review'?f.controller.review():f.controller.publish();
  if(action==='destroy')f.controller.destroy();else{f[action]();f.controller.sourceChanged();}
  const call=f.calls.at(-1)!;expect(call.signal?.aborted).toBe(true);
  resolve(stage==='review'?f.review:{operation:f.receipt(call.path.split('/').at(-1)!)});
  expect(await pending).toBeNull();expect(f.controller.view.review).toBeNull();expect(f.controller.view.operation).toBeNull();
 }
});

test('source and connectivity are checked again after pending notification, before POST',async()=>{
 for(const action of ['peer','unsaved','offline','demote','deny'] as const){
  const f=await fixture();await f.controller.review();f.setChanged(()=>{if(f.controller.view.phase==='pending')f[action]();});
  expect(await f.controller.publish()).toBeNull();expect(f.calls).toHaveLength(1);
 }
});

test('default private transport bounds successful response bytes and preserves uncertain POST until exact GET',async()=>{
 const original=globalThis.fetch;
 try{
  for(const declared of [true,false]){
   const f=await fixture(undefined,true);const calls:{path:string;method:string}[]=[];let operation:DemoPublicationOperation|undefined;
   globalThis.fetch=(async(input:RequestInfo|URL,init?:RequestInit)=>{
    const path=String(input),method=init?.method??'GET';calls.push({path,method});
    expect(init?.credentials).toBe('same-origin');expect(init?.signal).toBeInstanceOf(AbortSignal);
    if(path.endsWith('publication-review'))return Response.json(f.review);
    if(method==='GET')return Response.json({operation});
    operation=f.receipt(path.split('/').at(-1)!);
    const limit=4*1024*1024;
    return declared?new Response('{}',{headers:{'Content-Length':String(limit+1),'Content-Type':'application/json'}}):new Response(new Uint8Array(limit+1),{headers:{'Content-Type':'application/json'}});
   }) as unknown as typeof fetch;
   expect(await f.controller.review()).not.toBeNull();expect(await f.controller.publish()).toBeNull();expect(f.controller.view.phase).toBe('unknown');
   expect(await f.controller.publish()).toBeNull();expect(calls).toHaveLength(2);
   expect(await f.controller.check()).toEqual(operation!);expect(calls.map(c=>c.method)).toEqual(['GET','POST','GET']);
   f.controller.destroy();
  }
 }finally{globalThis.fetch=original;}
});

test('default private fetch is actually aborted on disposal and malformed authority response clears context',async()=>{
 const original=globalThis.fetch;
 try{
  const f=await fixture(undefined,true);let aborted=false;
  globalThis.fetch=(async(_input:RequestInfo|URL,init?:RequestInit)=>new Promise<Response>((_resolve,reject)=>{
   init!.signal!.addEventListener('abort',()=>{aborted=true;reject(new Error('aborted'));},{once:true});
  })) as unknown as typeof fetch;
  const pending=f.controller.review();f.controller.destroy();expect(await pending).toBeNull();expect(aborted).toBe(true);
  const g=await fixture(undefined,true);globalThis.fetch=(async()=>new Response('invalid JSON',{status:401})) as unknown as typeof fetch;
  expect(await g.controller.review()).toBeNull();expect(g.controller.view.accessDenied).toBe(true);expect(g.controller.view.review).toBeNull();g.controller.destroy();
 }finally{globalThis.fetch=original;}
});

test('latest immutable metadata may belong to another publisher while changed-since flag and scope stay exact',async()=>{
 const f=await fixture();f.review.latestPublication=f.receipt(crypto.randomUUID()).publication;f.review.publications=[f.review.latestPublication];
 f.review.latestPublication.publishedBy.id=createId();f.review.changedSincePublication=false;f.review.canPublish=false;
 expect(await f.controller.review()).toEqual(f.review);expect(await f.controller.publish()).toBeNull();expect(f.controller.view.publishDenied).toBe(true);
 f.review.changedSincePublication=true;expect(await f.controller.review()).toBeNull();expect(f.controller.view.review).toBeNull();
});

test('default POST redirect, foreign MIME or invalid UTF-8 cannot confirm success; exact Check still GETs',async()=>{
 const original=globalThis.fetch;
 try{
  for(const shape of ['mime','redirect','encoding'] as const){
   const f=await fixture(undefined,true);let operation:DemoPublicationOperation|undefined;const methods:string[]=[];
   globalThis.fetch=(async(input:RequestInfo|URL,init?:RequestInit)=>{
    expect(init?.redirect).toBe('error');const path=String(input),method=init?.method??'GET';methods.push(method);
    if(path.endsWith('publication-review'))return Response.json(f.review);
    if(method==='GET')return Response.json({operation});operation=f.receipt(path.split('/').at(-1)!);
    if(shape==='mime')return new Response(JSON.stringify({operation}),{headers:{'Content-Type':'text/html'}});
    if(shape==='encoding')return new Response(new Uint8Array([0xff]),{headers:{'Content-Type':'application/json'}});
    const response=Response.json({operation});Object.defineProperty(response,'redirected',{value:true});return response;
   }) as unknown as typeof fetch;
   expect(await f.controller.review()).not.toBeNull();expect(await f.controller.publish()).toBeNull();expect(f.controller.view.phase).toBe('unknown');expect(f.controller.view.operation).toBeNull();
   expect(await f.controller.check()).toEqual(operation!);expect(methods).toEqual(['GET','POST','GET']);f.controller.destroy();
  }
 }finally{globalThis.fetch=original;}
});

test('Publish403 preserves readable review, while definite read authority loss clears unknown attempt',async()=>{
 const f=await fixture();await f.controller.review();f.setHandler(async()=>{throw new ApiError('Only an Owner may publish',403);});
 await f.controller.publish();expect(f.controller.view.publishDenied).toBe(true);expect(f.controller.view.accessDenied).toBe(false);expect(f.controller.view.review).not.toBeNull();
 const g=await fixture();await g.controller.review();g.setHandler(async()=>{throw new ApiError('Connection ended');});await g.controller.publish();
 g.setHandler(async()=>{throw new ApiError('Unavailable',404);});expect(await g.controller.check()).toBeNull();expect(g.controller.view.review).toBeNull();expect(g.controller.view.operation).toBeNull();expect(g.controller.view.accessDenied).toBe(true);expect(await g.controller.check()).toBeNull();expect(g.calls).toHaveLength(3);
});

test('deadline settles an ignored POST and Check, rejects late receipts, and preserves exact UUID for explicit recovery',async()=>{
 const deadlines:{expire:()=>void;cancelled:boolean}[]=[];
 const f=await fixture(undefined,false,expire=>{const entry={expire,cancelled:false};deadlines.push(entry);return()=>{entry.cancelled=true;};});
 expect(await f.controller.review()).not.toBeNull();expect(deadlines).toHaveLength(1);expect(deadlines[0]!.cancelled).toBe(true);
 const pending:{resolve:(value:unknown)=>void;path:string;signal:AbortSignal}[]=[];
 f.setHandler((path,_body,options)=>new Promise(resolve=>{pending.push({resolve,path,signal:options!.signal});}));
 const post=f.controller.publish();expect(pending).toHaveLength(1);const uuid=pending[0]!.path.split('/').at(-1)!;
 deadlines[1]!.expire();expect(await post).toBeNull();expect(pending[0]!.signal.aborted).toBe(true);expect(f.controller.view.phase).toBe('unknown');expect(deadlines[1]!.cancelled).toBe(true);
 const check=f.controller.check();expect(pending[1]!.path).toBe(pending[0]!.path);expect(f.calls.at(-1)!.body).toBeUndefined();
 deadlines[1]!.expire();expect(pending[1]!.signal.aborted).toBe(false);
 deadlines[2]!.expire();expect(await check).toBeNull();expect(pending[1]!.signal.aborted).toBe(true);expect(f.controller.view.phase).toBe('unknown');
 pending[0]!.resolve({operation:f.receipt(uuid)});pending[1]!.resolve({operation:f.receipt(uuid)});
 for(let i=0;i<4;i++)await Promise.resolve();expect(f.controller.view.phase).toBe('unknown');expect(f.controller.view.operation).toBeNull();expect(await f.controller.publish()).toBeNull();
 f.setHandler(async()=>({operation:f.receipt(uuid)}));expect((await f.controller.check())?.operationId).toBe(uuid);
 expect(f.calls.map(c=>c.body===undefined?'GET':'POST')).toEqual(['GET','POST','GET','GET']);expect(deadlines[3]!.cancelled).toBe(true);f.controller.destroy();
});

test('default reader deadline cancels a hung partial POST response without confirming or releasing its UUID',async()=>{
 const original=globalThis.fetch;let expire!:()=>void,cancelled=0,signal!:AbortSignal;
 const f=await fixture(undefined,true,callback=>{expire=callback;return()=>{};});
 try{
  globalThis.fetch=(async(input:RequestInfo|URL,init?:RequestInit)=>{
   if(String(input).endsWith('publication-review'))return Response.json(f.review);
   signal=init!.signal!;
   return new Response(new ReadableStream<Uint8Array>({start(stream){stream.enqueue(new TextEncoder().encode('{"operation":'));},cancel(){cancelled++;}}),{headers:{'Content-Type':'application/json'}});
  }) as unknown as typeof fetch;
  await f.controller.review();const post=f.controller.publish();for(let i=0;i<8;i++)await Promise.resolve();
  expire();expect(await post).toBeNull();expect(signal.aborted).toBe(true);expect(cancelled).toBe(1);expect(f.controller.view.phase).toBe('unknown');expect(f.controller.view.operation).toBeNull();
  expect(await f.controller.publish()).toBeNull();
 }finally{f.controller.destroy();globalThis.fetch=original;}
});

test('known authority headers survive a stalled POST error body deadline and keep role-only403 separate',async()=>{
 const original=globalThis.fetch;
 try{
  for(const status of [401,403,404]){
   let expire!:()=>void,cancelled=0;
   const f=await fixture(undefined,true,callback=>{expire=callback;return()=>{};});
   globalThis.fetch=(async(input:RequestInfo|URL)=>String(input).endsWith('publication-review')?Response.json(f.review):
    new Response(new ReadableStream<Uint8Array>({start(stream){stream.enqueue(new TextEncoder().encode('{"error":'));},cancel(){cancelled++;}}),{status,headers:{'Content-Type':'application/json'}})) as unknown as typeof fetch;
   await f.controller.review();const post=f.controller.publish();for(let i=0;i<8;i++)await Promise.resolve();expire();
   expect(await post).toBeNull();expect(f.controller.view.phase).toBe('failed');expect(cancelled).toBe(1);
   if(status===403){expect(f.controller.view.publishDenied).toBe(true);expect(f.controller.view.accessDenied).toBe(false);expect(f.controller.view.review).not.toBeNull();}
   else{expect(f.controller.view.accessDenied).toBe(true);expect(f.controller.view.review).toBeNull();}
   expect(f.controller.view.operation).toBeNull();expect(await f.controller.check()).toBeNull();f.controller.destroy();
  }
 }finally{globalThis.fetch=original;}
});

test('known GET403 stalled body clears private unknown recovery instead of preserving an unauthorized attempt',async()=>{
 const original=globalThis.fetch;let expire!:()=>void,cancelled=0;
 const f=await fixture(undefined,true,callback=>{expire=callback;return()=>{};});
 try{
  globalThis.fetch=(async(input:RequestInfo|URL,init?:RequestInit)=>{
   if(String(input).endsWith('publication-review'))return Response.json(f.review);
   if(init?.method==='POST')throw new Error('Connection ended');
   return new Response(new ReadableStream<Uint8Array>({start(stream){stream.enqueue(new TextEncoder().encode('{"error":'));},cancel(){cancelled++;}}),{status:403,headers:{'Content-Type':'application/json'}});
  }) as unknown as typeof fetch;
  await f.controller.review();await f.controller.publish();expect(f.controller.view.phase).toBe('unknown');
  const check=f.controller.check();for(let i=0;i<8;i++)await Promise.resolve();expire();expect(await check).toBeNull();
  expect(f.controller.view.accessDenied).toBe(true);expect(f.controller.view.review).toBeNull();expect(f.controller.view.operation).toBeNull();expect(cancelled).toBe(1);expect(await f.controller.check()).toBeNull();
 }finally{f.controller.destroy();globalThis.fetch=original;}
});


test('excluded crop Guide needs the exact locally derived point repair before Publish', async () => {
 const f=await fixture(d=>{const s=requireScreenshot(d.chapters[0]!.screens[0]!);s.crop={x:.6,y:.2,width:.3,height:.6};});
 const expected={code:'guide-outside-crop',location:{field:'point',chapterId:f.review.draft.chapters[0]!.id,screenId:f.review.draft.chapters[0]!.screens[0]!.id,overlayId:f.review.draft.chapters[0]!.screens[0]!.overlays[0]!.id}} as const;
 expect(f.review.readiness.issues).toContainEqual(expected);
 expect(await f.controller.review()).toEqual(f.review);
 expect(await f.controller.publish()).toBeNull();
 for(const kind of ['omit','wrong-target','wrong-field'] as const){
  const bad=structuredClone(f.review);
  const issue=bad.readiness.issues.find(i=>i.code==='guide-outside-crop')!;
  if(kind==='omit')bad.readiness.issues=bad.readiness.issues.filter(i=>i.code!=='guide-outside-crop');
  if(kind==='wrong-target')Object.assign(issue.location,{overlayId:createId()});
  if(kind==='wrong-field')Object.assign(issue.location,{field:'crop'});
  f.setHandler(async()=>bad);
  expect(await f.controller.review()).toBeNull();
  expect(await f.controller.publish()).toBeNull();
 }
 expect(f.calls.every(c=>c.body===undefined)).toBe(true);
});

test('review retains older published copies and rejects foreign, duplicate or misordered versions', async () => {
 const f=await fixture();
 const latest=f.receipt(crypto.randomUUID()).publication;
 const older={...f.receipt(crypto.randomUUID()).publication,publishedAt:'2026-10-03T10:00:00.000Z'};
 f.review.publications=[latest,older];f.review.latestPublication=latest;f.review.changedSincePublication=false;
 expect((await f.controller.review())?.publications).toEqual([latest,older]);
 for(const versions of [[latest,{...older,projectId:createId()}],[latest,latest],[older,latest],[older]]){
  f.review.publications=versions;
  expect(await f.controller.review()).toBeNull();
  expect(f.controller.view.review).toBeNull();
 }
});
