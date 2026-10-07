import {afterEach,expect,test} from 'bun:test';
import {createHash} from 'node:crypto';
import {CaptureError,CaptureTransport,type CaptureAuthority} from '../src/capture-transport';
import type {CaptureScope} from '../src/capture-types';
import type {CaptureRedactionProposal} from '@ossie/shared';
// Modeled fetch/Chrome boundaries only: real server/pixel acceptance is separate.
const scope:CaptureScope={instanceId:'00000000000000000000000001',actorId:'00000000000000000000000002',organizationId:'00000000000000000000000003',projectId:'00000000000000000000000004',origin:'https://synthetic.example',kind:'document',instanceLabel:'Synthetic',organizationName:'Team',projectName:'Project'};
const sessionId='00000000000000000000000005',actionId='00000000000000000000000006',sourceAssetId='00000000000000000000000007',assetId='00000000000000000000000008',operationId='ABCDEF12-3456-7890-ABCD-EF1234567890';
const proposal=():CaptureRedactionProposal=>({actionId,sourceAssetId,region:{x:.25,y:.125,width:.5,height:.75},confirmation:true});
const canonical=JSON.stringify({captureSessionId:sessionId,...proposal()});
const proposalDigest=createHash('sha256').update(canonical).digest('hex');
const receipt=()=>({operationId:operationId.toLowerCase(),captureSessionId:sessionId,actionId,sourceAssetId,assetId,proposalDigest,width:800,height:600,createdAt:'2026-10-08T00:00:00.000Z'});
const originalFetch=globalThis.fetch,originalChrome=(globalThis as unknown as {chrome?:unknown}).chrome;
afterEach(()=>{globalThis.fetch=originalFetch;(globalThis as unknown as {chrome?:unknown}).chrome=originalChrome;});
function setup(handler:(url:string,options?:RequestInit)=>Promise<Response>|Response,authority?: (scope:CaptureScope)=>Promise<CaptureAuthority>){
 let authorityCalls=0;const requests:{url:string;options?:RequestInit}[]=[];
 (globalThis as unknown as {chrome:unknown}).chrome={permissions:{contains:async()=>true}};
 globalThis.fetch=(async(input,options)=>{const url=String(input);requests.push({url,options});if(url.endsWith('/.well-known/ossie'))return Response.json({instance:{id:scope.instanceId,origin:scope.origin},protocol:{major:1}});return handler(url,options);}) as typeof fetch;
 const transport=new CaptureTransport(async held=>{authorityCalls++;return authority?authority(held):{scope:held,credential:'synthetic-original-credential'};});return{transport,requests,authorityCalls:()=>authorityCalls};
}
async function error(promise:Promise<unknown>,status:number){try{await promise;throw Error('Expected CaptureError');}catch(reason){expect(reason).toBeInstanceOf(CaptureError);expect((reason as CaptureError).status).toBe(status);}}
test('create/check use only fixed routes, canonical copied proposal and exact receipt envelope',async()=>{
 const p=proposal(),held=structuredClone(scope);let calls=0;
 const f=setup((url,options)=>{calls++;expect(options?.credentials).toBe('omit');expect(options?.redirect).toBe('error');expect(new Headers(options?.headers).get('Authorization')).toBe('Bearer synthetic-original-credential');
  if(calls===1){expect(url).toBe(`${scope.origin}/api/extension/capture-sessions/${sessionId}/redactions/${operationId.toLowerCase()}`);expect(options?.method).toBe('POST');expect(JSON.parse(String(options?.body))).toEqual(proposal());return Response.json({operation:receipt(),recovered:false},{status:201});}
  const parsed=new URL(url);expect(parsed.pathname).toBe(`/api/extension/capture-sessions/${sessionId}/redactions/${operationId.toLowerCase()}`);expect([...parsed.searchParams.keys()].sort()).toEqual(['actionId','proposalDigest','sourceAssetId']);expect(Object.fromEntries(parsed.searchParams)).toEqual({actionId,sourceAssetId,proposalDigest});expect(options?.method).toBe('GET');expect(options?.body).toBeUndefined();return Response.json({operation:receipt()});
 });
 const pending=f.transport.createRedaction(held,sessionId,operationId,p);p.region.x=.1;p.actionId=assetId;held.origin='https://replaced.example';
 const created=await pending;expect(created).toEqual({operation:receipt(),recovered:false});
 expect(await f.transport.checkRedaction(scope,sessionId,operationId,proposal())).toEqual({operation:receipt()});expect(f.requests).toHaveLength(4);expect(f.authorityCalls()).toBe(4);
});
test('invalid IDs, geometry, confirmation and private/accessor fields fail before authority or network',async()=>{
 let getterCalls=0;const accessor=Object.defineProperty(proposal(),'actionId',{enumerable:true,get(){getterCalls++;return actionId;}});
 const badProposals=[{...proposal(),confirmation:false},{...proposal(),assetId},{...proposal(),region:{...proposal().region,width:0}},{...proposal(),region:{...proposal().region,extra:true}},accessor,Object.assign(Object.create({inherited:true}),proposal())];
 const f=setup(()=>{throw Error('Network must not run');});
 for(const p of badProposals){await error(f.transport.createRedaction(scope,sessionId,operationId,p as CaptureRedactionProposal),0);await error(f.transport.checkRedaction(scope,sessionId,operationId,p as CaptureRedactionProposal),0);}
 for(const [session,operation]of [['../capture',operationId],[sessionId,'../operation']]){await error(f.transport.createRedaction(scope,session,operation,proposal()),0);await error(f.transport.checkRedaction(scope,session,operation,proposal()),0);}
 await error(f.transport.preview(scope,sessionId,actionId,'../redaction'),0);expect(getterCalls).toBe(0);expect(f.requests).toHaveLength(0);expect(f.authorityCalls()).toBe(0);
});
test('wrong receipt scope and malformed/private success fields remain unconfirmed',async()=>{
 const badReceipts=[{...receipt(),operationId:'11111111-1111-1111-1111-111111111111'},{...receipt(),captureSessionId:assetId},{...receipt(),actionId:assetId},{...receipt(),sourceAssetId:assetId},{...receipt(),proposalDigest:'0'.repeat(64)},{...receipt(),assetId:sourceAssetId},{...receipt(),width:0},{...receipt(),credential:'private'},{...receipt(),createdAt:'2026-10-08'}];
 for(const value of badReceipts){const f=setup(()=>Response.json({operation:value,recovered:false}));await error(f.transport.createRedaction(scope,sessionId,operationId,proposal()),0);expect(f.requests).toHaveLength(2);}
 for(const body of [null,[],{operation:receipt()},{operation:receipt(),recovered:'false'},{operation:receipt(),recovered:false,private:true},{operation:null,recovered:false}]){const f=setup(()=>Response.json(body));await error(f.transport.createRedaction(scope,sessionId,operationId,proposal()),0);}
 for(const body of [{},{operation:receipt(),recovered:true},{operation:receipt(),private:true},{operation:{...receipt(),actionId:assetId}}]){const f=setup(()=>Response.json(body));await error(f.transport.checkRedaction(scope,sessionId,operationId,proposal()),0);}
});
test('absent exact GET stays GET-only, definitive errors retain HTTP status and success JSON is bounded',async()=>{
 const f=setup(()=>Response.json({operation:null}));expect(await f.transport.checkRedaction(scope,sessionId,operationId,proposal())).toEqual({operation:null});expect(f.requests.map(r=>r.options?.method??'GET')).toEqual(['GET','GET']);
 for(const response of [Response.json({error:'Forbidden'},{status:403}),Response.json(null,{status:401}),new Response('Not JSON',{status:409})]){const g=setup(()=>response);await error(g.transport.createRedaction(scope,sessionId,operationId,proposal()),response.status);expect(g.requests).toHaveLength(2);}
 const huge=setup(()=>new Response(' '.repeat(512*1024+1)));await error(huge.transport.checkRedaction(scope,sessionId,operationId,proposal()),0);
});
function streamed(response:{operation:ReturnType<typeof receipt>;recovered?:boolean}|Uint8Array,headers?:HeadersInit){
 let release!:()=>void,started!:()=>void;const ready=new Promise<void>(resolve=>started=resolve),bytes=response instanceof Uint8Array?response:new TextEncoder().encode(JSON.stringify(response));
 const body=new ReadableStream<Uint8Array>({start(controller){controller.enqueue(bytes.subarray(0,1));release=()=>{controller.enqueue(bytes.subarray(1));controller.close();};started();}});return{response:new Response(body,{headers}),ready,release};
}
test('create/check retire successful private receipts after the bounded body read if credential changes',async()=>{
 for(const method of ['createRedaction','checkRedaction'] as const){let current='original',started!:()=>void;const requestStarted=new Promise<void>(resolve=>started=resolve),stream=streamed({operation:receipt(),...(method==='createRedaction'?{recovered:false}:{})});
  const auth={scope,credential:current};const f=setup(()=>{started();return stream.response;},async held=>{expect(held).toEqual(scope);auth.credential=current;return auth;});
  const pending=f.transport[method](scope,sessionId,operationId,proposal());await requestStarted;current='replacement';stream.release();await error(pending,0);expect(f.authorityCalls()).toBe(2);expect(f.requests).toHaveLength(2);
 }
});
test('derivative preview uses fixed UUID route and checks late authority before returning bytes',async()=>{
 let current='original',started!:()=>void;const requestStarted=new Promise<void>(resolve=>started=resolve),stream=streamed(new Uint8Array([1,2,3]),{'Content-Type':'image/webp','X-Ossie-Source-Width':'800','X-Ossie-Source-Height':'600'});
 const f=setup(url=>{expect(url).toBe(`${scope.origin}/api/extension/capture-sessions/${sessionId}/actions/${actionId}/redactions/${operationId.toLowerCase()}/thumbnail`);started();return stream.response;},async held=>({scope:held,credential:current}));
 const pending=f.transport.preview(scope,sessionId,actionId,operationId);await requestStarted;current='replacement';stream.release();await error(pending,0);expect(f.authorityCalls()).toBe(2);
 const g=setup(()=>new Response(new Uint8Array([1,2,3]),{headers:{'Content-Type':'image/webp','X-Ossie-Source-Width':'800','X-Ossie-Source-Height':'600'}}));expect(await g.transport.preview(scope,sessionId,actionId,operationId)).toEqual({dataUrl:'data:image/webp;base64,AQID',source:{width:800,height:600}});expect(g.authorityCalls()).toBe(2);
});

test('late authority refusal stays private and preserves a deliberate authority status',async()=>{
 for(const refusal of [new CaptureError('Original actor unavailable',403),new Error('Retired callback')]){
  let authorityCalls=0;const f=setup(()=>Response.json({operation:receipt(),recovered:true}),async held=>{if(++authorityCalls===2)throw refusal;return{scope:held,credential:'original'};});
  await error(f.transport.createRedaction(scope,sessionId,operationId,proposal()),refusal instanceof CaptureError?403:0);expect(f.requests).toHaveLength(2);
 }
});

test('interrupted create/check never automatically retry or change method',async()=>{
 for(const method of ['createRedaction','checkRedaction'] as const){
  const f=setup(()=>method==='createRedaction'?new Response(new ReadableStream({start(controller){controller.enqueue(new TextEncoder().encode('{'));controller.error(new Error('Interrupted body'));}})):(()=>{throw new TypeError('Interrupted request');})());
  await error(f.transport[method](scope,sessionId,operationId,proposal()),0);expect(f.requests).toHaveLength(2);expect(f.requests[1]!.options?.method).toBe(method==='createRedaction'?'POST':'GET');
 }
});
test('ordinary JSON and original preview retain one authority lookup',async()=>{
 const json=setup(()=>Response.json({confirmed:true}));expect(await json.transport.json(scope,'/api/extension/fixed')).toEqual({confirmed:true});expect(json.authorityCalls()).toBe(1);
 const preview=setup(()=>new Response(new Uint8Array([1,2,3]),{headers:{'Content-Type':'image/webp'}}));expect(await preview.transport.preview(scope,sessionId,actionId)).toEqual({dataUrl:'data:image/webp;base64,AQID'});expect(preview.authorityCalls()).toBe(1);
});
