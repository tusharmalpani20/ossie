import { expect, test } from 'bun:test';
import sharp from 'sharp';
import { createHash } from 'node:crypto';
import { CAPTURE_TRANSPORT_ALLOWANCE } from './capture-validation';
import { stepScreenshotCaptureInput } from './step-screenshot-capture-input';
const storage = { storageRoot: '/tmp/unused-one-shot-input', maxFileBytes: 1024 * 1024 };
const target = { contentId: '01K6M000000000000000000001', generation: 1, stepId: '01K6M000000000000000000002', baselineDigest: 'a'.repeat(64), causalSequence: '9007199254740993' };
const png = await sharp({ create: { width: 12, height: 8, channels: 4, background: '#7047eb' } }).png().toBuffer();
function form(metadata: unknown = { target }, type = 'image/png', bytes: Uint8Array = png) {
  const value = new FormData(); value.set('metadata', JSON.stringify(metadata));
  value.set('screenshot', new File([new Uint8Array(bytes)], type === 'image/jpeg' ? 'page-chosen-name.jpg' : 'page-chosen-name.png', { type })); return value;
}
function request(body: FormData, signal?: AbortSignal) { return new Request('http://localhost/api/extension/test', { method: 'POST', body, signal }); }
test('one PNG carries only the original copied target; server filename never incorporates page metadata', async () => {
  const parsed = await stepScreenshotCaptureInput(request(form()), storage);
  expect(parsed.target).toEqual(target); expect(parsed.target).not.toBe(target);
  expect(parsed.image).toMatchObject({ mimeType: 'image/png', filename: 'Screenshot.png', width: 12, height: 8,
    sha256: createHash('sha256').update(png).digest('hex') });
  expect(parsed.image.bytes).toEqual(png); expect(Object.keys(parsed).sort()).toEqual(['image', 'target']);
});
test('workflow/source metadata, malformed fences, duplicate fields and extra parts are refused', async () => {
  for (const metadata of [{ target, click: { x: .5, y: .5 } }, { target: { ...target, causalSequence: '01' } }, { target: { ...target, generation: 0 } }, null])
    await expect(stepScreenshotCaptureInput(request(form(metadata)), storage)).rejects.toMatchObject({ status: 422 });
  for (const key of ['metadata', 'screenshot', 'sourceUrl']) {
    const body = form(); body.append(key, key === 'screenshot' ? new File([png], 'extra.png', { type: 'image/png' }) : 'extra');
    await expect(stepScreenshotCaptureInput(request(body), storage)).rejects.toMatchObject({ status: 422 });
  }
});
test('actual PNG required; declaration cannot disguise JPEG or truncated bytes', async () => {
  const jpeg = await sharp(png).jpeg().toBuffer();
  await expect(stepScreenshotCaptureInput(request(form({ target }, 'image/jpeg', jpeg)), storage)).rejects.toMatchObject({ status: 415 });
  for (const bytes of [jpeg, png.subarray(0, 40)])
    await expect(stepScreenshotCaptureInput(request(form({ target }, 'image/png', bytes)), storage)).rejects.toMatchObject({ status: 422 });
});
test('metadata and screenshot byte limits are independently enforced', async () => {
  const oversized = form(); oversized.set('metadata', ' '.repeat(4097));
  await expect(stepScreenshotCaptureInput(request(oversized), storage)).rejects.toMatchObject({ status: 422 });
  await expect(stepScreenshotCaptureInput(request(form()), { ...storage, maxFileBytes: png.length - 1 })).rejects.toMatchObject({ status: 413 });
});
test('oversized streamed body cancels consumption before parsing or decoding', async () => {
  let cancelled = false;
  const body = new ReadableStream<Uint8Array>({ start(controller) { controller.enqueue(new Uint8Array(CAPTURE_TRANSPORT_ALLOWANCE + 2)); }, cancel() { cancelled = true; } });
  const upload = new Request('http://localhost/api/extension/test', { method: 'POST', headers: { 'content-type': 'multipart/form-data; boundary=owned' }, body });
  await expect(stepScreenshotCaptureInput(upload, { ...storage, maxFileBytes: 1 })).rejects.toMatchObject({ status: 413 });
  expect(cancelled).toBe(true);
});
test('already aborted and interrupted pending uploads cannot yield an image', async () => {
  const aborted = new AbortController(); aborted.abort();
  await expect(stepScreenshotCaptureInput(request(form(), aborted.signal), storage)).rejects.toMatchObject({ status: 408 });
  const controller = new AbortController(); let cancelled = false;
  const body = new ReadableStream<Uint8Array>({ cancel() { cancelled = true; } });
  const pending = stepScreenshotCaptureInput(new Request('http://localhost/api/extension/test', { method: 'POST',
    headers: { 'content-type': 'multipart/form-data; boundary=owned' }, body, signal: controller.signal }), storage);
  controller.abort(); await expect(pending).rejects.toMatchObject({ status: 408 }); expect(cancelled).toBe(true);
});
