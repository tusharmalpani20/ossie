import { expect, test } from 'bun:test';
import { contentRecoveryRoutes, type ContentRecoveryService } from './content-recovery-routes';
import { ApiError, type Session } from './core';
const projectId='01K6M000000000000000000003',actorId='01K6M000000000000000000004';
const auth:Session={id:'01K6M000000000000000000005',user_id:actorId,name:'Owner',email:'owner@example.test',active_organization_id:null};
const query={kind:'document' as const,q:'  literal %_\\  ',sort:'newest' as const,page:100,pageSize:25 as const};
const page={organizationId:'01K6M000000000000000000002',projectId,asOf:'2026-10-05T12:00:00.000Z',query,page:1,total:1,totalAll:2,
  items:[{content:{id:'01K6M000000000000000000001',organizationId:'01K6M000000000000000000002',projectId,kind:'document',title:'literal %_\\',generation:2,revision:7,lifecycleRevision:2,deletedAt:'2026-10-05T12:00:00.000Z',recoveryDeadline:'2026-11-04T12:00:00.000Z'},canRestore:true}]};
const path=`/api/projects/${projectId}/deleted-contents`;
const search=new URLSearchParams(Object.entries(query).map(([key,value])=>[key,String(value)]));
const request=(suffix=search.toString(),signal?:AbortSignal)=>new Request(`http://localhost:3000${path}?${suffix}`,{signal});
async function fails(work:Promise<unknown>,status:number){let error:unknown;try{await work;}catch(caught){error=caught;}expect(error).toBeInstanceOf(ApiError);expect((error as ApiError).status).toBe(status);}

test('exact GET preserves literal query and requested/effective page through private response projection',async()=>{
  const req=request();let captured:unknown;
  const service:ContentRecoveryService={async readRecovery(session,id,received,signal){captured={session,id,received,signal};return page;}};
  const response=await contentRecoveryRoutes(req,auth,service);
  expect(captured).toEqual({session:auth,id:projectId,received:query,signal:req.signal});
  expect(await response!.json()).toEqual(page);expect(response!.headers.get('Cache-Control')).toBe('no-store, private');
});

test('unsupported methods, session absence, noncanonical IDs and ambiguous queries never call the service',async()=>{
  let calls=0;const service:ContentRecoveryService={async readRecovery(){calls++;return page;}};
  await fails(contentRecoveryRoutes(request(),null,service),401);
  for(const method of ['POST','DELETE','HEAD'])await fails(contentRecoveryRoutes(new Request(request().url,{method}),auth,service),405);
  await fails(contentRecoveryRoutes(new Request(request().url.replace(projectId,projectId.toLowerCase())),auth,service),404);
  for(const suffix of ['',search+'&kind=demo',search+'&extra=1',search.toString().replace('page=100','page=01'),search.toString().replace('kind=document','kind=all')])
    await fails(contentRecoveryRoutes(request(suffix),auth,service),422);
  await fails(contentRecoveryRoutes(request(),auth,null),503);
  await fails(contentRecoveryRoutes(request(),auth,{}),503);
  expect(await contentRecoveryRoutes(new Request('http://localhost:3000/api/projects/'+projectId+'/contents'),auth,service)).toBeNull();
  expect(calls).toBe(0);
});

test('wrong Project, wrong query echo and malformed row capabilities are withheld',async()=>{
  for(const value of [{...page,projectId:actorId},
    {...page,query:{...query,q:query.q.trim()}}, {...page,query:{...query,page:99}},
    {...page,query:{...query,pageSize:50}}, {...page,query:{...query,sort:'name'}},
    {...page,query:{...query,kind:'demo'},items:[{...page.items[0],content:{...page.items[0]!.content,kind:'demo'}}]},
    {...page,items:[{...page.items[0],canRestore:false}]}, {...page,privateDraft:{}},
    {...page,items:[{...page.items[0],content:{...page.items[0]!.content,projectId:actorId}}]}]){
    await fails(contentRecoveryRoutes(request(),auth,{async readRecovery(){return value;}}),503);
  }
});

test('input mutation cannot rewrite the original requested query used for response binding',async()=>{
  await fails(contentRecoveryRoutes(request(),auth,{async readRecovery(_auth,_id,received){received.q='altered';return {...page,query:received};}}),503);
});

test('pre-abort skips service and abort after delayed service completion withholds private metadata',async()=>{
  const controller=new AbortController();controller.abort();let calls=0;
  await fails(contentRecoveryRoutes(request(search.toString(),controller.signal),auth,{async readRecovery(){calls++;return page;}}),408);
  expect(calls).toBe(0);
  let finish!:(value:unknown)=>void;const pendingResponse=new Promise<unknown>(resolve=>{finish=resolve;});
  const signal=new AbortController(),pending=contentRecoveryRoutes(request(search.toString(),signal.signal),auth,{async readRecovery(){calls++;return pendingResponse;}});
  expect(calls).toBe(1);signal.abort();finish(page);await fails(pending,408);
});

test('service denial is preserved rather than converted into empty recovery results',async()=>{
  for(const status of [401,403,404,410])await fails(contentRecoveryRoutes(request(),auth,{async readRecovery(){throw new ApiError(status,'Unavailable');}}),status);
});
