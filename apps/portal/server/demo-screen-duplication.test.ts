import { afterAll, beforeAll, expect, test } from 'bun:test';
import * as Y from 'yjs';
import sharp from 'sharp';
import { createHash } from 'node:crypto';
import { mkdtemp, rm, unlink } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { HocuspocusProvider, HocuspocusProviderWebsocket } from '@hocuspocus/provider';
import { buildCaptureDraft, createId, decodeDraft, editDraftLabel, createDemoChapter, deleteDemoChapter, restoreDeletedDemoChapter, demoChapterPlacement, type DemoDraft } from '@ossie/shared';
import { createHttpFixture, type Client } from './http-test-fixture';
import { createContent, purgeProjectContents } from './content-store';
import { createCollaboration } from './collaboration';
import { createApi } from './api';
import { newStorageKey, writeMediaFile } from './media-storage';
import { collaborationScratch, lockedDraft, persistCollaborationDraft } from './collaboration-store';
import { commitDemoScreenOperation } from './demo-screen-operations';
import type { Session } from './core';
const fixture = createHttpFixture();
let storageRoot: string, service: Awaited<ReturnType<typeof createCollaboration>>, server: ReturnType<typeof Bun.serve>;
beforeAll(async () => {
  await fixture.setup(); storageRoot = await mkdtemp(join(tmpdir(), 'ossie-duplicate-067-'));
  service = await createCollaboration(fixture.db, fixture.origin, { storageRoot });
  const api = createApi(fixture.db, fixture.origin, { storageRoot }, service);
  server = Bun.serve({ port: 0, websocket: service.adapter.websocket, fetch(req, s) { return req.headers.get('upgrade') ? service.adapter.handleUpgrade(req, s) : api(req); } });
});
afterAll(async () => { await service?.close(); server?.stop(true); await fixture.teardown(); if (storageRoot) await rm(storageRoot, { recursive: true, force: true }); });
async function wait(check: () => boolean) { const until = Date.now() + 5000; while (!check()) { if (Date.now() > until) throw Error('Provider sync timeout'); await Bun.sleep(10); } }
function connect(client: Client, id: string) {
  const Socket = WebSocket as unknown as new(url: string, options: { headers: Record<string, string> }) => WebSocket;
  class AuthSocket extends Socket { constructor(url: string) { super(url, { headers: { cookie: client.cookie, origin: fixture.origin } }); } }
  const websocket = new HocuspocusProviderWebsocket({ url: `${server.url.origin.replace('http:', 'ws:')}/api/collaboration/${id}/1`, WebSocketPolyfill: AuthSocket, maxAttempts: 1 });
  const doc = new Y.Doc(), provider = new HocuspocusProvider({ websocketProvider: websocket, name: `draft:${id}:1`, document: doc, token: '', flushDelay: false });
  provider.attach();
  return { doc, async ready() { await wait(() => provider.isSynced && !provider.hasUnsyncedChanges); }, async close() { provider.destroy(); websocket.destroy(); doc.destroy(); await Bun.sleep(20); } };
}
async function request(id: string, op: string, client: Client, body?: object) {
  const response = await fetch(`${server.url.origin}/api/contents/${id}/demo-screen-operations/${op}${body ? '' : '?generation=1'}`, { method: body ? 'POST' : 'GET', headers: { cookie: client.cookie, ...(body ? { origin: fixture.origin, 'content-type': 'application/json' } : {}) }, ...(body ? { body: JSON.stringify(body) } : {}) });
  return { status: response.status, data: await response.json() };
}
const sha = (v: string | Uint8Array) => createHash('sha256').update(v).digest('hex');
async function setup(label: string, withEmptyChapter = false) {
  const actor = await fixture.signup(label), org = await fixture.organization(actor.client, label);
  const projectId = (await fixture.request(`/api/organizations/${org}/projects`, actor.client, { name: label, slug: label })).data.project.id as string;
  const auth = (await fixture.db`SELECT s.id::text,user_id::text,u.name,u.email,active_organization_id::text FROM sessions s JOIN users u ON u.id=s.user_id WHERE user_id=${actor.userId} AND kind='portal'`)[0] as Session;
  const bytes = await sharp({ create: { width: 9, height: 7, channels: 4, background: '#834bca' } }).png().toBuffer(), key = newStorageKey(), assetId = createId();
  await writeMediaFile({ storageRoot, maxFileBytes: 25 * 1024 * 1024 }, key, bytes);
  await fixture.db`INSERT INTO media_assets(id,project_id,creator_id,filename,title,sha256,mime_type,byte_size,width,height,original_key,thumbnail_key) VALUES(${assetId},${projectId},${actor.userId},'duplicate.png','Original',${sha(bytes)},'image/png',${bytes.length},9,7,${key},${newStorageKey()})`;
  const bootstrap = buildCaptureDraft('demo', 'Duplication Demo', '', [{ assetId, width: 9, height: 7, instruction: 'Source Screen', altText: 'Original image', sourceUrl: null, click: { x: .2, y: .8 } }]);
  const doc = new Y.Doc(); Y.applyUpdate(doc, bootstrap.state);
  const value = decodeDraft(bootstrap.state) as DemoDraft, sourceId = value.chapters[0]!.screens[0]!.id, guideId = value.chapters[0]!.screens[0]!.overlays[0]!.id;
  if (withEmptyChapter) createDemoChapter(doc, createId(), { title: 'Surviving empty Chapter' }, { previousChapterId: value.chapters[0]!.id, nextChapterId: null }, {});
  const guide = (doc.getMap('draft').get('overlays') as Y.Map<Y.Map<unknown>>).get(guideId)!;
  editDraftLabel(doc, { type: 'screen', id: sourceId, field: 'title' }, '  Source Ω  ', {});
  editDraftLabel(doc, { type: 'guide', id: guideId, field: 'accessibleText' }, '  Accessible Ω  ', {});
  (guide.get('body') as Y.Text).insert(0, '  Body Ω\nSecond line  '); guide.set('bubblePlacement', 'left'); guide.set('pointerVisible', false);
  const destination = guide.get('destination') as Y.Map<unknown>; destination.set('type', 'screen'); destination.set('screenId', sourceId);
  bootstrap.state = Y.encodeStateAsUpdate(doc); bootstrap.canonical = decodeDraft(bootstrap.state); doc.destroy();
  const created = await fixture.db.begin(tx => createContent(tx, auth, { id: projectId, organizationId: org }, bootstrap, 'capture', [assetId]));
  const member = await fixture.signup(`${label}-member`);
  await fixture.db`INSERT INTO organization_memberships(organization_id,user_id,role) VALUES(${org},${member.userId},'member')`;
  await fixture.request(`/api/projects/${projectId}/members`, actor.client, { userId: member.userId });
  return { actor, member, auth, org, projectId, id: created.content.id as string, assetId, key, bytes, sourceId, guideId, chapterId: value.chapters[0]!.id, source: (bootstrap.canonical as DemoDraft).chapters[0]!.screens[0]! };
}
type Scope = Awaited<ReturnType<typeof setup>>;
function duplicate(s: Scope, revision = 1) { return { generation: 1, action: 'duplicate' as const, screenId: s.sourceId, screen: null, placement: { chapterId: s.chapterId, previousScreenId: s.sourceId, nextScreenId: null }, expectedRevision: revision, sourceOperationId: null, expectedOperationId: null }; }
function inverse(saved: any, original: string, action: 'remove' | 'restore') { return { generation: 1, action, screenId: saved.operation.screenId, screen: null, placement: saved.operation.placement, expectedRevision: null, sourceOperationId: original, expectedOperationId: saved.operation.operationId }; }
async function durable(s: Scope) {
  return {
    content: await fixture.db`SELECT to_jsonb(c) AS row FROM contents c WHERE id=${s.id}`,
    draft: await fixture.db`SELECT to_jsonb(d) AS row FROM content_drafts d WHERE content_id=${s.id}`,
    history: await fixture.db`SELECT to_jsonb(h) AS row FROM content_history h WHERE content_id=${s.id} ORDER BY id`,
    audits: await fixture.db`SELECT to_jsonb(a) AS row FROM audit_events a WHERE target_id=${s.id} ORDER BY id`,
    receipts: await fixture.db`SELECT to_jsonb(o) AS row FROM demo_screen_operations o WHERE content_id=${s.id} ORDER BY id`,
    claims: await fixture.db`SELECT to_jsonb(r) AS row FROM media_references r WHERE project_id=${s.projectId} ORDER BY reference_kind,reference_id,asset_id`,
    assets: await fixture.db`SELECT to_jsonb(a) AS row FROM media_assets a WHERE project_id=${s.projectId} ORDER BY id`,
    project: await fixture.db`SELECT revision FROM projects WHERE id=${s.projectId}`,
  };
}
test('Member duplicates full authoritative Screen into fresh identities with self-link remapping and immutable exact recovery', async () => {
  const s = await setup('duplicate-full'), room = connect(s.member.client, s.id);
  try {
    await room.ready(); const before = await durable(s), op = crypto.randomUUID(), proposal = duplicate(s);
    const saved = await request(s.id, op, s.member.client, proposal); expect(saved.status).toBe(200);
    const copy = saved.data.draft.chapters[0].screens[1], ids = saved.data.operation.duplicateSource.guideIds;
    expect(copy).toEqual({ ...s.source, id: saved.data.operation.screenId, overlays: s.source.overlays.map((guide, i) => ({ ...guide, id: ids[i], destination: { type: 'screen', screenId: saved.data.operation.screenId } })) });
    expect(copy.id).not.toBe(s.sourceId); expect(ids).toHaveLength(1); expect(ids[0]).not.toBe(s.guideId);
    expect(saved.data.operation.duplicateSource).toEqual({ screenId: s.sourceId, screenDigest: sha(JSON.stringify(s.source)), guideIds: ids });
    for (const metadata of [
      { ...saved.data.operation.duplicateSource, screenId: null },
      { ...saved.data.operation.duplicateSource, screenId: 123 },
      { ...saved.data.operation.duplicateSource, screenId: copy.id },
      { ...saved.data.operation.duplicateSource, screenDigest: null },
      { ...saved.data.operation.duplicateSource, screenDigest: 123 },
      { ...saved.data.operation.duplicateSource, guideIds: [null] },
      { ...saved.data.operation.duplicateSource, guideIds: ['not-an-id'] },
      { ...saved.data.operation.duplicateSource, guideIds: Array.from({ length: 201 }, () => createId()) },
    ]) await expect((async () => await fixture.db`UPDATE demo_screen_operations SET duplicate_source=${JSON.stringify(metadata)}::text::jsonb WHERE actor_id=${s.member.userId} AND operation_id=${op}::uuid`)()).rejects.toThrow();
    expect(saved.data.draft.chapters[0].screens[0]).toEqual(s.source);
    const after = await durable(s); expect(after.assets).toEqual(before.assets); expect(after.history).toHaveLength(2); expect(after.audits).toHaveLength(2);
    expect(after.history[0]).toEqual(before.history[0]); expect(after.claims).toHaveLength(3);
    const replay = await request(s.id, op, s.member.client, proposal), recovered = await request(s.id, op, s.member.client);
    expect(replay.status).toBe(200); expect(replay.data.recovered).toBe(true); expect(replay.data.operation).toEqual(saved.data.operation); expect(recovered.data.operation).toEqual(saved.data.operation);
    expect(await durable(s)).toEqual(after);
  } finally { await room.close(); }
});
test('duplicate Undo/Redo retains the whole copy independent of changed source and returns legacy-shaped inverse receipts', async () => {
  const s = await setup('duplicate-history'), room = connect(s.actor.client, s.id);
  try {
    await room.ready(); const op = crypto.randomUUID(), saved = await request(s.id, op, s.actor.client, duplicate(s)); expect(saved.status).toBe(200);
    editDraftLabel(room.doc, { type: 'screen', id: s.sourceId, field: 'title' }, 'Changed original', {});
    await room.ready();
    expect((await fixture.db`SELECT projection FROM content_drafts WHERE content_id=${s.id}`)[0].projection.chapters[0].screens[0].title).toBe('Changed original');
    const removed = await request(s.id, crypto.randomUUID(), s.actor.client, inverse(saved.data, op, 'remove')); expect(removed.status).toBe(200); expect(removed.data.operation.duplicateSource).toBeUndefined();
    const hidden = (await fixture.db`SELECT encoded_state FROM content_drafts WHERE content_id=${s.id}`)[0].encoded_state;
    const restored = await request(s.id, crypto.randomUUID(), s.actor.client, inverse(removed.data, op, 'restore')); expect(restored.status).toBe(200); expect(restored.data.operation.duplicateSource).toBeUndefined();
    expect(restored.data.draft.chapters[0].screens[1]).toEqual(saved.data.draft.chapters[0].screens[1]);
    expect(restored.data.draft.chapters[0].screens[0].title).toBe('Changed original');
    const a = new Y.Doc(), b = new Y.Doc(); try { Y.applyUpdate(a, hidden); Y.applyUpdate(b, Buffer.from(restored.data.stateBase64, 'base64')); for (const key of ['screens', 'overlays']) { const am = a.getMap('draft').get(key) as Y.Map<Y.Map<unknown>>, bm = b.getMap('draft').get(key) as Y.Map<Y.Map<unknown>>, id = key === 'screens' ? saved.data.operation.screenId : saved.data.operation.duplicateSource.guideIds[0]; expect(bm.get(id)!._item?.id).toEqual(am.get(id)!._item?.id); } } finally { a.destroy(); b.destroy(); }
  } finally { await room.close(); }
});
test('duplicate source/revision/gap authority and verified original failures leave every durable row unchanged', async () => {
  const s = await setup('duplicate-failure'), room = connect(s.actor.client, s.id), foreign = await fixture.signup('duplicate-outsider');
  try {
    await room.ready(); const before = await durable(s);
    expect((await request(s.id, crypto.randomUUID(), foreign.client, duplicate(s))).status).toBe(404);
    expect((await request(s.id, crypto.randomUUID(), s.actor.client, duplicate(s, 9))).status).toBe(409);
    expect((await request(s.id, crypto.randomUUID(), s.actor.client, { ...duplicate(s), screenId: createId() })).status).toBe(409);
    expect((await request(s.id, crypto.randomUUID(), s.actor.client, { ...duplicate(s), placement: { chapterId: s.chapterId, previousScreenId: null, nextScreenId: null } })).status).toBe(409);
    expect(await durable(s)).toEqual(before);
    await unlink(join(storageRoot, s.key));
    expect((await request(s.id, crypto.randomUUID(), s.actor.client, duplicate(s))).status).toBe(409);
    expect(await durable(s)).toEqual(before);
  } finally { await room.close(); }
});
test('duplicate audit failure rolls back copied containers, media claims, causality and receipt', async () => {
  const s = await setup('duplicate-rollback'), room = connect(s.actor.client, s.id);
  try {
    await room.ready(); const before = await durable(s), marks = await fixture.db`SELECT * FROM demo_screen_watermarks WHERE content_id=${s.id}`;
    await fixture.db.unsafe("CREATE FUNCTION reject_duplicate() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN IF NEW.operation='content.draft.demo_screen_duplicated' THEN RAISE EXCEPTION 'Synthetic rollback'; END IF; RETURN NEW; END $$");
    await fixture.db.unsafe('CREATE TRIGGER reject_duplicate BEFORE INSERT ON audit_events FOR EACH ROW EXECUTE FUNCTION reject_duplicate()');
    expect((await request(s.id, crypto.randomUUID(), s.actor.client, duplicate(s))).status).toBe(503);
    expect(await durable(s)).toEqual(before); expect(await fixture.db`SELECT * FROM demo_screen_watermarks WHERE content_id=${s.id}`).toEqual(marks);
  } finally { await fixture.db.unsafe('DROP TRIGGER IF EXISTS reject_duplicate ON audit_events'); await fixture.db.unsafe('DROP FUNCTION IF EXISTS reject_duplicate()'); await room.close(); }
});
test('peer equal-value native ownership permanently fences duplicate Undo despite later own rewrites', async () => {
  const s = await setup('duplicate-ownership'), own = connect(s.actor.client, s.id), peer = connect(s.member.client, s.id);
  try {
    await own.ready(); await peer.ready(); const op = crypto.randomUUID(), saved = await request(s.id, op, s.actor.client, duplicate(s)); expect(saved.status).toBe(200);
    const copyId = saved.data.operation.screenId;
    await wait(() => (peer.doc.getMap('draft').get('screens') as Y.Map<unknown>).has(copyId));
    const map = (peer.doc.getMap('draft').get('screens') as Y.Map<Y.Map<unknown>>).get(copyId)!, text = map.get('title') as Y.Text;
    peer.doc.transact(() => { const value = text.toString(); text.delete(0, text.length); text.insert(0, value); }); await peer.ready();
    const before = await durable(s);
    expect((await request(s.id, crypto.randomUUID(), s.actor.client, inverse(saved.data, op, 'remove'))).status).toBe(409);
    expect(await durable(s)).toEqual(before);
    editDraftLabel(own.doc, { type: 'screen', id: copyId, field: 'title' }, 'Own temporary title', {}); await own.ready();
    editDraftLabel(own.doc, { type: 'screen', id: copyId, field: 'title' }, s.source.title, {}); await own.ready();
    expect((await request(s.id, crypto.randomUUID(), s.actor.client, inverse(saved.data, op, 'remove'))).status).toBe(409);
  } finally { await own.close(); await peer.close(); }
});
test('hidden duplicate original propagates peer Chapter lifecycle barriers into older Redo', async () => {
  const s = await setup('duplicate-parent', true), room = connect(s.actor.client, s.id);
  let saved: any, removed: any; const op = crypto.randomUUID();
  try { await room.ready(); saved = await request(s.id, op, s.actor.client, duplicate(s)); expect(saved.status).toBe(200); removed = await request(s.id, crypto.randomUUID(), s.actor.client, inverse(saved.data, op, 'remove')); expect(removed.status).toBe(200); } finally { await room.close(); }
  const peerAuth = (await fixture.db`SELECT s.id::text,user_id::text,u.name,u.email,active_organization_id::text FROM sessions s JOIN users u ON u.id=s.user_id WHERE user_id=${s.member.userId} AND kind='portal'`)[0] as Session;
  const placement = { previousChapterId: null, nextChapterId: (await fixture.db`SELECT projection FROM content_drafts WHERE content_id=${s.id}`)[0].projection.chapters[1].id };
  for (const hide of [true, false]) {
    await fixture.db.begin(async tx => {
      const row = await lockedDraft(tx, peerAuth, s.id, 1), previous = collaborationScratch(row.encoded_state), doc = new Y.Doc();
      try { Y.applyUpdate(doc, previous.state); if (hide) deleteDemoChapter(doc, s.chapterId, demoChapterPlacement(previous.draft as DemoDraft, s.chapterId), {}); else restoreDeletedDemoChapter(doc, s.chapterId, placement, {});
        await persistCollaborationDraft(tx, peerAuth, s.id, 1, row, previous, collaborationScratch(Y.encodeStateAsUpdate(doc)), 'content.draft.synthetic_parent_lifecycle', {});
      } finally { doc.destroy(); }
    });
  }
  expect(await fixture.db`SELECT actor_id FROM demo_screen_watermarks WHERE content_id=${s.id} AND screen_id=${saved.data.operation.screenId} AND actor_id=${s.member.userId}`).toHaveLength(1);
  const before = await durable(s);
  await expect(commitDemoScreenOperation(fixture.db, { storageRoot, maxFileBytes: 1 }, s.auth, s.id, crypto.randomUUID(), inverse(removed.data, op, 'restore'), 5, async () => {})).rejects.toThrow();
  expect(await durable(s)).toEqual(before);
});
test('cold old-generation exact receipt recovery precedes media fences and purge scrubs duplicate source metadata', async () => {
  const s = await setup('duplicate-cold'), room = connect(s.actor.client, s.id), op = crypto.randomUUID(); let saved: any;
  try { await room.ready(); saved = await request(s.id, op, s.actor.client, duplicate(s)); expect(saved.status).toBe(200); } finally { await room.close(); }
  await unlink(join(storageRoot, s.key));
  await fixture.db`UPDATE contents SET generation=2 WHERE id=${s.id}`; await fixture.db`UPDATE content_drafts SET generation=2 WHERE content_id=${s.id}`;
  const before = await durable(s), status = await request(s.id, op, s.actor.client), replay = await request(s.id, op, s.actor.client, duplicate(s));
  expect(status.status).toBe(200); expect(status.data.operation).toEqual(saved.data.operation); expect(status.data.content.generation).toBe(2);
  expect(replay.status).toBe(200); expect(replay.data.recovered).toBe(true); expect(replay.data.operation).toEqual(saved.data.operation); expect(await durable(s)).toEqual(before);
  await fixture.db.begin(tx => purgeProjectContents(tx, s.projectId));
  const row = (await fixture.db`SELECT actor_id::text,operation_id::text,content_id,project_id,initial_screen,causal_anchor,duplicate_source FROM demo_screen_operations WHERE actor_id=${s.actor.userId} AND operation_id=${op}::uuid`)[0];
  expect(row).toEqual({ actor_id: s.actor.userId, operation_id: op, content_id: null, project_id: null, initial_screen: null, causal_anchor: null, duplicate_source: null });
});
test('duplicate final lease rejection atomically rolls back all durable effects', async () => {
  const s = await setup('duplicate-lease'), before = await durable(s); let reached = false;
  await expect(commitDemoScreenOperation(fixture.db, { storageRoot, maxFileBytes: 1 }, s.auth, s.id, crypto.randomUUID(), duplicate(s), 1, async () => { reached = true; throw Error('Synthetic lease lost'); })).rejects.toThrow('Synthetic lease lost');
  expect(reached).toBe(true); expect(await durable(s)).toEqual(before);
});
