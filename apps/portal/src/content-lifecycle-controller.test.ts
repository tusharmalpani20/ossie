import { expect, test } from 'bun:test';
import { ContentLifecycleController, type ContentLifecycleContext, type ContentLifecycleTransport, type ContentLifecycleDeadline } from './content-lifecycle-controller';
import type { ContentLifecycleReview } from '@ossie/shared';
const scope={contentId:'01K6M000000000000000000001',organizationId:'01K6M000000000000000000002',projectId:'01K6M000000000000000000003',kind:'document' as const};
const actor='01K6M000000000000000000004';
const review:ContentLifecycleReview={content:{id:scope.contentId,organizationId:scope.organizationId,projectId:scope.projectId,kind:scope.kind,title:' Raw title ',generation:2,revision:7,lifecycleRevision:1,deletedAt:null,recoveryDeadline:null},asOf:'2020-01-01T00:00:00.000Z',canRestore:false,dependencies:{links:2,activeLinks:1,expiredLinks:0,revokedLinks:1,publications:1,historyVersions:3,referencedMedia:2}};
const json=(value:unknown)=>Response.json(value);
function outcome(path:string,body:unknown,current?:ContentLifecycleReview){
  const proposal=body as {expectedLifecycleRevision:number;kind:'document'|'demo';confirmationTitle?:string};
  const action=path.includes('delete-operations')?'delete':'restore';
  const saved:ContentLifecycleReview={...structuredClone(review),asOf:'2020-01-02T00:00:00.000Z',canRestore:action==='delete',content:{...review.content,kind:proposal.kind,lifecycleRevision:proposal.expectedLifecycleRevision+1,deletedAt:action==='delete'?'2020-01-02T00:00:00.000Z':null,recoveryDeadline:action==='delete'?'2020-02-01T00:00:00.000Z':null}};
  return {operation:{operationId:path.split('/').at(-1)!,actorId:actor,action,review:saved},review:current??saved};
}
function setup(transport:ContentLifecycleTransport,changed=()=>{},clock?:ContentLifecycleDeadline){
  const state={actor,read:true,manage:true,online:true,lost:0};
  const context:ContentLifecycleContext={actorId:()=>state.actor,canRead:()=>state.read,canManage:()=>state.manage,online:()=>state.online};
  const controller=new ContentLifecycleController(scope,context,changed,()=>{state.lost++;},transport,clock);
  return {controller,state};
}
test('review and exact title confirmation precede one frozen Delete; current state stays separate from its receipt',async()=>{
  const calls:{path:string;body:unknown}[]=[];
  const {controller}=setup(async(input,init)=>{const path=String(input),body=init?.body?JSON.parse(String(init.body)):undefined;calls.push({path,body});return json(body?outcome(path,body):review);});
  await controller.load();expect(controller.view.review).toEqual(review);
  controller.stageTitle('Raw title');await controller.delete();expect(calls).toHaveLength(1);
  controller.stageTitle(review.content.title);await controller.delete();
  expect(calls).toHaveLength(2);expect(controller.view.phase).toBe('confirmed');
  expect(controller.view.operation?.action).toBe('delete');expect(controller.view.review?.content.lifecycleRevision).toBe(2);
});

test('initial malformed or foreign review hides facts; management loss clears even an otherwise readable Member',async()=>{
  for(const changed of [{id:actor},{projectId:actor},{organizationId:actor},{kind:'demo'}]){
    const {controller}=setup(async()=>json({...review,content:{...review.content,...changed}}));
    await controller.load();expect(controller.view.review).toBeNull();expect(controller.view.verified).toBe(false);
  }
  const {controller,state}=setup(async()=>json(review));await controller.load();controller.stageTitle(review.content.title);
  state.manage=false;controller.contextChanged();expect(controller.view.accessDenied).toBe(true);
  expect(controller.view.review).toBeNull();expect(controller.view.confirmationTitle).toBe('');expect(state.lost).toBe(1);
  await controller.load();expect(state.lost).toBe(1);
});

test('unknown keeps one UUID/proposal and GET-only Check accepts old Delete with newer current Restore',async()=>{
  let captured:{path:string;body:unknown}|undefined;const calls:string[]=[];
  const restored={...review,asOf:'2020-01-03T00:00:00.000Z',content:{...review.content,lifecycleRevision:3}};
  const {controller}=setup(async(input,init)=>{const path=String(input);calls.push(`${init?.method}:${path}`);
    if(init?.method==='POST'){captured={path,body:JSON.parse(String(init.body))};throw Error('Lost response');}
    if(path.includes('operations'))return json(outcome(captured!.path,captured!.body,restored));return json(review);});
  await controller.load();controller.stageTitle(review.content.title);await controller.delete();
  const frozen=structuredClone(controller.view.proposal),operationId=controller.view.operationId;
  expect(controller.view.phase).toBe('unknown');expect(controller.view.review).toBeNull();expect(controller.view.reviewed).toEqual(review);
  await controller.delete();await controller.load();controller.stageTitle('Changed');
  expect(controller.view.proposal).toEqual(frozen);expect(controller.view.operationId).toBe(operationId);
  await controller.check();expect(controller.view.phase).toBe('confirmed');
  expect(controller.view.operation?.review.content.deletedAt).not.toBeNull();expect(controller.view.review?.content.deletedAt).toBeNull();
  expect(calls.filter(call=>call.startsWith('POST:'))).toHaveLength(1);
  expect(calls.at(-1)).toContain(`/${operationId}?kind=document`);
});

test('Restore recovery preserves its old active receipt beside current re-deleted state',async()=>{
  const deleted=outcome(`/lifecycle-delete-operations/00000000-0000-0000-0000-000000000000`,{kind:'document',expectedLifecycleRevision:1}).review;
  let captured:{path:string;body:unknown}|undefined;
  const newer={...deleted,asOf:'2020-01-04T00:00:00.000Z',content:{...deleted.content,lifecycleRevision:4,generation:3,revision:9,title:'Later source'}};
  const {controller}=setup(async(input,init)=>{const path=String(input);if(init?.method==='POST'){captured={path,body:JSON.parse(String(init.body))};throw Error();}
    return json(path.includes('operations')?outcome(captured!.path,captured!.body,newer):deleted);});
  await controller.load();await controller.restore();await controller.check();
  expect(controller.view.operation?.action).toBe('restore');expect(controller.view.operation?.review.content.deletedAt).toBeNull();
  expect(controller.view.review?.content.lifecycleRevision).toBe(4);expect(controller.view.review?.content.title).toBe('Later source');
});

test('409 retains exact proposal/title until explicit fresh review and explicit new confirmation',async()=>{
  const bodies:unknown[]=[];let reads=0;
  const fresh={...review,asOf:'2020-01-02T00:00:00.000Z',content:{...review.content,revision:8}};
  const {controller}=setup(async(_input,init)=>{if(init?.method==='POST'){bodies.push(JSON.parse(String(init.body)));return new Response(null,{status:409});}return json(++reads===1?review:fresh);});
  await controller.load();controller.stageTitle(review.content.title);await controller.delete();
  expect(controller.view.phase).toBe('failed');expect(controller.view.reviewRequired).toBe(true);
  expect(controller.view.reviewed).toEqual(review);const old=structuredClone(controller.view.proposal);
  await controller.delete();expect(bodies).toHaveLength(1);expect(reads).toBe(1);
  await controller.review();expect(controller.view.proposal).toEqual(old);expect(controller.view.review?.content.revision).toBe(8);
  expect(controller.view.confirmationTitle).toBe(review.content.title);await controller.delete();expect(bodies).toHaveLength(2);
  expect(bodies[1]).toMatchObject({expectedRevision:8});
});

test('a confirmed absent GET unlocks the attempt but cannot silently create another POST',async()=>{
  let posts=0,reads=0;
  const {controller}=setup(async(input,init)=>{if(init?.method==='POST'){posts++;throw Error();}reads++;
    return json(String(input).includes('operations')?{operation:null,review}:review);});
  await controller.load();controller.stageTitle(review.content.title);await controller.delete();await controller.check();
  expect(controller.view.phase).toBe('failed');expect(controller.view.operationId).toBeNull();expect(controller.view.reviewRequired).toBe(true);
  await controller.delete();expect(posts).toBe(1);expect(reads).toBe(2);
  await controller.review();await controller.delete();expect(posts).toBe(2);
});

test('mismatched actor, source fences, immutable counts or operation identity stay unknown',async()=>{
  for(const corrupt of ['actor','revision','counts','operation'] as const){
    const {controller}=setup(async(input,init)=>{if(init?.method!=='POST')return json(review);
      const result=outcome(String(input),JSON.parse(String(init.body)));
      if(corrupt==='actor')result.operation.actorId=scope.projectId;
      if(corrupt==='operation')result.operation.operationId='00000000-0000-0000-0000-000000000000';
      if(corrupt==='revision')result.operation.review.content.revision=8;
      if(corrupt==='counts')result.operation.review.dependencies={...result.operation.review.dependencies,publications:2};
      return json(result);});
    await controller.load();controller.stageTitle(review.content.title);await controller.delete();
    expect(controller.view.phase).toBe('unknown');expect(controller.view.operation).toBeNull();expect(controller.view.operationId).not.toBeNull();
  }
});

test('authoritative denial headers clear before stalled bodies; nonJSON and oversized successful responses stay unknown',async()=>{
  for(const status of [401,403,404,410]){
    let cancelled=false;const body=new ReadableStream({cancel(){cancelled=true;}});
    const {controller,state}=setup(async(_input,init)=>init?.method==='POST'?new Response(body,{status}):json(review));
    await controller.load();controller.stageTitle(review.content.title);await controller.delete();
    expect(controller.view.accessDenied).toBe(true);expect(controller.view.reviewed).toBeNull();expect(controller.view.proposal).toBeNull();
    expect(state.lost).toBe(1);expect(cancelled).toBe(true);
  }
  for(const response of [new Response('not JSON',{headers:{'Content-Type':'text/plain'}}),
    new Response('x'.repeat(65537),{headers:{'Content-Type':'application/json'}})]){
    const {controller}=setup(async(_input,init)=>init?.method==='POST'?response:json(review));await controller.load();controller.stageTitle(review.content.title);await controller.delete();
    expect(controller.view.phase).toBe('unknown');expect(controller.view.review).toBeNull();
  }
});

test('reentrant callbacks cannot mutate the frozen proposal or duplicate a POST',async()=>{
  let controller:ContentLifecycleController,posts=0,body:unknown;
  ({controller}=setup(async(input,init)=>{if(init?.method==='POST'){posts++;body=JSON.parse(String(init.body));return json(outcome(String(input),body));}return json(review);},()=>{
    if(controller?.view.phase==='pending'){controller.view.proposal!.expectedRevision=999;controller.view.reviewed!.content.title='Display mutation';void controller.delete();}
  }));
  await controller.load();controller.stageTitle(review.content.title);await controller.delete();
  expect(posts).toBe(1);expect(body).toMatchObject({expectedRevision:7,confirmationTitle:review.content.title});expect(controller.view.phase).toBe('confirmed');
});

function clock(){const active=new Set<()=>void>();return {active,deadline:((expire:()=>void)=>{active.add(expire);return()=>{active.delete(expire);};}) as ContentLifecycleDeadline,fire(){for(const expire of [...active])expire();}};}
test('real elapsed deadline settles ignored fetch for POST and GET Check, cancels late body, and preserves exact recovery',async()=>{
  const timer=clock();let late!:(response:Response)=>void,postSignal:AbortSignal|undefined,captured:{path:string;body:unknown}|undefined,gets=0,cancelled=false;
  const {controller}=setup(async(input,init)=>{
    const path=String(input);
    if(init?.method==='POST'){postSignal=init.signal as AbortSignal;captured={path,body:JSON.parse(String(init.body))};return new Promise<Response>(resolve=>{late=resolve;});}
    if(path.includes('operations')&&++gets===1)return new Promise<Response>(()=>{});
    return json(path.includes('operations')?outcome(captured!.path,captured!.body):review);
  },()=>{},timer.deadline);
  await controller.load();expect(timer.active.size).toBe(0);controller.stageTitle(review.content.title);
  const pending=controller.delete();const operationId=controller.view.operationId;timer.fire();await pending;
  expect(postSignal?.aborted).toBe(true);expect(controller.view.phase).toBe('unknown');expect(timer.active.size).toBe(0);
  late(new Response(new ReadableStream({cancel(){cancelled=true;}}),{headers:{'Content-Type':'application/json'}}));
  await Promise.resolve();await Promise.resolve();expect(cancelled).toBe(true);expect(controller.view.operation).toBeNull();
  const checking=controller.check();timer.fire();await checking;
  expect(controller.view.phase).toBe('unknown');expect(controller.view.operationId).toBe(operationId);expect(timer.active.size).toBe(0);
  await controller.check();expect(controller.view.operation?.operationId).toBe(operationId!);expect(controller.view.phase).toBe('confirmed');expect(timer.active.size).toBe(0);
});

test('deadline settles a stalled success body; management/actor loss and disposal prevent late private restoration',async()=>{
  const timer=clock();let cancelled=false;
  const {controller}=setup(async(_input,init)=>init?.method==='POST'?new Response(new ReadableStream<Uint8Array>({start(c){c.enqueue(new TextEncoder().encode('{'));},cancel(){cancelled=true;}}),{headers:{'Content-Type':'application/json'}}):json(review),()=>{},timer.deadline);
  await controller.load();controller.stageTitle(review.content.title);const post=controller.delete();
  await Promise.resolve();await Promise.resolve();timer.fire();await post;
  expect(controller.view.phase).toBe('unknown');expect(cancelled).toBe(true);expect(timer.active.size).toBe(0);
  controller.dispose();expect(controller.view.reviewed).toBeNull();expect(controller.view.operationId).toBeNull();
  for(const transition of ['role','actor','dispose'] as const){
    let finish!:(response:Response)=>void;const t=clock();
    const {controller:c,state}=setup(async()=>new Promise<Response>(resolve=>{finish=resolve;}),()=>{},t.deadline);
    const load=c.load();expect(t.active.size).toBe(1);
    if(transition==='role'){state.manage=false;c.contextChanged();}else if(transition==='actor'){state.actor=scope.projectId;c.contextChanged();}else c.dispose();
    await load;finish(json(review));await Promise.resolve();await Promise.resolve();
    expect(c.view.review).toBeNull();expect(c.view.reviewed).toBeNull();expect(t.active.size).toBe(0);
    expect(state.lost).toBe(transition==='dispose'?0:1);
  }
});

test('management loss during pending write or exact Check clears all private attempt data and aborts',async()=>{
  for(const phase of ['pending','checking'] as const){
    let stop!:(response:Response)=>void;
    const {controller,state}=setup(async(input,init)=>{
      if(init?.method==='POST'){if(phase==='checking')throw Error();return new Promise<Response>(resolve=>{stop=resolve;});}
      if(String(input).includes('operations'))return new Promise<Response>(resolve=>{stop=resolve;});return json(review);
    });
    await controller.load();controller.stageTitle(review.content.title);const pending=controller.delete();
    if(phase==='checking'){await pending;const check=controller.check();state.manage=false;controller.contextChanged();await check;}else{state.manage=false;controller.contextChanged();await pending;}
    stop(json({operation:null,review}));await Promise.resolve();
    expect(controller.view.accessDenied).toBe(true);expect(controller.view.proposal).toBeNull();expect(controller.view.operationId).toBeNull();
    expect(controller.view.confirmationTitle).toBe('');expect(state.lost).toBe(1);
  }
});

test('cancel/supersede settle ignored reads; reentrant cancel cannot start a write',async()=>{
  let late!:(response:Response)=>void,reads=0;
  const {controller}=setup(async()=>++reads===1?new Promise<Response>(resolve=>{late=resolve;}):json(review));
  const first=controller.load();controller.cancel();await first;await controller.load();late(json({...review,content:{...review.content,title:'Late private title'}}));
  await Promise.resolve();expect(controller.view.review?.content.title).toBe(review.content.title);
  let c:ContentLifecycleController,posts=0;
  ({controller:c}=setup(async(_input,init)=>{if(init?.method==='POST')posts++;return json(review);},()=>{if(c?.view.phase==='pending')c.cancel();}));
  await c.load();c.stageTitle(review.content.title);await c.delete();expect(posts).toBe(0);expect(c.view.phase).toBe('unknown');expect(c.view.operationId).not.toBeNull();
});

test('Demo Delete and Restore use exact Demo namespace and retain fixed kind and Content identity',async()=>{
  const demoScope={...scope,kind:'demo' as const},demoReview={...review,content:{...review.content,kind:'demo' as const}};
  const calls:{path:string;method:string;body:unknown}[]=[];let controller:ContentLifecycleController;
  const context:ContentLifecycleContext={actorId:()=>actor,canRead:()=>true,canManage:()=>true,online:()=>true};
  controller=new ContentLifecycleController(demoScope,context,()=>{
    // Presentation data cannot rewrite the fixed Demo proposal reserved before notification.
    if(controller.view.phase==='pending')controller.view.proposal!.kind='document';
  },()=>{},async(input,init)=>{
    const path=String(input),body=init?.body?JSON.parse(String(init.body)):undefined;
    calls.push({path,method:init?.method??'GET',body});
    return json(body?outcome(path,body):demoReview);
  });
  await controller.load();expect(calls[0]).toEqual({path:`/api/contents/${scope.contentId}/lifecycle?kind=demo`,method:'GET',body:undefined});
  controller.stageTitle(demoReview.content.title);const deletion=await controller.delete();
  expect(deletion?.action).toBe('delete');expect(deletion?.review.content.kind).toBe('demo');
  expect(controller.view.review?.content).toMatchObject({id:scope.contentId,projectId:scope.projectId,organizationId:scope.organizationId,kind:'demo',lifecycleRevision:2});
  expect(calls[1]!.path).toBe(`/api/contents/${scope.contentId}/lifecycle-delete-operations/${deletion!.operationId}`);
  expect(calls[1]!.body).toEqual({kind:'demo',expectedGeneration:2,expectedRevision:7,expectedLifecycleRevision:1,confirmationTitle:demoReview.content.title,dependencies:demoReview.dependencies});
  const restoration=await controller.restore();
  expect(restoration?.action).toBe('restore');expect(restoration?.review.content.kind).toBe('demo');
  expect(calls[2]!.path).toBe(`/api/contents/${scope.contentId}/lifecycle-restore-operations/${restoration!.operationId}`);
  expect(calls[2]!.body).toEqual({kind:'demo',expectedGeneration:2,expectedRevision:7,expectedLifecycleRevision:2});
  expect(controller.view.review?.content).toEqual({...demoReview.content,lifecycleRevision:3});
  expect(calls.filter(call=>call.method==='POST')).toHaveLength(2);
});
