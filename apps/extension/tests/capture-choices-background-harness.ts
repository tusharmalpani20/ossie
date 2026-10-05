// The real worker handles messages; only Chrome APIs and HTTP are modeled.
import assert from 'node:assert/strict';
import type { CaptureTarget } from '@ossie/shared';

const scenario = Bun.argv[2];
const id = (n: number) => String(n).padStart(26, '0');
const extensionId = 'a'.repeat(32);
const popup = `chrome-extension://${extensionId}/popup.html`;
const origin = 'https://fixture.example';
const credential = 'A'.repeat(43);
const organization = { id: id(2), name: 'Selected Organization', slug: 'selected', role: 'member', internalTheme: 'ossie-pop' };
const project = { id: id(3), organizationId: organization.id, name: 'Selected Project', slug: 'selected-project', role: 'member' };
const connection: Record<string, unknown> = {
  version: 1, instance: { id: id(4), origin, label: 'Fixture', protocolMajor: 1, capture: true },
  user: { id: id(1), name: 'Fixture user', email: 'fixture@example.test' }, credential,
  sessionExpiresAt: '2099-01-01T00:00:00.000Z', organization, project, handoff: null, signoutUnknown: false,
};
const capture = {
  version: 1, scope: { instanceId: id(4), origin, actorId: id(1), organizationId: id(2), projectId: id(3),
    kind: 'demo', instanceLabel: 'Fixture', organizationName: organization.name, projectName: project.name },
  createOperationId: '3b749df4-2b8a-45b1-89e4-a11f9ce4e612', serverReceipt: null, localState: 'paused',
  pendingAction: null, finish: null, saved: null, error: null,
};
const storage = { 'ossie.connection': connection, 'ossie.capture': capture };
const before = JSON.stringify(storage);
const originalConnection = structuredClone(connection);
type Reply = { ok: boolean; data?: unknown; error?: string; status?: number; fields?: unknown };
type Sender = { id: string; url: string };
let listener!: (message: unknown, sender: Sender, respond: (reply: Reply) => void) => boolean;
let reads = 0, writes = 0;
const requests: { url: URL; options?: RequestInit }[] = [];
(globalThis as unknown as { chrome: unknown }).chrome = {
  storage: { local: {
    setAccessLevel: async () => {},
    get: async () => { reads++; return structuredClone(storage); },
    set: async () => { writes++; throw new Error('Unexpected state write'); },
  } },
  permissions: { contains: async ({ origins }: { origins: string[] }) => {
    assert.deepEqual(origins, [`${origin}/*`]); return scenario !== 'permission';
  } },
  commands: { getAll: async () => [] },
  runtime: { id: extensionId, getURL: (path: string) => `chrome-extension://${extensionId}/${path}`,
    onMessage: { addListener: (fn: typeof listener) => listener = fn } },
};
let wire: unknown;
let status = 200;
let releaseResponse: (() => void) | null = null;
let responseStarted: (() => void) | null = null;
globalThis.fetch = (async (input: RequestInfo | URL, options?: RequestInit) => {
  const url = new URL(String(input)); requests.push({ url, options });
  assert.equal(url.origin, origin);
  assert([`/api/extension/projects/${project.id}/capture-destinations/${id(10)}/parents`, `/api/extension/projects/${project.id}/capture-destinations/${id(10)}/entries`].includes(url.pathname));
  assert.equal(options?.method, 'GET'); assert.equal(options?.credentials, 'omit');
  assert.equal(options?.redirect, 'error'); assert.equal(options?.body, undefined);
  assert.equal(new Headers(options?.headers).get('Authorization'), `Bearer ${credential}`);
  assert(options?.signal instanceof AbortSignal);
  if (scenario === 'network') throw new Error(`private server diagnostic ${credential}`);
  if (responseStarted) {
    responseStarted(); await new Promise<void>(resolve => releaseResponse = resolve);
  }
  if (scenario === 'oversized') return new Response('x'.repeat(262145));
  if (scenario === 'malformed') return new Response('{invalid');
  return Response.json(wire, { status });
}) as typeof fetch;
await import('../src/background.ts');
function target(kind:'document'|'demo'='document'):CaptureTarget {
 return {contentId:id(10),kind,expectedGeneration:2,expectedRevision:7};
}
function dispatch(action:'captureParents'|'captureEntries', selected:unknown=target(), extra:Record<string,unknown>={}, sender={id:extensionId,url:popup}) {
 return new Promise<Reply>(resolve=>listener({action,target:selected,...(action==='captureEntries'?{parentId:id(11)}:{}),...extra},sender,resolve));
}
function fixture(kind:'document'|'demo'='document', entries=false, requestedPage=1, empty=false) {
 const content={id:id(10),projectId:project.id,kind,title:'Current Draft',generation:2,revision:7};
 const parent={id:id(11),title:'Source checks',position:1};
 const neighbor=(position:number)=>({id:id(30+position),type:kind==='document'?'step':'screen',title:'Source '+position,position,ordinal:position});
 if(entries) return empty?{content,parent,previous:null,items:[],total:0,page:1,pageSize:25}:
  {content,parent,previous:requestedPage===1?null:neighbor(25),items:Array.from({length:requestedPage===1?25:2},(_,i)=>neighbor((requestedPage===1?0:25)+i+1)),total:27,page:requestedPage,pageSize:25};
 const offset=requestedPage===1?0:25;
 return {content,items:Array.from({length:requestedPage===1?25:2},(_,i)=>({id:id(100+offset+i),title:'Parent '+(offset+i+1),position:offset+i+1,entryCount:0})),total:27,page:requestedPage,pageSize:25};
}
function safeFailure(reply:Reply) {
 assert.equal(reply.ok,false);assert.equal(reply.data,undefined);
 const text=JSON.stringify(reply);assert(!text.includes(credential));assert(!text.includes('private server diagnostic'));
 assert(!reply.fields||Object.keys(reply.fields as object).length===0);
}
const actions=['captureParents','captureEntries'] as const;
if(scenario==='valid') {
 for(const action of actions)for(const kind of ['document','demo'] as const)for(const page of [1,2,1000000]) {
  const effective=page===1?1:2;wire=fixture(kind,action==='captureEntries',effective);
  const reply=await dispatch(action,target(kind),{page}, {id:extensionId,url:`chrome-extension://${extensionId}/${kind==='document'?'popup':'sidepanel'}.html?view=choices#capture`});
  assert.equal(reply.ok,true);assert.deepEqual(reply.data,wire);
  const params=requests.at(-1)!.url.searchParams;
  assert.deepEqual([...params.keys()].sort(),['generation','kind','page',...(action==='captureEntries'?['parentId']:[]),'revision'].sort());
  assert.equal(params.get('page'),String(page));assert.equal(params.get('kind'),kind);assert.equal(params.get('generation'),'2');assert.equal(params.get('revision'),'7');
  assert.equal(params.get('parentId'),action==='captureEntries'?id(11):null);
 }
 wire=fixture('document',true,1,true);const empty=await dispatch('captureEntries');assert.equal(empty.ok,true);assert.deepEqual(empty.data,wire);
 assert.equal(requests.at(-1)!.url.searchParams.get('page'),'1');
} else if(scenario==='sender') {
 for(const action of actions)for(const sender of [{id:extensionId,url:`${origin}/page`},{id:'b'.repeat(32),url:popup},{id:extensionId,url:`chrome-extension://${extensionId}/content.html`}])safeFailure(await dispatch(action,target(),{},sender));
 assert.equal(reads,0);assert.equal(requests.length,0);
} else if(scenario==='arguments') {
 for(const action of actions) {
  for(const extra of [{origin:'https://foreign.example'},{organizationId:id(20)},{projectId:id(21)},{pageSize:25},{page:0},{page:1000001},{page:'2'},{page:1.5},{parentId:action==='captureParents'?id(11):'invalid'},{parentId:undefined},{fallback:true}])safeFailure(await dispatch(action,target(),extra));
  for(const invalid of [null,[],{type:'new',kind:'document'},{...target(),kind:'other'},{...target(),expectedGeneration:0},{...target(),expectedRevision:'7'},{...target(),contentId:'invalid'},{...target(),private:'private server diagnostic'}])safeFailure(await dispatch(action,invalid));
 }
 assert.equal(requests.length,0);
} else if(scenario==='scope') {
 for(const patch of [{project:null},{organization:null},{user:null},{credential:null},{signoutUnknown:true},{project:{...project,organizationId:id(20)}}])for(const action of actions) {
  Object.assign(connection,structuredClone(originalConnection),patch);safeFailure(await dispatch(action));
 }
 Object.assign(connection,originalConnection);assert.equal(requests.length,0);
} else if(scenario==='late-scope'||scenario==='caller-mutation') {
 const changes=scenario==='caller-mutation'?[{}]:[
  {project:{...project,id:id(20)}},{project:{...project,organizationId:id(20)}},{project:null},
  {organization:{...organization,id:id(20)}},{instance:{...(connection.instance as object),id:id(20)}},
  {instance:{...(connection.instance as object),origin:'https://changed.example'}},{user:{id:id(20),name:'Different actor'}},
  {credential:'B'.repeat(43)},{signoutUnknown:true},
 ];
 for(const action of actions)for(const patch of changes) {
  const selected=target();wire=fixture('document',action==='captureEntries');
  const started=new Promise<void>(resolve=>responseStarted=resolve);const pending=dispatch(action,selected);await Promise.race([started,pending.then(()=>{throw Error('Expected real broker network dispatch')})]);
  if(scenario==='caller-mutation'){selected.contentId=id(20);selected.expectedRevision=8;selected.kind='demo';}
  else Object.assign(connection,patch);
  releaseResponse!();responseStarted=null;const reply=await pending;
  if(scenario==='caller-mutation'){assert.equal(reply.ok,true);assert.deepEqual(reply.data,wire);}else safeFailure(reply);
  Object.assign(connection,structuredClone(originalConnection));
 }
} else if(scenario==='invalid') {
 for(const action of actions) {
  const good=fixture('document',action==='captureEntries') as Record<string,unknown>;
  for(const bad of [null,{...good,draft:'private server diagnostic'},{...good,pageSize:50},{...good,total:0},
   ...[{id:id(20)},{projectId:id(20)},{kind:'demo'},{generation:3},{revision:8},{summary:'private server diagnostic'}].map(patch=>({...good,content:{...(good.content as object),...patch}})),
   action==='captureEntries'?{...good,parent:{...(good.parent as object),id:id(20)}}:{...good,items:[{id:id(11),title:'Source',position:2,entryCount:0}]}]) {
   wire=bad;safeFailure(await dispatch(action));
  }
 }
} else if(scenario==='denied') {
 for(const action of actions)for(const code of [401,403,404,409,410,503]) {
  status=code;wire={error:`private server diagnostic ${credential}`,fields:{secret:'private server diagnostic'}};
  const reply=await dispatch(action);safeFailure(reply);assert.equal(reply.status,code);
 }
} else {
 assert(['permission','network','oversized','malformed'].includes(scenario!));
 for(const action of actions)safeFailure(await dispatch(action));
 assert.equal(requests.length,scenario==='permission'?0:2);
}
assert.equal(writes,0);assert.equal(JSON.stringify(storage),before,'Read conserves connection and paused capture');
console.log(JSON.stringify({passed:true,scenario}));
