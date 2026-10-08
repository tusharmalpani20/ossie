import { expect,test } from 'bun:test';
import { readStepScreenshotCaptureHint } from './step-screenshot-capture-read';
const projectId='01K6M000000000000000000001',contentId='01K6M000000000000000000002',stepId='01K6M000000000000000000003';
const scope={origin:'https://ossie.example',projectId,contentId,stepId,generation:2,
  actorUserId:'01K6M000000000000000000004',organizationId:'01K6M000000000000000000005'};
const target=()=>({contentId,stepId,generation:2,baselineDigest:'a'.repeat(64),causalSequence:'9'});
function deferred<T>(){let resolve!:(value:T)=>void;return {promise:new Promise<T>(done=>resolve=done),resolve};}
test('cookie preparation checks the exact original saved empty Step without any mutation',async()=>{
  let path:unknown,options:RequestInit|undefined;
  const hint=await readStepScreenshotCaptureHint(scope,new AbortController().signal,{transport:async(input,init)=>{path=input;options=init;return Response.json({target:target()});}});
  expect(path).toBe(`/api/contents/${contentId}/steps/${stepId}/screenshot-capture-target?generation=2&projectId=${projectId}`);
  expect(options).toMatchObject({method:'GET',credentials:'same-origin',mode:'same-origin',redirect:'error',cache:'no-store'});
  expect(options?.body).toBeUndefined();expect(hint).toEqual({version:1,origin:scope.origin,projectId,actorUserId:scope.actorUserId,organizationId:scope.organizationId,target:target()});
});
test('private scope is copied before awaiting the target read',async()=>{
  const reply=deferred<Response>(),input={...scope};
  const job=readStepScreenshotCaptureHint(input,new AbortController().signal,{transport:()=>reply.promise});
  input.contentId=stepId;input.actorUserId=stepId;input.organizationId=stepId;reply.resolve(Response.json({target:target()}));
  expect((await job).actorUserId).toBe(scope.actorUserId);expect((await job).target.contentId).toBe(contentId);
});
test('wrong target, unknown envelope, MIME, redirect, oversized and denied replies never create hints',async()=>{
  const redirect=Response.json({target:target()});Object.defineProperty(redirect,'redirected',{value:true});
  for(const reply of [redirect,Response.json({target:{...target(),generation:3}}),Response.json({target:{...target(),stepId:contentId}}),
    Response.json({target:target(),credential:'private'}),new Response(JSON.stringify({target:target()})),
    new Response('x'.repeat(4097),{headers:{'Content-Type':'application/json'}}),new Response('',{status:403})]) {
    await expect(readStepScreenshotCaptureHint(scope,new AbortController().signal,{transport:async()=>reply})).rejects.toThrow();
  }
});
test('abort and bounded deadlines settle fetch/body even when transport ignores cancellation',async()=>{
  for(const body of [false,true]){
    let expire!:()=>void,stopped=0,cancelled=0;const started=deferred<void>(),reply=deferred<Response>();
    const job=readStepScreenshotCaptureHint(scope,new AbortController().signal,{deadline:done=>{expire=done;return()=>{stopped++;};},transport:async()=>{
      started.resolve();return body?new Response(new ReadableStream({cancel(){cancelled++;}}),{headers:{'Content-Type':'application/json'}}):reply.promise;
    }});
    await started.promise;await Promise.resolve();expire();await expect(job).rejects.toMatchObject({status:408});expect(stopped).toBe(1);
    if(!body){reply.resolve(new Response(new ReadableStream({cancel(){cancelled++;}})));await Promise.resolve();await Promise.resolve();}
    expect(cancelled).toBe(1);
  }
  const abort=new AbortController();abort.abort();let reads=0;
  await expect(readStepScreenshotCaptureHint(scope,abort.signal,{transport:async()=>{reads++;return Response.json({target:target()});}})).rejects.toMatchObject({status:408});expect(reads).toBe(0);
});
