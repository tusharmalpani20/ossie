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
    storageRoot = await mkdtemp(join(tmpdir(), "ossie-demo-guide-create-060-"));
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
    const response = await fetch(`${server.url.origin}/api/contents/${id}/demo-guide-operations/${op}${body ? "" : `?generation=${generation}`}`, {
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
test('ordinary Member creates a reviewed point Guide in the loaded Screen', async () => {
    const s = await setup('guide-create-route'), media = await image(s), seed = buildCaptureDraft('demo', 'Captured', '', [{ assetId: media.assetId, width: 9, height: 7, instruction: 'Existing', altText: 'Image', sourceUrl: null, click: { x: .5, y: .5 } }]), content = await fixture.db.begin(tx => createContent(tx, s.auth, { id: s.projectId, organizationId: s.org }, seed, 'capture', [media.assetId])), id = content.content.id as string, a = connect(s.other.client, id);
    try {
        await a.ready();
        const screen = canonical(a.doc).chapters[0]!.screens[0]!, p = { generation: 1, action: 'create', guideId: null, guide: { title: 'New Guide', accessibleText: 'Choose the target', point: { x: .2, y: .3 }, destination: { type: 'finish' } }, placement: { screenId: screen.id, previousGuideId: screen.overlays[0]!.id, nextGuideId: null }, expectedRevision: 1, sourceOperationId: null, expectedOperationId: null };
        const result = await request(id, crypto.randomUUID(), s.other.client, p);
        expect(result.status).toBe(200);
    }
    finally {
        await a.close();
    }
});
import { canonicalInitialDemoGuide, editDraftLabel, editDraftGuideAppearance, type DemoGuideProposal, createDemoChapter } from '@ossie/shared';
import { commitDemoGuideOperation, readDemoGuideOperation } from './demo-guide-operations';
async function captured(label: string) { const s = await setup(label), media = await image(s), seed = buildCaptureDraft('demo', 'Captured', '', [{ assetId: media.assetId, width: 9, height: 7, instruction: 'Existing', altText: 'Image', sourceUrl: null, click: { x: .5, y: .5 } }]), content = await fixture.db.begin(tx => createContent(tx, s.auth, { id: s.projectId, organizationId: s.org }, seed, 'capture', [media.assetId])), id = content.content.id as string, a = connect(s.other.client, id), b = connect(s.actor.client, id); await a.ready(); await b.ready(); const screen = canonical(a.doc).chapters[0]!.screens[0]!; const p: DemoGuideProposal = { generation: 1, action: 'create', guideId: null, guide: { title: ' New Guide ', accessibleText: ' Choose target ', point: { x: .2, y: .3 }, destination: { type: 'finish' } }, placement: { screenId: screen.id, previousGuideId: screen.overlays[0]!.id, nextGuideId: null }, expectedRevision: 1, sourceOperationId: null, expectedOperationId: null }; return { ...s, id, a, b, screen, p, media, async close() { await a.close(); await b.close(); } }; }
function inverse(p: DemoGuideProposal, guideId: string, source: string, latest: string, action: 'remove' | 'restore'): DemoGuideProposal { return { ...p, guideId, guide: null, expectedRevision: null, sourceOperationId: source, expectedOperationId: latest, action }; }
async function counts(id: string) { return (await fixture.db `SELECT c.revision,(SELECT count(*)::int FROM content_history WHERE content_id=c.id) AS history,(SELECT count(*)::int FROM audit_events WHERE target_id=c.id) AS audit,(SELECT count(*)::int FROM demo_guide_operations WHERE content_id=c.id) AS receipts,(SELECT count(*)::int FROM media_references WHERE reference_id=c.id) AS claims FROM contents c WHERE id=${id}`)[0]!; }
test('Member exact receipts and insertion inverses are atomic, retain identities/media and preserve peer sibling/prose', async () => {
    const s = await captured('guide-roundtrip');
    try {
        const source = crypto.randomUUID(), saved = await request(s.id, source, s.other.client, s.p);
        expect(saved.status).toBe(200);
        const op = saved.data.operation, id = op.guideId as string;
        expect(Object.keys(op).sort()).toEqual(['operationId', 'action', 'guideId', 'placement', 'guideDigest', 'sourceOperationId', 'generation', 'revision'].sort());
        expect(op.guideDigest).toBe(createHash('sha256').update(canonicalInitialDemoGuide(id, s.p.guide!)).digest('hex'));
        expect(await counts(s.id)).toEqual({ revision: 2, history: 2, audit: 2, receipts: 1, claims: 1 });
        const record = (await fixture.db `SELECT initial_guide,causal_anchor::text FROM demo_guide_operations WHERE operation_id=${source}::uuid`)[0]!;
        expect(record.initial_guide.body).toBe('');
        expect(record.causal_anchor).toMatch(/^[1-9][0-9]*$/);
        const audit = (await fixture.db `SELECT summary FROM audit_events WHERE target_id=${s.id} AND operation='content.draft.demo_guide_created'`)[0]!.summary;
        expect(audit.changes).toEqual({ guideId: id, guideTitle: 'New Guide', action: 'create', placement: s.p.placement });
        await waitFor(() => canonical(s.b.doc).chapters[0]!.screens[0]!.overlays.length === 2, 'creation fanout');
        const map = (s.b.doc.getMap('draft').get('overlays') as Y.Map<Y.Map<unknown>>).get(id)!, nativeIds = ['title', 'body', 'accessibleText', 'point', 'destination'].map(k => (map.get(k) as Y.AbstractType<unknown>)._item!.id), mapId = map._item!.id;
        s.b.doc.transact(() => { editDraftLabel(s.b.doc, { type: 'screen', id: s.screen.id, field: 'title' }, 'Peer Screen title', {}); editDraftLabel(s.b.doc, { type: 'guide', id: s.screen.overlays[0]!.id, field: 'body' }, 'Peer sibling body', {}); });
        await waitFor(async () => (await counts(s.id)).revision === 3, 'peer native commit');
        const undo = crypto.randomUUID(), removed = await request(s.id, undo, s.other.client, inverse(s.p, id, source, source, 'remove'));
        expect(removed.status).toBe(200);
        expect(removed.data.draft.chapters[0].screens[0]).toMatchObject({ title: 'Peer Screen title', overlays: [{ body: 'Peer sibling body' }] });
        const redo = crypto.randomUUID(), restored = await request(s.id, redo, s.other.client, inverse(s.p, id, source, undo, 'restore'));
        expect(restored.status).toBe(200);
        await waitFor(() => map.get('deleted') === false, 'restore fanout');
        expect(map._item!.id).toEqual(mapId);
        expect(['title', 'body', 'accessibleText', 'point', 'destination'].map(k => (map.get(k) as Y.AbstractType<unknown>)._item!.id)).toEqual(nativeIds);
        const before = await counts(s.id);
        expect((await request(s.id, source, s.other.client, s.p)).data.recovered).toBe(true);
        expect((await request(s.id, source, s.other.client)).data.operation).toEqual(op);
        expect((await request(s.id, crypto.randomUUID(), s.other.client)).data.operation).toBeNull();
        expect((await request(s.id, source, s.other.client, { ...s.p, guide: { ...s.p.guide, title: 'Other' } })).status).toBe(409);
        expect(await counts(s.id)).toEqual(before);
        expect((await fixture.db `SELECT initial_guide,causal_anchor::text FROM demo_guide_operations WHERE operation_id=${source}::uuid`)[0]).toEqual(record);
    }
    finally {
        await s.close();
    }
});
test('foreign full Guide edit and return to original remains a lasting barrier after later own prose', async () => {
    const s = await captured('guide-foreign-body');
    try {
        const source = crypto.randomUUID(), saved = await request(s.id, source, s.other.client, s.p), id = saved.data.operation.guideId as string;
        await waitFor(() => canonical(s.b.doc).chapters[0]!.screens[0]!.overlays.length === 2, 'new Guide');
        editDraftLabel(s.b.doc, { type: 'guide', id, field: 'body' }, 'Foreign body', {});
        await waitFor(async () => (await counts(s.id)).revision === 3, 'foreign edit');
        editDraftLabel(s.b.doc, { type: 'guide', id, field: 'body' }, '', {});
        await waitFor(async () => (await counts(s.id)).revision === 4, 'foreign roundtrip');
        editDraftLabel(s.a.doc, { type: 'draft', field: 'summary' }, 'Own later Summary', {});
        await waitFor(async () => (await counts(s.id)).revision === 5, 'own later');
        const before = await counts(s.id);
        expect((await request(s.id, crypto.randomUUID(), s.other.client, inverse(s.p, id, source, source, 'remove'))).status).toBe(409);
        expect(await counts(s.id)).toEqual(before);
    }
    finally {
        await s.close();
    }
});
test('original gap cannot be rebased around peer insertion and source actor/UUID stay exact', async () => {
    const s = await captured('guide-original-gap');
    try {
        const source = crypto.randomUUID(), saved = await request(s.id, source, s.other.client, s.p), id = saved.data.operation.guideId as string;
        const peer = await request(s.id, crypto.randomUUID(), s.actor.client, { ...s.p, guide: { ...s.p.guide, title: 'Peer Guide' }, placement: { ...s.p.placement, previousGuideId: id }, expectedRevision: 2 });
        expect(peer.status).toBe(200);
        const p = inverse(s.p, id, source, source, 'remove'), before = await counts(s.id);
        expect((await request(s.id, crypto.randomUUID(), s.other.client, { ...p, placement: { ...p.placement, nextGuideId: peer.data.operation.guideId } })).status).toBe(409);
        expect((await request(s.id, crypto.randomUUID(), s.other.client, p)).status).toBe(409);
        expect((await request(s.id, crypto.randomUUID(), s.actor.client, p)).status).toBe(409);
        expect(await counts(s.id)).toEqual(before);
    }
    finally {
        await s.close();
    }
});
test('parent Screen foreign hide/restore fences independently hidden Guide source', async () => {
    const s = await captured('guide-parent-lifecycle');
    try {
        const source = crypto.randomUUID(), saved = await request(s.id, source, s.other.client, s.p), id = saved.data.operation.guideId as string, undo = crypto.randomUUID();
        expect((await request(s.id, undo, s.other.client, inverse(s.p, id, source, source, 'remove'))).status).toBe(200);
        const screenGap = { chapterId: canonical(s.a.doc).chapters[0]!.id, previousScreenId: null, nextScreenId: null }, parent = crypto.randomUUID(), post = async (op: string, body: object) => { const r = await fetch(`${server.url.origin}/api/contents/${s.id}/demo-screen-operations/${op}`, { method: 'POST', headers: { cookie: s.actor.client.cookie, origin: fixture.origin, 'content-type': 'application/json' }, body: JSON.stringify(body) }); return { status: r.status, data: await r.json() }; }, p = { generation: 1, action: 'delete', screenId: s.screen.id, screen: null, placement: screenGap, expectedRevision: 3, sourceOperationId: null, expectedOperationId: null };
        expect((await post(parent, p)).status).toBe(200);
        const before = await counts(s.id);
        expect((await request(s.id, crypto.randomUUID(), s.other.client, inverse(s.p, id, source, undo, 'restore'))).status).toBe(409);
        expect(await counts(s.id)).toEqual(before);
        expect((await post(crypto.randomUUID(), { ...p, action: 'restore', expectedRevision: null, sourceOperationId: parent, expectedOperationId: parent })).status).toBe(200);
        expect((await request(s.id, crypto.randomUUID(), s.other.client, inverse(s.p, id, source, undo, 'restore'))).status).toBe(409);
    }
    finally {
        await s.close();
    }
});
test.each(['title', 'appearance'])('canonical-equal peer %s ownership persists a barrier without inventing revision or Audit', async kind => {
    const s = await captured(`guide-equal-${kind}`);
    try {
        const source = crypto.randomUUID(), saved = await request(s.id, source, s.other.client, s.p), id = saved.data.operation.guideId as string;
        await waitFor(() => canonical(s.b.doc).chapters[0]!.screens[0]!.overlays.length === 2, 'created Guide');
        const before = await counts(s.id), map = (s.b.doc.getMap('draft').get('overlays') as Y.Map<Y.Map<unknown>>).get(id)!, title = map.get('title') as Y.Text;
        s.b.doc.transact(() => { if (kind === 'title') { title.delete(0, title.length); title.insert(0, 'New Guide'); } else { map.set('bubblePlacement', 'left'); map.delete('bubblePlacement'); } });
        await waitFor(async () => (await fixture.db `SELECT sequence FROM demo_guide_watermarks WHERE content_id=${s.id} AND guide_id=${id} AND actor_id=${s.actor.userId}`).length === 1, 'equal ownership durable');
        expect(await counts(s.id)).toEqual(before);
        editDraftLabel(s.a.doc, { type: 'draft', field: 'summary' }, 'Own later', {});
        await waitFor(async () => (await counts(s.id)).revision === 3, 'own later native');
        expect((await request(s.id, crypto.randomUUID(), s.other.client, inverse(s.p, id, source, source, 'remove'))).status).toBe(409);
    }
    finally {
        await s.close();
    }
});
test('raw owner/lifecycle scalar rewrites and hidden body ownership cannot mutate durable state', async () => {
    const s = await captured('guide-raw-guards');
    try {
        const source = crypto.randomUUID(), saved = await request(s.id, source, s.other.client, s.p), id = saved.data.operation.guideId as string;
        const auth = (await fixture.db `SELECT s.id::text,user_id::text,u.name,u.email,active_organization_id::text FROM sessions s JOIN users u ON u.id=s.user_id WHERE user_id=${s.other.userId} AND kind='portal'`)[0] as Session;
        for (const field of ['screenId', 'deleted']) {
            const doc = new Y.Doc();
            try {
                Y.applyUpdate(doc, Buffer.from(saved.data.stateBase64, 'base64'));
                const vector = Y.encodeStateVector(doc), guide = (doc.getMap('draft').get('overlays') as Y.Map<Y.Map<unknown>>).get(id)!;
                guide.set(field, guide.get(field));
                const before = await counts(s.id);
                await expect(commitCollaborationUpdate(fixture.db, auth, s.id, 1, Y.encodeStateAsUpdate(doc, vector), 2)).rejects.toMatchObject({ status: 422 });
                expect(await counts(s.id)).toEqual(before);
            }
            finally {
                doc.destroy();
            }
        }
        const undo = crypto.randomUUID(), hidden = await request(s.id, undo, s.other.client, inverse(s.p, id, source, source, 'remove')), doc = new Y.Doc();
        try {
            Y.applyUpdate(doc, Buffer.from(hidden.data.stateBase64, 'base64'));
            const vector = Y.encodeStateVector(doc), guide = (doc.getMap('draft').get('overlays') as Y.Map<Y.Map<unknown>>).get(id)!;
            guide.set('body', new Y.Text());
            await expect(commitCollaborationUpdate(fixture.db, auth, s.id, 1, Y.encodeStateAsUpdate(doc, vector), 3)).rejects.toMatchObject({ status: 422 });
        }
        finally {
            doc.destroy();
        }
    }
    finally {
        await s.close();
    }
});
test('strict admission, stale parent/revision and fresh authority deny without receipt; legacy captured adoption denied', async () => {
    const s = await captured('guide-request-guards');
    try {
        const before = await counts(s.id);
        expect((await request(s.id, crypto.randomUUID(), s.other.client, { ...s.p, expectedRevision: 2 })).status).toBe(409);
        expect((await request(s.id, crypto.randomUUID(), s.other.client, { ...s.p, placement: { ...s.p.placement, screenId: createId() } })).status).toBe(409);
        expect((await request(s.id, crypto.randomUUID(), s.other.client, { ...s.p, guide: { ...s.p.guide, extra: true } })).status).toBe(422);
        expect((await request(s.id, crypto.randomUUID(), s.other.client, s.p, 1, { origin: 'https://foreign.test' })).status).toBe(403);
        const doc = new Y.Doc();
        try {
            Y.applyUpdate(doc, Y.encodeStateAsUpdate(s.a.doc));
            const vector = Y.encodeStateVector(doc), map = (doc.getMap('draft').get('overlays') as Y.Map<Y.Map<unknown>>).get(s.screen.overlays[0]!.id)!;
            map.set('screenId', s.screen.id);
            map.set('deleted', false);
            await expect(commitCollaborationUpdate(fixture.db, s.auth, s.id, 1, Y.encodeStateAsUpdate(doc, vector), 1)).rejects.toMatchObject({ status: 422 });
        }
        finally {
            doc.destroy();
        }
        expect(await counts(s.id)).toEqual(before);
        const saved = await request(s.id, crypto.randomUUID(), s.other.client, s.p);
        expect(saved.status).toBe(200);
        await fixture.db `DELETE FROM project_memberships WHERE project_id=${s.projectId} AND user_id=${s.other.userId}`;
        expect((await request(s.id, saved.data.operation.operationId, s.other.client)).status).toBe(404);
    }
    finally {
        await s.close();
    }
});
test('final lease failure rolls back creation and strict live constraints/purge scrub snapshots', async () => {
    const s = await captured('guide-final-guards');
    try {
        const op = crypto.randomUUID(), before = await counts(s.id);
        let reached = false;
        await expect(commitDemoGuideOperation(fixture.db, s.auth, s.id, op, s.p, 1, async () => { reached = true; throw Error('lease lost'); })).rejects.toThrow('lease lost');
        expect(reached).toBe(true);
        expect(await counts(s.id)).toEqual(before);
        expect((await fixture.db `SELECT * FROM demo_guide_watermarks WHERE content_id=${s.id}`)).toHaveLength(0);
        expect((await readDemoGuideOperation(fixture.db, s.auth, s.id, 1, op, async () => { })).operation).toBeNull();
        const saved = await request(s.id, op, s.actor.client, s.p);
        expect(saved.status).toBe(200);
        for (const field of ['generation', 'action', 'guide_digest', 'proposal_digest', 'revision', 'initial_guide', 'causal_anchor']) {
            await expect((async () => { await fixture.db.unsafe(`UPDATE demo_guide_operations SET ${field}=NULL WHERE operation_id=$1::uuid`, [op]); })()).rejects.toThrow();
        }
        await s.close();
        await fixture.db.begin(tx => purgeProjectContents(tx, s.projectId));
        const row = (await fixture.db `SELECT content_id,project_id,generation,guide_id,action,placement,guide_digest,proposal_digest,revision,source_operation_id,initial_guide,causal_anchor FROM demo_guide_operations WHERE operation_id=${op}::uuid`)[0]!;
        expect(Object.values(row)).toEqual(Array(12).fill(null));
        expect((await fixture.db `SELECT * FROM demo_guide_watermarks WHERE content_id=${s.id}`)).toHaveLength(0);
    }
    finally {
        if (!s.a.doc.isDestroyed)
            await s.close();
    }
});
test('exact prior outcomes recover cold and after generation rollover before current target fences', async () => {
    const s = await captured('guide-cold-recovery');
    try {
        const op = crypto.randomUUID(), saved = await request(s.id, op, s.other.client, s.p), auth = (await fixture.db `SELECT s.id::text,user_id::text,u.name,u.email,active_organization_id::text FROM sessions s JOIN users u ON u.id=s.user_id WHERE user_id=${s.other.userId} AND kind='portal'`)[0] as Session;
        expect((await commitDemoGuideOperation(fixture.db, auth, s.id, op, s.p, null, async () => { })).recovered).toBe(true);
        await s.close();
        await fixture.db `UPDATE contents SET generation=2 WHERE id=${s.id}`;
        await fixture.db `UPDATE content_drafts SET generation=2 WHERE content_id=${s.id}`;
        expect((await commitDemoGuideOperation(fixture.db, auth, s.id, op, s.p, null, async () => { })).operation).toEqual(saved.data.operation);
        expect((await readDemoGuideOperation(fixture.db, auth, s.id, 1, op, async () => { })).operation).toEqual(saved.data.operation);
        await expect(readDemoGuideOperation(fixture.db, auth, s.id, 1, crypto.randomUUID(), async () => { })).rejects.toMatchObject({ status: 409 });
    }
    finally {
        if (!s.a.doc.isDestroyed)
            await s.close();
    }
});
test('expiry during final owner check rolls back new Guide, watermark, history and receipt', async () => {
    const s = await captured('guide-final-expiry');
    try {
        const before = await counts(s.id);
        await fixture.db `UPDATE sessions SET expires_at=clock_timestamp()+interval '250 milliseconds' WHERE id=${s.auth.id}`;
        let reached = false;
        await expect(commitDemoGuideOperation(fixture.db, s.auth, s.id, crypto.randomUUID(), s.p, 1, async () => { reached = true; await Bun.sleep(300); })).rejects.toMatchObject({ status: 401 });
        expect(reached).toBe(true);
        expect(await counts(s.id)).toEqual(before);
        expect((await fixture.db `SELECT * FROM demo_guide_watermarks WHERE content_id=${s.id}`)).toHaveLength(0);
    }
    finally {
        await s.close();
    }
});
test('Guide hide and restore do not read missing original media and own parent roundtrip remains allowed', async () => {
    const s = await captured('guide-own-parent');
    try {
        const source = crypto.randomUUID(), saved = await request(s.id, source, s.other.client, s.p), id = saved.data.operation.guideId as string;
        const parent = crypto.randomUUID(), gap = { chapterId: canonical(s.a.doc).chapters[0]!.id, previousScreenId: null, nextScreenId: null }, post = async (op: string, body: object) => { const r = await fetch(`${server.url.origin}/api/contents/${s.id}/demo-screen-operations/${op}`, { method: 'POST', headers: { cookie: s.other.client.cookie, origin: fixture.origin, 'content-type': 'application/json' }, body: JSON.stringify(body) }); return { status: r.status, data: await r.json() }; }, p = { generation: 1, action: 'delete', screenId: s.screen.id, screen: null, placement: gap, expectedRevision: 2, sourceOperationId: null, expectedOperationId: null };
        expect((await post(parent, p)).status).toBe(200);
        expect((await post(crypto.randomUUID(), { ...p, action: 'restore', expectedRevision: null, sourceOperationId: parent, expectedOperationId: parent })).status).toBe(200);
        await unlink(join(storageRoot, s.media.key));
        const undo = crypto.randomUUID();
        expect((await request(s.id, undo, s.other.client, inverse(s.p, id, source, source, 'remove'))).status).toBe(200);
        expect((await request(s.id, crypto.randomUUID(), s.other.client, inverse(s.p, id, source, undo, 'restore'))).status).toBe(200);
        expect((await fixture.db `SELECT asset_id::text FROM media_references WHERE reference_id=${s.id}`)[0]!.asset_id).toBe(s.media.assetId);
    }
    finally {
        await s.close();
    }
});
test('partial POST admission queues exact GET status behind its immutable commit', async () => {
    const s = await captured('guide-stream-admission');
    try {
        const uuid = crypto.randomUUID();
        let controller!: ReadableStreamDefaultController<Uint8Array>;
        const stream = new ReadableStream<Uint8Array>({ start(c) { controller = c; } }), entered = new Promise<void>(resolve => { admitted = resolve; }), post = fetch(`${server.url.origin}/api/contents/${s.id}/demo-guide-operations/${uuid}`, { method: 'POST', headers: { cookie: s.other.client.cookie, origin: fixture.origin, 'content-type': 'application/json' }, body: stream, duplex: 'half' } as RequestInit);
        controller.enqueue(new TextEncoder().encode('{'));
        await entered;
        let resolved = false;
        const status = request(s.id, uuid, s.other.client).then(v => { resolved = true; return v; });
        await Bun.sleep(70);
        expect(resolved).toBe(false);
        controller.enqueue(new TextEncoder().encode(JSON.stringify(s.p).slice(1)));
        controller.close();
        expect((await post).status).toBe(200);
        const result = await status;
        expect(result.status).toBe(200);
        expect(result.data.operation.operationId).toBe(uuid);
    }
    finally {
        await s.close();
    }
});
test('Member deletes a captured Guide without recreating its native containers', async () => {
    const s = await setup('guide-delete-route'), media = await image(s);
    const seed = buildCaptureDraft('demo', 'Captured', '', [{ assetId: media.assetId, width: 9, height: 7, instruction: 'Existing', altText: 'Image', sourceUrl: null, click: { x: .5, y: .5 } }]);
    const created = await fixture.db.begin(tx => createContent(tx, s.auth, { id: s.projectId, organizationId: s.org }, seed, 'capture', [media.assetId]));
    const id = created.content.id as string, a = connect(s.other.client, id);
    try {
        await a.ready();
        const screen = canonical(a.doc).chapters[0]!.screens[0]!, guide = screen.overlays[0]!;
        const p = { generation: 1, action: 'delete', guideId: guide.id, guide: null, placement: { screenId: screen.id, previousGuideId: null, nextGuideId: null }, expectedRevision: 1, sourceOperationId: null, expectedOperationId: null };
        const result = await request(id, crypto.randomUUID(), s.other.client, p);
        expect(result.status).toBe(200);
        expect(result.data.operation.action).toBe('delete');
        expect(result.data.draft.chapters[0].screens[0].overlays).toEqual([]);
    }
    finally {
        await a.close();
    }
});
function deletion(s: Awaited<ReturnType<typeof captured>>, revision: number): DemoGuideProposal {
    return { generation: 1, action: 'delete', guideId: s.screen.overlays[0]!.id, guide: null, placement: { screenId: s.screen.id, previousGuideId: null, nextGuideId: null }, expectedRevision: revision, sourceOperationId: null, expectedOperationId: null };
}
test('captured deletion owns exact padded body snapshot and source-linked recovery without image reads', async () => {
    const s = await captured('guide-delete-snapshot');
    try {
        const id = s.screen.overlays[0]!.id;
        s.b.doc.transact(() => {
            editDraftLabel(s.b.doc, { type: 'guide', id, field: 'title' }, '  Edited Guide  ', {});
            editDraftLabel(s.b.doc, { type: 'guide', id, field: 'accessibleText' }, '  Exact accessibility  ', {});
            editDraftLabel(s.b.doc, { type: 'guide', id, field: 'body' }, 'Unicode 🐙\nRead the next instruction', {});
            editDraftGuideAppearance(s.b.doc, id, { placement: 'left', pointerVisible: false }, {});
        });
        await waitFor(async () => (await counts(s.id)).revision === 2, 'native review persisted');
        await waitFor(() => { const guide = canonical(s.a.doc).chapters[0]!.screens[0]!.overlays[0]!; return guide.type === 'guide' && guide.body.includes('🐙'); }, 'native review synced');
        const expected = canonical(s.a.doc).chapters[0]!.screens[0]!.overlays[0]!;
        if (expected.type !== 'guide') throw Error('Expected edited Guide');
        expect(expected.appearance).toEqual({ placement: 'left', pointerVisible: false });
        const map = (s.a.doc.getMap('draft').get('overlays') as Y.Map<Y.Map<unknown>>).get(id)!;
        const identities = [map._item!.id, ...['title', 'body', 'accessibleText', 'point', 'destination'].map(k => (map.get(k) as Y.AbstractType<unknown>)._item!.id)];
        await unlink(join(storageRoot, s.media.key));
        const source = crypto.randomUUID(), p = deletion(s, 2), saved = await request(s.id, source, s.other.client, p);
        expect(saved.status).toBe(200);
        expect(saved.data.operation.guideDigest).toBe(createHash('sha256').update(JSON.stringify(expected)).digest('hex'));
        const record = (await fixture.db `SELECT initial_guide,causal_anchor::text FROM demo_guide_operations WHERE operation_id=${source}::uuid`)[0]!;
        expect(record.initial_guide).toEqual(expected);
        expect(record.causal_anchor).toMatch(/^[1-9][0-9]*$/);
        expect(await counts(s.id)).toEqual({ revision: 3, history: 3, audit: 3, receipts: 1, claims: 1 });
        const audit = (await fixture.db `SELECT summary FROM audit_events WHERE target_id=${s.id} AND operation='content.draft.demo_guide_deleted'`)[0]!.summary;
        expect(audit.changes).toEqual({ guideId: id, guideTitle: expected.title, action: 'delete', placement: p.placement });
        const undo = crypto.randomUUID();
        const restored = await request(s.id, undo, s.other.client, inverse(p, id, source, source, 'restore'));
        expect(restored.status).toBe(200);
        expect(restored.data.draft.chapters[0].screens[0].overlays).toEqual([expected]);
        await waitFor(() => map.get('deleted') === false, 'restored containers synced');
        expect([map._item!.id, ...['title', 'body', 'accessibleText', 'point', 'destination'].map(k => (map.get(k) as Y.AbstractType<unknown>)._item!.id)]).toEqual(identities);
        const redo = crypto.randomUUID();
        expect((await request(s.id, redo, s.other.client, inverse(p, id, source, undo, 'remove'))).status).toBe(200);
        expect((await request(s.id, crypto.randomUUID(), s.other.client, inverse(p, id, source, redo, 'restore'))).status).toBe(200);
        const before = await counts(s.id);
        expect((await request(s.id, source, s.other.client, p)).data.recovered).toBe(true);
        expect((await request(s.id, source, s.other.client)).data.operation).toEqual(saved.data.operation);
        expect((await request(s.id, source, s.other.client, { ...p, expectedRevision: 1 })).status).toBe(409);
        expect((await request(s.id, crypto.randomUUID(), s.actor.client, inverse(p, id, source, undo, 'remove'))).status).toBe(409);
        expect(await counts(s.id)).toEqual(before);
        expect((await fixture.db `SELECT initial_guide,causal_anchor::text FROM demo_guide_operations WHERE operation_id=${source}::uuid`)[0]).toEqual(record);
        await s.close();
        const auth = (await fixture.db `SELECT s.id::text,user_id::text,u.name,u.email,active_organization_id::text FROM sessions s JOIN users u ON u.id=s.user_id WHERE user_id=${s.other.userId} AND kind='portal'`)[0] as Session;
        expect((await commitDemoGuideOperation(fixture.db, auth, s.id, source, p, null, async () => {})).recovered).toBe(true);
        await fixture.db `UPDATE contents SET generation=2 WHERE id=${s.id}`;
        await fixture.db `UPDATE content_drafts SET generation=2 WHERE content_id=${s.id}`;
        expect((await commitDemoGuideOperation(fixture.db, auth, s.id, source, p, null, async () => {})).operation).toEqual(saved.data.operation);
        expect((await readDemoGuideOperation(fixture.db, auth, s.id, 1, source, async () => {})).operation).toEqual(saved.data.operation);
        await expect(readDemoGuideOperation(fixture.db, auth, s.id, 1, crypto.randomUUID(), async () => {})).rejects.toMatchObject({status:409});
    }
    finally {
        if (!s.a.doc.isDestroyed)
            await s.close();
    }
});
test('create and ordinary deletion roots compose without permitting insertion to restore the deletion root', async () => {
    const s = await captured('guide-delete-create-source');
    try {
        const create = crypto.randomUUID(), created = await request(s.id, create, s.other.client, s.p), id = created.data.operation.guideId as string;
        const p: DemoGuideProposal = { ...s.p, action: 'delete', guideId: id, guide: null, expectedRevision: 2 };
        const source = crypto.randomUUID();
        expect((await request(s.id, source, s.other.client, p)).status).toBe(200);
        expect((await request(s.id, crypto.randomUUID(), s.other.client, inverse(s.p, id, create, source, 'restore'))).status).toBe(409);
        const undo = crypto.randomUUID();
        expect((await request(s.id, undo, s.other.client, inverse(p, id, source, source, 'restore'))).status).toBe(200);
        const insertionUndo = crypto.randomUUID();
        expect((await request(s.id, insertionUndo, s.other.client, inverse(s.p, id, create, undo, 'remove'))).status).toBe(200);
        const insertionRedo = crypto.randomUUID();
        expect((await request(s.id, insertionRedo, s.other.client, inverse(s.p, id, create, insertionUndo, 'restore'))).status).toBe(200);
        expect((await request(s.id, crypto.randomUUID(), s.other.client, inverse(p, id, source, insertionRedo, 'remove'))).status).toBe(200);
    }
    finally {
        await s.close();
    }
});
test('peer Guide lifecycle roundtrip permanently fences older deletion despite later own deletion roundtrip', async () => {
    const s = await captured('guide-delete-foreign-lifecycle');
    try {
        const id = s.screen.overlays[0]!.id, p = deletion(s, 1), source = crypto.randomUUID();
        expect((await request(s.id, source, s.other.client, p)).status).toBe(200);
        const ownUndo = crypto.randomUUID();
        expect((await request(s.id, ownUndo, s.other.client, inverse(p, id, source, source, 'restore'))).status).toBe(200);
        const peer = crypto.randomUUID();
        expect((await request(s.id, peer, s.actor.client, { ...p, expectedRevision: 3 })).status).toBe(200);
        const peerUndo = crypto.randomUUID();
        expect((await request(s.id, peerUndo, s.actor.client, inverse(p, id, peer, peer, 'restore'))).status).toBe(200);
        const ownNew = crypto.randomUUID();
        expect((await request(s.id, ownNew, s.other.client, { ...p, expectedRevision: 5 })).status).toBe(200);
        const ownNewUndo = crypto.randomUUID();
        expect((await request(s.id, ownNewUndo, s.other.client, inverse(p, id, ownNew, ownNew, 'restore'))).status).toBe(200);
        const before = await counts(s.id);
        expect((await request(s.id, crypto.randomUUID(), s.other.client, inverse(p, id, source, ownNewUndo, 'remove'))).status).toBe(409);
        expect(await counts(s.id)).toEqual(before);
    }
    finally {
        await s.close();
    }
});
test('deletion rollback preserves captured adoption and purge scrubs full snapshots', async () => {
    const s = await captured('guide-delete-final-guards');
    try {
        const p = deletion(s, 1), op = crypto.randomUUID(), before = await counts(s.id);
        let reached = false;
        await expect(commitDemoGuideOperation(fixture.db, s.auth, s.id, op, p, 1, async () => { reached = true; throw Error('lease lost'); })).rejects.toThrow('lease lost');
        expect(reached).toBe(true);
        expect(await counts(s.id)).toEqual(before);
        expect((await fixture.db `SELECT * FROM demo_guide_watermarks WHERE content_id=${s.id}`)).toHaveLength(0);
        expect((await readDemoGuideOperation(fixture.db, s.auth, s.id, 1, op, async () => { })).operation).toBeNull();
        expect((await request(s.id, op, s.actor.client, p)).status).toBe(200);
        for (const field of ['generation', 'action', 'guide_digest', 'proposal_digest', 'revision', 'initial_guide', 'causal_anchor'])
            await expect((async () => { await fixture.db.unsafe(`UPDATE demo_guide_operations SET ${field}=NULL WHERE operation_id=$1::uuid`, [op]); })()).rejects.toThrow();
        await s.close();
        await fixture.db.begin(tx => purgeProjectContents(tx, s.projectId));
        const row = (await fixture.db `SELECT content_id,project_id,generation,guide_id,action,placement,guide_digest,proposal_digest,revision,source_operation_id,initial_guide,causal_anchor FROM demo_guide_operations WHERE operation_id=${op}::uuid`)[0]!;
        expect(Object.values(row)).toEqual(Array(12).fill(null));
        expect((await fixture.db `SELECT * FROM demo_guide_watermarks WHERE content_id=${s.id}`)).toHaveLength(0);
    }
    finally {
        if (!s.a.doc.isDestroyed)
            await s.close();
    }
});
test('native appearance final guard rolls back projection, history, Audit, claims, watermarks and old receipt bytes atomically', async () => {
    const s = await captured('guide-appearance-final-guard');
    const doc = new Y.Doc();
    try {
        const source = crypto.randomUUID(), created = await request(s.id, source, s.other.client, s.p);
        expect(created.status).toBe(200);
        const id = created.data.operation.guideId as string;
        // Close both providers before exercising the persistence boundary directly.
        await s.close();
        const saved = (await fixture.db `SELECT encoded_state FROM content_drafts WHERE content_id=${s.id}`)[0]!;
        Y.applyUpdate(doc, new Uint8Array(saved.encoded_state));
        const read = async () => ({
            counts: await counts(s.id),
            draft: (await fixture.db `SELECT encoded_state,projection,revision FROM content_drafts WHERE content_id=${s.id}`)[0],
            project: (await fixture.db `SELECT revision FROM projects WHERE id=${s.projectId}`)[0],
            guideMarks: await fixture.db `SELECT guide_id::text,actor_id::text,sequence::text FROM demo_guide_watermarks WHERE content_id=${s.id} ORDER BY guide_id,actor_id`,
            screenMarks: await fixture.db `SELECT screen_id::text,actor_id::text,sequence::text FROM demo_screen_watermarks WHERE content_id=${s.id} ORDER BY screen_id,actor_id`,
            chapterMarks: await fixture.db `SELECT chapter_id::text,actor_id::text,sequence::text FROM demo_chapter_watermarks WHERE content_id=${s.id} ORDER BY chapter_id,actor_id`,
            destinationMarks: await fixture.db `SELECT guide_id::text,actor_id::text,sequence::text FROM demo_guide_destination_watermarks WHERE content_id=${s.id} ORDER BY guide_id,actor_id`,
            claims: await fixture.db `SELECT asset_id::text,reference_kind,reference_id FROM media_references WHERE project_id=${s.projectId} ORDER BY asset_id,reference_kind,reference_id`,
            original: (await fixture.db `SELECT initial_guide,guide_digest,proposal_digest,causal_anchor::text FROM demo_guide_operations WHERE operation_id=${source}::uuid`)[0],
        });
        const before = await read(), vector = Y.encodeStateVector(doc);
        editDraftGuideAppearance(doc, id, { placement: 'bottom', pointerVisible: false }, {});
        const update = Y.encodeStateAsUpdate(doc, vector);
        let reached = false;
        await expect(commitCollaborationUpdate(fixture.db, s.auth, s.id, 1, update, 2, async () => { reached = true; throw Error('Synthetic appearance lease lost'); })).rejects.toThrow('Synthetic appearance lease lost');
        expect(reached).toBe(true);
        expect(await read()).toEqual(before);
        const committed = await commitCollaborationUpdate(fixture.db, s.auth, s.id, 1, update, 2);
        expect(committed.revision).toBe(3);
        if (committed.draft.kind !== 'demo') throw Error('Expected Demo');
        const committedGuide = committed.draft.chapters[0]!.screens[0]!.overlays.find(g => g.id === id)!;
        if (committedGuide.type !== 'guide') throw Error('Expected committed Guide');
        expect(committedGuide.appearance).toEqual({ placement: 'bottom', pointerVisible: false });
        const after = await read();
        expect(after.original).toEqual(before.original);
        expect(after.destinationMarks).toEqual(before.destinationMarks);
        expect(after.counts).toMatchObject({ revision: 3, history: 3, audit: 3, receipts: 1, claims: 1 });
        expect((await fixture.db `SELECT summary FROM audit_events WHERE target_id=${s.id} AND operation='content.draft.edited'`)[0]!.summary.changes).toMatchObject({ guideAppearances: 1, guidePositions: 0, guideLabels: 0, bodies: 0 });
    } finally {
        doc.destroy();
        if (!s.a.doc.isDestroyed) await s.close();
    }
});
test('peer hide/restore fences an older destination source while own Guide lifecycle remains harmless', async () => {
    const s = await captured('guide-delete-destination-source');
    try {
        const id = s.screen.overlays[0]!.id, p = deletion(s, 1);
        const post = async (op: string, body: object, client = s.other.client) => { const r = await fetch(`${server.url.origin}/api/contents/${s.id}/demo-guide-destination-operations/${op}`, { method: 'POST', headers: { cookie: client.cookie, origin: fixture.origin, 'content-type': 'application/json' }, body: JSON.stringify(body) }); return { status: r.status, data: await r.json() }; };
        const source = crypto.randomUUID(), original = { generation: 1, action: 'change', guideId: id, before: { type: 'finish' }, after: { type: 'url', url: 'https://example.test/private' }, expectedRevision: 1, sourceOperationId: null, expectedOperationId: null };
        expect((await post(source, original)).status).toBe(200);
        const own = crypto.randomUUID();
        expect((await request(s.id, own, s.other.client, { ...p, expectedRevision: 2 })).status).toBe(200);
        expect((await request(s.id, crypto.randomUUID(), s.other.client, inverse(p, id, own, own, 'restore'))).status).toBe(200);
        const undoDest = { ...original, action: 'undo', before: original.after, after: original.before, expectedRevision: null, sourceOperationId: source, expectedOperationId: source };
        const undo = crypto.randomUUID();
        expect((await post(undo, undoDest)).status).toBe(200);
        expect((await post(crypto.randomUUID(), { ...undoDest, action: 'redo', before: original.before, after: original.after, expectedOperationId: undo })).status).toBe(200);
        const peer = crypto.randomUUID();
        expect((await request(s.id, peer, s.actor.client, { ...p, expectedRevision: 6 })).status).toBe(200);
        const peerUndo = crypto.randomUUID();
        expect((await request(s.id, peerUndo, s.actor.client, inverse(p, id, peer, peer, 'restore'))).status).toBe(200);
        const newer = crypto.randomUUID(), fresh = { ...original, before: original.after, after: { type: 'finish' }, expectedRevision: 8 };
        expect((await post(newer, fresh)).status).toBe(200);
        const newerUndo = crypto.randomUUID();
        expect((await post(newerUndo, { ...fresh, action: 'undo', before: fresh.after, after: fresh.before, expectedRevision: null, sourceOperationId: newer, expectedOperationId: newer })).status).toBe(200);
        const before = await counts(s.id);
        expect((await post(crypto.randomUUID(), { ...undoDest, expectedOperationId: newerUndo })).status).toBe(409);
        expect(await counts(s.id)).toEqual(before);
    }
    finally {
        await s.close();
    }
});
test('peer equal-value native body ownership fences deletion source even after newer own deletion roundtrip', async () => {
    const s = await captured('guide-delete-equal-body');
    try {
        const id = s.screen.overlays[0]!.id;
        editDraftLabel(s.a.doc, { type: 'guide', id, field: 'body' }, 'Retained body', {});
        await waitFor(async () => (await counts(s.id)).revision === 2, 'own body persisted');
        const p = deletion(s, 2), source = crypto.randomUUID();
        expect((await request(s.id, source, s.other.client, p)).status).toBe(200);
        const undo = crypto.randomUUID();
        expect((await request(s.id, undo, s.other.client, inverse(p, id, source, source, 'restore'))).status).toBe(200);
        await waitFor(() => canonical(s.b.doc).chapters[0]!.screens[0]!.overlays.length === 1, 'restored peer');
        const before = await counts(s.id), body = (s.b.doc.getMap('draft').get('overlays') as Y.Map<Y.Map<unknown>>).get(id)!.get('body') as Y.Text;
        s.b.doc.transact(() => { body.delete(0, body.length); body.insert(0, 'Retained body'); });
        await waitFor(async () => (await fixture.db `SELECT sequence FROM demo_guide_watermarks WHERE content_id=${s.id} AND guide_id=${id} AND actor_id=${s.actor.userId}`).length === 1, 'foreign equal ownership persisted');
        expect(await counts(s.id)).toEqual(before);
        const newer = crypto.randomUUID();
        expect((await request(s.id, newer, s.other.client, { ...p, expectedRevision: 4 })).status).toBe(200);
        const newerUndo = crypto.randomUUID();
        expect((await request(s.id, newerUndo, s.other.client, inverse(p, id, newer, newer, 'restore'))).status).toBe(200);
        expect((await request(s.id, crypto.randomUUID(), s.other.client, inverse(p, id, source, newerUndo, 'remove'))).status).toBe(409);
    }
    finally {
        await s.close();
    }
});
