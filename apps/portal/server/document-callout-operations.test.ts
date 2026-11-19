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
let admitted: (() => void) | null = null;
let service: Awaited<ReturnType<typeof createCollaboration>>, server: ReturnType<typeof Bun.serve>;
const Socket = WebSocket as unknown as new (url: string, options: {
    headers: Record<string, string>;
}) => WebSocket;
beforeAll(async () => {
    await fixture.setup();
    service = await createCollaboration(fixture.db, fixture.origin);
    const api = createApi(fixture.db, fixture.origin, undefined, { ...service, moveRequest: (auth, id, work) => service.moveRequest(auth, id, async () => { const notify = admitted; admitted = null; notify?.(); return work(); }) });
    server = Bun.serve({ port: 0, websocket: service.adapter.websocket, fetch(req, s) { return req.headers.get("upgrade") ? service.adapter.handleUpgrade(req, s) : api(req); } });
});
afterAll(async () => { await service?.close(); server?.stop(true); await fixture.teardown(); });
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
    const response = await fetch(`${server.url.origin}/api/contents/${id}/callout-operations/${op}${body ? "" : `?generation=${generation}`}`, {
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
function createProposal(doc: Y.Doc, revision = 1, calloutType: 'tip' | 'alert' = 'tip') { return { generation: 1, action: 'create', blockId: null, calloutType, placement: { sectionId: canonical(doc).sections[0]!.id, previousBlockId: null, nextBlockId: null }, expectedRevision: revision, sourceOperationId: null, expectedOperationId: null }; }
test('Member creates first Tip through durable HTTP', async () => {
    const s = await setup('callout-create'), a = connect(s.other.client, s.id);
    try {
        await a.ready();
        const op = crypto.randomUUID(), body = createProposal(a.doc), saved = await request(s.id, op, s.other.client, body);
        expect(saved.status).toBe(200);
        expect(saved.data.operation).toMatchObject({ operationId: op, action: 'create', sourceOperationId: null, generation: 1, revision: 2 });
        expect(saved.data.draft.sections[0].blocks[0]).toMatchObject({ type: 'tip', body: { type: 'doc', content: [{ type: 'markdown', text: '' }] } });
    }
    finally {
        await a.close();
    }
});
import { documentCalloutRecords, canonicalInitialDocumentCallout, type DocumentCalloutProposal, ActorDraftUndo } from '@ossie/shared';
import { createHash } from 'node:crypto';
import { commitDocumentCalloutOperation, calloutProposal } from './document-callout-operations';
import { ApiError } from './core';
function inverse(saved: {
    operation: {
        blockId: string;
        calloutType: 'tip' | 'alert';
        placement: DocumentCalloutProposal['placement'];
        operationId: string;
    };
}, source: string, action: 'remove' | 'restore'): DocumentCalloutProposal { return { generation: 1, action, blockId: saved.operation.blockId, calloutType: saved.operation.calloutType, placement: saved.operation.placement, expectedRevision: null, sourceOperationId: source, expectedOperationId: saved.operation.operationId }; }
async function counts(id: string) { return { history: (await fixture.db `SELECT id FROM content_history WHERE content_id=${id}`).length, audit: (await fixture.db `SELECT id FROM audit_events WHERE target_id=${id}`).length, operations: (await fixture.db `SELECT id FROM document_callout_operations WHERE content_id=${id}`).length }; }
async function durable(id: string) { return (await fixture.db `SELECT c.revision,c.generation,d.encoded_state FROM contents c JOIN content_drafts d ON d.content_id=c.id WHERE c.id=${id}`)[0]; }
async function raw(s: Awaited<ReturnType<typeof setup>>, change: (doc: Y.Doc) => void) { const saved = await durable(s.id), doc = new Y.Doc(); try {
    Y.applyUpdate(doc, new Uint8Array(saved.encoded_state));
    const vector = Y.encodeStateVector(doc);
    change(doc);
    return await commitCollaborationUpdate(fixture.db, s.auth, s.id, saved.generation, Y.encodeStateAsUpdate(doc, vector), saved.revision);
}
finally {
    doc.destroy();
} }
async function otherRequest(path: string, client: Client, body?: object) { const response = await fetch(server.url.origin + path, { method: body ? 'POST' : 'GET', headers: { cookie: client.cookie, ...(body ? { origin: fixture.origin, 'content-type': 'application/json' } : {}) }, ...(body ? { body: JSON.stringify(body) } : {}) }); return { status: response.status, data: await response.json() }; }
test('peer block away/back remains a barrier after a newer own block move', async () => {
    const s = await setup('callout-peer-move'), a = connect(s.actor.client, s.id);
    try {
        await a.ready();
        const op = crypto.randomUUID(), created = await request(s.id, op, s.actor.client, createProposal(a.doc)), id = created.data.operation.blockId, sectionId = created.data.operation.placement.sectionId;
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
    const s = await setup('callout-recovery'), a = connect(s.other.client, s.id);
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
test('Callout streamed admission queues exact status and nonowner cannot disclose absence', async () => {
    const s = await setup('callout-stream'), a = connect(s.actor.client, s.id);
    let other: Awaited<ReturnType<typeof createCollaboration>> | undefined;
    try {
        await a.ready();
        const op = crypto.randomUUID(), body = createProposal(a.doc);
        let controller!: ReadableStreamDefaultController<Uint8Array>;
        const stream = new ReadableStream<Uint8Array>({ start(value) { controller = value; } }), entered = new Promise<void>(resolve => { admitted = resolve; });
        const post = fetch(`${server.url.origin}/api/contents/${s.id}/callout-operations/${op}`, { method: 'POST', headers: { cookie: s.actor.client.cookie, origin: fixture.origin, 'content-type': 'application/json' }, body: stream, duplex: 'half' } as RequestInit);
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
        expect((await api(new Request(`${fixture.origin}/api/contents/${s.id}/callout-operations/${crypto.randomUUID()}?generation=1`, { headers: { cookie: s.actor.client.cookie } }))).status).toBe(503);
    }
    finally {
        admitted = null;
        await other?.close();
        await a.close();
    }
});
test('fresh membership after lock wait and lifecycle pin on final disconnect', async () => {
    for (const mode of ['access', 'pin']) {
        const s = await setup(`callout-wait-${mode}`), a = connect(mode === 'access' ? s.other.client : s.actor.client, s.id);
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
            await waitFor(async () => (await fixture.db `SELECT count(*)::int AS n FROM pg_stat_activity WHERE wait_event_type='Lock' AND query LIKE '%FROM organizations%FOR UPDATE%'`)[0].n > 0, 'callout tenant wait');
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
                    expect(canonical(fresh.doc).sections[0]!.blocks[0]!.type).toBe('tip');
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
test('Callout operation parser, cold new command and expired final session refuse atomically', async () => {
    const s = await setup('callout-boundaries'), a = connect(s.actor.client, s.id);
    let body: ReturnType<typeof createProposal>;
    try {
        await a.ready();
        body = createProposal(a.doc);
        for (const bad of [{ ...body, unknown: true }, { ...body, blockId: createId() }, { ...body, calloutType: 'warning' }, { ...body, placement: { ...body.placement, sectionId: [body.placement.sectionId] } }])
            expect((await request(s.id, crypto.randomUUID(), s.actor.client, bad)).status).toBe(422);
        expect((await request(s.id, crypto.randomUUID(), s.actor.client, body, 1, { origin: 'https://foreign.test' })).status).toBe(403);
        let reached = false;
        await fixture.db `UPDATE sessions SET expires_at=clock_timestamp()+interval '500 milliseconds' WHERE id=${s.auth.id}`;
        await expect(commitDocumentCalloutOperation(fixture.db, s.auth, s.id, crypto.randomUUID(), calloutProposal(s.id, body), 1, async () => { reached = true; await Bun.sleep(600); })).rejects.toBeInstanceOf(ApiError);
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
    const s = await setup('callout-purge'), a = connect(s.actor.client, s.id);
    let op = crypto.randomUUID();
    try {
        await a.ready();
        expect((await request(s.id, op, s.actor.client, createProposal(a.doc))).status).toBe(200);
    }
    finally {
        await a.close();
    }
    await fixture.db.begin(tx => purgeProjectContents(tx, s.projectId));
    const row = (await fixture.db `SELECT * FROM document_callout_operations WHERE actor_id=${s.actor.userId} AND operation_id=${op}::uuid`)[0];
    for (const key of ['project_id', 'content_id', 'generation', 'block_id', 'callout_type', 'action', 'placement', 'block_digest', 'proposal_digest', 'revision', 'source_operation_id', 'initial_block', 'causal_anchor'])
        expect(row[key]).toBeNull();
    expect((await fixture.db `SELECT id FROM document_callout_watermarks`).some((row: {
        id: string;
    }) => row.id === s.id)).toBe(false);
    expect((await request(s.id, op, s.actor.client)).status).toBe(404);
});
test.each(['tip', 'alert'] as const)('Member %s insertion preserves fragment through native/lifecycle history and exact recovery', async (type) => { const s = await setup(`callout-history-${type}`), a = connect(s.other.client, s.id), b = connect(s.actor.client, s.id); try {
    await a.ready();
    await b.ready();
    const op = crypto.randomUUID(), body = createProposal(a.doc, 1, type), created = await request(s.id, op, s.other.client, body);
    expect(created.status).toBe(200);
    await waitFor(() => canonical(a.doc).sections[0]!.blocks.length === 1, 'created');
    const id = created.data.operation.blockId, block = (a.doc.getMap('draft').get('blocks') as Y.Map<Y.Map<unknown>>).get(id)!, fragment = getDocumentBody(a.doc, id), manager = new ActorDraftUndo(a.doc), paragraph = fragment.get(0) as Y.XmlElement, text = new Y.XmlText();
    a.doc.transact(() => { text.insert(0, 'Own prose'); paragraph.insert(0, [text]); }, manager.origin);
    await a.ready();
    manager.manager.undo();
    await a.ready();
    b.doc.transact(() => (b.doc.getMap('draft').get('summary') as Y.Text).insert(0, 'Unrelated peer prose'));
    await b.ready();
    await waitFor(() => canonical(a.doc).summary === 'Unrelated peer prose', 'peer summary');
    expect(created.data.operation.blockDigest).toBe(createHash('sha256').update(canonicalInitialDocumentCallout(id, type)).digest('hex'));
    const removed = await request(s.id, crypto.randomUUID(), s.other.client, inverse(created.data, op, 'remove'));
    expect(removed.status).toBe(200);
    await waitFor(() => canonical(a.doc).sections[0]!.blocks.length === 0, 'hidden');
    const restored = await request(s.id, crypto.randomUUID(), s.other.client, inverse(removed.data, op, 'restore'));
    expect(restored.status).toBe(200);
    await waitFor(() => canonical(a.doc).sections[0]!.blocks.length === 1, 'restored');
    expect((a.doc.getMap('draft').get('blocks') as Y.Map<unknown>).get(id)).toBe(block);
    expect(getDocumentBody(a.doc, id)).toBe(fragment);
    manager.manager.redo();
    await a.ready();
    expect(JSON.stringify(canonical(a.doc))).toContain('Own prose');
    expect(canonical(a.doc).summary).toBe('Unrelated peer prose');
    manager.destroy();
    expect((await request(s.id, op, s.other.client, body)).data.recovered).toBe(true);
    expect((await request(s.id, op, s.other.client, { ...body, calloutType: type === 'tip' ? 'alert' : 'tip' })).status).toBe(409);
    expect((await request(s.id, op, s.actor.client)).data.operation).toBeNull();
    expect((await counts(s.id)).operations).toBe(3);
}
finally {
    await a.close();
    await b.close();
} });
test.each(['tip', 'alert'] as const)('foreign canonical-equal %s body ownership and later own replacement preserve original barrier', async (type) => { const s = await setup(`callout-causal-${type}`), a = connect(s.actor.client, s.id), b = connect(s.other.client, s.id); try {
    await a.ready();
    await b.ready();
    const op = crypto.randomUUID(), created = await request(s.id, op, s.actor.client, createProposal(a.doc, 1, type));
    await waitFor(() => canonical(b.doc).sections[0]!.blocks.length === 1, 'peer sees');
    const id = created.data.operation.blockId, fragment = getDocumentBody(b.doc, id);
    b.doc.transact(() => { fragment.delete(0, fragment.length); fragment.insert(0, [new Y.XmlElement('markdown')]); });
    await b.ready();
    await waitFor(async () => !!(await fixture.db `SELECT id FROM document_callout_watermarks WHERE content_id=${s.id} AND actor_id=${s.other.userId}`)[0], 'foreign ownership');
    await waitFor(()=>Buffer.from(Y.encodeStateVector(a.doc)).equals(Buffer.from(Y.encodeStateVector(b.doc))),'peer canonical-equal fanout');
    const own = getDocumentBody(a.doc, id);
    a.doc.transact(() => { own.delete(0, own.length); own.insert(0, [new Y.XmlElement('markdown')]); });
    await a.ready();
    expect((await durable(s.id)).revision).toBe(2);
    expect(await counts(s.id)).toEqual({ history: 2, audit: 2, operations: 1 });
    expect((await request(s.id, crypto.randomUUID(), s.actor.client, inverse(created.data, op, 'remove'))).status).toBe(409);
}
finally {
    await a.close();
    await b.close();
} });
test('foreign body edit and Undo roundtrip refuse creator insertion; harmless transient peer characters permit it', async () => { for (const effect of ['committed', 'transient']) {
    const s = await setup(`callout-peer-${effect}`), a = connect(s.actor.client, s.id), b = connect(s.other.client, s.id);
    try {
        await a.ready();
        await b.ready();
        const op = crypto.randomUUID(), created = await request(s.id, op, s.actor.client, createProposal(a.doc));
        await waitFor(() => canonical(b.doc).sections[0]!.blocks.length === 1, 'peer sees');
        const id = created.data.operation.blockId, paragraph = getDocumentBody(b.doc, id).get(0) as Y.XmlElement, manager = new ActorDraftUndo(b.doc), text = new Y.XmlText();
        if (effect === 'committed') {
            b.doc.transact(() => { text.insert(0, 'Peer prose'); paragraph.insert(0, [text]); }, manager.origin);
            await b.ready();
            manager.manager.undo();
            await b.ready();
        }
        else {
            const vector = Y.encodeStateVector(b.doc);
            b.doc.transact(() => { text.insert(0, 'Temporary'); paragraph.insert(0, [text]); paragraph.delete(0, 1); });
            await b.ready();
            expect(Y.encodeStateAsUpdate(b.doc, vector).length).toBeGreaterThan(0);
        }
        manager.destroy();
        expect((await request(s.id, crypto.randomUUID(), s.actor.client, inverse(created.data, op, 'remove'))).status).toBe(effect === 'committed' ? 409 : 200);
    }
    finally {
        await a.close();
        await b.close();
    }
} });
test('raw callout membership/type/flags/hidden bodies and identical containers are denied atomically', async () => { const s = await setup('callout-raw'), a = connect(s.actor.client, s.id); try {
    await a.ready();
    const op = crypto.randomUUID(), created = await request(s.id, op, s.actor.client, createProposal(a.doc)), id = created.data.operation.blockId;
    for (const mutation of [(block: Y.Map<unknown>) => block.set('type', 'alert'), (block: Y.Map<unknown>) => block.delete('deleted'), (block: Y.Map<unknown>) => { const body = new Y.XmlFragment(); body.insert(0, [new Y.XmlElement('paragraph')]); block.set('body', body); }])
        await expect(raw(s, doc => mutation((doc.getMap('draft').get('blocks') as Y.Map<Y.Map<unknown>>).get(id)!))).rejects.toBeInstanceOf(ApiError);
    expect((await request(s.id, crypto.randomUUID(), s.actor.client, inverse(created.data, op, 'remove'))).status).toBe(200);
    const saved = await durable(s.id), before = await counts(s.id);
    for (const mutation of [(block: Y.Map<unknown>) => block.set('deleted', false), (block: Y.Map<unknown>) => { const body = block.get('body') as Y.XmlFragment; body.delete(0, body.length); body.insert(0, [new Y.XmlElement('paragraph')]); }, (block: Y.Map<unknown>) => { const text = new Y.XmlText(); text.insert(0, 'Hidden prose'); (block.get('body') as Y.XmlFragment).insert(0, [text]); }])
        await expect(raw(s, doc => mutation((doc.getMap('draft').get('blocks') as Y.Map<Y.Map<unknown>>).get(id)!))).rejects.toBeInstanceOf(ApiError);
    expect(await counts(s.id)).toEqual(before);
    expect(Buffer.from((await durable(s.id)).encoded_state)).toEqual(Buffer.from(saved.encoded_state));
}
finally {
    await a.close();
} });
test('callout audit and final lease rollback remove receipt and causal writes atomically', async () => { const s = await setup('callout-rollback'), a = connect(s.actor.client, s.id); try {
    await a.ready();
    const body = calloutProposal(s.id, createProposal(a.doc)), saved = await durable(s.id);
    let reached = false;
    await expect(commitDocumentCalloutOperation(fixture.db, s.auth, s.id, crypto.randomUUID(), body, 1, async () => { reached = true; throw new Error('Synthetic owner loss'); })).rejects.toThrow('Synthetic owner loss');
    expect(reached).toBe(true);
    expect(Buffer.from((await durable(s.id)).encoded_state)).toEqual(Buffer.from(saved.encoded_state));
    expect(await counts(s.id)).toEqual({ history: 1, audit: 1, operations: 0 });
    expect((await fixture.db `SELECT id FROM document_callout_watermarks WHERE content_id=${s.id}`).length).toBe(0);
    await fixture.db.unsafe(`CREATE FUNCTION reject_callout_audit() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN IF NEW.operation='content.draft.tip_created' THEN RAISE EXCEPTION 'synthetic rollback'; END IF; RETURN NEW; END $$`);
    await fixture.db.unsafe('CREATE TRIGGER reject_callout_audit BEFORE INSERT ON audit_events FOR EACH ROW EXECUTE FUNCTION reject_callout_audit()');
    try {
        expect((await request(s.id, crypto.randomUUID(), s.actor.client, body)).status).toBe(503);
    }
    finally {
        await fixture.db.unsafe('DROP TRIGGER reject_callout_audit ON audit_events');
        await fixture.db.unsafe('DROP FUNCTION reject_callout_audit()');
    }
    expect(await counts(s.id)).toEqual({ history: 1, audit: 1, operations: 0 });
}
finally {
    await a.close();
} });

function deleteProposal(saved: Parameters<typeof inverse>[0], revision: number): DocumentCalloutProposal {
    return { generation: 1, action: 'delete', blockId: saved.operation.blockId, calloutType: saved.operation.calloutType, placement: saved.operation.placement, expectedRevision: revision, sourceOperationId: null, expectedOperationId: null };
}
test.each(['tip', 'alert'] as const)('Member deletes peer-edited %s with exact authoritative rich body and retained native history', async (type) => {
    const s = await setup(`callout-delete-${type}`), a = connect(s.actor.client, s.id), b = connect(s.other.client, s.id);
    try {
        await a.ready();
        await b.ready();
        const created = await request(s.id, crypto.randomUUID(), s.actor.client, createProposal(a.doc, 1, type));
        await waitFor(() => canonical(a.doc).sections[0]!.blocks.length === 1 && canonical(b.doc).sections[0]!.blocks.length === 1, 'created callout');
        const id = created.data.operation.blockId, fragment = getDocumentBody(a.doc, id), block = (a.doc.getMap('draft').get('blocks') as Y.Map<Y.Map<unknown>>).get(id)!;
        const manager = new ActorDraftUndo(a.doc);
        try {
            const text = new Y.XmlText();
            a.doc.transact(() => { const paragraph = new Y.XmlElement('paragraph'); text.insert(0, '  Reviewed rich body  ', { bold: {}, italic: {} }); paragraph.insert(0, [text]); fragment.delete(0, fragment.length); fragment.insert(0, [paragraph]); }, manager.origin);
            await a.ready();
            await waitFor(() => JSON.stringify(canonical(b.doc)).includes('Reviewed rich body'), 'peer body');
            const expected = structuredClone(documentCalloutRecords(a.doc)[0]!.block), revision = (await durable(s.id)).revision;
            const op = crypto.randomUUID(), body = deleteProposal(created.data, revision), deleted = await request(s.id, op, s.other.client, body);
            expect(deleted.status).toBe(200);
            expect(deleted.data.operation.blockDigest).toBe(createHash('sha256').update(JSON.stringify(expected)).digest('hex'));
            const source = (await fixture.db `SELECT initial_block,causal_anchor::text FROM document_callout_operations WHERE operation_id=${op}::uuid`)[0];
            expect(source.initial_block).toEqual(expected);
            expect(source.causal_anchor).toBe((await fixture.db `SELECT sequence::text FROM document_callout_watermarks WHERE content_id=${s.id} AND block_id=${id} AND actor_id=${s.other.userId}`)[0].sequence);
            expect((await request(s.id, crypto.randomUUID(), s.actor.client, inverse(deleted.data, op, 'restore'))).status).toBe(409);
            const restored = await request(s.id, crypto.randomUUID(), s.other.client, inverse(deleted.data, op, 'restore'));
            expect(restored.status).toBe(200);
            await waitFor(() => canonical(a.doc).sections[0]!.blocks.length === 1, 'restored callout');
            expect((a.doc.getMap('draft').get('blocks') as Y.Map<unknown>).get(id)).toBe(block);
            expect(getDocumentBody(a.doc, id)).toBe(fragment);
            manager.manager.undo();
            await a.ready();
            expect((await request(s.id, crypto.randomUUID(), s.other.client, inverse(restored.data, op, 'remove'))).status).toBe(409);
            manager.manager.redo();
            await a.ready();
            // Native effects by a foreign actor remain an immutable barrier, even when the body returns.
            expect((await request(s.id, crypto.randomUUID(), s.other.client, inverse(restored.data, op, 'remove'))).status).toBe(409);
            const before = await counts(s.id);
            expect((await request(s.id, op, s.other.client, body)).data.recovered).toBe(true);
            expect((await request(s.id, op, s.other.client)).data.operation).toEqual(deleted.data.operation);
            expect((await request(s.id, op, s.other.client, { ...body, calloutType: type === 'tip' ? 'alert' : 'tip' })).status).toBe(409);
            expect(await counts(s.id)).toEqual(before);
        }
        finally {
            manager.destroy();
        }
    }
    finally {
        await a.close();
        await b.close();
    }
});
function replaceBody(doc: Y.Doc, id: string, value: string) {
    const body = getDocumentBody(doc, id), paragraph = new Y.XmlElement('paragraph'), text = new Y.XmlText();
    if (value) {
        text.insert(0, value, { bold: {} });
        paragraph.insert(0, [text]);
    }
    body.delete(0, body.length);
    body.insert(0, [paragraph]);
}
test.each(['tip', 'alert'] as const)('empty %s deletion restores and redoes without a body or media claim', async (type) => {
    const s = await setup(`callout-delete-empty-${type}`), a = connect(s.actor.client, s.id);
    try {
        await a.ready();
        const created = await request(s.id, crypto.randomUUID(), s.actor.client, createProposal(a.doc, 1, type)), op = crypto.randomUUID();
        const deleted = await request(s.id, op, s.other.client, deleteProposal(created.data, 2));
        expect(deleted.status).toBe(200);
        const restored = await request(s.id, crypto.randomUUID(), s.other.client, inverse(deleted.data, op, 'restore'));
        expect(restored.status).toBe(200);
        expect(restored.data.draft.sections[0].blocks[0].body).toEqual({ type: 'doc', content: [{ type: 'markdown', text: '' }] });
        expect((await request(s.id, crypto.randomUUID(), s.other.client, inverse(restored.data, op, 'remove'))).status).toBe(200);
        expect((await fixture.db `SELECT asset_id FROM media_references WHERE project_id=${s.projectId}`).length).toBe(0);
    }
    finally {
        await a.close();
    }
});
for (const effect of ['prior-peer', 'equal-ownership', 'native-roundtrip', 'transient'] as const) {
    test(`deletion immutable body anchor handles ${effect} without losing unrelated peer prose`, async () => {
        const s = await setup(`callout-delete-causal-${effect}`), a = connect(s.actor.client, s.id), b = connect(s.other.client, s.id);
        try {
            await a.ready();
            await b.ready();
            const created = await request(s.id, crypto.randomUUID(), s.actor.client, createProposal(a.doc));
            const id = created.data.operation.blockId;
            await waitFor(() => canonical(a.doc).sections[0]!.blocks.length === 1 && canonical(b.doc).sections[0]!.blocks.length === 1, 'callout visible');
            a.doc.transact(() => replaceBody(a.doc, id, 'Reviewed body'));
            await a.ready();
            await waitFor(() => JSON.stringify(canonical(b.doc)).includes('Reviewed body'), 'review body sync');
            if (effect === 'prior-peer') {
                b.doc.transact(() => replaceBody(b.doc, id, 'Reviewed body'));
                await b.ready();
            }
            b.doc.transact(() => (b.doc.getMap('draft').get('summary') as Y.Text).insert(0, 'Untouched peer Summary'));
            await b.ready();
            const op = crypto.randomUUID(), deleted = await request(s.id, op, s.actor.client, deleteProposal(created.data, (await durable(s.id)).revision));
            expect(deleted.status).toBe(200);
            const anchor = (await fixture.db `SELECT causal_anchor::text FROM document_callout_operations WHERE operation_id=${op}::uuid`)[0].causal_anchor;
            const restored = await request(s.id, crypto.randomUUID(), s.actor.client, inverse(deleted.data, op, 'restore'));
            expect(restored.status).toBe(200);
            await waitFor(() => canonical(b.doc).sections[0]!.blocks.length === 1 && canonical(a.doc).sections[0]!.blocks.length === 1, 'restored');
            const before = await counts(s.id), revision = (await durable(s.id)).revision;
            if (effect === 'equal-ownership') {
                b.doc.transact(() => replaceBody(b.doc, id, 'Reviewed body'));
                await b.ready();
                await waitFor(async () => !!(await fixture.db `SELECT id FROM document_callout_watermarks WHERE content_id=${s.id} AND actor_id=${s.other.userId} AND sequence>${anchor}::bigint`)[0], 'foreign equal body ownership');
            }
            else if (effect === 'native-roundtrip') {
                const manager = new ActorDraftUndo(b.doc), paragraph = getDocumentBody(b.doc, id).get(0) as Y.XmlElement, text = paragraph.get(0) as Y.XmlText;
                try {
                    b.doc.transact(() => text.insert(0, 'Peer '), manager.origin);
                    await b.ready();
                    manager.manager.undo();
                    await b.ready();
                }
                finally {
                    manager.destroy();
                }
            }
            else if (effect === 'transient') {
                const paragraph = getDocumentBody(b.doc, id).get(0) as Y.XmlElement, text = paragraph.get(0) as Y.XmlText;
                b.doc.transact(() => { text.insert(0, 'temporary'); text.delete(0, 9); });
                await b.ready();
            }
            if (effect !== 'native-roundtrip') {
                expect((await durable(s.id)).revision).toBe(revision);
                expect(await counts(s.id)).toEqual(before);
            }
            await waitFor(() => Buffer.from(Y.encodeStateVector(a.doc)).equals(Buffer.from(Y.encodeStateVector(b.doc))), 'peer body effects synced');
            a.doc.transact(() => replaceBody(a.doc, id, 'Reviewed body'));
            await a.ready();
            expect((await fixture.db `SELECT causal_anchor::text FROM document_callout_operations WHERE operation_id=${op}::uuid`)[0].causal_anchor).toBe(anchor);
            const result = await request(s.id, crypto.randomUUID(), s.actor.client, inverse(restored.data, op, 'remove'));
            expect(result.status).toBe(effect === 'equal-ownership' || effect === 'native-roundtrip' ? 409 : 200);
            expect(result.data.draft?.summary ?? canonical(a.doc).summary).toBe('Untouched peer Summary');
        }
        finally {
            await a.close();
            await b.close();
        }
    });
}
test('fresh deletion rejects caller body, stale body revision, wrong kind and occupied restoration gap', async () => {
    const s = await setup('callout-delete-stale'), a = connect(s.actor.client, s.id);
    try {
        await a.ready();
        const created = await request(s.id, crypto.randomUUID(), s.actor.client, createProposal(a.doc));
        const reviewed = deleteProposal(created.data, 2), id = created.data.operation.blockId;
        await waitFor(() => canonical(a.doc).sections[0]!.blocks.length === 1, 'created');
        a.doc.transact(() => replaceBody(a.doc, id, 'New body'));
        await a.ready();
        const before = await counts(s.id);
        expect((await request(s.id, crypto.randomUUID(), s.actor.client, reviewed)).status).toBe(409);
        expect((await request(s.id, crypto.randomUUID(), s.actor.client, { ...reviewed, body: {} })).status).toBe(422);
        expect((await request(s.id, crypto.randomUUID(), s.actor.client, { ...reviewed, calloutType: 'alert', expectedRevision: (await durable(s.id)).revision })).status).toBe(409);
        expect((await request(s.id, crypto.randomUUID(), s.actor.client, { ...reviewed, placement: { ...reviewed.placement, nextBlockId: createId() }, expectedRevision: (await durable(s.id)).revision })).status).toBe(409);
        expect(await counts(s.id)).toEqual(before);
        const op = crypto.randomUUID(), deleted = await request(s.id, op, s.actor.client, deleteProposal(created.data, (await durable(s.id)).revision));
        expect(deleted.status).toBe(200);
        const text = await otherRequest(`/api/contents/${s.id}/text-operations/${crypto.randomUUID()}`, s.actor.client, { generation: 1, action: 'create', blockId: null, placement: reviewed.placement, expectedRevision: deleted.data.content.revision, expectedOperationId: null, expectedBodyDigest: null });
        expect(text.status).toBe(200);
        const occupied = await counts(s.id);
        expect((await request(s.id, crypto.randomUUID(), s.actor.client, inverse(deleted.data, op, 'restore'))).status).toBe(409);
        expect(await counts(s.id)).toEqual(occupied);
    }
    finally {
        await a.close();
    }
});
test('Callout insertion cannot restore a later own deletion before deletion Undo', async () => {
    const s = await setup('callout-delete-orientation'), a = connect(s.actor.client, s.id);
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
    }
    finally {
        await a.close();
    }
});
test('ordinary Callout deletion recovers exact cold and old-generation receipts under current Member authority', async () => {
    const s = await setup('callout-delete-recovery'), a = connect(s.actor.client, s.id), op = crypto.randomUUID();
    let body!: DocumentCalloutProposal, deleted!: Awaited<ReturnType<typeof request>>;
    try {
        await a.ready();
        const created = await request(s.id, crypto.randomUUID(), s.actor.client, createProposal(a.doc));
        body = deleteProposal(created.data, 2);
        deleted = await request(s.id, op, s.other.client, body);
        expect(deleted.status).toBe(200);
    }
    finally {
        await a.close();
    }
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
test('Callout deletion rolls back watermark/bytes/receipt on final lease or audit loss and purges snapshots', async () => {
    const s = await setup('callout-delete-rollback');
    let a = connect(s.actor.client, s.id);
    try {
        await a.ready();
        const created = await request(s.id, crypto.randomUUID(), s.actor.client, createProposal(a.doc)), body = deleteProposal(created.data, 2);
        const initial = await counts(s.id), before = await durable(s.id), watermark = (await fixture.db `SELECT sequence::text FROM document_callout_watermarks WHERE content_id=${s.id} AND actor_id=${s.actor.userId}`)[0].sequence;
        let reached = false;
        await expect(commitDocumentCalloutOperation(fixture.db, s.auth, s.id, crypto.randomUUID(), body, 2, async () => { reached = true; throw new Error('Synthetic deletion lease loss'); })).rejects.toThrow('Synthetic deletion lease loss');
        expect(reached).toBe(true);
        reached = false;
        // Expiring the session can also retire its live room. Reopen it before the HTTP fault checks.
        await a.close();
        await fixture.db `UPDATE sessions SET expires_at=clock_timestamp()+interval '500 milliseconds' WHERE id=${s.auth.id}`;
        await expect(commitDocumentCalloutOperation(fixture.db, s.auth, s.id, crypto.randomUUID(), body, 2, async () => { reached = true; await Bun.sleep(600); })).rejects.toBeInstanceOf(ApiError);
        expect(reached).toBe(true);
        await fixture.db `UPDATE sessions SET expires_at=clock_timestamp()+interval '1 day' WHERE id=${s.auth.id}`;
        a = connect(s.actor.client, s.id);
        await a.ready();
        await fixture.db.unsafe(`CREATE FUNCTION reject_callout_delete_audit() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN IF NEW.operation='content.draft.tip_deleted' THEN RAISE EXCEPTION 'synthetic rollback'; END IF; RETURN NEW; END $$`);
        await fixture.db.unsafe('CREATE TRIGGER reject_callout_delete_audit BEFORE INSERT ON audit_events FOR EACH ROW EXECUTE FUNCTION reject_callout_delete_audit()');
        try {
            expect(await request(s.id, crypto.randomUUID(), s.actor.client, body)).toEqual({
                status: 503, data: { error: "Ossie could not complete this request. Try again." },
            });
        }
        finally {
            await fixture.db.unsafe('DROP TRIGGER reject_callout_delete_audit ON audit_events');
            await fixture.db.unsafe('DROP FUNCTION reject_callout_delete_audit()');
        }
        expect(await counts(s.id)).toEqual(initial);
        expect(Buffer.from((await durable(s.id)).encoded_state)).toEqual(Buffer.from(before.encoded_state));
        expect((await fixture.db `SELECT sequence::text FROM document_callout_watermarks WHERE content_id=${s.id} AND actor_id=${s.actor.userId}`)[0].sequence).toBe(watermark);
        const op = crypto.randomUUID();
        expect((await request(s.id, op, s.actor.client, body)).status).toBe(200);
        for (const field of ['initial_block', 'causal_anchor', 'generation', 'action', 'block_digest', 'proposal_digest', 'revision']) {
            const invalid = async () => { await fixture.db.unsafe(`UPDATE document_callout_operations SET ${field}=NULL WHERE operation_id='${op}'`); };
            await expect(invalid()).rejects.toThrow();
        }
        await a.close();
        await fixture.db.begin(tx => purgeProjectContents(tx, s.projectId));
        expect((await fixture.db `SELECT id FROM document_callout_watermarks WHERE content_id=${s.id}`).length).toBe(0);
        const row = (await fixture.db `SELECT * FROM document_callout_operations WHERE operation_id=${op}::uuid`)[0];
        for (const field of ['content_id', 'project_id', 'generation', 'block_id', 'callout_type', 'action', 'placement', 'block_digest', 'proposal_digest', 'revision', 'source_operation_id', 'initial_block', 'causal_anchor'])
            expect(row[field]).toBeNull();
    }
    finally {
        if (!a.doc.isDestroyed)
            await a.close();
    }
});
for (const sourceAction of ['create', 'delete'] as const)
    for (const peerEffect of ['lifecycle', 'move'] as const) {
        test(`Callout ${sourceAction} inverse refuses peer ${peerEffect} despite later own movement`, async () => {
            const s = await setup(`callout-delete-barrier-${sourceAction}-${peerEffect}`), a = connect(s.actor.client, s.id);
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
                const id = created.data.operation.blockId, sectionId = created.data.operation.placement.sectionId, revision = (await durable(s.id)).revision;
                const text = await otherRequest(`/api/contents/${s.id}/text-operations/${crypto.randomUUID()}`, s.actor.client, { generation: 1, action: 'create', blockId: null, placement: { sectionId, previousBlockId: id, nextBlockId: null }, expectedRevision: revision, expectedOperationId: null, expectedBodyDigest: null });
                expect(text.status).toBe(200);
                const A = { sectionId, previousBlockId: null, nextBlockId: text.data.operation.blockId }, B = { sectionId, previousBlockId: text.data.operation.blockId, nextBlockId: null };
                if (peerEffect === 'lifecycle') {
                    const peerId = crypto.randomUUID(), deleted = await request(s.id, peerId, s.other.client, { ...deleteProposal(created.data, text.data.content.revision), placement: A });
                    expect(deleted.status).toBe(200);
                    expect((await request(s.id, crypto.randomUUID(), s.other.client, inverse(deleted.data, peerId, 'restore'))).status).toBe(200);
                }
                else {
                    for (const [from, to] of [[A, B], [B, A]])
                        expect((await otherRequest(`/api/contents/${s.id}/move-operations/${crypto.randomUUID()}`, s.other.client, { generation: 1, move: { blockId: id, source: from, destination: to }, expectedRevision: (await durable(s.id)).revision, expectedMoveOperationId: null })).status).toBe(200);
                }
                const ownId = crypto.randomUUID(), ownRevision = (await durable(s.id)).revision;
                expect((await otherRequest(`/api/contents/${s.id}/move-operations/${ownId}`, s.actor.client, { generation: 1, move: { blockId: id, source: A, destination: B }, expectedRevision: ownRevision, expectedMoveOperationId: null })).status).toBe(200);
                const before = await counts(s.id);
                expect((await request(s.id, crypto.randomUUID(), s.actor.client, { ...inverse(source.data, sourceId, 'remove'), placement: B, expectedOperationId: ownId })).status).toBe(409);
                expect(await counts(s.id)).toEqual(before);
                expect((await request(s.id, crypto.randomUUID(), s.actor.client, { ...deleteProposal(created.data, ownRevision + 1), placement: B })).status).toBe(200);
            }
            finally {
                await a.close();
            }
        });
    }
