import { expect, test } from 'bun:test';
import { ContentDuplicateController, type ContentDuplicateScope } from './content-duplication-controller';
import type { ContentDuplicateProposal, ContentDuplicateReceipt, ContentDuplicateReview } from '@ossie/shared';
const scope: ContentDuplicateScope = { actorId: '01K6M000000000000000000001', organizationId: '01K6M000000000000000000002', projectId: '01K6M000000000000000000003', contentId: '01K6M000000000000000000004', kind: 'document' };
const review: ContentDuplicateReview = { projectId: scope.projectId, sourceContentId: scope.contentId, kind: 'document', generation: 2, revision: 7, sourceDigest: 'a'.repeat(64), sourceTitle: '  Saved  ', counts: { sections: 1, blocks: 2, steps: 1 }, mediaCount: 1 };
function receipt(operationId: string, proposal: ContentDuplicateProposal): ContentDuplicateReceipt {
  return { operationId, projectId: scope.projectId, source: { id: scope.contentId, kind: proposal.kind, title: proposal.sourceTitle, generation: proposal.generation, revision: proposal.revision, digest: proposal.sourceDigest },
    copy: { id: '01K6M000000000000000000005', kind: proposal.kind, title: proposal.title, generation: 1, revision: 1 }, historyId: '01K6M000000000000000000006', auditEventId: '01K6M000000000000000000007', createdAt: '2026-10-05T00:00:00.000Z' };
}
function journal() { const data = new Map<string, string>(); return { data, getItem: (key: string) => data.get(key) ?? null, setItem: (key: string, value: string) => { data.set(key, value); }, removeItem: (key: string) => { data.delete(key); } }; }
function setup(transport: (path: string, init: RequestInit) => Promise<Response>, storage = journal(), deadline?: (expire: () => void) => () => void) {
  const state = { actor: scope.actorId as string | null, read: true, online: true, lost: 0 };
  const controller = new ContentDuplicateController(scope, { actorId: () => state.actor, canRead: () => state.read, online: () => state.online }, () => {}, storage, () => { state.lost++; }, transport, deadline);
  return { controller, state, storage };
}

test('one reviewed saved source freezes before submission and produces an independent initial receipt', async () => {
  const calls: { path: string; body: unknown }[] = [], storage = journal();
  const { controller } = setup(async (path, init) => {
    const body = init.body ? JSON.parse(String(init.body)) as ContentDuplicateProposal : undefined; calls.push({ path, body });
    if (!body) return Response.json({ review });
    expect(storage.data.size).toBe(1);
    return Response.json({ operation: receipt(path.split('/').at(-1)!, body), recovered: false }, { status: 201 });
  }, storage);
  await controller.load(); controller.stageTitle('  New copy  '); const result = await controller.confirm();
  expect(result?.copy.title).toBe('New copy'); expect(result?.source.title).toBe('  Saved  '); expect(controller.view.phase).toBe('confirmed');
  expect(calls).toHaveLength(2); expect(storage.data.size).toBe(0); await controller.confirm(); expect(calls).toHaveLength(2);
});

test('unknown and refresh recovery retain one UUID/proposal and check with GET only', async () => {
  const storage = journal(); let frozen!: ContentDuplicateProposal, operationId = ''; const methods: string[] = [];
  const transport = async (path: string, init: RequestInit) => {
    methods.push(init.method!);
    if (path.endsWith('duplicate-review')) return Response.json({ review });
    if (init.method === 'POST') { frozen = JSON.parse(String(init.body)); operationId = path.split('/').at(-1)!; throw Error('lost response'); }
    return Response.json({ operation: receipt(operationId, frozen) });
  };
  const first = setup(transport, storage).controller; await first.load(); first.stageTitle('Copy'); await first.confirm();
  expect(first.view.phase).toBe('unknown'); expect(first.blocked).toBe(true); first.stageTitle('Changed'); await first.confirm(); expect(methods).toEqual(['GET', 'POST']); first.dispose();
  const resumed = setup(transport, storage).controller; expect(resumed.view.phase).toBe('unknown'); expect(resumed.view.title).toBe('Copy'); await resumed.load(); expect(methods).toEqual(['GET', 'POST']);
  await resumed.check(); expect(methods).toEqual(['GET', 'POST', 'GET']); expect(resumed.view.operation?.copy.title).toBe('Copy'); expect(storage.data.size).toBe(0);
});

test('changed source needs explicit fresh review and preserves the proposed new name', async () => {
  let current = review; const { controller } = setup(async () => Response.json({ review: current }));
  await controller.load(); controller.stageTitle('My copy'); current = { ...review, revision: 8, sourceDigest: 'b'.repeat(64) }; await controller.load();
  expect(controller.view.phase).toBe('stale'); expect(controller.view.review?.revision).toBe(7); expect(controller.view.currentReview?.revision).toBe(8); expect(controller.view.title).toBe('My copy');
  await controller.confirm(); await controller.load(true); expect(controller.view.phase).toBe('review'); expect(controller.view.review?.revision).toBe(8); expect(controller.view.title).toBe('My copy');
});

test('refresh and explicit stale review retain a deliberately cleared title without submitting a copy', async () => {
  let current = review, writes = 0;
  const { controller } = setup(async (_path, init) => {
    if (init.method === 'POST') writes++;
    return Response.json({ review: current });
  });
  await controller.load(); controller.stageTitle(''); await controller.load();
  expect(controller.view.title).toBe(''); await controller.confirm();
  expect(writes).toBe(0); expect(controller.view.titleError).toContain('1–255');
  current = { ...review, revision: 8, sourceDigest: 'b'.repeat(64) };
  await controller.load(); expect(controller.view.phase).toBe('stale');
  await controller.load(true); expect(controller.view.title).toBe('');
  await controller.confirm(); expect(writes).toBe(0);
});

test('wrong or latest-state receipts never confirm a copy; confirmed GET absence requires a new review', async () => {
  let attempt!: ContentDuplicateProposal, operationId = ''; let status: 'bad' | 'absent' = 'bad';
  const { controller } = setup(async (path, init) => {
    if (path.endsWith('duplicate-review')) return Response.json({ review });
    if (init.method === 'POST') { attempt = JSON.parse(String(init.body)); operationId = path.split('/').at(-1)!; throw Error('lost'); }
    if (status === 'absent') return Response.json({ operation: null });
    return Response.json({ operation: { ...receipt(operationId, attempt), copy: { ...receipt(operationId, attempt).copy, revision: 2 } } });
  });
  await controller.load(); await controller.confirm(); await controller.check(); expect(controller.view.phase).toBe('unknown'); expect(controller.view.operation).toBeNull();
  status = 'absent'; await controller.check(); expect(controller.view.phase).toBe('failed'); expect(controller.blocked).toBe(false); expect(controller.view.verified).toBe(false);
  await controller.load(); expect(controller.view.phase).toBe('failed'); expect(controller.view.verified).toBe(false);
  await controller.load(true); expect(controller.view.phase).toBe('review'); expect(controller.view.verified).toBe(true);
});

test('offline, unavailable storage, invalid title and lost actor cannot submit private proposals', async () => {
  let writes = 0; const storage = journal(); const { controller, state } = setup(async (_path, init) => { if (init.method === 'POST') writes++; return Response.json({ review }); }, storage);
  await controller.load(); controller.stageTitle(' '); await controller.confirm(); expect(controller.view.titleError).toContain('1–255');
  controller.stageTitle('Copy'); state.online = false; controller.contextChanged(); await controller.confirm(); expect(writes).toBe(0);
  state.online = true; await controller.load(true); storage.setItem = () => { throw Error('storage full'); }; await controller.confirm(); expect(writes).toBe(0); expect(controller.view.error).toContain('No copy was submitted');
  state.actor = null; controller.contextChanged(); expect(controller.view.accessDenied).toBe(true); expect(controller.view.title).toBe(''); expect(controller.view.review).toBeNull(); expect(state.lost).toBe(1);
});

test('definite HTTP rejection preserves input and permits explicit review; unreadable success remains unknown', async () => {
  for (const status of [409, 422, 500, 200]) {
    const { controller } = setup(async (path) => path.endsWith('duplicate-review') ? Response.json({ review }) : new Response('not JSON', { status }));
    await controller.load(); controller.stageTitle('Copy'); await controller.confirm(); expect(controller.view.title).toBe('Copy');
    expect(controller.view.phase).toBe(status === 409 ? 'stale' : status === 422 ? 'failed' : 'unknown');
  }
});

test('an already-expired deadline cannot invoke a transport or submit a POST', async () => {
  let calls = 0; const { controller } = setup(async () => { calls++; return Response.json({ review }); }, journal(), expire => { expire(); return () => {}; });
  await controller.load(); expect(calls).toBe(0); expect(controller.view.verified).toBe(false);
  let requests = 0, deadlines = 0;
  const copy = setup(async () => { requests++; return Response.json({ review }); }, journal(), expire => { if (++deadlines === 2) expire(); return () => {}; }).controller;
  await copy.load(); await copy.confirm(); expect(requests).toBe(1); expect(copy.view.phase).toBe('unknown');
});

test('malformed recovery cannot start another copy but permits closing its unavailable review', async () => {
  const storage = journal(); const first = setup(async () => Response.json({ review }), storage).controller;
  storage.data.set(first.storageKey, '{'); first.dispose(); let calls = 0;
  const resumed = setup(async () => { calls++; return Response.json({ review }); }, storage).controller;
  expect(resumed.view.review).toBeNull(); expect(resumed.blocked).toBe(false); await resumed.load(); await resumed.confirm(); expect(calls).toBe(0);
});

test('a temporary authority read failure pauses confirmation without losing the local title or source', async () => {
  let writes = 0; const { controller } = setup(async (_path, init) => { if (init.method === 'POST') writes++; return Response.json({ review }); });
  await controller.load(); controller.stageTitle('Retained proposal'); controller.invalidateReview('Authority could not be refreshed.');
  expect(controller.view.phase).toBe('failed'); expect(controller.view.title).toBe('Retained proposal'); expect(controller.view.review).toEqual(review);
  await controller.confirm(); expect(writes).toBe(0); await controller.load(true); expect(controller.view.verified).toBe(true); expect(controller.view.title).toBe('Retained proposal');
});
