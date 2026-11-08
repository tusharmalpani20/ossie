import { expect, test } from 'bun:test';
import { StepScreenshotCaptureTransport } from '../src/step-screenshot-capture-transport';
const expiry = Date.now() + 60000;
const id = '01K6M000000000000000000001', operationId = '8465ef57-1081-4244-b68b-94e5982248ef';
const scope = { instanceId: id, origin: 'https://ossie.example', actorId: id, organizationId: id, projectId: id };
const target = () => ({ contentId: id, generation: 1, stepId: id, baselineDigest: 'a'.repeat(64), causalSequence: '0' });
const png = 'data:image/png;base64,' + btoa('\x89PNG\r\n\x1a\n');
const receipt = () => ({ operationId, instanceId: id, origin: scope.origin, organizationId: id, projectId: id, target: target(), assetId: id, duplicate: false, createdAt: '2026-10-08T12:00:00.000Z' });
const discovery = () => Response.json({ instance: { id, origin: scope.origin }, protocol: { major: 1 } });
function fixture(reply: () => Response = () => Response.json({ target: target() })) {
  const calls: { path: string; init?: RequestInit }[] = [];
  let auth = { scope: { ...scope }, credential: 'a'.repeat(43), expiresAt: expiry }, permission = true;
  const transport = new StepScreenshotCaptureTransport(async () => auth, { hasPermission: async () => permission, fetch: (async (path: string | URL | Request, init?: RequestInit) => {
    calls.push({ path: String(path), init }); return calls.length === 1 ? discovery() : reply();
  }) as typeof fetch });
  return { transport, calls, denyPermission() { permission = false; }, changeAuth() { auth = { ...auth, credential: 'b'.repeat(43) }; } };
}
test('preflight, Check and submit use only fixed paths, copied original targets and minimal protected envelopes', async () => {
  const f = fixture(); const input = target(), job = f.transport.reviewTarget(scope, input); input.generation = 2;
  expect(await job).toEqual({ target: target() });
  expect(f.calls[0]!.path).toBe(scope.origin + '/.well-known/ossie'); expect(new Headers(f.calls[0]!.init?.headers).has('Authorization')).toBe(false);
  expect(f.calls[1]!.path).toBe(`${scope.origin}/api/extension/projects/${id}/step-screenshot-capture-target-review`);
  expect(JSON.parse(f.calls[1]!.init!.body as string)).toEqual({ target: target() });
  expect(f.calls[1]!.init?.credentials).toBe('omit'); expect(f.calls[1]!.init?.redirect).toBe('error');
  const checking = fixture(() => Response.json({ operation: null })); expect(await checking.transport.check(scope, target(), operationId)).toEqual({ operation: null });
  const saving = fixture(() => Response.json({ operation: receipt(), recovered: false }, { status: 201 }));
  expect(await saving.transport.submit(scope, target(), operationId, png)).toEqual({ operation: receipt(), recovered: false });
  const body = saving.calls[1]!.init!.body as FormData;
  expect([...body.keys()]).toEqual(['metadata', 'screenshot']); expect(JSON.parse(body.get('metadata') as string)).toEqual({ target: target() });
  const image = body.get('screenshot') as File; expect(image.name).toBe('Screenshot.png'); expect(image.type).toBe('image/png'); expect(image.size).toBe(8);
});
test('missing permission and replacement deployment never receive a Bearer or private POST', async () => {
  const denied = fixture(); denied.denyPermission(); await expect(denied.transport.reviewTarget(scope, target())).rejects.toThrow(); expect(denied.calls).toHaveLength(0);
  let calls = 0;
  const transport = new StepScreenshotCaptureTransport(async () => ({ scope, credential: 'a'.repeat(43), expiresAt: expiry }), { hasPermission: async () => true,
    fetch: (async (_url: unknown, init?: RequestInit) => { calls++; expect(new Headers(init?.headers).has('Authorization')).toBe(false); return Response.json({ instance: { id: '01K6M000000000000000000002', origin: scope.origin }, protocol: { major: 1 } }); }) as typeof fetch });
  await expect(transport.submit(scope, target(), operationId, png)).rejects.toThrow(); expect(calls).toBe(1);
});
test('exact envelopes reject wrong target/receipt, extra authority fields and unknown confirmations', async () => {
  for (const data of [{ target: { ...target(), generation: 2 } }, { target: target(), credential: 'secret' }, { target: { ...target(), causalSequence: '01' } }]) await expect(fixture(() => Response.json(data)).transport.reviewTarget(scope, target())).rejects.toThrow();
  for (const data of [{ operation: { ...receipt(), assetId: 'bad' } }, { operation: { ...receipt(), target: { ...target(), causalSequence: '1' } } }, { operation: null, recovered: false }]) await expect(fixture(() => Response.json(data)).transport.check(scope, target(), operationId)).rejects.toThrow();
  for (const data of [{ operation: receipt(), recovered: 'yes' }, { operation: null, recovered: false }, { operation: receipt(), recovered: false, asset: {} }]) await expect(fixture(() => Response.json(data)).transport.submit(scope, target(), operationId, png)).rejects.toThrow();
});
test('authority changes after permission/discovery and body reading deny late private writes or confirmation', async () => {
  let current = { scope: { ...scope }, credential: 'a'.repeat(43), expiresAt: expiry }, requests = 0;
  const transport = new StepScreenshotCaptureTransport(async () => current, { hasPermission: async () => true, fetch: (async () => {
    requests++; current = { ...current, credential: 'b'.repeat(43) }; return discovery();
  }) as typeof fetch });
  await expect(transport.submit(scope, target(), operationId, png)).rejects.toThrow(); expect(requests).toBe(1);
  const f = fixture(() => { f.changeAuth(); return Response.json({ operation: receipt(), recovered: false }, { status: 201 }); });
  await expect(f.transport.submit(scope, target(), operationId, png)).rejects.toThrow();
});
test('body limit, hung streams and ignored permission promises are bounded and cancelled without late POST', async () => {
  await expect(fixture(() => new Response('x'.repeat(16385), { headers: { 'Content-Type': 'application/json' } })).transport.reviewTarget(scope, target())).rejects.toThrow();
  let cancelled = false, requests = 0;
  const hanging = new StepScreenshotCaptureTransport(async () => ({ scope, credential: 'a'.repeat(43), expiresAt: expiry }), { timeoutMs: 10, hasPermission: async () => true, fetch: (async () => {
    requests++; return requests === 1 ? discovery() : new Response(new ReadableStream({ start() {}, cancel() { cancelled = true; } }), { headers: { 'Content-Type': 'application/json' } });
  }) as typeof fetch });
  await expect(hanging.reviewTarget(scope, target())).rejects.toThrow(); expect(cancelled).toBe(true);
  let release!: (value: boolean) => void, lateRequests = 0;
  const delayed = new StepScreenshotCaptureTransport(async () => ({ scope, credential: 'a'.repeat(43), expiresAt: expiry }), { timeoutMs: 10,
    hasPermission: () => new Promise(resolve => { release = resolve; }), fetch: (async () => { lateRequests++; return discovery(); }) as typeof fetch });
  await expect(delayed.submit(scope, target(), operationId, png)).rejects.toThrow(); release(true); await Promise.resolve(); expect(lateRequests).toBe(0);
});
test('explicit cancellation and expired authority do not read or send private payloads', async () => {
  const f = fixture(), controller = new AbortController(); controller.abort(); await expect(f.transport.submit(scope, target(), operationId, png, controller.signal)).rejects.toThrow(); expect(f.calls).toHaveLength(0);
  let expiredFetches = 0;
  const expired = new StepScreenshotCaptureTransport(async () => ({ scope, credential: 'a'.repeat(43), expiresAt: 1 }), { hasPermission: async () => true, fetch: (async () => { expiredFetches++; throw Error('Must not fetch'); }) as typeof fetch });
  await expect(expired.check(scope, target(), operationId)).rejects.toThrow(); expect(expiredFetches).toBe(0);
});

test('scope/expiry changes and permission retirement during discovery prevent the protected request', async () => {
  for (const change of ['actor', 'expiry', 'permission']) {
    let current = { scope: { ...scope }, credential: 'a'.repeat(43), expiresAt: expiry }, requests = 0, permitted = true;
    const transport = new StepScreenshotCaptureTransport(async () => current, { hasPermission: async () => permitted, fetch: (async () => {
      requests++;
      if (change === 'actor') current = { ...current, scope: { ...scope, actorId: '01K6M000000000000000000002' } };
      if (change === 'expiry') current = { ...current, expiresAt: expiry + 1 };
      if (change === 'permission') permitted = false;
      return discovery();
    }) as typeof fetch });
    await expect(transport.submit(scope, target(), operationId, png)).rejects.toThrow(); expect(requests).toBe(1);
  }
});
test('ignored authority/fetch promises cannot resume after deadline and late response bodies are cancelled', async () => {
  let releaseAuthority!: (value: { scope: typeof scope; credential: string; expiresAt: number }) => void, requests = 0;
  const stalled = new StepScreenshotCaptureTransport(() => new Promise(resolve => { releaseAuthority = resolve; }), { timeoutMs: 10, hasPermission: async () => true,
    fetch: (async () => { requests++; return discovery(); }) as typeof fetch });
  await expect(stalled.submit(scope, target(), operationId, png)).rejects.toThrow(); releaseAuthority({ scope, credential: 'a'.repeat(43), expiresAt: expiry }); await Promise.resolve(); expect(requests).toBe(0);
  let releaseFetch!: (value: Response) => void, cancelled = false;
  const waiting = new StepScreenshotCaptureTransport(async () => ({ scope, credential: 'a'.repeat(43), expiresAt: expiry }), { timeoutMs: 10, hasPermission: async () => true,
    fetch: (() => new Promise(resolve => { releaseFetch = resolve; })) as typeof fetch });
  await expect(waiting.submit(scope, target(), operationId, png)).rejects.toThrow();
  releaseFetch(new Response(new ReadableStream({ start() {}, cancel() { cancelled = true; } }), { headers: { 'Content-Type': 'application/json' } }));
  await Promise.resolve(); await Promise.resolve(); expect(cancelled).toBe(true);
});
test('interrupted response bodies reject and server errors never expose private diagnostics', async () => {
  const f = fixture(() => new Response(new ReadableStream({ pull() { throw Error('private path'); }, cancel() {} }), { headers: { 'Content-Type': 'application/json' } }));
  await expect(f.transport.check(scope, target(), operationId)).rejects.toThrow('could not be confirmed');
  // An errored stream is already closed; cancel may reject instead of calling the underlying hook.
  expect(f.calls).toHaveLength(2);
  const denied = fixture(() => Response.json({ error: 'private credential and filesystem path' }, { status: 503 }));
  try { await denied.transport.submit(scope, target(), operationId, png); throw Error('Expected rejection'); }
  catch (error) { expect((error as Error).message).not.toContain('filesystem'); expect((error as { status: number }).status).toBe(503); }
});

test('private authority retired during a held response read cannot confirm even an otherwise exact receipt', async () => {
  let credential = 'a'.repeat(43), readStarted!: () => void, release!: () => void, calls = 0;
  const reading = new Promise<void>(resolve => { readStarted = resolve; });
  const transport = new StepScreenshotCaptureTransport(async () => ({ scope, credential, expiresAt: expiry }), { hasPermission: async () => true,
    fetch: (async () => ++calls === 1 ? discovery() : new Response(new ReadableStream<Uint8Array>({ pull(controller) {
      readStarted(); return new Promise<void>(resolve => { release = () => { controller.enqueue(new TextEncoder().encode(JSON.stringify({ operation: receipt(), recovered: false }))); controller.close(); resolve(); }; });
    } }, { highWaterMark: 0 }), { status: 201, headers: { 'Content-Type': 'application/json' } })) as typeof fetch });
  const job = transport.submit(scope, target(), operationId, png); await reading; credential = 'b'.repeat(43); release();
  await expect(job).rejects.toThrow('authority changed'); expect(calls).toBe(2);
});

test('runtime UUID coercion objects are rejected before authority or network without invoking hooks', async () => {
  let invoked = false, authorities = 0, requests = 0;
  const transport = new StepScreenshotCaptureTransport(async () => { authorities++; return { scope, credential: 'a'.repeat(43), expiresAt: expiry }; },
    { hasPermission: async () => true, fetch: (async () => { requests++; return discovery(); }) as typeof fetch });
  const coercion = { toString() { invoked = true; return operationId; } };
  const accessor = Object.defineProperty({}, 'toString', { get() { invoked = true; return () => operationId; } });
  const primitive = { [Symbol.toPrimitive]() { invoked = true; return operationId; } };
  for (const invalid of [new String(operationId), coercion, accessor, primitive, [operationId], null, undefined]) {
    await expect(transport.check(scope, target(), invalid as never)).rejects.toThrow();
    await expect(transport.submit(scope, target(), invalid as never, png)).rejects.toThrow();
  }
  expect(invoked).toBe(false); expect(authorities).toBe(0); expect(requests).toBe(0);
});
