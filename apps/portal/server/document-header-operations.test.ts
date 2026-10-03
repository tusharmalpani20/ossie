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
    storageRoot = await mkdtemp(join(tmpdir(), "ossie-header-039-"));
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
    const response = await fetch(`${server.url.origin}/api/contents/${id}/header-operations/${op}${body ? "" : `?generation=${generation}`}`, {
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
function createProposal(doc: Y.Doc, revision = 1) { return { generation: 1, action: 'create', headerId: null, title: ' New Header ', placement: { sectionId: canonical(doc).sections[0]!.id, previousBlockId: null, nextBlockId: null }, expectedRevision: revision, sourceOperationId: null, expectedOperationId: null }; }
test('Member creates first named screenshot-less Header through durable HTTP', async () => {
    const s = await setup('header-create'), a = connect(s.other.client, s.id);
    try {
        await a.ready();
        const op = crypto.randomUUID(), body = createProposal(a.doc), saved = await request(s.id, op, s.other.client, body);
        expect(saved.status).toBe(200);
        expect(saved.data.operation).toMatchObject({ operationId: op, action: 'create', sourceOperationId: null, generation: 1, revision: 2 });
        expect(saved.data.draft.sections[0].blocks[0]).toMatchObject({ type: 'header', title: 'New Header' });
    }
    finally {
        await a.close();
    }
});
import { documentHeaderRecords, canonicalInitialDocumentHeader, type DocumentHeaderProposal } from '@ossie/shared';
import { createHash } from 'node:crypto';
import { commitDocumentHeaderOperation, headerProposal } from './document-header-operations';
import { ApiError } from './core';
function inverse(saved: {
    operation: {
        headerId: string;
        placement: DocumentHeaderProposal['placement'];
        operationId: string;
    };
}, source: string, action: 'remove' | 'restore'): DocumentHeaderProposal { return { generation: 1, action, headerId: saved.operation.headerId, title: null, placement: saved.operation.placement, expectedRevision: null, sourceOperationId: source, expectedOperationId: saved.operation.operationId }; }
async function counts(id: string) { return { history: (await fixture.db `SELECT id FROM content_history WHERE content_id=${id}`).length, audit: (await fixture.db `SELECT id FROM audit_events WHERE target_id=${id}`).length, operations: (await fixture.db `SELECT id FROM document_header_operations WHERE content_id=${id}`).length }; }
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
function deleteProposal(saved: { operation: { headerId: string; placement: DocumentHeaderProposal['placement'] } }, revision: number): DocumentHeaderProposal {
    return { generation: 1, action: 'delete', headerId: saved.operation.headerId, title: null, placement: saved.operation.placement, expectedRevision: revision, sourceOperationId: null, expectedOperationId: null };
}
test('ordinary Member deletes a peer-edited exact whitespace Header and retains native title history', async () => {
    const s = await setup('header-delete-whitespace'), a = connect(s.actor.client, s.id), b = connect(s.other.client, s.id);
    let undo: Y.UndoManager | undefined;
    try {
        await a.ready(); await b.ready();
        const created = await request(s.id, crypto.randomUUID(), s.actor.client, createProposal(a.doc));
        expect(created.status).toBe(200);
        const id = created.data.operation.headerId;
        await waitFor(() => documentHeaderRecords(b.doc).length === 1, 'Header peer fanout');
        const block = (b.doc.getMap('draft').get('blocks') as Y.Map<Y.Map<unknown>>).get(id)!, title = block.get('title') as Y.Text, origin = {};
        undo = new Y.UndoManager(title, { trackedOrigins: new Set([origin]) });
        b.doc.transact(() => { title.delete(0, title.length); title.insert(0, '  Peer References  '); }, origin);
        await b.ready();
        await waitFor(async () => (await durable(s.id)).revision === 3, 'native title saved');
        const op = crypto.randomUUID(), body = deleteProposal(created.data, 3), deleted = await request(s.id, op, s.other.client, body);
        expect(deleted.status).toBe(200);
        const expected = { id, type: 'header' as const, title: '  Peer References  ' };
        expect(deleted.data.operation.headerDigest).toBe(createHash('sha256').update(JSON.stringify(expected)).digest('hex'));
        const original = (await fixture.db `SELECT initial_header,causal_anchor::text FROM document_header_operations WHERE operation_id=${op}::uuid`)[0];
        expect(original.initial_header).toEqual(expected);
        const watermark = (await fixture.db `SELECT sequence::text FROM document_header_watermarks WHERE content_id=${s.id} AND header_id=${id} AND actor_id=${s.other.userId}`)[0];
        expect(original.causal_anchor).toBe(watermark.sequence);
        expect((await request(s.id, crypto.randomUUID(), s.actor.client, inverse(deleted.data, op, 'restore'))).status).toBe(409);
        const restored = await request(s.id, crypto.randomUUID(), s.other.client, inverse(deleted.data, op, 'restore'));
        expect(restored.status).toBe(200);
        await waitFor(() => documentHeaderRecords(b.doc)[0]?.deleted === false, 'deletion Undo fanout');
        expect(documentHeaderRecords(b.doc)[0]!.header).toEqual(expected);
        expect((b.doc.getMap('draft').get('blocks') as Y.Map<Y.Map<unknown>>).get(id)).toBe(block);
        expect(block.get('title')).toBe(title);
        undo.undo(); await b.ready();
        expect(title.toString()).toBe('New Header');
        expect((await request(s.id, crypto.randomUUID(), s.other.client, inverse(restored.data, op, 'remove'))).status).toBe(409);
        undo.redo(); await b.ready();
        expect(title.toString()).toBe('  Peer References  ');
        a.doc.transact(() => (a.doc.getMap('draft').get('summary') as Y.Text).insert(0, 'Peer Summary retained'));
        await a.ready();
        const redone = await request(s.id, crypto.randomUUID(), s.other.client, inverse(restored.data, op, 'remove'));
        expect(redone.status).toBe(200);
        expect(redone.data.draft.summary).toBe('Peer Summary retained');
        const count = await counts(s.id);
        expect((await request(s.id, op, s.other.client, body)).data.recovered).toBe(true);
        expect((await request(s.id, op, s.other.client)).data.operation).toEqual(deleted.data.operation);
        expect((await request(s.id, op, s.other.client, { ...body, expectedRevision: 4 })).status).toBe(409);
        expect(await counts(s.id)).toEqual(count);
    } finally { undo?.destroy(); await a.close(); await b.close(); }
});
test('Member insertion Undo/Redo retains identities, exact receipt and unrelated peer prose', async () => {
    const s = await setup('header-history'), a = connect(s.other.client, s.id), b = connect(s.actor.client, s.id);
    try {
        await a.ready();
        await b.ready();
        const op = crypto.randomUUID(), body = createProposal(a.doc), created = await request(s.id, op, s.other.client, body);
        expect(created.status).toBe(200);
        await waitFor(() => canonical(a.doc).sections[0]!.blocks.length === 1, 'creation fanout');
        const id = created.data.operation.headerId, blocks = a.doc.getMap('draft').get('blocks') as Y.Map<Y.Map<unknown>>, block = blocks.get(id)!, parts = ['title'].map(k => block.get(k));
        const title = block.get('title') as Y.Text, nativeOrigin = {}, undo = new Y.UndoManager(title, { trackedOrigins: new Set([nativeOrigin]) });
        a.doc.transact(() => { title.delete(0, title.length); title.insert(0, 'Edited Header'); }, nativeOrigin);
        await a.ready();
        undo.undo();
        await a.ready();
        expect(title.toString()).toBe('New Header');
        expect(created.data.operation.headerDigest).toBe(createHash('sha256').update(canonicalInitialDocumentHeader(id, 'New Header')).digest('hex'));
        b.doc.transact(() => (b.doc.getMap('draft').get('summary') as Y.Text).insert(0, 'Peer prose'));
        await waitFor(() => !b.provider.hasUnsyncedChanges && canonical(a.doc).summary === 'Peer prose', 'peer prose');
        const removed = await request(s.id, crypto.randomUUID(), s.other.client, inverse(created.data, op, 'remove'));
        expect(removed.status).toBe(200);
        await waitFor(() => canonical(a.doc).sections[0]!.blocks.length === 0, 'hide fanout');
        const restored = await request(s.id, crypto.randomUUID(), s.other.client, inverse(removed.data, op, 'restore'));
        expect(restored.status).toBe(200);
        await waitFor(() => canonical(a.doc).sections[0]!.blocks.length === 1, 'restore fanout');
        expect(blocks.get(id)).toBe(block);
        expect(['title'].map(k => block.get(k))).toEqual(parts);
        expect(restored.data.draft.summary).toBe('Peer prose');
        undo.redo();
        await a.ready();
        expect(title.toString()).toBe('Edited Header');
        undo.destroy();
        expect((await request(s.id, op, s.other.client, body)).data.recovered).toBe(true);
        expect((await request(s.id, op, s.other.client)).data.operation).toEqual(created.data.operation);
        expect((await request(s.id, op, s.actor.client)).data.operation).toBeNull();
        expect((await request(s.id, op, s.other.client, { ...body, title: 'Different' })).status).toBe(409);
        expect(await counts(s.id)).toEqual({ history: 8, audit: 8, operations: 3 });
    }
    finally {
        await a.close();
        await b.close();
    }
});
test.each(['title'] as const)('foreign canonical-equal %s ownership rewrites block insertion without audit/revision', async (field) => {
    const s = await setup(`header-causal-${field}`), a = connect(s.actor.client, s.id);
    try {
        await a.ready();
        const op = crypto.randomUUID(), created = await request(s.id, op, s.actor.client, createProposal(a.doc));
        expect(created.status).toBe(200);
        const id = created.data.operation.headerId, auth = await peerAuth(s), initial = await durable(s.id), beforeCounts = await counts(s.id);
        await raw(s, auth, doc => {
            const block = (doc.getMap('draft').get('blocks') as Y.Map<Y.Map<unknown>>).get(id)!;
            const text = block.get('title') as Y.Text, value = text.toString();
            text.delete(0, text.length);
            text.insert(0, value);
        });
        expect((await durable(s.id)).revision).toBe(initial.revision);
        expect(await counts(s.id)).toEqual(beforeCounts);
        expect((await fixture.db `SELECT id FROM document_header_watermarks WHERE content_id=${s.id} AND header_id=${id} AND actor_id=${s.other.userId}`).length).toBe(1);
        expect((await request(s.id, crypto.randomUUID(), s.actor.client, inverse(created.data, op, 'remove'))).status).toBe(409);
    }
    finally {
        await a.close();
    }
});
test('own native roundtrip and harmless peer temporary edits preserve insertion inverse', async () => {
    const s = await setup('header-own-native'), a = connect(s.actor.client, s.id);
    try {
        await a.ready();
        const op = crypto.randomUUID(), created = await request(s.id, op, s.actor.client, createProposal(a.doc)), id = created.data.operation.headerId;
        await raw(s, s.auth, doc => { const text = ((doc.getMap('draft').get('blocks') as Y.Map<Y.Map<unknown>>).get(id)!.get('title') as Y.Text); text.delete(0, text.length); text.insert(0, 'New Header'); });
        await raw(s, await peerAuth(s), doc => { const text = ((doc.getMap('draft').get('blocks') as Y.Map<Y.Map<unknown>>).get(id)!.get('title') as Y.Text); text.insert(0, 'temp'); text.delete(0, 4); });
        expect((await fixture.db `SELECT id FROM document_header_watermarks WHERE content_id=${s.id} AND actor_id=${s.other.userId}`).length).toBe(0);
        expect((await request(s.id, crypto.randomUUID(), s.actor.client, inverse(created.data, op, 'remove'))).status).toBe(200);
    }
    finally {
        await a.close();
    }
});
test('hidden raw records, flag removal and canonical-equal container replacement are denied atomically', async () => {
    const s = await setup('header-raw'), a = connect(s.actor.client, s.id);
    try {
        await a.ready();
        const op = crypto.randomUUID(), created = await request(s.id, op, s.actor.client, createProposal(a.doc)), id = created.data.operation.headerId;
        expect((await request(s.id, crypto.randomUUID(), s.actor.client, inverse(created.data, op, 'remove'))).status).toBe(200);
        const saved = await durable(s.id), before = await counts(s.id);
        for (const mutation of [(block: Y.Map<unknown>) => block.delete('deleted'), (block: Y.Map<unknown>) => block.set('deleted', false), (block: Y.Map<unknown>) => (block.get('title') as Y.Text).insert(0, 'Hidden'), (block: Y.Map<unknown>) => { const title = block.get('title') as Y.Text; title.delete(0, title.length); title.insert(0, 'New Header'); }, (block: Y.Map<unknown>) => { const title = new Y.Text(); title.insert(0, 'New Header'); block.set('title', title); }])
            await expect(raw(s, s.auth, doc => mutation((doc.getMap('draft').get('blocks') as Y.Map<Y.Map<unknown>>).get(id)!))).rejects.toBeInstanceOf(ApiError);
        expect(await counts(s.id)).toEqual(before);
        expect(Buffer.from((await durable(s.id)).encoded_state)).toEqual(Buffer.from(saved.encoded_state));
    }
    finally {
        await a.close();
    }
});
test('audit and final owner failure roll back bytes, receipts and causal metadata', async () => {
    const s = await setup('header-rollback'), a = connect(s.actor.client, s.id);
    try {
        await a.ready();
        const body = headerProposal(s.id, createProposal(a.doc)), op = crypto.randomUUID(), saved = await durable(s.id);
        let reached = false;
        await expect(commitDocumentHeaderOperation(fixture.db, s.auth, s.id, op, body, 1, async () => { reached = true; throw new Error('Synthetic lease loss'); })).rejects.toThrow('Synthetic lease loss');
        expect(reached).toBe(true);
        expect(Buffer.from((await durable(s.id)).encoded_state)).toEqual(Buffer.from(saved.encoded_state));
        expect(await counts(s.id)).toEqual({ history: 1, audit: 1, operations: 0 });
        expect((await fixture.db `SELECT id FROM document_header_watermarks WHERE content_id=${s.id}`).length).toBe(0);
        await fixture.db.unsafe(`CREATE FUNCTION reject_header_audit() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN IF NEW.operation='content.draft.header_created' THEN RAISE EXCEPTION 'synthetic rollback'; END IF; RETURN NEW; END $$`);
        await fixture.db.unsafe('CREATE TRIGGER reject_header_audit BEFORE INSERT ON audit_events FOR EACH ROW EXECUTE FUNCTION reject_header_audit()');
        try {
            expect((await request(s.id, op, s.actor.client, body)).status).toBe(503);
        }
        finally {
            await fixture.db.unsafe('DROP TRIGGER reject_header_audit ON audit_events');
            await fixture.db.unsafe('DROP FUNCTION reject_header_audit()');
        }
        expect(await counts(s.id)).toEqual({ history: 1, audit: 1, operations: 0 });
    }
    finally {
        await a.close();
    }
});
async function otherRequest(path: string, client: Client, body?: object) { const response = await fetch(server.url.origin + path, { method: body ? 'POST' : 'GET', headers: { cookie: client.cookie, ...(body ? { origin: fixture.origin, 'content-type': 'application/json' } : {}) }, ...(body ? { body: JSON.stringify(body) } : {}) }); return { status: response.status, data: await response.json() }; }
test.each(['prior-peer', 'equal-rewrite', 'peer-undo', 'harmless'] as const)('Header deletion keeps an immutable native causal anchor across %s', async mode => {
    const s = await setup(`header-delete-causal-${mode}`), a = connect(s.actor.client, s.id), b = connect(s.other.client, s.id);
    let undo: Y.UndoManager | undefined;
    try {
        await a.ready(); await b.ready();
        const created = await request(s.id, crypto.randomUUID(), s.actor.client, createProposal(a.doc)), id = created.data.operation.headerId;
        await waitFor(() => documentHeaderRecords(b.doc).length === 1, 'native target fanout');
        const peerTitle = (b.doc.getMap('draft').get('blocks') as Y.Map<Y.Map<unknown>>).get(id)!.get('title') as Y.Text;
        if (mode === 'prior-peer') {
            b.doc.transact(() => { peerTitle.delete(0, peerTitle.length); peerTitle.insert(0, '  Prior peer title  '); });
            await b.ready();
        }
        const op = crypto.randomUUID(), deleted = await request(s.id, op, s.actor.client, deleteProposal(created.data, (await durable(s.id)).revision));
        expect(deleted.status).toBe(200);
        const original = (await fixture.db `SELECT causal_anchor::text,initial_header FROM document_header_operations WHERE operation_id=${op}::uuid`)[0];
        const restored = await request(s.id, crypto.randomUUID(), s.actor.client, inverse(deleted.data, op, 'restore'));
        expect(restored.status).toBe(200);
        await waitFor(() => documentHeaderRecords(b.doc)[0]?.deleted === false, 'restored native target');
        const savedTitle = original.initial_header.title as string, before = await counts(s.id), savedRevision = (await durable(s.id)).revision;
        if (mode === 'peer-undo') {
            const origin = {};
            undo = new Y.UndoManager(peerTitle, { trackedOrigins: new Set([origin]) });
            b.doc.transact(() => { peerTitle.delete(0, peerTitle.length); peerTitle.insert(0, 'Foreign changed title'); }, origin);
            await b.ready();
            undo.undo(); await b.ready();
        } else if (mode === 'equal-rewrite') {
            b.doc.transact(() => { peerTitle.delete(0, peerTitle.length); peerTitle.insert(0, savedTitle); });
            await b.ready();
        } else if (mode === 'harmless') {
            b.doc.transact(() => { peerTitle.insert(0, 'temp'); peerTitle.delete(0, 4); });
            await b.ready();
        }
        await waitFor(() => Buffer.from(Y.encodeStateVector(a.doc)).equals(Buffer.from(Y.encodeStateVector(b.doc))), 'native effect convergence');
        const own = (a.doc.getMap('draft').get('blocks') as Y.Map<Y.Map<unknown>>).get(id)!.get('title') as Y.Text;
        // A later own equal rewrite must not erase the original foreign barrier.
        a.doc.transact(() => { own.delete(0, own.length); own.insert(0, savedTitle); });
        await a.ready();
        expect((await fixture.db `SELECT causal_anchor::text FROM document_header_operations WHERE operation_id=${op}::uuid`)[0].causal_anchor).toBe(original.causal_anchor);
        if (mode !== 'peer-undo') {
            expect((await durable(s.id)).revision).toBe(savedRevision);
            expect(await counts(s.id)).toEqual(before);
        }
        const result = await request(s.id, crypto.randomUUID(), s.actor.client, inverse(restored.data, op, 'remove'));
        expect(result.status).toBe(mode === 'equal-rewrite' || mode === 'peer-undo' ? 409 : 200);
    } finally { undo?.destroy(); await a.close(); await b.close(); }
});
test('ordinary Header deletion rejects stale/native review and unavailable restoration gap', async () => {
    const s = await setup('header-delete-stale'), a = connect(s.actor.client, s.id), b = connect(s.other.client, s.id);
    try {
        await a.ready(); await b.ready();
        const created = await request(s.id, crypto.randomUUID(), s.actor.client, createProposal(a.doc)), body = deleteProposal(created.data, 2);
        await waitFor(() => documentHeaderRecords(b.doc).length === 1, 'stale target fanout');
        const title = (b.doc.getMap('draft').get('blocks') as Y.Map<Y.Map<unknown>>).get(created.data.operation.headerId)!.get('title') as Y.Text;
        b.doc.transact(() => { title.insert(title.length, ' changed'); }); await b.ready();
        const before = await durable(s.id), initial = await counts(s.id);
        for (const [bad, status] of [[body, 409], [{ ...body, expectedRevision: 3, placement: { ...body.placement, previousBlockId: createId() } }, 409], [{ ...body, expectedRevision: 3, title: 'replace' }, 422]] as const)
            expect((await request(s.id, crypto.randomUUID(), s.other.client, bad)).status).toBe(status);
        expect(await counts(s.id)).toEqual(initial);
        expect(Buffer.from((await durable(s.id)).encoded_state)).toEqual(Buffer.from(before.encoded_state));
        const op = crypto.randomUUID(), deleted = await request(s.id, op, s.other.client, { ...body, expectedRevision: 3 });
        expect(deleted.status).toBe(200);
        expect((await request(s.id, crypto.randomUUID(), s.actor.client, { ...createProposal(a.doc, 4), placement: body.placement })).status).toBe(200);
        const occupied = await counts(s.id);
        expect((await request(s.id, crypto.randomUUID(), s.other.client, inverse(deleted.data, op, 'restore'))).status).toBe(409);
        expect(await counts(s.id)).toEqual(occupied);
    } finally { await a.close(); await b.close(); }
});
test('Header insertion cannot restore a later own deletion before deletion Undo', async () => {
    const s = await setup('header-delete-orientation'), a = connect(s.actor.client, s.id);
    try {
        await a.ready();
        const createId = crypto.randomUUID(), created = await request(s.id, createId, s.actor.client, createProposal(a.doc));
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
test('ordinary Header deletion recovers exact cold and old-generation receipts under current Member authority', async () => {
    const s = await setup('header-delete-recovery'), a = connect(s.actor.client, s.id), op = crypto.randomUUID();
    let body!: DocumentHeaderProposal, deleted!: Awaited<ReturnType<typeof request>>;
    try {
        await a.ready();
        const created = await request(s.id, crypto.randomUUID(), s.actor.client, createProposal(a.doc));
        body = deleteProposal(created.data, 2);
        deleted = await request(s.id, op, s.other.client, body);
        expect(deleted.status).toBe(200);
    } finally { await a.close(); }
    expect((await request(s.id, op, s.other.client, body)).data.recovered).toBe(true);
    const point = (await fixture.db `SELECT id::text FROM content_history WHERE content_id=${s.id} AND revision=2`)[0].id;
    expect((await otherRequest(`/api/contents/${s.id}/restore-operations/${crypto.randomUUID()}`, s.actor.client, { historyId: point, expectedGeneration: 1, expectedRevision: 3, confirmation: true })).status).toBe(200);
    const replay = await request(s.id, op, s.other.client, body);
    expect(replay.status).toBe(200);
    expect(replay.data.content.generation).toBe(2);
    expect(replay.data.operation).toEqual(deleted.data.operation);
    expect((await request(s.id, op, s.other.client)).data.operation).toEqual(deleted.data.operation);
    await fixture.db `DELETE FROM project_memberships WHERE project_id=${s.projectId} AND user_id=${s.other.userId}`;
    expect((await request(s.id, op, s.other.client)).status).toBe(404);
});
test('Header deletion rolls back watermark/bytes/receipt on final lease or audit loss and purges snapshots', async () => {
    const s = await setup('header-delete-rollback'), a = connect(s.actor.client, s.id);
    try {
        await a.ready();
        const created = await request(s.id, crypto.randomUUID(), s.actor.client, createProposal(a.doc)), body = deleteProposal(created.data, 2);
        const initial = await counts(s.id), before = await durable(s.id), watermark = (await fixture.db `SELECT sequence::text FROM document_header_watermarks WHERE content_id=${s.id} AND actor_id=${s.actor.userId}`)[0].sequence;
        let reached = false;
        await expect(commitDocumentHeaderOperation(fixture.db, s.auth, s.id, crypto.randomUUID(), body, 2, async () => { reached = true; throw new Error('Synthetic deletion lease loss'); })).rejects.toThrow('Synthetic deletion lease loss');
        expect(reached).toBe(true);
        await fixture.db.unsafe(`CREATE FUNCTION reject_header_delete_audit() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN IF NEW.operation='content.draft.header_deleted' THEN RAISE EXCEPTION 'synthetic rollback'; END IF; RETURN NEW; END $$`);
        await fixture.db.unsafe('CREATE TRIGGER reject_header_delete_audit BEFORE INSERT ON audit_events FOR EACH ROW EXECUTE FUNCTION reject_header_delete_audit()');
        try { expect((await request(s.id, crypto.randomUUID(), s.actor.client, body)).status).toBe(503); }
        finally { await fixture.db.unsafe('DROP TRIGGER reject_header_delete_audit ON audit_events'); await fixture.db.unsafe('DROP FUNCTION reject_header_delete_audit()'); }
        expect(await counts(s.id)).toEqual(initial);
        expect(Buffer.from((await durable(s.id)).encoded_state)).toEqual(Buffer.from(before.encoded_state));
        expect((await fixture.db `SELECT sequence::text FROM document_header_watermarks WHERE content_id=${s.id} AND actor_id=${s.actor.userId}`)[0].sequence).toBe(watermark);
        const op = crypto.randomUUID();
        expect((await request(s.id, op, s.actor.client, body)).status).toBe(200);
        for (const field of ['initial_header', 'causal_anchor', 'generation', 'action', 'header_digest', 'proposal_digest', 'revision']) {
            const invalid = async () => { await fixture.db.unsafe(`UPDATE document_header_operations SET ${field}=NULL WHERE operation_id='${op}'`); };
            await expect(invalid()).rejects.toThrow();
        }
        await a.close();
        await fixture.db.begin(tx => purgeProjectContents(tx, s.projectId));
        expect((await fixture.db `SELECT id FROM document_header_watermarks WHERE content_id=${s.id}`).length).toBe(0);
        const row = (await fixture.db `SELECT * FROM document_header_operations WHERE operation_id=${op}::uuid`)[0];
        for (const field of ['content_id', 'project_id', 'generation', 'header_id', 'action', 'placement', 'header_digest', 'proposal_digest', 'revision', 'source_operation_id', 'initial_header', 'causal_anchor']) expect(row[field]).toBeNull();
    } finally { if (!a.doc.isDestroyed) await a.close(); }
});
for (const sourceAction of ['create', 'delete'] as const) for (const peerEffect of ['lifecycle', 'move'] as const) {
    test(`Header ${sourceAction} inverse refuses peer ${peerEffect} despite later own movement`, async () => {
        const s = await setup(`header-delete-barrier-${sourceAction}-${peerEffect}`), a = connect(s.actor.client, s.id);
        try {
            await a.ready();
            const createId = crypto.randomUUID(), created = await request(s.id, createId, s.actor.client, createProposal(a.doc));
            let sourceId = createId, source = created;
            if (sourceAction === 'delete') {
                sourceId = crypto.randomUUID();
                source = await request(s.id, sourceId, s.actor.client, deleteProposal(created.data, 2));
                expect(source.status).toBe(200);
                expect((await request(s.id, crypto.randomUUID(), s.actor.client, inverse(source.data, sourceId, 'restore'))).status).toBe(200);
            }
            const id = created.data.operation.headerId, sectionId = created.data.operation.placement.sectionId, revision = (await durable(s.id)).revision;
            const text = await otherRequest(`/api/contents/${s.id}/text-operations/${crypto.randomUUID()}`, s.actor.client, { generation: 1, action: 'create', blockId: null, placement: { sectionId, previousBlockId: id, nextBlockId: null }, expectedRevision: revision, expectedOperationId: null, expectedBodyDigest: null });
            expect(text.status).toBe(200);
            const A = { sectionId, previousBlockId: null, nextBlockId: text.data.operation.blockId }, B = { sectionId, previousBlockId: text.data.operation.blockId, nextBlockId: null };
            if (peerEffect === 'lifecycle') {
                const peerId = crypto.randomUUID(), deleted = await request(s.id, peerId, s.other.client, { ...deleteProposal(created.data, text.data.content.revision), placement: A });
                expect(deleted.status).toBe(200);
                expect((await request(s.id, crypto.randomUUID(), s.other.client, inverse(deleted.data, peerId, 'restore'))).status).toBe(200);
            } else {
                for (const [from, to] of [[A, B], [B, A]])
                    expect((await otherRequest(`/api/contents/${s.id}/move-operations/${crypto.randomUUID()}`, s.other.client, { generation: 1, move: { blockId: id, source: from, destination: to }, expectedRevision: (await durable(s.id)).revision, expectedMoveOperationId: null })).status).toBe(200);
            }
            const ownId = crypto.randomUUID(), ownRevision = (await durable(s.id)).revision;
            expect((await otherRequest(`/api/contents/${s.id}/move-operations/${ownId}`, s.actor.client, { generation: 1, move: { blockId: id, source: A, destination: B }, expectedRevision: ownRevision, expectedMoveOperationId: null })).status).toBe(200);
            const before = await counts(s.id);
            expect((await request(s.id, crypto.randomUUID(), s.actor.client, { ...inverse(source.data, sourceId, 'remove'), placement: B, expectedOperationId: ownId })).status).toBe(409);
            expect(await counts(s.id)).toEqual(before);
            expect((await request(s.id, crypto.randomUUID(), s.actor.client, { ...deleteProposal(created.data, ownRevision + 1), placement: B })).status).toBe(200);
        } finally { await a.close(); }
    });
}
test('foreign target title roundtrips cannot be masked by later own edits', async () => {
    const s = await setup('header-peer-mask'), a = connect(s.actor.client, s.id), b = connect(s.other.client, s.id);
    try {
        await a.ready();
        await b.ready();
        const op = crypto.randomUUID(), created = await request(s.id, op, s.actor.client, createProposal(a.doc));
        await waitFor(() => canonical(b.doc).sections[0]!.blocks.length === 1, 'peer initial');
        const id = created.data.operation.headerId, title = (b.doc.getMap('draft').get('blocks') as Y.Map<Y.Map<unknown>>).get(id)!.get('title') as Y.Text;
        b.doc.transact(() => { title.delete(0, title.length); title.insert(0, 'New Header'); });
        await b.ready();
        await waitFor(async () => !!(await fixture.db `SELECT id FROM document_header_watermarks WHERE content_id=${s.id} AND actor_id=${s.other.userId}`)[0], 'peer no-op watermark');
        await waitFor(() => Buffer.from(Y.encodeStateVector(a.doc)).equals(Buffer.from(Y.encodeStateVector(b.doc))), 'peer rewrite converged');
        const own = (a.doc.getMap('draft').get('blocks') as Y.Map<Y.Map<unknown>>).get(id)!.get('title') as Y.Text;
        a.doc.transact(() => { own.delete(0, own.length); own.insert(0, 'New Header'); });
        await a.ready();
        expect((await durable(s.id)).revision).toBe(2);
        expect(await counts(s.id)).toEqual({ history: 2, audit: 2, operations: 1 });
        expect((await request(s.id, crypto.randomUUID(), s.actor.client, inverse(created.data, op, 'remove'))).status).toBe(409);
    }
    finally {
        await a.close();
        await b.close();
    }
});
test('peer block away/back remains a barrier after a newer own block move', async () => {
    const s = await setup('header-peer-move'), a = connect(s.actor.client, s.id);
    try {
        await a.ready();
        const op = crypto.randomUUID(), created = await request(s.id, op, s.actor.client, createProposal(a.doc)), id = created.data.operation.headerId, sectionId = created.data.operation.placement.sectionId;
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
    const s = await setup('header-recovery'), a = connect(s.other.client, s.id);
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
test('Header streamed admission queues exact status and nonowner cannot disclose absence', async () => {
    const s = await setup('header-stream'), a = connect(s.actor.client, s.id);
    let other: Awaited<ReturnType<typeof createCollaboration>> | undefined;
    try {
        await a.ready();
        const op = crypto.randomUUID(), body = createProposal(a.doc);
        let controller!: ReadableStreamDefaultController<Uint8Array>;
        const stream = new ReadableStream<Uint8Array>({ start(value) { controller = value; } }), entered = new Promise<void>(resolve => { admitted = resolve; });
        const post = fetch(`${server.url.origin}/api/contents/${s.id}/header-operations/${op}`, { method: 'POST', headers: { cookie: s.actor.client.cookie, origin: fixture.origin, 'content-type': 'application/json' }, body: stream, duplex: 'half' } as RequestInit);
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
        expect((await api(new Request(`${fixture.origin}/api/contents/${s.id}/header-operations/${crypto.randomUUID()}?generation=1`, { headers: { cookie: s.actor.client.cookie } }))).status).toBe(503);
    }
    finally {
        admitted = null;
        await other?.close();
        await a.close();
    }
});
test('fresh membership after lock wait and lifecycle pin on final disconnect', async () => {
    for (const mode of ['access', 'pin']) {
        const s = await setup(`header-wait-${mode}`), a = connect(mode === 'access' ? s.other.client : s.actor.client, s.id);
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
            await waitFor(async () => (await fixture.db `SELECT count(*)::int AS n FROM pg_stat_activity WHERE wait_event_type='Lock' AND query LIKE '%FROM organizations%FOR UPDATE%'`)[0].n > 0, 'header tenant wait');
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
                    expect(canonical(fresh.doc).sections[0]!.blocks[0]!.type).toBe('header');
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
test('Header operation parser, cold new command and expired final session refuse atomically', async () => {
    const s = await setup('header-boundaries'), a = connect(s.actor.client, s.id);
    let body: ReturnType<typeof createProposal>;
    try {
        await a.ready();
        body = createProposal(a.doc);
        for (const bad of [{ ...body, unknown: true }, { ...body, headerId: createId() }, { ...body, title: '\ud800' }, { ...body, placement: { ...body.placement, sectionId: [body.placement.sectionId] } }])
            expect((await request(s.id, crypto.randomUUID(), s.actor.client, bad)).status).toBe(422);
        expect((await request(s.id, crypto.randomUUID(), s.actor.client, body, 1, { origin: 'https://foreign.test' })).status).toBe(403);
        let reached = false;
        await fixture.db `UPDATE sessions SET expires_at=clock_timestamp()+interval '500 milliseconds' WHERE id=${s.auth.id}`;
        await expect(commitDocumentHeaderOperation(fixture.db, s.auth, s.id, crypto.randomUUID(), headerProposal(s.id, body), 1, async () => { reached = true; await Bun.sleep(600); })).rejects.toBeInstanceOf(ApiError);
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
test('purge removes causal private records and scrubs receipts to actor UUID tombstones', async () => {
    const s = await setup('header-purge'), a = connect(s.actor.client, s.id);
    let op = crypto.randomUUID();
    try {
        await a.ready();
        expect((await request(s.id, op, s.actor.client, createProposal(a.doc))).status).toBe(200);
    }
    finally {
        await a.close();
    }
    await fixture.db.begin(tx => purgeProjectContents(tx, s.projectId));
    const row = (await fixture.db `SELECT * FROM document_header_operations WHERE actor_id=${s.actor.userId} AND operation_id=${op}::uuid`)[0];
    for (const key of ['project_id', 'content_id', 'generation', 'header_id', 'action', 'placement', 'header_digest', 'proposal_digest', 'revision', 'source_operation_id', 'initial_header', 'causal_anchor'])
        expect(row[key]).toBeNull();
    expect((await fixture.db `SELECT id FROM document_header_watermarks`).some((row: {
        id: string;
    }) => row.id === s.id)).toBe(false);
    expect((await request(s.id, op, s.actor.client)).status).toBe(404);
});
test('live Header receipt fields cannot bypass CHECK through SQL null and purge has distinct linkage', async () => {
    const s = await setup('header-null-check'), a = connect(s.actor.client, s.id);
    try {
        await a.ready();
        const op = crypto.randomUUID();
        expect((await request(s.id, op, s.actor.client, createProposal(a.doc))).status).toBe(200);
        for (const column of ['generation', 'action', 'header_digest', 'proposal_digest', 'revision']) {
            // Bun SQL queries are lazy: start execution before passing the promise to
            // the rejection matcher, otherwise the matcher never admits the query.
            const invalidUpdate = async () => { await fixture.db.unsafe(`UPDATE document_header_operations SET ${column}=NULL WHERE operation_id='${op}'`); };
            await expect(invalidUpdate()).rejects.toThrow();
        }
        expect((await request(s.id, op, s.actor.client)).data.operation.operationId).toBe(op);
    }
    finally {
        await a.close();
    }
});
test('peer native title edit and Undo remain a creation barrier after original bytes return', async () => {
    const s = await setup('header-peer-edit-undo'), a = connect(s.actor.client, s.id), b = connect(s.other.client, s.id);
    try {
        await a.ready();
        await b.ready();
        const op = crypto.randomUUID(), created = await request(s.id, op, s.actor.client, createProposal(a.doc)), id = created.data.operation.headerId;
        await waitFor(() => canonical(b.doc).sections[0]!.blocks.length === 1, 'peer Header');
        const title = (b.doc.getMap('draft').get('blocks') as Y.Map<Y.Map<unknown>>).get(id)!.get('title') as Y.Text, origin = {};
        const undo = new Y.UndoManager(title, { trackedOrigins: new Set([origin]) });
        b.doc.transact(() => title.insert(0, 'Foreign '), origin);
        await b.ready();
        undo.undo();
        await b.ready();
        undo.destroy();
        await waitFor(() => Buffer.from(Y.encodeStateVector(a.doc)).equals(Buffer.from(Y.encodeStateVector(b.doc))), 'peer Undo converged');
        expect(title.toString()).toBe('New Header');
        const before = await counts(s.id);
        expect((await request(s.id, crypto.randomUUID(), s.actor.client, inverse(created.data, op, 'remove'))).status).toBe(409);
        expect(await counts(s.id)).toEqual(before);
    }
    finally {
        await a.close();
        await b.close();
    }
});
test('title-only Header round-trips through Restore beside Step, Text and Tip without media references', async () => {
    const s = await setup('header-mixed-restore'), a = connect(s.actor.client, s.id);
    try {
        await a.ready();
        const created = await request(s.id, crypto.randomUUID(), s.actor.client, createProposal(a.doc)), headerId = created.data.operation.headerId, sectionId = created.data.operation.placement.sectionId;
        const step = await otherRequest(`/api/contents/${s.id}/step-operations/${crypto.randomUUID()}`, s.actor.client, { generation: 1, action: 'create', stepId: null, title: 'Step', placement: { sectionId, previousBlockId: headerId, nextBlockId: null }, expectedRevision: 2, sourceOperationId: null, expectedOperationId: null });
        expect(step.status).toBe(200);
        const tip = await otherRequest(`/api/contents/${s.id}/callout-operations/${crypto.randomUUID()}`, s.actor.client, { generation: 1, action: 'create', blockId: null, calloutType: 'tip', placement: { sectionId, previousBlockId: step.data.operation.stepId, nextBlockId: null }, expectedRevision: 3, sourceOperationId: null, expectedOperationId: null });
        expect(tip.status).toBe(200);
        await waitFor(() => canonical(a.doc).sections[0]!.blocks.length === 3, 'mixed semantic blocks');
        insertDocumentText(a.doc, { sectionId, beforeBlockId: null }, {});
        await a.ready();
        const initial = canonical(a.doc), saved = await durable(s.id), history = (await fixture.db `SELECT id::text FROM content_history WHERE content_id=${s.id} AND revision=${saved.revision}`)[0].id;
        expect(initial.sections[0]!.blocks.map(block => block.type)).toEqual(['header', 'step', 'tip', 'text']);
        const title = (a.doc.getMap('draft').get('blocks') as Y.Map<Y.Map<unknown>>).get(headerId)!.get('title') as Y.Text;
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
