import { expect, test } from 'bun:test';
import { createId, type CaptureBatchProposal } from '@ossie/shared';
import { captureBatchRoutes, type CaptureBatchService } from './capture-batch-routes';
import type { Session } from './core';

const origin = 'http://127.0.0.1:3000', id = createId();
const operationId = 'ABCDEF01-2345-0000-0000-123456789ABC';
const auth: Session = { id: createId(), user_id: createId(), name: 'Actor', email: 'actor@example.test', active_organization_id: null };
const proposal: CaptureBatchProposal = { generation: 1, action: 'remove', sourceOperationId: operationId, expectedOperationId: operationId };
function request(kind = 'capture-batch-operations', query = '', method = 'GET', body?: unknown, headers: Record<string, string> = {}) {
  return new Request(`${origin}/api/contents/${id}/${kind}/${operationId}${query}`, {
    method, headers: { origin, 'content-type': 'application/json', ...headers },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });
}
function fixture() {
  const calls: unknown[][] = [];
  let tail = Promise.resolve();
  const service: CaptureBatchService = {
    async moveRequest<T>(actor: Session, contentId: string, work: () => Promise<T>) {
      const previous = tail;
      let release!: () => void;
      tail = new Promise<void>(done => { release = done; });
      await previous; calls.push(['gate', actor, contentId]);
      try { return await work(); } finally { calls.push(['released']); release(); }
    },
    async readCaptureBatchSource(...args) { calls.push(['source', ...args]); return { batchSource: null } as never; },
    async readCaptureBatchOperation(...args) { calls.push(['status', ...args]); return { operation: null } as never; },
    async changeCaptureBatchOperation(...args) { calls.push(['change', ...args]); return { operation: { operationId } } as never; },
  };
  return { service, calls };
}
// Actual Request grammar/body consumption and dispatch only. SQL actor authority,
// room serialization and durable receipts are covered by the real service tests.
test('source and exact inverse Check preserve UUID spelling, actor and private no-store responses', async () => {
  const f = fixture();
  const source = await captureBatchRoutes(request('capture-batches', '?generation=1'), auth, f.service, origin);
  expect(await source!.json()).toEqual({ batchSource: null });
  expect(source!.headers.get('cache-control')).toBe('no-store, private');
  const status = await captureBatchRoutes(request('capture-batch-operations', '?generation=2'), auth, f.service, origin);
  expect(await status!.json()).toEqual({ operation: null });
  expect(f.calls.filter(call => call[0] !== 'gate' && call[0] !== 'released')).toEqual([
    ['source', auth, id, 1, operationId], ['status', auth, id, 2, operationId],
  ]);
});
test('GET accepts one exact positive bounded generation and no extra query', async () => {
  const f = fixture();
  for (const kind of ['capture-batches', 'capture-batch-operations']) {
    for (const query of ['', '?generation=0', '?generation=01', '?generation=1.0', '?generation=1e0', '?generation=+1', '?generation=1000000001', '?generation=1&generation=1', '?generation=1&other=1']) {
      await expect(captureBatchRoutes(request(kind, query), auth, f.service, origin)).rejects.toMatchObject({ status: 422 });
    }
  }
  expect(f.calls.some(call => call[0] === 'source' || call[0] === 'status')).toBe(false);
});
test('commands parse bounded exact JSON inside admission and preserve source and latest identities', async () => {
  const f = fixture();
  const response = await captureBatchRoutes(request('capture-batch-operations', '', 'POST', proposal), auth, f.service, origin);
  expect(await response!.json()).toEqual({ operation: { operationId } });
  expect(f.calls).toEqual([['gate', auth, id], ['change', auth, id, operationId, proposal], ['released']]);
  for (const bad of [{ ...proposal, contentId: id }, { ...proposal, extra: true }, { ...proposal, generation: '1' }, { ...proposal, action: 'delete' }]) {
    await expect(captureBatchRoutes(request('capture-batch-operations', '', 'POST', bad), auth, f.service, origin)).rejects.toMatchObject({ status: 422 });
  }
  await expect(captureBatchRoutes(request('capture-batch-operations', '?generation=1', 'POST', proposal), auth, f.service, origin)).rejects.toMatchObject({ status: 422 });
  await expect(captureBatchRoutes(request('capture-batch-operations', '', 'POST', { ...proposal, padding: 'x'.repeat(16384) }), auth, f.service, origin)).rejects.toMatchObject({ status: 413 });
  await expect(captureBatchRoutes(request('capture-batch-operations', '', 'POST', proposal, { 'content-type': 'text/plain' }), auth, f.service, origin)).rejects.toMatchObject({ status: 415 });
  const malformed = new Request(`${origin}/api/contents/${id}/capture-batch-operations/${operationId}`, { method: 'POST', headers: { origin, 'content-type': 'application/json' }, body: '{' });
  await expect(captureBatchRoutes(malformed, auth, f.service, origin)).rejects.toMatchObject({ status: 400 });
  expect(f.calls.filter(call => call[0] === 'change')).toHaveLength(1);
});
test('portal authentication, origin, method and service checks precede command body consumption', async () => {
  const f = fixture();
  const unauthenticated = request('capture-batch-operations', '', 'POST', proposal);
  await expect(captureBatchRoutes(unauthenticated, null, f.service, origin)).rejects.toMatchObject({ status: 401 });
  expect(unauthenticated.bodyUsed).toBe(false);
  const foreign = request('capture-batch-operations', '', 'POST', proposal, { origin: 'https://foreign.example.test' });
  await expect(captureBatchRoutes(foreign, auth, f.service, origin)).rejects.toMatchObject({ status: 403 });
  expect(foreign.bodyUsed).toBe(false);
  await expect(captureBatchRoutes(request('capture-batches', '', 'POST', proposal), auth, f.service, origin)).rejects.toMatchObject({ status: 405 });
  await expect(captureBatchRoutes(request('capture-batch-operations', '', 'DELETE'), auth, f.service, origin)).rejects.toMatchObject({ status: 405 });
  await expect(captureBatchRoutes(request('capture-batches', '?generation=1'), auth, {}, origin)).rejects.toMatchObject({ status: 503 });
  await expect(captureBatchRoutes(request('capture-batch-operations', '?generation=1'), auth, null, origin)).rejects.toMatchObject({ status: 503 });
  expect(f.calls).toEqual([]);
  expect(await captureBatchRoutes(new Request(`${origin}/api/contents/${id}`), null)).toBeNull();
});
test('a streamed POST occupies admission before its exact Check can dispatch', async () => {
  const f = fixture();
  let controller!: ReadableStreamDefaultController<Uint8Array>;
  const stream = new ReadableStream<Uint8Array>({ start(value) { controller = value; } });
  const post = new Request(`${origin}/api/contents/${id}/capture-batch-operations/${operationId}`, {
    method: 'POST', headers: { origin, 'content-type': 'application/json' }, body: stream,
  });
  const pending = captureBatchRoutes(post, auth, f.service, origin);
  const check = captureBatchRoutes(request('capture-batch-operations', '?generation=1'), auth, f.service, origin);
  await Promise.resolve(); await Promise.resolve();
  expect(f.calls).toEqual([['gate', auth, id]]);
  controller.enqueue(new TextEncoder().encode(JSON.stringify(proposal))); controller.close();
  await pending; await check;
  expect(f.calls.map(call => call[0])).toEqual(['gate', 'change', 'released', 'gate', 'status', 'released']);
});
test('invalid route identities reject before admission and an aborted body releases exact Check', async () => {
  const f = fixture();
  await expect(captureBatchRoutes(new Request(`${origin}/api/contents/not-a-draft/capture-batches/${operationId}?generation=1`), auth, f.service, origin)).rejects.toMatchObject({ status: 404 });
  await expect(captureBatchRoutes(new Request(`${origin}/api/contents/${id}/capture-batches/not-an-operation?generation=1`), auth, f.service, origin)).rejects.toMatchObject({ status: 422 });
  expect(f.calls).toEqual([]);
  const abort = new AbortController();
  const post = new Request(`${origin}/api/contents/${id}/capture-batch-operations/${operationId}`, {
    method: 'POST', headers: { origin, 'content-type': 'application/json' },
    body: new ReadableStream<Uint8Array>(), signal: abort.signal,
  });
  const pending = captureBatchRoutes(post, auth, f.service, origin);
  const check = captureBatchRoutes(request('capture-batch-operations', '?generation=1'), auth, f.service, origin);
  await Promise.resolve(); await Promise.resolve();
  abort.abort();
  await expect(pending).rejects.toMatchObject({ status: 408 });
  await check;
  expect(f.calls.map(call => call[0])).toEqual(['gate', 'released', 'gate', 'status', 'released']);
});
