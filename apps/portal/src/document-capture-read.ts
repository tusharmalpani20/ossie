import { DRAFT_MAX_CANONICAL_BYTES, type CaptureEditorHint, type DocumentBlockPlacement } from '@ossie/shared';
import { ApiError } from './api';
import { prepareDocumentCaptureHint, type DocumentCaptureHandoffScope } from './document-capture-handoff';
export type DocumentCaptureReadDependencies = { transport?: (input: RequestInfo | URL, init?: RequestInit) => Promise<Response>; deadline?: (expire: () => void) => () => void };
const schedule = (expire: () => void) => { const timer = setTimeout(expire, 30_000); return () => clearTimeout(timer); };
const interrupted = () => new ApiError('The saved position check was interrupted. Choose Capture again.', 408);
// Canonical Draft plus its bounded Content summary and receipt envelope.
const maxBytes = DRAFT_MAX_CANONICAL_BYTES + 64 * 1024;
async function wait<T>(pending: Promise<T>, signal: AbortSignal): Promise<T> {
 let cancel!: () => void;
 const cancelled = new Promise<never>((_, reject) => { cancel = () => reject(interrupted()); signal.addEventListener('abort', cancel, { once: true }); });
 if (signal.aborted) cancel();
 try { const result = await Promise.race([pending, cancelled]); if (signal.aborted) throw interrupted(); return result; }
 finally { signal.removeEventListener('abort', cancel); }
}
/** Read-only preparation: one original saved generation and exact gap, never a recording grant. */
export async function readDocumentCaptureHint(scope: DocumentCaptureHandoffScope, placement: DocumentBlockPlacement, signal: AbortSignal, dependencies: DocumentCaptureReadDependencies = {}): Promise<CaptureEditorHint> {
 const frozenScope = { ...scope }, frozenPlacement = { ...placement };
 if (!/^[0-7][0-9A-HJKMNP-TV-Z]{25}$/.test(frozenScope.contentId)) throw new ApiError('Choose a valid saved Document.', 422);
 if (signal.aborted) throw interrupted();
 const abort = new AbortController(), close = () => abort.abort();
 signal.addEventListener('abort', close, { once: true });
 let settled = false, reader: ReadableStreamDefaultReader<Uint8Array> | undefined;
 const stop = (dependencies.deadline ?? schedule)(() => { if (!settled) abort.abort(); });
 try {
  if (signal.aborted || abort.signal.aborted) throw interrupted();
  const pending = (dependencies.transport ?? fetch)(`/api/contents/${encodeURIComponent(frozenScope.contentId)}`, { method: 'GET', credentials: 'same-origin', cache: 'no-store', mode: 'same-origin', redirect: 'error', signal: abort.signal });
  pending.then(response => { if (abort.signal.aborted) void response.body?.cancel().catch(() => {}); }, () => {});
  const response = await wait(pending, abort.signal);
  if (!response.ok) { void response.body?.cancel().catch(() => {}); throw new ApiError('This saved Document could not be checked.', response.status); }
  const length = response.headers.get('Content-Length');
  if (response.redirected || response.headers.get('Content-Type')?.split(';')[0]?.trim().toLowerCase() !== 'application/json' || !response.body
    || length !== null && (!/^\d+$/.test(length) || Number(length) > maxBytes)) {
   void response.body?.cancel().catch(() => {}); throw new ApiError('The saved Document response could not be confirmed.');
  }
  reader = response.body.getReader(); const decoder = new TextDecoder('utf-8', { fatal: true }); let bytes = 0, text = '';
  for (;;) { const { done, value } = await wait(reader.read(), abort.signal); if (done) break;
   bytes += value.byteLength; if (bytes > maxBytes) throw new ApiError('The saved Document response was too large.'); text += decoder.decode(value, { stream: true }); }
  text += decoder.decode();
  const hint = prepareDocumentCaptureHint(frozenScope, frozenPlacement, JSON.parse(text));
  if (signal.aborted || abort.signal.aborted) throw interrupted();
  return hint;
 } catch (error) {
  void reader?.cancel().catch(() => {});
  if (abort.signal.aborted || signal.aborted) throw interrupted();
  if (error instanceof ApiError) throw error;
  throw new ApiError('The saved capture position could not be confirmed. Review the Document and choose Capture again.');
 } finally { settled = true; stop(); signal.removeEventListener('abort', close); reader?.releaseLock(); }
}
