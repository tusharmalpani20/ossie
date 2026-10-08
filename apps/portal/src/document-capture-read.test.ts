import { expect, test } from 'bun:test';
import { readDocumentCaptureHint } from './document-capture-read';
const projectId='01K6M000000000000000000001',contentId='01K6M000000000000000000002',sectionId='01K6M000000000000000000003';
const previous='01K6M000000000000000000004',next='01K6M000000000000000000005';
const scope={origin:'https://ossie.example',projectId,contentId,generation:2};
const placement={sectionId,previousBlockId:previous,nextBlockId:next};
const saved=()=>({content:{id:contentId,projectId,kind:'document',generation:2,revision:12},draft:{kind:'document',sections:[{id:sectionId,blocks:[{id:previous},{id:next}]}]}});
function deferred<T>(){let resolve!:(value:T)=>void;return {promise:new Promise<T>(done=>resolve=done),resolve};}
test('fresh saved Content read preserves exact gap and uses only read-only scoped credentials',async()=>{
 let path:unknown,options:RequestInit|undefined;
 const result=await readDocumentCaptureHint(scope,placement,new AbortController().signal,{transport:async(input,init)=>{path=input;options=init;return Response.json(saved());}});
 expect(path).toBe(`/api/contents/${contentId}`);expect(options?.method).toBe('GET');expect(options?.credentials).toBe('same-origin');expect(options?.redirect).toBe('error');expect(options?.cache).toBe('no-store');
 expect(result.destination.expectedRevision).toBe(12);expect(result.destination.placement).toEqual(placement);
});
test('scope and original anchors freeze before transport yields, never following caller edits',async()=>{
 const reply=deferred<Response>(),start=deferred<void>(),ownedScope={...scope},anchor={...placement};
 const job=readDocumentCaptureHint(ownedScope,anchor,new AbortController().signal,{transport:async()=>{start.resolve();return reply.promise;}});
 await start.promise;ownedScope.contentId=next;anchor.previousBlockId=next;reply.resolve(Response.json(saved()));
 const result=await job;expect(result.destination.contentId).toBe(contentId);expect(result.destination.placement).toEqual(placement);
});
test('changed generation or moved saved gap is refused, never relocated',async()=>{
 for(const changed of [()=>{const value=saved();value.content.generation=3;return value;},()=>{const value=saved();value.draft.sections[0]!.blocks.reverse();return value;}]){
  await expect(readDocumentCaptureHint(scope,placement,new AbortController().signal,{transport:async()=>Response.json(changed())})).rejects.toThrow();
 }
});
test('cancellation and deadlines settle even when fetch or response stream ignores abort',async()=>{
 for(const stream of [false,true]){
  const lifetime=new AbortController(),start=deferred<void>();let expire!:()=>void,cleared=0,cancelled=0;
  const reply=deferred<Response>();
  const job=readDocumentCaptureHint(scope,placement,lifetime.signal,{deadline:done=>{expire=done;return()=>{cleared++;};},transport:async()=>{
   start.resolve();return stream?new Response(new ReadableStream({cancel(){cancelled++;}}),{headers:{'Content-Type':'application/json'}}):reply.promise;
  }});
  await start.promise;await Promise.resolve();expire();await expect(job).rejects.toThrow();expect(cleared).toBe(1);
  if(!stream){reply.resolve(new Response(new ReadableStream({cancel(){cancelled++;}})));await Promise.resolve();await Promise.resolve();}
  expect(cancelled).toBe(1);
 }
 const abort=new AbortController();abort.abort();let reads=0;
 await expect(readDocumentCaptureHint(scope,placement,abort.signal,{transport:async()=>{reads++;return Response.json(saved());}})).rejects.toThrow();expect(reads).toBe(0);
});
test('redirected, unavailable, wrong MIME and oversized JSON never yield a hint',async()=>{
 const redirect=Response.json(saved());Object.defineProperty(redirect,'redirected',{value:true});
 for(const response of [redirect,new Response('',{status:404}),new Response(JSON.stringify(saved())),new Response('x'.repeat(4*1024*1024+1),{headers:{'Content-Type':'application/json'}})]){
  await expect(readDocumentCaptureHint(scope,placement,new AbortController().signal,{transport:async()=>response})).rejects.toThrow();
 }
});

test('outer editor retirement interrupts an in-flight fetch and cleans its independent deadline',async()=>{
 const reply=deferred<Response>(),start=deferred<void>(),abort=new AbortController();let stopped=0,signal:AbortSignal|undefined;
 const job=readDocumentCaptureHint(scope,placement,abort.signal,{deadline:()=>()=>{stopped++;},transport:async(_input,init)=>{signal=init?.signal as AbortSignal;start.resolve();return reply.promise;}});
 await start.promise;abort.abort();await expect(job).rejects.toThrow();expect(signal?.aborted).toBe(true);expect(stopped).toBe(1);reply.resolve(Response.json(saved()));
});

test('editor retirement between shared transport cleanup and kind-specific validation refuses a hint',async()=>{
 const abort=new AbortController(),response=Response.json(saved()),body=response.body!;
 const getReader=body.getReader.bind(body);
 body.getReader=(()=>{ const reader=getReader();const release=reader.releaseLock.bind(reader);
  reader.releaseLock=()=>{release();abort.abort();};return reader; }) as typeof body.getReader;
 await expect(readDocumentCaptureHint(scope,placement,abort.signal,{transport:async()=>response})).rejects.toMatchObject({status:408});
});
