import { expect, test } from 'bun:test';
import type { PublicationAppearance } from '@ossie/shared';
import { PublicationAppearanceController } from './publication-appearance-controller';
const contentId = '01M42KX1W0NAFZ9ESV645KZS2X', projectId = '01M42KX1QWGDZ4426A3XNFS4BW';
const receipt: PublicationAppearance = { content: { id: contentId, projectId, kind: 'document' }, appearance: { preset: 'ossie-pop', fontPair: 'atelier' } };
type Transport = (input: RequestInfo | URL, init?: RequestInit) => Promise<Response>;
const controller = (transport: Transport, context = { canRead: () => true }, lost = () => {}) =>
  new PublicationAppearanceController(contentId, projectId, 'document', context, () => {}, lost, transport);

test('GET confirms independent current pair, withholds receipt while refreshing and binds the frozen scope', async () => {
  let finish!: (response: Response) => void, requested = '', options: RequestInit | undefined;
  const runtime = controller(async (path, init) => { requested = String(path); options = init; return new Promise(resolve => { finish = resolve; }); });
  const pending = runtime.load();
  expect(runtime.view).toMatchObject({ phase: 'loading', receipt: null });
  await Promise.resolve(); finish(Response.json(receipt)); await pending;
  expect(requested).toBe(`/api/contents/${contentId}/publication-appearance`);
  expect(options).toMatchObject({ method: 'GET', credentials: 'same-origin', cache: 'no-store', redirect: 'error' });
  expect(options?.body).toBeUndefined(); expect(options?.signal).toBeInstanceOf(AbortSignal);
  expect(runtime.view).toMatchObject({ phase: 'ready', receipt });
  const next = runtime.load(); expect(runtime.view.receipt).toBeNull(); await Promise.resolve();
  finish(Response.json({ ...receipt, appearance: { preset: 'confetti', fontPair: 'quiet-current' } })); await next;
  expect(runtime.view.receipt?.appearance).toEqual({ preset: 'confetti', fontPair: 'quiet-current' });
});

test('foreign content, Project, kind and malformed appearance cannot be confirmed', async () => {
  for (const value of [
    { ...receipt, content: { ...receipt.content, id: projectId } },
    { ...receipt, content: { ...receipt.content, projectId: contentId } },
    { ...receipt, content: { ...receipt.content, kind: 'demo' } },
    { ...receipt, appearance: { ...receipt.appearance, fontPair: 'unregistered' } },
    { ...receipt, source: { digest: 'unexpected immutable source' } },
  ]) {
    const runtime = controller(async () => Response.json(value)); await runtime.load();
    expect(runtime.view.phase).toBe('failed'); expect(runtime.view.receipt).toBeNull();
  }
});

test('superseded reads abort their real signals and late foreign denial cannot overwrite the fresh pair', async () => {
  const pending: { signal: AbortSignal; finish(response: Response): void }[] = [];
  let lost = 0;
  const runtime = controller((_path, init) => new Promise(resolve => pending.push({ signal: init!.signal!, finish: resolve })), undefined, () => lost++);
  const old = runtime.load(); await Promise.resolve();
  const fresh = runtime.load(); await Promise.resolve();
  expect(pending[0]!.signal.aborted).toBe(true);
  pending[1]!.finish(Response.json(receipt)); await fresh; await old;
  pending[0]!.finish(new Response(null, { status: 403 })); await Promise.resolve();
  expect(runtime.view).toMatchObject({ phase: 'ready', receipt }); expect(lost).toBe(0);
});

test('current context denial aborts, clears receipt and reports access loss once; late success stays private', async () => {
  let readable = true, lost = 0, finish!: (response: Response) => void, signal!: AbortSignal;
  const runtime = controller((_path, init) => { signal = init!.signal!; return new Promise(resolve => { finish = resolve; }); }, { canRead: () => readable }, () => lost++);
  const pending = runtime.load(); await Promise.resolve(); readable = false; runtime.contextChanged(); runtime.contextChanged();
  expect(signal.aborted).toBe(true); expect(runtime.view).toMatchObject({ phase: 'denied', receipt: null }); expect(lost).toBe(1);
  finish(Response.json(receipt)); await pending;
  expect(runtime.view.receipt).toBeNull(); await runtime.load(); expect(lost).toBe(1);
});

test('current401/403/404 deny once while transient failure allows explicit retry with no unconfirmed receipt', async () => {
  for (const status of [401,403,404]) {
    let lost = 0;
    const runtime = controller(async () => new Response(null, { status }), undefined, () => lost++);
    await runtime.load(); await runtime.load(); runtime.contextChanged();
    expect(runtime.view.phase).toBe('denied'); expect(runtime.view.receipt).toBeNull(); expect(lost).toBe(1);
  }
  let failed = true;
  const runtime = controller(async () => failed ? new Response(null, { status: 503 }) : Response.json(receipt));
  await runtime.load(); expect(runtime.view).toMatchObject({ phase: 'failed', receipt: null });
  failed = false; await runtime.load(); expect(runtime.view).toMatchObject({ phase: 'ready', receipt });
});

test('deadline aborts the transport signal even if transport ignores it; explicit retry remains possible', async () => {
  let expire!: () => void, cancelled = 0, signal!: AbortSignal;
  const runtime = new PublicationAppearanceController(contentId, projectId, 'document', { canRead: () => true }, () => {}, () => {},
    (_path, init) => { signal = init!.signal!; return new Promise(() => {}); }, callback => { expire = callback; return () => cancelled++; });
  const pending = runtime.load(); await Promise.resolve(); expire(); await pending;
  expect(signal.aborted).toBe(true); expect(runtime.view).toMatchObject({ phase: 'failed', receipt: null }); expect(cancelled).toBe(1);
});

test('bounded streamed JSON, wrong media type, redirection and a disposed pending body never confirm data', async () => {
  for (const response of [Response.json({ padded: 'x'.repeat(16385) }), new Response('x', { headers: { 'Content-Type': 'text/html' } }),
    new Response('{}', { headers: { 'Content-Type': 'application/json', 'Content-Length': '16385' } })]) {
    const runtime = controller(async () => response); await runtime.load(); expect(runtime.view).toMatchObject({ phase: 'failed', receipt: null });
  }
  const redirect = Response.json(receipt); Object.defineProperty(redirect, 'redirected', { value: true });
  const denied = controller(async () => redirect); await denied.load(); expect(denied.view.phase).toBe('failed');
  let signal!: AbortSignal, cancelled = 0;
  const body = new ReadableStream<Uint8Array>({ cancel() { cancelled++; } });
  const runtime = controller(async (_path, init) => { signal = init!.signal!; return new Response(body, { headers: { 'Content-Type': 'application/json' } }); });
  const pending = runtime.load(); await Promise.resolve(); runtime.dispose(); await pending;
  expect(signal.aborted).toBe(true); expect(runtime.view.receipt).toBeNull(); expect(cancelled).toBe(1);
});


test('access removed during a reply is denied even without an explicit context notification', async () => {
  let readable = true, finish!: (response: Response) => void, lost = 0;
  const runtime = controller(() => new Promise(resolve => { finish = resolve; }), { canRead: () => readable }, () => lost++);
  const pending = runtime.load(); await Promise.resolve(); readable = false;
  finish(Response.json(receipt)); await pending;
  expect(runtime.view).toMatchObject({ phase: 'denied', receipt: null }); expect(lost).toBe(1);
});

test('deadline cancels a pending streamed body and no partial appearance is exposed', async () => {
  let expire!: () => void, cancelled = 0;
  const body = new ReadableStream<Uint8Array>({ start(stream) { stream.enqueue(new TextEncoder().encode('{"content":')); }, cancel() { cancelled++; } });
  const runtime = new PublicationAppearanceController(contentId, projectId, 'document', { canRead: () => true }, () => {}, () => {},
    async () => new Response(body, { headers: { 'Content-Type': 'application/json' } }), callback => { expire = callback; return () => {}; });
  const pending = runtime.load();
  // Allow the response and first partial chunk to enter the real reader loop.
  for (let i = 0; i < 8; i++) await Promise.resolve();
  expire(); await pending;
  expect(cancelled).toBe(1); expect(runtime.view).toMatchObject({ phase: 'failed', receipt: null });
});
