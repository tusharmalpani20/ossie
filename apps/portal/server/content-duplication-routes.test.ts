import { expect, test } from 'bun:test';
import { contentDuplicationRoutes, type ContentDuplicateService } from './content-duplication-routes';
import { ApiError, type Session } from './core';

// Injected service tests establish HTTP grammar/admission/dispatch, not database authority.
const origin='http://127.0.0.1:3000',id='01K6M000000000000000000001',project='01K6M000000000000000000002';
const uuid='abcdef01-2345-0000-0000-123456789abc';
const auth:Session={id:'01K6M000000000000000000003',user_id:'01K6M000000000000000000004',name:'Member',email:'member@example.test',active_organization_id:null};
const proposal={sourceContentId:id,kind:'document' as const,generation:1,revision:2,sourceDigest:'a'.repeat(64),sourceTitle:'  Original  ',title:'Copy'};
const review={projectId:project,sourceContentId:id,kind:'document' as const,generation:1,revision:2,sourceDigest:proposal.sourceDigest,sourceTitle:proposal.sourceTitle,counts:{sections:1,blocks:1,steps:1},mediaCount:0};
const receipt={operationId:uuid,projectId:project,source:{id,kind:'document' as const,title:proposal.sourceTitle,generation:1,revision:2,digest:proposal.sourceDigest},copy:{id:'01K6M000000000000000000005',kind:'document' as const,title:'Copy',generation:1 as const,revision:1 as const},historyId:'01K6M000000000000000000006',auditEventId:'01K6M000000000000000000007',createdAt:'2026-10-05T00:00:00.000Z'};
const path=`/api/projects/${project}/content-duplicate-operations/${uuid}`,reviewPath=`/api/contents/${id}/duplicate-review`;
function request(pathname:string,body?:unknown,signal?:AbortSignal){return new Request(origin+pathname,{method:body===undefined?'GET':'POST',headers:body===undefined?{}:{origin,'content-type':'application/json'},...(body===undefined?{}:{body:JSON.stringify(body)}),signal});}
function fixture(){
  const calls:string[]=[],signals:AbortSignal[]=[];
  const service:ContentDuplicateService={
    async moveRequest(actor,scope,work){expect(actor).toBe(auth);calls.push(`gate:${scope}`);try{return await work();}finally{calls.push('released');}},
    async reviewDuplicate(actor,target,signal){expect(actor).toBe(auth);calls.push(`review:${target}`);expect(signal).toBeInstanceOf(AbortSignal);signals.push(signal!);return {review};},
    async readDuplicateOperation(actor,target,operation,signal){expect(actor).toBe(auth);calls.push(`read:${target}:${operation}`);expect(signal).toBeInstanceOf(AbortSignal);signals.push(signal!);return {operation:receipt};},
    async duplicateContent(actor,target,operation,body,signal){expect(actor).toBe(auth);calls.push(`duplicate:${target}:${operation}`);expect(body).toEqual(proposal);expect(signal).toBeInstanceOf(AbortSignal);signals.push(signal!);return {operation:receipt,recovered:false};},
  };
  return {calls,signals,service};
}
async function fails(promise:Promise<unknown>,status:number,message?:string){let error:unknown;try{await promise;}catch(caught){error=caught;}expect(error).toBeInstanceOf(ApiError);expect((error as ApiError).status).toBe(status);if(message)expect((error as ApiError).message).toBe(message);}

test('admitted review, exact GET recovery and fresh/recovered POST forward the fixed scope, signal and proposal',async()=>{
  const s=fixture();
  for(const [pathname,body] of [[reviewPath,undefined],[path,undefined],[path,{...proposal,title:'  Copy  '}]] as const){
    const req=request(pathname,body),response=await contentDuplicationRoutes(req,auth,s.service,origin);
    expect(s.signals.at(-1)).toBe(req.signal);
    expect(response!.headers.get('cache-control')).toBe('no-store, private');
    expect(response!.status).toBe(body?201:200);
    expect(await response!.json()).toEqual(pathname===reviewPath?{review}:body?{operation:receipt,recovered:false}:{operation:receipt});
  }
  s.service.duplicateContent=async()=>({operation:receipt,recovered:true});
  expect((await contentDuplicationRoutes(request(path,proposal),auth,s.service,origin))!.status).toBe(200);
  s.service.readDuplicateOperation=async()=>({operation:null});
  expect(await (await contentDuplicationRoutes(request(path),auth,s.service,origin))!.json()).toEqual({operation:null});
  expect(s.calls.slice(0,3)).toEqual([`gate:${id}`,`review:${id}`,'released']);
});

test('unrelated paths return null; exact IDs, UUID/query grammar, methods, auth and missing services fail before admission',async()=>{
  const s=fixture();expect(await contentDuplicationRoutes(request('/api/unrelated'),auth,s.service,origin)).toBeNull();
  for(const pathname of [path.replace(project,project.toLowerCase()),path.replace(uuid,'not-uuid'),reviewPath.replace(id,'8'+'0'.repeat(25))])await fails(contentDuplicationRoutes(request(pathname),auth,s.service,origin),404);
  for(const pathname of [path+'?extra=1',reviewPath+'?generation=1',path+'?x=1&x=2'])await fails(contentDuplicationRoutes(request(pathname),auth,s.service,origin),422);
  await fails(contentDuplicationRoutes(request(path),null,s.service,origin),401);
  await fails(contentDuplicationRoutes(new Request(origin+path,{method:'DELETE'}),auth,s.service,origin),405);
  await fails(contentDuplicationRoutes(request(reviewPath,proposal),auth,s.service,origin),405);
  await fails(contentDuplicationRoutes(request(path),auth,null,origin),503);
  await fails(contentDuplicationRoutes(request(path,proposal),auth,{moveRequest:s.service.moveRequest},origin),503);
  expect(s.calls).toEqual([]);
});

test('POST origin is checked before body use; admission holds before parsing and releases invalid proposals without mutation',async()=>{
  const s=fixture(),badOrigin=new Request(origin+path,{method:'POST',headers:{origin:'http://example.test','content-type':'application/json'},body:'not-json'});
  await fails(contentDuplicationRoutes(badOrigin,auth,s.service,origin),403);expect(badOrigin.bodyUsed).toBe(false);expect(s.calls).toEqual([]);
  for(const body of [{...proposal,extra:true},{...proposal,sourceContentId:'bad'},{...proposal,title:' '},{...proposal,kind:'other'}])await fails(contentDuplicationRoutes(request(path,body),auth,s.service,origin),422);
  expect(s.calls.filter(call=>call.startsWith('duplicate:'))).toEqual([]);expect(s.calls.filter(call=>call==='released')).toHaveLength(4);
  let admit!:()=>void;const req=request(path,proposal);
  s.service.moveRequest=async(_actor,scope,work)=>{expect(scope).toBe(project);expect(req.bodyUsed).toBe(false);await new Promise<void>(resolve=>{admit=resolve;});return work();};
  const pending=contentDuplicationRoutes(req,auth,s.service,origin);expect(req.bodyUsed).toBe(false);expect(s.calls.filter(call=>call.startsWith('duplicate:'))).toEqual([]);admit();expect((await pending)!.status).toBe(201);expect(req.bodyUsed).toBe(true);
});

test('body syntax, MIME and 16KiB bounds use duplication-specific copy and cannot call the mutation',async()=>{
  const s=fixture();
  for(const [body,mime,status,message] of [['{','application/json',400,'The duplication proposal is invalid JSON.'],['x'.repeat(16385),'application/json',413,'The duplication proposal is too large.'],['{}','text/plain',415,undefined]] as const){
    await fails(contentDuplicationRoutes(new Request(origin+path,{method:'POST',headers:{origin,'content-type':mime},body}),auth,s.service,origin),status,message);
  }
  expect(s.calls.filter(call=>call==='released')).toHaveLength(3);expect(s.calls.filter(call=>call.startsWith('duplicate:'))).toEqual([]);
});

test('abort before admission, during a stalled body or after a service response cannot project success',async()=>{
  const s=fixture(),before=new AbortController();before.abort();await fails(contentDuplicationRoutes(request(path,proposal,before.signal),auth,s.service,origin),408);expect(s.calls).toEqual([]);
  const controller=new AbortController();let cancelled=false;
  const body=new ReadableStream<Uint8Array>({start(stream){stream.enqueue(new TextEncoder().encode('{'));},cancel(){cancelled=true;}});
  const req=new Request(origin+path,{method:'POST',headers:{origin,'content-type':'application/json'},body,signal:controller.signal,duplex:'half'} as RequestInit);
  const pending=contentDuplicationRoutes(req,auth,s.service,origin);controller.abort();await fails(pending,408,'The duplication request was interrupted.');expect(cancelled).toBe(true);expect(s.calls.filter(call=>call.startsWith('duplicate:'))).toEqual([]);expect(s.calls.at(-1)).toBe('released');
  const late=new AbortController();s.service.readDuplicateOperation=async()=>{late.abort();return {operation:receipt};};await fails(contentDuplicationRoutes(request(path,undefined,late.signal),auth,s.service,origin),408);
});

test('both-kind proposals remain literal and requests never automatically retry a service rejection',async()=>{
  const s=fixture(),demo={...proposal,kind:'demo' as const};let attempts=0;
  s.service.duplicateContent=async(_actor,target,operation,body,signal)=>{attempts++;expect(target).toBe(project);expect(operation).toBe(uuid);expect(body).toEqual(demo);expect(signal).toBeInstanceOf(AbortSignal);throw new ApiError(409,'Review the current Draft.');};
  await fails(contentDuplicationRoutes(request(path,demo),auth,s.service,origin),409);expect(attempts).toBe(1);expect(s.calls.at(-1)).toBe('released');
});

test('case-equivalent UUID spellings dispatch the same canonical POST and GET operation identity',async()=>{
  const s=fixture(),uppercase=path.replace(uuid,uuid.toUpperCase());
  expect((await contentDuplicationRoutes(request(uppercase,proposal),auth,s.service,origin))!.status).toBe(201);
  expect(await (await contentDuplicationRoutes(request(uppercase),auth,s.service,origin))!.json()).toEqual({operation:receipt});
  expect(s.calls).toEqual([`gate:${project}`,`duplicate:${project}:${uuid}`,'released',`gate:${project}`,`read:${project}:${uuid}`,'released']);
});
