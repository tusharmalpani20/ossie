// Each case imports the real worker in a fresh process; only browser APIs/network are modeled.
import assert from 'node:assert/strict';
const scenario = Bun.argv[2];
const id = (n: number) => String(n).padStart(26, '0');
const extensionId = 'a'.repeat(32), popup = `chrome-extension://${extensionId}/popup.html`;
const origin = 'https://fixture.example', credential = 'A'.repeat(43);
const organization = { id:id(2), name:'Selected Organization', slug:'selected', role:'member', internalTheme:'ossie-pop' };
const project = { id:id(3), organizationId:organization.id, name:'Selected Project', slug:'selected-project', role:'member' };
const connection: Record<string, unknown> = {
 version:1, instance:{id:id(4),origin,label:'Fixture',protocolMajor:1,capture:true},
 user:{id:id(1),name:'Fixture user',email:'fixture@example.test'}, credential,
 sessionExpiresAt:'2099-01-01T00:00:00.000Z',organization,project,handoff:null,signoutUnknown:false,
};
const capture = { version:1,scope:{instanceId:id(4),origin,actorId:id(1),organizationId:id(2),projectId:id(3),kind:'demo',instanceLabel:'Fixture',organizationName:'Selected Organization',projectName:'Selected Project'},createOperationId:'3b749df4-2b8a-45b1-89e4-a11f9ce4e612',serverReceipt:null,localState:'paused',pendingAction:null,finish:null,saved:null,error:null };
const storage = {'ossie.connection':connection,'ossie.capture':capture};
let writes = 0, reads = 0, requests: {url:URL;options:RequestInit|undefined}[] = [];
type Reply = {ok:boolean;data?:unknown;error?:string;status?:number;fields?:unknown};
let listener!: (message:unknown,sender:{id:string;url:string},respond:(reply:Reply)=>void)=>boolean;
(globalThis as unknown as {chrome:unknown}).chrome = {
 storage:{local:{setAccessLevel:async()=>{},get:async()=>{reads++;return structuredClone(storage)},set:async()=>{writes++;throw new Error('Unexpected state write') }}},
 permissions:{contains:async()=>true},commands:{getAll:async()=>[]},
 runtime:{id:extensionId,getURL:(path:string)=>`chrome-extension://${extensionId}/${path}`,onMessage:{addListener:(fn:typeof listener)=>listener=fn}},
};
let wire: unknown;
let status = 200;
let releaseResponse!: () => void, responseStarted!: () => void;
const started = new Promise<void>(resolve => responseStarted = resolve);
globalThis.fetch = (async(input:RequestInfo|URL,options?:RequestInit)=>{
 const url=new URL(String(input));requests.push({url,options});
 assert.equal(url.origin,origin);assert.equal(url.pathname,`/api/extension/projects/${project.id}/capture-destinations`);
 assert.equal(options?.method,'GET');assert.equal(options?.credentials,'omit');assert.equal(options?.redirect,'error');
 assert.equal(options?.body,undefined);assert.equal(new Headers(options?.headers).get('Authorization'),`Bearer ${credential}`);
 assert(options?.signal instanceof AbortSignal);
 if(scenario==='late-scope'){responseStarted();await new Promise<void>(resolve=>releaseResponse=resolve);}
 if(scenario==='oversized') return new Response('x'.repeat(262145));
 if(scenario==='malformed')return new Response('{invalid');
 return Response.json(wire,{status});
}) as typeof fetch;
await import(Bun.env.OSSIE_TEST_BACKGROUND_MODULE || '../src/background.ts');
function dispatch(args:Record<string,unknown>,sender={id:extensionId,url:popup}) {
 return new Promise<Reply>(resolve=>listener(args,sender,resolve));
}
function page(kind='document') {
 return {items:[{id:id(10),projectId:project.id,kind,title:'Retained target',generation:2,revision:7}],total:1,totalAll:1,page:1,pageSize:25};
}
function safeFailure(reply:Reply) {
 assert.equal(reply.ok,false);assert(!JSON.stringify(reply).includes(credential));
 assert(!JSON.stringify(reply).includes('private server diagnostic'));assert(!reply.fields || Object.keys(reply.fields as object).length===0);
}
const before=JSON.stringify(storage);
if(scenario==='valid') {
 for(const kind of ['document','demo']) {
  wire=page(kind);
  const response=await dispatch({action:'captureDestinations',kind,q:' %_\\ 文 ',page:2,pageSize:25});
  assert.equal(response.ok,true);assert.deepEqual(response.data,wire);
  assert.equal(requests.at(-1)!.url.searchParams.get('kind'),kind);
  assert.equal(requests.at(-1)!.url.searchParams.get('q'),'%_\\ 文');
  assert.equal(requests.at(-1)!.url.searchParams.get('page'),'2');
 }
 wire=page();assert.equal((await dispatch({action:'captureDestinations',kind:'document'})).ok,true);
 assert.equal(requests.at(-1)!.url.search,'?q=&page=1&pageSize=25&kind=document');
} else if(scenario==='whitespace') {
 wire={items:[],total:0,totalAll:1,page:1,pageSize:25};
 safeFailure(await dispatch({action:'captureDestinations',kind:'document',q:' \t\n '}));
 assert.equal(requests.at(-1)!.url.searchParams.get('q'),'');
 wire={items:[],total:0,totalAll:0,page:1,pageSize:25};
 const empty=await dispatch({action:'captureDestinations',kind:'document',q:' \t\n '});
 assert.equal(empty.ok,true);assert.deepEqual(empty.data,wire);
 assert.equal(requests.at(-1)!.url.searchParams.get('q'),'');
} else if(scenario==='sender') {
 for(const sender of [{id:extensionId,url:'https://fixture.example/page'},{id:'b'.repeat(32),url:popup},{id:extensionId,url:`chrome-extension://${extensionId}/content.html`}]) {
  safeFailure(await dispatch({action:'captureDestinations',kind:'document'},sender));
 }
 assert.equal(reads,0);assert.equal(requests.length,0);
} else if(scenario==='arguments') {
 for(const extra of [{origin:'https://foreign.example'},{projectId:id(20)},{organizationId:id(21)},{credential:'foreign'},{kind:'other'},{kind:['document']},{q:[]},{q:'x'.repeat(2001)},{q:'a\0b'},{page:0},{page:1000001},{page:'2'},{pageSize:10},{pageSize:'25'},{fallback:true}]) {
  safeFailure(await dispatch({action:'captureDestinations',kind:'document',...extra}));
 }
 assert.equal(requests.length,0);
} else if(scenario==='scope') {
 for(const change of [{project:null},{organization:null},{user:null},{credential:null},{signoutUnknown:true},{project:{...project,organizationId:id(20)}}]) {
  Object.assign(connection,JSON.parse(before)['ossie.connection'],change);
  safeFailure(await dispatch({action:'captureDestinations',kind:'document'}));
 }
 assert.equal(requests.length,0);
 Object.assign(connection,JSON.parse(before)['ossie.connection']);
} else if(scenario==='late-scope') {
 wire=page();const pending=dispatch({action:'captureDestinations',kind:'document'});await started;
 connection.project={...project,id:id(20)};releaseResponse();safeFailure(await pending);
 Object.assign(connection,JSON.parse(before)['ossie.connection']);assert.equal(requests.length,1);
} else if(scenario==='invalid') {
 for(const bad of [null,{...page(),people:['private server diagnostic']},{...page(),total:0},{...page(),items:[{...page().items[0],projectId:id(20)}]},{...page(),items:[{...page().items[0],kind:'demo'}]},{...page(),items:[{...page().items[0],draft:'private server diagnostic'}]}]) {
  wire=bad;safeFailure(await dispatch({action:'captureDestinations',kind:'document'}));
 }
} else if(scenario==='denied') {
 for(const code of [401,403,404,410,503]) {
  status=code;wire={error:`private server diagnostic ${credential}`,fields:{secret:'private server diagnostic'}};
  const reply=await dispatch({action:'captureDestinations',kind:'document'});safeFailure(reply);assert.equal(reply.status,code);
 }
} else {
 assert(['oversized','malformed'].includes(scenario!));safeFailure(await dispatch({action:'captureDestinations',kind:'document'}));assert.equal(requests.length,1);
}
assert.equal(writes,0);assert.equal(JSON.stringify(storage),before,'Read must conserve connection and paused capture scope');
console.log(JSON.stringify({passed:true,scenario}));
