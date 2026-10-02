import { mkdtemp, rm } from "node:fs/promises";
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
    storageRoot = await mkdtemp(join(tmpdir(), "ossie-divider-040-"));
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
    const response = await fetch(`${server.url.origin}/api/contents/${id}/divider-operations/${op}${body ? "" : `?generation=${generation}`}`, {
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
function createProposal(doc: Y.Doc, revision = 1) { return { generation: 1, action: 'create', dividerId: null, placement: { sectionId: canonical(doc).sections[0]!.id, previousBlockId: null, nextBlockId: null }, expectedRevision: revision, sourceOperationId: null, expectedOperationId: null }; }
function deleteProposal(saved: { operation: { dividerId: string; placement: DocumentDividerProposal['placement'] } }, revision: number) {
    return { generation: 1, action: 'delete' as const, dividerId: saved.operation.dividerId, placement: saved.operation.placement, expectedRevision: revision, sourceOperationId: null, expectedOperationId: null };
}
test('ordinary Member deletes another actor Divider and inverses the deletion', async () => {
    const s = await setup('divider-delete-member'), a = connect(s.actor.client, s.id), b = connect(s.other.client, s.id);
    try {
        await a.ready(); await b.ready();
        const creationId = crypto.randomUUID(), created = await request(s.id, creationId, s.actor.client, createProposal(a.doc));
        expect(created.status).toBe(200);
        await waitFor(() => canonical(b.doc).sections[0]!.blocks.length === 1, 'other creator fanout');
        const map = (b.doc.getMap('draft').get('blocks') as Y.Map<Y.Map<unknown>>).get(created.data.operation.dividerId)!;
        const deletionId = crypto.randomUUID(), proposal = deleteProposal(created.data, 2);
        const deleted = await request(s.id, deletionId, s.other.client, proposal);
        expect(deleted.status).toBe(200);
        expect(deleted.data.draft.sections[0].blocks).toHaveLength(0);
        expect(deleted.data.operation).toMatchObject({ action: 'delete', sourceOperationId: null, revision: 3 });
        // Creation ownership grants no authority over someone else's deletion.
        expect((await request(s.id, crypto.randomUUID(), s.actor.client, inverse(deleted.data, deletionId, 'restore'))).status).toBe(409);
        expect((await request(s.id, crypto.randomUUID(), s.actor.client, inverse(created.data, creationId, 'restore'))).status).toBe(409);
        const restored = await request(s.id, crypto.randomUUID(), s.other.client, inverse(deleted.data, deletionId, 'restore'));
        expect(restored.status).toBe(200);
        await waitFor(() => canonical(b.doc).sections[0]!.blocks.length === 1, 'deletion Undo fanout');
        expect((b.doc.getMap('draft').get('blocks') as Y.Map<Y.Map<unknown>>).get(created.data.operation.dividerId)).toBe(map);
        a.doc.transact(() => (a.doc.getMap('draft').get('summary') as Y.Text).insert(0, 'Independent peer prose'));
        await a.ready();
        const redone = await request(s.id, crypto.randomUUID(), s.other.client, inverse(restored.data, deletionId, 'remove'));
        expect(redone.status).toBe(200);
        expect(redone.data.draft.sections[0].blocks).toHaveLength(0);
        expect(redone.data.draft.summary).toBe('Independent peer prose');
        expect((await request(s.id, deletionId, s.other.client, proposal)).data.recovered).toBe(true);
        expect((await request(s.id, deletionId, s.other.client)).data.operation).toEqual(deleted.data.operation);
        expect((await request(s.id, deletionId, s.other.client, { ...proposal, expectedRevision: 3 })).status).toBe(409);
        const operations = await fixture.db `SELECT operation FROM audit_events WHERE target_id=${s.id} ORDER BY created_at,id`;
        expect(operations.map((row: { operation: string }) => row.operation)).toContain('content.draft.divider_deleted');
        expect(operations.map((row: { operation: string }) => row.operation)).toContain('content.draft.divider_deletion_undone');
        expect(operations.map((row: { operation: string }) => row.operation)).toContain('content.draft.divider_deletion_redone');
        expect(await counts(s.id)).toEqual({ history: 6, audit: 6, operations: 4 });
        const history = await otherRequest(`/api/contents/${s.id}/history?type=divider-deletion`, s.other.client);
        expect(history.status).toBe(200);
        expect(history.data.total).toBe(3);
        expect(history.data.items.map((item: { label: string }) => item.label).sort()).toEqual(['Divider deleted', 'Divider deletion redone', 'Divider deletion undone']);
    } finally { await a.close(); await b.close(); }
});
test('Member creates first payload-free Divider through durable HTTP', async () => {
    const s = await setup('divider-create'), a = connect(s.other.client, s.id);
    try {
        await a.ready();
        const op = crypto.randomUUID(), body = createProposal(a.doc), saved = await request(s.id, op, s.other.client, body);
        expect(saved.status).toBe(200);
        expect(saved.data.operation).toMatchObject({ operationId: op, action: 'create', sourceOperationId: null, generation: 1, revision: 2 });
        expect(saved.data.draft.sections[0].blocks[0]).toMatchObject({ type: 'divider' });
    }
    finally {
        await a.close();
    }
});
import { documentDividerRecords, canonicalInitialDocumentDivider, type DocumentDividerProposal } from '@ossie/shared';
import { createHash } from 'node:crypto';
import { commitDocumentDividerOperation, dividerProposal } from './document-divider-operations';
import { ApiError } from './core';
function inverse(saved: {
    operation: {
        dividerId: string;
        placement: DocumentDividerProposal['placement'];
        operationId: string;
    };
}, source: string, action: 'remove' | 'restore'): DocumentDividerProposal { return { generation: 1, action, dividerId: saved.operation.dividerId, placement: saved.operation.placement, expectedRevision: null, sourceOperationId: source, expectedOperationId: saved.operation.operationId }; }
async function counts(id: string) { return { history: (await fixture.db `SELECT id FROM content_history WHERE content_id=${id}`).length, audit: (await fixture.db `SELECT id FROM audit_events WHERE target_id=${id}`).length, operations: (await fixture.db `SELECT id FROM document_divider_operations WHERE content_id=${id}`).length }; }
async function durable(id: string) { return (await fixture.db `SELECT c.revision,c.generation,d.encoded_state FROM contents c JOIN content_drafts d ON d.content_id=c.id WHERE c.id=${id}`)[0]; }
async function raw(s: Awaited<ReturnType<typeof setup>>, actor: Session, change: (doc: Y.Doc) => void) {
    const saved = await durable(s.id), doc = new Y.Doc();
    try {
        Y.applyUpdate(doc, new Uint8Array(saved.encoded_state));
        const vector = Y.encodeStateVector(doc);
        change(doc);
        return await commitCollaborationUpdate(fixture.db, actor, s.id, saved.generation, Y.encodeStateAsUpdate(doc, vector), saved.revision);
    }
    finally {
        doc.destroy();
    }
}
async function peerAuth(s: Awaited<ReturnType<typeof setup>>) { return (await fixture.db `SELECT s.id::text,user_id::text,u.name,u.email,active_organization_id::text FROM sessions s JOIN users u ON u.id=s.user_id WHERE user_id=${s.other.userId} AND kind='portal'`)[0] as Session; }
test('Member insertion Undo/Redo retains identities, exact receipt and unrelated peer prose', async () => {
    const s = await setup('divider-history'), a = connect(s.other.client, s.id), b = connect(s.actor.client, s.id);
    try {
        await a.ready();
        await b.ready();
        const op = crypto.randomUUID(), body = createProposal(a.doc), created = await request(s.id, op, s.other.client, body);
        expect(created.status).toBe(200);
        await waitFor(() => canonical(a.doc).sections[0]!.blocks.length === 1, 'creation fanout');
        const id = created.data.operation.dividerId, blocks = a.doc.getMap('draft').get('blocks') as Y.Map<Y.Map<unknown>>, block = blocks.get(id)!;
        expect(created.data.operation.dividerDigest).toBe(createHash('sha256').update(canonicalInitialDocumentDivider(id)).digest('hex'));
        b.doc.transact(() => (b.doc.getMap('draft').get('summary') as Y.Text).insert(0, 'Peer prose'));
        await waitFor(() => !b.provider.hasUnsyncedChanges && canonical(a.doc).summary === 'Peer prose', 'peer prose');
        const removed = await request(s.id, crypto.randomUUID(), s.other.client, inverse(created.data, op, 'remove'));
        expect(removed.status).toBe(200);
        await waitFor(() => canonical(a.doc).sections[0]!.blocks.length === 0, 'hide fanout');
        const restored = await request(s.id, crypto.randomUUID(), s.other.client, inverse(removed.data, op, 'restore'));
        expect(restored.status).toBe(200);
        await waitFor(() => canonical(a.doc).sections[0]!.blocks.length === 1, 'restore fanout');
        expect(blocks.get(id)).toBe(block);
        expect(restored.data.draft.summary).toBe('Peer prose');
        expect((await request(s.id, op, s.other.client, body)).data.recovered).toBe(true);
        expect((await request(s.id, op, s.other.client)).data.operation).toEqual(created.data.operation);
        expect((await request(s.id, op, s.actor.client)).data.operation).toBeNull();
        expect((await request(s.id, op, s.other.client, { ...body, expectedRevision: 2 })).status).toBe(409);
        expect(await counts(s.id)).toEqual({ history: 5, audit: 5, operations: 3 });
    }
    finally {
        await a.close();
        await b.close();
    }
});
test('raw Divider maps, kind, lifecycle, membership and invented native fields are denied atomically', async () => {
    const s = await setup('divider-raw'), a = connect(s.actor.client, s.id);
    try {
        await a.ready();
        const op = crypto.randomUUID(), created = await request(s.id, op, s.actor.client, createProposal(a.doc)), id = created.data.operation.dividerId;
        const before = await durable(s.id), initial = await counts(s.id);
        for (const change of [
            (doc: Y.Doc) => { const blocks = doc.getMap('draft').get('blocks') as Y.Map<Y.Map<unknown>>; blocks.set(id, new Y.Map<unknown>([['id', id], ['type', 'divider'], ['deleted', false]])); },
            (doc: Y.Doc) => { const blocks = doc.getMap('draft').get('blocks') as Y.Map<Y.Map<unknown>>; blocks.get(id)!.delete('deleted'); },
            (doc: Y.Doc) => { const blocks = doc.getMap('draft').get('blocks') as Y.Map<Y.Map<unknown>>; blocks.get(id)!.set('title', new Y.Text()); },
            (doc: Y.Doc) => { const blocks = doc.getMap('draft').get('blocks') as Y.Map<Y.Map<unknown>>, newId = createId(); blocks.set(newId, new Y.Map<unknown>([['id', newId], ['type', 'divider']])); ((doc.getMap('draft').get('sections') as Y.Map<Y.Map<unknown>>).get(created.data.operation.placement.sectionId)!.get('blockOrder') as Y.Array<string>).push([newId]); }
        ])
            await expect(raw(s, s.auth, change)).rejects.toBeInstanceOf(ApiError);
        expect(await counts(s.id)).toEqual(initial);
        expect(Buffer.from((await durable(s.id)).encoded_state)).toEqual(Buffer.from(before.encoded_state));
        expect((await request(s.id, crypto.randomUUID(), s.actor.client, inverse(created.data, op, 'remove'))).status).toBe(200);
        const hidden = await durable(s.id);
        for (const change of [(block: Y.Map<unknown>) => block.delete('deleted'), (block: Y.Map<unknown>) => block.set('deleted', false), (block: Y.Map<unknown>) => block.set('body', new Y.XmlFragment())])
            await expect(raw(s, s.auth, doc => change((doc.getMap('draft').get('blocks') as Y.Map<Y.Map<unknown>>).get(id)!))).rejects.toBeInstanceOf(ApiError);
        expect(Buffer.from((await durable(s.id)).encoded_state)).toEqual(Buffer.from(hidden.encoded_state));
    }
    finally {
        await a.close();
    }
});
test('audit and final owner failure roll back bytes, history and receipts', async () => {
    const s = await setup('divider-rollback'), a = connect(s.actor.client, s.id);
    try {
        await a.ready();
        const body = dividerProposal(s.id, createProposal(a.doc)), op = crypto.randomUUID(), saved = await durable(s.id);
        let reached = false;
        await expect(commitDocumentDividerOperation(fixture.db, s.auth, s.id, op, body, 1, async () => { reached = true; throw new Error('Synthetic lease loss'); })).rejects.toThrow('Synthetic lease loss');
        expect(reached).toBe(true);
        expect(Buffer.from((await durable(s.id)).encoded_state)).toEqual(Buffer.from(saved.encoded_state));
        expect(await counts(s.id)).toEqual({ history: 1, audit: 1, operations: 0 });
        await fixture.db.unsafe(`CREATE FUNCTION reject_divider_audit() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN IF NEW.operation='content.draft.divider_created' THEN RAISE EXCEPTION 'synthetic rollback'; END IF; RETURN NEW; END $$`);
        await fixture.db.unsafe('CREATE TRIGGER reject_divider_audit BEFORE INSERT ON audit_events FOR EACH ROW EXECUTE FUNCTION reject_divider_audit()');
        try {
            expect((await request(s.id, op, s.actor.client, body)).status).toBe(503);
        }
        finally {
            await fixture.db.unsafe('DROP TRIGGER reject_divider_audit ON audit_events');
            await fixture.db.unsafe('DROP FUNCTION reject_divider_audit()');
        }
        expect(await counts(s.id)).toEqual({ history: 1, audit: 1, operations: 0 });
    }
    finally {
        await a.close();
    }
});
async function otherRequest(path: string, client: Client, body?: object) { const response = await fetch(server.url.origin + path, { method: body ? 'POST' : 'GET', headers: { cookie: client.cookie, ...(body ? { origin: fixture.origin, 'content-type': 'application/json' } : {}) }, ...(body ? { body: JSON.stringify(body) } : {}) }); return { status: response.status, data: await response.json() }; }
for (const sourceAction of ['create', 'delete'] as const) for (const peerEffect of ['lifecycle', 'move'] as const) {
    test(`${sourceAction} inverse refuses peer ${peerEffect} round trip despite a newer own move`, async () => {
        const s = await setup(`divider-delete-barrier-${sourceAction}-${peerEffect}`), a = connect(s.actor.client, s.id);
        try {
            await a.ready();
            const creationId = crypto.randomUUID(), created = await request(s.id, creationId, s.actor.client, createProposal(a.doc));
            let sourceId = creationId, source = created;
            if (sourceAction === 'delete') {
                sourceId = crypto.randomUUID();
                source = await request(s.id, sourceId, s.actor.client, deleteProposal(created.data, 2));
                expect(source.status).toBe(200);
                expect((await request(s.id, crypto.randomUUID(), s.actor.client, inverse(source.data, sourceId, 'restore'))).status).toBe(200);
            }
            const id = created.data.operation.dividerId, sectionId = created.data.operation.placement.sectionId;
            const live = await durable(s.id);
            const text = await otherRequest(`/api/contents/${s.id}/text-operations/${crypto.randomUUID()}`, s.actor.client, { generation: 1, action: 'create', blockId: null, placement: { sectionId, previousBlockId: id, nextBlockId: null }, expectedRevision: live.revision, expectedOperationId: null, expectedBodyDigest: null });
            expect(text.status).toBe(200);
            const A = { sectionId, previousBlockId: null, nextBlockId: text.data.operation.blockId }, B = { sectionId, previousBlockId: text.data.operation.blockId, nextBlockId: null };
            if (peerEffect === 'lifecycle') {
                const peerId = crypto.randomUUID(), deleted = await request(s.id, peerId, s.other.client, { ...deleteProposal(created.data, text.data.content.revision), placement: A });
                expect(deleted.status).toBe(200);
                expect((await request(s.id, crypto.randomUUID(), s.other.client, inverse(deleted.data, peerId, 'restore'))).status).toBe(200);
            } else {
                for (const [from, to] of [[A, B], [B, A]]) {
                    const revision = (await durable(s.id)).revision;
                    expect((await otherRequest(`/api/contents/${s.id}/move-operations/${crypto.randomUUID()}`, s.other.client, { generation: 1, move: { blockId: id, source: from, destination: to }, expectedRevision: revision, expectedMoveOperationId: null })).status).toBe(200);
                }
            }
            const ownId = crypto.randomUUID(), revision = (await durable(s.id)).revision;
            expect((await otherRequest(`/api/contents/${s.id}/move-operations/${ownId}`, s.actor.client, { generation: 1, move: { blockId: id, source: A, destination: B }, expectedRevision: revision, expectedMoveOperationId: null })).status).toBe(200);
            const before = await durable(s.id), initial = await counts(s.id);
            expect((await request(s.id, crypto.randomUUID(), s.actor.client, { ...inverse(source.data, sourceId, 'remove'), placement: B, expectedOperationId: ownId })).status).toBe(409);
            expect(await counts(s.id)).toEqual(initial);
            expect(Buffer.from((await durable(s.id)).encoded_state)).toEqual(Buffer.from(before.encoded_state));
            // A fresh, reviewed deletion remains permitted after the peer effect.
            expect((await request(s.id, crypto.randomUUID(), s.actor.client, { ...deleteProposal(created.data, revision + 1), placement: B })).status).toBe(200);
        } finally { await a.close(); }
    });
}
test('ordinary deletion rejects stale review, wrong gap and occupied Undo destination without writes', async () => {
    const s = await setup('divider-delete-stale'), a = connect(s.actor.client, s.id);
    try {
        await a.ready();
        const created = await request(s.id, crypto.randomUUID(), s.actor.client, createProposal(a.doc));
        const body = deleteProposal(created.data, 2), before = await durable(s.id), initial = await counts(s.id);
        for (const bad of [{ ...body, expectedRevision: 1 }, { ...body, placement: { ...body.placement, previousBlockId: createId() } }, { ...body, sourceOperationId: crypto.randomUUID() }])
            expect((await request(s.id, crypto.randomUUID(), s.other.client, bad)).status).toBe(bad.sourceOperationId ? 422 : 409);
        expect(await counts(s.id)).toEqual(initial);
        expect(Buffer.from((await durable(s.id)).encoded_state)).toEqual(Buffer.from(before.encoded_state));
        const op = crypto.randomUUID(), deleted = await request(s.id, op, s.other.client, body);
        expect(deleted.status).toBe(200);
        const replacement = await request(s.id, crypto.randomUUID(), s.actor.client, { ...createProposal(a.doc, 3), placement: body.placement });
        expect(replacement.status).toBe(200);
        const occupied = await durable(s.id), count = await counts(s.id);
        expect((await request(s.id, crypto.randomUUID(), s.other.client, inverse(deleted.data, op, 'restore'))).status).toBe(409);
        expect(await counts(s.id)).toEqual(count);
        expect(Buffer.from((await durable(s.id)).encoded_state)).toEqual(Buffer.from(occupied.encoded_state));
    } finally { await a.close(); }
});
test('insertion history cannot restore a newer own ordinary deletion before deletion Undo', async () => {
    const s = await setup('divider-delete-orientation'), a = connect(s.actor.client, s.id);
    try {
        await a.ready();
        const createId = crypto.randomUUID(), created = await request(s.id, createId, s.actor.client, createProposal(a.doc));
        const deleteId = crypto.randomUUID(), deleted = await request(s.id, deleteId, s.actor.client, deleteProposal(created.data, 2));
        expect(deleted.status).toBe(200);
        const before = await counts(s.id);
        expect((await request(s.id, crypto.randomUUID(), s.actor.client, inverse(deleted.data, createId, 'restore'))).status).toBe(409);
        expect(await counts(s.id)).toEqual(before);
        const restored = await request(s.id, crypto.randomUUID(), s.actor.client, inverse(deleted.data, deleteId, 'restore'));
        expect(restored.status).toBe(200);
        const insertionUndo = await request(s.id, crypto.randomUUID(), s.actor.client, inverse(restored.data, createId, 'remove'));
        expect(insertionUndo.status).toBe(200);
        expect((await request(s.id, crypto.randomUUID(), s.actor.client, inverse(insertionUndo.data, createId, 'restore'))).status).toBe(200);
    } finally { await a.close(); }
});
test('ordinary deletion exact receipts recover cold and after Restore but require current authority', async () => {
    const s = await setup('divider-delete-recovery'), a = connect(s.actor.client, s.id), op = crypto.randomUUID();
    let body!: ReturnType<typeof deleteProposal>, deleted!: Awaited<ReturnType<typeof request>>;
    try {
        await a.ready();
        const created = await request(s.id, crypto.randomUUID(), s.actor.client, createProposal(a.doc));
        body = deleteProposal(created.data, 2);
        deleted = await request(s.id, op, s.other.client, body);
        expect(deleted.status).toBe(200);
    } finally { await a.close(); }
    expect((await request(s.id, op, s.other.client, body)).data.recovered).toBe(true);
    const history = (await fixture.db `SELECT id::text FROM content_history WHERE content_id=${s.id} AND revision=2`)[0].id;
    expect((await otherRequest(`/api/contents/${s.id}/restore-operations/${crypto.randomUUID()}`, s.actor.client, { historyId: history, expectedGeneration: 1, expectedRevision: 3, confirmation: true })).status).toBe(200);
    const recovered = await request(s.id, op, s.other.client, body);
    expect(recovered.status).toBe(200);
    expect(recovered.data.operation).toEqual(deleted.data.operation);
    expect(recovered.data.content.generation).toBe(2);
    expect(recovered.data.draft.sections[0].blocks).toHaveLength(1);
    expect((await request(s.id, op, s.other.client)).data.operation).toEqual(deleted.data.operation);
    await fixture.db `DELETE FROM project_memberships WHERE project_id=${s.projectId} AND user_id=${s.other.userId}`;
    expect((await request(s.id, op, s.other.client)).status).toBe(404);
});
test('ordinary deletion final lease and audit failures roll back and successful deletion purges strictly', async () => {
    const s = await setup('divider-delete-rollback'), a = connect(s.actor.client, s.id);
    try {
        await a.ready();
        const created = await request(s.id, crypto.randomUUID(), s.actor.client, createProposal(a.doc));
        const body = dividerProposal(s.id, deleteProposal(created.data, 2)), initial = await counts(s.id), before = await durable(s.id);
        let reached = false;
        await expect(commitDocumentDividerOperation(fixture.db, s.auth, s.id, crypto.randomUUID(), body, 2, async () => { reached = true; throw new Error('Synthetic deletion lease loss'); })).rejects.toThrow('Synthetic deletion lease loss');
        expect(reached).toBe(true);
        await fixture.db.unsafe(`CREATE FUNCTION reject_delete_audit() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN IF NEW.operation='content.draft.divider_deleted' THEN RAISE EXCEPTION 'synthetic rollback'; END IF; RETURN NEW; END $$`);
        await fixture.db.unsafe('CREATE TRIGGER reject_delete_audit BEFORE INSERT ON audit_events FOR EACH ROW EXECUTE FUNCTION reject_delete_audit()');
        try { expect((await request(s.id, crypto.randomUUID(), s.actor.client, body)).status).toBe(503); }
        finally {
            await fixture.db.unsafe('DROP TRIGGER reject_delete_audit ON audit_events');
            await fixture.db.unsafe('DROP FUNCTION reject_delete_audit()');
        }
        expect(await counts(s.id)).toEqual(initial);
        expect(Buffer.from((await durable(s.id)).encoded_state)).toEqual(Buffer.from(before.encoded_state));
        const op = crypto.randomUUID();
        expect((await request(s.id, op, s.actor.client, body)).status).toBe(200);
        await a.close();
        await fixture.db.begin(tx => purgeProjectContents(tx, s.projectId));
        const tombstone = (await fixture.db `SELECT * FROM document_divider_operations WHERE operation_id=${op}::uuid`)[0];
        expect(tombstone.actor_id).toBe(s.actor.userId);
        for (const field of ['content_id', 'project_id', 'generation', 'divider_id', 'action', 'placement', 'divider_digest', 'proposal_digest', 'revision', 'source_operation_id']) expect(tombstone[field]).toBeNull();
    } finally { if (!a.doc.isDestroyed) await a.close(); }
});
test('peer block away/back remains a barrier after a newer own block move', async () => {
    const s = await setup('divider-peer-move'), a = connect(s.actor.client, s.id);
    try {
        await a.ready();
        const op = crypto.randomUUID(), created = await request(s.id, op, s.actor.client, createProposal(a.doc)), id = created.data.operation.dividerId, sectionId = created.data.operation.placement.sectionId;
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
    const s = await setup('divider-recovery'), a = connect(s.other.client, s.id);
    let created: Awaited<ReturnType<typeof request>>, body: ReturnType<typeof createProposal>;
    const op = crypto.randomUUID();
    try {
        await a.ready();
        body = createProposal(a.doc);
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
test('Divider streamed admission queues exact status and nonowner cannot disclose absence', async () => {
    const s = await setup('divider-stream'), a = connect(s.actor.client, s.id);
    let other: Awaited<ReturnType<typeof createCollaboration>> | undefined;
    try {
        await a.ready();
        const op = crypto.randomUUID(), body = createProposal(a.doc);
        let controller!: ReadableStreamDefaultController<Uint8Array>;
        const stream = new ReadableStream<Uint8Array>({ start(value) { controller = value; } }), entered = new Promise<void>(resolve => { admitted = resolve; });
        const post = fetch(`${server.url.origin}/api/contents/${s.id}/divider-operations/${op}`, { method: 'POST', headers: { cookie: s.actor.client.cookie, origin: fixture.origin, 'content-type': 'application/json' }, body: stream, duplex: 'half' } as RequestInit);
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
        expect((await api(new Request(`${fixture.origin}/api/contents/${s.id}/divider-operations/${crypto.randomUUID()}?generation=1`, { headers: { cookie: s.actor.client.cookie } }))).status).toBe(503);
    }
    finally {
        admitted = null;
        await other?.close();
        await a.close();
    }
});
test('fresh membership after lock wait and lifecycle pin on final disconnect', async () => {
    for (const mode of ['access', 'pin']) {
        const s = await setup(`divider-wait-${mode}`), a = connect(mode === 'access' ? s.other.client : s.actor.client, s.id);
        await a.ready();
        const body = createProposal(a.doc);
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
            await waitFor(async () => (await fixture.db `SELECT count(*)::int AS n FROM pg_stat_activity WHERE wait_event_type='Lock' AND query LIKE '%FROM organizations%FOR UPDATE%'`)[0].n > 0, 'divider tenant wait');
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
                    expect(canonical(fresh.doc).sections[0]!.blocks[0]!.type).toBe('divider');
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
test('Divider operation parser, cold new command and expired final session refuse atomically', async () => {
    const s = await setup('divider-boundaries'), a = connect(s.actor.client, s.id);
    let body: ReturnType<typeof createProposal>;
    try {
        await a.ready();
        body = createProposal(a.doc);
        for (const bad of [{ ...body, unknown: true }, { ...body, dividerId: createId() }, { ...body, title: 'Unsupported' }, { ...body, placement: { ...body.placement, sectionId: [body.placement.sectionId] } }])
            expect((await request(s.id, crypto.randomUUID(), s.actor.client, bad)).status).toBe(422);
        expect((await request(s.id, crypto.randomUUID(), s.actor.client, body, 1, { origin: 'https://foreign.test' })).status).toBe(403);
        let reached = false;
        await fixture.db `UPDATE sessions SET expires_at=clock_timestamp()+interval '500 milliseconds' WHERE id=${s.auth.id}`;
        await expect(commitDocumentDividerOperation(fixture.db, s.auth, s.id, crypto.randomUUID(), dividerProposal(s.id, body), 1, async () => { reached = true; await Bun.sleep(600); })).rejects.toBeInstanceOf(ApiError);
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
    const s = await setup('divider-purge'), a = connect(s.actor.client, s.id);
    let op = crypto.randomUUID();
    try {
        await a.ready();
        expect((await request(s.id, op, s.actor.client, createProposal(a.doc))).status).toBe(200);
    }
    finally {
        await a.close();
    }
    await fixture.db.begin(tx => purgeProjectContents(tx, s.projectId));
    const row = (await fixture.db `SELECT * FROM document_divider_operations WHERE actor_id=${s.actor.userId} AND operation_id=${op}::uuid`)[0];
    for (const key of ['project_id', 'content_id', 'generation', 'divider_id', 'action', 'placement', 'divider_digest', 'proposal_digest', 'revision', 'source_operation_id'])
        expect(row[key]).toBeNull();
});
test('live Divider receipt fields cannot bypass CHECK through SQL null and purge has distinct linkage', async () => {
    const s = await setup('divider-null-check'), a = connect(s.actor.client, s.id);
    try {
        await a.ready();
        const op = crypto.randomUUID();
        expect((await request(s.id, op, s.actor.client, createProposal(a.doc))).status).toBe(200);
        for (const column of ['generation', 'action', 'divider_digest', 'proposal_digest', 'revision']) {
            // Bun SQL queries are lazy: start execution before passing the promise to
            // the rejection matcher, otherwise the matcher never admits the query.
            const invalidUpdate = async () => { await fixture.db.unsafe(`UPDATE document_divider_operations SET ${column}=NULL WHERE operation_id='${op}'`); };
            await expect(invalidUpdate()).rejects.toThrow();
        }
        expect((await request(s.id, op, s.actor.client)).data.operation.operationId).toBe(op);
    }
    finally {
        await a.close();
    }
});
test('payload-free Divider Restore preserves Header and body-bearing kinds without media references', async () => {
    const s = await setup('divider-mixed-restore'), a = connect(s.actor.client, s.id);
    try {
        await a.ready();
        const created = await request(s.id, crypto.randomUUID(), s.actor.client, createProposal(a.doc)), dividerId = created.data.operation.dividerId, sectionId = created.data.operation.placement.sectionId;
        const header = await otherRequest(`/api/contents/${s.id}/header-operations/${crypto.randomUUID()}`, s.actor.client, { generation: 1, action: 'create', headerId: null, title: 'Sources', placement: { sectionId, previousBlockId: dividerId, nextBlockId: null }, expectedRevision: 2, sourceOperationId: null, expectedOperationId: null });
        expect(header.status).toBe(200);
        const step = await otherRequest(`/api/contents/${s.id}/step-operations/${crypto.randomUUID()}`, s.actor.client, { generation: 1, action: 'create', stepId: null, title: 'Step', placement: { sectionId, previousBlockId: header.data.operation.headerId, nextBlockId: null }, expectedRevision: 3, sourceOperationId: null, expectedOperationId: null });
        expect(step.status).toBe(200);
        const tip = await otherRequest(`/api/contents/${s.id}/callout-operations/${crypto.randomUUID()}`, s.actor.client, { generation: 1, action: 'create', blockId: null, calloutType: 'tip', placement: { sectionId, previousBlockId: step.data.operation.stepId, nextBlockId: null }, expectedRevision: 4, sourceOperationId: null, expectedOperationId: null });
        expect(tip.status).toBe(200);
        await waitFor(() => canonical(a.doc).sections[0]!.blocks.length === 4, 'mixed semantic blocks');
        insertDocumentText(a.doc, { sectionId, beforeBlockId: null }, {});
        await a.ready();
        const initial = canonical(a.doc), saved = await durable(s.id), history = (await fixture.db `SELECT id::text FROM content_history WHERE content_id=${s.id} AND revision=${saved.revision}`)[0].id;
        expect(initial.sections[0]!.blocks.map(block => block.type)).toEqual(['divider', 'header', 'step', 'tip', 'text']);
        const title = a.doc.getMap('draft').get('summary') as Y.Text;
        a.doc.transact(() => title.insert(0, 'Changed '));
        await a.ready();
        const live = await durable(s.id), restored = await otherRequest(`/api/contents/${s.id}/restore-operations/${crypto.randomUUID()}`, s.actor.client, { historyId: history, expectedGeneration: 1, expectedRevision: live.revision, confirmation: true });
        expect(restored.status).toBe(200);
        expect(restored.data.draft).toEqual(initial);
        expect((await fixture.db `SELECT asset_id FROM media_references WHERE project_id=${s.projectId}`).length).toBe(0);
    }
    finally {
        await a.close();
    }
});
test('two own Divider moves, both Undo/Redo and insertion lifecycle retain map and peer prose', async () => {
    const s = await setup('divider-own-chain'), a = connect(s.actor.client, s.id), b = connect(s.other.client, s.id);
    try {
        await a.ready();
        await b.ready();
        const op = crypto.randomUUID(), created = await request(s.id, op, s.actor.client, createProposal(a.doc)), id = created.data.operation.dividerId, sectionId = created.data.operation.placement.sectionId;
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
