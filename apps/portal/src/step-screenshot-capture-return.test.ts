import { expect, test } from 'bun:test';
import { readStepScreenshotCaptureAttachment, parseDocumentScreenshotReturn } from './step-screenshot-capture-return';
const origin='https://ossie.example', projectId='01K6M000000000000000000001', contentId='01K6M000000000000000000002', stepId='01K6M000000000000000000003';
const captureOperationId='11111111-1111-4111-8111-111111111111', attachmentAssetId='01K6M000000000000000000004';
const href=`${origin}/projects/${projectId}?view=documents&contentId=${contentId}&stepId=${stepId}&captureOperationId=${captureOperationId}`;
const scope={origin,projectId,contentId,stepId,captureOperationId,generation:2};
test('only the exact original Document Return URL can enter capture attachment mode',()=>{
 expect(parseDocumentScreenshotReturn(href,{origin,projectId,contentId,kind:'document'})).toEqual({projectId,contentId,stepId,captureOperationId});
 for(const value of [href+'&contentEdit=1',href+'#step',href.replace('view=documents','view=demos'),href.replace(projectId,attachmentAssetId)])
  expect(parseDocumentScreenshotReturn(value,{origin,projectId,contentId,kind:'document'})).toBeNull();
 expect(parseDocumentScreenshotReturn(href,{origin,projectId,contentId,kind:'demo'})).toBeNull();
});
test('saved receipt read is bounded cookie GET with the original mounted generation and exact capture UUID',async()=>{
 const calls:{path:string;init?:RequestInit}[]=[];
 const result=await readStepScreenshotCaptureAttachment(scope,new AbortController().signal,{transport:async(path,init)=>{
  calls.push({path:String(path),init});return Response.json({attachmentAssetId,captureOperationId}); }});
 expect(result).toEqual({attachmentAssetId,captureOperationId});
 expect(calls[0]?.path).toBe(`/api/contents/${contentId}/steps/${stepId}/screenshot-capture-attachment?generation=2&projectId=${projectId}&captureOperationId=${captureOperationId}`);
 expect(calls[0]?.init).toMatchObject({method:'GET',credentials:'same-origin',cache:'no-store',redirect:'error'});
});
test('wrong receipt, extra fields, oversized and denied replies never supply a Library asset fallback',async()=>{
 for(const reply of [Response.json({attachmentAssetId,captureOperationId: '22222222-2222-4222-8222-222222222222'}),
  Response.json({attachmentAssetId,captureOperationId,asset:{}}),new Response('x'.repeat(4097),{headers:{'content-type':'application/json'}}),new Response('',{status:404})])
  await expect(readStepScreenshotCaptureAttachment(scope,new AbortController().signal,{transport:async()=>reply})).rejects.toThrow();
});
test('scope is copied before awaits and cancelled late receipt cannot revive attachment',async()=>{
 const mutable={...scope},abort=new AbortController();let resolve!:(r:Response)=>void;
 const read=readStepScreenshotCaptureAttachment(mutable,abort.signal,{transport:()=>new Promise(done=>resolve=done)});
 mutable.generation=8;abort.abort();resolve(Response.json({attachmentAssetId,captureOperationId}));
 await expect(read).rejects.toThrow();
});

test('deadline settles ignored-abort fetch or stalled response body without returning media',async()=>{
 for(const mode of ['fetch','body'] as const){let expire!:()=>void,stopped=0;
  const pending=readStepScreenshotCaptureAttachment(scope,new AbortController().signal,{deadline:callback=>{expire=callback;return ()=>{stopped++;};},
   transport:async()=>mode==='fetch'?new Promise<Response>(()=>{}):new Response(new ReadableStream<Uint8Array>({start(){}}),{headers:{'content-type':'application/json'}})});
  await Promise.resolve();expire();await expect(pending).rejects.toThrow('interrupted');expect(stopped).toBe(1);
 }
});
