import { expect, test } from 'bun:test';
import { contentLifecycleRoutes, type ContentLifecycleService } from './content-lifecycle-routes';
import { ApiError, type Session } from './core';

const id='01K6M000000000000000000001', actor='01K6M000000000000000000004';
const uuid='abcdef01-2345-0000-0000-123456789abc', origin='http://localhost:3000';
const auth:Session={id:'01K6M000000000000000000005',user_id:actor,name:'Owner',email:'owner@example.test',active_organization_id:null};
const dependencies={links:0,activeLinks:0,expiredLinks:0,revokedLinks:0,publications:0,historyVersions:1,referencedMedia:0};
const content={id,organizationId:'01K6M000000000000000000002',projectId:'01K6M000000000000000000003',kind:'document' as const,
  title:'Named Document',generation:1,revision:1,lifecycleRevision:1,deletedAt:null,recoveryDeadline:null};
const review={content,asOf:'2020-01-01T00:00:00.000Z',canRestore:false,dependencies};
const proposal={kind:'document' as const,expectedGeneration:1,expectedRevision:1,expectedLifecycleRevision:1,confirmationTitle:content.title,dependencies};
const deleted={...review,canRestore:true,content:{...content,lifecycleRevision:2,deletedAt:review.asOf,recoveryDeadline:'2020-01-31T00:00:00.000Z'}};
const result={operation:{operationId:uuid,actorId:actor,action:'delete' as const,review:deleted},review:deleted};
const path=`/api/contents/${id}/lifecycle-delete-operations/${uuid}`;
function request(pathname:string,body?:unknown,signal?:AbortSignal){return new Request(origin+pathname,{method:body===undefined?'GET':'POST',headers:body===undefined?{}:{origin,'content-type':'application/json'},...(body===undefined?{}:{body:JSON.stringify(body)}),signal});}
function service(){
  const calls:string[]=[];
  const value:ContentLifecycleService={
    async moveRequest(_auth,_id,work){calls.push('admitted');try{return await work();}finally{calls.push('released');}},
    async reviewLifecycle(_auth,target,kind,signal){calls.push(`review:${target}:${kind}:${!!signal}`);return review;},
    async readLifecycleOperation(_auth,target,kind,operation,action,signal){calls.push(`read:${target}:${kind}:${operation}:${action}:${!!signal}`);return result;},
    async changeLifecycle(_auth,target,operation,action,body,signal){calls.push(`change:${target}:${operation}:${action}:${!!signal}`);expect(body).toEqual(proposal);return result;},
  };
  return {value,calls};
}
test('routes dispatch admitted review, exact GET recovery and strict POST with private no-store results',async()=>{
  const s=service();
  const response=await contentLifecycleRoutes(request(`/api/contents/${id}/lifecycle?kind=document`),auth,s.value,origin);
  expect(await response!.json()).toEqual(review);
  expect(response!.headers.get('cache-control')).toBe('no-store, private');
  expect(await (await contentLifecycleRoutes(request(path+'?kind=document'),auth,s.value,origin))!.json()).toEqual(result);
  expect(await (await contentLifecycleRoutes(request(path,proposal),auth,s.value,origin))!.json()).toEqual(result);
  expect(s.calls.filter(call=>call.startsWith('change:'))).toHaveLength(1);
  expect(s.calls[0]).toBe('admitted');expect(s.calls.at(-1)).toBe('released');
});

async function fails(work:Promise<unknown>,status:number,message?:string){
  let error:unknown;try{await work;}catch(caught){error=caught;}
  expect(error).toBeInstanceOf(ApiError);expect((error as ApiError).status).toBe(status);
  if(message)expect((error as ApiError).message).toBe(message);
}
test('exact query/path grammar, authentication and method checks never invoke lifecycle services',async()=>{
  const s=service();
  for(const suffix of ['', '?kind=document&kind=demo','?kind=document&extra=1','?kind=Document','?kind=document&kind=document']) {
    await fails(contentLifecycleRoutes(request(`/api/contents/${id}/lifecycle${suffix}`),auth,s.value,origin),422);
  }
  for(const badPath of [path.replace(id,id.toLowerCase()),path.replace(uuid,uuid.toUpperCase()),path.replace(uuid,'not-uuid')]){
    await fails(contentLifecycleRoutes(request(badPath+'?kind=document'),auth,s.value,origin),404);
  }
  await fails(contentLifecycleRoutes(request(path+'?kind=document'),null,s.value,origin),401);
  await fails(contentLifecycleRoutes(new Request(origin+path,{method:'DELETE'}),auth,s.value,origin),405);
  await fails(contentLifecycleRoutes(request(`/api/contents/${id}/lifecycle`,proposal),auth,s.value,origin),405);
  await fails(contentLifecycleRoutes(request(path+'?kind=document'),auth,null,origin),503);
  expect(await contentLifecycleRoutes(request(`/api/contents/${id}/lifecycle-purge-operations/${uuid}`),auth,s.value,origin)).toBeNull();
  expect(s.calls).toEqual([]);
});

test('POST exact origin precedes body admission, while malformed/bounded proposals release admission without mutation',async()=>{
  const s=service();
  await fails(contentLifecycleRoutes(new Request(origin+path,{method:'POST',headers:{origin:'http://foreign.test','content-type':'application/json'},body:'invalid'}),auth,s.value,origin),403);
  await fails(contentLifecycleRoutes(request(path+'?kind=document',proposal),auth,s.value,origin),422);
  expect(s.calls).toEqual([]);
  for(const body of [{...proposal,extra:true},{...proposal,expectedLifecycleRevision:0},{...proposal,confirmationTitle:'   '},
    {kind:'demo',expectedGeneration:1,expectedRevision:1,expectedLifecycleRevision:1}]){
    await fails(contentLifecycleRoutes(request(path,body),auth,s.value,origin),422);
  }
  await fails(contentLifecycleRoutes(new Request(origin+path,{method:'POST',headers:{origin,'content-type':'application/json'},body:'{invalid'}),auth,s.value,origin),400,'The Content lifecycle proposal is invalid JSON.');
  await fails(contentLifecycleRoutes(request(path,{...proposal,padding:'x'.repeat(16384)}),auth,s.value,origin),413,'The Content lifecycle proposal is too large.');
  await fails(contentLifecycleRoutes(new Request(origin+path,{method:'POST',headers:{origin,'content-type':'text/plain'},body:'{}'}),auth,s.value,origin),415);
  expect(s.calls.filter(call=>call.startsWith('change:'))).toHaveLength(0);
  expect(s.calls.filter(call=>call==='admitted').length).toBe(7);
  expect(s.calls.filter(call=>call==='released').length).toBe(7);
});

test('fixed Demo and Restore dispatch, null GET outcome and exact response projection are distinct',async()=>{
  const s=service();
  const demoReview={...review,content:{...content,kind:'demo' as const}};
  let captured:unknown;
  s.value.reviewLifecycle=async(_auth,_id,kind,signal)=>{captured={kind,signal};return demoReview;};
  const req=request(`/api/contents/${id}/lifecycle?kind=demo`);
  expect(await (await contentLifecycleRoutes(req,auth,s.value,origin))!.json()).toEqual(demoReview);
  expect(captured).toEqual({kind:'demo',signal:req.signal});
  s.value.readLifecycleOperation=async(_auth,_id,kind,_op,action)=>{captured={kind,action};return {operation:null,review:demoReview};};
  const restorePath=path.replace('delete-operations','restore-operations');
  expect(await (await contentLifecycleRoutes(request(restorePath+'?kind=demo'),auth,s.value,origin))!.json()).toEqual({operation:null,review:demoReview});
  expect(captured).toEqual({kind:'demo',action:'restore'});
  const restoredReview={...demoReview,content:{...demoReview.content,lifecycleRevision:3}};
  const restoredResult={operation:{...result.operation,action:'restore',review:restoredReview},review:restoredReview};
  s.value.changeLifecycle=async(_auth,_id,_op,action,body,signal)=>{captured={action,body,signal};return restoredResult;};
  const restoreProposal={kind:'demo',expectedGeneration:1,expectedRevision:1,expectedLifecycleRevision:2};
  const post=request(restorePath,restoreProposal);
  expect(await (await contentLifecycleRoutes(post,auth,s.value,origin))!.json()).toEqual(restoredResult);
  expect(captured).toEqual({action:'restore',body:restoreProposal,signal:post.signal});
});

test('malformed or wrong-entry service responses cannot project success',async()=>{
  const s=service();
  for(const value of [{...review,content:{...content,id:actor}},{...review,content:{...content,kind:'demo'}},{...review,draft:{}}]){
    s.value.reviewLifecycle=async()=>value;
    await fails(contentLifecycleRoutes(request(`/api/contents/${id}/lifecycle?kind=document`),auth,s.value,origin),503);
  }
  const active={...review,content:{...content,lifecycleRevision:3}};
  for(const value of [{...result,extra:true},
    {...result,operation:{...result.operation,operationId:'00000000-0000-0000-0000-000000000000'}},
    {...result,operation:{...result.operation,actorId:content.projectId}},
    {operation:{...result.operation,action:'restore',review:active},review:active},
    {operation:null,review}]){
    s.value.changeLifecycle=async()=>value;
    await fails(contentLifecycleRoutes(request(path,proposal),auth,s.value,origin),503);
  }
});

test('admission holds across a stalled body, abort releases it and never dispatches a mutation',async()=>{
  const s=service(), controller=new AbortController();let cancelled=false;
  const stream=new ReadableStream<Uint8Array>({start(c){c.enqueue(new TextEncoder().encode('{'));},cancel(){cancelled=true;}});
  const req=new Request(origin+path,{method:'POST',headers:{origin,'content-type':'application/json'},body:stream,signal:controller.signal});
  const pending=contentLifecycleRoutes(req,auth,s.value,origin);
  expect(s.calls).toEqual(['admitted']);
  controller.abort();await fails(pending,408,'The Content lifecycle request was interrupted.');
  expect(cancelled).toBe(true);expect(s.calls).toEqual(['admitted','released']);
});

test('pre-abort and late service completion are fenced, without reposting GET recovery',async()=>{
  const s=service(), controller=new AbortController();controller.abort();
  await fails(contentLifecycleRoutes(request(path+'?kind=document',undefined,controller.signal),auth,s.value,origin),408,'The Content lifecycle request was interrupted.');
  expect(s.calls).toEqual([]);
  let release!:(value:unknown)=>void;const late=new Promise<unknown>(resolve=>{release=resolve;});
  s.value.readLifecycleOperation=async()=>{s.calls.push('read-only');return late;};
  const signal=new AbortController(), pending=contentLifecycleRoutes(request(path+'?kind=document',undefined,signal.signal),auth,s.value,origin);
  expect(s.calls).toEqual(['admitted','read-only']);signal.abort();release(result);await fails(pending,408,'The Content lifecycle request was interrupted.');
  expect(s.calls).toEqual(['admitted','read-only','released']);
});
