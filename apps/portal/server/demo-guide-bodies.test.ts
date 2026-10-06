import sharp from "sharp";
import { mkdtemp, rm, unlink } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { newStorageKey, writeMediaFile } from "./media-storage";
import { afterAll, beforeAll, expect, test } from "bun:test";
import * as Y from "yjs";
import { HocuspocusProvider, HocuspocusProviderWebsocket } from "@hocuspocus/provider";
import { buildBlankDraft, buildCaptureDraft, createId, decodeDraft, type DemoDraft, type DemoOverlay } from "@ossie/shared";
import { createHttpFixture, type Client } from "./http-test-fixture";
import { createApi } from "./api";
import { createCollaboration } from "./collaboration";
import { createContent, purgeProjectContents } from "./content-store";
import { commitCollaborationUpdate } from "./collaboration-store";
import type { Session } from "./core";
function capturedGuide(overlay: DemoOverlay | undefined) {
    if (!overlay || overlay.type !== 'guide') throw new Error('Expected captured Guide fixture.');
    return overlay;
}
const fixture = createHttpFixture();
let storageRoot: string;
let admitted: (() => void) | null = null;
let service: Awaited<ReturnType<typeof createCollaboration>>, server: ReturnType<typeof Bun.serve>;
const Socket = WebSocket as unknown as new (url: string, options: {
    headers: Record<string, string>;
}) => WebSocket;
beforeAll(async () => {
    await fixture.setup();
    storageRoot = await mkdtemp(join(tmpdir(), "ossie-demo-guide-body-059-"));
    service = await createCollaboration(fixture.db, fixture.origin, { storageRoot });
    const api = createApi(fixture.db, fixture.origin, { storageRoot }, { ...service, moveRequest: (auth, id, work) => service.moveRequest(auth, id, async () => { const notify = admitted; admitted = null; notify?.(); return work(); }) });
    server = Bun.serve({ port: 0, websocket: service.adapter.websocket, fetch(req, s) { return req.headers.get("upgrade") ? service.adapter.handleUpgrade(req, s) : api(req); } });
});
afterAll(async () => {
    await service?.close();
    server?.stop(true);
    await fixture.teardown();
    if (storageRoot)
        await rm(storageRoot, { recursive: true, force: true });
});
async function waitFor(check: () => boolean | Promise<boolean>, label: string) {
    const until = Date.now() + 5000;
    while (Date.now() < until) {
        if (await check())
            return;
        await Bun.sleep(10);
    }
    throw new Error(`Timed out: ${label}`);
}
function canonical(doc: Y.Doc) { return decodeDraft(Y.encodeStateAsUpdate(doc)) as DemoDraft; }
function connect(client: Client, id: string) {
    class AuthSocket extends Socket {
        constructor(url: string) { super(url, { headers: { cookie: client.cookie, origin: fixture.origin } }); }
    }
    const websocket = new HocuspocusProviderWebsocket({ url: `${server.url.origin.replace("http:", "ws:")}/api/collaboration/${id}/1`, WebSocketPolyfill: AuthSocket, maxAttempts: 1, delay: 10, minDelay: 10, jitter: false });
    const doc = new Y.Doc(), provider = new HocuspocusProvider({ websocketProvider: websocket, name: `draft:${id}:1`, document: doc, token: "", flushDelay: false });
    provider.attach();
    return { doc, provider, websocket, async ready() { await waitFor(() => provider.isSynced && !provider.hasUnsyncedChanges, "provider synced"); }, async close() { provider.destroy(); websocket.destroy(); doc.destroy(); await Bun.sleep(20); } };
}
async function request(id: string, op: string, client: Client, body?: object, generation = 1, headers: Record<string, string> = {}) {
    const response = await fetch(`${server.url.origin}/api/contents/${id}/demo-guide-destination-operations/${op}${body ? "" : `?generation=${generation}`}`, {
        method: body ? "POST" : "GET", headers: { cookie: client.cookie, ...(body ? { "content-type": "application/json", origin: fixture.origin } : {}), ...headers }, ...(body ? { body: JSON.stringify(body) } : {})
    });
    return { status: response.status, data: await response.json() };
}
async function setup(label: string) {
    const actor = await fixture.signup(label), org = await fixture.organization(actor.client, label);
    const projectId = (await fixture.request(`/api/organizations/${org}/projects`, actor.client, { name: label, slug: label })).data.project.id as string;
    const auth = (await fixture.db `SELECT s.id::text,user_id::text,u.name,u.email,active_organization_id::text FROM sessions s JOIN users u ON u.id=s.user_id WHERE user_id=${actor.userId} AND kind='portal'`)[0] as Session;
    const bootstrap = buildBlankDraft('demo', 'Document', '');
    const created = await fixture.db.begin(tx => createContent(tx, auth, { id: projectId, organizationId: org }, bootstrap, 'capture', []));
    const other = await fixture.signup(`${label}-member`);
    await fixture.db `INSERT INTO organization_memberships(organization_id,user_id,role) VALUES(${org},${other.userId},'member')`;
    expect((await fixture.request(`/api/projects/${projectId}/members`, actor.client, { userId: other.userId })).status).toBe(200);
    return { actor, other, auth, org, projectId, id: created.content.id as string };
}
import { createHash } from 'node:crypto';
async function image(s: Awaited<ReturnType<typeof setup>>) {
    const bytes = await sharp({ create: { width: 9, height: 7, channels: 4, background: '#8956c9' } }).png().toBuffer();
    const assetId = createId(), key = newStorageKey();
    await writeMediaFile({ storageRoot, maxFileBytes: 25 * 1024 * 1024 }, key, bytes);
    await fixture.db `INSERT INTO media_assets(id,project_id,creator_id,filename,title,sha256,mime_type,byte_size,width,height,original_key,thumbnail_key) VALUES(${assetId},${s.projectId},${s.actor.userId},'screen.png','Screen image',${createHash('sha256').update(bytes).digest('hex')},'image/png',${bytes.length},9,7,${key},${newStorageKey()})`;
    return { assetId, key, bytes };
}
test('new room prepares all retained legacy Guide bodies without altering canonical history or receipts', async () => {
    const s = await setup('guide-body-upgrade'), media = await image(s), seed = buildCaptureDraft('demo', 'Captured', '', [{ assetId: media.assetId, width: 9, height: 7, instruction: 'Guide', altText: 'Image', sourceUrl: null, click: { x: .25, y: .5 } }]);
    const doc = new Y.Doc();
    Y.applyUpdate(doc, seed.state);
    const [guideId, guide] = [...(doc.getMap('draft').get('overlays') as Y.Map<Y.Map<unknown>>)][0]!;
    guide.set('body', '');
    seed.state = Y.encodeStateAsUpdate(doc);
    seed.canonical = canonical(doc);
    doc.destroy();
    const created = await fixture.db.begin(tx => createContent(tx, s.auth, { id: s.projectId, organizationId: s.org }, seed, 'capture', [media.assetId])), id = created.content.id as string;
    const old = (await fixture.db `SELECT encoded_state FROM content_drafts WHERE content_id=${id}`)[0]!.encoded_state, a = connect(s.other.client, id);
    try {
        await a.ready();
        const native = (a.doc.getMap('draft').get('overlays') as Y.Map<Y.Map<unknown>>).get(guideId)!.get('body');
        expect(native).toBeInstanceOf(Y.Text);
        expect(canonical(a.doc)).toEqual(seed.canonical);
        const current = (await fixture.db `SELECT revision,encoded_state FROM content_drafts WHERE content_id=${id}`)[0]!;
        expect(current.revision).toBe(1);
        expect(Buffer.from(current.encoded_state).equals(Buffer.from(old))).toBe(false);
        expect(Buffer.from((await fixture.db `SELECT encoded_state FROM content_history WHERE content_id=${id}`)[0]!.encoded_state)).toEqual(Buffer.from(old));
        expect((await fixture.db `SELECT * FROM demo_screen_watermarks WHERE content_id=${id}`)).toHaveLength(0);
    }
    finally {
        await a.close();
    }
});
import { loadCollaborationDraft } from './collaboration-store';
import { editDraftLabel, createDemoChapter, deleteDemoChapter } from '@ossie/shared';
async function legacyCaptured(label: string, hidden = false) {
    const s = await setup(label), media = await image(s), seed = buildCaptureDraft('demo', 'Captured', '', [{ assetId: media.assetId, width: 9, height: 7, instruction: 'Guide', altText: 'Image', sourceUrl: null, click: { x: .25, y: .5 } }]), doc = new Y.Doc();
    Y.applyUpdate(doc, seed.state);
    const chapter = canonical(doc).chapters[0]!, guideId = chapter.screens[0]!.overlays[0]!.id;
    (doc.getMap('draft').get('overlays') as Y.Map<Y.Map<unknown>>).get(guideId)!.set('body', '');
    if (hidden) {
        const other = createId();
        createDemoChapter(doc, other, { title: 'Remaining' }, { previousChapterId: chapter.id, nextChapterId: null }, {});
        deleteDemoChapter(doc, chapter.id, { previousChapterId: null, nextChapterId: other }, {});
    }
    seed.state = Y.encodeStateAsUpdate(doc);
    seed.canonical = canonical(doc);
    doc.destroy();
    const content = await fixture.db.begin(tx => createContent(tx, s.auth, { id: s.projectId, organizationId: s.org }, seed, 'capture', [media.assetId]));
    return { ...s, id: content.content.id as string, guideId, seed };
}
async function durable(id: string) { return (await fixture.db `SELECT d.encoded_state,c.revision,c.updated_at,p.revision AS project_revision,(SELECT count(*)::int FROM content_history WHERE content_id=c.id) AS history,(SELECT count(*)::int FROM audit_events WHERE target_id=c.id) AS audit,(SELECT count(*)::int FROM media_references WHERE reference_id=c.id) AS claims FROM contents c JOIN content_drafts d ON d.content_id=c.id JOIN projects p ON p.id=c.project_id WHERE c.id=${id}`)[0]!; }
test('cold non-room reads do not prepare; hidden body upgrade is idempotent and final lease failure rolls back', async () => {
    const s = await legacyCaptured('body-upgrade-rollback', true), before = await durable(s.id);
    await loadCollaborationDraft(fixture.db, s.auth, s.id, 1);
    expect(await durable(s.id)).toEqual(before);
    let reached = false;
    await expect(loadCollaborationDraft(fixture.db, s.auth, s.id, 1, async () => { reached = true; throw Error('lost lease'); }, true)).rejects.toThrow('lost lease');
    expect(reached).toBe(true);
    expect(await durable(s.id)).toEqual(before);
    const prepared = await loadCollaborationDraft(fixture.db, s.auth, s.id, 1, undefined, true), doc = new Y.Doc();
    try {
        Y.applyUpdate(doc, prepared.state);
        expect(((doc.getMap('draft').get('overlays') as Y.Map<Y.Map<unknown>>).get(s.guideId)!.get('body'))).toBeInstanceOf(Y.Text);
        expect(prepared.draft).toEqual(s.seed.canonical);
    }
    finally {
        doc.destroy();
    }
    const after = await durable(s.id);
    expect({ ...after, encoded_state: before.encoded_state }).toEqual(before);
    await loadCollaborationDraft(fixture.db, s.auth, s.id, 1, undefined, true);
    expect(await durable(s.id)).toEqual(after);
    expect((await fixture.db `SELECT encoded_state FROM content_history WHERE content_id=${s.id}`)[0]!.encoded_state).toEqual(before.encoded_state);
    expect((await fixture.db `SELECT * FROM demo_chapter_watermarks WHERE content_id=${s.id}`)).toHaveLength(0);
    expect((await fixture.db `SELECT * FROM demo_guide_destination_watermarks WHERE content_id=${s.id}`)).toHaveLength(0);
});
test('final current session check rolls back storage preparation after the write', async () => {
    const s = await legacyCaptured('body-upgrade-session'), before = await durable(s.id);
    await fixture.db `CREATE SEQUENCE guide_body_upgrade_writes`;
    await fixture.db `CREATE FUNCTION delay_body_upgrade() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN PERFORM nextval('guide_body_upgrade_writes'); PERFORM pg_sleep(0.25); RETURN NEW; END $$`;
    await fixture.db `CREATE TRIGGER delay_body_upgrade BEFORE UPDATE ON content_drafts FOR EACH ROW EXECUTE FUNCTION delay_body_upgrade()`;
    try {
        await fixture.db `UPDATE sessions SET expires_at=clock_timestamp()+interval '150 milliseconds' WHERE id=${s.auth.id}`;
        await expect(loadCollaborationDraft(fixture.db, s.auth, s.id, 1, undefined, true)).rejects.toMatchObject({ status: 401 });
        expect((await fixture.db `SELECT last_value,is_called FROM guide_body_upgrade_writes`)[0]).toMatchObject({ last_value: '1', is_called: true });
        expect(await durable(s.id)).toEqual(before);
    }
    finally {
        await fixture.db `DROP TRIGGER delay_body_upgrade ON content_drafts`;
        await fixture.db `DROP FUNCTION delay_body_upgrade()`;
        await fixture.db `DROP SEQUENCE guide_body_upgrade_writes`;
    }
});
test('real Member body autosave records truthful history and destination Undo preserves peer body', async () => {
    const s = await legacyCaptured('body-autosave'), a = connect(s.other.client, s.id), b = connect(s.actor.client, s.id);
    try {
        await a.ready();
        await b.ready();
        const guide = capturedGuide(canonical(a.doc).chapters[0]!.screens[0]!.overlays[0]!), source = crypto.randomUUID(), proposal = { generation: 1, action: 'change', guideId: guide.id, before: guide.destination, after: { type: 'url', url: 'https://example.test/help' }, expectedRevision: 1, sourceOperationId: null, expectedOperationId: null };
        expect((await request(s.id, source, s.other.client, proposal)).status).toBe(200);
        await waitFor(() => capturedGuide(canonical(b.doc).chapters[0]!.screens[0]!.overlays[0]!).destination.type === 'url', 'destination fanout');
        editDraftLabel(b.doc, { type: 'guide', id: guide.id, field: 'body' }, 'Peer line\n🐙 survives destination Undo', {});
        await waitFor(async () => (await durable(s.id)).revision === 3, 'native body durable');
        const audit = (await fixture.db `SELECT summary FROM audit_events WHERE target_id=${s.id} AND operation='content.draft.edited'`)[0]!.summary;
        expect(audit.changes).toMatchObject({ guideLabels: 0, guidePositions: 0, bodies: 1 });
        expect((await fixture.db `SELECT projection FROM content_history WHERE content_id=${s.id} AND revision=3`)[0]!.projection.chapters[0].screens[0].overlays[0].body).toBe('Peer line\n🐙 survives destination Undo');
        const undone = await request(s.id, crypto.randomUUID(), s.other.client, { ...proposal, action: 'undo', before: proposal.after, after: proposal.before, expectedRevision: null, sourceOperationId: source, expectedOperationId: source });
        expect(undone.status).toBe(200);
        expect(undone.data.draft.chapters[0].screens[0].overlays[0].body).toBe('Peer line\n🐙 survives destination Undo');
        expect(undone.data.draft.chapters[0].screens[0].overlays[0].destination).toEqual(proposal.before);
        expect((await fixture.db `SELECT * FROM demo_guide_destination_watermarks WHERE content_id=${s.id} AND actor_id=${s.actor.userId}`)).toHaveLength(0);
    }
    finally {
        await a.close();
        await b.close();
    }
});
import { commitDemoChapterOperation } from './demo-chapter-operations';
import type { DemoChapterProposal } from '@ossie/shared';
test('old scalar Chapter deletion source remains usable after hidden preparation, then foreign body round trip fences it', async () => {
    const s = await legacyCaptured('body-original-compat');
    const row = (await fixture.db `SELECT encoded_state FROM content_drafts WHERE content_id=${s.id}`)[0]!, doc = new Y.Doc();
    Y.applyUpdate(doc, row.encoded_state);
    const chapter = canonical(doc).chapters[0]!, other = createId();
    createDemoChapter(doc, other, { title: 'Remaining' }, { previousChapterId: chapter.id, nextChapterId: null }, {});
    const update = Y.encodeStateAsUpdate(doc);
    doc.destroy();
    // Trusted fixture initialization supplies a second Chapter without changing the old Guide representation.
    await fixture.db `UPDATE content_drafts SET encoded_state=${update},projection=${JSON.stringify(decodeDraft(update))}::text::jsonb WHERE content_id=${s.id}`;
    const source = crypto.randomUUID(), p: DemoChapterProposal = { generation: 1, action: 'delete', chapterId: chapter.id, chapter: null, placement: { previousChapterId: null, nextChapterId: other }, expectedRevision: 1, sourceOperationId: null, expectedOperationId: null }, storage = { storageRoot, maxFileBytes: 1 };
    const deleted = await commitDemoChapterOperation(fixture.db, storage, s.auth, s.id, source, p, 1, async () => { });
    expect(deleted.operation.revision).toBe(2);
    const original = (await fixture.db `SELECT initial_chapter,causal_anchor::text FROM demo_chapter_operations WHERE operation_id=${source}::uuid`)[0]!;
    expect(original.initial_chapter.screens[0].overlays[0].body).toBe('');
    await loadCollaborationDraft(fixture.db, s.auth, s.id, 1, undefined, true);
    expect((await fixture.db `SELECT initial_chapter,causal_anchor::text FROM demo_chapter_operations WHERE operation_id=${source}::uuid`)[0]).toEqual(original);
    expect((await commitDemoChapterOperation(fixture.db, storage, s.auth, s.id, source, p, null, async () => { })).recovered).toBe(true);
    const undo = crypto.randomUUID(), q: DemoChapterProposal = { ...p, action: 'restore', expectedRevision: null, sourceOperationId: source, expectedOperationId: source };
    const restored = await commitDemoChapterOperation(fixture.db, storage, s.auth, s.id, undo, q, 2, async () => { });
    const restoredGuide = restored.draft.chapters[0]!.screens[0]!.overlays[0]!;
    if (restoredGuide.type !== 'guide') throw Error('Expected restored Guide');
    expect(restoredGuide.body).toBe('');
    const peerAuth = (await fixture.db `SELECT s.id::text,user_id::text,u.name,u.email,active_organization_id::text FROM sessions s JOIN users u ON u.id=s.user_id WHERE user_id=${s.other.userId} AND kind='portal'`)[0] as Session, peer = new Y.Doc();
    Y.applyUpdate(peer, Buffer.from(restored.stateBase64, 'base64'));
    const body = ((peer.getMap('draft').get('overlays') as Y.Map<Y.Map<unknown>>).get(s.guideId)!.get('body')) as Y.Text;
    try {
        let vector = Y.encodeStateVector(peer);
        body.insert(0, 'Peer body');
        await commitCollaborationUpdate(fixture.db, peerAuth, s.id, 1, Y.encodeStateAsUpdate(peer, vector), 3);
        vector = Y.encodeStateVector(peer);
        body.delete(0, body.length);
        await commitCollaborationUpdate(fixture.db, peerAuth, s.id, 1, Y.encodeStateAsUpdate(peer, vector), 4);
        vector = Y.encodeStateVector(peer);
        editDraftLabel(peer, { type: 'draft', field: 'summary' }, 'Own later Summary', {});
        await commitCollaborationUpdate(fixture.db, s.auth, s.id, 1, Y.encodeStateAsUpdate(peer, vector), 5);
        const before = await durable(s.id);
        await expect(commitDemoChapterOperation(fixture.db, storage, s.auth, s.id, crypto.randomUUID(), { ...q, action: 'remove', expectedOperationId: undo }, 6, async () => { })).rejects.toMatchObject({ status: 409 });
        expect(await durable(s.id)).toEqual(before);
    }
    finally {
        peer.destroy();
    }
});
import { commitDemoScreenMoveOperation } from './demo-screen-moves';
import type { DemoScreenMoveProposal } from '@ossie/shared';
test('old captured Screen move digest survives storage preparation and own native body Undo to empty', async () => {
    const s = await legacyCaptured('body-screen-source'), row = (await fixture.db `SELECT encoded_state FROM content_drafts WHERE content_id=${s.id}`)[0]!, doc = new Y.Doc();
    Y.applyUpdate(doc, row.encoded_state);
    const chapter = canonical(doc).chapters[0]!, screen = chapter.screens[0]!, other = createId();
    createDemoChapter(doc, other, { title: 'Target' }, { previousChapterId: chapter.id, nextChapterId: null }, {});
    const state = Y.encodeStateAsUpdate(doc);
    doc.destroy();
    await fixture.db `UPDATE content_drafts SET encoded_state=${state},projection=${JSON.stringify(decodeDraft(state))}::text::jsonb WHERE content_id=${s.id}`;
    const source = crypto.randomUUID(), p: DemoScreenMoveProposal = { generation: 1, action: 'move', screenId: screen.id, from: { chapterId: chapter.id, previousScreenId: null, nextScreenId: null }, to: { chapterId: other, previousScreenId: null, nextScreenId: null }, screenDigest: createHash('sha256').update(JSON.stringify(screen)).digest('hex'), expectedRevision: 1, sourceOperationId: null, expectedOperationId: null };
    await commitDemoScreenMoveOperation(fixture.db, s.auth, s.id, source, p, 1, async () => { });
    const prepared = await loadCollaborationDraft(fixture.db, s.auth, s.id, 1, undefined, true), actor = new Y.Doc();
    Y.applyUpdate(actor, prepared.state);
    try {
        let vector = Y.encodeStateVector(actor);
        editDraftLabel(actor, { type: 'guide', id: s.guideId, field: 'body' }, 'Own body', {});
        await commitCollaborationUpdate(fixture.db, s.auth, s.id, 1, Y.encodeStateAsUpdate(actor, vector), 2);
        vector = Y.encodeStateVector(actor);
        editDraftLabel(actor, { type: 'guide', id: s.guideId, field: 'body' }, '', {});
        await commitCollaborationUpdate(fixture.db, s.auth, s.id, 1, Y.encodeStateAsUpdate(actor, vector), 3);
        const undone = await commitDemoScreenMoveOperation(fixture.db, s.auth, s.id, crypto.randomUUID(), { ...p, action: 'undo', expectedRevision: null, sourceOperationId: source, expectedOperationId: source }, 4, async () => { });
        expect(undone.operation.screenDigest).toBe(p.screenDigest);
        expect(undone.draft.chapters[0]!.screens[0]).toEqual(screen);
        expect((await fixture.db `SELECT initial_screen FROM demo_screen_move_operations WHERE operation_id=${source}::uuid`)[0]!.initial_screen).toEqual(screen);
    }
    finally {
        actor.destroy();
    }
});
test('session expiry during the final owner wait rolls back prepared encoded state', async () => {
    const s = await legacyCaptured('body-owner-session'), before = await durable(s.id);
    await fixture.db `UPDATE sessions SET expires_at=clock_timestamp()+interval '250 milliseconds' WHERE id=${s.auth.id}`;
    let reached = false;
    await expect(loadCollaborationDraft(fixture.db, s.auth, s.id, 1, async () => { reached = true; await Bun.sleep(300); }, true)).rejects.toMatchObject({ status: 401 });
    expect(reached).toBe(true);
    expect(await durable(s.id)).toEqual(before);
});
