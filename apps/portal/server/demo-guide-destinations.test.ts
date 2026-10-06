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
    storageRoot = await mkdtemp(join(tmpdir(), "ossie-demo-guide-destination-058-"));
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
test('Member changes an existing Guide destination through an atomic retained-map operation', async () => {
    const s = await setup('guide-destination-member'), media = await image(s);
    const seed = buildCaptureDraft('demo', 'Captured', '', [{ assetId: media.assetId, width: 9, height: 7, instruction: 'Guide', altText: 'Image', sourceUrl: null, click: { x: .25, y: .5 } }]);
    const created = await fixture.db.begin(tx => createContent(tx, s.auth, { id: s.projectId, organizationId: s.org }, seed, 'capture', [media.assetId])), id = created.content.id as string, a = connect(s.other.client, id);
    try {
        await a.ready();
        const d = canonical(a.doc), guide = capturedGuide(d.chapters[0]!.screens[0]!.overlays[0]!);
        const p = { generation: 1, action: 'change', guideId: guide.id, before: guide.destination, after: { type: 'url', url: 'https://example.test/help' }, expectedRevision: 1, sourceOperationId: null, expectedOperationId: null };
        const result = await request(id, crypto.randomUUID(), s.other.client, p);
        expect(result.status).toBe(200);
        expect(result.data.draft.chapters[0].screens[0].overlays[0].destination).toEqual(p.after);
    }
    finally {
        await a.close();
    }
});
import { editDraftGuidePoint, editDraftLabel, createDemoChapter, type DemoGuideDestinationProposal, type DemoGuideDestination } from '@ossie/shared';
import { commitDemoGuideDestinationOperation, readDemoGuideDestinationOperation } from './demo-guide-destinations';
async function captured(label: string, withEmptyChapter = false) {
    const s = await setup(label), media = await image(s), seed = buildCaptureDraft('demo', 'Captured', '', [0, 1].map(i => ({ assetId: media.assetId, width: 9, height: 7, instruction: i ? 'Finish' : 'Next', altText: 'Image', sourceUrl: null, click: { x: .25, y: .5 } })));
    if (withEmptyChapter) {
        const doc = new Y.Doc();
        try {
            Y.applyUpdate(doc, seed.state);
            const d = canonical(doc);
            createDemoChapter(doc, createId(), { title: 'Empty' }, { previousChapterId: d.chapters[0]!.id, nextChapterId: null }, {});
            seed.state = Y.encodeStateAsUpdate(doc);
            seed.canonical = canonical(doc);
        }
        finally {
            doc.destroy();
        }
    }
    const content = await fixture.db.begin(tx => createContent(tx, s.auth, { id: s.projectId, organizationId: s.org }, seed, 'capture', [media.assetId])), id = content.content.id as string;
    const a = connect(s.other.client, id), b = connect(s.actor.client, id);
    await a.ready();
    await b.ready();
    const draft = canonical(a.doc), chapter = draft.chapters[0]!, screen = chapter.screens[0]!, guide = capturedGuide(screen.overlays[0]!);
    return { ...s, id, a, b, media, chapter, screen, guide, async close() { await a.close(); await b.close(); } };
}
function change(guideId: string, before: DemoGuideDestination, after: DemoGuideDestination, revision: number): DemoGuideDestinationProposal { return { generation: 1, action: 'change', guideId, before, after, expectedRevision: revision, sourceOperationId: null, expectedOperationId: null }; }
function inverse(p: DemoGuideDestinationProposal, source: string, latest: string, action: 'undo' | 'redo'): DemoGuideDestinationProposal { return { ...p, action, before: action === 'undo' ? p.after : p.before, after: action === 'undo' ? p.before : p.after, expectedRevision: null, sourceOperationId: source, expectedOperationId: latest }; }
async function counts(id: string) { return (await fixture.db `SELECT c.revision,(SELECT count(*)::int FROM content_history WHERE content_id=c.id) AS history,(SELECT count(*)::int FROM demo_guide_destination_operations WHERE content_id=c.id) AS receipts FROM contents c WHERE id=${id}`)[0]; }
test('all five choices serialize; inverse preserves peer points/labels, exact replay and receipt fields', async () => {
    const s = await captured('guide-destination-choices');
    try {
        const map = ((s.a.doc.getMap('draft').get('overlays') as Y.Map<Y.Map<unknown>>).get(s.guide.id)!.get('destination')) as Y.Map<unknown>, mapId = map._item!.id;
        const source = crypto.randomUUID(), p = change(s.guide.id, s.guide.destination, { type: 'screen', screenId: s.chapter.screens[1]!.id }, 1);
        const saved = await request(s.id, source, s.other.client, p);
        expect(saved.status).toBe(200);
        expect(Object.keys(saved.data.operation).sort()).toEqual(['action', 'after', 'before', 'generation', 'guideId', 'operationId', 'revision', 'sourceOperationId'].sort());
        expect(saved.data.operation).toEqual({ operationId: source, action: 'change', guideId: s.guide.id, before: p.before, after: p.after, sourceOperationId: null, generation: 1, revision: 2 });
        await waitFor(() => capturedGuide(canonical(s.b.doc).chapters[0]!.screens[0]!.overlays[0]!).destination.type === 'screen', 'semantic peer update');
        s.b.doc.transact(() => { editDraftGuidePoint(s.b.doc, s.guide.id, { x: .8, y: .6 }, {}); editDraftLabel(s.b.doc, { type: 'guide', id: s.guide.id, field: 'title' }, 'Peer label', {}); });
        await waitFor(async () => (await counts(s.id)).revision === 3, 'peer native save');
        const undo = crypto.randomUUID(), undone = await request(s.id, undo, s.other.client, inverse(p, source, source, 'undo'));
        expect(undone.status).toBe(200);
        expect(undone.data.draft.chapters[0].screens[0].overlays[0]).toMatchObject({ title: 'Peer label', point: { x: .8, y: .6 }, destination: p.before });
        const redo = crypto.randomUUID(), redone = await request(s.id, redo, s.other.client, inverse(p, source, undo, 'redo'));
        expect(redone.status).toBe(200);
        const beforeReplay = await counts(s.id);
        expect((await request(s.id, source, s.other.client, p)).data.recovered).toBe(true);
        expect(await counts(s.id)).toEqual(beforeReplay);
        expect((await request(s.id, source, s.other.client, { ...p, after: { type: 'finish' } })).status).toBe(409);
        expect((await request(s.id, source, s.other.client)).data.operation).toEqual(saved.data.operation);
        expect((await request(s.id, crypto.randomUUID(), s.other.client)).data.operation).toBeNull();
        await waitFor(() => map.get('type') === 'screen', 'retained map fanout');
        expect(map._item!.id).toEqual(mapId);
        for (const after of [{ type: 'chapter', chapterId: s.chapter.id }, { type: 'url', url: 'http://localhost:4000/help' }, { type: 'finish' }, { type: 'next' }] satisfies DemoGuideDestination[]) {
            const current = await request(s.id, crypto.randomUUID(), s.other.client);
            const before = current.data.draft.chapters[0].screens[0].overlays[0].destination;
            expect((await request(s.id, crypto.randomUUID(), s.other.client, change(s.guide.id, before, after, current.data.content.revision))).status).toBe(200);
        }
        const audits = await fixture.db `SELECT a.summary FROM content_history h JOIN audit_events a ON a.id=h.audit_event_id WHERE h.content_id=${s.id} AND a.operation LIKE 'content.draft.demo_guide_destination_%'`;
        expect(audits).toHaveLength(7);
        expect(JSON.stringify(audits)).not.toContain('localhost');
        expect(await counts(s.id)).toEqual({ revision: 9, history: 9, receipts: 7 });
    }
    finally {
        await s.close();
    }
});
test('forward targets require visible Screens/nonempty Chapters and exact fresh review; inverse can restore orphan', async () => {
    const s = await captured('guide-destination-targets', true);
    try {
        const empty = canonical(s.a.doc).chapters[1]!.id, doc = new Y.Doc();
        try {
            Y.applyUpdate(doc, buildCaptureDraft('demo', 'Orphan', '', [{ assetId: s.media.assetId, width: 9, height: 7, instruction: 'Guide', altText: 'Image', sourceUrl: null, click: { x: .5, y: .5 } }]).state);
            const root = doc.getMap('draft'), guides = root.get('overlays') as Y.Map<Y.Map<unknown>>, guide = [...guides.values()][0]!, destination = guide.get('destination') as Y.Map<unknown>;
            destination.set('type', 'screen');
            destination.set('screenId', createId());
            const seed = { state: Y.encodeStateAsUpdate(doc), canonical: canonical(doc) };
            const content = await fixture.db.begin(tx => createContent(tx, s.auth, { id: s.projectId, organizationId: s.org }, seed, 'capture', [s.media.assetId])), id = content.content.id as string, c = connect(s.other.client, id);
            try {
                await c.ready();
                const g = capturedGuide(canonical(c.doc).chapters[0]!.screens[0]!.overlays[0]!), uuid = crypto.randomUUID(), p = change(g.id, g.destination, { type: 'finish' }, 1);
                expect((await request(id, uuid, s.other.client, p)).status).toBe(200);
                const result = await request(id, crypto.randomUUID(), s.other.client, inverse(p, uuid, uuid, 'undo'));
                expect(result.status).toBe(200);
                expect(result.data.draft.chapters[0].screens[0].overlays[0].destination).toEqual(g.destination);
            }
            finally {
                await c.close();
            }
        }
        finally {
            doc.destroy();
        }
        const p = change(s.guide.id, s.guide.destination, { type: 'screen', screenId: createId() }, 1);
        expect((await request(s.id, crypto.randomUUID(), s.other.client, p)).status).toBe(409);
        expect((await request(s.id, crypto.randomUUID(), s.other.client, { ...p, after: { type: 'chapter', chapterId: empty } })).status).toBe(409);
        expect((await request(s.id, crypto.randomUUID(), s.other.client, { ...p, after: { type: 'url', url: 'http://example.test' } })).status).toBe(422);
        expect((await request(s.id, crypto.randomUUID(), s.other.client, { ...p, after: { type: 'finish' }, expectedRevision: 2 })).status).toBe(409);
        expect((await request(s.id, crypto.randomUUID(), s.other.client, { ...p, before: { type: 'finish' }, after: { type: 'next' } })).status).toBe(409);
        expect(await counts(s.id)).toEqual({ revision: 1, history: 1, receipts: 0 });
    }
    finally {
        await s.close();
    }
});
test('foreign destination away/back remains an immutable barrier after newer own changes; harmless peer native effects do not', async () => {
    const s = await captured('guide-destination-foreign');
    try {
        const source = crypto.randomUUID(), p = change(s.guide.id, s.guide.destination, { type: 'url', url: 'https://example.test' }, 1);
        expect((await request(s.id, source, s.other.client, p)).status).toBe(200);
        const peer = crypto.randomUUID(), peerP = change(s.guide.id, p.after, { type: 'finish' }, 2);
        expect((await request(s.id, peer, s.actor.client, peerP)).status).toBe(200);
        expect((await request(s.id, crypto.randomUUID(), s.actor.client, inverse(peerP, peer, peer, 'undo'))).status).toBe(200);
        const own = crypto.randomUUID(), ownP = change(s.guide.id, p.after, { type: 'chapter', chapterId: s.chapter.id }, 4);
        expect((await request(s.id, own, s.other.client, ownP)).status).toBe(200);
        const ownUndo = crypto.randomUUID();
        expect((await request(s.id, ownUndo, s.other.client, inverse(ownP, own, own, 'undo'))).status).toBe(200);
        const before = await counts(s.id);
        expect((await request(s.id, crypto.randomUUID(), s.other.client, inverse(p, source, ownUndo, 'undo'))).status).toBe(409);
        expect(await counts(s.id)).toEqual(before);
        expect((await request(s.id, crypto.randomUUID(), s.actor.client, inverse(p, source, ownUndo, 'undo'))).status).toBe(409);
    }
    finally {
        await s.close();
    }
});
test('exact recovery works cold and old-generation with current authority, absent old generation refuses', async () => {
    const s = await captured('guide-destination-recovery');
    const source = crypto.randomUUID(), p = change(s.guide.id, s.guide.destination, { type: 'finish' }, 1);
    try {
        expect((await request(s.id, source, s.other.client, p)).status).toBe(200);
        await s.close();
        await Bun.sleep(100);
        expect((await request(s.id, source, s.other.client, p)).data.recovered).toBe(true);
        await fixture.db.begin(async (tx) => { await tx `UPDATE contents SET generation=2 WHERE id=${s.id}`; await tx `UPDATE content_drafts SET generation=2 WHERE content_id=${s.id}`; });
        const result = await request(s.id, source, s.other.client);
        expect(result.status).toBe(200);
        expect(result.data.operation.generation).toBe(1);
        expect(result.data.content.generation).toBe(2);
        expect((await request(s.id, source, s.other.client, p)).data.recovered).toBe(true);
        expect((await request(s.id, crypto.randomUUID(), s.other.client)).status).toBe(409);
        await fixture.db `DELETE FROM project_memberships WHERE project_id=${s.projectId} AND user_id=${s.other.userId}`;
        expect((await request(s.id, source, s.other.client)).status).toBe(404);
    }
    finally {
        if (!s.a.doc.isDestroyed)
            await s.close();
    }
});
test('final lease failure rolls back destination/causality/receipt and exact status; purge scrubs private snapshots', async () => {
    const s = await captured('guide-destination-rollback');
    try {
        const auth = (await fixture.db `SELECT s.id::text,user_id::text,u.name,u.email,active_organization_id::text FROM sessions s JOIN users u ON u.id=s.user_id WHERE user_id=${s.other.userId} AND kind='portal'`)[0] as Session;
        const p = change(s.guide.id, s.guide.destination, { type: 'url', url: 'https://example.test/private' }, 1), uuid = crypto.randomUUID();
        let reached = false;
        await expect(commitDemoGuideDestinationOperation(fixture.db, auth, s.id, uuid, p, 1, async () => { reached = true; throw Error('lease lost'); })).rejects.toThrow('lease lost');
        expect(reached).toBe(true);
        expect(await counts(s.id)).toEqual({ revision: 1, history: 1, receipts: 0 });
        expect((await request(s.id, uuid, s.other.client)).data.operation).toBeNull();
        expect((await fixture.db `SELECT * FROM demo_guide_destination_watermarks WHERE content_id=${s.id}`)).toHaveLength(0);
        expect((await request(s.id, uuid, s.other.client, p)).status).toBe(200);
        await s.close();
        await fixture.db.begin(tx => purgeProjectContents(tx, s.projectId));
        const row = (await fixture.db `SELECT content_id,project_id,generation,guide_id,action,before_destination,after_destination,proposal_digest,revision,source_operation_id,causal_anchor FROM demo_guide_destination_operations WHERE operation_id=${uuid}::uuid`)[0];
        expect(Object.values(row)).toEqual(Array(11).fill(null));
        expect((await fixture.db `SELECT * FROM demo_guide_destination_watermarks WHERE content_id=${s.id}`)).toHaveLength(0);
    }
    finally {
        if (!s.a.doc.isDestroyed)
            await s.close();
    }
});
test('stream admission queues exact status behind partial POST and nonowner cannot report false absence', async () => {
    const s = await captured('guide-destination-stream');
    let nonowner: Awaited<ReturnType<typeof createCollaboration>> | undefined;
    try {
        const uuid = crypto.randomUUID(), p = change(s.guide.id, s.guide.destination, { type: 'url', url: 'https://example.test' }, 1);
        let controller!: ReadableStreamDefaultController<Uint8Array>;
        const stream = new ReadableStream<Uint8Array>({ start(value) { controller = value; } }), entered = new Promise<void>(resolve => { admitted = resolve; });
        const post = fetch(`${server.url.origin}/api/contents/${s.id}/demo-guide-destination-operations/${uuid}`, { method: 'POST', headers: { cookie: s.other.client.cookie, origin: fixture.origin, 'content-type': 'application/json' }, body: stream, duplex: 'half' } as RequestInit);
        controller.enqueue(new TextEncoder().encode('{'));
        await entered;
        let resolved = false;
        const status = request(s.id, uuid, s.other.client).then(value => { resolved = true; return value; });
        await Bun.sleep(80);
        expect(resolved).toBe(false);
        controller.enqueue(new TextEncoder().encode(JSON.stringify(p).slice(1)));
        controller.close();
        expect((await post).status).toBe(200);
        expect((await status).data.operation.operationId).toBe(uuid);
        nonowner = await createCollaboration(fixture.db, fixture.origin);
        const api = createApi(fixture.db, fixture.origin, undefined, nonowner);
        expect((await api(new Request(`${fixture.origin}/api/contents/${s.id}/demo-guide-destination-operations/${crypto.randomUUID()}?generation=1`, { headers: { cookie: s.other.client.cookie } }))).status).toBe(503);
    }
    finally {
        admitted = null;
        await nonowner?.close();
        await s.close();
    }
});
test('fresh authorization and final session expiry refuse atomically; raw destination equal-key rewrite never persists', async () => {
    const s = await captured('guide-destination-authority');
    try {
        const outsider = await fixture.signup('guide-destination-outsider'), uuid = crypto.randomUUID(), p = change(s.guide.id, s.guide.destination, { type: 'finish' }, 1);
        expect((await request(s.id, uuid, outsider.client, p)).status).toBe(404);
        expect((await request(s.id, uuid, { cookie: '' }, p)).status).toBe(401);
        expect((await request(s.id, uuid, s.other.client, p, 1, { origin: 'https://foreign.example.test' })).status).toBe(403);
        const auth = (await fixture.db `SELECT s.id::text,user_id::text,u.name,u.email,active_organization_id::text FROM sessions s JOIN users u ON u.id=s.user_id WHERE user_id=${s.other.userId} AND kind='portal'`)[0] as Session;
        const doc = new Y.Doc();
        try {
            const state = (await fixture.db `SELECT encoded_state FROM content_drafts WHERE content_id=${s.id}`)[0]!.encoded_state;
            Y.applyUpdate(doc, new Uint8Array(state));
            const vector = Y.encodeStateVector(doc), map = ((doc.getMap('draft').get('overlays') as Y.Map<Y.Map<unknown>>).get(s.guide.id)!.get('destination')) as Y.Map<unknown>;
            map.set('type', s.guide.destination.type);
            await expect(commitCollaborationUpdate(fixture.db, auth, s.id, 1, Y.encodeStateAsUpdate(doc, vector), 1)).rejects.toThrow('unsupported structure');
            expect(await counts(s.id)).toEqual({ revision: 1, history: 1, receipts: 0 });
        }
        finally {
            doc.destroy();
        }
        await fixture.db `UPDATE sessions SET expires_at=clock_timestamp()+interval '250 milliseconds' WHERE id=${auth.id}`;
        let reached = false;
        await expect(commitDemoGuideDestinationOperation(fixture.db, auth, s.id, uuid, p, 1, async () => { reached = true; await Bun.sleep(300); })).rejects.toMatchObject({ status: 401 });
        expect(reached).toBe(true);
        expect(await counts(s.id)).toEqual({ revision: 1, history: 1, receipts: 0 });
        expect((await fixture.db `SELECT * FROM demo_guide_destination_watermarks WHERE content_id=${s.id}`)).toHaveLength(0);
    }
    finally {
        await s.close();
    }
});
