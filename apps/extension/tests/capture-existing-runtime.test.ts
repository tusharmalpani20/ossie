import { captureStartProposal } from "../../portal/server/capture-start-validation";
import { existingCaptureFinishProposal } from "../../portal/server/capture-existing-validation";
import { expect, test } from 'bun:test';
import { CaptureController } from '../src/capture-controller';
import { CaptureStorage, validateCaptureRecord, type CaptureStorageAdapter } from '../src/capture-storage';
import { CaptureError, type CaptureTransport } from '../src/capture-transport';
import type { CaptureScope, CaptureRecord, ServerCaptureReceipt } from '../src/capture-types';
import type { CaptureDestination } from '@ossie/shared';
const id = (n: number) => '01M42KX1QWGDZ4426A3X' + String(n).padStart(6, '0');
const uuid = '3b749df4-2b8a-45b1-89e4-a11f9ce4e612';
function destination(kind: 'document' | 'demo'): Extract<CaptureDestination, { type: 'existing' }> {
 const base = { type: 'existing' as const, contentId: id(6), expectedGeneration: 2, expectedRevision: 17 };
 return kind === 'document' ? { ...base, kind, placement: { sectionId: id(7), previousBlockId: id(8), nextBlockId: id(9) } }
  : { ...base, kind, placement: { chapterId: id(7), previousScreenId: id(8), nextScreenId: id(9) } };
}
function fixture(kind: 'document' | 'demo') {
 let data: Record<string, unknown> = {};
 const adapter: CaptureStorageAdapter = { get: async () => structuredClone(data), set: async input => { data = { ...data, ...structuredClone(input) }; }, remove: async key => { delete data[key]; } };
 const storage = new CaptureStorage(adapter);
 const scope: CaptureScope = { instanceId: id(1), origin: 'http://localhost:4000', actorId: id(2), organizationId: id(3), projectId: id(4), kind,
  instanceLabel: 'Local', organizationName: 'Org', projectName: 'Project', destination: destination(kind) };
 const receipt: ServerCaptureReceipt = { id: id(5), instanceId: scope.instanceId, origin: scope.origin, organizationId: scope.organizationId,
  projectId: scope.projectId, kind, state: 'paused', revision: 3, confirmedCount: 1, startedAt: '2026-10-08T00:00:00Z', updatedAt: '2026-10-08T00:00:00Z',
  recoveryDeadline: '2027-01-01T00:00:00Z', contentId: null, finishedAt: null, destination: destination(kind) };
 const initial: CaptureRecord = { version: 1, scope, createOperationId: uuid, serverReceipt: receipt, localState: 'reviewing', pendingAction: null, finish: null, saved: null, error: null };
 const target = { ...destination(kind), expectedRevision: 22 };
 const review = { captureSessionId: receipt.id, captureRevision: receipt.revision, confirmedCount: 1, destination: target,
  review: { content: { id: id(6), projectId: id(4), kind, title: 'Original Draft', generation: 2, revision: 22 },
   gap: { kind, parent: { id: id(7), title: 'Parent', position: 1 }, position: 2,
    previous: { id: id(8), type: kind === 'document' ? 'step' : 'screen', title: 'Before', position: 1, ordinal: 1 },
    next: { id: id(9), type: kind === 'document' ? 'step' : 'screen', title: 'After', position: 2, ordinal: 2 } } } };
 const actions = [{ actionId: id(10), instruction: 'Open references', altText: 'References page' }];
 const calls: { scope: CaptureScope; path: string; body: unknown }[] = [], tabs: string[] = [];
 let respond: (path: string, body: unknown) => unknown | Promise<unknown> = path => path.endsWith('/destination-review') ? review : { captureSession: receipt };
 const transport = { json: async (s: CaptureScope, path: string, body?: unknown) => { calls.push({ scope: structuredClone(s), path, body: structuredClone(body) }); return structuredClone(await respond(path, body)); } } as unknown as CaptureTransport;
 const browser = { currentTab: async () => { tabs.push('tab'); return { id: 7, windowId: 9, url: 'https://example.test/', title: 'Example' }; },
  bindCapturePage: async () => { tabs.push('bind'); return { binding: { tabId: 7, windowId: 9, documentId: 'synthetic', nonce: 'nonce' }, snapshot: { href: 'https://example.test/', title: 'Example', viewport: { width: 800, height: 600 }, scroll: { x: 0, y: 0 } } }; },
  setCapturePageEnabled: async () => { tabs.push('enabled'); }, capturePagePixels: async () => { throw Error('No screenshot authorized'); } };
 const controller = new CaptureController(storage, transport, async () => { const { destination: _target, ...current } = scope; return current; }, browser);
 return { storage, adapter, controller, scope, receipt, initial, target, review, actions, calls, tabs, transport, browser,
  reply: (r: typeof respond) => { respond = r; } };
}
test('both kinds Start copy the explicit target before queued scope reads and send only the frozen descriptor', async () => {
 for (const kind of ['document', 'demo'] as const) {
  const f = fixture(kind), target = destination(kind), original = structuredClone(target);
  f.reply(() => ({ captureSession: { ...f.receipt, confirmedCount: 0, state: 'active' } }));
  const pending = f.controller.start(kind, target); target.expectedRevision = 999;
  const state = await pending;
  expect(f.calls).toHaveLength(1); expect(f.calls[0]!.body).toEqual({ operationId: (await f.storage.read())!.createOperationId, destination: original });
  expect(captureStartProposal(f.calls[0]!.body).destination).toEqual(original);
  expect(state?.scope.destination).toEqual(original); expect(f.tabs).toEqual(['tab', 'bind', 'enabled']);
  await f.controller.pause();
 }
});
test('existing Finish freezes fresh original fences/actions with no new title and preserves exact unknown bytes across restart', async () => {
 for (const kind of ['document', 'demo'] as const) {
  const f = fixture(kind); await f.storage.save(f.initial, null);
  f.reply(path => { if (path.endsWith('/destination-review')) return f.review; if (path.endsWith('/finish')) throw new CaptureError('Lost response'); return { captureSession: f.receipt }; });
  const proposal = { destination: structuredClone(f.target), actions: structuredClone(f.actions) };
  const pending = f.controller.finish(proposal).catch(error => error); proposal.destination.expectedRevision = 999; proposal.actions[0]!.instruction = 'Changed';
  expect(await pending).toBeInstanceOf(CaptureError);
  const saved = await f.storage.read(); expect(saved?.finish).not.toBeNull();
  const body = f.calls.find(call => call.path.endsWith('/finish'))!.body;
  expect(body).toEqual({ operationId: saved!.finish!.operationId, revision: 3, destination: f.target, actions: f.actions });
  expect(Object.keys(body as object).sort()).toEqual(['actions', 'destination', 'operationId', 'revision']);
  expect(existingCaptureFinishProposal(body, destination(kind))).toEqual(body);
  expect(await new CaptureStorage(f.adapter).read({ restart: true })).toEqual(saved);
  f.calls.length = 0;
  f.reply(path => path.includes('/finish-operations/') ? { content: { id: id(6), projectId: id(4), kind, title: 'Original Draft' } } : { captureSession: f.receipt });
  const restarted = new CaptureController(new CaptureStorage(f.adapter), f.transport, async () => { throw Error('Current selection must not replace original scope'); }, f.browser);
  expect((await restarted.checkFinish())?.saved?.id).toBe(id(6));
  expect(f.calls.map(call => call.path)).toEqual([`/api/extension/capture-sessions/${id(5)}/finish-operations/${saved!.finish!.operationId}`]);
  expect(f.calls[0]!.scope).toEqual(f.scope); expect(f.tabs).toEqual([]);
 }
});
test('fresh original destination mismatch refuses Finish before persisting or POSTing; caller must explicitly review again', async () => {
 for (const kind of ['document', 'demo'] as const) {
  const f = fixture(kind); await f.storage.save(f.initial, null);
  await expect(f.controller.finish({ destination: { ...f.target, expectedRevision: 21 }, actions: f.actions })).rejects.toThrow('changed');
  expect((await f.storage.read())?.finish).toBeNull(); expect(f.calls.some(call => call.path.endsWith('/finish'))).toBe(false);
  expect(() => validateCaptureRecord({ ...f.initial, localState: 'finalizing', finish: { operationId: uuid,
   proposal: { operationId: uuid, revision: 3, destination: { ...f.target, contentId: id(99) }, actions: f.actions } } })).toThrow();
 }
});
test('existing unknown exact absence returns to explicit Review without resending its POST', async () => {
 for (const kind of ['document', 'demo'] as const) {
  const f = fixture(kind), finish = { operationId: uuid, proposal: { operationId: uuid, revision: 3, destination: f.target, actions: f.actions } };
  await f.storage.save({ ...f.initial, localState: 'finalizing', finish }, null);
  f.reply(path => path.includes('/finish-operations/') ? { content: null } : { captureSession: f.receipt });
  expect((await f.controller.checkFinish())?.status).toBe('reviewing'); expect((await f.storage.read())?.finish).toBeNull();
  expect(f.calls).toHaveLength(2); expect(f.calls.every(call => call.body === undefined)).toBe(true);
  expect(f.calls[0]!.path).toContain(uuid); expect(f.tabs).toEqual([]);
 }
});
test('wrong saved Content and absent receipt for finished session retain existing exact recovery', async () => {
 for (const kind of ['document', 'demo'] as const) for (const mode of ['wrong-content', 'missing-finished'] as const) {
  const f = fixture(kind), finish = { operationId: uuid, proposal: { operationId: uuid, revision: 3, destination: f.target, actions: f.actions } };
  await f.storage.save({ ...f.initial, localState: 'finalizing', finish }, null);
  f.reply(path => path.includes('/finish-operations/') ? { content: mode === 'wrong-content' ? { id: id(99), projectId: id(4), kind, title: 'Wrong' } : null }
   : { captureSession: { ...f.receipt, state: 'finished', contentId: id(6), finishedAt: '2026-10-08T00:01:00Z' } });
  await expect(f.controller.checkFinish()).rejects.toThrow();
  expect((await f.storage.read())?.finish).toEqual(finish); expect(f.calls.every(call => call.body === undefined)).toBe(true);
 }
});
test('existing durable Finish accepts refreshed fences but rejects title fallback, changed original gap and mutation while unknown', async () => {
 for (const kind of ['document', 'demo'] as const) {
  const f = fixture(kind), proposal = { operationId: uuid, revision: 3, destination: { ...f.target, expectedGeneration: 3 }, actions: f.actions };
  const record: CaptureRecord = { ...f.initial, localState: 'finalizing', finish: { operationId: uuid, proposal } };
  await f.storage.save(record, null);
  expect((await f.storage.read({ restart: true }))?.finish).toEqual(record.finish);
  const changedGap = kind === 'document' ? { sectionId: id(7), previousBlockId: null, nextBlockId: id(9) }
   : { chapterId: id(7), previousScreenId: null, nextScreenId: id(9) };
  for (const bad of [{ ...proposal, title: 'New title' }, { ...proposal, destination: { ...proposal.destination, placement: changedGap } },
   { ...proposal, destination: { type: 'new', kind }, title: 'Fallback', summary: '' }])
   expect(() => validateCaptureRecord({ ...record, finish: { operationId: uuid, proposal: bad } })).toThrow();
  await expect(f.storage.save({ ...record, finish: { operationId: uuid, proposal: { ...proposal, destination: { ...proposal.destination, expectedRevision: 23 } } } }, uuid)).rejects.toThrow('original pending operation');
  expect((await f.storage.read())?.finish).toEqual(record.finish);
 }
});
