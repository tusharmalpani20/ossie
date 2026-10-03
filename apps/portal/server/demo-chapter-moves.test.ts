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
    storageRoot = await mkdtemp(join(tmpdir(), "ossie-demo-chapter-move-054-"));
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
    const response = await fetch(`${server.url.origin}/api/contents/${id}/demo-chapter-move-operations/${op}${body ? "" : `?generation=${generation}`}`, {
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
import { createDemoChapter, demoChapterPlacement } from '@ossie/shared';
test('Member moves populated captured Chapter preserving all child data', async () => {
    const s = await setup('chapter-move-captured'), media = await image(s), seed = buildCaptureDraft('demo', 'Captured', '', Array.from({ length: 2 }, (_, i) => ({ assetId: media.assetId, width: 9, height: 7, instruction: i ? 'Finish' : 'Next', altText: 'Purple', sourceUrl: null, click: { x: .25, y: .5 } })));
    const doc = new Y.Doc();
    Y.applyUpdate(doc, seed.state);
    const first = canonical(doc).chapters[0]!.id, second = createId();
    createDemoChapter(doc, second, { title: 'Empty' }, { previousChapterId: first, nextChapterId: null }, {});
    seed.state = Y.encodeStateAsUpdate(doc);
    seed.canonical = decodeDraft(seed.state);
    doc.destroy();
    const content = await fixture.db.begin(tx => createContent(tx, s.auth, { id: s.projectId, organizationId: s.org }, seed, 'capture', [media.assetId])), a = connect(s.other.client, content.content.id as string);
    try {
        await a.ready();
        const chapter = canonical(a.doc).chapters[0]!;
        const saved = await request(content.content.id as string, crypto.randomUUID(), s.other.client, { generation: 1, action: 'move', chapterId: first, from: demoChapterPlacement(canonical(a.doc), first), to: { previousChapterId: second, nextChapterId: null }, chapterDigest: createHash('sha256').update(JSON.stringify(chapter)).digest('hex'), expectedRevision: 1, sourceOperationId: null, expectedOperationId: null });
        expect(saved.status).toBe(200);
        expect(saved.data.draft.chapters[1]).toEqual(chapter);
    }
    finally {
        await a.close();
    }
});
import { demoChapterRecords, editDraftLabel, type DemoChapterMoveProposal, type DemoChapterProposal, type DemoScreenProposal, demoScreenPlacement, type DemoScreenMoveProposal } from '@ossie/shared';
import { commitDemoChapterMoveOperation } from './demo-chapter-moves';
async function capturedSetup(label: string) {
    const s = await setup(label), media = await image(s), seed = buildCaptureDraft('demo', 'Captured', '', Array.from({ length: 2 }, (_, i) => ({ assetId: media.assetId, width: 9, height: 7, instruction: i ? 'Finish' : 'Next', altText: 'Purple', sourceUrl: null, click: { x: .25, y: .5 } }))), doc = new Y.Doc();
    try {
        Y.applyUpdate(doc, seed.state);
        const first = canonical(doc).chapters[0]!.id, second = createId();
        createDemoChapter(doc, second, { title: 'Empty' }, { previousChapterId: first, nextChapterId: null }, {});
        createDemoChapter(doc, createId(), { title: 'Later' }, { previousChapterId: second, nextChapterId: null }, {});
        seed.state = Y.encodeStateAsUpdate(doc);
        seed.canonical = decodeDraft(seed.state);
    }
    finally {
        doc.destroy();
    }
    const content = await fixture.db.begin(tx => createContent(tx, s.auth, { id: s.projectId, organizationId: s.org }, seed, 'capture', [media.assetId]));
    return { ...s, id: content.content.id as string, media };
}
async function durable(id: string) { return (await fixture.db `SELECT c.revision,c.generation,d.encoded_state FROM contents c JOIN content_drafts d ON d.content_id=c.id WHERE c.id=${id}`)[0]; }
async function counts(id: string) { return { history: (await fixture.db `SELECT id FROM content_history WHERE content_id=${id}`).length, audit: (await fixture.db `SELECT id FROM audit_events WHERE target_id=${id}`).length, operations: (await fixture.db `SELECT id FROM demo_chapter_move_operations WHERE content_id=${id}`).length }; }
function proposal(d: DemoDraft, chapterId: string, to: DemoChapterMoveProposal['to'], revision: number): DemoChapterMoveProposal { return { generation: 1, action: 'move', chapterId, from: demoChapterPlacement(d, chapterId), to, chapterDigest: createHash('sha256').update(JSON.stringify(d.chapters.find(c => c.id === chapterId)!)).digest('hex'), expectedRevision: revision, sourceOperationId: null, expectedOperationId: null }; }
function middle(doc: Y.Doc, revision = 1) { const d = canonical(doc); return proposal(d, d.chapters[0]!.id, { previousChapterId: d.chapters[1]!.id, nextChapterId: d.chapters[2]!.id }, revision); }
function inverse(original: any, latest: any, action: 'undo' | 'redo'): DemoChapterMoveProposal { return { generation: 1, action, chapterId: original.operation.chapterId, from: original.operation.from, to: original.operation.to, chapterDigest: original.operation.chapterDigest, expectedRevision: null, sourceOperationId: original.operation.operationId, expectedOperationId: latest.operation.operationId }; }
async function semantic(id: string, family: string, op: string, client: Client, body: object) { const r = await fetch(`${server.url.origin}/api/contents/${id}/${family}/${op}`, { method: 'POST', headers: { cookie: client.cookie, origin: fixture.origin, 'content-type': 'application/json' }, body: JSON.stringify(body) }); return { status: r.status, data: await r.json() }; }
async function raw(s: Awaited<ReturnType<typeof capturedSetup>>, actor: 'actor' | 'other', change: (doc: Y.Doc) => void) {
    const auth = (await fixture.db `SELECT s.id::text,user_id::text,u.name,u.email,active_organization_id::text FROM sessions s JOIN users u ON u.id=s.user_id WHERE user_id=${s[actor].userId} AND kind='portal'`)[0] as Session, row = await durable(s.id), doc = new Y.Doc();
    try {
        Y.applyUpdate(doc, new Uint8Array(row.encoded_state));
        const vector = Y.encodeStateVector(doc);
        change(doc);
        return await commitCollaborationUpdate(fixture.db, auth, s.id, 1, Y.encodeStateAsUpdate(doc, vector), row.revision);
    }
    finally {
        doc.destroy();
    }
}
test('repeated own Chapter moves preserve peer child additions and native titles through both inverses', async () => {
    const s = await capturedSetup('chapter-move-preservation'), a = connect(s.other.client, s.id);
    try {
        await a.ready();
        const d = canonical(a.doc), id = d.chapters[0]!.id, source = crypto.randomUUID(), one = await request(s.id, source, s.other.client, middle(a.doc));
        expect(one.status).toBe(200);
        const two = await request(s.id, crypto.randomUUID(), s.other.client, proposal(one.data.draft, id, { previousChapterId: d.chapters[2]!.id, nextChapterId: null }, 2));
        expect(two.status).toBe(200);
        const peer = connect(s.actor.client, s.id);
        try {
            await peer.ready();
            peer.doc.transact(() => { editDraftLabel(peer.doc, { type: 'chapter', id, field: 'title' }, '  Peer Chapter  ', {}); editDraftLabel(peer.doc, { type: 'screen', id: d.chapters[0]!.screens[0]!.id, field: 'title' }, 'Peer child', {}); }, {});
            await waitFor(async () => (await durable(s.id)).revision === 4 && !peer.provider.hasUnsyncedChanges, 'peer native labels committed');
        }
        finally {
            await peer.close();
        }
        const current = decodeDraft(new Uint8Array((await durable(s.id)).encoded_state)) as DemoDraft, last = current.chapters.find(c => c.id === id)!.screens.at(-1)!.id;
        const added = await semantic(s.id, 'demo-screen-operations', crypto.randomUUID(), s.actor.client, { generation: 1, action: 'create', screenId: null, screen: { assetId: s.media.assetId, title: 'Peer addition', altText: 'Purple' }, placement: { chapterId: id, previousScreenId: last, nextScreenId: null }, expectedRevision: 4, sourceOperationId: null, expectedOperationId: null });
        expect(added.status).toBe(200);
        const preserved = added.data.draft.chapters.find((c: any) => c.id === id);
        let latest = two.data;
        for (const [original, action] of [[two.data, 'undo'], [one.data, 'undo'], [one.data, 'redo'], [two.data, 'redo']] as const) {
            const result = await request(s.id, crypto.randomUUID(), s.other.client, inverse(original, latest, action));
            expect(result.status).toBe(200);
            expect(result.data.draft.chapters.find((c: any) => c.id === id)).toEqual(preserved);
            latest = result.data;
        }
        const audits = await fixture.db `SELECT summary->'changes' AS changes FROM audit_events WHERE target_id=${s.id} AND operation='content.draft.demo_chapter_move_undone' ORDER BY created_at`;
        expect(audits[0].changes.chapterTitle).toBe('  Peer Chapter  ');
        expect(audits[0].changes.screenCount).toBe(3);
        expect(audits[0].changes.fromPosition).toBe(3);
        expect(audits[0].changes.toPosition).toBe(2);
        const original = (await fixture.db `SELECT initial_chapter,chapter_digest FROM demo_chapter_move_operations WHERE content_id=${s.id} AND operation_id=${source}::uuid`)[0];
        expect(original.initial_chapter).toEqual(d.chapters[0]);
        expect(original.chapter_digest).toBe(one.data.operation.chapterDigest);
    }
    finally {
        await a.close();
    }
});
test('foreign Chapter move away/back cannot be masked by a later own move and inverse', async () => {
    const s = await capturedSetup('chapter-move-peer'), a = connect(s.actor.client, s.id);
    try {
        await a.ready();
        const one = await request(s.id, crypto.randomUUID(), s.actor.client, middle(a.doc)), id = one.data.operation.chapterId;
        expect(one.status).toBe(200);
        const peer = await request(s.id, crypto.randomUUID(), s.other.client, proposal(one.data.draft, id, one.data.operation.from, 2));
        expect(peer.status).toBe(200);
        const back = await request(s.id, crypto.randomUUID(), s.other.client, inverse(peer.data, peer.data, 'undo'));
        expect(back.status).toBe(200);
        const own = await request(s.id, crypto.randomUUID(), s.actor.client, proposal(back.data.draft, id, one.data.operation.from, 4));
        expect(own.status).toBe(200);
        const ownUndo = await request(s.id, crypto.randomUUID(), s.actor.client, inverse(own.data, own.data, 'undo'));
        expect(ownUndo.status).toBe(200);
        const before = await counts(s.id), bytes = Buffer.from((await durable(s.id)).encoded_state);
        expect((await request(s.id, crypto.randomUUID(), s.actor.client, inverse(one.data, ownUndo.data, 'undo'))).status).toBe(409);
        expect(await counts(s.id)).toEqual(before);
        expect(Buffer.from((await durable(s.id)).encoded_state)).toEqual(bytes);
    }
    finally {
        await a.close();
    }
});
test('foreign parent Chapter POSITION leaves Screen insertion and Screen move sources usable', async () => {
    const s = await capturedSetup('chapter-move-child-sources'), a = connect(s.actor.client, s.id);
    try {
        await a.ready();
        const d = canonical(a.doc), parent = d.chapters[0]!, screen = parent.screens[0]!, screenSource = crypto.randomUUID();
        const moved = await semantic(s.id, 'demo-screen-move-operations', screenSource, s.actor.client, { generation: 1, action: 'move', screenId: screen.id, from: demoScreenPlacement(d, screen.id), to: { chapterId: parent.id, previousScreenId: parent.screens[1]!.id, nextScreenId: null }, screenDigest: createHash('sha256').update(JSON.stringify(screen)).digest('hex'), expectedRevision: 1, sourceOperationId: null, expectedOperationId: null });
        expect(moved.status).toBe(200);
        const parentMove = await request(s.id, crypto.randomUUID(), s.other.client, proposal(moved.data.draft, parent.id, { previousChapterId: d.chapters[1]!.id, nextChapterId: d.chapters[2]!.id }, 2));
        expect(parentMove.status).toBe(200);
        const undone = await semantic(s.id, 'demo-screen-move-operations', crypto.randomUUID(), s.actor.client, { ...moved.data.operation, operationId: undefined, action: 'undo', expectedRevision: null, sourceOperationId: screenSource, expectedOperationId: screenSource, revision: undefined });
        expect(undone.status).toBe(200);
        const empty = d.chapters[2]!.id, source = crypto.randomUUID(), created = await semantic(s.id, 'demo-screen-operations', source, s.actor.client, { generation: 1, action: 'create', screenId: null, screen: { assetId: s.media.assetId, title: 'Library', altText: 'Purple' }, placement: { chapterId: empty, previousScreenId: null, nextScreenId: null }, expectedRevision: 4, sourceOperationId: null, expectedOperationId: null });
        expect(created.status).toBe(200);
        const changed = await request(s.id, crypto.randomUUID(), s.other.client, proposal(created.data.draft, empty, { previousChapterId: null, nextChapterId: d.chapters[1]!.id }, 5));
        expect(changed.status).toBe(200);
        const removed = await semantic(s.id, 'demo-screen-operations', crypto.randomUUID(), s.actor.client, { generation: 1, action: 'remove', screenId: created.data.operation.screenId, screen: null, placement: created.data.operation.placement, expectedRevision: null, sourceOperationId: source, expectedOperationId: source });
        expect(removed.status).toBe(200);
        const restored = await semantic(s.id, 'demo-screen-operations', crypto.randomUUID(), s.actor.client, { generation: 1, action: 'restore', screenId: created.data.operation.screenId, screen: null, placement: created.data.operation.placement, expectedRevision: null, sourceOperationId: source, expectedOperationId: removed.data.operation.operationId });
        expect(restored.status).toBe(200);
    }
    finally {
        await a.close();
    }
});
test('current authority precedes exact cold/older generation move recovery', async () => {
    const s = await capturedSetup('chapter-move-recovery'), a = connect(s.other.client, s.id);
    try {
        await a.ready();
        const p = middle(a.doc), op = crypto.randomUUID(), saved = await request(s.id, op, s.other.client, p);
        expect(saved.status).toBe(200);
        expect(Object.keys(saved.data.operation).sort()).toEqual(['operationId', 'action', 'chapterId', 'from', 'to', 'chapterDigest', 'sourceOperationId', 'generation', 'revision'].sort());
        await a.close();
        await unlink(join(storageRoot, s.media.key));
        const before = await counts(s.id);
        expect((await request(s.id, op, s.other.client, p)).data).toMatchObject({ operation: saved.data.operation, recovered: true });
        expect((await request(s.id, crypto.randomUUID(), s.other.client, p)).status).toBe(503);
        expect((await request(s.id, op, s.actor.client)).data.operation).toBeNull();
        expect((await request(s.id, op, s.other.client, { ...p, to: p.from })).status).toBe(422);
        expect((await request(s.id, op, s.other.client, { ...p, chapterDigest: 'a'.repeat(64) })).status).toBe(409);
        await fixture.db `UPDATE contents SET generation=2 WHERE id=${s.id}`;
        await fixture.db `UPDATE content_drafts SET generation=2 WHERE content_id=${s.id}`;
        const old = await request(s.id, op, s.other.client);
        expect(old.status).toBe(200);
        expect(old.data.operation).toEqual(saved.data.operation);
        expect(old.data.content.generation).toBe(2);
        expect((await request(s.id, op, s.other.client, p)).data.recovered).toBe(true);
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
test('stream admission queues exact status before partial move body and nonowner returns unavailable', async () => {
    const s = await capturedSetup('chapter-move-stream'), a = connect(s.actor.client, s.id);
    let nonowner: Awaited<ReturnType<typeof createCollaboration>> | undefined;
    try {
        await a.ready();
        const op = crypto.randomUUID(), body = middle(a.doc);
        let controller!: ReadableStreamDefaultController<Uint8Array>;
        const stream = new ReadableStream<Uint8Array>({ start(value) { controller = value; } }), entered = new Promise<void>(resolve => { admitted = resolve; });
        const post = fetch(`${server.url.origin}/api/contents/${s.id}/demo-chapter-move-operations/${op}`, { method: 'POST', headers: { cookie: s.actor.client.cookie, origin: fixture.origin, 'content-type': 'application/json' }, body: stream, duplex: 'half' } as RequestInit);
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
        expect((await api(new Request(`${fixture.origin}/api/contents/${s.id}/demo-chapter-move-operations/${crypto.randomUUID()}?generation=1`, { headers: { cookie: s.actor.client.cookie } }))).status).toBe(503);
    }
    finally {
        admitted = null;
        await nonowner?.close();
        await a.close();
    }
});
test('audit and final lease/session failure roll back order, references, causality and receipt', async () => {
    const s = await capturedSetup('chapter-move-rollback'), doc = new Y.Doc();
    try {
        const stored = await durable(s.id);
        Y.applyUpdate(doc, new Uint8Array(stored.encoded_state));
        const p = middle(doc), before = await counts(s.id), bytes = Buffer.from(stored.encoded_state), refs = await fixture.db `SELECT asset_id::text,reference_kind,reference_id::text FROM media_references WHERE project_id=${s.projectId} ORDER BY reference_id,reference_kind,asset_id`;
        await fixture.db.unsafe("CREATE FUNCTION reject_chapter_move_audit() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN IF NEW.operation='content.draft.demo_chapter_moved' THEN RAISE EXCEPTION 'Synthetic audit failure'; END IF; RETURN NEW; END $$");
        await fixture.db.unsafe('CREATE TRIGGER reject_chapter_move_audit BEFORE INSERT ON audit_events FOR EACH ROW EXECUTE FUNCTION reject_chapter_move_audit()');
        try {
            await expect(commitDemoChapterMoveOperation(fixture.db, s.auth, s.id, crypto.randomUUID(), p, 1, async () => { })).rejects.toThrow();
        }
        finally {
            await fixture.db.unsafe('DROP TRIGGER reject_chapter_move_audit ON audit_events');
            await fixture.db.unsafe('DROP FUNCTION reject_chapter_move_audit()');
        }
        let reached = false;
        await expect(commitDemoChapterMoveOperation(fixture.db, s.auth, s.id, crypto.randomUUID(), p, 1, async () => { reached = true; throw Error('Synthetic lease lost'); })).rejects.toThrow('Synthetic lease lost');
        expect(reached).toBe(true);
        await fixture.db `UPDATE sessions SET expires_at=clock_timestamp()+interval '500 milliseconds' WHERE id=${s.auth.id}`;
        let expiryReached = false;
        await expect(commitDemoChapterMoveOperation(fixture.db, s.auth, s.id, crypto.randomUUID(), p, 1, async () => { expiryReached = true; await Bun.sleep(650); })).rejects.toThrow();
        expect(expiryReached).toBe(true);
        expect(await counts(s.id)).toEqual(before);
        expect(Buffer.from((await durable(s.id)).encoded_state)).toEqual(bytes);
        expect(await fixture.db `SELECT asset_id::text,reference_kind,reference_id::text FROM media_references WHERE project_id=${s.projectId} ORDER BY reference_id,reference_kind,asset_id`).toEqual(refs);
        expect((await fixture.db `SELECT chapter_id FROM demo_chapter_watermarks WHERE content_id=${s.id}`).length).toBe(0);
    }
    finally {
        doc.destroy();
    }
});
test('fresh queued Member authority rejects move after membership removal while waiting', async () => {
    const s = await capturedSetup('chapter-move-authority'), a = connect(s.actor.client, s.id);
    try {
        await a.ready();
        const p = middle(a.doc);
        let release!: () => void, locked!: () => void;
        const acquired = new Promise<void>(resolve => { locked = resolve; }), unlock = new Promise<void>(resolve => { release = resolve; });
        const lock = fixture.db.begin(async (tx) => { await tx `SELECT id FROM projects WHERE id=${s.projectId} FOR UPDATE`; locked(); await unlock; await tx `DELETE FROM project_memberships WHERE project_id=${s.projectId} AND user_id=${s.other.userId}`; });
        await acquired;
        const pending = request(s.id, crypto.randomUUID(), s.other.client, p);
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
test('strict live original/inverse constraints and purge scrub private move provenance', async () => {
    const s = await capturedSetup('chapter-move-purge'), a = connect(s.actor.client, s.id), op = crypto.randomUUID();
    try {
        await a.ready();
        const saved = await request(s.id, op, s.actor.client, middle(a.doc));
        expect(saved.status).toBe(200);
        expect((await request(s.id, crypto.randomUUID(), s.actor.client, inverse(saved.data, saved.data, 'undo'))).status).toBe(200);
    }
    finally {
        await a.close();
    }
    for (const field of ['generation', 'action', 'chapter_digest', 'proposal_digest', 'revision', 'initial_chapter', 'from_placement', 'to_placement'])
        await expect((async () => await fixture.db.unsafe(`UPDATE demo_chapter_move_operations SET ${field}=NULL WHERE operation_id=$1::uuid`, [op]))()).rejects.toThrow();
    await fixture.db.begin(tx => purgeProjectContents(tx, s.projectId));
    const rows = await fixture.db `SELECT actor_id::text,operation_id::text,content_id,project_id,chapter_id,from_placement,to_placement,chapter_digest,proposal_digest,initial_chapter,source_operation_id FROM demo_chapter_move_operations WHERE actor_id=${s.actor.userId}`;
    expect(rows).toHaveLength(2);
    for (const row of rows)
        expect(row).toMatchObject({ content_id: null, project_id: null, chapter_id: null, from_placement: null, to_placement: null, chapter_digest: null, proposal_digest: null, initial_chapter: null, source_operation_id: null });
    expect((await fixture.db `SELECT chapter_id FROM demo_chapter_watermarks WHERE content_id=${s.id}`).length).toBe(0);
    expect((await fixture.db `SELECT asset_id FROM media_references WHERE reference_id=${s.id}`).length).toBe(0);
});
test('strict forward review and source orientation reject malformed, stale and foreign inverse attempts', async () => {
    const s = await capturedSetup('chapter-move-guards'), a = connect(s.actor.client, s.id);
    try {
        await a.ready();
        const p = middle(a.doc), before = await counts(s.id);
        for (const bad of [{ ...p, extra: true }, { ...p, chapterDigest: 'bad' }, { ...p, to: { previousChapterId: p.chapterId, nextChapterId: null } }, { ...p, from: { previousChapterId: [p.from.nextChapterId], nextChapterId: null } }, { ...p, to: p.from }])
            expect((await request(s.id, crypto.randomUUID(), s.actor.client, bad)).status).toBe(422);
        for (const bad of [{ ...p, chapterDigest: 'a'.repeat(64) }, { ...p, expectedRevision: 2 }, { ...p, from: { previousChapterId: null, nextChapterId: null } }, { ...p, to: { previousChapterId: createId(), nextChapterId: null } }])
            expect((await request(s.id, crypto.randomUUID(), s.actor.client, bad)).status).toBe(409);
        expect(await counts(s.id)).toEqual(before);
        const saved = await request(s.id, crypto.randomUUID(), s.actor.client, p);
        expect(saved.status).toBe(200);
        const undo = inverse(saved.data, saved.data, 'undo');
        expect((await request(s.id, crypto.randomUUID(), s.other.client, undo)).status).toBe(409);
        expect((await request(s.id, crypto.randomUUID(), s.actor.client, { ...undo, from: undo.to, to: undo.from })).status).toBe(409);
        expect((await request(s.id, crypto.randomUUID(), s.actor.client, { ...undo, expectedOperationId: crypto.randomUUID() })).status).toBe(409);
    }
    finally {
        await a.close();
    }
});
test('raw Chapter moves and identical-value order reinsertion are rejected atomically', async () => {
    const s = await capturedSetup('chapter-move-raw'), before = await counts(s.id), bytes = Buffer.from((await durable(s.id)).encoded_state);
    for (const at of [0, 1])
        await expect(raw(s, 'other', doc => { const order = doc.getMap('draft').get('chapterOrder') as Y.Array<string>, id = order.get(0)!; order.delete(0, 1); order.insert(at, [id]); })).rejects.toThrow();
    expect(await counts(s.id)).toEqual(before);
    expect(Buffer.from((await durable(s.id)).encoded_state)).toEqual(bytes);
});
test('foreign target moves fence original Chapter creation after a position round trip', async () => {
    const s = await capturedSetup('chapter-move-source-creation'), a = connect(s.actor.client, s.id);
    try {
        await a.ready();
        const d = canonical(a.doc), source = crypto.randomUUID();
        const created = await semantic(s.id, 'demo-chapter-operations', source, s.actor.client, { generation: 1, action: 'create', chapterId: null, chapter: { title: 'Original empty' }, placement: { previousChapterId: d.chapters[2]!.id, nextChapterId: null }, expectedRevision: 1, sourceOperationId: null, expectedOperationId: null });
        expect(created.status).toBe(200);
        const id = created.data.operation.chapterId, peer = await request(s.id, crypto.randomUUID(), s.other.client, proposal(created.data.draft, id, { previousChapterId: d.chapters[1]!.id, nextChapterId: d.chapters[2]!.id }, 2));
        expect(peer.status).toBe(200);
        const back = await request(s.id, crypto.randomUUID(), s.other.client, inverse(peer.data, peer.data, 'undo'));
        expect(back.status).toBe(200);
        expect((await semantic(s.id, 'demo-chapter-operations', crypto.randomUUID(), s.actor.client, { generation: 1, action: 'remove', chapterId: id, chapter: null, placement: created.data.operation.placement, expectedRevision: null, sourceOperationId: source, expectedOperationId: source })).status).toBe(409);
        const watermark = (await fixture.db `SELECT sequence::text FROM demo_chapter_watermarks WHERE content_id=${s.id} AND chapter_id=${id} AND actor_id=${s.other.userId}`)[0];
        expect(watermark.sequence).not.toBeNull();
    }
    finally {
        await a.close();
    }
});
test('retained Chapter map and native container replacements cannot cross the move boundary', async () => {
    const s = await capturedSetup('chapter-move-identities'), a = connect(s.actor.client, s.id);
    try {
        await a.ready();
        await unlink(join(storageRoot, s.media.key));
        const p = middle(a.doc), saved = await request(s.id, crypto.randomUUID(), s.actor.client, p);
        expect(saved.status).toBe(200);
        const before = await durable(s.id), ids = (doc: Y.Doc) => { const map = (doc.getMap('draft').get('chapters') as Y.Map<Y.Map<unknown>>).get(p.chapterId)!; return [map._item!.id, (map.get('title') as Y.Text)._item!.id, (map.get('screenOrder') as Y.Array<string>)._item!.id]; };
        const baseline = ids(a.doc), bytes = Buffer.from(before.encoded_state);
        for (const field of ['title', 'screenOrder', 'map'])
            await expect(raw(s, 'other', doc => {
                const chapters = doc.getMap('draft').get('chapters') as Y.Map<Y.Map<unknown>>, map = chapters.get(p.chapterId)!;
                if (field === 'title')
                    map.set('title', new Y.Text((map.get('title') as Y.Text).toString()));
                else if (field === 'screenOrder') {
                    const order = new Y.Array<string>();
                    order.push((map.get('screenOrder') as Y.Array<string>).toArray());
                    map.set('screenOrder', order);
                }
                else {
                    const order = new Y.Array<string>();
                    order.push((map.get('screenOrder') as Y.Array<string>).toArray());
                    const replacement = new Y.Map<unknown>([['id', p.chapterId], ['title', new Y.Text((map.get('title') as Y.Text).toString())], ['screenOrder', order]]);
                    if (map.has('deleted'))
                        replacement.set('deleted', map.get('deleted'));
                    chapters.set(p.chapterId, replacement);
                }
            })).rejects.toThrow();
        expect(Buffer.from((await durable(s.id)).encoded_state)).toEqual(bytes);
        const undone = await request(s.id, crypto.randomUUID(), s.actor.client, inverse(saved.data, saved.data, 'undo'));
        expect(undone.status).toBe(200);
        const doc = new Y.Doc();
        try {
            Y.applyUpdate(doc, Buffer.from(undone.data.stateBase64, 'base64'));
            expect(ids(doc)).toEqual(baseline);
        }
        finally {
            doc.destroy();
        }
    }
    finally {
        await a.close();
    }
});
test('own Chapter creation move and move Undo retain its original insertion Undo source', async () => {
    const s = await capturedSetup('chapter-move-own-creation'), a = connect(s.actor.client, s.id);
    try {
        await a.ready();
        const d = canonical(a.doc), source = crypto.randomUUID();
        const created = await semantic(s.id, 'demo-chapter-operations', source, s.actor.client, { generation: 1, action: 'create', chapterId: null, chapter: { title: 'My empty' }, placement: { previousChapterId: d.chapters[2]!.id, nextChapterId: null }, expectedRevision: 1, sourceOperationId: null, expectedOperationId: null });
        expect(created.status).toBe(200);
        const id = created.data.operation.chapterId, moved = await request(s.id, crypto.randomUUID(), s.actor.client, proposal(created.data.draft, id, { previousChapterId: null, nextChapterId: d.chapters[0]!.id }, 2));
        expect(moved.status).toBe(200);
        const undone = await request(s.id, crypto.randomUUID(), s.actor.client, inverse(moved.data, moved.data, 'undo'));
        expect(undone.status).toBe(200);
        const hidden = await semantic(s.id, 'demo-chapter-operations', crypto.randomUUID(), s.actor.client, { generation: 1, action: 'remove', chapterId: id, chapter: null, placement: created.data.operation.placement, expectedRevision: null, sourceOperationId: source, expectedOperationId: source });
        expect(hidden.status).toBe(200);
        expect(hidden.data.draft).toEqual(d);
        const restored = await semantic(s.id, 'demo-chapter-operations', crypto.randomUUID(), s.actor.client, { generation: 1, action: 'restore', chapterId: id, chapter: null, placement: created.data.operation.placement, expectedRevision: null, sourceOperationId: source, expectedOperationId: hidden.data.operation.operationId });
        expect(restored.status).toBe(200);
        expect(restored.data.draft).toEqual(created.data.draft);
    }
    finally {
        await a.close();
    }
});
