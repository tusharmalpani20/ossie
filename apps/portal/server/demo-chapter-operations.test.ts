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
    storageRoot = await mkdtemp(join(tmpdir(), "ossie-demo-chapter-052-"));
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
    const response = await fetch(`${server.url.origin}/api/contents/${id}/demo-chapter-operations/${op}${body ? "" : `?generation=${generation}`}`, {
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
test('Member creates named empty Chapter without phantom Screens', async () => {
    const s = await setup('demo-chapter-create'), a = connect(s.other.client, s.id);
    try {
        await a.ready();
        const d = canonical(a.doc), saved = await request(s.id, crypto.randomUUID(), s.other.client, { generation: 1, action: 'create', chapterId: null, chapter: { title: ' Later ' }, placement: { previousChapterId: d.chapters[0]!.id, nextChapterId: null }, expectedRevision: 1, sourceOperationId: null, expectedOperationId: null });
        expect(saved.status).toBe(200);
        expect(saved.data.draft.chapters.map((c: any) => ({ title: c.title, screens: c.screens }))).toEqual([{ title: 'Workflow', screens: [] }, { title: 'Later', screens: [] }]);
    }
    finally {
        await a.close();
    }
});
import { createHash } from 'node:crypto';
import { editDraftLabel, demoChapterRecords, canonicalInitialDemoChapter, type DemoChapterProposal, type DemoScreenProposal } from '@ossie/shared';
import { commitDemoChapterOperation } from './demo-chapter-operations';
async function durable(id: string) { return (await fixture.db `SELECT c.revision,c.generation,d.encoded_state FROM contents c JOIN content_drafts d ON d.content_id=c.id WHERE c.id=${id}`)[0]; }
async function counts(id: string) { return { history: (await fixture.db `SELECT id FROM content_history WHERE content_id=${id}`).length, audit: (await fixture.db `SELECT id FROM audit_events WHERE target_id=${id}`).length, operations: (await fixture.db `SELECT id FROM demo_chapter_operations WHERE content_id=${id}`).length }; }
function chapterProposal(doc: Y.Doc, revision = 1): DemoChapterProposal { return { generation: 1, action: 'create', chapterId: null, chapter: { title: ' Later ' }, placement: { previousChapterId: canonical(doc).chapters.at(-1)!.id, nextChapterId: null }, expectedRevision: revision, sourceOperationId: null, expectedOperationId: null }; }
function inverse(saved: any, source: string, action: 'remove' | 'restore'): DemoChapterProposal { return { generation: 1, action, chapterId: saved.operation.chapterId, chapter: null, placement: saved.operation.placement, expectedRevision: null, sourceOperationId: source, expectedOperationId: saved.operation.operationId }; }
async function image(s: Awaited<ReturnType<typeof setup>>, color = "#8956c9") {
    const bytes = await sharp({ create: { width: 9, height: 7, channels: 4, background: color } }).png().toBuffer(), assetId = createId(), key = newStorageKey();
    await writeMediaFile({ storageRoot, maxFileBytes: 10000 }, key, bytes);
    await fixture.db `INSERT INTO media_assets(id,project_id,creator_id,filename,title,sha256,mime_type,byte_size,width,height,original_key,thumbnail_key) VALUES(${assetId},${s.projectId},${s.actor.userId},'screen.png','Screen image',${createHash('sha256').update(bytes).digest('hex')},'image/png',${bytes.length},9,7,${key},${newStorageKey()})`;
    return { assetId, key };
}
async function screenRequest(id: string, op: string, client: Client, body: DemoScreenProposal) { const response = await fetch(`${server.url.origin}/api/contents/${id}/demo-screen-operations/${op}`, { method: 'POST', headers: { cookie: client.cookie, origin: fixture.origin, 'content-type': 'application/json' }, body: JSON.stringify(body) }); return { status: response.status, data: await response.json() }; }
function screenCreate(chapterId: string, assetId: string, revision: number): DemoScreenProposal { return { generation: 1, action: 'create', screenId: null, screen: { assetId, title: 'Screen', altText: 'Purple image' }, placement: { chapterId, previousScreenId: null, nextScreenId: null }, expectedRevision: revision, sourceOperationId: null, expectedOperationId: null }; }
function screenInverse(saved: any, source: string, action: 'remove' | 'restore'): DemoScreenProposal { return { generation: 1, action, screenId: saved.operation.screenId, screen: null, placement: saved.operation.placement, expectedRevision: null, sourceOperationId: source, expectedOperationId: saved.operation.operationId }; }
async function raw(s: Awaited<ReturnType<typeof setup>>, actor: 'actor' | 'other', change: (doc: Y.Doc) => void) {
    const auth = (await fixture.db `SELECT s.id::text,user_id::text,u.name,u.email,active_organization_id::text FROM sessions s JOIN users u ON u.id=s.user_id WHERE user_id=${s[actor].userId} AND kind='portal'`)[0] as Session;
    const row = await durable(s.id), doc = new Y.Doc();
    try {
        Y.applyUpdate(doc, new Uint8Array(row.encoded_state));
        const vector = Y.encodeStateVector(doc);
        change(doc);
        return await commitCollaborationUpdate(fixture.db, auth, s.id, 1, Y.encodeStateAsUpdate(doc, vector), row.revision, async () => { });
    }
    finally {
        doc.destroy();
    }
}
test('own Chapter/Screen Undo and reverse Redo preserve hidden originals and native containers', async () => {
    const s = await setup('chapter-screen-own'), media = await image(s), a = connect(s.other.client, s.id);
    try {
        await a.ready();
        const source = crypto.randomUUID(), created = await request(s.id, source, s.other.client, chapterProposal(a.doc));
        expect(created.status).toBe(200);
        const chapterId = created.data.operation.chapterId, initial = new Y.Doc();
        Y.applyUpdate(initial, Buffer.from(created.data.stateBase64, 'base64'));
        const map = (initial.getMap('draft').get('chapters') as Y.Map<Y.Map<unknown>>).get(chapterId)!, ids = [map._item!.id, (map.get('title') as Y.Text)._item!.id, (map.get('screenOrder') as Y.Array<string>)._item!.id];
        initial.destroy();
        const screenSource = crypto.randomUUID(), screen = await screenRequest(s.id, screenSource, s.other.client, screenCreate(chapterId, media.assetId, 2));
        expect(screen.status).toBe(200);
        expect((await request(s.id, crypto.randomUUID(), s.other.client, inverse(created.data, source, 'remove'))).status).toBe(409);
        const hiddenScreen = await screenRequest(s.id, crypto.randomUUID(), s.other.client, screenInverse(screen.data, screenSource, 'remove'));
        expect(hiddenScreen.status).toBe(200);
        const hidden = await request(s.id, crypto.randomUUID(), s.other.client, inverse(created.data, source, 'remove'));
        expect(hidden.status).toBe(200);
        expect(hidden.data.draft.chapters).toHaveLength(1);
        const noParent = await screenRequest(s.id, crypto.randomUUID(), s.other.client, screenInverse(hiddenScreen.data, screenSource, 'restore'));
        expect(noParent.status).toBe(409);
        const restored = await request(s.id, crypto.randomUUID(), s.other.client, inverse(hidden.data, source, 'restore'));
        expect(restored.status).toBe(200);
        const restoredScreen = await screenRequest(s.id, crypto.randomUUID(), s.other.client, screenInverse(hiddenScreen.data, screenSource, 'restore'));
        expect(restoredScreen.status).toBe(200);
        expect(restoredScreen.data.draft.chapters[1].screens[0].id).toBe(screen.data.operation.screenId);
        const current = new Y.Doc();
        try {
            Y.applyUpdate(current, new Uint8Array((await durable(s.id)).encoded_state));
            const retained = (current.getMap('draft').get('chapters') as Y.Map<Y.Map<unknown>>).get(chapterId)!;
            expect([retained._item!.id, (retained.get('title') as Y.Text)._item!.id, (retained.get('screenOrder') as Y.Array<string>)._item!.id]).toEqual(ids);
        }
        finally {
            current.destroy();
        }
        expect((await fixture.db `SELECT asset_id::text FROM media_references WHERE reference_kind='draft' AND reference_id=${s.id}`).map((r: any) => r.asset_id)).toEqual([media.assetId]);
    }
    finally {
        await a.close();
    }
});
test('foreign Screen create/remove leaves lasting parent barrier although Chapter is empty again', async () => {
    const s = await setup('chapter-screen-peer'), media = await image(s), a = connect(s.actor.client, s.id);
    try {
        await a.ready();
        const source = crypto.randomUUID(), created = await request(s.id, source, s.actor.client, chapterProposal(a.doc));
        const screenSource = crypto.randomUUID(), screen = await screenRequest(s.id, screenSource, s.other.client, screenCreate(created.data.operation.chapterId, media.assetId, 2));
        expect(screen.status).toBe(200);
        expect((await screenRequest(s.id, crypto.randomUUID(), s.other.client, screenInverse(screen.data, screenSource, 'remove'))).status).toBe(200);
        const before = await counts(s.id), bytes = Buffer.from((await durable(s.id)).encoded_state);
        expect((await request(s.id, crypto.randomUUID(), s.actor.client, inverse(created.data, source, 'remove'))).status).toBe(409);
        expect(await counts(s.id)).toEqual(before);
        expect(Buffer.from((await durable(s.id)).encoded_state)).toEqual(bytes);
    }
    finally {
        await a.close();
    }
});
test('foreign parent Chapter hide/restore blocks original Screen Redo without resetting its anchor', async () => {
    const s = await setup('screen-chapter-peer'), media = await image(s), a = connect(s.actor.client, s.id);
    try {
        await a.ready();
        const chapterSource = crypto.randomUUID(), created = await request(s.id, chapterSource, s.actor.client, chapterProposal(a.doc));
        const screenSource = crypto.randomUUID(), screen = await screenRequest(s.id, screenSource, s.other.client, screenCreate(created.data.operation.chapterId, media.assetId, 2));
        expect(screen.status).toBe(200);
        const hiddenScreen = await screenRequest(s.id, crypto.randomUUID(), s.other.client, screenInverse(screen.data, screenSource, 'remove'));
        expect(hiddenScreen.status).toBe(200);
        // The parent actor cannot Undo its own insertion after foreign population. Use a second empty parent
        // lifecycle source only when it has no foreign watermark: foreign Screen's own prior effect is still
        // correctly a barrier. Test propagation directly through the trusted SQL persistence boundary below.
        const stored = await durable(s.id), doc = new Y.Doc();
        try {
            Y.applyUpdate(doc, new Uint8Array(stored.encoded_state));
            const map = (doc.getMap('draft').get('chapters') as Y.Map<Y.Map<unknown>>).get(created.data.operation.chapterId)!;
            const { collaborationScratch, persistCollaborationDraft, lockedDraft } = await import('./collaboration-store');
            for (const deleted of [true, false]) {
                const before = await durable(s.id), previous = collaborationScratch(new Uint8Array(before.encoded_state));
                const root = doc.getMap('draft'), order = root.get('chapterOrder') as Y.Array<string>;
                doc.transact(() => {
                    map.set('deleted', deleted);
                    if (deleted)
                        order.delete(1, 1);
                    else
                        order.push([created.data.operation.chapterId]);
                });
                await fixture.db.begin(async (tx) => { const row = await lockedDraft(tx, s.auth, s.id, 1); await persistCollaborationDraft(tx, s.auth, s.id, 1, row, previous, collaborationScratch(Y.encodeStateAsUpdate(doc)), 'content.draft.demo_chapter_test', { action: 'test' }); });
            }
        }
        finally {
            doc.destroy();
        }
        const before = await counts(s.id);
        const peerAuth = (await fixture.db `SELECT s.id::text,user_id::text,u.name,u.email,active_organization_id::text FROM sessions s JOIN users u ON u.id=s.user_id WHERE user_id=${s.other.userId} AND kind='portal'`)[0] as Session;
        const { commitDemoScreenOperation } = await import('./demo-screen-operations');
        await expect(commitDemoScreenOperation(fixture.db, { storageRoot, maxFileBytes: 10000 }, peerAuth, s.id, crypto.randomUUID(), screenInverse(hiddenScreen.data, screenSource, 'restore'), (await durable(s.id)).revision, async () => { })).rejects.toMatchObject({ status: 409 });
        expect(await counts(s.id)).toEqual(before);
    }
    finally {
        await a.close();
    }
});
test('equal-value peer title ownership persists without audit and cannot be masked by later own rewrite', async () => {
    const s = await setup('chapter-title-peer'), a = connect(s.actor.client, s.id);
    try {
        await a.ready();
        const source = crypto.randomUUID(), created = await request(s.id, source, s.actor.client, chapterProposal(a.doc)), id = created.data.operation.chapterId, before = await counts(s.id);
        const rewrite = (doc: Y.Doc) => { const title = (doc.getMap('draft').get('chapters') as Y.Map<Y.Map<unknown>>).get(id)!.get('title') as Y.Text; const value = title.toString(); title.delete(0, title.length); title.insert(0, value); };
        await raw(s, 'other', rewrite);
        await raw(s, 'actor', rewrite);
        expect(await counts(s.id)).toEqual(before);
        expect((await fixture.db `SELECT actor_id FROM demo_chapter_watermarks WHERE content_id=${s.id} AND chapter_id=${id} AND actor_id=${s.other.userId}`).length).toBe(1);
        expect((await request(s.id, crypto.randomUUID(), s.actor.client, inverse(created.data, source, 'remove'))).status).toBe(409);
    }
    finally {
        await a.close();
    }
});
test('harmless temporary title insertion/deletion and own native Undo allow Chapter history', async () => {
    const s = await setup('chapter-title-own'), a = connect(s.actor.client, s.id);
    try {
        await a.ready();
        const source = crypto.randomUUID(), created = await request(s.id, source, s.actor.client, chapterProposal(a.doc)), id = created.data.operation.chapterId;
        await raw(s, 'other', doc => { const title = (doc.getMap('draft').get('chapters') as Y.Map<Y.Map<unknown>>).get(id)!.get('title') as Y.Text; title.insert(title.length, 'x'); title.delete(title.length - 1, 1); });
        expect((await fixture.db `SELECT actor_id FROM demo_chapter_watermarks WHERE content_id=${s.id} AND chapter_id=${id} AND actor_id=${s.other.userId}`).length).toBe(0);
        await waitFor(() => canonical(a.doc).chapters.some(c => c.id === id), 'created Chapter fanout');
        const origin = {}, undo = new Y.UndoManager(a.doc.getMap('draft'), { trackedOrigins: new Set([origin]) });
        try {
            editDraftLabel(a.doc, { type: 'chapter', id, field: 'title' }, 'My Chapter', origin);
            await waitFor(async () => (await durable(s.id)).revision === 3 && !a.provider.hasUnsyncedChanges, 'own title commit');
            undo.undo();
            await waitFor(async () => (await durable(s.id)).revision === 4 && !a.provider.hasUnsyncedChanges, 'own title Undo commit');
        }
        finally {
            undo.destroy();
        }
        expect((await request(s.id, crypto.randomUUID(), s.actor.client, inverse(created.data, source, 'remove'))).status).toBe(200);
    }
    finally {
        await a.close();
    }
});
test('strict fields, stale revision/gap and immutable original placement never relocate a Chapter', async () => {
    const s = await setup('chapter-stale'), a = connect(s.actor.client, s.id);
    try {
        await a.ready();
        const body = chapterProposal(a.doc), before = await counts(s.id);
        for (const malformed of [{ ...body, extra: true }, { ...body, chapter: { title: ' ' } }, { ...body, chapter: { title: '\ud800' } }, { ...body, chapter: { title: 'Good', screens: [] } }, { ...body, placement: { previousChapterId: [body.placement.previousChapterId], nextChapterId: null } }, { ...body, expectedRevision: 0 }, { ...body, sourceOperationId: crypto.randomUUID() }, { ...body, placement: { previousChapterId: null, nextChapterId: null } }])
            expect((await request(s.id, crypto.randomUUID(), s.actor.client, malformed)).status).toBe(malformed.placement.previousChapterId === null ? 409 : 422);
        expect(await counts(s.id)).toEqual(before);
        editDraftLabel(a.doc, { type: 'draft', field: 'summary' }, 'Peer Summary', {});
        await waitFor(async () => (await durable(s.id)).revision === 2 && !a.provider.hasUnsyncedChanges, 'Summary committed');
        expect((await request(s.id, crypto.randomUUID(), s.actor.client, body)).status).toBe(409);
        const source = crypto.randomUUID(), created = await request(s.id, source, s.actor.client, { ...body, expectedRevision: 2 });
        expect(created.status).toBe(200);
        const originalId = created.data.operation.chapterId, peer = await request(s.id, crypto.randomUUID(), s.other.client, { ...body, chapter: { title: 'Adjacent' }, placement: { previousChapterId: originalId, nextChapterId: null }, expectedRevision: 3 });
        expect(peer.status).toBe(200);
        const tampered = { ...inverse(created.data, source, 'remove'), placement: { previousChapterId: body.placement.previousChapterId, nextChapterId: peer.data.operation.chapterId } };
        expect((await request(s.id, crypto.randomUUID(), s.actor.client, tampered)).status).toBe(409);
        expect((await request(s.id, crypto.randomUUID(), s.other.client, inverse(created.data, source, 'remove'))).status).toBe(409);
        expect((await durable(s.id)).revision).toBe(4);
    }
    finally {
        await a.close();
    }
});
test('raw lifecycle/map/title/order replacements and hidden equal-value ownership are rejected atomically', async () => {
    const s = await setup('chapter-raw'), a = connect(s.actor.client, s.id);
    try {
        await a.ready();
        const source = crypto.randomUUID(), created = await request(s.id, source, s.actor.client, chapterProposal(a.doc)), id = created.data.operation.chapterId;
        const changes = [(doc: Y.Doc) => { (doc.getMap('draft').get('chapters') as Y.Map<Y.Map<unknown>>).get(id)!.set('deleted', true); }, (doc: Y.Doc) => { const map = (doc.getMap('draft').get('chapters') as Y.Map<Y.Map<unknown>>).get(id)!; map.set('title', new Y.Text('Later')); }, (doc: Y.Doc) => { const map = (doc.getMap('draft').get('chapters') as Y.Map<Y.Map<unknown>>).get(id)!; map.set('screenOrder', new Y.Array<string>()); }, (doc: Y.Doc) => { const order = doc.getMap('draft').get('chapterOrder') as Y.Array<string>; order.delete(1, 1); order.insert(1, [id]); }, (doc: Y.Doc) => { const chapters = doc.getMap('draft').get('chapters') as Y.Map<Y.Map<unknown>>; chapters.set(id, new Y.Map<unknown>([['id', id], ['title', new Y.Text('Later')], ['screenOrder', new Y.Array<string>()], ['deleted', false]])); }];
        const before = await counts(s.id), bytes = Buffer.from((await durable(s.id)).encoded_state);
        for (const change of changes)
            await expect(raw(s, 'actor', change)).rejects.toThrow();
        expect(await counts(s.id)).toEqual(before);
        expect(Buffer.from((await durable(s.id)).encoded_state)).toEqual(bytes);
        const hidden = await request(s.id, crypto.randomUUID(), s.actor.client, inverse(created.data, source, 'remove'));
        expect(hidden.status).toBe(200);
        await expect(raw(s, 'actor', doc => { const title = (doc.getMap('draft').get('chapters') as Y.Map<Y.Map<unknown>>).get(id)!.get('title') as Y.Text; const value = title.toString(); title.delete(0, title.length); title.insert(0, value); })).rejects.toThrow();
        expect((await request(s.id, crypto.randomUUID(), s.actor.client, inverse(hidden.data, source, 'restore'))).status).toBe(200);
    }
    finally {
        await a.close();
    }
});
test('exact receipt recovery is cold/old-generation safe and rechecks current actor authority', async () => {
    const s = await setup('chapter-recovery'), a = connect(s.other.client, s.id);
    try {
        await a.ready();
        const body = chapterProposal(a.doc), op = crypto.randomUUID(), saved = await request(s.id, op, s.other.client, body);
        expect(saved.status).toBe(200);
        expect(Object.keys(saved.data.operation).sort()).toEqual(['operationId', 'action', 'chapterId', 'placement', 'chapterDigest', 'sourceOperationId', 'generation', 'revision'].sort());
        expect(saved.data.operation.chapterDigest).toBe(createHash('sha256').update(canonicalInitialDemoChapter(saved.data.operation.chapterId, { title: 'Later' })).digest('hex'));
        await a.close();
        const before = await counts(s.id);
        expect((await request(s.id, op, s.other.client, body)).data).toMatchObject({ operation: saved.data.operation, recovered: true });
        expect((await request(s.id, crypto.randomUUID(), s.other.client, body)).status).toBe(503);
        expect((await request(s.id, op, s.actor.client)).data.operation).toBeNull();
        expect((await request(s.id, op, s.other.client, { ...body, chapter: { title: 'Different' } })).status).toBe(409);
        await fixture.db `UPDATE contents SET generation=2 WHERE id=${s.id}`;
        await fixture.db `UPDATE content_drafts SET generation=2 WHERE content_id=${s.id}`;
        const old = await request(s.id, op, s.other.client);
        expect(old.status).toBe(200);
        expect(old.data.operation).toEqual(saved.data.operation);
        expect(old.data.content.generation).toBe(2);
        expect((await request(s.id, op, s.other.client, body)).data.recovered).toBe(true);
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
test('streamed Chapter POST admission queues exact status and nonowner cannot return false absence', async () => {
    const s = await setup('chapter-stream'), a = connect(s.actor.client, s.id);
    let nonowner: Awaited<ReturnType<typeof createCollaboration>> | undefined;
    try {
        await a.ready();
        const op = crypto.randomUUID(), body = chapterProposal(a.doc);
        let controller!: ReadableStreamDefaultController<Uint8Array>;
        const stream = new ReadableStream<Uint8Array>({ start(value) { controller = value; } }), entered = new Promise<void>(resolve => { admitted = resolve; });
        const post = fetch(`${server.url.origin}/api/contents/${s.id}/demo-chapter-operations/${op}`, { method: 'POST', headers: { cookie: s.actor.client.cookie, origin: fixture.origin, 'content-type': 'application/json' }, body: stream, duplex: 'half' } as RequestInit);
        controller.enqueue(new TextEncoder().encode('{'));
        await entered;
        let resolved = false;
        const status = request(s.id, op, s.actor.client).then(value => { resolved = true; return value; });
        await Bun.sleep(80);
        expect(resolved).toBe(false);
        controller.enqueue(new TextEncoder().encode(JSON.stringify(body).slice(1)));
        controller.close();
        expect((await post).status).toBe(200);
        expect((await status).data.operation.operationId).toBe(op);
        expect(await counts(s.id)).toEqual({ history: 2, audit: 2, operations: 1 });
        nonowner = await createCollaboration(fixture.db, fixture.origin);
        const api = createApi(fixture.db, fixture.origin, undefined, nonowner);
        expect((await api(new Request(`${fixture.origin}/api/contents/${s.id}/demo-chapter-operations/${crypto.randomUUID()}?generation=1`, { headers: { cookie: s.actor.client.cookie } }))).status).toBe(503);
    }
    finally {
        admitted = null;
        await nonowner?.close();
        await a.close();
    }
});
test('audit and final lease/session failure roll back encoded state, receipts and Chapter watermarks', async () => {
    const s = await setup('chapter-rollback'), doc = new Y.Doc();
    try {
        const stored = await durable(s.id);
        Y.applyUpdate(doc, new Uint8Array(stored.encoded_state));
        const body = chapterProposal(doc), before = await counts(s.id), bytes = Buffer.from(stored.encoded_state);
        await fixture.db.unsafe("CREATE FUNCTION reject_demo_chapter_audit() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN IF NEW.operation='content.draft.demo_chapter_created' THEN RAISE EXCEPTION 'Synthetic audit failure'; END IF; RETURN NEW; END $$");
        await fixture.db.unsafe('CREATE TRIGGER reject_demo_chapter_audit BEFORE INSERT ON audit_events FOR EACH ROW EXECUTE FUNCTION reject_demo_chapter_audit()');
        try {
            await expect(commitDemoChapterOperation(fixture.db, { storageRoot, maxFileBytes: 10000 }, s.auth, s.id, crypto.randomUUID(), body, 1, async () => { })).rejects.toThrow();
        }
        finally {
            await fixture.db.unsafe('DROP TRIGGER reject_demo_chapter_audit ON audit_events');
            await fixture.db.unsafe('DROP FUNCTION reject_demo_chapter_audit()');
        }
        let leaseReached = false;
        await expect(commitDemoChapterOperation(fixture.db, { storageRoot, maxFileBytes: 10000 }, s.auth, s.id, crypto.randomUUID(), body, 1, async () => { leaseReached = true; throw Error('Synthetic lease lost'); })).rejects.toThrow('Synthetic lease lost');
        expect(leaseReached).toBe(true);
        await fixture.db `UPDATE sessions SET expires_at=clock_timestamp()+interval '500 milliseconds' WHERE id=${s.auth.id}`;
        let sessionReached = false;
        await expect(commitDemoChapterOperation(fixture.db, { storageRoot, maxFileBytes: 10000 }, s.auth, s.id, crypto.randomUUID(), body, 1, async () => { sessionReached = true; await Bun.sleep(650); })).rejects.toThrow();
        expect(sessionReached).toBe(true);
        expect(await counts(s.id)).toEqual(before);
        expect(Buffer.from((await durable(s.id)).encoded_state)).toEqual(bytes);
        expect((await fixture.db `SELECT chapter_id FROM demo_chapter_watermarks WHERE content_id=${s.id}`).length).toBe(0);
    }
    finally {
        doc.destroy();
    }
});
test('queued Member Chapter mutation checks fresh authority after Project row lock', async () => {
    const s = await setup('chapter-authority'), a = connect(s.actor.client, s.id);
    try {
        await a.ready();
        let release!: () => void, locked!: () => void;
        const acquired = new Promise<void>(resolve => { locked = resolve; }), unlock = new Promise<void>(resolve => { release = resolve; });
        const lock = fixture.db.begin(async (tx) => { await tx `SELECT id FROM projects WHERE id=${s.projectId} FOR UPDATE`; locked(); await unlock; await tx `DELETE FROM project_memberships WHERE project_id=${s.projectId} AND user_id=${s.other.userId}`; });
        await acquired;
        const pending = request(s.id, crypto.randomUUID(), s.other.client, chapterProposal(a.doc));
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
test('live receipt NULL fields reject and purge scrubs private snapshots/gaps/anchors', async () => {
    const s = await setup('chapter-purge'), a = connect(s.actor.client, s.id), op = crypto.randomUUID();
    try {
        await a.ready();
        const saved = await request(s.id, op, s.actor.client, chapterProposal(a.doc));
        expect(saved.status).toBe(200);
        expect((await request(s.id, crypto.randomUUID(), s.actor.client, inverse(saved.data, op, 'remove'))).status).toBe(200);
    }
    finally {
        await a.close();
    }
    for (const field of ['generation', 'action', 'chapter_digest', 'proposal_digest', 'revision', 'initial_chapter', 'causal_anchor'])
        await expect((async () => await fixture.db.unsafe(`UPDATE demo_chapter_operations SET ${field}=NULL WHERE operation_id=$1::uuid`, [op]))()).rejects.toThrow();
    await fixture.db.begin(tx => purgeProjectContents(tx, s.projectId));
    const rows = await fixture.db `SELECT actor_id::text,operation_id::text,project_id,content_id,chapter_id,placement,initial_chapter,causal_anchor,chapter_digest,proposal_digest,source_operation_id FROM demo_chapter_operations WHERE actor_id=${s.actor.userId}`;
    expect(rows).toHaveLength(2);
    for (const row of rows)
        expect(row).toMatchObject({ project_id: null, content_id: null, chapter_id: null, placement: null, initial_chapter: null, causal_anchor: null, chapter_digest: null, proposal_digest: null, source_operation_id: null });
    expect((await fixture.db `SELECT chapter_id FROM demo_chapter_watermarks WHERE content_id=${s.id}`).length).toBe(0);
});
async function capturedChapterSetup(label: string, extra = false) {
    const s = await setup(label), media = await image(s), second = extra ? await image(s, '#33aabb') : null, doc = new Y.Doc();
    try {
        Y.applyUpdate(doc, buildCaptureDraft('demo', 'Captured Chapter deletion', 'Peer Summary', [media, ...(second ? [media, second] : [])].map((asset, i) => ({ assetId: asset.assetId, width: 9, height: 7, instruction: `Original Guide ${i}`, altText: 'Purple image', sourceUrl: null, click: { x: .5, y: .5 } }))).state);
        const root = doc.getMap('draft'), chapters = root.get('chapters') as Y.Map<Y.Map<unknown>>, first = canonical(doc).chapters[0]!.id;
        const title = chapters.get(first)!.get('title') as Y.Text;
        title.delete(0, title.length);
        title.insert(0, '  Native Chapter  ');
        const { createDemoChapter } = await import('@ossie/shared');
        createDemoChapter(doc, createId(), { title: 'Surviving Chapter' }, { previousChapterId: first, nextChapterId: null }, {});
        const state = Y.encodeStateAsUpdate(doc), seed = { state, canonical: decodeDraft(state) };
        const created = await fixture.db.begin(tx => createContent(tx, s.auth, { id: s.projectId, organizationId: s.org }, seed, 'capture', [media.assetId, ...(second ? [second.assetId] : [])]));
        return { ...s, id: created.content.id as string, media, second };
    }
    finally {
        doc.destroy();
    }
}
function deletion(doc: Y.Doc, revision = 1): DemoChapterProposal {
    const d = canonical(doc);
    return { generation: 1, action: 'delete' as DemoChapterProposal['action'], chapterId: d.chapters[0]!.id, chapter: null, placement: { previousChapterId: null, nextChapterId: d.chapters[1]!.id }, expectedRevision: revision, sourceOperationId: null, expectedOperationId: null };
}
test('Member deletes another actor populated captured Chapter as one retained native unit', async () => {
    const s = await capturedChapterSetup('chapter-delete-captured'), a = connect(s.other.client, s.id);
    try {
        await a.ready();
        const before = canonical(a.doc).chapters[0]!, saved = await request(s.id, crypto.randomUUID(), s.other.client, deletion(a.doc));
        expect(saved.status).toBe(200);
        expect(saved.data.draft.chapters.map((c: {
            title: string;
        }) => c.title)).toEqual(['Surviving Chapter']);
        const retained = new Y.Doc();
        try {
            Y.applyUpdate(retained, Buffer.from(saved.data.stateBase64, 'base64'));
            expect(demoChapterRecords(retained).find(r => r.id === before.id)).toEqual({ id: before.id, managed: true, deleted: true, chapter: before });
        }
        finally {
            retained.destroy();
        }
    }
    finally {
        await a.close();
    }
});
function fromState(value: {
    stateBase64: string;
}) { const doc = new Y.Doc(); Y.applyUpdate(doc, Buffer.from(value.stateBase64, 'base64')); return doc; }
function nativeUnit(doc: Y.Doc, id: string) {
    const root = doc.getMap('draft'), chapter = (root.get('chapters') as Y.Map<Y.Map<unknown>>).get(id)!, screens = root.get('screens') as Y.Map<Y.Map<unknown>>, overlays = root.get('overlays') as Y.Map<Y.Map<unknown>>;
    const identity = (value: Y.AbstractType<any>) => value._item?.id;
    return { map: identity(chapter), title: identity(chapter.get('title') as Y.Text), order: identity(chapter.get('screenOrder') as Y.Array<string>), children: (chapter.get('screenOrder') as Y.Array<string>).toArray().map(childId => {
            const screen = screens.get(childId)!;
            return { id: childId, map: identity(screen), title: identity(screen.get('title') as Y.Text), alt: identity(screen.get('altText') as Y.Text), order: identity(screen.get('overlayOrder') as Y.Array<string>), guides: (screen.get('overlayOrder') as Y.Array<string>).toArray().map(guideId => { const guide = overlays.get(guideId)!; return { id: guideId, map: identity(guide), title: identity(guide.get('title') as Y.Text), accessible: identity(guide.get('accessibleText') as Y.Text), point: identity(guide.get('point') as Y.Map<unknown>), destination: identity(guide.get('destination') as Y.Map<unknown>) }; }) };
        }) };
}
test('populated Chapter delete Undo/Redo preserves full snapshot, padded title, native identities and hidden media claims', async () => {
    const s = await capturedChapterSetup('chapter-delete-unit'), a = connect(s.other.client, s.id);
    try {
        await a.ready();
        const before = canonical(a.doc), body = deletion(a.doc), id = body.chapterId!, ids = nativeUnit(a.doc, id), source = crypto.randomUUID();
        const hidden = await request(s.id, source, s.other.client, body);
        expect(hidden.status).toBe(200);
        expect(hidden.data.operation.chapterDigest).toBe(createHash('sha256').update(JSON.stringify(before.chapters[0]!)).digest('hex'));
        const stored = (await fixture.db `SELECT initial_chapter,causal_anchor::text FROM demo_chapter_operations WHERE operation_id=${source}::uuid`)[0];
        expect(stored.initial_chapter).toEqual(before.chapters[0]);
        expect(BigInt(stored.causal_anchor) > 0n).toBe(true);
        for (const value of [hidden.data]) {
            const doc = fromState(value);
            try {
                expect(nativeUnit(doc, id)).toEqual(ids);
            }
            finally {
                doc.destroy();
            }
        }
        const restored = await request(s.id, crypto.randomUUID(), s.other.client, inverse(hidden.data, source, 'restore'));
        expect(restored.status).toBe(200);
        expect(restored.data.draft).toEqual(before);
        const redone = await request(s.id, crypto.randomUUID(), s.other.client, inverse(restored.data, source, 'remove'));
        expect(redone.status).toBe(200);
        const doc = fromState(redone.data);
        try {
            expect(nativeUnit(doc, id)).toEqual(ids);
        }
        finally {
            doc.destroy();
        }
        const refs = await fixture.db `SELECT reference_kind FROM media_references WHERE asset_id=${s.media.assetId}`;
        expect(refs.filter((r: {
            reference_kind: string;
        }) => r.reference_kind === 'draft')).toHaveLength(1);
        expect(refs.filter((r: {
            reference_kind: string;
        }) => r.reference_kind === 'history')).toHaveLength(4);
        const events = await fixture.db `SELECT operation FROM audit_events WHERE target_id=${s.id} ORDER BY created_at,id`;
        expect(events.slice(-3).map((e: {
            operation: string;
        }) => e.operation)).toEqual(['content.draft.demo_chapter_deleted', 'content.draft.demo_chapter_delete_undone', 'content.draft.demo_chapter_delete_redone']);
    }
    finally {
        await a.close();
    }
});
test('Chapter hide reads no missing original, Undo verifies destination and leaves all state unchanged on failure', async () => {
    const s = await capturedChapterSetup('chapter-delete-missing'), a = connect(s.actor.client, s.id);
    try {
        await a.ready();
        await unlink(join(storageRoot, s.media.key));
        const source = crypto.randomUUID(), hidden = await request(s.id, source, s.actor.client, deletion(a.doc));
        expect(hidden.status).toBe(200);
        const before = await counts(s.id), bytes = Buffer.from((await durable(s.id)).encoded_state);
        expect((await request(s.id, crypto.randomUUID(), s.actor.client, inverse(hidden.data, source, 'restore'))).status).toBe(409);
        expect(await counts(s.id)).toEqual(before);
        expect(Buffer.from((await durable(s.id)).encoded_state)).toEqual(bytes);
        expect((await request(s.id, source, s.actor.client)).data.operation).toEqual(hidden.data.operation);
    }
    finally {
        await a.close();
    }
});
test('empty create/delete roots interleave without letting insertion restore consume another deletion hide', async () => {
    const s = await setup('chapter-delete-roots'), a = connect(s.other.client, s.id);
    try {
        await a.ready();
        const createSource = crypto.randomUUID(), created = await request(s.id, createSource, s.other.client, chapterProposal(a.doc));
        const deleteSource = crypto.randomUUID(), body: DemoChapterProposal = { generation: 1, action: 'delete', chapterId: created.data.operation.chapterId, chapter: null, placement: created.data.operation.placement, expectedRevision: 2, sourceOperationId: null, expectedOperationId: null };
        const deleted = await request(s.id, deleteSource, s.other.client, body);
        expect(deleted.status).toBe(200);
        expect((await request(s.id, crypto.randomUUID(), s.other.client, inverse(deleted.data, createSource, 'restore'))).status).toBe(409);
        const undoDelete = await request(s.id, crypto.randomUUID(), s.other.client, inverse(deleted.data, deleteSource, 'restore'));
        expect(undoDelete.status).toBe(200);
        const undoCreate = await request(s.id, crypto.randomUUID(), s.other.client, inverse(undoDelete.data, createSource, 'remove'));
        expect(undoCreate.status).toBe(200);
        const redoCreate = await request(s.id, crypto.randomUUID(), s.other.client, inverse(undoCreate.data, createSource, 'restore'));
        expect(redoCreate.status).toBe(200);
        const redoDelete = await request(s.id, crypto.randomUUID(), s.other.client, inverse(redoCreate.data, deleteSource, 'remove'));
        expect(redoDelete.status).toBe(200);
        expect((await request(s.id, crypto.randomUUID(), s.other.client, inverse(redoDelete.data, createSource, 'restore'))).status).toBe(409);
        expect((await request(s.id, crypto.randomUUID(), s.other.client, inverse(redoDelete.data, deleteSource, 'restore'))).status).toBe(200);
    }
    finally {
        await a.close();
    }
});
test('peer equal Guide ownership stays a parent barrier despite later own rewrite without visible audit', async () => {
    const s = await capturedChapterSetup('chapter-delete-native'), a = connect(s.actor.client, s.id), b = connect(s.other.client, s.id);
    try {
        await Promise.all([a.ready(), b.ready()]);
        const source = crypto.randomUUID(), hidden = await request(s.id, source, s.actor.client, deletion(a.doc));
        const restored = await request(s.id, crypto.randomUUID(), s.actor.client, inverse(hidden.data, source, 'restore'));
        expect(restored.status).toBe(200);
        await waitFor(() => canonical(b.doc).chapters.length === 2 && (b.doc.getMap('draft').get('chapters') as Y.Map<Y.Map<unknown>>).get(hidden.data.operation.chapterId)?.get('deleted') === false, 'unit restored');
        const rewrite = (doc: Y.Doc) => { const guide = [...(doc.getMap('draft').get('overlays') as Y.Map<Y.Map<unknown>>).values()][0]!, text = guide.get('accessibleText') as Y.Text, value = text.toString(); doc.transact(() => { text.delete(0, text.length); text.insert(0, value); }); };
        const before = await counts(s.id), revision = (await durable(s.id)).revision;
        rewrite(b.doc);
        await waitFor(async () => (await fixture.db `SELECT actor_id FROM demo_chapter_watermarks WHERE content_id=${s.id} AND chapter_id=${hidden.data.operation.chapterId} AND actor_id=${s.other.userId}`).length > 0, 'peer child watermark');
        await waitFor(() => !b.provider.hasUnsyncedChanges, 'peer rewrite ack');
        rewrite(a.doc);
        await Bun.sleep(60);
        await waitFor(() => !a.provider.hasUnsyncedChanges, 'own rewrite ack');
        expect((await durable(s.id)).revision).toBe(revision);
        expect(await counts(s.id)).toEqual(before);
        expect((await request(s.id, crypto.randomUUID(), s.actor.client, inverse(restored.data, source, 'remove'))).status).toBe(409);
        expect(await counts(s.id)).toEqual(before);
    }
    finally {
        await Promise.all([a.close(), b.close()]);
    }
});
test('foreign Chapter delete/restore round trip cannot be masked by later own lifecycle', async () => {
    const s = await capturedChapterSetup('chapter-delete-foreign'), a = connect(s.actor.client, s.id);
    try {
        await a.ready();
        const source = crypto.randomUUID(), first = await request(s.id, source, s.actor.client, deletion(a.doc));
        let current = await request(s.id, crypto.randomUUID(), s.actor.client, inverse(first.data, source, 'restore'));
        const peerSource = crypto.randomUUID(), peerDoc = fromState(current.data);
        let peer;
        try {
            peer = await request(s.id, peerSource, s.other.client, deletion(peerDoc, current.data.content.revision));
        }
        finally {
            peerDoc.destroy();
        }
        expect(peer.status).toBe(200);
        current = await request(s.id, crypto.randomUUID(), s.other.client, inverse(peer.data, peerSource, 'restore'));
        expect(current.status).toBe(200);
        const ownSource = crypto.randomUUID(), ownDoc = fromState(current.data);
        let own;
        try {
            own = await request(s.id, ownSource, s.actor.client, deletion(ownDoc, current.data.content.revision));
        }
        finally {
            ownDoc.destroy();
        }
        current = await request(s.id, crypto.randomUUID(), s.actor.client, inverse(own.data, ownSource, 'restore'));
        expect(current.status).toBe(200);
        const before = await counts(s.id);
        expect((await request(s.id, crypto.randomUUID(), s.actor.client, inverse(current.data, source, 'remove'))).status).toBe(409);
        expect(await counts(s.id)).toEqual(before);
    }
    finally {
        await a.close();
    }
});
test('owned hidden children refuse separate restore, native Guide rewrite and order exposure', async () => {
    const s = await capturedChapterSetup('chapter-delete-owned'), a = connect(s.actor.client, s.id);
    try {
        await a.ready();
        const body = deletion(a.doc), childId = canonical(a.doc).chapters[0]!.screens[0]!.id;
        const source = crypto.randomUUID(), hidden = await request(s.id, source, s.actor.client, body);
        expect(hidden.status).toBe(200);
        const changes = [(doc: Y.Doc) => { (doc.getMap('draft').get('screens') as Y.Map<Y.Map<unknown>>).get(childId)!.set('deleted', false); }, (doc: Y.Doc) => { const guide = [...(doc.getMap('draft').get('overlays') as Y.Map<Y.Map<unknown>>).values()][0]!, text = guide.get('accessibleText') as Y.Text, value = text.toString(); text.delete(0, text.length); text.insert(0, value); }, (doc: Y.Doc) => { const map = (doc.getMap('draft').get('chapters') as Y.Map<Y.Map<unknown>>).get(body.chapterId!)!, order = map.get('screenOrder') as Y.Array<string>; order.delete(0, 1); order.insert(0, [childId]); }];
        const before = await counts(s.id), bytes = Buffer.from((await durable(s.id)).encoded_state);
        for (const change of changes)
            await expect(raw(s, 'actor', change)).rejects.toThrow();
        expect(await counts(s.id)).toEqual(before);
        expect(Buffer.from((await durable(s.id)).encoded_state)).toEqual(bytes);
        expect((await request(s.id, crypto.randomUUID(), s.actor.client, inverse(hidden.data, source, 'restore'))).status).toBe(200);
    }
    finally {
        await a.close();
    }
});
import { readMediaFile } from './media-storage';
test('whole Chapter Undo verifies every distinct retained original independent of upload cap', async () => {
    const s = await capturedChapterSetup('chapter-delete-multiple', true), a = connect(s.actor.client, s.id);
    try {
        await a.ready();
        const before = canonical(a.doc), source = crypto.randomUUID(), hidden = await request(s.id, source, s.actor.client, deletion(a.doc));
        expect(hidden.status).toBe(200);
        expect(before.chapters[0]!.screens).toHaveLength(3);
        const storage = { storageRoot, maxFileBytes: 1 }, bytes = await readMediaFile(storage, s.second!.key);
        await unlink(join(storageRoot, s.second!.key));
        const countsBefore = await counts(s.id), state = Buffer.from((await durable(s.id)).encoded_state);
        expect((await request(s.id, crypto.randomUUID(), s.actor.client, inverse(hidden.data, source, 'restore'))).status).toBe(409);
        expect(await counts(s.id)).toEqual(countsBefore);
        expect(Buffer.from((await durable(s.id)).encoded_state)).toEqual(state);
        await writeMediaFile(storage, s.second!.key, bytes);
        const restored = await commitDemoChapterOperation(fixture.db, storage, s.auth, s.id, crypto.randomUUID(), inverse(hidden.data, source, 'restore'), 2, async () => { });
        expect(restored.draft).toEqual(before);
        expect((await fixture.db `SELECT asset_id FROM media_references WHERE reference_kind='draft' AND reference_id=${s.id}`).length).toBe(2);
    }
    finally {
        await a.close();
    }
});
test('Chapter lifecycle fences foreign Screen deletion sources but keeps own cross-family chronology', async () => {
    for (const foreign of [false, true]) {
        const s = await capturedChapterSetup(`chapter-delete-screen-${foreign}`), a = connect(s.actor.client, s.id);
        try {
            await a.ready();
            const d = canonical(a.doc), screenSource = crypto.randomUUID(), screenBody: DemoScreenProposal = { generation: 1, action: 'delete', screenId: d.chapters[0]!.screens[0]!.id, screen: null, placement: { chapterId: d.chapters[0]!.id, previousScreenId: null, nextScreenId: null }, expectedRevision: 1, sourceOperationId: null, expectedOperationId: null };
            const removed = await screenRequest(s.id, screenSource, s.actor.client, screenBody);
            expect(removed.status).toBe(200);
            const screenBack = await screenRequest(s.id, crypto.randomUUID(), s.actor.client, screenInverse(removed.data, screenSource, 'restore'));
            expect(screenBack.status).toBe(200);
            const actor = foreign ? s.other.client : s.actor.client, chapterSource = crypto.randomUUID(), doc = fromState(screenBack.data);
            let hidden;
            try {
                hidden = await request(s.id, chapterSource, actor, deletion(doc, 3));
            }
            finally {
                doc.destroy();
            }
            expect(hidden.status).toBe(200);
            const restored = await request(s.id, crypto.randomUUID(), actor, inverse(hidden.data, chapterSource, 'restore'));
            expect(restored.status).toBe(200);
            const redoScreen = await screenRequest(s.id, crypto.randomUUID(), s.actor.client, screenInverse(screenBack.data, screenSource, 'remove'));
            expect(redoScreen.status).toBe(foreign ? 409 : 200);
        }
        finally {
            await a.close();
        }
    }
});
test('fresh Chapter review rejects stale/gap/last targets and exact cold old-generation deletion rechecks authority', async () => {
    const s = await capturedChapterSetup('chapter-delete-recovery'), a = connect(s.other.client, s.id);
    try {
        await a.ready();
        const source = crypto.randomUUID(), body = deletion(a.doc);
        expect((await request(s.id, crypto.randomUUID(), s.other.client, { ...body, placement: { previousChapterId: null, nextChapterId: null } })).status).toBe(409);
        expect((await request(s.id, crypto.randomUUID(), s.other.client, { ...body, expectedRevision: 2 })).status).toBe(409);
        const hidden = await request(s.id, source, s.other.client, body);
        expect(hidden.status).toBe(200);
        const remaining = hidden.data.draft.chapters[0]!.id;
        expect((await request(s.id, crypto.randomUUID(), s.other.client, { ...body, chapterId: remaining, placement: { previousChapterId: null, nextChapterId: null }, expectedRevision: 2 })).status).toBe(409);
        await a.close();
        await unlink(join(storageRoot, s.media.key));
        const before = await counts(s.id);
        expect((await request(s.id, source, s.other.client, body)).data).toMatchObject({ operation: hidden.data.operation, recovered: true });
        await fixture.db `UPDATE contents SET generation=2 WHERE id=${s.id}`;
        await fixture.db `UPDATE content_drafts SET generation=2 WHERE content_id=${s.id}`;
        expect((await request(s.id, source, s.other.client)).data).toMatchObject({ operation: hidden.data.operation, content: { generation: 2 } });
        expect((await request(s.id, source, s.other.client, body)).data.recovered).toBe(true);
        expect((await request(s.id, crypto.randomUUID(), s.other.client)).status).toBe(409);
        expect(await counts(s.id)).toEqual(before);
        await fixture.db `DELETE FROM project_memberships WHERE project_id=${s.projectId} AND user_id=${s.other.userId}`;
        expect([403, 404]).toContain((await request(s.id, source, s.other.client)).status);
    }
    finally {
        if (!a.doc.isDestroyed)
            await a.close();
    }
});
test('original populated deletion final lease and session rollback, strict snapshots and purge stay atomic', async () => {
    const s = await capturedChapterSetup('chapter-delete-final'), a = connect(s.actor.client, s.id);
    try {
        await a.ready();
        const body = deletion(a.doc), before = await counts(s.id), bytes = Buffer.from((await durable(s.id)).encoded_state), storage = { storageRoot, maxFileBytes: 10000 };
        let reached = false;
        await expect(commitDemoChapterOperation(fixture.db, storage, s.auth, s.id, crypto.randomUUID(), body, 1, async () => { reached = true; throw Error('Synthetic final lease lost'); })).rejects.toThrow('Synthetic final lease lost');
        expect(reached).toBe(true);
        expect(await counts(s.id)).toEqual(before);
        expect(Buffer.from((await durable(s.id)).encoded_state)).toEqual(bytes);
        await fixture.db `UPDATE sessions SET expires_at=clock_timestamp()+interval '500 milliseconds' WHERE id=${s.auth.id}`;
        let sessionReached = false;
        await expect(commitDemoChapterOperation(fixture.db, storage, s.auth, s.id, crypto.randomUUID(), body, 1, async () => { sessionReached = true; await Bun.sleep(650); })).rejects.toThrow();
        expect(sessionReached).toBe(true);
        expect(await counts(s.id)).toEqual(before);
        expect(Buffer.from((await durable(s.id)).encoded_state)).toEqual(bytes);
        await fixture.db `UPDATE sessions SET expires_at=clock_timestamp()+interval '1 hour' WHERE id=${s.auth.id}`;
        const op = crypto.randomUUID(), hidden = await request(s.id, op, s.actor.client, body);
        expect(hidden.status).toBe(200);
        for (const field of ['action', 'initial_chapter', 'causal_anchor', 'chapter_digest', 'generation', 'revision'])
            await expect(fixture.db.begin(async (tx) => { await tx.unsafe(`UPDATE demo_chapter_operations SET ${field}=NULL WHERE operation_id=$1::uuid`, [op]); })).rejects.toThrow();
        await fixture.db.begin(tx => purgeProjectContents(tx, s.projectId));
        const row = (await fixture.db `SELECT * FROM demo_chapter_operations WHERE actor_id=${s.actor.userId} AND operation_id=${op}::uuid`)[0];
        for (const field of ['project_id', 'content_id', 'generation', 'chapter_id', 'action', 'placement', 'chapter_digest', 'proposal_digest', 'revision', 'source_operation_id', 'initial_chapter', 'causal_anchor'])
            expect(row[field]).toBeNull();
        expect((await fixture.db `SELECT * FROM demo_chapter_watermarks WHERE content_id=${s.id}`).length).toBe(0);
        expect((await fixture.db `SELECT * FROM media_references WHERE reference_id=${s.id}`).length).toBe(0);
    }
    finally {
        await a.close();
    }
}, 15000);
import { editDraftGuidePoint } from '@ossie/shared';
test('Member native Guide position persists atomically without changing media, destinations or containers', async () => {
    const s = await capturedChapterSetup('guide-position-save'), a = connect(s.other.client, s.id);
    try {
        await a.ready();
        const before = canonical(a.doc), chapter = before.chapters[0]!, screen = chapter.screens[0]!, guide = screen.overlays[0]!, ids = nativeUnit(a.doc, chapter.id);
        if (guide.type !== 'guide') throw Error('Expected captured Guide');
        editDraftGuidePoint(a.doc, guide.id, { x: .25, y: .75 }, {});
        await waitFor(async () => (await durable(s.id)).revision === 2, 'position persisted');
        await waitFor(() => !a.provider.hasUnsyncedChanges, 'position ack');
        const persisted = await durable(s.id), current = decodeDraft(new Uint8Array(persisted.encoded_state));
        if (current.kind !== 'demo')
            throw Error();
        const currentGuide = current.chapters[0]!.screens[0]!.overlays[0]!;
        if (currentGuide.type !== 'guide') throw Error('Expected persisted Guide');
        expect(currentGuide.point).toEqual({ x: .25, y: .75 });
        currentGuide.point = guide.point;
        expect(current).toEqual(before);
        expect(nativeUnit(a.doc, chapter.id)).toEqual(ids);
        const audit = (await fixture.db `SELECT actor_id::text,summary FROM audit_events WHERE target_id=${s.id} AND operation='content.draft.edited'`)[0];
        expect(audit.actor_id).toBe(s.other.userId);
        expect(audit.summary.changes.guidePositions).toBe(1);
        expect(audit.summary.changes.guideLabels).toBe(0);
        expect(JSON.stringify(audit.summary)).not.toContain(guide.title);
        expect((await fixture.db `SELECT id FROM content_history WHERE content_id=${s.id}`).length).toBe(2);
        expect((await fixture.db `SELECT asset_id FROM media_references WHERE reference_kind='draft' AND reference_id=${s.id}`).length).toBe(1);
        const bytes = Buffer.from(persisted.encoded_state);
        expect(editDraftGuidePoint(a.doc, guide.id, { x: .25, y: .75 }, {})).toBe(false);
        await Bun.sleep(70);
        expect(Buffer.from((await durable(s.id)).encoded_state)).toEqual(bytes);
        expect((await durable(s.id)).revision).toBe(2);
    }
    finally {
        await a.close();
    }
});
test.each(['point', 'appearance'])('peer equal %s ownership fences original Screen and Chapter sources after later own masking without a new revision', async kind => {
    const s = await capturedChapterSetup(`guide-${kind}-causal`), a = connect(s.actor.client, s.id), b = connect(s.other.client, s.id);
    try {
        await Promise.all([a.ready(), b.ready()]);
        const d = canonical(a.doc), screenId = d.chapters[0]!.screens[0]!.id, guideId = d.chapters[0]!.screens[0]!.overlays[0]!.id;
        const screenSource = crypto.randomUUID(), hiddenScreen = await screenRequest(s.id, screenSource, s.actor.client, { generation: 1, action: 'delete', screenId, screen: null, placement: { chapterId: d.chapters[0]!.id, previousScreenId: null, nextScreenId: null }, expectedRevision: 1, sourceOperationId: null, expectedOperationId: null });
        expect(hiddenScreen.status).toBe(200);
        const restoredScreen = await screenRequest(s.id, crypto.randomUUID(), s.actor.client, screenInverse(hiddenScreen.data, screenSource, 'restore'));
        expect(restoredScreen.status).toBe(200);
        const chapterSource = crypto.randomUUID(), doc = fromState(restoredScreen.data);
        let hiddenChapter;
        try {
            hiddenChapter = await request(s.id, chapterSource, s.actor.client, deletion(doc, 3));
        }
        finally {
            doc.destroy();
        }
        const restoredChapter = await request(s.id, crypto.randomUUID(), s.actor.client, inverse(hiddenChapter.data, chapterSource, 'restore'));
        expect(restoredChapter.status).toBe(200);
        await waitFor(() => (b.doc.getMap('draft').get('chapters') as Y.Map<Y.Map<unknown>>).get(d.chapters[0]!.id)?.get('deleted') === false, 'Chapter back');
        const get = (doc: Y.Doc) => { const guide = (doc.getMap('draft').get('overlays') as Y.Map<Y.Map<unknown>>).get(guideId)!; return kind === 'point' ? guide.get('point') as Y.Map<unknown> : guide; };
        const key = kind === 'point' ? 'x' : 'pointerVisible';
        const rewrite = (doc: Y.Doc) => { const map = get(doc), x = map.get(key); doc.transact(() => { if (kind === 'point') { map.set(key, .25); map.set(key, x); } else { map.set(key, false); map.delete(key); } }); };
        const before = await counts(s.id), revision = (await durable(s.id)).revision;
        rewrite(b.doc);
        await waitFor(async () => (await fixture.db `SELECT actor_id FROM demo_chapter_watermarks WHERE content_id=${s.id} AND chapter_id=${d.chapters[0]!.id} AND actor_id=${s.other.userId}`).length > 0, 'Guide scalar parent watermark');
        await waitFor(() => !b.provider.hasUnsyncedChanges, 'peer scalar acknowledgement');
        await waitFor(() => { const x = get(a.doc)._map.get(key)?.id, y = get(b.doc)._map.get(key)?.id; return !!x && !!y && x.client === y.client && x.clock === y.clock; }, 'own sees peer scalar');
        rewrite(a.doc);
        await Bun.sleep(60);
        await waitFor(() => !a.provider.hasUnsyncedChanges, 'own scalar acknowledgement');
        expect((await durable(s.id)).revision).toBe(revision);
        expect(await counts(s.id)).toEqual(before);
        expect((await request(s.id, crypto.randomUUID(), s.actor.client, inverse(restoredChapter.data, chapterSource, 'remove'))).status).toBe(409);
        expect((await screenRequest(s.id, crypto.randomUUID(), s.actor.client, screenInverse(restoredScreen.data, screenSource, 'remove'))).status).toBe(409);
        expect(await counts(s.id)).toEqual(before);
    }
    finally {
        await Promise.all([a.close(), b.close()]);
    }
});
