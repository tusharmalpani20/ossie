import type { MediaStorage } from './media-storage';
import { validateStepScreenshotCaptureTarget } from '@ossie/shared';
import { ApiError } from './core';
import { CAPTURE_BODY_TIMEOUT_MS, CAPTURE_TRANSPORT_ALLOWANCE } from './capture-validation';
import { decodeMediaImage } from './media-image';
function active(request: Request) {
  if (request.signal.aborted) throw new ApiError(408, 'Screenshot upload was interrupted. Check its original outcome before retrying.');
}
/** One-shot input never accepts workflow clicks, source URLs or page-authored filenames. */
export async function stepScreenshotCaptureInput(request: Request, storage: MediaStorage) {
  active(request);
  if (!request.headers.get('content-type')?.startsWith('multipart/form-data;'))
    throw new ApiError(415, 'Submit one PNG screenshot and its original Step target.');
  const reader = request.body?.getReader(), chunks: Uint8Array[] = [];
  let size = 0;
  if (reader) {
    let rejectRead!: (error: Error) => void;
    const interrupted = new Promise<never>((_, reject) => { rejectRead = reject; });
    const interrupt = () => {
      rejectRead(new ApiError(408, 'Screenshot upload was interrupted. Check its original outcome before retrying.'));
      void reader.cancel().catch(() => {});
    };
    const timer = setTimeout(interrupt, CAPTURE_BODY_TIMEOUT_MS);
    request.signal.addEventListener('abort', interrupt, { once: true });
    try {
      if (request.signal.aborted) interrupt();
      for (;;) {
        const { value, done } = await Promise.race([reader.read(), interrupted]);
        if (done) break;
        size += value.byteLength;
        if (size > storage.maxFileBytes + CAPTURE_TRANSPORT_ALLOWANCE) {
          void reader.cancel().catch(() => {});
          throw new ApiError(413, 'This screenshot exceeds the deployment upload limit.');
        }
        chunks.push(value);
      }
    } finally { clearTimeout(timer); request.signal.removeEventListener('abort', interrupt); }
  }
  active(request);
  let form: FormData;
  try { form = await new Request(request.url, { method: 'POST', headers: request.headers, body: Buffer.concat(chunks, size) }).formData(); }
  catch { active(request); throw new ApiError(400, 'The screenshot upload is invalid.'); }
  active(request);
  if ([...form.keys()].some(key => !['metadata', 'screenshot'].includes(key))
    || form.getAll('metadata').length !== 1 || form.getAll('screenshot').length !== 1)
    throw new ApiError(422, 'Submit exactly one screenshot and one original Step target.');
  const metadata = form.get('metadata'), screenshot = form.get('screenshot');
  if (typeof metadata !== 'string' || Buffer.byteLength(metadata) > 4096 || !(screenshot instanceof File))
    throw new ApiError(422, 'Submit a bounded original Step target and one PNG image.');
  if (screenshot.size > storage.maxFileBytes) throw new ApiError(413, 'This screenshot exceeds the deployment upload limit.');
  // Bun can infer File.type from the multipart filename; this is only a quick
  // rejection, never proof of format. The decoder below requires actual PNG bytes.
  if (screenshot.type !== 'image/png') throw new ApiError(415, 'Use a PNG screenshot.');
  let parsed: unknown;
  try { parsed = JSON.parse(metadata); } catch { throw new ApiError(400, 'The original Step target is invalid.'); }
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed) || Object.keys(parsed).length !== 1 || !Object.hasOwn(parsed, 'target'))
    throw new ApiError(422, 'Submit only the original Step target.');
  const target = validateStepScreenshotCaptureTarget((parsed as { target: unknown }).target);
  if (!target) throw new ApiError(422, 'Review the original empty Step before taking a screenshot.');
  const bytes = Buffer.from(await screenshot.arrayBuffer());
  active(request);
  // The shared decoder checks magic bytes, full decoding and MIME agreement.
  const image = await decodeMediaImage(bytes, 'image/png', 'Screenshot.png');
  active(request);
  return { target, image };
}
