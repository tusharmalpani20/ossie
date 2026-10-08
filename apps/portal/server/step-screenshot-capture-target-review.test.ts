import { expect, test } from 'bun:test';
import { stepScreenshotCaptureRoutes } from './step-screenshot-capture-routes';
import type { Session } from './core';
const id = '01K6M000000000000000000001';
const url = `https://ossie.example/api/extension/projects/${id}/step-screenshot-capture-target-review`;
const auth = { id, user_id: id } as Session;
const target = () => ({ contentId: id, generation: 1, stepId: id, baselineDigest: 'a'.repeat(64), causalSequence: '0' });
const invoke = (request: Request, actor: Session | null = auth) => stepScreenshotCaptureRoutes(null as never, null as never, request, actor, id, 'https://ossie.example');
const request = (body: unknown, destination = url) => new Request(destination, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });

test('preflight admits only the fixed POST route, authenticated actor and no query proxy before SQL', async () => {
  await expect(invoke(request({ target: target() }), null)).rejects.toMatchObject({ status: 401 });
  await expect(invoke(new Request(url))).rejects.toMatchObject({ status: 404 });
  await expect(invoke(request({ target: target() }, url + '?assetId=' + id))).rejects.toMatchObject({ status: 422 });
  await expect(invoke(request({ target: target() }, url.replace(id, 'invalid')))).rejects.toMatchObject({ status: 404 });
});
test('preflight rejects foreign metadata, malformed target and more than4KiB without touching SQL', async () => {
  for (const body of [{}, { target: target(), sourceUrl: 'https://private.example' }, { target: { ...target(), causalSequence: '01' } },
    { target: { ...target(), stepId: 'invalid' } }, { target: { ...target(), assetId: id } }, { target: null }]) await expect(invoke(request(body))).rejects.toMatchObject({ status: 422 });
  await expect(invoke(request({ target: target(), padding: 'x'.repeat(4096) }))).rejects.toMatchObject({ status: 413 });
  await expect(invoke(new Request(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{' }))).rejects.toMatchObject({ status: 400 });
  await expect(invoke(new Request(url, { method: 'POST', body: 'not JSON' }))).rejects.toMatchObject({ status: 415 });
});
test('preflight abort never reaches target lookup, including empty bodies and abort during a pending body', async () => {
  const controller = new AbortController(); controller.abort();
  await expect(invoke(new Request(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}', signal: controller.signal }))).rejects.toMatchObject({ status: 408 });
  const pending = new AbortController(), body = new ReadableStream<Uint8Array>({ start() {} });
  const job = invoke(new Request(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body, signal: pending.signal }));
  pending.abort(); await expect(job).rejects.toMatchObject({ status: 408 });
});
