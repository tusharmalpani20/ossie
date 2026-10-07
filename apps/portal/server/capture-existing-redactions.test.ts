import { afterAll, beforeAll, expect, test } from 'bun:test';
import { createHash, randomBytes } from 'node:crypto';
import { mkdtemp, rm } from 'node:fs/promises';
import sharp from 'sharp';
import * as Y from 'yjs';
import { HocuspocusProvider, HocuspocusProviderWebsocket, WebSocketStatus } from '@hocuspocus/provider';
import { decodeDraft, type Draft, type CaptureDestination } from '@ossie/shared';
import { createHttpFixture, type Client } from './http-test-fixture';
import { createCollaboration } from './collaboration';
import { createApi } from './api';
import { readMediaFile } from './media-storage';

// Real HTTP, PostgreSQL and authenticated loaded-room acceptance. Synthetic PNGs
// are test input; no browser capture authority or mounted editor is claimed.
// Run: bun --env-file=.env.local test apps/portal/server/capture-existing-redactions.test.ts
let root: string, fixture: ReturnType<typeof createHttpFixture>;
let service: Awaited<ReturnType<typeof createCollaboration>>, server: ReturnType<typeof Bun.serve>;
beforeAll(async () => {
  root = await mkdtemp('/tmp/ossie-existing-redactions-111-');
  fixture = createHttpFixture({ storageRoot: root }, { schemaPrefix: 'ossie_existing_redact' });
  await fixture.setup(); service = await createCollaboration(fixture.db, fixture.origin, { storageRoot: root });
  const api = createApi(fixture.db, fixture.origin, { storageRoot: root }, service);
  server = Bun.serve({ hostname: '127.0.0.1', port: 0, websocket: service.adapter.websocket,
    fetch(req, listener) { return new URL(req.url).pathname.startsWith('/api/collaboration/') ? service.adapter.handleUpgrade(req, listener) : api(req); } });
});
afterAll(async () => {
  try { await service?.close(); } finally {
    server?.stop(true);
    try { await fixture?.teardown(); } finally { if (root) await rm(root, { recursive: true, force: true }); }
  }
  console.info('Closed existing redaction fixture:', JSON.stringify({ schema: fixture?.schema, storageRoot: root }));
});
async function request(path: string, client: Client, body?: object) {
  const response = await fetch(new URL(path, server.url), { method: body ? 'POST' : 'GET',
    headers: { cookie: client.cookie, ...(body ? { Origin: fixture.origin, 'Content-Type': 'application/json' } : {}) },
    ...(body ? { body: JSON.stringify(body) } : {}) });
  return { status: response.status, data: await response.json() };
}
async function extension(path: string, credential: string, body?: object) {
  const response = await fetch(`${server.url.origin}/api/extension${path}`, { method: body ? 'POST' : 'GET',
    headers: { Authorization: `Bearer ${credential}`, ...(body ? { 'Content-Type': 'application/json' } : {}) },
    ...(body ? { body: JSON.stringify(body) } : {}) });
  return { status: response.status, data: await response.json() };
}
async function login(client: Client) {
  const credential = randomBytes(32).toString('base64url'), verifier = randomBytes(32).toString('base64url'), code = randomBytes(32).toString('base64url');
  const instanceId = (await fixture.request('/.well-known/ossie')).data.instance.id;
  expect((await fixture.request('/api/extension/authorizations', client, { instanceId, operationId: crypto.randomUUID(), code,
    codeChallenge: createHash('sha256').update(verifier).digest('base64url'), credentialDigest: createHash('sha256').update(credential).digest('hex') })).status).toBe(201);
  expect((await extension('/session/exchange', credential, { instanceId, code, codeVerifier: verifier, credential })).status).toBe(201);
  return credential;
}
async function upload(sessionId: string, credential: string, color: string) {
  const bytes = await sharp({ create: { width: 16, height: 12, channels: 4, background: color } }).png().toBuffer();
  const form = new FormData(); form.set('screenshot', new File([new Uint8Array(bytes)], 'synthetic.png', { type: 'image/png' }));
  form.set('metadata', JSON.stringify({ instruction: 'Synthetic original', pageTitle: 'Synthetic', sourceUrl: 'https://example.test/private',
    viewport: { width: 800, height: 600 }, click: { x: .25, y: .75 }, target: { tag: 'button', role: 'button' }, capturedAt: new Date().toISOString() }));
  const response = await fetch(`${server.url.origin}/api/extension/capture-sessions/${sessionId}/actions/${crypto.randomUUID()}`, { method: 'POST', headers: { Authorization: `Bearer ${credential}` }, body: form });
  expect(response.status).toBe(201); return { ...await response.json(), bytes };
}
function units(draft: Draft) { return draft.kind === 'document' ? draft.sections.flatMap(section => section.blocks) : draft.chapters.flatMap(chapter => chapter.screens); }
function canonical(doc: Y.Doc) { return decodeDraft(Y.encodeStateAsUpdate(doc)); }
async function waitFor(check: () => boolean, label: string) {
  const until = Date.now() + 5000; while (Date.now() < until) { if (check()) return; await Bun.sleep(10); }
  throw new Error(`Timed out: ${label}`);
}
function connect(client: Client, id: string) {
  let disposing = false, prematureCloses = 0;
  const Socket = WebSocket as unknown as new (url: string, options: { headers: Record<string, string> }) => WebSocket;
  class AuthSocket extends Socket { constructor(url: string) { super(url, { headers: { cookie: client.cookie, origin: fixture.origin } }); } }
  const closed = () => { if (!disposing) prematureCloses++; };
  const websocket = new HocuspocusProviderWebsocket({ url: `${server.url.origin.replace('http:', 'ws:')}/api/collaboration/${id}/1`,
    WebSocketPolyfill: AuthSocket, maxAttempts: 1, delay: 10, minDelay: 10, jitter: false, onClose: closed });
  const doc = new Y.Doc(), notices: unknown[] = [];
  const provider = new HocuspocusProvider({ websocketProvider: websocket, name: `draft:${id}:1`, document: doc, token: '', flushDelay: false,
    onClose: closed, onStateless({ payload }) { notices.push(JSON.parse(payload)); } }); provider.attach();
  return { doc, provider, notices, async ready() { await waitFor(() => provider.isSynced && !provider.hasUnsyncedChanges, 'room sync'); },
    assertConnected() { expect(websocket.status).toBe(WebSocketStatus.Connected); expect(provider.isAuthenticated).toBe(true); expect(provider.hasUnsyncedChanges).toBe(false); expect(prematureCloses).toBe(0); },
    async close() { disposing = true; provider.destroy(); websocket.destroy(); doc.destroy(); await Bun.sleep(20); } };
}
async function pins(contentId: string, projectId: string) {
  return { history: await fixture.db`SELECT id,revision,encoded_state FROM content_history WHERE content_id=${contentId} ORDER BY revision`,
    audit: await fixture.db`SELECT id,operation FROM audit_events WHERE project_id=${projectId} ORDER BY id`,
    assets: await fixture.db`SELECT id,sha256 FROM media_assets WHERE project_id=${projectId} ORDER BY id`,
    draft: await fixture.db`SELECT encoded_state,projection FROM content_drafts WHERE content_id=${contentId}` };
}
for (const kind of ['document', 'demo'] as const) test(`${kind}: existing HTTP Finish selects derivative and retains it through live-room guarded Undo/Redo`, async () => {
  const label = `existing-redact-${kind}`, actor = await fixture.signup(label), org = await fixture.organization(actor.client, label);
  const projectId = (await fixture.request(`/api/organizations/${org}/projects`, actor.client, { name: label, slug: label })).data.project.id as string;
  const peer = await fixture.signup(`${label}-peer`); await fixture.db`INSERT INTO organization_memberships(organization_id,user_id,role) VALUES(${org},${peer.userId},'member')`;
  expect((await fixture.request(`/api/projects/${projectId}/members`, actor.client, { userId: peer.userId })).status).toBe(200);
  const credential = await login(actor.client);
  const start = await extension(`/projects/${projectId}/capture-sessions`, credential, { operationId: crypto.randomUUID(), kind }); expect(start.status).toBe(201);
  const original = await upload(start.data.captureSession.id, credential, 'purple');
  const created = await extension(`/capture-sessions/${start.data.captureSession.id}/finish`, credential, { operationId: crypto.randomUUID(), revision: 2,
    destination: { type: 'new', kind }, title: 'Original populated Draft', summary: 'Retained summary', actions: [{ actionId: original.action.id, instruction: 'Original step', altText: 'Original' }] });
  expect(created.status).toBe(201); const contentId = created.data.content.id as string;
  const initial = (await fixture.request(`/api/contents/${contentId}`, actor.client)).data.draft as Draft;
  const destination: CaptureDestination = initial.kind === 'document'
    ? { type: 'existing', kind, contentId, expectedGeneration: 1, expectedRevision: 1, placement: { sectionId: initial.sections[0]!.id, previousBlockId: units(initial)[0]!.id, nextBlockId: null } } as CaptureDestination
    : { type: 'existing', kind, contentId, expectedGeneration: 1, expectedRevision: 1, placement: { chapterId: initial.chapters[0]!.id, previousScreenId: units(initial)[0]!.id, nextScreenId: null } } as CaptureDestination;
  const existing = await extension(`/projects/${projectId}/capture-sessions`, credential, { operationId: crypto.randomUUID(), destination }); expect(existing.status).toBe(201);
  const sessionId = existing.data.captureSession.id as string, source = await upload(sessionId, credential, 'orange'), legacy = await upload(sessionId, credential, 'green');
  const sourceRow = (await fixture.db`SELECT * FROM media_assets WHERE id=${source.asset.id}`)[0], sourceAction = (await fixture.db`SELECT * FROM capture_actions WHERE id=${source.action.id}`)[0];
  const redactionId = crypto.randomUUID(), redacted = await extension(`/capture-sessions/${sessionId}/redactions/${redactionId}`, credential,
    { actionId: source.action.id, sourceAssetId: source.asset.id, region: { x: .25, y: .25, width: .5, height: .5 }, confirmation: true });
  expect(redacted.status).toBe(201); const derivativeId = redacted.data.operation.assetId as string; expect(derivativeId).not.toBe(source.asset.id);
  const derivativeRow = (await fixture.db`SELECT * FROM media_assets WHERE id=${derivativeId}`)[0], derivativeBytes = await readMediaFile({ storageRoot: root, maxFileBytes: 100000 }, derivativeRow.original_key);
  const proposal = { operationId: crypto.randomUUID(), revision: 3, destination, actions: [
    { actionId: source.action.id, instruction: 'Reviewed redacted step', altText: 'Sensitive pixels removed', redactionOperationId: redactionId },
    { actionId: legacy.action.id, instruction: 'Legacy original step', altText: 'Legacy image' }] };
  const a = connect(actor.client, contentId), b = connect(peer.client, contentId);
  try {
    await a.ready(); await b.ready();
    const finished = await extension(`/capture-sessions/${sessionId}/finish`, credential, proposal); expect(finished.status).toBe(201); expect(finished.data.content.id).toBe(contentId);
    expect(Object.keys(finished.data).sort()).toEqual(['captureSession', 'content']);
    await waitFor(() => units(canonical(a.doc)).length === 3 && units(canonical(b.doc)).length === 3 && a.notices.length === 1, 'Finish fanout');
    const inserted = units(canonical(a.doc)).slice(1); expect(inserted.map(unit => 'assetId' in unit ? unit.assetId : null)).toEqual([derivativeId, legacy.asset.id]);
    expect(units(canonical(a.doc))[0]).toEqual(units(initial)[0]); expect(canonical(a.doc)).toEqual(canonical(b.doc)); expect(b.notices).toEqual([]);
    const committed = await pins(contentId, projectId); expect(decodeDraft(new Uint8Array(committed.draft[0].encoded_state))).toEqual(canonical(a.doc));
    expect(decodeDraft(new Uint8Array(committed.history.at(-1)!.encoded_state))).toEqual(canonical(a.doc));
    expect(await fixture.db`SELECT asset_id FROM media_references WHERE asset_id=${derivativeId} AND reference_kind='draft' AND reference_id=${contentId}`).toHaveLength(1);
    expect(await fixture.db`SELECT asset_id FROM media_references WHERE asset_id=${derivativeId} AND reference_kind='history'`).toHaveLength(1);
    expect(await fixture.db`SELECT asset_id FROM media_references WHERE reference_kind='capture' AND reference_id=${sessionId}`).toHaveLength(0);
    expect((await fixture.db`SELECT * FROM capture_actions WHERE id=${source.action.id}`)[0]).toEqual(sourceAction);
    expect((await fixture.db`SELECT * FROM media_assets WHERE id=${source.asset.id}`)[0]).toEqual(sourceRow);
    expect(await readMediaFile({ storageRoot: root, maxFileBytes: 100000 }, sourceRow.original_key)).toEqual(source.bytes);
    const replay = await extension(`/capture-sessions/${sessionId}/finish`, credential, proposal); expect(replay.status).toBe(200); expect(replay.data.recovered).toBe(true); expect(Object.keys(replay.data).sort()).toEqual(['captureSession', 'content', 'recovered']);
    expect(await pins(contentId, projectId)).toEqual(committed); await Bun.sleep(60); expect(a.notices).toHaveLength(1);
    const batch = await request(`/api/contents/${contentId}/capture-batches/${proposal.operationId}?generation=1`, actor.client);
    expect(batch.status).toBe(200); expect(batch.data.batchSource.insertedIds).toEqual(inserted.map(unit => unit.id));
    expect((await request(`/api/contents/${contentId}/capture-batches/${proposal.operationId}?generation=1`, peer.client)).data.batchSource).toBeNull();
    b.doc.transact(() => (b.doc.getMap('draft').get('summary') as Y.Text).insert(0, 'Peer preserved. '));
    await waitFor(() => !b.provider.hasUnsyncedChanges && canonical(a.doc).summary.startsWith('Peer preserved. '), 'peer prose');
    const undoId = crypto.randomUUID(), undone = await request(`/api/contents/${contentId}/capture-batch-operations/${undoId}`, actor.client,
      { generation: 1, sourceOperationId: proposal.operationId, expectedOperationId: proposal.operationId, action: 'remove' }); expect(undone.status).toBe(200);
    await waitFor(() => units(canonical(a.doc)).length === 1 && units(canonical(b.doc)).length === 1, 'Undo fanout');
    expect(canonical(a.doc).summary).toBe('Peer preserved. Retained summary');
    const removed = await pins(contentId, projectId);
    expect(decodeDraft(new Uint8Array(removed.draft[0].encoded_state))).toEqual(canonical(a.doc));
    expect(decodeDraft(new Uint8Array(removed.history.at(-1)!.encoded_state))).toEqual(canonical(a.doc));
    // Native retained nodes continue to protect the exact image for guarded Redo.
    expect(await fixture.db`SELECT asset_id FROM media_references WHERE asset_id=${derivativeId} AND reference_kind='draft' AND reference_id=${contentId}`).toHaveLength(1);
    expect((await fixture.db`SELECT asset_id FROM media_references WHERE asset_id=${derivativeId} AND reference_kind='history'`).length).toBeGreaterThan(0);
    expect((await fixture.request(`/api/projects/${projectId}/media/${derivativeId}/delete`, actor.client, { revision: 1 })).status).toBe(409);
    const redoId = crypto.randomUUID(), redone = await request(`/api/contents/${contentId}/capture-batch-operations/${redoId}`, actor.client,
      { generation: 1, sourceOperationId: proposal.operationId, expectedOperationId: undoId, action: 'restore' }); expect(redone.status).toBe(200);
    await waitFor(() => units(canonical(a.doc)).length === 3 && units(canonical(b.doc)).length === 3, 'Redo fanout');
    expect(units(canonical(a.doc)).slice(1)).toEqual(inserted); expect(canonical(a.doc).summary).toBe('Peer preserved. Retained summary'); expect(canonical(b.doc)).toEqual(canonical(a.doc));
    expect(await readMediaFile({ storageRoot: root, maxFileBytes: 100000 }, derivativeRow.original_key)).toEqual(derivativeBytes);
    expect((await fixture.db`SELECT * FROM media_assets WHERE id=${derivativeId}`)[0]).toEqual(derivativeRow);
    expect((await fixture.db`SELECT * FROM capture_actions WHERE id=${source.action.id}`)[0]).toEqual(sourceAction);
    const final = await pins(contentId, projectId); expect(final.history.map((row: { revision: number }) => row.revision)).toEqual([1, 2, 3, 4, 5]);
    expect(decodeDraft(new Uint8Array(final.draft[0].encoded_state))).toEqual(canonical(a.doc));
    expect(await fixture.db`SELECT operation_id FROM capture_batch_operations WHERE content_id=${contentId}`).toHaveLength(2);
    expect(await fixture.db`SELECT operation_id FROM capture_redaction_operations WHERE session_id=${sessionId}`).toHaveLength(1);
    await a.ready(); await b.ready(); a.assertConnected(); b.assertConnected();
  } finally { await a.close(); await b.close(); }
}, 20000);
