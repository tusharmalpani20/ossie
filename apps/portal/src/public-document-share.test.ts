import { expect, test } from 'bun:test';
import { PublicDocumentShareController, validatePublicDocumentShareUrl } from './public-document-share';

const path = '/api/public/documents/fact-book/research/check-sources';
const address = '/fact-book/research/share/check-sources';
const url = 'https://ossie.example' + address;
const ok = () => Response.json({ url });
function deferred<T>() { let resolve!: (value: T) => void; const promise = new Promise<T>(done => { resolve = done; }); return { promise, resolve }; }

test('Copy checks the original public path without credentials and copies the configured canonical URL', async () => {
  let requested: unknown, options: RequestInit | undefined, copied = '';
  const controller = new PublicDocumentShareController(path, address, () => {}, () => { throw Error('Unexpected denial'); },
    async (input, init) => { requested = input; options = init; return ok(); }, async value => { copied = value; });
  await controller.copy();
  expect(requested).toBe(path + '/share-url'); expect(options?.credentials).toBe('omit'); expect(options?.cache).toBe('no-store');
  expect(copied).toBe(url); expect(controller.view).toEqual({ pending: false, url: '', message: 'Link copied.' }); controller.dispose();
});
test('clipboard refusal exposes only the checked literal URL for manual selection', async () => {
  const controller = new PublicDocumentShareController(path, address, () => {}, () => {}, async () => ok(), async () => { throw Error('Not allowed'); });
  await controller.copy(); expect(controller.view.url).toBe(url); expect(controller.view.message).toContain('copy it manually'); controller.dispose();
});
test('denied and failed reads never call clipboard or expose a URL', async () => {
  for (const status of [404, 503]) {
    let copied = 0, denied = 0;
    const controller = new PublicDocumentShareController(path, address, () => {}, () => { denied++; },
      async () => new Response('', { status }), async () => { copied++; });
    await controller.copy(); expect(copied).toBe(0); expect(denied).toBe(status === 404 ? 1 : 0); expect(controller.view.url).toBe(''); controller.dispose();
  }
});
test('retirement aborts a read and ignores a late success even if transport ignores abort', async () => {
  const response = deferred<Response>(); let signal: AbortSignal | undefined, copied = 0, updates = 0;
  const controller = new PublicDocumentShareController(path, address, () => { updates++; }, () => {},
    async (_input, init) => { signal = init?.signal as AbortSignal; return response.promise; }, async () => { copied++; });
  const pending = controller.copy(); controller.dispose(); response.resolve(ok()); await pending;
  expect(signal?.aborted).toBe(true); expect(copied).toBe(0); expect(updates).toBe(1);
});
test('late clipboard completion cannot restore retired feedback and parallel Copy is ignored', async () => {
  const write = deferred<void>(), started = deferred<void>(); let reads = 0, updates = 0;
  const controller = new PublicDocumentShareController(path, address, () => { updates++; }, () => {}, async () => { reads++; return ok(); }, async () => { started.resolve(); return write.promise; });
  const pending = controller.copy(); await started.promise; await controller.copy();
  controller.dispose(); const before = updates; write.resolve(); await pending;
  expect(reads).toBe(1); expect(updates).toBe(before);
});
test('share URL grammar rejects another Link, private/query/embed URLs and credential or unsafe schemes', () => {
  expect(validatePublicDocumentShareUrl({ url }, address)).toBe(url);
  for (const invalid of [url + '?embed=1', url + '#step', url + '/other', 'https://user:password@ossie.example' + address,
    'javascript:alert(1)', '/relative', 'https://ossie.example/private', url + '\n']) {
    expect(() => validatePublicDocumentShareUrl({ url: invalid }, address)).toThrow();
  }
  expect(() => validatePublicDocumentShareUrl({ url, private: true }, address)).toThrow();
});
test('Copy refuses redirect authority and keeps its read on the original same-origin endpoint', async () => {
  let options: RequestInit | undefined, copied = 0;
  const response = ok(); Object.defineProperty(response, 'redirected', { value: true });
  const controller = new PublicDocumentShareController(path, address, () => {}, () => {}, async (_input, init) => { options = init; return response; }, async () => { copied++; });
  await controller.copy(); expect(options?.mode).toBe('same-origin'); expect(options?.redirect).toBe('error');
  expect(copied).toBe(0); expect(controller.view.pending).toBe(false); expect(controller.view.url).toBe(''); controller.dispose();
});
test('a stalled read or body releases Copy and cannot accept its late URL after retry', async () => {
  for (const phase of ['read', 'body']) {
    const late = deferred<any>(); let expire!: () => void, copied = 0, calls = 0;
    const body = ok(); body.json = () => late.promise;
    const controller = new PublicDocumentShareController(path, address, () => {}, () => {}, async () => ++calls > 1 ? ok() : phase === 'read' ? late.promise : body,
      async () => { copied++; }, callback => { expire = callback; return () => {}; });
    const pending = controller.copy(); expect(typeof expire).toBe('function'); expire(); await pending;
    expect(controller.view.pending).toBe(false); expect(controller.view.url).toBe(''); expect(copied).toBe(0);
    await controller.copy(); expect(copied).toBe(1);
    late.resolve(phase === 'read' ? ok() : { url }); await Promise.resolve(); expect(copied).toBe(1); expect(controller.view.message).toBe('Link copied.'); controller.dispose();
  }
});
test('a stalled clipboard releases a selectable checked URL and ignores its late result after retry', async () => {
  const late = deferred<void>(), started = deferred<void>(); let expire!: () => void, writes = 0;
  const controller = new PublicDocumentShareController(path, address, () => {}, () => {}, async () => ok(),
    async () => { if (++writes === 1) { started.resolve(); return late.promise; } }, callback => { expire = callback; return () => {}; });
  const pending = controller.copy(); await started.promise; expect(typeof expire).toBe('function'); expire(); await pending;
  expect(controller.view.pending).toBe(false); expect(controller.view.url).toBe(url); expect(controller.view.message).toContain('copy it manually');
  await controller.copy(); expect(controller.view.message).toBe('Link copied.'); late.resolve(); await Promise.resolve(); expect(controller.view.message).toBe('Link copied.'); controller.dispose();
});
