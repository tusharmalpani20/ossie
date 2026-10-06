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
 assert.equal(url.origin,origin);assert.equal(url.pathname,`/api/extension/projects/${project.id}/recent-contents`);
 assert.equal(url.search,'');assert.equal(options?.method,'GET');assert.equal(options?.credentials,'omit');assert.equal(options?.redirect,'error');
 assert.equal(options?.body,undefined);assert.equal(new Headers(options?.headers).get('Authorization'),`Bearer ${credential}`);
 assert(options?.signal instanceof AbortSignal);
 if(scenario==='late-scope'){responseStarted();await new Promise<void>(resolve=>releaseResponse=resolve);}
 if(scenario==='oversized') return new Response('x'.repeat(262145));
 if(scenario==='malformed')return new Response('{invalid');
 return Response.json(wire,{status});
}) as typeof fetch;
await import('../src/background.ts');
function dispatch(args:Record<string,unknown>,sender={id:extensionId,url:popup}) {return new Promise<Reply>(resolve=>listener(args,sender,resolve));}
const valid={projectId:project.id,items:[{id:id(11),projectId:project.id,kind:'document',title:'Website redesign',updatedAt:'2026-10-06T12:00:00.000Z',hasPublication:true,stepCount:4},{id:id(10),projectId:project.id,kind:'demo',title:'Workspace tour',updatedAt:'2026-10-05T12:00:00.000Z',hasPublication:false,screenCount:3}]};
function safeFailure(reply:Reply) {assert.equal(reply.ok,false);assert(!JSON.stringify(reply).includes(credential));assert(!JSON.stringify(reply).includes('private server diagnostic'));assert(!reply.fields||Object.keys(reply.fields as object).length===0);}
const before=JSON.stringify(storage),initial=structuredClone(connection);
const action={action:'extensionRecentContents'};
if(scenario==='valid'){wire=valid;const reply=await dispatch(action);assert.equal(reply.ok,true);assert.deepEqual(reply.data,valid);wire={projectId:project.id,items:[]};assert.deepEqual((await dispatch(action)).data,wire);assert.equal(requests.length,2);}
else if(scenario==='sender'){for(const sender of [{id:extensionId,url:'https://fixture.example/page'},{id:'b'.repeat(32),url:popup},{id:extensionId,url:`chrome-extension://${extensionId}/content.html`}])safeFailure(await dispatch(action,sender));assert.equal(reads,0);assert.equal(requests.length,0);}
else if(scenario==='arguments'){for(const extra of [{origin:'https://foreign.example'},{projectId:id(20)},{organizationId:id(21)},{credential:'foreign'},{page:1},{query:''},{body:{}},{url:'/foreign'},{kind:'document'}]){const reply=await dispatch({...action,...extra});safeFailure(reply);assert.equal(reply.status,422);}assert.equal(requests.length,0);}
else if(scenario==='scope'){for(const change of [{project:null},{organization:null},{user:null},{credential:null},{sessionExpiresAt:'2000-01-01T00:00:00.000Z'},{sessionExpiresAt:null},{handoff:{exchangeUnknown:true}},{signoutUnknown:true},{project:{...project,organizationId:id(20)}}]){Object.assign(connection,initial,change);safeFailure(await dispatch(action));}assert.equal(requests.length,0);Object.assign(connection,initial);}
else if(scenario==='late-scope'){for(const change of [{instance:{...(initial.instance as object),origin:'https://other.example'}},{instance:{...(initial.instance as object),id:id(30)}},{user:{...(initial.user as object),id:id(31)}},{credential:'B'.repeat(43)},{organization:{...organization,id:id(32)}},{project:{...project,id:id(33)}},{signoutUnknown:true},{sessionExpiresAt:'2000-01-01T00:00:00.000Z'},{handoff:{exchangeUnknown:true}}]){let reached!:()=>void;const reachedPromise=new Promise<void>(resolve=>reached=resolve);responseStarted=reached;wire=valid;const pending=dispatch(action);await reachedPromise;Object.assign(connection,change);releaseResponse();safeFailure(await pending);Object.assign(connection,initial);}}
else if(scenario==='invalid'){for(const bad of [null,{...valid,people:['private server diagnostic']},{...valid,projectId:id(40)},{...valid,items:[{...valid.items[0],projectId:id(40)}]},{...valid,items:[{...valid.items[0],updatedAt:'bad'}]},{...valid,items:[{...valid.items[0],screenCount:3}]},{...valid,items:[...valid.items].reverse()}]){wire=bad;safeFailure(await dispatch(action));}}
else if(scenario==='denied'){for(const code of [401,403,404,410,503]){status=code;wire={error:`private server diagnostic ${credential}`,fields:{secret:'private server diagnostic'}};const reply=await dispatch(action);safeFailure(reply);assert.equal(reply.status,code);}}
else {assert(['oversized','malformed'].includes(scenario!));safeFailure(await dispatch(action));assert.equal(requests.length,1);}
assert.equal(writes,0);assert.equal(JSON.stringify(storage),before,'Read must conserve connection and paused capture state');
console.log(JSON.stringify({passed:true,scenario}));
