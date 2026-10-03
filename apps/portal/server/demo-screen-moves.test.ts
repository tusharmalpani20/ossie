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
    storageRoot = await mkdtemp(join(tmpdir(), "ossie-demo-screen-move-053-"));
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
    const response = await fetch(`${server.url.origin}/api/contents/${id}/demo-screen-move-operations/${op}${body ? "" : `?generation=${generation}`}`, {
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
test('Member moves a captured Screen while keeping original Guide and native labels', async () => {
    const s = await setup('screen-move-captured'), media = await image(s);
    const seed = buildCaptureDraft('demo', 'Captured', '', Array.from({ length: 2 }, (_, i) => ({ assetId: media.assetId, width: 9, height: 7, instruction: i ? 'Finish' : 'Next', altText: 'Image', sourceUrl: null, click: { x: .25, y: .5 } })));
    const content = await fixture.db.begin(tx => createContent(tx, s.auth, { id: s.projectId, organizationId: s.org }, seed, 'capture', [media.assetId])), id = content.content.id as string, a = connect(s.other.client, id);
    try {
        await a.ready();
        const d = canonical(a.doc), chapter = d.chapters[0]!, screen = chapter.screens[0]!, next = chapter.screens[1]!.id;
        const p = { generation: 1, action: 'move', screenId: screen.id, from: { chapterId: chapter.id, previousScreenId: null, nextScreenId: next }, to: { chapterId: chapter.id, previousScreenId: next, nextScreenId: null }, screenDigest: createHash('sha256').update(JSON.stringify(screen)).digest('hex'), expectedRevision: 1, sourceOperationId: null, expectedOperationId: null };
        const saved = await request(id, crypto.randomUUID(), s.other.client, p);
        expect(saved.status).toBe(200);
        expect(saved.data.draft.chapters[0].screens[1]).toEqual(screen);
    }
    finally {
        await a.close();
    }
});
import { demoScreenPlacement, editDraftLabel, createDemoChapter, type DemoScreenMoveProposal, type DemoScreenProposal } from '@ossie/shared';
import { commitDemoScreenMoveOperation } from './demo-screen-moves';
async function capturedSetup(label: string) {
    const s = await setup(label), media = await image(s), seed = buildCaptureDraft('demo', 'Captured', '', Array.from({ length: 3 }, (_, i) => ({ assetId: media.assetId, width: 9, height: 7, instruction: i === 0 ? '  Open workspace  ' : i === 1 ? 'Review' : 'Finish', altText: '  Purple image  ', sourceUrl: null, click: { x: .25, y: .5 } })));
    const native = new Y.Doc();
    try {
        Y.applyUpdate(native, seed.state);
        const first = canonical(native).chapters[0]!.screens[0]!.id;
        // Capture creation trims review input; native edits legitimately retain exact padding.
        editDraftLabel(native, { type: 'screen', id: first, field: 'title' }, '  Open workspace  ', {});
        editDraftLabel(native, { type: 'screen', id: first, field: 'altText' }, '  Purple image  ', {});
        seed.state = Y.encodeStateAsUpdate(native);
        seed.canonical = decodeDraft(seed.state);
    }
    finally {
        native.destroy();
    }
    const content = await fixture.db.begin(tx => createContent(tx, s.auth, { id: s.projectId, organizationId: s.org }, seed, 'capture', [media.assetId]));
    return { ...s, id: content.content.id as string, media };
}
async function durable(id: string) { return (await fixture.db `SELECT c.revision,c.generation,d.encoded_state FROM contents c JOIN content_drafts d ON d.content_id=c.id WHERE c.id=${id}`)[0]; }
async function counts(id: string) { return { history: (await fixture.db `SELECT id FROM content_history WHERE content_id=${id}`).length, audit: (await fixture.db `SELECT id FROM audit_events WHERE target_id=${id}`).length, operations: (await fixture.db `SELECT id FROM demo_screen_move_operations WHERE content_id=${id}`).length }; }
function proposal(draft: DemoDraft, screenId: string, to: DemoScreenMoveProposal['to'], revision: number): DemoScreenMoveProposal {
    const screen = draft.chapters.flatMap(c => c.screens).find(s => s.id === screenId)!;
    return { generation: 1, action: 'move', screenId, from: demoScreenPlacement(draft, screenId), to, screenDigest: createHash('sha256').update(JSON.stringify(screen)).digest('hex'), expectedRevision: revision, sourceOperationId: null, expectedOperationId: null };
}
function middle(doc: Y.Doc, revision = 1) { const d = canonical(doc), c = d.chapters[0]!; return proposal(d, c.screens[0]!.id, { chapterId: c.id, previousScreenId: c.screens[1]!.id, nextScreenId: c.screens[2]!.id }, revision); }
function inverse(original: any, latest: any, action: 'undo' | 'redo'): DemoScreenMoveProposal { return { generation: 1, action, screenId: original.operation.screenId, from: original.operation.from, to: original.operation.to, screenDigest: original.operation.screenDigest, expectedRevision: null, sourceOperationId: original.operation.operationId, expectedOperationId: latest.operation.operationId }; }
async function raw(s: Awaited<ReturnType<typeof capturedSetup>>, actor: 'actor' | 'other', change: (doc: Y.Doc) => void) {
    const auth = (await fixture.db `SELECT s.id::text,user_id::text,u.name,u.email,active_organization_id::text FROM sessions s JOIN users u ON u.id=s.user_id WHERE user_id=${s[actor].userId} AND kind='portal'`)[0] as Session;
    const row = await durable(s.id), doc = new Y.Doc();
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
async function screenRequest(id: string, op: string, client: Client, body: DemoScreenProposal) { const response = await fetch(`${server.url.origin}/api/contents/${id}/demo-screen-operations/${op}`, { method: 'POST', headers: { cookie: client.cookie, origin: fixture.origin, 'content-type': 'application/json' }, body: JSON.stringify(body) }); return { status: response.status, data: await response.json() }; }
async function chapterRequest(id: string, client: Client, body: object) { const response = await fetch(`${server.url.origin}/api/contents/${id}/demo-chapter-operations/${crypto.randomUUID()}`, { method: 'POST', headers: { cookie: client.cookie, origin: fixture.origin, 'content-type': 'application/json' }, body: JSON.stringify(body) }); return { status: response.status, data: await response.json() }; }
test('two own captured moves Undo both and Redo both preserve native labels, Guides and immutable receipts', async () => {
    const s = await capturedSetup('screen-move-chain'), a = connect(s.other.client, s.id);
    try {
        await a.ready();
        const initial = canonical(a.doc), p = middle(a.doc), first = await request(s.id, crypto.randomUUID(), s.other.client, p);
        expect(first.status).toBe(200);
        const second = await request(s.id, crypto.randomUUID(), s.other.client, proposal(first.data.draft, p.screenId, p.from, 2));
        expect(second.status).toBe(200);
        const undo2 = await request(s.id, crypto.randomUUID(), s.other.client, inverse(second.data, second.data, 'undo'));
        expect(undo2.status).toBe(200);
        const undo1 = await request(s.id, crypto.randomUUID(), s.other.client, inverse(first.data, undo2.data, 'undo'));
        expect(undo1.status).toBe(200);
        expect(undo1.data.draft).toEqual(initial);
        const redo1 = await request(s.id, crypto.randomUUID(), s.other.client, inverse(first.data, undo1.data, 'redo'));
        expect(redo1.status).toBe(200);
        const redo2 = await request(s.id, crypto.randomUUID(), s.other.client, inverse(second.data, redo1.data, 'redo'));
        expect(redo2.status).toBe(200);
        expect(redo2.data.draft).toEqual(initial);
        const rows = await fixture.db `SELECT action,source_operation_id::text,initial_screen,causal_anchor::text FROM demo_screen_move_operations WHERE content_id=${s.id} ORDER BY revision`;
        expect(rows.map((r: any) => r.action)).toEqual(['move', 'move', 'undo', 'undo', 'redo', 'redo']);
        expect(rows.slice(2).every((r: any) => r.initial_screen === null && r.causal_anchor === null)).toBe(true);
        expect(rows[0].initial_screen.title).toBe('  Open workspace  ');
        const audit = (await fixture.db `SELECT summary FROM audit_events WHERE target_id=${s.id} AND operation='content.draft.demo_screen_moved' ORDER BY created_at`)[0];
        expect(audit.summary.changes.fromChapterTitle).toBe('Workflow');
        expect(audit.summary.changes.toChapterTitle).toBe('Workflow');
        expect(audit.summary.changes.fromPosition).toBe(1);
        expect(audit.summary.changes.toPosition).toBe(2);
        const old = new Y.Doc(), current = new Y.Doc();
        try {
            Y.applyUpdate(old, new Uint8Array((await fixture.db `SELECT encoded_state FROM content_history WHERE content_id=${s.id} AND revision=1`)[0].encoded_state));
            Y.applyUpdate(current, new Uint8Array((await durable(s.id)).encoded_state));
            for (const collection of ['screens', 'overlays']) {
                const before = old.getMap('draft').get(collection) as Y.Map<Y.Map<unknown>>, after = current.getMap('draft').get(collection) as Y.Map<Y.Map<unknown>>;
                for (const [id, map] of before) {
                    expect(after.get(id)!._item!.id).toEqual(map._item!.id);
                    for (const [key, value] of map) {
                        if (value instanceof Y.AbstractType)
                            expect((after.get(id)!.get(key) as Y.AbstractType<any>)._item!.id).toEqual(value._item!.id);
                    }
                }
            }
            expect((current.getMap('draft').get('screens') as Y.Map<Y.Map<unknown>>).get(p.screenId)!.has('deleted')).toBe(false);
        }
        finally {
            old.destroy();
            current.destroy();
        }
    }
    finally {
        await a.close();
    }
});
test('foreign target move away/back stays a barrier after later own move and its inverse', async () => {
    const s = await capturedSetup('screen-move-peer'), a = connect(s.actor.client, s.id);
    try {
        await a.ready();
        const p = middle(a.doc), first = await request(s.id, crypto.randomUUID(), s.actor.client, p);
        expect(first.status).toBe(200);
        const away = await request(s.id, crypto.randomUUID(), s.other.client, proposal(first.data.draft, p.screenId, p.from, 2));
        expect(away.status).toBe(200);
        const back = await request(s.id, crypto.randomUUID(), s.other.client, proposal(away.data.draft, p.screenId, p.to, 3));
        expect(back.status).toBe(200);
        const own = await request(s.id, crypto.randomUUID(), s.actor.client, proposal(back.data.draft, p.screenId, p.from, 4));
        expect(own.status).toBe(200);
        const ownUndo = await request(s.id, crypto.randomUUID(), s.actor.client, inverse(own.data, own.data, 'undo'));
        expect(ownUndo.status).toBe(200);
        const before = await counts(s.id), bytes = Buffer.from((await durable(s.id)).encoded_state);
        expect((await request(s.id, crypto.randomUUID(), s.actor.client, inverse(first.data, ownUndo.data, 'undo'))).status).toBe(409);
        expect(await counts(s.id)).toEqual(before);
        expect(Buffer.from((await durable(s.id)).encoded_state)).toEqual(bytes);
    }
    finally {
        await a.close();
    }
});
test('foreign captured title equal rewrite is causal even without audit and cannot be masked by own rewrite', async () => {
    const s = await capturedSetup('screen-move-native'), a = connect(s.actor.client, s.id);
    try {
        await a.ready();
        const p = middle(a.doc), saved = await request(s.id, crypto.randomUUID(), s.actor.client, p), before = await counts(s.id);
        const rewrite = (doc: Y.Doc) => { const title = (doc.getMap('draft').get('screens') as Y.Map<Y.Map<unknown>>).get(p.screenId)!.get('title') as Y.Text, value = title.toString(); title.delete(0, title.length); title.insert(0, value); };
        await raw(s, 'other', rewrite);
        await raw(s, 'actor', rewrite);
        expect(await counts(s.id)).toEqual(before);
        expect((await fixture.db `SELECT screen_id FROM demo_screen_watermarks WHERE content_id=${s.id} AND screen_id=${p.screenId} AND actor_id=${s.other.userId}`).length).toBe(1);
        expect((await request(s.id, crypto.randomUUID(), s.actor.client, inverse(saved.data, saved.data, 'undo'))).status).toBe(409);
    }
    finally {
        await a.close();
    }
});
test('harmless peer sibling insertion/remove and temporary native text do not mark target ownership', async () => {
    const s = await capturedSetup('screen-move-sibling'), a = connect(s.actor.client, s.id);
    try {
        await a.ready();
        const p = middle(a.doc), saved = await request(s.id, crypto.randomUUID(), s.actor.client, p), chapter = saved.data.draft.chapters[0], screenSource = crypto.randomUUID();
        const sibling = await screenRequest(s.id, screenSource, s.other.client, { generation: 1, action: 'create', screenId: null, screen: { assetId: s.media.assetId, title: 'Sibling', altText: 'Purple' }, placement: { chapterId: chapter.id, previousScreenId: p.screenId, nextScreenId: chapter.screens[2].id }, expectedRevision: 2, sourceOperationId: null, expectedOperationId: null });
        expect(sibling.status).toBe(200);
        const removed = await screenRequest(s.id, crypto.randomUUID(), s.other.client, { generation: 1, action: 'remove', screenId: sibling.data.operation.screenId, screen: null, placement: sibling.data.operation.placement, expectedRevision: null, sourceOperationId: screenSource, expectedOperationId: screenSource });
        expect(removed.status).toBe(200);
        await raw(s, 'other', doc => { const title = (doc.getMap('draft').get('screens') as Y.Map<Y.Map<unknown>>).get(p.screenId)!.get('title') as Y.Text; title.insert(title.length, 'x'); title.delete(title.length - 1, 1); });
        expect((await fixture.db `SELECT screen_id FROM demo_screen_watermarks WHERE content_id=${s.id} AND screen_id=${p.screenId} AND actor_id=${s.other.userId}`).length).toBe(0);
        expect((await request(s.id, crypto.randomUUID(), s.actor.client, inverse(saved.data, saved.data, 'undo'))).status).toBe(200);
    }
    finally {
        await a.close();
    }
});
test('captured cross Chapter move keeps empty Chapter and audits actual inverse positions without media reads', async () => {
    const s = await capturedSetup('screen-move-cross'), a = connect(s.actor.client, s.id);
    try {
        await a.ready();
        const initial = canonical(a.doc), chapter = await chapterRequest(s.id, s.actor.client, { generation: 1, action: 'create', chapterId: null, chapter: { title: 'Later' }, placement: { previousChapterId: initial.chapters[0]!.id, nextChapterId: null }, expectedRevision: 1, sourceOperationId: null, expectedOperationId: null });
        expect(chapter.status).toBe(200);
        const id = initial.chapters[0]!.screens[0]!.id, p = proposal(chapter.data.draft, id, { chapterId: chapter.data.operation.chapterId, previousScreenId: null, nextScreenId: null }, 2);
        await unlink(join(storageRoot, s.media.key));
        const saved = await request(s.id, crypto.randomUUID(), s.actor.client, p);
        expect(saved.status).toBe(200);
        expect(saved.data.draft.chapters[1].screens[0]).toEqual(initial.chapters[0]!.screens[0]);
        const undone = await request(s.id, crypto.randomUUID(), s.actor.client, inverse(saved.data, saved.data, 'undo'));
        expect(undone.status).toBe(200);
        expect(undone.data.draft.chapters[1].screens).toEqual([]);
        const audit = (await fixture.db `SELECT summary FROM audit_events WHERE target_id=${s.id} AND operation='content.draft.demo_screen_move_undone'`)[0];
        expect(audit.summary.changes).toMatchObject({ fromChapterTitle: 'Later', toChapterTitle: 'Workflow', fromPosition: 1, toPosition: 1 });
    }
    finally {
        await a.close();
    }
});
test('strict reviewed digest, source orientation, actor and gaps reject without mutation', async () => {
    const s = await capturedSetup('screen-move-guards'), a = connect(s.actor.client, s.id);
    try {
        await a.ready();
        const p = middle(a.doc), before = await counts(s.id);
        for (const bad of [{ ...p, extra: true }, { ...p, screenDigest: 'bad' }, { ...p, expectedRevision: 0 }, { ...p, to: { ...p.to, previousScreenId: p.screenId } }, { ...p, from: { ...p.from, chapterId: [p.from.chapterId] } }, { ...p, to: p.from }])
            expect((await request(s.id, crypto.randomUUID(), s.actor.client, bad)).status).toBe(422);
        for (const bad of [{ ...p, screenDigest: 'a'.repeat(64) }, { ...p, expectedRevision: 2 }, { ...p, from: { ...p.from, nextScreenId: null } }, { ...p, to: { ...p.to, nextScreenId: createId() } }])
            expect((await request(s.id, crypto.randomUUID(), s.actor.client, bad)).status).toBe(409);
        expect(await counts(s.id)).toEqual(before);
        const saved = await request(s.id, crypto.randomUUID(), s.actor.client, p);
        expect(saved.status).toBe(200);
        const undo = inverse(saved.data, saved.data, 'undo');
        expect((await request(s.id, crypto.randomUUID(), s.other.client, undo)).status).toBe(409);
        expect((await request(s.id, crypto.randomUUID(), s.actor.client, { ...undo, from: undo.to, to: undo.from })).status).toBe(409);
        expect((await request(s.id, crypto.randomUUID(), s.actor.client, { ...undo, expectedOperationId: crypto.randomUUID() })).status).toBe(409);
        expect(await counts(s.id)).toEqual({ history: 2, audit: 2, operations: 1 });
    }
    finally {
        await a.close();
    }
});
test('raw move and canonical-equal target membership reinsertion remain forbidden', async () => {
    const s = await capturedSetup('screen-move-raw'), a = connect(s.actor.client, s.id);
    try {
        await a.ready();
        const before = await counts(s.id), bytes = Buffer.from((await durable(s.id)).encoded_state);
        for (const change of [(doc: Y.Doc) => { const order = [...(doc.getMap('draft').get('chapters') as Y.Map<Y.Map<unknown>>).values()][0]!.get('screenOrder') as Y.Array<string>, id = order.get(0)!; order.delete(0, 1); order.insert(1, [id]); }, (doc: Y.Doc) => { const order = [...(doc.getMap('draft').get('chapters') as Y.Map<Y.Map<unknown>>).values()][0]!.get('screenOrder') as Y.Array<string>, id = order.get(0)!; order.delete(0, 1); order.insert(0, [id]); }])
            await expect(raw(s, 'other', change)).rejects.toThrow();
        expect(await counts(s.id)).toEqual(before);
        expect(Buffer.from((await durable(s.id)).encoded_state)).toEqual(bytes);
        expect((await fixture.db `SELECT screen_id FROM demo_screen_watermarks WHERE content_id=${s.id}`).length).toBe(0);
    }
    finally {
        await a.close();
    }
});
test('Library create/move/native own Undo and insertion Undo keep original sources independent', async () => {
    const s = await setup('screen-move-insertion'), media = await image(s), a = connect(s.other.client, s.id);
    try {
        await a.ready();
        const chapter = canonical(a.doc).chapters[0]!.id, source = crypto.randomUUID();
        const first = await screenRequest(s.id, crypto.randomUUID(), s.other.client, { generation: 1, action: 'create', screenId: null, screen: { assetId: media.assetId, title: 'First', altText: 'Purple' }, placement: { chapterId: chapter, previousScreenId: null, nextScreenId: null }, expectedRevision: 1, sourceOperationId: null, expectedOperationId: null });
        expect(first.status).toBe(200);
        const second = await screenRequest(s.id, source, s.other.client, { generation: 1, action: 'create', screenId: null, screen: { assetId: media.assetId, title: 'Second', altText: 'Purple' }, placement: { chapterId: chapter, previousScreenId: first.data.operation.screenId, nextScreenId: null }, expectedRevision: 2, sourceOperationId: null, expectedOperationId: null });
        expect(second.status).toBe(200);
        const p = proposal(second.data.draft, second.data.operation.screenId, { chapterId: chapter, previousScreenId: null, nextScreenId: first.data.operation.screenId }, 3), saved = await request(s.id, crypto.randomUUID(), s.other.client, p);
        expect(saved.status).toBe(200);
        await waitFor(() => canonical(a.doc).chapters[0]!.screens[0]?.id === p.screenId, 'move fanout');
        const origin = {}, undo = new Y.UndoManager(a.doc.getMap('draft'), { trackedOrigins: new Set([origin]) });
        try {
            editDraftLabel(a.doc, { type: 'screen', id: p.screenId, field: 'title' }, 'My title', origin);
            await waitFor(async () => (await durable(s.id)).revision === 5 && !a.provider.hasUnsyncedChanges, 'native title persisted');
            undo.undo();
            await waitFor(async () => (await durable(s.id)).revision === 6 && !a.provider.hasUnsyncedChanges, 'native title undone');
        }
        finally {
            undo.destroy();
        }
        const undone = await request(s.id, crypto.randomUUID(), s.other.client, inverse(saved.data, saved.data, 'undo'));
        expect(undone.status).toBe(200);
        const hidden = await screenRequest(s.id, crypto.randomUUID(), s.other.client, { generation: 1, action: 'remove', screenId: p.screenId, screen: null, placement: second.data.operation.placement, expectedRevision: null, sourceOperationId: source, expectedOperationId: source });
        expect(hidden.status).toBe(200);
        expect(hidden.data.draft.chapters[0].screens.map((s: any) => s.id)).toEqual([first.data.operation.screenId]);
        expect((await fixture.db `SELECT causal_anchor::text FROM demo_screen_operations WHERE content_id=${s.id} AND operation_id=${source}::uuid`)[0].causal_anchor).not.toBeNull();
    }
    finally {
        await a.close();
    }
});
test('current authority precedes exact cold/older generation move recovery', async () => {
    const s = await capturedSetup('screen-move-recovery'), a = connect(s.other.client, s.id);
    try {
        await a.ready();
        const p = middle(a.doc), op = crypto.randomUUID(), saved = await request(s.id, op, s.other.client, p);
        expect(saved.status).toBe(200);
        expect(Object.keys(saved.data.operation).sort()).toEqual(['operationId', 'action', 'screenId', 'from', 'to', 'screenDigest', 'sourceOperationId', 'generation', 'revision'].sort());
        await a.close();
        await unlink(join(storageRoot, s.media.key));
        const before = await counts(s.id);
        expect((await request(s.id, op, s.other.client, p)).data).toMatchObject({ operation: saved.data.operation, recovered: true });
        expect((await request(s.id, crypto.randomUUID(), s.other.client, p)).status).toBe(503);
        expect((await request(s.id, op, s.actor.client)).data.operation).toBeNull();
        expect((await request(s.id, op, s.other.client, { ...p, to: p.from })).status).toBe(422);
        expect((await request(s.id, op, s.other.client, { ...p, screenDigest: 'a'.repeat(64) })).status).toBe(409);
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
    const s = await capturedSetup('screen-move-stream'), a = connect(s.actor.client, s.id);
    let nonowner: Awaited<ReturnType<typeof createCollaboration>> | undefined;
    try {
        await a.ready();
        const op = crypto.randomUUID(), body = middle(a.doc);
        let controller!: ReadableStreamDefaultController<Uint8Array>;
        const stream = new ReadableStream<Uint8Array>({ start(value) { controller = value; } }), entered = new Promise<void>(resolve => { admitted = resolve; });
        const post = fetch(`${server.url.origin}/api/contents/${s.id}/demo-screen-move-operations/${op}`, { method: 'POST', headers: { cookie: s.actor.client.cookie, origin: fixture.origin, 'content-type': 'application/json' }, body: stream, duplex: 'half' } as RequestInit);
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
        expect((await api(new Request(`${fixture.origin}/api/contents/${s.id}/demo-screen-move-operations/${crypto.randomUUID()}?generation=1`, { headers: { cookie: s.actor.client.cookie } }))).status).toBe(503);
    }
    finally {
        admitted = null;
        await nonowner?.close();
        await a.close();
    }
});
test('audit and final lease/session failure roll back order, references, causality and receipt', async () => {
    const s = await capturedSetup('screen-move-rollback'), doc = new Y.Doc();
    try {
        const stored = await durable(s.id);
        Y.applyUpdate(doc, new Uint8Array(stored.encoded_state));
        const p = middle(doc), before = await counts(s.id), bytes = Buffer.from(stored.encoded_state), refs = await fixture.db `SELECT asset_id::text,reference_kind,reference_id::text FROM media_references WHERE project_id=${s.projectId} ORDER BY reference_id,reference_kind,asset_id`;
        await fixture.db.unsafe("CREATE FUNCTION reject_screen_move_audit() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN IF NEW.operation='content.draft.demo_screen_moved' THEN RAISE EXCEPTION 'Synthetic audit failure'; END IF; RETURN NEW; END $$");
        await fixture.db.unsafe('CREATE TRIGGER reject_screen_move_audit BEFORE INSERT ON audit_events FOR EACH ROW EXECUTE FUNCTION reject_screen_move_audit()');
        try {
            await expect(commitDemoScreenMoveOperation(fixture.db, s.auth, s.id, crypto.randomUUID(), p, 1, async () => { })).rejects.toThrow();
        }
        finally {
            await fixture.db.unsafe('DROP TRIGGER reject_screen_move_audit ON audit_events');
            await fixture.db.unsafe('DROP FUNCTION reject_screen_move_audit()');
        }
        let reached = false;
        await expect(commitDemoScreenMoveOperation(fixture.db, s.auth, s.id, crypto.randomUUID(), p, 1, async () => { reached = true; throw Error('Synthetic lease lost'); })).rejects.toThrow('Synthetic lease lost');
        expect(reached).toBe(true);
        await fixture.db `UPDATE sessions SET expires_at=clock_timestamp()+interval '500 milliseconds' WHERE id=${s.auth.id}`;
        let expiryReached = false;
        await expect(commitDemoScreenMoveOperation(fixture.db, s.auth, s.id, crypto.randomUUID(), p, 1, async () => { expiryReached = true; await Bun.sleep(650); })).rejects.toThrow();
        expect(expiryReached).toBe(true);
        expect(await counts(s.id)).toEqual(before);
        expect(Buffer.from((await durable(s.id)).encoded_state)).toEqual(bytes);
        expect(await fixture.db `SELECT asset_id::text,reference_kind,reference_id::text FROM media_references WHERE project_id=${s.projectId} ORDER BY reference_id,reference_kind,asset_id`).toEqual(refs);
        expect((await fixture.db `SELECT screen_id FROM demo_screen_watermarks WHERE content_id=${s.id}`).length).toBe(0);
    }
    finally {
        doc.destroy();
    }
});
test('fresh queued Member authority rejects move after membership removal while waiting', async () => {
    const s = await capturedSetup('screen-move-authority'), a = connect(s.actor.client, s.id);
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
    const s = await capturedSetup('screen-move-purge'), a = connect(s.actor.client, s.id), op = crypto.randomUUID();
    try {
        await a.ready();
        const saved = await request(s.id, op, s.actor.client, middle(a.doc));
        expect(saved.status).toBe(200);
        expect((await request(s.id, crypto.randomUUID(), s.actor.client, inverse(saved.data, saved.data, 'undo'))).status).toBe(200);
    }
    finally {
        await a.close();
    }
    for (const field of ['generation', 'action', 'screen_digest', 'proposal_digest', 'revision', 'initial_screen', 'causal_anchor', 'from_placement', 'to_placement'])
        await expect((async () => await fixture.db.unsafe(`UPDATE demo_screen_move_operations SET ${field}=NULL WHERE operation_id=$1::uuid`, [op]))()).rejects.toThrow();
    await fixture.db.begin(tx => purgeProjectContents(tx, s.projectId));
    const rows = await fixture.db `SELECT actor_id::text,operation_id::text,content_id,project_id,screen_id,from_placement,to_placement,screen_digest,proposal_digest,initial_screen,causal_anchor,source_operation_id FROM demo_screen_move_operations WHERE actor_id=${s.actor.userId}`;
    expect(rows).toHaveLength(2);
    for (const row of rows)
        expect(row).toMatchObject({ content_id: null, project_id: null, screen_id: null, from_placement: null, to_placement: null, screen_digest: null, proposal_digest: null, initial_screen: null, causal_anchor: null, source_operation_id: null });
    expect((await fixture.db `SELECT screen_id FROM demo_screen_watermarks WHERE content_id=${s.id}`).length).toBe(0);
    expect((await fixture.db `SELECT asset_id FROM media_references WHERE reference_id=${s.id}`).length).toBe(0);
});
test('original move parent container replacement fences a captured target that has moved away', async () => {
    const s = await capturedSetup('screen-move-parent-container'), a = connect(s.actor.client, s.id);
    try {
        await a.ready();
        const first = canonical(a.doc).chapters[0]!;
        const chapter = await chapterRequest(s.id, s.actor.client, { generation: 1, action: 'create', chapterId: null, chapter: { title: 'Later' }, placement: { previousChapterId: first.id, nextChapterId: null }, expectedRevision: 1, sourceOperationId: null, expectedOperationId: null });
        expect(chapter.status).toBe(200);
        const screenId = first.screens[0]!.id, later = chapter.data.operation.chapterId;
        const entered = await request(s.id, crypto.randomUUID(), s.actor.client, proposal(chapter.data.draft, screenId, { chapterId: later, previousScreenId: null, nextScreenId: null }, 2));
        expect(entered.status).toBe(200);
        const left = await request(s.id, crypto.randomUUID(), s.actor.client, proposal(entered.data.draft, screenId, entered.data.operation.from, 3));
        expect(left.status).toBe(200);
        await a.close();
        const { collaborationScratch, persistCollaborationDraft, lockedDraft } = await import('./collaboration-store');
        const auth = (await fixture.db `SELECT s.id::text,user_id::text,u.name,u.email,active_organization_id::text FROM sessions s JOIN users u ON u.id=s.user_id WHERE user_id=${s.other.userId} AND kind='portal'`)[0] as Session;
        const before = await durable(s.id), previous = collaborationScratch(new Uint8Array(before.encoded_state)), doc = new Y.Doc();
        try {
            Y.applyUpdate(doc, previous.state);
            // Raw writes reject this replacement. Exercise the trusted shared persistence
            // fence independently: the original move still names this now-empty parent.
            const parent = (doc.getMap('draft').get('chapters') as Y.Map<Y.Map<unknown>>).get(later)!;
            parent.set('screenOrder', new Y.Array<string>());
            await fixture.db.begin(async (tx) => {
                const row = await lockedDraft(tx, auth, s.id, 1);
                await persistCollaborationDraft(tx, auth, s.id, 1, row, previous, collaborationScratch(Y.encodeStateAsUpdate(doc)), 'content.draft.synthetic_parent_container', {});
            });
        }
        finally {
            doc.destroy();
        }
        expect((await durable(s.id)).revision).toBe(before.revision);
        expect((await fixture.db `SELECT sequence::text FROM demo_screen_watermarks WHERE content_id=${s.id} AND screen_id=${screenId} AND actor_id=${s.other.userId}`).length).toBe(1);
        const countsBefore = await counts(s.id), stateBefore = Buffer.from((await durable(s.id)).encoded_state);
        await expect(commitDemoScreenMoveOperation(fixture.db, s.auth, s.id, crypto.randomUUID(), inverse(left.data, left.data, 'undo'), before.revision, async () => { })).rejects.toThrow();
        expect(await counts(s.id)).toEqual(countsBefore);
        expect(Buffer.from((await durable(s.id)).encoded_state)).toEqual(stateBefore);
    }
    finally {
        if (!a.doc.isDestroyed)
            await a.close();
    }
});
