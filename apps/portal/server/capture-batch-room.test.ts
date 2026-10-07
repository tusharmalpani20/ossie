import { afterAll, beforeAll, expect, test } from 'bun:test';
import { createHash, randomBytes } from 'node:crypto';
import { mkdtemp, rm } from 'node:fs/promises';
import sharp from 'sharp';
import * as Y from 'yjs';
import { HocuspocusProvider, HocuspocusProviderWebsocket, WebSocketStatus } from '@hocuspocus/provider';
import { ActorDraftUndo, decodeDraft, type CaptureBatchProposal, type Draft } from '@ossie/shared';
import { createHttpFixture, type Client } from './http-test-fixture';
import { createCollaboration } from './collaboration';
import { authenticatedMutation, type Session } from './core';
import { startCaptureInTransaction } from './capture-start';
import { createApi } from './api';
import { api as clientApi, ApiError as ClientApiError } from '../src/api';
import { DraftCaptureBatchIntake } from '../src/draft-capture-batch-intake';
import { DraftCaptureBatchController } from '../src/draft-capture-batch-controller';
import { DraftSessionHistory } from '../src/draft-session-history';

let root: string, fixture: ReturnType<typeof createHttpFixture>;
let service: Awaited<ReturnType<typeof createCollaboration>>, server: ReturnType<typeof Bun.serve>;
const Socket = WebSocket as unknown as new (url: string, options: { headers: Record<string, string> }) => WebSocket;
async function openService() {
  service = await createCollaboration(fixture.db, fixture.origin, { storageRoot: root });
  const api = createApi(fixture.db, fixture.origin, { storageRoot: root }, service);
  server = Bun.serve({ hostname: '127.0.0.1', port: 0, websocket: service.adapter.websocket,
    fetch(req, listener) {
      return new URL(req.url).pathname.startsWith('/api/collaboration/')
        ? service.adapter.handleUpgrade(req, listener) : api(req);
    } });
}
beforeAll(async () => {
  root = await mkdtemp('/tmp/ossie-capture-room-088-');
  fixture = createHttpFixture({ storageRoot: root }, { schemaPrefix: 'ossie_capture_room' });
  await fixture.setup(); await openService();
});
afterAll(async () => {
  await service?.close(); server?.stop(true); await fixture?.teardown();
  if (root) await rm(root, { recursive: true, force: true });
  console.info('Closed capture room fixture:', JSON.stringify({ schema: fixture?.schema, storageRoot: root }));
});
async function waitFor(check: () => boolean, label: string) {
  const until = Date.now() + 5000;
  while (Date.now() < until) { if (check()) return; await Bun.sleep(10); }
  throw new Error(`Timed out: ${label}`);
}
function connect(client: Client, id: string) {
  let disposing = false, prematureCloses = 0;
  const closed = () => { if (!disposing) prematureCloses++; };
  class AuthSocket extends Socket {
    constructor(url: string) { super(url, { headers: { cookie: client.cookie, origin: fixture.origin } }); }
  }
  const websocket = new HocuspocusProviderWebsocket({ url: `${server.url.origin.replace('http:', 'ws:')}/api/collaboration/${id}/1`,
    WebSocketPolyfill: AuthSocket, maxAttempts: 1, delay: 10, minDelay: 10, jitter: false, onClose: closed });
  const doc = new Y.Doc(), notices: { payload: unknown; unitCount: number }[] = [];
  const provider = new HocuspocusProvider({ websocketProvider: websocket, name: `draft:${id}:1`, document: doc, token: '', flushDelay: false, onClose: closed,
    onStateless({ payload }) { notices.push({ payload: JSON.parse(payload), unitCount: units(canonical(doc)).length }); } });
  provider.attach();
  return { doc, provider, notices, async ready() { await waitFor(() => provider.isSynced && !provider.hasUnsyncedChanges, 'authenticated room sync'); },
    assertConnected() {
      expect(websocket.status).toBe(WebSocketStatus.Connected); expect(provider.isSynced).toBe(true);
      expect(provider.isAuthenticated).toBe(true); expect(provider.hasUnsyncedChanges).toBe(false); expect(prematureCloses).toBe(0);
    },
    async close() {
      disposing = true;
      console.info('Intentional capture test provider disposal:', JSON.stringify({ contentId: id, clientId: doc.clientID }));
      provider.destroy(); websocket.destroy(); doc.destroy(); await Bun.sleep(20);
    } };
}
const digest = (value: string) => createHash('sha256').update(value).digest('hex');
async function extension(path: string, credential: string, body?: object) {
  const response = await fetch(`${fixture.origin}/api/extension${path}`, { method: body ? 'POST' : 'GET',
    headers: { Authorization: `Bearer ${credential}`, ...(body ? { 'Content-Type': 'application/json' } : {}) },
    ...(body ? { body: JSON.stringify(body) } : {}) });
  return { status: response.status, data: await response.json() };
}
async function upload(sessionId: string, credential: string, count: number) {
  const actions: { actionId: string; instruction: string; altText: string }[] = [];
  for (let index = 0; index < count; index++) {
    const bytes = await sharp({ create: { width: 32 + index, height: 24 + index, channels: 4, background: index ? 'orange' : 'purple' } }).png().toBuffer();
    const form = new FormData();
    form.set('screenshot', new File([bytes], 'synthetic.png', { type: 'image/png' }));
    form.set('metadata', JSON.stringify({ instruction: `Synthetic step ${index + 1}`, pageTitle: 'Synthetic page',
      sourceUrl: 'https://example.test/workflow', viewport: { width: 800, height: 600 }, click: { x: .25, y: .75 },
      target: { tag: 'button', role: 'button' }, capturedAt: new Date().toISOString() }));
    const response = await fetch(`${fixture.origin}/api/extension/capture-sessions/${sessionId}/actions/${crypto.randomUUID()}`,
      { method: 'POST', headers: { Authorization: `Bearer ${credential}` }, body: form });
    expect(response.status).toBe(201);
    const saved = await response.json();
    actions.push({ actionId: saved.action.id, instruction: `Reviewed step ${index + 1}`, altText: `Screenshot ${index + 1}` });
  }
  const current = await extension(`/capture-sessions/${sessionId}`, credential);
  expect(current.status).toBe(200);
  return { revision: current.data.captureSession.revision as number, actions };
}
async function auth(userId: string, kind: 'portal' | 'extension') {
  return (await fixture.db`SELECT s.id::text,s.user_id::text,s.active_organization_id::text,u.name,u.email
    FROM sessions s JOIN users u ON u.id=s.user_id WHERE s.user_id=${userId} AND s.kind=${kind}`)[0] as Session;
}
async function setup(kind: 'document' | 'demo', suffix: string) {
  const label = `capture-room-${kind}-${suffix}`, actor = await fixture.signup(label), org = await fixture.organization(actor.client, label);
  const project = await fixture.request(`/api/organizations/${org}/projects`, actor.client, { name: label, slug: label });
  expect(project.status).toBe(201); const projectId = project.data.project.id as string;
  const peer = await fixture.signup(`${label}-peer`);
  await fixture.db`INSERT INTO organization_memberships(organization_id,user_id,role) VALUES(${org},${peer.userId},'member')`;
  expect((await fixture.request(`/api/projects/${projectId}/members`, actor.client, { userId: peer.userId })).status).toBe(200);
  const credential = randomBytes(32).toString('base64url'), verifier = randomBytes(32).toString('base64url'), code = randomBytes(32).toString('base64url');
  const instanceId = (await fixture.request('/.well-known/ossie')).data.instance.id as string;
  expect((await fixture.request('/api/extension/authorizations', actor.client, { instanceId, operationId: crypto.randomUUID(), code,
    codeChallenge: createHash('sha256').update(verifier).digest('base64url'), credentialDigest: digest(credential) })).status).toBe(201);
  expect((await extension('/session/exchange', credential, { instanceId, code, codeVerifier: verifier, credential })).status).toBe(201);
  const original = await extension(`/projects/${projectId}/capture-sessions`, credential, { operationId: crypto.randomUUID(), kind });
  expect(original.status).toBe(201); const originalId = original.data.captureSession.id as string;
  const originalActions = await upload(originalId, credential, 1);
  const created = await extension(`/capture-sessions/${originalId}/finish`, credential, { operationId: crypto.randomUUID(), ...originalActions,
    destination: { type: 'new', kind }, title: `Original ${kind}`, summary: 'Retained original summary' });
  expect(created.status).toBe(201); const id = created.data.content.id as string;
  const detail = await fixture.request(`/api/contents/${id}`, actor.client); expect(detail.status).toBe(200);
  const draft = detail.data.draft as Draft;
  const destination = draft.kind === 'document'
    ? { type: 'existing' as const, kind: 'document' as const, contentId: id, expectedGeneration: 1, expectedRevision: 1,
      placement: { sectionId: draft.sections[0]!.id, previousBlockId: draft.sections[0]!.blocks[0]!.id, nextBlockId: null } }
    : { type: 'existing' as const, kind: 'demo' as const, contentId: id, expectedGeneration: 1, expectedRevision: 1,
      placement: { chapterId: draft.chapters[0]!.id, previousScreenId: draft.chapters[0]!.screens[0]!.id, nextScreenId: null } };
  const extensionAuth = await auth(actor.userId, 'extension'), portalAuth = await auth(actor.userId, 'portal');
  // Existing Start is deliberately tested at its prepared production command, while HTTP admission remains gated.
  const started = await authenticatedMutation(fixture.db, extensionAuth, tx => startCaptureInTransaction(tx, extensionAuth,
    { projectId, instanceId, origin: fixture.origin }, { operationId: crypto.randomUUID(), destination }, new AbortController().signal));
  const sessionId = started.captureSession.id as string, actions = await upload(sessionId, credential, 2);
  const proposal = { operationId: crypto.randomUUID(), ...actions, destination };
  return { actor, peer, id, projectId, draft, extensionAuth, portalAuth, proposal, scope: { sessionId, instanceId, origin: fixture.origin } };
}
function canonical(doc: Y.Doc) { return decodeDraft(Y.encodeStateAsUpdate(doc)); }
function units(draft: Draft) { return draft.kind === 'document' ? draft.sections.flatMap(section => section.blocks)
  : draft.chapters.flatMap(chapter => chapter.screens); }
async function durable(id: string) {
  const rows = await fixture.db`SELECT c.revision,d.encoded_state FROM contents c JOIN content_drafts d ON d.content_id=c.id WHERE c.id=${id}`;
  return { revision: rows[0].revision as number, state: new Uint8Array(rows[0].encoded_state) };
}
async function counts(id: string) {
  return { history: (await fixture.db`SELECT id FROM content_history WHERE content_id=${id}`).length,
    audit: (await fixture.db`SELECT id FROM audit_events WHERE target_id=${id}`).length,
    receipts: (await fixture.db`SELECT operation_id FROM capture_batch_operations WHERE content_id=${id}`).length };
}
function inverse(sourceOperationId: string, expectedOperationId: string, action: 'remove' | 'restore'): CaptureBatchProposal {
  return { generation: 1, sourceOperationId, expectedOperationId, action };
}
async function batchHttp(path: string, client: Client, body?: CaptureBatchProposal) {
  const response = await fetch(new URL(path, server.url), {
    method: body ? 'POST' : 'GET', headers: { cookie: client.cookie,
      ...(body ? { Origin: fixture.origin, 'Content-Type': 'application/json' } : {}) },
    ...(body ? { body: JSON.stringify(body) } : {}),
  });
  expect(response.headers.get('cache-control')).toBe('no-store, private');
  expect(response.status).toBe(200);
  return response.json();
}

for (const kind of ['document', 'demo'] as const) test(`${kind}: loaded room atomically delivers capture batch and guarded Undo/Redo to both authenticated peers`, async () => {
  const s = await setup(kind, 'loaded'), a = connect(s.actor.client, s.id), b = connect(s.peer.client, s.id), otherTab = connect(s.actor.client, s.id);
  try {
    await a.ready(); await b.ready(); await otherTab.ready();
    const finished = await service.finishExistingCapture(s.extensionAuth, s.scope, s.proposal, new AbortController().signal);
    expect(finished.content.id).toBe(s.id); expect(finished.content.revision).toBe(2); expect(finished.recovered).toBe(false);
    await waitFor(() => units(canonical(a.doc)).length === 3 && units(canonical(b.doc)).length === 3, 'both peers receive capture Finish');
    await waitFor(() => a.notices.length === 1 && otherTab.notices.length === 1, 'only inserting actor receives batch notices');
    expect(a.notices).toEqual([{ payload: { type: 'capture-batch-committed', contentId: s.id, generation: 1,
      operationId: s.proposal.operationId, revision: 2 }, unitCount: 3 }]);
    expect(otherTab.notices).toEqual(a.notices); expect(b.notices).toEqual([]);
    expect(canonical(a.doc)).toEqual(canonical(b.doc)); expect(units(canonical(a.doc))[0]).toEqual(units(s.draft)[0]);
    expect(decodeDraft((await durable(s.id)).state)).toEqual(canonical(a.doc));
    expect((await fixture.db`SELECT batch_source FROM capture_finish_operations WHERE actor_id=${s.actor.userId} AND operation_id=${s.proposal.operationId}`)[0].batch_source).toEqual(finished.batchSource);
    const receiptPins = await counts(s.id), receiptState = (await durable(s.id)).state;
    const ownBatch = await batchHttp(`/api/contents/${s.id}/capture-batches/${s.proposal.operationId}?generation=1`, s.actor.client);
    expect(ownBatch.batchSource).toEqual(finished.batchSource);
    expect(decodeDraft(Buffer.from(ownBatch.stateBase64, 'base64'))).toEqual(canonical(a.doc));
    expect((await batchHttp(`/api/contents/${s.id}/capture-batches/${s.proposal.operationId}?generation=1`, s.peer.client)).batchSource).toBeNull();
    expect((await service.readCaptureBatchSource(s.portalAuth, s.id, 1, crypto.randomUUID())).batchSource).toBeNull();
    await expect(service.readCaptureBatchSource(s.portalAuth, s.id, 2, s.proposal.operationId)).rejects.toMatchObject({ status: 409 });
    await expect(service.readCaptureBatchSource(s.portalAuth, 'invalid', 1, s.proposal.operationId)).rejects.toMatchObject({ status: 404 });
    await expect(service.readCaptureBatchSource(s.portalAuth, s.id, 0, s.proposal.operationId)).rejects.toMatchObject({ status: 422 });
    await expect(service.readCaptureBatchSource(s.portalAuth, s.id, 1, 'invalid')).rejects.toMatchObject({ status: 422 });
    expect(await counts(s.id)).toEqual(receiptPins); expect((await durable(s.id)).state).toEqual(receiptState);
    const rootMap = a.doc.getMap('draft'), records = rootMap.get(kind === 'document' ? 'blocks' : 'screens') as Y.Map<Y.Map<unknown>>;
    const retained = finished.batchSource.insertedIds.map(id => records.get(id)!);
    const keys = kind === 'document' ? ['title', 'body', 'annotations'] : ['title', 'overlayOrder'];
    const nested = retained.map(record => keys.map(key => record.get(key)));
    const guides = rootMap.get('overlays') as Y.Map<Y.Map<unknown>> | undefined;
    const guideRecords = finished.batchSource.insertedGuideIds.map(id => guides!.get(id)!);
    const guideKeys = ['title', 'body', 'point', 'destination'];
    const guideParts = guideRecords.map(guide => guideKeys.map(key => guide.get(key)));
    b.doc.transact(() => (b.doc.getMap('draft').get('summary') as Y.Text).insert(0, 'Peer preserved. '));
    await waitFor(() => !b.provider.hasUnsyncedChanges && canonical(a.doc).summary.startsWith('Peer preserved. '), 'peer prose settles before batch inverse');
    const before = await counts(s.id);
    const undoId = crypto.randomUUID(), undoProposal = inverse(s.proposal.operationId, s.proposal.operationId, 'remove');
    const undone = await batchHttp(`/api/contents/${s.id}/capture-batch-operations/${undoId}`, s.actor.client, undoProposal);
    expect(undone.operation.action).toBe('remove'); expect(undone.content.revision).toBe(4);
    await waitFor(() => units(canonical(a.doc)).length === 1 && units(canonical(b.doc)).length === 1, 'both peers receive batch Undo');
    const redoId = crypto.randomUUID(), redoProposal = inverse(s.proposal.operationId, undoId, 'restore');
    const redone = await service.changeCaptureBatchOperation(s.portalAuth, s.id, redoId, redoProposal);
    expect(redone.content.revision).toBe(5);
    await waitFor(() => units(canonical(a.doc)).length === 3 && units(canonical(b.doc)).length === 3, 'both peers receive batch Redo');
    expect(units(canonical(a.doc)).slice(1).map(unit => unit.id)).toEqual(finished.batchSource.insertedIds);
    retained.forEach((record, index) => {
      expect(records.get(finished.batchSource.insertedIds[index]!)).toBe(record);
      keys.forEach((key, part) => expect(record.get(key)).toBe(nested[index]![part]));
    });
    guideRecords.forEach((guide, index) => {
      expect(guides!.get(finished.batchSource.insertedGuideIds[index]!)).toBe(guide);
      guideKeys.forEach((key, part) => expect(guide.get(key)).toBe(guideParts[index]![part]));
    });
    expect(canonical(a.doc).summary).toBe(`Peer preserved. ${s.draft.summary}`);
    expect(canonical(b.doc)).toEqual(canonical(a.doc));
    expect(await counts(s.id)).toEqual({ history: before.history + 2, audit: before.audit + 2, receipts: before.receipts + 2 });
    let incoming = 0; const observed = () => { incoming++; }; a.doc.on('update', observed); b.doc.on('update', observed);
    const pins = await counts(s.id), bytes = (await durable(s.id)).state;
    expect((await service.changeCaptureBatchOperation(s.portalAuth, s.id, redoId, redoProposal)).recovered).toBe(true);
    expect((await service.finishExistingCapture(s.extensionAuth, s.scope, s.proposal, new AbortController().signal)).recovered).toBe(true);
    expect((await batchHttp(`/api/contents/${s.id}/capture-batch-operations/${redoId}?generation=1`, s.actor.client)).operation).toEqual(redone.operation);
    await Bun.sleep(60); expect(incoming).toBe(0); expect(await counts(s.id)).toEqual(pins); expect((await durable(s.id)).state).toEqual(bytes);
    a.doc.off('update', observed); b.doc.off('update', observed);
    const peerAuth = await auth(s.peer.userId, 'portal');
    expect((await service.readCaptureBatchOperation(peerAuth, s.id, 1, redoId)).operation).toBeNull();
    await expect(service.changeCaptureBatchOperation(peerAuth, s.id, crypto.randomUUID(), inverse(s.proposal.operationId, redoId, 'remove'))).rejects.toMatchObject({ status: 409 });
    expect(a.notices.length).toBe(1); expect(otherTab.notices.length).toBe(1); expect(b.notices).toEqual([]);
    a.assertConnected(); b.assertConnected(); otherTab.assertConnected();
  } finally { await a.close(); await b.close(); await otherTab.close(); }
}, 20000);

for (const kind of ['document', 'demo'] as const) test(`${kind}: cold Finish loads later, new inverse requires a room, and exact inverse survives room loss`, async () => {
  const s = await setup(kind, 'cold');
  let release!: () => void, entered!: () => void;
  const admitted = new Promise<void>(resolve => { entered = resolve; });
  const hold = service.moveRequest(s.portalAuth, s.id, async () => {
    entered(); await new Promise<void>(resolve => { release = resolve; });
  });
  await admitted;
  const body = structuredClone(s.proposal), scope = { ...s.scope };
  const pending = service.finishExistingCapture(s.extensionAuth, scope, body, new AbortController().signal);
  // Callers can mutate their own objects while the original room tail is occupied.
  // Such mutation must never retarget the already admitted command or private review.
  scope.sessionId = s.id; scope.origin = 'https://different.example.test';
  body.destination.contentId = s.peer.userId; body.actions[0]!.instruction = 'Changed after admission';
  release(); await hold;
  const finished = await pending;
  expect(finished.content.revision).toBe(2);
  expect(finished.content.id).toBe(s.id); expect(finished.batchSource.captureSessionId).toBe(s.scope.sessionId);
  expect(finished.batchSource.units[0]!.title).toBe(s.proposal.actions[0]!.instruction);
  const undoId = crypto.randomUUID(), proposal = inverse(s.proposal.operationId, s.proposal.operationId, 'remove'), before = await counts(s.id);
  await expect(service.changeCaptureBatchOperation(s.portalAuth, s.id, undoId, proposal)).rejects.toMatchObject({ status: 503 });
  expect(await counts(s.id)).toEqual(before);
  const a = connect(s.actor.client, s.id);
  let saved;
  try {
    await a.ready(); expect(units(canonical(a.doc))).toHaveLength(3); expect(a.notices).toEqual([]);
    saved = await service.changeCaptureBatchOperation(s.portalAuth, s.id, undoId, proposal);
    await waitFor(() => units(canonical(a.doc)).length === 1, 'loaded room receives cold batch Undo');
    expect(a.notices).toEqual([]); a.assertConnected();
  } finally { await a.close(); }
  // Only this test suite's newly owned service is replaced. SQL/schema and media remain the same.
  await service.close(); server.stop(true); await openService();
  const pins = await counts(s.id), state = (await durable(s.id)).state;
  const replayed = await service.changeCaptureBatchOperation(s.portalAuth, s.id, undoId, proposal);
  expect(replayed.recovered).toBe(true); expect(replayed.operation).toEqual(saved!.operation);
  expect(await counts(s.id)).toEqual(pins); expect((await durable(s.id)).state).toEqual(state);
  const b = connect(s.peer.client, s.id);
  try { await b.ready(); expect(b.notices).toEqual([]); expect(units(canonical(b.doc))).toHaveLength(1); expect(units(canonical(b.doc))[0]).toEqual(units(s.draft)[0]); b.assertConnected(); }
  finally { await b.close(); }
}, 20000);

// Compose the actual browser-facing intake, chronology and controller with HTTP,
// SQL and two live providers. This is transport acceptance, not a rendered UI test.
for (const kind of ['document', 'demo'] as const) test(`${kind}: actor intake reserves before a held private GET and whole-batch history recovers a lost committed response without repost`, async () => {
  const s = await setup(kind, 'client'), a = connect(s.actor.client, s.id), b = connect(s.peer.client, s.id);
  let actor: ActorDraftUndo | undefined, history: DraftSessionHistory | undefined;
  let intake: DraftCaptureBatchIntake | undefined, controller: DraftCaptureBatchController | undefined;
  let releaseSource!: () => void;
  const heldSource = new Promise<void>(resolve => { releaseSource = resolve; });
  let sourceReads = 0, inversePosts = 0, inverseChecks = 0, authorityCalls = 0, loseResponse = false;
  let onNotice: ((data: { payload: string }) => void) | undefined;
  try {
    await a.ready(); await b.ready();
    actor = new ActorDraftUndo(a.doc); history = new DraftSessionHistory(actor, () => {});
    const request: typeof clientApi = async <T>(path: string, body?: unknown): Promise<T> => {
      const sourceRead = path.includes('/capture-batches/');
      if (sourceRead) sourceReads++;
      const inverseRequest = path.includes('/capture-batch-operations/');
      if (inverseRequest) { if (body === undefined) inverseChecks++; else inversePosts++; }
      const response = await fetch(new URL(path, server.url), {
        method: body === undefined ? 'GET' : 'POST', headers: { cookie: s.actor.client.cookie,
          ...(body === undefined ? {} : { Origin: fixture.origin, 'Content-Type': 'application/json' }) },
        ...(body === undefined ? {} : { body: JSON.stringify(body) }),
      });
      const data = await response.json();
      if (!response.ok) throw new ClientApiError(data.error, response.status, data.fields, data);
      if (sourceRead) await heldSource;
      if (inverseRequest && body !== undefined && loseResponse) {
        loseResponse = false; throw new ClientApiError('Synthetic response loss after committed batch inverse.');
      }
      return data as T;
    };
    const flush = async () => {
      a.provider.flushPendingUpdates();
      await waitFor(() => a.provider.isSynced && !a.provider.hasUnsyncedChanges, 'native actor update saved before inverse');
    };
    const authority = async () => { authorityCalls++; };
    intake = new DraftCaptureBatchIntake({ actorId: s.actor.userId, contentId: s.id, projectId: s.projectId,
      kind, generation: 1, baselineRevision: 1 }, history, () => {}, () => true, request, () => {}, authority,
      id => history!.undo.some(entry => entry.type === 'captureBatch' && entry.batch.notice.operationId === id && entry.batch.source === null));
    controller = new DraftCaptureBatchController(s.id, 1, a.doc, a.provider, () => {}, authority,
      () => a.provider.isSynced && !a.provider.hasUnsyncedChanges, flush, request);
    onNotice = ({ payload }) => intake!.notify(JSON.parse(payload));
    a.provider.on('stateless', onNotice);
    const finished = await service.finishExistingCapture(s.extensionAuth, s.scope, s.proposal, new AbortController().signal);
    await waitFor(() => sourceReads === 1 && history!.undo.length === 1, 'notification synchronously reserves whole batch before source response');
    expect(history.undo.map(entry => entry.type)).toEqual(['captureBatch']);
    const entry = history.undo[0]!;
    if (entry.type !== 'captureBatch') throw Error('Expected batch history');
    expect(entry.batch.source).toBeNull(); expect(intake.view.pending).toBe(true);
    actor.edit({ type: 'draft', field: 'summary' }, 'Native summary after capture'); actor.stopCapturing();
    expect(history.undo.map(entry => entry.type)).toEqual(['captureBatch', 'native']);
    await flush();
    await waitFor(() => canonical(b.doc).summary === 'Native summary after capture', 'peer receives native action after reservation');
    releaseSource();
    await waitFor(() => !intake!.view.pending && entry.batch.source !== null, 'private actor receipt fills original chronology position');
    expect(intake.view.unknown).toBe(false); expect(entry.batch.source).toEqual(finished.batchSource);
    expect(history.undo.map(entry => entry.type)).toEqual(['captureBatch', 'native']);
    expect(canonical(a.doc).summary).toBe('Native summary after capture'); expect(sourceReads).toBe(1);
    const records = a.doc.getMap('draft').get(kind === 'document' ? 'blocks' : 'screens') as Y.Map<Y.Map<unknown>>;
    const retained = finished.batchSource.insertedIds.map(id => records.get(id)!);
    const keys = kind === 'document' ? ['title', 'body', 'annotations'] : ['title', 'overlayOrder'];
    const nested = retained.map(record => keys.map(key => record.get(key)));
    const overlays = a.doc.getMap('draft').get('overlays') as Y.Map<Y.Map<unknown>>;
    const guides = finished.batchSource.insertedGuideIds.map(id => overlays.get(id)!);
    const guideKeys = ['title', 'body', 'point', 'destination'];
    const guideParts = guides.map(guide => guideKeys.map(key => guide.get(key)));
    const run = (direction: 'undo' | 'redo') => {
      const args: Parameters<DraftSessionHistory['run']> = [direction, async () => { throw Error('Unexpected move history'); }];
      args[28] = (source, action, latest) => controller!.inverse(source, action, latest);
      return history!.run(...args);
    };
    await run('undo'); await flush();
    await waitFor(() => canonical(b.doc).summary === s.draft.summary, 'native Undo reaches peer before batch Undo');
    expect(inversePosts).toBe(0); expect(units(canonical(a.doc))).toHaveLength(3);
    const before = await counts(s.id);
    loseResponse = true;
    const pendingUndo = run('undo');
    await waitFor(() => controller!.view.unknown, 'lost committed inverse remains unknown');
    expect(history.busy).toBe(true); expect(inversePosts).toBe(1); expect(inverseChecks).toBe(0);
    await waitFor(() => units(canonical(a.doc)).length === 1 && units(canonical(b.doc)).length === 1, 'committed unknown whole-batch Undo reaches both peers');
    expect(await counts(s.id)).toEqual({ history: before.history + 1, audit: before.audit + 1, receipts: before.receipts + 1 });
    await controller.check(); await pendingUndo;
    expect(history.busy).toBe(false); expect(controller.view.unknown).toBe(false);
    expect(inversePosts).toBe(1); expect(inverseChecks).toBe(1); expect(history.undo).toHaveLength(0);
    expect(history.redo.map(value => value.type)).toEqual(['native', 'captureBatch']);
    await run('redo');
    await waitFor(() => units(canonical(a.doc)).length === 3 && units(canonical(b.doc)).length === 3, 'whole-batch Redo reaches both peers');
    expect(inversePosts).toBe(2); expect(inverseChecks).toBe(1);
    await run('redo'); await flush();
    await waitFor(() => canonical(b.doc).summary === 'Native summary after capture', 'native Redo follows whole-batch Redo');
    expect(history.undo.map(value => value.type)).toEqual(['captureBatch', 'native']);
    expect(inversePosts).toBe(2); expect(inverseChecks).toBe(1); expect(authorityCalls).toBe(0);
    retained.forEach((record, index) => {
      expect(records.get(finished.batchSource.insertedIds[index]!)).toBe(record);
      keys.forEach((key, part) => expect(record.get(key)).toBe(nested[index]![part]));
    });
    guides.forEach((guide, index) => {
      expect(overlays.get(finished.batchSource.insertedGuideIds[index]!)).toBe(guide);
      guideKeys.forEach((key, part) => expect(guide.get(key)).toBe(guideParts[index]![part]));
    });
    expect(canonical(a.doc)).toEqual(canonical(b.doc)); expect(decodeDraft((await durable(s.id)).state)).toEqual(canonical(a.doc));
    expect(await counts(s.id)).toEqual({ history: before.history + 3, audit: before.audit + 3, receipts: before.receipts + 2 });
    a.assertConnected(); b.assertConnected();
  } finally {
    releaseSource();
    if (onNotice) a.provider.off('stateless', onNotice);
    intake?.destroy(); controller?.destroy(); history?.destroy(); actor?.destroy();
    await a.close(); await b.close();
  }
}, 20000);
