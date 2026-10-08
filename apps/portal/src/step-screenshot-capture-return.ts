import { parseStepScreenshotCaptureReturn, validateStepScreenshotCaptureAttachmentDestination, type StepScreenshotCaptureReturn, type StepScreenshotCaptureAttachmentDestination } from '@ossie/shared';
import { ApiError } from './api';
export type StepScreenshotReturnReadScope = StepScreenshotCaptureReturn & { origin: string; generation: number };
export function parseDocumentScreenshotReturn(value: string, scope: { origin: string; projectId: string; contentId: string; kind: string }): StepScreenshotCaptureReturn | null {
  if (scope.kind !== 'document') return null;
  try { const stepId = new URL(value).searchParams.get('stepId');
    return stepId ? parseStepScreenshotCaptureReturn(value, { ...scope, stepId }) : null;
  } catch { return null; }
}
export type StepScreenshotReadDependencies = { transport?: (input: RequestInfo | URL, init?: RequestInit) => Promise<Response>; deadline?: (expire: () => void) => () => void };
const failure = () => new ApiError('The captured screenshot could not be confirmed for this original Step. Retry the check or close it.');
const interrupted = () => new ApiError('The captured screenshot check was interrupted. Retry the check.', 408);
function deadline(expire: () => void) { const timer = setTimeout(expire, 30_000); return () => clearTimeout(timer); }
async function bounded<T>(pending: Promise<T>, signal: AbortSignal): Promise<T> {
  let stop!: () => void;
  const cancelled = new Promise<never>((_, reject) => { stop = () => reject(interrupted()); signal.addEventListener('abort', stop, { once:true }); });
  if (signal.aborted) stop();
  try { const result = await Promise.race([pending, cancelled]); if (signal.aborted) throw interrupted(); return result; }
  finally { signal.removeEventListener('abort', stop); }
}
/** This read resolves a receipt identifier, never chooses Library media or attaches it. */
export async function readStepScreenshotCaptureAttachment(scope: StepScreenshotReturnReadScope, signal: AbortSignal,
  dependencies: StepScreenshotReadDependencies = {}): Promise<StepScreenshotCaptureAttachmentDestination> {
  const original = { origin:scope.origin, projectId:scope.projectId, contentId:scope.contentId,
    generation:scope.generation, stepId:scope.stepId, captureOperationId:scope.captureOperationId };
  const href = `${original.origin}/projects/${original.projectId}?view=documents&contentId=${original.contentId}&stepId=${original.stepId}&captureOperationId=${original.captureOperationId}`;
  if (!parseStepScreenshotCaptureReturn(href, original) || !Number.isInteger(original.generation) || original.generation < 1 || original.generation > 1_000_000_000) throw failure();
  if (signal.aborted) throw interrupted();
  const abort = new AbortController(), cancel = () => abort.abort(); signal.addEventListener('abort', cancel, {once:true});
  let reader: ReadableStreamDefaultReader<Uint8Array> | undefined;
  const stop = (dependencies.deadline ?? deadline)(cancel);
  try {
    if(signal.aborted || abort.signal.aborted)throw interrupted();
    const pending = (dependencies.transport ?? fetch)(`/api/contents/${original.contentId}/steps/${original.stepId}/screenshot-capture-attachment?generation=${original.generation}&projectId=${original.projectId}&captureOperationId=${original.captureOperationId}`,
      {method:'GET',credentials:'same-origin',cache:'no-store',mode:'same-origin',redirect:'error',signal:abort.signal});
    pending.then(response => { if(abort.signal.aborted) void response.body?.cancel().catch(()=>{}); },()=>{});
    const response = await bounded(pending, abort.signal);
    if (!response.ok) { void response.body?.cancel().catch(()=>{}); throw new ApiError('This captured screenshot is unavailable for the original Step.', response.status); }
    const length = response.headers.get('content-length');
    if (response.redirected || response.headers.get('content-type')?.split(';')[0]?.trim().toLowerCase() !== 'application/json'
      || !response.body || length !== null && (!/^\d+$/.test(length) || Number(length)>4096)) {
      void response.body?.cancel().catch(()=>{}); throw failure();
    }
    reader=response.body.getReader(); let text='', bytes=0; const decoder=new TextDecoder('utf-8',{fatal:true});
    for (;;) { const value=await bounded(reader.read(),abort.signal); if(value.done)break;
      bytes+=value.value.byteLength; if(bytes>4096)throw failure(); text+=decoder.decode(value.value,{stream:true}); }
    text+=decoder.decode(); const reply:unknown=JSON.parse(text);
    const destination = validateStepScreenshotCaptureAttachmentDestination(reply, original.captureOperationId);
    if (!destination) throw failure(); if(signal.aborted || abort.signal.aborted)throw interrupted(); return destination;
  } catch (error) {
    void reader?.cancel().catch(()=>{});
    if(signal.aborted || abort.signal.aborted)throw interrupted(); if(error instanceof ApiError)throw error; throw failure();
  } finally { stop(); signal.removeEventListener('abort',cancel); reader?.releaseLock(); }
}
