import { validateStepScreenshotCaptureHint, validateStepScreenshotCaptureTarget, type StepScreenshotCaptureHint, type StepScreenshotCaptureScope } from '@ossie/shared';
import { ApiError } from './api';
export type StepScreenshotPreparationScope = StepScreenshotCaptureScope & { contentId: string; generation: number; stepId: string };
export type StepScreenshotReadDependencies = { transport?: (input: RequestInfo | URL, init?: RequestInit) => Promise<Response>; deadline?: (expire: () => void) => () => void };
const failure = () => new ApiError('The saved empty Step could not be confirmed. Review it and choose Capture again.');
const interrupted = () => new ApiError('The screenshot target check was interrupted. Refresh the saved target.', 408);
function deadline(expire: () => void) { const timer = setTimeout(expire, 30_000); return () => clearTimeout(timer); }
async function bounded<T>(pending: Promise<T>, signal: AbortSignal): Promise<T> {
  let stop!: () => void;
  const cancelled = new Promise<never>((_, reject) => { stop = () => reject(interrupted()); signal.addEventListener('abort', stop, { once:true }); });
  if (signal.aborted) stop();
  try { const result = await Promise.race([pending, cancelled]); if (signal.aborted) throw interrupted(); return result; }
  finally { signal.removeEventListener('abort', stop); }
}
/** Only the cookie/room target GET is read; it grants no pixels, receipt or attachment. */
export async function readStepScreenshotCaptureHint(scope: StepScreenshotPreparationScope, signal: AbortSignal,
  dependencies: StepScreenshotReadDependencies = {}): Promise<StepScreenshotCaptureHint> {
  const original = { origin:scope.origin, projectId:scope.projectId, actorUserId:scope.actorUserId, organizationId:scope.organizationId,
    contentId:scope.contentId, generation:scope.generation, stepId:scope.stepId };
  if (!validateStepScreenshotCaptureHint({version:1,origin:original.origin,projectId:original.projectId,
    actorUserId:original.actorUserId,organizationId:original.organizationId,target:{contentId:original.contentId,
      generation:original.generation,stepId:original.stepId,baselineDigest:'0'.repeat(64),causalSequence:'0'}}, original)) throw failure();
  if (signal.aborted) throw interrupted();
  const abort = new AbortController(), cancel = () => abort.abort(); signal.addEventListener('abort', cancel, {once:true});
  let reader: ReadableStreamDefaultReader<Uint8Array> | undefined;
  const stop = (dependencies.deadline ?? deadline)(cancel);
  try {
    if(signal.aborted || abort.signal.aborted)throw interrupted();
    const pending = (dependencies.transport ?? fetch)(`/api/contents/${original.contentId}/steps/${original.stepId}/screenshot-capture-target?generation=${original.generation}&projectId=${original.projectId}`,
      {method:'GET',credentials:'same-origin',cache:'no-store',mode:'same-origin',redirect:'error',signal:abort.signal});
    pending.then(response => { if(abort.signal.aborted) void response.body?.cancel().catch(()=>{}); },()=>{});
    const response = await bounded(pending, abort.signal);
    if (!response.ok) { void response.body?.cancel().catch(()=>{}); throw new ApiError('This saved empty Step could not be checked.', response.status); }
    const length = response.headers.get('content-length');
    if (response.redirected || response.headers.get('content-type')?.split(';')[0]?.trim().toLowerCase() !== 'application/json'
      || !response.body || length !== null && (!/^\d+$/.test(length) || Number(length)>4096)) {
      void response.body?.cancel().catch(()=>{}); throw failure();
    }
    reader=response.body.getReader(); let text='', bytes=0; const decoder=new TextDecoder('utf-8',{fatal:true});
    for (;;) { const value=await bounded(reader.read(),abort.signal); if(value.done)break;
      bytes+=value.value.byteLength; if(bytes>4096)throw failure(); text+=decoder.decode(value.value,{stream:true}); }
    text+=decoder.decode(); const reply:unknown=JSON.parse(text);
    if (!reply || typeof reply!=='object' || Object.getPrototypeOf(reply)!==Object.prototype
      || Object.keys(reply).length!==1 || !Object.hasOwn(reply,'target')) throw failure();
    const target=validateStepScreenshotCaptureTarget((reply as {target:unknown}).target);
    if (!target || target.contentId!==original.contentId || target.generation!==original.generation || target.stepId!==original.stepId) throw failure();
    const hint=validateStepScreenshotCaptureHint({version:1,origin:original.origin,projectId:original.projectId,
      actorUserId:original.actorUserId,organizationId:original.organizationId,target},original);
    if (!hint)throw failure(); if(signal.aborted || abort.signal.aborted)throw interrupted(); return hint;
  } catch (error) {
    void reader?.cancel().catch(()=>{});
    if(signal.aborted || abort.signal.aborted)throw interrupted(); if(error instanceof ApiError)throw error; throw failure();
  } finally { stop(); signal.removeEventListener('abort',cancel); reader?.releaseLock(); }
}
