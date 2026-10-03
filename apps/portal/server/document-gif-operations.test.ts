import sharp from "sharp";
import { mkdtemp, rm, readFile, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, beforeAll, expect, test } from "bun:test";
import * as Y from "yjs";
import { HocuspocusProvider, HocuspocusProviderWebsocket } from "@hocuspocus/provider";
import { buildBlankDraft, buildCaptureDraft, createId, decodeDraft, documentBlockPlacement, getDocumentBody, insertDocumentText, type DocumentDraft } from "@ossie/shared";
import { createHttpFixture, type Client } from "./http-test-fixture";
import { createApi } from "./api";
import { createCollaboration } from "./collaboration";
import { createContent, purgeProjectContents } from "./content-store";
import { commitDocumentSectionMove, sectionMoveProposal } from "./document-section-moves";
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
    storageRoot = await mkdtemp(join(tmpdir(), "ossie-gif-041-"));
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
function canonical(doc: Y.Doc) { return decodeDraft(Y.encodeStateAsUpdate(doc)) as DocumentDraft; }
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
    const response = await fetch(`${server.url.origin}/api/contents/${id}/gif-operations/${op}${body ? "" : `?generation=${generation}`}`, {
        method: body ? "POST" : "GET", headers: { cookie: client.cookie, ...(body ? { "content-type": "application/json", origin: fixture.origin } : {}), ...headers }, ...(body ? { body: JSON.stringify(body) } : {})
    });
    return { status: response.status, data: await response.json() };
}
async function setup(label: string) {
    const actor = await fixture.signup(label), org = await fixture.organization(actor.client, label);
    const projectId = (await fixture.request(`/api/organizations/${org}/projects`, actor.client, { name: label, slug: label })).data.project.id as string;
    const auth = (await fixture.db `SELECT s.id::text,user_id::text,u.name,u.email,active_organization_id::text FROM sessions s JOIN users u ON u.id=s.user_id WHERE user_id=${actor.userId} AND kind='portal'`)[0] as Session;
    const bootstrap = buildBlankDraft('document', 'Document', '');
    const created = await fixture.db.begin(tx => createContent(tx, auth, { id: projectId, organizationId: org }, bootstrap, 'capture', []));
    const other = await fixture.signup(`${label}-member`);
    await fixture.db `INSERT INTO organization_memberships(organization_id,user_id,role) VALUES(${org},${other.userId},'member')`;
    expect((await fixture.request(`/api/projects/${projectId}/members`, actor.client, { userId: other.userId })).status).toBe(200);
    return { actor, other, auth, org, projectId, id: created.content.id as string };
}
function createProposal(doc: Y.Doc, assetId: string, revision = 1) { return { generation: 1, action: 'create', gifId: null, gif: { assetId, altText: 'Animation' }, placement: { sectionId: canonical(doc).sections[0]!.id, previousBlockId: null, nextBlockId: null }, expectedRevision: revision, sourceOperationId: null, expectedOperationId: null }; }
async function upload(s: Awaited<ReturnType<typeof setup>>, animated = false, mime = 'image/gif') {
    const width = 3, height = animated ? 6 : 3, pixels = Buffer.alloc(width * height * 4);
    for (let i = 0; i < pixels.length; i += 4) {
        pixels[i] = i < 36 ? 240 : 20;
        pixels[i + 1] = 100;
        pixels[i + 3] = 255;
    }
    const image = sharp(pixels, { raw: { width, height, channels: 4, ...(animated ? { pageHeight: 3 } : {}) } });
    const bytes = mime === 'image/gif' ? await image.gif({ delay: animated ? [70, 130] : [70], loop: 2 }).toBuffer() : await image.png().toBuffer();
    const response = await fetch(`${server.url.origin}/api/projects/${s.projectId}/media/uploads/${crypto.randomUUID()}?filename=${animated ? 'animation' : 'still'}.${mime === 'image/gif' ? 'gif' : 'png'}`, { method: 'POST', headers: { cookie: s.other.client.cookie, origin: fixture.origin, 'content-type': mime }, body: bytes });
    const data = await response.json();
    expect(response.status).toBe(201);
    return { ...data.asset, bytes };
}
test('Member creates first GIF through durable HTTP', async () => {
    const s = await setup('gif-create'), a = connect(s.other.client, s.id);
    try {
        await a.ready();
        const asset = await upload(s, true), op = crypto.randomUUID(), body = createProposal(a.doc, asset.id), saved = await request(s.id, op, s.other.client, body);
        expect(saved.status).toBe(200);
        expect(saved.data.operation).toMatchObject({ operationId: op, action: 'create', sourceOperationId: null, generation: 1, revision: 2 });
        expect(saved.data.draft.sections[0].blocks[0]).toMatchObject({ type: 'gif' });
    }
    finally {
        await a.close();
    }
});
import { documentGifRecords, canonicalInitialDocumentGif, type DocumentGifOperation, type DocumentGifProposal } from '@ossie/shared';
import { createHash } from 'node:crypto';
import { commitDocumentGifOperation, gifProposal } from './document-gif-operations';
import { ApiError } from './core';
async function durable(id: string) { return (await fixture.db `SELECT c.revision,c.generation,d.encoded_state FROM contents c JOIN content_drafts d ON d.content_id=c.id WHERE c.id=${id}`)[0]; }
async function counts(id: string) { return { history: (await fixture.db `SELECT id FROM content_history WHERE content_id=${id}`).length, audit: (await fixture.db `SELECT id FROM audit_events WHERE target_id=${id}`).length, operations: (await fixture.db `SELECT id FROM document_gif_operations WHERE content_id=${id}`).length }; }
function inverse(saved: {
    operation: DocumentGifOperation;
}, source: string, action: 'remove' | 'restore'): DocumentGifProposal { return { generation: 1, action, gifId: saved.operation.gifId, gif: null, placement: saved.operation.placement, expectedRevision: null, sourceOperationId: source, expectedOperationId: saved.operation.operationId }; }
async function raw(s: Awaited<ReturnType<typeof setup>>, change: (doc: Y.Doc) => void) {
    const saved = await durable(s.id), doc = new Y.Doc();
    try {
        Y.applyUpdate(doc, new Uint8Array(saved.encoded_state));
        const vector = Y.encodeStateVector(doc);
        change(doc);
        return await commitCollaborationUpdate(fixture.db, s.auth, s.id, saved.generation, Y.encodeStateAsUpdate(doc, vector), saved.revision);
    }
    finally {
        doc.destroy();
    }
}
async function assetPath(assetId: string) { const row = (await fixture.db `SELECT original_key FROM media_assets WHERE id=${assetId}`)[0]; return join(storageRoot, row.original_key); }
function deleteProposal(saved: { operation: DocumentGifOperation }, revision: number): DocumentGifProposal {
    return { generation: 1, action: 'delete', gifId: saved.operation.gifId, gif: null, placement: saved.operation.placement, expectedRevision: revision, sourceOperationId: null, expectedOperationId: null };
}
test('ordinary Member deletes another actor GIF and inverses its own deletion with retained media', async () => {
    const s = await setup('gif-delete-member'), asset = await upload(s, true), a = connect(s.actor.client, s.id), b = connect(s.other.client, s.id);
    try {
        await a.ready(); await b.ready();
        const createId = crypto.randomUUID(), created = await request(s.id, createId, s.actor.client, createProposal(a.doc, asset.id));
        expect(created.status).toBe(200);
        await waitFor(() => documentGifRecords(b.doc).length === 1, 'peer-created GIF');
        const map = (b.doc.getMap('draft').get('blocks') as Y.Map<unknown>).get(created.data.operation.gifId);
        const deletionId = crypto.randomUUID(), proposal = deleteProposal(created.data, 2), deleted = await request(s.id, deletionId, s.other.client, proposal);
        expect(deleted.status).toBe(200);
        expect(deleted.data.operation).toMatchObject({ action: 'delete', sourceOperationId: null, revision: 3, gifDigest: created.data.operation.gifDigest });
        expect(deleted.data.draft.sections[0].blocks).toEqual([]);
        expect((await request(s.id, crypto.randomUUID(), s.actor.client, inverse(deleted.data, deletionId, 'restore'))).status).toBe(409);
        expect((await request(s.id, crypto.randomUUID(), s.actor.client, inverse(created.data, createId, 'restore'))).status).toBe(409);
        const restored = await request(s.id, crypto.randomUUID(), s.other.client, inverse(deleted.data, deletionId, 'restore'));
        expect(restored.status).toBe(200);
        await waitFor(() => documentGifRecords(b.doc)[0]?.deleted === false, 'deletion Undo fanout');
        expect((b.doc.getMap('draft').get('blocks') as Y.Map<unknown>).get(created.data.operation.gifId)).toBe(map);
        a.doc.transact(() => (a.doc.getMap('draft').get('summary') as Y.Text).insert(0, 'Peer explanation survives'));
        await a.ready();
        const redone = await request(s.id, crypto.randomUUID(), s.other.client, inverse(restored.data, deletionId, 'remove'));
        expect(redone.status).toBe(200);
        expect(redone.data.draft.summary).toBe('Peer explanation survives');
        const snapshot = (await fixture.db `SELECT initial_gif FROM document_gif_operations WHERE operation_id=${deletionId}::uuid`)[0].initial_gif;
        expect(snapshot).toEqual(created.data.draft.sections[0].blocks[0]);
        expect(await readFile(await assetPath(asset.id))).toEqual(asset.bytes);
        const refs = await fixture.db `SELECT reference_kind FROM media_references WHERE asset_id=${asset.id}`;
        expect(refs.filter((r: { reference_kind: string }) => r.reference_kind === 'draft')).toHaveLength(1);
        expect(refs.filter((r: { reference_kind: string }) => r.reference_kind === 'history')).toHaveLength(5);
        expect((await fixture.request(`/api/projects/${s.projectId}/media/${asset.id}/delete`, s.actor.client, { revision: asset.revision })).status).toBe(409);
        const count = await counts(s.id);
        expect((await request(s.id, deletionId, s.other.client, proposal)).data.recovered).toBe(true);
        expect((await request(s.id, deletionId, s.other.client)).data.operation).toEqual(deleted.data.operation);
        expect((await request(s.id, deletionId, s.other.client, { ...proposal, expectedRevision: 3 })).status).toBe(409);
        expect(await counts(s.id)).toEqual(count);
        const history = await otherRequest(`/api/contents/${s.id}/history?type=gif-deletion`, s.other.client);
        expect(history.status).toBe(200);
        expect(history.data.total).toBe(3);
        expect(history.data.items.map((item: { label: string }) => item.label).sort()).toEqual(['GIF deleted', 'GIF deletion redone', 'GIF deletion undone']);
    } finally { await a.close(); await b.close(); }
});
test('Member insertion history retains map, animation bytes and hidden Draft/history protection', async () => {
    const s = await setup('gif-lifecycle'), asset = await upload(s, true), a = connect(s.other.client, s.id);
    try {
        await a.ready();
        const original = crypto.randomUUID(), body = createProposal(a.doc, asset.id), created = await request(s.id, original, s.other.client, body);
        expect(created.status).toBe(200);
        const id = created.data.operation.gifId;
        await waitFor(() => documentGifRecords(a.doc).some(r => r.id === id), 'GIF fanout');
        const map = (a.doc.getMap('draft').get('blocks') as Y.Map<unknown>).get(id);
        expect(created.data.operation.gifDigest).toBe(createHash('sha256').update(canonicalInitialDocumentGif(id, body.gif)).digest('hex'));
        const removed = await request(s.id, crypto.randomUUID(), s.other.client, inverse(created.data, original, 'remove'));
        expect(removed.status).toBe(200);
        await waitFor(() => documentGifRecords(a.doc)[0]?.deleted === true, 'hidden fanout');
        expect(removed.data.draft.sections[0].blocks).toEqual([]);
        const refs = await fixture.db `SELECT reference_kind FROM media_references WHERE asset_id=${asset.id}`;
        expect(refs.filter((r: {
            reference_kind: string;
        }) => r.reference_kind === 'draft')).toHaveLength(1);
        expect(refs.filter((r: {
            reference_kind: string;
        }) => r.reference_kind === 'history')).toHaveLength(2);
        const deletion = await fixture.request(`/api/projects/${s.projectId}/media/${asset.id}/delete`, s.actor.client, { revision: asset.revision });
        expect(deletion.status).toBe(409);
        const restored = await request(s.id, crypto.randomUUID(), s.other.client, inverse(removed.data, original, 'restore'));
        expect(restored.status).toBe(200);
        await waitFor(() => documentGifRecords(a.doc)[0]?.deleted === false, 'restored fanout');
        expect((a.doc.getMap('draft').get('blocks') as Y.Map<unknown>).get(id)).toBe(map);
        expect(await readFile(await assetPath(asset.id))).toEqual(asset.bytes);
        const metadata = await sharp(await readFile(await assetPath(asset.id)), { animated: true }).metadata();
        expect(metadata.pages).toBe(2);
        expect(metadata.delay).toEqual([70, 130]);
        expect(metadata.loop).toBe(2);
        const before = await counts(s.id);
        expect((await request(s.id, original, s.other.client, body)).data.recovered).toBe(true);
        expect(await counts(s.id)).toEqual(before);
        expect((await request(s.id, original, s.other.client, { ...body, gif: { ...body.gif, altText: 'Different' } })).status).toBe(409);
        expect((await request(s.id, original, s.actor.client)).data.operation).toBeNull();
    }
    finally {
        await a.close();
    }
});
test('GIF picker MIME scope applies before full counts, search, unused filter and pagination', async () => {
    const s = await setup('gif-picker');
    await upload(s);
    await upload(s, true);
    await upload(s, false, 'image/png');
    const base = `/api/projects/${s.projectId}/media`;
    const scoped = await fixture.request(base + '?mime=image/gif', s.other.client);
    expect(scoped.status).toBe(200);
    expect(scoped.data.totalAll).toBe(2);
    expect(scoped.data.total).toBe(2);
    expect(scoped.data.items.every((a: {
        mimeType: string;
    }) => a.mimeType === 'image/gif')).toBe(true);
    const searched = await fixture.request(base + '?mime=image/gif&q=animation&page=9&pageSize=25', s.other.client);
    expect(searched.data.totalAll).toBe(2);
    expect(searched.data.total).toBe(1);
    expect(searched.data.page).toBe(1);
    expect((await fixture.request(base + '?mime=image/gif&filter=unused', s.other.client)).data.total).toBe(2);
    expect((await fixture.request(base, s.other.client)).data.totalAll).toBe(3);
    expect((await fixture.request(base + '?mime=image/png', s.other.client)).status).toBe(422);
});
test('missing original does not block hide or exact replay but blocks hidden GIF Restore and insertion Redo', async () => {
    const s = await setup('gif-missing'), asset = await upload(s), a = connect(s.actor.client, s.id);
    try {
        await a.ready();
        const original = crypto.randomUUID(), body = createProposal(a.doc, asset.id), created = await request(s.id, original, s.actor.client, body);
        expect(created.status).toBe(200);
        const path = await assetPath(asset.id);
        await rm(path);
        const removed = await request(s.id, crypto.randomUUID(), s.actor.client, inverse(created.data, original, 'remove'));
        expect(removed.status).toBe(200);
        expect((await request(s.id, original, s.actor.client)).data.operation.operationId).toBe(original);
        const before = await counts(s.id), state = await durable(s.id);
        expect((await request(s.id, crypto.randomUUID(), s.actor.client, inverse(removed.data, original, 'restore'))).status).toBe(409);
        expect(await counts(s.id)).toEqual(before);
        expect((await durable(s.id)).encoded_state).toEqual(state.encoded_state);
        const history = (await fixture.db `SELECT id::text FROM content_history WHERE content_id=${s.id} ORDER BY revision DESC LIMIT 1`)[0].id;
        const review = await fetch(`${server.url.origin}/api/contents/${s.id}/history/${history}/restore-review`, { headers: { cookie: s.actor.client.cookie } });
        const reviewed = await review.json();
        expect(review.status).toBe(200);
        expect(reviewed.media.missing[0].stepTitles).toEqual(['Retained GIF']);
        const restore = await fetch(`${server.url.origin}/api/contents/${s.id}/restore-operations/${crypto.randomUUID()}`, { method: 'POST', headers: { cookie: s.actor.client.cookie, origin: fixture.origin, 'content-type': 'application/json' }, body: JSON.stringify({ historyId: history, expectedGeneration: 1, expectedRevision: state.revision, confirmation: true }) });
        expect(restore.status).toBe(409);
        await writeFile(path, asset.bytes);
        const again = await request(s.id, crypto.randomUUID(), s.actor.client, inverse(removed.data, original, 'restore'));
        expect(again.status).toBe(200);
    }
    finally {
        await a.close();
    }
});
test('non-GIF, foreign, corrupt originals and raw frozen GIF payload changes cannot save', async () => {
    const s = await setup('gif-denials'), other = await setup('gif-foreign'), foreign = await upload(other), png = await upload(s, false, 'image/png'), asset = await upload(s), a = connect(s.actor.client, s.id);
    try {
        await a.ready();
        const baseline = await counts(s.id);
        expect((await request(s.id, crypto.randomUUID(), s.actor.client, createProposal(a.doc, png.id))).status).toBe(422);
        expect((await request(s.id, crypto.randomUUID(), s.actor.client, createProposal(a.doc, foreign.id))).status).toBe(404);
        const path = await assetPath(asset.id);
        await writeFile(path, Buffer.from('corrupt'));
        expect((await request(s.id, crypto.randomUUID(), s.actor.client, createProposal(a.doc, asset.id))).status).toBe(409);
        expect(await counts(s.id)).toEqual(baseline);
        await writeFile(path, asset.bytes);
        const created = await request(s.id, crypto.randomUUID(), s.actor.client, createProposal(a.doc, asset.id));
        expect(created.status).toBe(200);
        const id = created.data.operation.gifId, before = await durable(s.id);
        for (const [field, value] of [['altText', 'Peer alternative'], ['assetId', png.id], ['decorative', true], ['deleted', true], ['body', {}]] as const) {
            await expect(raw(s, doc => (doc.getMap('draft').get('blocks') as Y.Map<Y.Map<unknown>>).get(id)!.set(field, value))).rejects.toBeInstanceOf(ApiError);
        }
        await expect(raw(s, doc => { const blocks = doc.getMap('draft').get('blocks') as Y.Map<Y.Map<unknown>>, old = blocks.get(id)!; blocks.set(id, new Y.Map([...old])); })).rejects.toBeInstanceOf(ApiError);
        expect((await durable(s.id)).encoded_state).toEqual(before.encoded_state);
        expect((await durable(s.id)).revision).toBe(before.revision);
    }
    finally {
        await a.close();
    }
});
test('audit and final owner failure roll back bytes, history and receipts', async () => {
    const s = await setup('gif-rollback'), a = connect(s.actor.client, s.id);
    try {
        await a.ready();
        const body = gifProposal(s.id, createProposal(a.doc, (await upload(s)).id)), op = crypto.randomUUID(), saved = await durable(s.id);
        let reached = false;
        await expect(commitDocumentGifOperation(fixture.db, { storageRoot, maxFileBytes: 1 }, s.auth, s.id, op, body, 1, async () => { reached = true; throw new Error('Synthetic lease loss'); })).rejects.toThrow('Synthetic lease loss');
        expect(reached).toBe(true);
        expect(Buffer.from((await durable(s.id)).encoded_state)).toEqual(Buffer.from(saved.encoded_state));
        expect(await counts(s.id)).toEqual({ history: 1, audit: 1, operations: 0 });
        await fixture.db.unsafe(`CREATE FUNCTION reject_gif_audit() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN IF NEW.operation='content.draft.gif_created' THEN RAISE EXCEPTION 'synthetic rollback'; END IF; RETURN NEW; END $$`);
        await fixture.db.unsafe('CREATE TRIGGER reject_gif_audit BEFORE INSERT ON audit_events FOR EACH ROW EXECUTE FUNCTION reject_gif_audit()');
        try {
            expect((await request(s.id, op, s.actor.client, body)).status).toBe(503);
        }
        finally {
            await fixture.db.unsafe('DROP TRIGGER reject_gif_audit ON audit_events');
            await fixture.db.unsafe('DROP FUNCTION reject_gif_audit()');
        }
        expect(await counts(s.id)).toEqual({ history: 1, audit: 1, operations: 0 });
    }
    finally {
        await a.close();
    }
});
async function otherRequest(path: string, client: Client, body?: object) { const response = await fetch(server.url.origin + path, { method: body ? 'POST' : 'GET', headers: { cookie: client.cookie, ...(body ? { origin: fixture.origin, 'content-type': 'application/json' } : {}) }, ...(body ? { body: JSON.stringify(body) } : {}) }); return { status: response.status, data: await response.json() }; }
test('ordinary deletion and Redo hide missing originals while Undo verifies the retained GIF', async () => {
    const s = await setup('gif-delete-missing'), asset = await upload(s, true), a = connect(s.actor.client, s.id);
    try {
        await a.ready();
        const created = await request(s.id, crypto.randomUUID(), s.actor.client, createProposal(a.doc, asset.id));
        const path = await assetPath(asset.id);
        await rm(path);
        const op = crypto.randomUUID(), body = deleteProposal(created.data, 2), deleted = await request(s.id, op, s.other.client, body);
        expect(deleted.status).toBe(200);
        const before = await counts(s.id), saved = await durable(s.id);
        expect((await request(s.id, crypto.randomUUID(), s.other.client, inverse(deleted.data, op, 'restore'))).status).toBe(409);
        expect(await counts(s.id)).toEqual(before);
        expect(Buffer.from((await durable(s.id)).encoded_state)).toEqual(Buffer.from(saved.encoded_state));
        expect((await request(s.id, op, s.other.client, body)).data.recovered).toBe(true);
        await writeFile(path, asset.bytes);
        const restored = await request(s.id, crypto.randomUUID(), s.other.client, inverse(deleted.data, op, 'restore'));
        expect(restored.status).toBe(200);
        await rm(path);
        const redone = await request(s.id, crypto.randomUUID(), s.other.client, inverse(restored.data, op, 'remove'));
        expect(redone.status).toBe(200);
        const refs = await fixture.db `SELECT reference_kind FROM media_references WHERE asset_id=${asset.id}`;
        expect(refs.filter((row: { reference_kind: string }) => row.reference_kind === 'draft')).toHaveLength(1);
        const point = (await fixture.db `SELECT id::text FROM content_history WHERE content_id=${s.id} AND revision=${redone.data.content.revision}`)[0].id;
        const review = await otherRequest(`/api/contents/${s.id}/history/${point}/restore-review`, s.actor.client);
        expect(review.status).toBe(200);
        expect(review.data.media.missing[0].stepTitles).toEqual(['Retained GIF']);
        expect((await otherRequest(`/api/contents/${s.id}/restore-operations/${crypto.randomUUID()}`, s.actor.client, { historyId: point, expectedGeneration: 1, expectedRevision: redone.data.content.revision, confirmation: true })).status).toBe(409);
    } finally { await a.close(); }
});
test('ordinary GIF deletion rejects stale review, replacement payload and occupied restore gap', async () => {
    const s = await setup('gif-delete-stale'), asset = await upload(s), a = connect(s.actor.client, s.id);
    try {
        await a.ready();
        const created = await request(s.id, crypto.randomUUID(), s.actor.client, createProposal(a.doc, asset.id)), body = deleteProposal(created.data, 2);
        const before = await durable(s.id), initial = await counts(s.id);
        for (const [bad, status] of [[{ ...body, expectedRevision: 1 }, 409], [{ ...body, placement: { ...body.placement, previousBlockId: createId() } }, 409], [{ ...body, gif: { assetId: asset.id, altText: 'New alt' } }, 422]] as const)
            expect((await request(s.id, crypto.randomUUID(), s.other.client, bad)).status).toBe(status);
        expect(await counts(s.id)).toEqual(initial);
        expect(Buffer.from((await durable(s.id)).encoded_state)).toEqual(Buffer.from(before.encoded_state));
        const op = crypto.randomUUID(), deleted = await request(s.id, op, s.other.client, body);
        expect(deleted.status).toBe(200);
        expect((await request(s.id, crypto.randomUUID(), s.other.client, { ...body, expectedRevision: 3 })).status).toBe(409);
        expect((await request(s.id, crypto.randomUUID(), s.actor.client, createProposal(a.doc, asset.id, 3))).status).toBe(200);
        const occupied = await durable(s.id), count = await counts(s.id);
        expect((await request(s.id, crypto.randomUUID(), s.other.client, inverse(deleted.data, op, 'restore'))).status).toBe(409);
        expect(await counts(s.id)).toEqual(count);
        expect(Buffer.from((await durable(s.id)).encoded_state)).toEqual(Buffer.from(occupied.encoded_state));
    } finally { await a.close(); }
});
test('original insertion cannot restore a later own GIF deletion before deletion Undo', async () => {
    const s = await setup('gif-delete-orientation'), asset = await upload(s), a = connect(s.actor.client, s.id);
    try {
        await a.ready();
        const createId = crypto.randomUUID(), created = await request(s.id, createId, s.actor.client, createProposal(a.doc, asset.id));
        const deleteId = crypto.randomUUID(), deleted = await request(s.id, deleteId, s.actor.client, deleteProposal(created.data, 2));
        expect(deleted.status).toBe(200);
        expect((await request(s.id, crypto.randomUUID(), s.actor.client, inverse(deleted.data, createId, 'restore'))).status).toBe(409);
        const restored = await request(s.id, crypto.randomUUID(), s.actor.client, inverse(deleted.data, deleteId, 'restore'));
        expect(restored.status).toBe(200);
        const hidden = await request(s.id, crypto.randomUUID(), s.actor.client, inverse(restored.data, createId, 'remove'));
        expect(hidden.status).toBe(200);
        expect((await request(s.id, crypto.randomUUID(), s.actor.client, inverse(hidden.data, createId, 'restore'))).status).toBe(200);
    } finally { await a.close(); }
});
test('ordinary GIF deletion exact recovery survives cold rooms and generations under current Member authority', async () => {
    const s = await setup('gif-delete-recovery'), asset = await upload(s), a = connect(s.actor.client, s.id), op = crypto.randomUUID();
    let body!: DocumentGifProposal, deleted!: Awaited<ReturnType<typeof request>>;
    try {
        await a.ready();
        const created = await request(s.id, crypto.randomUUID(), s.actor.client, createProposal(a.doc, asset.id));
        body = deleteProposal(created.data, 2);
        deleted = await request(s.id, op, s.other.client, body);
        expect(deleted.status).toBe(200);
    } finally { await a.close(); }
    expect((await request(s.id, op, s.other.client, body)).data.recovered).toBe(true);
    const point = (await fixture.db `SELECT id::text FROM content_history WHERE content_id=${s.id} AND revision=2`)[0].id;
    expect((await otherRequest(`/api/contents/${s.id}/restore-operations/${crypto.randomUUID()}`, s.actor.client, { historyId: point, expectedGeneration: 1, expectedRevision: 3, confirmation: true })).status).toBe(200);
    await rm(await assetPath(asset.id));
    const recovered = await request(s.id, op, s.other.client, body);
    expect(recovered.status).toBe(200);
    expect(recovered.data.operation).toEqual(deleted.data.operation);
    expect(recovered.data.content.generation).toBe(2);
    expect(recovered.data.draft.sections[0].blocks).toHaveLength(1);
    expect((await request(s.id, op, s.other.client)).data.operation).toEqual(deleted.data.operation);
    await fixture.db `DELETE FROM project_memberships WHERE project_id=${s.projectId} AND user_id=${s.other.userId}`;
    expect((await request(s.id, op, s.other.client)).status).toBe(404);
});
test('ordinary GIF deletion rolls back final lease/audit failures and purges private snapshots strictly', async () => {
    const s = await setup('gif-delete-rollback'), asset = await upload(s), a = connect(s.actor.client, s.id);
    try {
        await a.ready();
        const created = await request(s.id, crypto.randomUUID(), s.actor.client, createProposal(a.doc, asset.id));
        const body = deleteProposal(created.data, 2), before = await durable(s.id), initial = await counts(s.id);
        let reached = false;
        await expect(commitDocumentGifOperation(fixture.db, { storageRoot, maxFileBytes: 1 }, s.auth, s.id, crypto.randomUUID(), body, 2, async () => { reached = true; throw new Error('Synthetic deletion lease loss'); })).rejects.toThrow('Synthetic deletion lease loss');
        expect(reached).toBe(true);
        await fixture.db.unsafe(`CREATE FUNCTION reject_gif_delete_audit() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN IF NEW.operation='content.draft.gif_deleted' THEN RAISE EXCEPTION 'synthetic rollback'; END IF; RETURN NEW; END $$`);
        await fixture.db.unsafe('CREATE TRIGGER reject_gif_delete_audit BEFORE INSERT ON audit_events FOR EACH ROW EXECUTE FUNCTION reject_gif_delete_audit()');
        try { expect((await request(s.id, crypto.randomUUID(), s.actor.client, body)).status).toBe(503); }
        finally {
            await fixture.db.unsafe('DROP TRIGGER reject_gif_delete_audit ON audit_events');
            await fixture.db.unsafe('DROP FUNCTION reject_gif_delete_audit()');
        }
        expect(await counts(s.id)).toEqual(initial);
        expect(Buffer.from((await durable(s.id)).encoded_state)).toEqual(Buffer.from(before.encoded_state));
        const op = crypto.randomUUID();
        expect((await request(s.id, op, s.actor.client, body)).status).toBe(200);
        for (const field of ['initial_gif', 'generation', 'action', 'gif_digest', 'proposal_digest', 'revision']) {
            // Bun SQL queries are lazy thenables; awaiting inside an async function
            // dispatches the query before the rejection matcher observes it.
            const invalid = async () => { await fixture.db.unsafe(`UPDATE document_gif_operations SET ${field}=NULL WHERE operation_id='${op}'`); };
            await expect(invalid()).rejects.toThrow();
        }
        await a.close();
        await fixture.db.begin(tx => purgeProjectContents(tx, s.projectId));
        const row = (await fixture.db `SELECT * FROM document_gif_operations WHERE operation_id=${op}::uuid`)[0];
        expect(row.actor_id).toBe(s.actor.userId);
        for (const field of ['content_id', 'project_id', 'generation', 'gif_id', 'action', 'placement', 'gif_digest', 'proposal_digest', 'revision', 'source_operation_id', 'initial_gif']) expect(row[field]).toBeNull();
    } finally { if (!a.doc.isDestroyed) await a.close(); }
});
for (const sourceAction of ['create', 'delete'] as const) for (const peerEffect of ['lifecycle', 'move'] as const) {
    test(`GIF ${sourceAction} inverse refuses peer ${peerEffect} round trip despite a newer own move`, async () => {
        const s = await setup(`gif-delete-barrier-${sourceAction}-${peerEffect}`), asset = await upload(s), a = connect(s.actor.client, s.id);
        try {
            await a.ready();
            const createId = crypto.randomUUID(), created = await request(s.id, createId, s.actor.client, createProposal(a.doc, asset.id));
            let sourceId = createId, source = created;
            if (sourceAction === 'delete') {
                sourceId = crypto.randomUUID();
                source = await request(s.id, sourceId, s.actor.client, deleteProposal(created.data, 2));
                expect(source.status).toBe(200);
                expect((await request(s.id, crypto.randomUUID(), s.actor.client, inverse(source.data, sourceId, 'restore'))).status).toBe(200);
            }
            const id = created.data.operation.gifId, sectionId = created.data.operation.placement.sectionId, revision = (await durable(s.id)).revision;
            const text = await otherRequest(`/api/contents/${s.id}/text-operations/${crypto.randomUUID()}`, s.actor.client, { generation: 1, action: 'create', blockId: null, placement: { sectionId, previousBlockId: id, nextBlockId: null }, expectedRevision: revision, expectedOperationId: null, expectedBodyDigest: null });
            expect(text.status).toBe(200);
            const A = { sectionId, previousBlockId: null, nextBlockId: text.data.operation.blockId }, B = { sectionId, previousBlockId: text.data.operation.blockId, nextBlockId: null };
            if (peerEffect === 'lifecycle') {
                const peerId = crypto.randomUUID(), deleted = await request(s.id, peerId, s.other.client, { ...deleteProposal(created.data, text.data.content.revision), placement: A });
                expect(deleted.status).toBe(200);
                expect((await request(s.id, crypto.randomUUID(), s.other.client, inverse(deleted.data, peerId, 'restore'))).status).toBe(200);
            } else {
                for (const [from, to] of [[A, B], [B, A]]) {
                    expect((await otherRequest(`/api/contents/${s.id}/move-operations/${crypto.randomUUID()}`, s.other.client, { generation: 1, move: { blockId: id, source: from, destination: to }, expectedRevision: (await durable(s.id)).revision, expectedMoveOperationId: null })).status).toBe(200);
                }
            }
            const ownId = crypto.randomUUID(), ownRevision = (await durable(s.id)).revision;
            expect((await otherRequest(`/api/contents/${s.id}/move-operations/${ownId}`, s.actor.client, { generation: 1, move: { blockId: id, source: A, destination: B }, expectedRevision: ownRevision, expectedMoveOperationId: null })).status).toBe(200);
            const before = await durable(s.id), initial = await counts(s.id);
            expect((await request(s.id, crypto.randomUUID(), s.actor.client, { ...inverse(source.data, sourceId, 'remove'), placement: B, expectedOperationId: ownId })).status).toBe(409);
            expect(await counts(s.id)).toEqual(initial);
            expect(Buffer.from((await durable(s.id)).encoded_state)).toEqual(Buffer.from(before.encoded_state));
            expect((await request(s.id, crypto.randomUUID(), s.actor.client, { ...deleteProposal(created.data, ownRevision + 1), placement: B })).status).toBe(200);
        } finally { await a.close(); }
    });
}
test('peer block away/back remains a barrier after a newer own block move', async () => {
    const s = await setup('gif-peer-move'), a = connect(s.actor.client, s.id);
    try {
        await a.ready();
        const op = crypto.randomUUID(), created = await request(s.id, op, s.actor.client, createProposal(a.doc, (await upload(s)).id)), id = created.data.operation.gifId, sectionId = created.data.operation.placement.sectionId;
        const text = await otherRequest(`/api/contents/${s.id}/text-operations/${crypto.randomUUID()}`, s.actor.client, { generation: 1, action: 'create', blockId: null, placement: { sectionId, previousBlockId: id, nextBlockId: null }, expectedRevision: 2, expectedOperationId: null, expectedBodyDigest: null });
        expect(text.status).toBe(200);
        const textId = text.data.operation.blockId;
        let last = { source: { sectionId, previousBlockId: null, nextBlockId: textId }, destination: { sectionId, previousBlockId: textId, nextBlockId: null } };
        for (const [index, client] of [s.other.client, s.other.client, s.actor.client].entries()) {
            const moved = await otherRequest(`/api/contents/${s.id}/move-operations/${crypto.randomUUID()}`, client, { generation: 1, move: { blockId: id, ...last }, expectedRevision: 3 + index, expectedMoveOperationId: null });
            expect(moved.status).toBe(200);
            last = { source: last.destination, destination: last.source };
            if (index === 2) {
                const denied = await request(s.id, crypto.randomUUID(), s.actor.client, { ...inverse(created.data, op, 'remove'), placement: moved.data.operation.after, expectedOperationId: moved.data.operation.operationId });
                expect(denied.status).toBe(409);
            }
        }
    }
    finally {
        await a.close();
    }
});
test('cold exact recovery survives generation rollover and still requires current Member authority', async () => {
    const s = await setup('gif-recovery'), a = connect(s.other.client, s.id);
    let created: Awaited<ReturnType<typeof request>>, body: ReturnType<typeof createProposal>;
    const op = crypto.randomUUID();
    try {
        await a.ready();
        body = createProposal(a.doc, (await upload(s)).id);
        created = await request(s.id, op, s.other.client, body);
        expect(created.status).toBe(200);
    }
    finally {
        await a.close();
    }
    expect((await request(s.id, op, s.other.client)).data.operation).toEqual(created!.data.operation);
    expect((await request(s.id, op, s.other.client, body!)).data.recovered).toBe(true);
    const history = (await fixture.db `SELECT id::text FROM content_history WHERE content_id=${s.id} ORDER BY revision LIMIT 1`)[0].id;
    const restored = await otherRequest(`/api/contents/${s.id}/restore-operations/${crypto.randomUUID()}`, s.actor.client, { historyId: history, expectedGeneration: 1, expectedRevision: 2, confirmation: true });
    expect(restored.status).toBe(200);
    const old = await request(s.id, op, s.other.client, body!);
    expect(old.status).toBe(200);
    expect(old.data.operation).toEqual(created!.data.operation);
    expect(old.data.content.generation).toBe(2);
    expect(old.data.draft.sections[0].blocks).toEqual([]);
    expect((await request(s.id, crypto.randomUUID(), s.other.client)).status).toBe(409);
    expect((await request(s.id, crypto.randomUUID(), s.other.client, body!)).status).toBe(409);
    await fixture.db `DELETE FROM project_memberships WHERE project_id=${s.projectId} AND user_id=${s.other.userId}`;
    expect((await request(s.id, op, s.other.client)).status).toBe(404);
});
test('Gif streamed admission queues exact status and nonowner cannot disclose absence', async () => {
    const s = await setup('gif-stream'), a = connect(s.actor.client, s.id);
    let other: Awaited<ReturnType<typeof createCollaboration>> | undefined;
    try {
        await a.ready();
        const op = crypto.randomUUID(), body = createProposal(a.doc, (await upload(s)).id);
        let controller!: ReadableStreamDefaultController<Uint8Array>;
        const stream = new ReadableStream<Uint8Array>({ start(value) { controller = value; } }), entered = new Promise<void>(resolve => { admitted = resolve; });
        const post = fetch(`${server.url.origin}/api/contents/${s.id}/gif-operations/${op}`, { method: 'POST', headers: { cookie: s.actor.client.cookie, origin: fixture.origin, 'content-type': 'application/json' }, body: stream, duplex: 'half' } as RequestInit);
        await entered;
        let settled = false;
        const status = request(s.id, op, s.actor.client).then(result => { settled = true; return result; });
        await Bun.sleep(40);
        expect(settled).toBe(false);
        controller.enqueue(new TextEncoder().encode(JSON.stringify(body)));
        controller.close();
        expect((await post).status).toBe(200);
        expect((await status).data.operation.operationId).toBe(op);
        other = await createCollaboration(fixture.db, fixture.origin);
        const api = createApi(fixture.db, fixture.origin, undefined, other);
        expect((await api(new Request(`${fixture.origin}/api/contents/${s.id}/gif-operations/${crypto.randomUUID()}?generation=1`, { headers: { cookie: s.actor.client.cookie } }))).status).toBe(503);
    }
    finally {
        admitted = null;
        await other?.close();
        await a.close();
    }
});
test('fresh membership after lock wait and lifecycle pin on final disconnect', async () => {
    for (const mode of ['access', 'pin']) {
        const s = await setup(`gif-wait-${mode}`), a = connect(mode === 'access' ? s.other.client : s.actor.client, s.id);
        await a.ready();
        const body = createProposal(a.doc, (await upload(s)).id);
        let release!: () => void, notify!: () => void;
        const entered = new Promise<void>(done => { notify = done; }), released = new Promise<void>(done => { release = done; });
        const blocker = fixture.db.begin(async (tx) => {
            await tx `SELECT id FROM organizations WHERE id=${s.org} FOR UPDATE`;
            notify();
            await released;
            if (mode === 'access')
                await tx `DELETE FROM project_memberships WHERE project_id=${s.projectId} AND user_id=${s.other.userId}`;
        });
        await entered;
        const pending = request(s.id, crypto.randomUUID(), mode === 'access' ? s.other.client : s.actor.client, body);
        try {
            await waitFor(async () => (await fixture.db `SELECT count(*)::int AS n FROM pg_stat_activity WHERE wait_event_type='Lock' AND query LIKE '%FROM organizations%FOR UPDATE%'`)[0].n > 0, 'gif tenant wait');
            if (mode === 'pin')
                await a.close();
            release();
            await blocker;
            expect((await pending).status).toBe(mode === 'pin' ? 200 : 404);
            expect((await counts(s.id)).operations).toBe(mode === 'pin' ? 1 : 0);
            if (mode === 'pin') {
                const fresh = connect(s.actor.client, s.id);
                try {
                    await fresh.ready();
                    expect(canonical(fresh.doc).sections[0]!.blocks[0]!.type).toBe('gif');
                }
                finally {
                    await fresh.close();
                }
            }
        }
        finally {
            release();
            await blocker;
            await pending;
            await a.close();
        }
    }
}, 15000);
test('Gif operation parser, cold new command and expired final session refuse atomically', async () => {
    const s = await setup('gif-boundaries'), a = connect(s.actor.client, s.id);
    let body: ReturnType<typeof createProposal>;
    try {
        await a.ready();
        body = createProposal(a.doc, (await upload(s)).id);
        for (const bad of [{ ...body, unknown: true }, { ...body, gifId: createId() }, { ...body, title: 'Unsupported' }, { ...body, placement: { ...body.placement, sectionId: [body.placement.sectionId] } }])
            expect((await request(s.id, crypto.randomUUID(), s.actor.client, bad)).status).toBe(422);
        expect((await request(s.id, crypto.randomUUID(), s.actor.client, body, 1, { origin: 'https://foreign.test' })).status).toBe(403);
        let reached = false;
        await fixture.db `UPDATE sessions SET expires_at=clock_timestamp()+interval '500 milliseconds' WHERE id=${s.auth.id}`;
        await expect(commitDocumentGifOperation(fixture.db, { storageRoot, maxFileBytes: 1 }, s.auth, s.id, crypto.randomUUID(), gifProposal(s.id, body), 1, async () => { reached = true; await Bun.sleep(600); })).rejects.toBeInstanceOf(ApiError);
        expect(reached).toBe(true);
        expect(await counts(s.id)).toEqual({ history: 1, audit: 1, operations: 0 });
        await fixture.db `UPDATE sessions SET expires_at=clock_timestamp()+interval '1 day' WHERE id=${s.auth.id}`;
    }
    finally {
        await a.close();
    }
    expect((await request(s.id, crypto.randomUUID(), s.actor.client, body!)).status).toBe(503);
    expect((await request(s.id, crypto.randomUUID(), { cookie: '' })).status).toBe(401);
});
test('purge clears private linkage and scrubs receipts to actor UUID tombstones', async () => {
    const s = await setup('gif-purge'), a = connect(s.actor.client, s.id);
    let op = crypto.randomUUID();
    try {
        await a.ready();
        expect((await request(s.id, op, s.actor.client, createProposal(a.doc, (await upload(s)).id))).status).toBe(200);
    }
    finally {
        await a.close();
    }
    await fixture.db.begin(tx => purgeProjectContents(tx, s.projectId));
    const row = (await fixture.db `SELECT * FROM document_gif_operations WHERE actor_id=${s.actor.userId} AND operation_id=${op}::uuid`)[0];
    for (const key of ['project_id', 'content_id', 'generation', 'gif_id', 'action', 'placement', 'gif_digest', 'proposal_digest', 'revision', 'source_operation_id', 'initial_gif'])
        expect(row[key]).toBeNull();
});
test('live Gif receipt fields cannot bypass CHECK through SQL null and purge has distinct linkage', async () => {
    const s = await setup('gif-null-check'), a = connect(s.actor.client, s.id);
    try {
        await a.ready();
        const op = crypto.randomUUID();
        expect((await request(s.id, op, s.actor.client, createProposal(a.doc, (await upload(s)).id))).status).toBe(200);
        for (const column of ['generation', 'action', 'gif_digest', 'proposal_digest', 'revision']) {
            // Bun SQL queries are lazy: start execution before passing the promise to
            // the rejection matcher, otherwise the matcher never admits the query.
            const invalidUpdate = async () => { await fixture.db.unsafe(`UPDATE document_gif_operations SET ${column}=NULL WHERE operation_id='${op}'`); };
            await expect(invalidUpdate()).rejects.toThrow();
        }
        expect((await request(s.id, op, s.actor.client)).data.operation.operationId).toBe(op);
    }
    finally {
        await a.close();
    }
});
test('hidden GIF survives unrelated native save and mixed whole Restore with exact retained references', async () => {
    const s = await setup('gif-hidden-restore'), asset = await upload(s), a = connect(s.actor.client, s.id);
    try {
        await a.ready();
        const op = crypto.randomUUID(), created = await request(s.id, op, s.actor.client, createProposal(a.doc, asset.id));
        expect(created.status).toBe(200);
        const hidden = await request(s.id, crypto.randomUUID(), s.actor.client, inverse(created.data, op, 'remove'));
        expect(hidden.status).toBe(200);
        await waitFor(() => documentGifRecords(a.doc)[0]?.deleted === true, 'hidden before native');
        (a.doc.getMap('draft').get('summary') as Y.Text).insert(0, 'Peer explanation retained');
        await waitFor(async () => !a.provider.hasUnsyncedChanges && (await durable(s.id)).revision === 4, 'native summary committed');
        const refs = await fixture.db `SELECT reference_kind FROM media_references WHERE asset_id=${asset.id}`;
        expect(refs.filter((r: {
            reference_kind: string;
        }) => r.reference_kind === 'history')).toHaveLength(3);
        expect(refs.filter((r: {
            reference_kind: string;
        }) => r.reference_kind === 'draft')).toHaveLength(1);
        const history = (await fixture.db `SELECT id::text FROM content_history WHERE content_id=${s.id} AND revision=4`)[0].id;
        const review = await otherRequest(`/api/contents/${s.id}/history/${history}/restore-review`, s.actor.client);
        expect(review.status).toBe(200);
        expect(review.data.media).toEqual({ required: 1, available: 1, missing: [] });
        const restored = await otherRequest(`/api/contents/${s.id}/restore-operations/${crypto.randomUUID()}`, s.actor.client, { historyId: history, expectedGeneration: 1, expectedRevision: 4, confirmation: true });
        expect(restored.status).toBe(200);
        expect(restored.data.draft.summary).toBe('Peer explanation retained');
        expect(restored.data.draft.sections[0].blocks).toEqual([]);
        const saved = await durable(s.id), doc = new Y.Doc();
        try {
            Y.applyUpdate(doc, new Uint8Array(saved.encoded_state));
            expect(documentGifRecords(doc)[0]).toMatchObject({ deleted: true, gif: { assetId: asset.id } });
        }
        finally {
            doc.destroy();
        }
        const after = await fixture.db `SELECT reference_kind FROM media_references WHERE asset_id=${asset.id}`;
        expect(after.filter((r: {
            reference_kind: string;
        }) => r.reference_kind === 'history')).toHaveLength(4);
        expect(after.filter((r: {
            reference_kind: string;
        }) => r.reference_kind === 'draft')).toHaveLength(1);
        expect((await request(s.id, op, s.actor.client)).data.content.generation).toBe(2);
        expect(await readFile(await assetPath(asset.id))).toEqual(asset.bytes);
    }
    finally {
        await a.close();
    }
});
test('two own Gif moves, both Undo/Redo and insertion lifecycle retain map and peer prose', async () => {
    const s = await setup('gif-own-chain'), a = connect(s.actor.client, s.id), b = connect(s.other.client, s.id);
    try {
        await a.ready();
        await b.ready();
        const op = crypto.randomUUID(), created = await request(s.id, op, s.actor.client, createProposal(a.doc, (await upload(s)).id)), id = created.data.operation.gifId, sectionId = created.data.operation.placement.sectionId;
        const first = await otherRequest(`/api/contents/${s.id}/text-operations/${crypto.randomUUID()}`, s.actor.client, { generation: 1, action: 'create', blockId: null, placement: { sectionId, previousBlockId: id, nextBlockId: null }, expectedRevision: 2, expectedOperationId: null, expectedBodyDigest: null });
        expect(first.status).toBe(200);
        const one = first.data.operation.blockId, second = await otherRequest(`/api/contents/${s.id}/text-operations/${crypto.randomUUID()}`, s.actor.client, { generation: 1, action: 'create', blockId: null, placement: { sectionId, previousBlockId: one, nextBlockId: null }, expectedRevision: 3, expectedOperationId: null, expectedBodyDigest: null });
        expect(second.status).toBe(200);
        const two = second.data.operation.blockId;
        await waitFor(() => canonical(a.doc).sections[0]!.blocks.length === 3, 'own blocks');
        const map = (a.doc.getMap('draft').get('blocks') as Y.Map<Y.Map<unknown>>).get(id)!;
        const A = { sectionId, previousBlockId: null, nextBlockId: one }, B = { sectionId, previousBlockId: one, nextBlockId: two }, C = { sectionId, previousBlockId: two, nextBlockId: null };
        let latest: string | null = null;
        async function move(source: typeof A, destination: typeof A, revision: number | null) { const operationId = crypto.randomUUID(), result = await otherRequest(`/api/contents/${s.id}/move-operations/${operationId}`, s.actor.client, { generation: 1, move: { blockId: id, source, destination }, expectedRevision: revision, expectedMoveOperationId: revision === null ? latest : null }); expect(result.status).toBe(200); latest = operationId; return result; }
        await move(A, B, 4);
        await move(B, C, 5);
        await waitFor(() => canonical(b.doc).sections[0]!.blocks.at(-1)?.id === id, 'peer moved');
        b.doc.transact(() => (b.doc.getMap('draft').get('summary') as Y.Text).insert(0, 'Unrelated peer prose'));
        await b.ready();
        await move(C, B, null);
        await move(B, A, null);
        const removed = await request(s.id, crypto.randomUUID(), s.actor.client, { ...inverse(created.data, op, 'remove'), placement: A, expectedOperationId: latest });
        expect(removed.status).toBe(200);
        const restored = await request(s.id, crypto.randomUUID(), s.actor.client, inverse(removed.data, op, 'restore'));
        expect(restored.status).toBe(200);
        await move(A, B, null);
        const final = await move(B, C, null);
        await waitFor(() => canonical(a.doc).sections[0]!.blocks.at(-1)?.id === id, 'own redo');
        expect(final.data.draft.summary).toBe('Unrelated peer prose');
        expect((a.doc.getMap('draft').get('blocks') as Y.Map<Y.Map<unknown>>).get(id)).toBe(map);
        expect(final.data.draft.sections[0].blocks.map((block: {
            id: string;
        }) => block.id)).toEqual([one, two, id]);
    }
    finally {
        await a.close();
        await b.close();
    }
});
