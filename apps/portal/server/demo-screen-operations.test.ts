import sharp from "sharp";
import { mkdtemp, rm, unlink } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { newStorageKey, writeMediaFile } from "./media-storage";
import { afterAll, beforeAll, expect, test } from "bun:test";
import * as Y from "yjs";
import { HocuspocusProvider, HocuspocusProviderWebsocket } from "@hocuspocus/provider";
import { buildBlankDraft, buildCaptureDraft, createId, decodeDraft, type DemoDraft } from "@ossie/shared";
import { createHttpFixture, type Client } from "./http-test-fixture";
import { createApi } from "./api";
import { createCollaboration } from "./collaboration";
import { createContent, purgeProjectContents } from "./content-store";
import { commitCollaborationUpdate } from "./collaboration-store";
import type { Session } from "./core";
const fixture = createHttpFixture();
let storageRoot: string;
let admitted: (() => void) | null = null;
let service: Awaited<ReturnType<typeof createCollaboration>>, server: ReturnType<typeof Bun.serve>;
const Socket = WebSocket as unknown as new (url: string, options: {
    headers: Record<string, string>;
}) => WebSocket;
beforeAll(async () => {
    await fixture.setup();
    storageRoot = await mkdtemp(join(tmpdir(), "ossie-demo-screen-051-"));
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
    const response = await fetch(`${server.url.origin}/api/contents/${id}/demo-screen-operations/${op}${body ? "" : `?generation=${generation}`}`, {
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
function createProposal(doc: Y.Doc, assetId: string, revision = 1) {
    return { generation: 1, action: 'create' as const, screenId: null, screen: { assetId, title: ' New Screen ', altText: ' Purple workspace ' }, placement: { chapterId: canonical(doc).chapters[0]!.id, previousScreenId: null, nextScreenId: null }, expectedRevision: revision, sourceOperationId: null, expectedOperationId: null };
}
test('Member inserts first Library Screen with verified dimensions and no invented Guide', async () => {
    const s = await setup('demo-screen-create'), media = await image(s), a = connect(s.other.client, s.id);
    try {
        await a.ready();
        const op = crypto.randomUUID(), saved = await request(s.id, op, s.other.client, createProposal(a.doc, media.assetId));
        expect(saved.status).toBe(200);
        expect(saved.data.operation).toMatchObject({ operationId: op, action: 'create', sourceOperationId: null, generation: 1, revision: 2 });
        expect(saved.data.draft.chapters[0].screens[0]).toMatchObject({ title: 'New Screen', altText: 'Purple workspace', assetId: media.assetId, width: 9, height: 7, fit: 'contain', overlays: [] });
    }
    finally {
        await a.close();
    }
});
import { editDraftLabel, demoScreenRecords, demoScreenPlacement, canonicalInitialDemoScreen, type DemoScreenProposal } from '@ossie/shared';
import { commitDemoScreenOperation } from './demo-screen-operations';
function inverse(saved: {
    operation: {
        screenId: string;
        placement: DemoScreenProposal['placement'];
        operationId: string;
    };
}, source: string, action: 'remove' | 'restore'): DemoScreenProposal {
    return { generation: 1, action, screenId: saved.operation.screenId, screen: null, placement: saved.operation.placement, expectedRevision: null, sourceOperationId: source, expectedOperationId: saved.operation.operationId };
}
async function durable(id: string) { return (await fixture.db `SELECT c.revision,c.generation,d.encoded_state FROM contents c JOIN content_drafts d ON d.content_id=c.id WHERE c.id=${id}`)[0]; }
async function counts(id: string) { return { history: (await fixture.db `SELECT id FROM content_history WHERE content_id=${id}`).length, audit: (await fixture.db `SELECT id FROM audit_events WHERE target_id=${id}`).length, operations: (await fixture.db `SELECT id FROM demo_screen_operations WHERE content_id=${id}`).length }; }
async function raw(s: Awaited<ReturnType<typeof setup>>, change: (doc: Y.Doc) => void) {
    const saved = await durable(s.id), doc = new Y.Doc();
    try {
        Y.applyUpdate(doc, new Uint8Array(saved.encoded_state));
        const vector = Y.encodeStateVector(doc);
        change(doc);
        return await commitCollaborationUpdate(fixture.db, s.auth, s.id, 1, Y.encodeStateAsUpdate(doc, vector), saved.revision);
    }
    finally {
        doc.destroy();
    }
}
async function settle(a: ReturnType<typeof connect>) { await Bun.sleep(60); await waitFor(() => !a.provider.hasUnsyncedChanges, 'native ACK'); }
test('Member insertion Undo and Redo preserve native containers, own label chronology and peer Summary', async () => {
    const s = await setup('demo-screen-history'), media = await image(s), a = connect(s.other.client, s.id), b = connect(s.actor.client, s.id);
    try {
        await a.ready();
        await b.ready();
        const op = crypto.randomUUID(), body = createProposal(a.doc, media.assetId), saved = await request(s.id, op, s.other.client, body);
        expect(saved.status).toBe(200);
        const id = saved.data.operation.screenId;
        await waitFor(() => demoScreenRecords(a.doc).length === 1 && demoScreenRecords(b.doc).length === 1, 'Screen fanout');
        const map = (a.doc.getMap('draft').get('screens') as Y.Map<Y.Map<unknown>>).get(id)!, parts = ['title', 'altText', 'overlayOrder'].map(k => map.get(k));
        const origin = {}, undo = new Y.UndoManager(a.doc.getMap('draft'), { trackedOrigins: new Set([origin]) });
        editDraftLabel(a.doc, { type: 'screen', id, field: 'title' }, 'Own revised title', origin);
        await settle(a);
        undo.undo();
        await settle(a);
        undo.destroy();
        editDraftLabel(b.doc, { type: 'draft', field: 'summary' }, 'Peer Summary survives', {});
        await settle(b);
        await waitFor(() => canonical(a.doc).summary === 'Peer Summary survives', 'peer Summary');
        const hidden = await request(s.id, crypto.randomUUID(), s.other.client, inverse(saved.data, op, 'remove'));
        expect(hidden.status).toBe(200);
        expect(hidden.data.draft.chapters[0].screens).toEqual([]);
        expect(hidden.data.draft.summary).toBe('Peer Summary survives');
        expect((await fixture.db `SELECT asset_id FROM media_references WHERE reference_id=${s.id} AND reference_kind='draft' AND asset_id=${media.assetId}`).length).toBe(1);
        editDraftLabel(b.doc, { type: 'draft', field: 'summary' }, 'Peer Summary after hidden Screen', {});
        await settle(b);
        const latestHistory = (await fixture.db `SELECT id::text FROM content_history WHERE content_id=${s.id} ORDER BY revision DESC LIMIT 1`)[0];
        expect((await fixture.db `SELECT asset_id FROM media_references WHERE asset_id=${media.assetId} AND reference_kind='draft' AND reference_id=${s.id}`).length).toBe(1);
        expect((await fixture.db `SELECT asset_id FROM media_references WHERE asset_id=${media.assetId} AND reference_kind='history' AND reference_id=${latestHistory.id}`).length).toBe(1);
        const restored = await request(s.id, crypto.randomUUID(), s.other.client, inverse(hidden.data, op, 'restore'));
        expect(restored.status).toBe(200);
        await waitFor(() => canonical(a.doc).chapters[0]!.screens.length === 1, 'restore fanout');
        expect((a.doc.getMap('draft').get('screens') as Y.Map<Y.Map<unknown>>).get(id)).toBe(map);
        expect(parts.every((value, index) => map.get(['title', 'altText', 'overlayOrder'][index]!) === value)).toBe(true);
        expect(saved.data.operation.screenDigest).toBe(createHash('sha256').update(canonicalInitialDemoScreen(id, body.screen, 9, 7)).digest('hex'));
        expect((await request(s.id, crypto.randomUUID(), s.actor.client, inverse(restored.data, op, 'remove'))).status).toBe(409);
    }
    finally {
        await a.close();
        await b.close();
    }
});
test('foreign equal-value label ownership is durable without an audit and later own rewrites cannot mask it', async () => {
    const s = await setup('demo-screen-foreign'), media = await image(s), a = connect(s.other.client, s.id), b = connect(s.actor.client, s.id);
    try {
        await a.ready();
        await b.ready();
        const op = crypto.randomUUID(), saved = await request(s.id, op, s.other.client, createProposal(a.doc, media.assetId));
        const id = saved.data.operation.screenId;
        await waitFor(() => demoScreenRecords(b.doc).length === 1, 'peer Screen');
        const before = await counts(s.id);
        const title = (b.doc.getMap('draft').get('screens') as Y.Map<Y.Map<unknown>>).get(id)!.get('title') as Y.Text;
        b.doc.transact(() => { const value = title.toString(); title.delete(0, title.length); title.insert(0, value); }, {});
        await settle(b);
        await waitFor(async () => !!(await fixture.db `SELECT sequence FROM demo_screen_watermarks WHERE content_id=${s.id} AND screen_id=${id} AND actor_id=${s.actor.userId}`)[0], 'foreign watermark');
        expect(await counts(s.id)).toEqual(before);
        expect((await durable(s.id)).revision).toBe(2);
        const own = (a.doc.getMap('draft').get('screens') as Y.Map<Y.Map<unknown>>).get(id)!.get('title') as Y.Text;
        a.doc.transact(() => { const value = own.toString(); own.delete(0, own.length); own.insert(0, value); }, {});
        await settle(a);
        const bytes = Buffer.from((await durable(s.id)).encoded_state);
        expect((await request(s.id, crypto.randomUUID(), s.other.client, inverse(saved.data, op, 'remove'))).status).toBe(409);
        expect(Buffer.from((await durable(s.id)).encoded_state)).toEqual(bytes);
    }
    finally {
        await a.close();
        await b.close();
    }
});
test('harmless temporary peer insert/delete preserves surviving ownership and permits actor Undo', async () => {
    const s = await setup('demo-screen-harmless'), media = await image(s), a = connect(s.other.client, s.id), b = connect(s.actor.client, s.id);
    try {
        await a.ready();
        await b.ready();
        const op = crypto.randomUUID(), saved = await request(s.id, op, s.other.client, createProposal(a.doc, media.assetId));
        const id = saved.data.operation.screenId;
        await waitFor(() => demoScreenRecords(b.doc).length === 1, 'peer Screen');
        const title = (b.doc.getMap('draft').get('screens') as Y.Map<Y.Map<unknown>>).get(id)!.get('title') as Y.Text;
        b.doc.transact(() => { title.insert(1, '!'); title.delete(1, 1); }, {});
        await settle(b);
        expect((await fixture.db `SELECT actor_id FROM demo_screen_watermarks WHERE content_id=${s.id} AND actor_id=${s.actor.userId}`).length).toBe(0);
        expect((await request(s.id, crypto.randomUUID(), s.other.client, inverse(saved.data, op, 'remove'))).status).toBe(200);
    }
    finally {
        await a.close();
        await b.close();
    }
});
test('raw lifecycle/asset/order/container escapes and hidden equal-value label rewrites reject atomically', async () => {
    const s = await setup('demo-screen-raw'), media = await image(s), a = connect(s.actor.client, s.id);
    try {
        await a.ready();
        const op = crypto.randomUUID(), saved = await request(s.id, op, s.actor.client, createProposal(a.doc, media.assetId)), id = saved.data.operation.screenId;
        const before = Buffer.from((await durable(s.id)).encoded_state);
        for (const change of [
            (doc: Y.Doc) => { (doc.getMap('draft').get('screens') as Y.Map<Y.Map<unknown>>).get(id)!.set('deleted', true); },
            (doc: Y.Doc) => { (doc.getMap('draft').get('screens') as Y.Map<Y.Map<unknown>>).get(id)!.set('assetId', createId()); },
            (doc: Y.Doc) => { const screen = (doc.getMap('draft').get('screens') as Y.Map<Y.Map<unknown>>).get(id)!; screen.set('title', new Y.Text('New Screen')); },
            (doc: Y.Doc) => { const chapter = [...(doc.getMap('draft').get('chapters') as Y.Map<Y.Map<unknown>>).values()][0]!, order = chapter.get('screenOrder') as Y.Array<string>; order.delete(0, 1); order.insert(0, [id]); },
        ]) {
            await expect(raw(s, change)).rejects.toThrow();
            expect(Buffer.from((await durable(s.id)).encoded_state)).toEqual(before);
        }
        expect((await request(s.id, crypto.randomUUID(), s.actor.client, inverse(saved.data, op, 'remove'))).status).toBe(200);
        const hidden = Buffer.from((await durable(s.id)).encoded_state);
        await expect(raw(s, doc => { const title = (doc.getMap('draft').get('screens') as Y.Map<Y.Map<unknown>>).get(id)!.get('title') as Y.Text; const value = title.toString(); title.delete(0, title.length); title.insert(0, value); })).rejects.toThrow();
        expect(Buffer.from((await durable(s.id)).encoded_state)).toEqual(hidden);
    }
    finally {
        await a.close();
    }
});
test('Hide requires no image but restoration verifies missing original, dimensions and durable SHA without upload cap', async () => {
    const s = await setup('demo-screen-media'), media = await image(s), a = connect(s.actor.client, s.id);
    try {
        await a.ready();
        const op = crypto.randomUUID(), saved = await request(s.id, op, s.actor.client, createProposal(a.doc, media.assetId));
        await unlink(join(storageRoot, media.key));
        const hidden = await request(s.id, crypto.randomUUID(), s.actor.client, inverse(saved.data, op, 'remove'));
        expect(hidden.status).toBe(200);
        const before = await counts(s.id);
        expect((await request(s.id, crypto.randomUUID(), s.actor.client, inverse(hidden.data, op, 'restore'))).status).toBe(409);
        expect(await counts(s.id)).toEqual(before);
        await writeMediaFile({ storageRoot, maxFileBytes: 1 }, media.key, media.bytes);
        await fixture.db `UPDATE media_assets SET width=10 WHERE id=${media.assetId}`;
        expect((await request(s.id, crypto.randomUUID(), s.actor.client, inverse(hidden.data, op, 'restore'))).status).toBe(409);
        await fixture.db `UPDATE media_assets SET width=9 WHERE id=${media.assetId}`;
        const row = await durable(s.id), result = await commitDemoScreenOperation(fixture.db, { storageRoot, maxFileBytes: 1 }, s.auth, s.id, crypto.randomUUID(), inverse(hidden.data, op, 'restore'), row.revision, async () => { });
        expect(result.operation.action).toBe('restore');
        expect(result.draft.chapters[0]!.screens[0]!.assetId).toBe(media.assetId);
    }
    finally {
        await a.close();
    }
});
test('fresh revision/gap and scoped destination validation reject without phantom Screens', async () => {
    const s = await setup('demo-screen-fences'), media = await image(s), foreign = await setup('demo-screen-foreign-asset'), foreignImage = await image(foreign), a = connect(s.actor.client, s.id);
    try {
        await a.ready();
        const body = createProposal(a.doc, media.assetId), before = await counts(s.id);
        for (const [proposal, status] of [
            [{ ...body, expectedRevision: 9 }, 409],
            [{ ...body, placement: { ...body.placement, nextScreenId: createId() } }, 409],
            [{ ...body, screen: { ...body.screen, assetId: foreignImage.assetId } }, 404],
            [{ ...body, screen: { ...body.screen, assetId: createId() } }, 404],
            [{ ...body, screen: { ...body.screen, width: 9 } }, 422],
            [{ ...body, placement: { ...body.placement, chapterId: [body.placement.chapterId] } }, 422],
        ] as [
            object,
            number
        ][]) {
            expect((await request(s.id, crypto.randomUUID(), s.actor.client, proposal)).status).toBe(status);
            expect(await counts(s.id)).toEqual(before);
        }
        await unlink(join(storageRoot, media.key));
        await writeMediaFile({ storageRoot, maxFileBytes: 1000 }, media.key, Buffer.from('corrupt'));
        expect((await request(s.id, crypto.randomUUID(), s.actor.client, body)).status).toBe(409);
        expect(await counts(s.id)).toEqual(before);
    }
    finally {
        await a.close();
    }
});
test('exact cold and older-generation receipt recovery precedes room/media fences but retains current authority', async () => {
    const s = await setup('demo-screen-recovery'), media = await image(s), a = connect(s.other.client, s.id), op = crypto.randomUUID();
    try {
        await a.ready();
        const body = createProposal(a.doc, media.assetId);
        const saved = await request(s.id, op, s.other.client, body);
        expect(saved.status).toBe(200);
        await a.close();
        await unlink(join(storageRoot, media.key));
        const before = await counts(s.id);
        const replay = await request(s.id, op, s.other.client, body);
        expect(replay.status).toBe(200);
        expect(replay.data.recovered).toBe(true);
        expect(replay.data.operation).toEqual(saved.data.operation);
        expect((await request(s.id, crypto.randomUUID(), s.other.client, body)).status).toBe(503);
        const status = await request(s.id, op, s.other.client);
        expect(status.data.operation).toEqual(saved.data.operation);
        expect((await request(s.id, op, s.actor.client)).data.operation).toBeNull();
        expect((await request(s.id, op, s.other.client, { ...body, screen: { ...body.screen, title: 'Changed payload' } })).status).toBe(409);
        await fixture.db `UPDATE contents SET generation=2 WHERE id=${s.id}`;
        await fixture.db `UPDATE content_drafts SET generation=2 WHERE content_id=${s.id}`;
        const old = await request(s.id, op, s.other.client);
        expect(old.status).toBe(200);
        expect(old.data.operation.generation).toBe(1);
        expect(old.data.content.generation).toBe(2);
        const recovered = await request(s.id, op, s.other.client, body);
        expect(recovered.status).toBe(200);
        expect(recovered.data.recovered).toBe(true);
        expect((await request(s.id, crypto.randomUUID(), s.other.client)).status).toBe(409);
        expect(await counts(s.id)).toEqual(before);
        await fixture.db `DELETE FROM project_memberships WHERE project_id=${s.projectId} AND user_id=${s.other.userId}`;
        expect([403, 404]).toContain((await request(s.id, op, s.other.client)).status);
    }
    finally {
        if (!a.doc.isDestroyed)
            await a.close();
    }
});
test('operation admission queues exact status behind a partial body and lost response has one durable action', async () => {
    const s = await setup('demo-screen-stream'), media = await image(s), a = connect(s.actor.client, s.id);
    let nonowner: Awaited<ReturnType<typeof createCollaboration>> | undefined;
    try {
        await a.ready();
        const op = crypto.randomUUID(), body = createProposal(a.doc, media.assetId);
        let controller!: ReadableStreamDefaultController<Uint8Array>;
        const stream = new ReadableStream<Uint8Array>({ start(value) { controller = value; } }), entered = new Promise<void>(resolve => { admitted = resolve; });
        const post = fetch(`${server.url.origin}/api/contents/${s.id}/demo-screen-operations/${op}`, { method: 'POST', headers: { cookie: s.actor.client.cookie, origin: fixture.origin, 'content-type': 'application/json' }, body: stream, duplex: 'half' } as RequestInit);
        controller.enqueue(new TextEncoder().encode('{'));
        await entered;
        let resolved = false;
        const status = request(s.id, op, s.actor.client).then(value => { resolved = true; return value; });
        await Bun.sleep(80);
        expect(resolved).toBe(false);
        controller.enqueue(new TextEncoder().encode(JSON.stringify(body).slice(1)));
        controller.close();
        expect((await post).status).toBe(200);
        const checked = await status;
        expect(checked.status).toBe(200);
        expect(checked.data.operation.operationId).toBe(op);
        expect(await counts(s.id)).toEqual({ history: 2, audit: 2, operations: 1 });
        nonowner = await createCollaboration(fixture.db, fixture.origin);
        const otherApi = createApi(fixture.db, fixture.origin, undefined, nonowner);
        const unavailable = await otherApi(new Request(`${fixture.origin}/api/contents/${s.id}/demo-screen-operations/${crypto.randomUUID()}?generation=1`, { headers: { cookie: s.actor.client.cookie } }));
        expect(unavailable.status).toBe(503);
    }
    finally {
        admitted = null;
        await nonowner?.close();
        await a.close();
    }
});
test('audit failure and final lease rejection roll back bytes, references, watermark and receipt together', async () => {
    const s = await setup('demo-screen-rollback'), media = await image(s), doc = new Y.Doc();
    Y.applyUpdate(doc, buildBlankDraft('demo', 'unused', '').state);
    try {
        const stored = await durable(s.id);
        doc.destroy();
        const proposalDoc = new Y.Doc();
        Y.applyUpdate(proposalDoc, new Uint8Array(stored.encoded_state));
        const body = createProposal(proposalDoc, media.assetId);
        proposalDoc.destroy();
        const before = await counts(s.id), bytes = Buffer.from(stored.encoded_state);
        await fixture.db.unsafe(`CREATE FUNCTION reject_demo_screen_audit() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN IF NEW.operation='content.draft.demo_screen_created' THEN RAISE EXCEPTION 'Synthetic audit failure'; END IF; RETURN NEW; END $$`);
        await fixture.db.unsafe('CREATE TRIGGER reject_demo_screen_audit BEFORE INSERT ON audit_events FOR EACH ROW EXECUTE FUNCTION reject_demo_screen_audit()');
        try {
            await expect(commitDemoScreenOperation(fixture.db, { storageRoot, maxFileBytes: 1 }, s.auth, s.id, crypto.randomUUID(), body, 1, async () => { })).rejects.toThrow();
        }
        finally {
            await fixture.db.unsafe('DROP TRIGGER reject_demo_screen_audit ON audit_events');
            await fixture.db.unsafe('DROP FUNCTION reject_demo_screen_audit()');
        }
        let reached = false;
        await expect(commitDemoScreenOperation(fixture.db, { storageRoot, maxFileBytes: 1 }, s.auth, s.id, crypto.randomUUID(), body, 1, async () => { reached = true; throw new Error('Synthetic lease lost'); })).rejects.toThrow('Synthetic lease lost');
        expect(reached).toBe(true);
        expect(await counts(s.id)).toEqual(before);
        expect(Buffer.from((await durable(s.id)).encoded_state)).toEqual(bytes);
        expect((await fixture.db `SELECT screen_id FROM demo_screen_watermarks WHERE content_id=${s.id}`).length).toBe(0);
        expect((await fixture.db `SELECT asset_id FROM media_references WHERE reference_id=${s.id}`).length).toBe(0);
    }
    finally {
        if (!doc.isDestroyed)
            doc.destroy();
    }
});
test('strict live receipts and purge clear private snapshots/anchors and hidden media claims', async () => {
    const s = await setup('demo-screen-purge'), media = await image(s), a = connect(s.actor.client, s.id), op = crypto.randomUUID();
    try {
        await a.ready();
        const saved = await request(s.id, op, s.actor.client, createProposal(a.doc, media.assetId));
        expect(saved.status).toBe(200);
        expect((await request(s.id, crypto.randomUUID(), s.actor.client, inverse(saved.data, op, 'remove'))).status).toBe(200);
    }
    finally {
        await a.close();
    }
    for (const field of ['generation', 'action', 'screen_digest', 'proposal_digest', 'revision', 'initial_screen', 'causal_anchor'])
        await expect((async () => await fixture.db.unsafe(`UPDATE demo_screen_operations SET ${field}=NULL WHERE operation_id=$1::uuid`, [op]))()).rejects.toThrow();
    await fixture.db.begin(tx => purgeProjectContents(tx, s.projectId));
    const rows = await fixture.db `SELECT actor_id::text,operation_id::text,project_id,content_id,screen_id,placement,initial_screen,causal_anchor,screen_digest FROM demo_screen_operations WHERE actor_id=${s.actor.userId}`;
    expect(rows).toHaveLength(2);
    for (const row of rows)
        expect(row).toMatchObject({ project_id: null, content_id: null, screen_id: null, placement: null, initial_screen: null, causal_anchor: null, screen_digest: null });
    expect((await fixture.db `SELECT screen_id FROM demo_screen_watermarks WHERE content_id=${s.id}`).length).toBe(0);
    expect((await fixture.db `SELECT asset_id FROM media_references WHERE reference_id=${s.id}`).length).toBe(0);
});
test('Library insertion preserves legacy captured Guide destinations and labels in a populated Demo', async () => {
    const s = await setup('demo-screen-captured'), media = await image(s);
    const bootstrap = buildCaptureDraft('demo', 'Captured Demo', '', [{ assetId: media.assetId, width: 9, height: 7, instruction: 'First target', altText: 'Image first', sourceUrl: null, click: { x: .2, y: .3 } }, { assetId: media.assetId, width: 9, height: 7, instruction: 'Finish target', altText: 'Image last', sourceUrl: null, click: { x: .8, y: .7 } }]);
    const created = await fixture.db.begin(tx => createContent(tx, s.auth, { id: s.projectId, organizationId: s.org }, bootstrap, 'capture', [media.assetId])), id = created.content.id as string, a = connect(s.other.client, id);
    try {
        await a.ready();
        const draft = canonical(a.doc), chapter = draft.chapters[0]!, op = crypto.randomUUID();
        const p = { ...createProposal(a.doc, media.assetId), placement: { chapterId: chapter.id, previousScreenId: chapter.screens[0]!.id, nextScreenId: chapter.screens[1]!.id } };
        const saved = await request(id, op, s.other.client, p);
        expect(saved.status).toBe(200);
        expect(saved.data.draft.chapters[0].screens[0]).toEqual(chapter.screens[0]);
        expect(saved.data.draft.chapters[0].screens[2]).toEqual(chapter.screens[1]);
        const hidden = await request(id, crypto.randomUUID(), s.other.client, inverse(saved.data, op, 'remove'));
        expect(hidden.status).toBe(200);
        expect(hidden.data.draft).toEqual(draft);
        const restored = await request(id, crypto.randomUUID(), s.other.client, inverse(hidden.data, op, 'restore'));
        expect(restored.status).toBe(200);
        expect(restored.data.draft.chapters[0].screens[0].overlays[0].destination).toEqual({ type: 'next' });
        expect(restored.data.draft.chapters[0].screens[2].overlays[0].destination).toEqual({ type: 'finish' });
    }
    finally {
        await a.close();
    }
});
test('fresh Member authority after a Project lock wait rejects queued insertion atomically', async () => {
    const s = await setup('demo-screen-authority-wait'), media = await image(s), a = connect(s.other.client, s.id);
    try {
        await a.ready();
        const proposal = createProposal(a.doc, media.assetId);
        let release!: () => void, locked!: () => void;
        const acquired = new Promise<void>(resolve => { locked = resolve; }), unlock = new Promise<void>(resolve => { release = resolve; });
        const lock = fixture.db.begin(async (tx) => { await tx `SELECT id FROM projects WHERE id=${s.projectId} FOR UPDATE`; locked(); await unlock; await tx `DELETE FROM project_memberships WHERE project_id=${s.projectId} AND user_id=${s.other.userId}`; });
        await acquired;
        const pending = request(s.id, crypto.randomUUID(), s.other.client, proposal);
        await Bun.sleep(60);
        release();
        await lock;
        expect([403, 404]).toContain((await pending).status);
        expect(await counts(s.id)).toEqual({ history: 1, audit: 1, operations: 0 });
    }
    finally {
        await a.close();
    }
});
test('final session expiry is reached after persistence and rolls back the entire insertion', async () => {
    const s = await setup('demo-screen-expiry'), media = await image(s), stored = await durable(s.id), doc = new Y.Doc();
    Y.applyUpdate(doc, new Uint8Array(stored.encoded_state));
    const body = createProposal(doc, media.assetId);
    doc.destroy();
    await fixture.db `UPDATE sessions SET expires_at=clock_timestamp()+interval '1 second' WHERE id=${s.auth.id}`;
    let reached = false;
    await expect(commitDemoScreenOperation(fixture.db, { storageRoot, maxFileBytes: 1 }, s.auth, s.id, crypto.randomUUID(), body, 1, async () => { reached = true; await Bun.sleep(1100); })).rejects.toThrow();
    expect(reached).toBe(true);
    expect(await counts(s.id)).toEqual({ history: 1, audit: 1, operations: 0 });
    expect(Buffer.from((await durable(s.id)).encoded_state)).toEqual(Buffer.from(stored.encoded_state));
    expect((await fixture.db `SELECT screen_id FROM demo_screen_watermarks WHERE content_id=${s.id}`).length).toBe(0);
});
test('a crafted inverse cannot rebase the immutable insertion gap after a peer adds an adjacent Screen', async () => {
    const s = await setup('demo-screen-source-gap'), media = await image(s), a = connect(s.actor.client, s.id), b = connect(s.other.client, s.id);
    try {
        await a.ready();
        await b.ready();
        const op = crypto.randomUUID(), saved = await request(s.id, op, s.actor.client, createProposal(a.doc, media.assetId));
        expect(saved.status).toBe(200);
        await waitFor(() => demoScreenRecords(b.doc).length === 1, 'first Screen at peer');
        const first = saved.data.operation.screenId, second = await request(s.id, crypto.randomUUID(), s.other.client, { ...createProposal(b.doc, media.assetId, 2), placement: { chapterId: saved.data.operation.placement.chapterId, previousScreenId: first, nextScreenId: null } });
        expect(second.status).toBe(200);
        const before = await durable(s.id), records = await counts(s.id);
        const tampered = { ...inverse(saved.data, op, 'remove'), placement: { ...saved.data.operation.placement, nextScreenId: second.data.operation.screenId } };
        expect((await request(s.id, crypto.randomUUID(), s.actor.client, tampered)).status).toBe(409);
        expect(Buffer.from((await durable(s.id)).encoded_state)).toEqual(Buffer.from(before.encoded_state));
        expect(await counts(s.id)).toEqual(records);
    }
    finally {
        await a.close();
        await b.close();
    }
});
