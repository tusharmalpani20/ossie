import { afterAll, beforeAll, expect, test } from "bun:test";
import * as Y from "yjs";
import { HocuspocusProvider, HocuspocusProviderWebsocket } from "@hocuspocus/provider";
import { ActorDraftUndo, buildBlankDraft, decodeDraft, documentBlockPlacement, getDocumentBody, insertDocumentText, type DocumentDraft } from "@ossie/shared";
import { createHttpFixture, type Client } from "./http-test-fixture";
import { createApi } from "./api";
import { createCollaboration } from "./collaboration";
import { createContent, purgeProjectContents } from "./content-store";
import { commitCollaborationUpdate } from "./collaboration-store";
import { commitDocumentTextOperation, textProposal } from "./document-text-operations";
import { extensionDigest } from "./extension-protocol";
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
async function waitFor(check: () => boolean | Promise<boolean>, label: string) { const until = Date.now() + 5000; while (Date.now() < until) {
    if (await check())
        return;
    await Bun.sleep(10);
} throw new Error(`Timed out: ${label}`); }
const canonical = (doc: Y.Doc) => decodeDraft(Y.encodeStateAsUpdate(doc)) as DocumentDraft;
function connect(client: Client, id: string) {
    class AuthSocket extends Socket {
        constructor(url: string) { super(url, { headers: { cookie: client.cookie, origin: fixture.origin } }); }
    }
    const websocket = new HocuspocusProviderWebsocket({ url: `${server.url.origin.replace("http:", "ws:")}/api/collaboration/${id}/1`, WebSocketPolyfill: AuthSocket, maxAttempts: 1, delay: 10, minDelay: 10, jitter: false });
    const doc = new Y.Doc(), provider = new HocuspocusProvider({ websocketProvider: websocket, name: `draft:${id}:1`, document: doc, token: "", flushDelay: false });
    provider.attach();
    return { doc, provider, async ready() { await waitFor(() => provider.isSynced && !provider.hasUnsyncedChanges, "sync"); }, async close() { provider.destroy(); websocket.destroy(); doc.destroy(); await Bun.sleep(20); } };
}
async function request(id: string, op: string, client: Client, body?: object, family = "text", generation = 1, headers: Record<string, string> = {}) {
    const response = await fetch(`${server.url.origin}/api/contents/${id}/${family}-operations/${op}${body ? "" : `?generation=${generation}`}`, { method: body ? "POST" : "GET", headers: { cookie: client.cookie, ...(body ? { "content-type": "application/json", origin: fixture.origin } : {}), ...headers }, ...(body ? { body: JSON.stringify(body) } : {}) });
    return { status: response.status, data: await response.json() };
}
async function setup(label: string) {
    const actor = await fixture.signup(label), org = await fixture.organization(actor.client, label), projectId = (await fixture.request(`/api/organizations/${org}/projects`, actor.client, { name: label, slug: label })).data.project.id as string;
    const auth = (await fixture.db `SELECT s.id::text,user_id::text,u.name,u.email,active_organization_id::text FROM sessions s JOIN users u ON u.id=s.user_id WHERE user_id=${actor.userId} AND kind='portal'`)[0] as Session;
    const bootstrap = buildBlankDraft("document", "Document", ""), doc = new Y.Doc();
    Y.applyUpdate(doc, bootstrap.state);
    const section = canonical(doc).sections[0]!.id, legacy = insertDocumentText(doc, { sectionId: section, beforeBlockId: null }, {});
    bootstrap.state = Y.encodeStateAsUpdate(doc);
    bootstrap.canonical = canonical(doc);
    doc.destroy();
    const content = await fixture.db.begin(tx => createContent(tx, auth, { id: projectId, organizationId: org }, bootstrap, "blank"));
    const peer = await fixture.signup(`${label}-peer`);
    await fixture.db `INSERT INTO organization_memberships(organization_id,user_id,role) VALUES (${org},${peer.userId},'member')`;
    expect((await fixture.request(`/api/projects/${projectId}/members`, actor.client, { userId: peer.userId })).status).toBe(200);
    return { actor, peer, org, projectId, auth, id: content.content.id as string, section, legacy };
}
function createBody(s: Awaited<ReturnType<typeof setup>>, revision = 1) { return { generation: 1, action: "create", blockId: null, placement: { sectionId: s.section, previousBlockId: null, nextBlockId: s.legacy }, expectedRevision: revision, expectedOperationId: null, expectedBodyDigest: null }; }
function inverse(operation: {
    blockId: string;
    operationId: string;
    bodyDigest: string;
    placement: unknown;
}, action = "remove", expected = operation.operationId) { return { generation: 1, action, blockId: operation.blockId, placement: operation.placement, expectedRevision: null, expectedOperationId: expected, expectedBodyDigest: operation.bodyDigest }; }
function write(doc: Y.Doc, id: string, text: string, origin: object = {}) { const body = getDocumentBody(doc, id), paragraph = body.get(0) as Y.XmlElement; doc.transact(() => { const value = new Y.XmlText(); value.insert(0, text); paragraph.insert(0, [value]); }, origin); }
async function stored(id: string) { return (await fixture.db `SELECT c.revision,d.encoded_state FROM contents c JOIN content_drafts d ON d.content_id=c.id WHERE c.id=${id}`)[0]; }
async function counts(id: string) { return { audits: (await fixture.db `SELECT id FROM audit_events WHERE target_id=${id}`).length, history: (await fixture.db `SELECT id FROM content_history WHERE content_id=${id}`).length, operations: (await fixture.db `SELECT id FROM document_text_operations WHERE content_id=${id}`).length }; }
test("semantic insertion body/move Undo and lifecycle Redo preserve the same nested identity and native body history", async () => {
    const s = await setup("text-history"), a = connect(s.actor.client, s.id), b = connect(s.peer.client, s.id), undo = new ActorDraftUndo(a.doc);
    try {
        await a.ready();
        await b.ready();
        const created = await request(s.id, crypto.randomUUID(), s.actor.client, createBody(s));
        expect(created.status).toBe(200);
        const operation = created.data.operation, id = operation.blockId;
        await waitFor(() => canonical(a.doc).sections[0]!.blocks.length === 2 && canonical(b.doc).sections[0]!.blocks.length === 2, "created fanout");
        const map = (a.doc.getMap("draft").get("blocks") as Y.Map<Y.Map<unknown>>).get(id), fragment = getDocumentBody(a.doc, id), peerFragment = getDocumentBody(b.doc, id);
        write(a.doc, id, "Own explanatory prose", undo.origin);
        undo.stopCapturing();
        await a.ready();
        const moveId = crypto.randomUUID(), move = { generation: 1, move: { blockId: id, source: documentBlockPlacement(canonical(a.doc), id), destination: { sectionId: s.section, previousBlockId: s.legacy, nextBlockId: null } }, expectedRevision: 3, expectedMoveOperationId: null };
        const moved = await request(s.id, moveId, s.actor.client, move, "move");
        expect(moved.status).toBe(200);
        await waitFor(() => canonical(a.doc).sections[0]!.blocks[1]?.id === id, "moved");
        const undoMoveId = crypto.randomUUID(), unmoved = await request(s.id, undoMoveId, s.actor.client, { generation: 1, move: { blockId: id, source: moved.data.operation.after, destination: moved.data.operation.before }, expectedRevision: null, expectedMoveOperationId: moveId }, "move");
        expect(unmoved.status).toBe(200);
        await waitFor(() => canonical(a.doc).sections[0]!.blocks[0]?.id === id, "inverse moved");
        undo.undo();
        await a.ready();
        const removed = await request(s.id, crypto.randomUUID(), s.actor.client, inverse(operation, "remove", undoMoveId));
        expect(removed.status).toBe(200);
        await waitFor(() => canonical(a.doc).sections[0]!.blocks.length === 1 && canonical(b.doc).sections[0]!.blocks.length === 1, "removed fanout");
        expect((a.doc.getMap("draft").get("blocks") as Y.Map<unknown>).get(id)).toBe(map);
        expect(map!.get("body")).toBe(fragment);
        const restored = await request(s.id, crypto.randomUUID(), s.actor.client, inverse({ ...operation, operationId: removed.data.operation.operationId }, "restore"));
        expect(restored.status).toBe(200);
        await waitFor(() => canonical(a.doc).sections[0]!.blocks.length === 2 && canonical(b.doc).sections[0]!.blocks.length === 2, "restored fanout");
        expect(getDocumentBody(a.doc, id)).toBe(fragment);
        expect(getDocumentBody(b.doc, id)).toBe(peerFragment);
        undo.redo();
        await a.ready();
        const bodyNode = (canonical(a.doc).sections[0]!.blocks[0]! as import("@ossie/shared").DocumentText).body.content[0];
        expect(bodyNode).toEqual({ type: "markdown", text: "Own explanatory prose" });
        const redoMove = await request(s.id, crypto.randomUUID(), s.actor.client, { ...move, expectedRevision: null, expectedMoveOperationId: undoMoveId }, "move");
        expect(redoMove.status).toBe(200);
        expect(redoMove.data.draft.sections[0].blocks[1].body.content[0].text).toBe("Own explanatory prose");
        const status = await request(s.id, operation.operationId, s.actor.client);
        expect(status.data.operation.revision).toBe(2);
        expect(status.data.content.revision).toBe(10);
        expect(decodeDraft(Buffer.from(status.data.stateBase64, "base64"))).toEqual(status.data.draft);
    }
    finally {
        undo.destroy();
        await a.close();
        await b.close();
    }
});
test("peer prose/digest substitution and structural away/back reject insertion inverse; unrelated peer edits survive", async () => {
    const s = await setup("text-peer-guards"), a = connect(s.actor.client, s.id), b = connect(s.peer.client, s.id);
    try {
        await a.ready();
        await b.ready();
        const created = await request(s.id, crypto.randomUUID(), s.actor.client, createBody(s)), operation = created.data.operation, id = operation.blockId;
        await waitFor(() => canonical(b.doc).sections[0]!.blocks.length === 2, "created");
        write(b.doc, id, "Peer prose");
        await b.ready();
        const before = await stored(s.id);
        expect((await request(s.id, crypto.randomUUID(), s.actor.client, inverse(operation))).status).toBe(409);
        const digest = extensionDigest(JSON.stringify((canonical(b.doc).sections[0]!.blocks[0]! as import("@ossie/shared").DocumentText).body));
        expect((await request(s.id, crypto.randomUUID(), s.actor.client, { ...inverse(operation), expectedBodyDigest: digest })).status).toBe(409);
        expect(await stored(s.id)).toEqual(before);
        const peerMove = await request(s.id, crypto.randomUUID(), s.peer.client, { generation: 1, move: { blockId: id, source: operation.placement, destination: { sectionId: s.section, previousBlockId: s.legacy, nextBlockId: null } }, expectedRevision: 3, expectedMoveOperationId: null }, "move");
        expect(peerMove.status).toBe(200);
        expect((await request(s.id, crypto.randomUUID(), s.peer.client, { generation: 1, move: { blockId: id, source: peerMove.data.operation.after, destination: operation.placement }, expectedRevision: 4, expectedMoveOperationId: null }, "move")).status).toBe(200);
        expect((await request(s.id, crypto.randomUUID(), s.actor.client, inverse(operation))).status).toBe(409);
        expect((await request(s.id, crypto.randomUUID(), s.peer.client, inverse(operation))).status).toBe(409);
        const second = await request(s.id, crypto.randomUUID(), s.actor.client, { ...createBody(s, 5), placement: { sectionId: s.section, previousBlockId: s.legacy, nextBlockId: null } });
        expect(second.status).toBe(200);
        await waitFor(() => canonical(b.doc).sections[0]!.blocks.length === 3, "second created");
        write(b.doc, s.legacy, "Unrelated peer body");
        await b.ready();
        const removed = await request(s.id, crypto.randomUUID(), s.actor.client, inverse(second.data.operation));
        expect(removed.status).toBe(200);
        expect(JSON.stringify(removed.data.draft)).toContain("Unrelated peer body");
        expect(JSON.stringify(removed.data.draft)).toContain("Peer prose");
    }
    finally {
        await a.close();
        await b.close();
    }
});
test("raw managed flags/removal/inactive-body edits reject without changing encoded bytes or audit", async () => {
    const s = await setup("text-raw-freeze"), a = connect(s.actor.client, s.id);
    try {
        await a.ready();
        const created = await request(s.id, crypto.randomUUID(), s.actor.client, createBody(s)), op = created.data.operation, id = op.blockId;
        for (const mutate of [(doc: Y.Doc) => { ((doc.getMap("draft").get("blocks") as Y.Map<Y.Map<unknown>>).get(id)!).delete("deleted"); }, (doc: Y.Doc) => { const root = doc.getMap("draft"), order = ((root.get("sections") as Y.Map<Y.Map<unknown>>).get(s.section)!.get("blockOrder") as Y.Array<string>); order.delete(0, 1); (root.get("blocks") as Y.Map<unknown>).delete(id); }]) {
            const initial = await stored(s.id), doc = new Y.Doc();
            Y.applyUpdate(doc, new Uint8Array(initial.encoded_state));
            const vector = Y.encodeStateVector(doc);
            mutate(doc);
            await expect(commitCollaborationUpdate(fixture.db, s.auth, s.id, 1, Y.encodeStateAsUpdate(doc, vector), initial.revision)).rejects.toThrow();
            doc.destroy();
            expect(await stored(s.id)).toEqual(initial);
        }
        expect((await request(s.id, crypto.randomUUID(), s.actor.client, inverse(op))).status).toBe(200);
        const initial = await stored(s.id), doc = new Y.Doc();
        Y.applyUpdate(doc, new Uint8Array(initial.encoded_state));
        const vector = Y.encodeStateVector(doc), block = (doc.getMap("draft").get("blocks") as Y.Map<Y.Map<unknown>>).get(id)!, body = block.get("body") as Y.XmlFragment, text = new Y.XmlText();
        text.insert(0, "Hidden peer mutation");
        (body.get(0) as Y.XmlElement).insert(0, [text]);
        await expect(commitCollaborationUpdate(fixture.db, s.auth, s.id, 1, Y.encodeStateAsUpdate(doc, vector), initial.revision)).rejects.toThrow();
        doc.destroy();
        expect(await stored(s.id)).toEqual(initial);
        expect(await counts(s.id)).toEqual({ audits: 3, history: 3, operations: 2 });
    }
    finally {
        await a.close();
    }
});
test("UUID recovery, final owner rollback, fresh authority and purge apply to Text lifecycle receipts", async () => {
    const s = await setup("text-recovery"), a = connect(s.actor.client, s.id);
    try {
        await a.ready();
        const id = crypto.randomUUID(), body = createBody(s), initial = await stored(s.id);
        await expect(commitDocumentTextOperation(fixture.db, s.auth, s.id, id, textProposal(body), 1, async () => { throw new Error("Synthetic owner loss"); })).rejects.toThrow("Synthetic owner loss");
        expect(await stored(s.id)).toEqual(initial);
        expect(await counts(s.id)).toEqual({ audits: 1, history: 1, operations: 0 });
        const created = await request(s.id, id, s.actor.client, body);
        expect(created.status).toBe(200);
        expect((await request(s.id, id, s.actor.client, body)).data.recovered).toBe(true);
        expect((await request(s.id, id, s.actor.client)).data.operation).toEqual(created.data.operation);
        expect(await counts(s.id)).toEqual({ audits: 2, history: 2, operations: 1 });
        expect((await request(s.id, id, s.actor.client, { ...body, expectedRevision: 99 })).status).toBe(409);
        expect((await request(s.id, id, { cookie: "" })).status).toBe(401);
        expect((await request(s.id, id, s.actor.client, body, "text", 1, { origin: "https://foreign.test" })).status).toBe(403);
        const foreign = await fixture.signup("text-foreign");
        expect((await request(s.id, id, foreign.client)).status).toBe(404);
        expect((await request(s.id, id, s.actor.client, undefined, "text", 2)).status).toBe(409);
        expect((await request(s.id, id, s.peer.client)).data.operation).toBeNull();
        await fixture.db `DELETE FROM project_memberships WHERE project_id=${s.projectId} AND user_id=${s.peer.userId}`;
        expect((await request(s.id, id, s.peer.client)).status).toBe(404);
        await a.close();
        await fixture.db.begin(tx => purgeProjectContents(tx, s.projectId));
        const tombstone = (await fixture.db `SELECT project_id,content_id,generation,block_id,action,placement,body_digest,proposal_digest,revision FROM document_text_operations WHERE operation_id=${id}::uuid`)[0];
        expect(Object.values(tombstone).every(value => value === null)).toBe(true);
    }
    finally {
        await a.close();
    }
});
test("first-Text streamed status waits for its exact receipt; cold/non-owner routes never report unsafe absence", async () => {
    const s = await setup("text-first-stream"), created = await fixture.request(`/api/projects/${s.projectId}/contents`, s.actor.client, { operationId: crypto.randomUUID(), kind: "document", title: "Blank", summary: "" }), id = created.data.content.id, sectionId = created.data.draft.sections[0].id, op = crypto.randomUUID();
    const body = { generation: 1, action: "create", blockId: null, placement: { sectionId, previousBlockId: null, nextBlockId: null }, expectedRevision: 1, expectedOperationId: null, expectedBodyDigest: null };
    expect((await request(id, op, s.actor.client, body)).status).toBe(503);
    expect((await request(id, op, s.actor.client)).data.operation).toBeNull();
    const other = await createCollaboration(fixture.db, fixture.origin);
    try {
        const api = createApi(fixture.db, fixture.origin, undefined, other), response = await api(new Request(`${fixture.origin}/api/contents/${id}/text-operations/${op}?generation=1`, { headers: { cookie: s.actor.client.cookie } }));
        expect(response.status).toBe(503);
        expect(await response.json()).not.toHaveProperty("operation");
    }
    finally {
        await other.close();
    }
    const a = connect(s.actor.client, id);
    let controller!: ReadableStreamDefaultController<Uint8Array>;
    try {
        await a.ready();
        const encoded = JSON.stringify(body), entered = new Promise<void>(resolve => { admitted = resolve; }), stream = new ReadableStream<Uint8Array>({ start(c) { controller = c; c.enqueue(new TextEncoder().encode(encoded.slice(0, 20))); } });
        const pending = fetch(`${server.url.origin}/api/contents/${id}/text-operations/${op}`, { method: "POST", headers: { cookie: s.actor.client.cookie, origin: fixture.origin, "content-type": "application/json" }, body: stream });
        await entered;
        let resolved = false;
        const status = request(id, op, s.actor.client).then(result => { resolved = true; return result; });
        await Bun.sleep(50);
        expect(resolved).toBe(false);
        controller.enqueue(new TextEncoder().encode(encoded.slice(20)));
        controller.close();
        expect((await pending).status).toBe(200);
        const recovered = await status;
        expect(recovered.status).toBe(200);
        expect(recovered.data.operation.operationId).toBe(op);
        expect(recovered.data.draft.sections[0].blocks).toHaveLength(1);
        expect(await counts(id)).toEqual({ audits: 2, history: 2, operations: 1 });
    }
    finally {
        admitted = null;
        try {
            controller.close();
        }
        catch { }
        await a.close();
    }
});

function modernCreate(s: Awaited<ReturnType<typeof setup>>, revision = 1) {
    const { expectedBodyDigest: _legacy, ...body } = createBody(s, revision);
    return { ...body, sourceOperationId: null };
}
function modernInverse(operation: {
    blockId: string;
    operationId: string;
    placement: unknown;
}, source: string, action = 'restore') {
    return { generation: 1, action, blockId: operation.blockId, placement: operation.placement, expectedRevision: null, sourceOperationId: source, expectedOperationId: operation.operationId };
}
test.each(['managed', 'legacy'] as const)('Member deletes %s rich Text with authoritative snapshot and retained fragment', async (kind) => {
    const s = await setup(`text-delete-${kind}`), a = connect(s.actor.client, s.id), b = connect(s.peer.client, s.id);
    try {
        await a.ready();
        await b.ready();
        const created = kind === 'managed' ? await request(s.id, crypto.randomUUID(), s.actor.client, modernCreate(s)) : null;
        if (created)
            expect(created.status).toBe(200);
        const id = created?.data.operation.blockId ?? s.legacy;
        await waitFor(() => canonical(a.doc).sections[0]!.blocks.some(block => block.id === id), 'target exists');
        const map = (a.doc.getMap('draft').get('blocks') as Y.Map<Y.Map<unknown>>).get(id)!, body = getDocumentBody(a.doc, id);
        a.doc.transact(() => { const paragraph = new Y.XmlElement('paragraph'), text = new Y.XmlText(); text.insert(0, '  Exact rich reviewed prose  ', { bold: {}, italic: {} }); paragraph.insert(0, [text]); body.delete(0, body.length); body.insert(0, [paragraph]); });
        await a.ready();
        const expected = (canonical(a.doc).sections[0]!.blocks.find(block => block.id === id) as import('@ossie/shared').DocumentText).body;
        const reviewed = { generation: 1, action: 'delete', blockId: id, placement: documentBlockPlacement(canonical(a.doc), id), expectedRevision: (await stored(s.id)).revision, sourceOperationId: null, expectedOperationId: null };
        const op = crypto.randomUUID(), deleted = await request(s.id, op, s.peer.client, reviewed);
        expect(deleted.status).toBe(200);
        expect(deleted.data.operation).toMatchObject({ action: 'delete', sourceOperationId: null, bodyDigest: extensionDigest(JSON.stringify(expected)) });
        expect(Object.keys(deleted.data.operation)).toHaveLength(8);
        const original = (await fixture.db `SELECT initial_body,causal_anchor::text FROM document_text_operations WHERE operation_id=${op}::uuid`)[0];
        expect(original.initial_body).toEqual(expected);
        expect(original.causal_anchor).toBe((await fixture.db `SELECT sequence::text FROM document_text_watermarks WHERE content_id=${s.id} AND block_id=${id} AND actor_id=${s.peer.userId}`)[0].sequence);
        expect((await request(s.id, crypto.randomUUID(), s.actor.client, modernInverse(deleted.data.operation, op))).status).toBe(409);
        const restored = await request(s.id, crypto.randomUUID(), s.peer.client, modernInverse(deleted.data.operation, op));
        expect(restored.status).toBe(200);
        await waitFor(() => canonical(a.doc).sections[0]!.blocks.some(block => block.id === id), 'restored');
        expect((a.doc.getMap('draft').get('blocks') as Y.Map<unknown>).get(id)).toBe(map);
        expect(getDocumentBody(a.doc, id)).toBe(body);
        expect(map.get('deleted')).toBe(false);
        expect((await request(s.id, crypto.randomUUID(), s.peer.client, modernInverse(restored.data.operation, op, 'remove'))).status).toBe(200);
        expect((await request(s.id, op, s.peer.client, reviewed)).data.recovered).toBe(true);
        expect((await request(s.id, op, s.peer.client)).data.operation).toEqual(deleted.data.operation);
    }
    finally {
        await a.close();
        await b.close();
    }
});
function modernDelete(s: Awaited<ReturnType<typeof setup>>, id: string, placement: unknown, revision: number) {
    return { generation: 1, action: 'delete', blockId: id, placement, expectedRevision: revision, sourceOperationId: null, expectedOperationId: null };
}
function replaceRich(doc: Y.Doc, id: string, value: string) {
    const body = getDocumentBody(doc, id), paragraph = new Y.XmlElement('paragraph'), text = new Y.XmlText();
    if (value) {
        text.insert(0, value, { bold: {} });
        paragraph.insert(0, [text]);
    }
    body.delete(0, body.length);
    body.insert(0, [paragraph]);
}
async function otherRequest(path: string, client: Client, body: object) {
    const response = await fetch(server.url.origin + path, { method: 'POST', headers: { cookie: client.cookie, origin: fixture.origin, 'content-type': 'application/json' }, body: JSON.stringify(body) });
    return { status: response.status, data: await response.json() };
}
test('legacy Text wire, digest and seven-key receipt remain legacy while modern originals are source-linked', async () => {
    const s = await setup('text-protocol-compat'), a = connect(s.actor.client, s.id);
    try {
        await a.ready();
        const op = crypto.randomUUID(), legacy = createBody(s), created = await request(s.id, op, s.actor.client, legacy);
        expect(created.status).toBe(200);
        expect(Object.keys(created.data.operation)).toHaveLength(7);
        expect(created.data.operation).not.toHaveProperty('sourceOperationId');
        const row = (await fixture.db `SELECT protocol,proposal_digest,initial_body,causal_anchor,source_operation_id FROM document_text_operations WHERE operation_id=${op}::uuid`)[0];
        expect(row).toEqual({ protocol: 'legacy', proposal_digest: extensionDigest(JSON.stringify({ contentId: s.id, ...textProposal(legacy) })), initial_body: null, causal_anchor: null, source_operation_id: null });
        expect((await request(s.id, crypto.randomUUID(), s.actor.client, modernInverse(created.data.operation, op, 'remove'))).status).toBe(409);
        const removed = await request(s.id, crypto.randomUUID(), s.actor.client, inverse(created.data.operation));
        expect(removed.status).toBe(200);
        expect(Object.keys(removed.data.operation)).toHaveLength(7);
        expect((await request(s.id, crypto.randomUUID(), s.actor.client, inverse(removed.data.operation, 'restore'))).status).toBe(200);
        expect((await request(s.id, op, s.actor.client, legacy)).data.operation).toEqual(created.data.operation);
    }
    finally {
        await a.close();
    }
});
for (const effect of ['equal-ownership', 'native-roundtrip', 'transient'] as const) {
    test(`modern deletion body barrier handles ${effect} despite later own body rewrite`, async () => {
        const s = await setup(`text-delete-causal-${effect}`), a = connect(s.actor.client, s.id), b = connect(s.peer.client, s.id);
        try {
            await a.ready();
            await b.ready();
            const created = await request(s.id, crypto.randomUUID(), s.actor.client, modernCreate(s)), id = created.data.operation.blockId;
            expect(created.status).toBe(200);
            await waitFor(() => canonical(a.doc).sections[0]!.blocks.length === 2 && canonical(b.doc).sections[0]!.blocks.length === 2, 'created');
            a.doc.transact(() => replaceRich(a.doc, id, 'Reviewed body'));
            await a.ready();
            await waitFor(() => JSON.stringify(canonical(b.doc)).includes('Reviewed body'), 'body synced');
            const op = crypto.randomUUID(), deleted = await request(s.id, op, s.actor.client, modernDelete(s, id, documentBlockPlacement(canonical(a.doc), id), (await stored(s.id)).revision));
            expect(deleted.status).toBe(200);
            const anchor = (await fixture.db `SELECT causal_anchor::text FROM document_text_operations WHERE operation_id=${op}::uuid`)[0].causal_anchor;
            const restored = await request(s.id, crypto.randomUUID(), s.actor.client, modernInverse(deleted.data.operation, op));
            expect(restored.status).toBe(200);
            await waitFor(() => canonical(a.doc).sections[0]!.blocks.length === 2 && canonical(b.doc).sections[0]!.blocks.length === 2, 'restored');
            const before = await counts(s.id), revision = (await stored(s.id)).revision;
            if (effect === 'equal-ownership') {
                b.doc.transact(() => replaceRich(b.doc, id, 'Reviewed body'));
                await b.ready();
                await waitFor(async () => !!(await fixture.db `SELECT id FROM document_text_watermarks WHERE content_id=${s.id} AND actor_id=${s.peer.userId} AND sequence>${anchor}::bigint`)[0], 'foreign ownership');
            }
            else {
                const paragraph = getDocumentBody(b.doc, id).get(0) as Y.XmlElement, text = paragraph.get(0) as Y.XmlText;
                if (effect === 'native-roundtrip') {
                    const manager = new ActorDraftUndo(b.doc);
                    try {
                        b.doc.transact(() => text.insert(0, 'Peer '), manager.origin);
                        await b.ready();
                        manager.undo();
                        await b.ready();
                    }
                    finally {
                        manager.destroy();
                    }
                }
                else {
                    b.doc.transact(() => { text.insert(0, 'temporary'); text.delete(0, 9); });
                    await b.ready();
                }
            }
            if (effect !== 'native-roundtrip') {
                expect((await stored(s.id)).revision).toBe(revision);
                expect(await counts(s.id)).toEqual(before);
            }
            await waitFor(() => Buffer.from(Y.encodeStateVector(a.doc)).equals(Buffer.from(Y.encodeStateVector(b.doc))), 'effects synced');
            a.doc.transact(() => replaceRich(a.doc, id, 'Reviewed body'));
            await a.ready();
            expect((await fixture.db `SELECT causal_anchor::text FROM document_text_operations WHERE operation_id=${op}::uuid`)[0].causal_anchor).toBe(anchor);
            expect((await request(s.id, crypto.randomUUID(), s.actor.client, modernInverse(restored.data.operation, op, 'remove'))).status).toBe(effect === 'transient' ? 200 : 409);
        }
        finally {
            await a.close();
            await b.close();
        }
    });
}
test('empty adopted Text, original orientation, hidden ownership and raw adoption are strict', async () => {
    const s = await setup('text-delete-empty'), a = connect(s.actor.client, s.id);
    try {
        await a.ready();
        const before = await stored(s.id), scratch = new Y.Doc();
        try {
            Y.applyUpdate(scratch, new Uint8Array(before.encoded_state));
            const vector = Y.encodeStateVector(scratch);
            (scratch.getMap('draft').get('blocks') as Y.Map<Y.Map<unknown>>).get(s.legacy)!.set('deleted', false);
            await expect(commitCollaborationUpdate(fixture.db, s.auth, s.id, 1, Y.encodeStateAsUpdate(scratch, vector), before.revision)).rejects.toThrow();
        }
        finally {
            scratch.destroy();
        }
        const createdId = crypto.randomUUID(), created = await request(s.id, createdId, s.actor.client, modernCreate(s));
        expect(created.status).toBe(200);
        const op = crypto.randomUUID(), deleted = await request(s.id, op, s.actor.client, modernDelete(s, created.data.operation.blockId, created.data.operation.placement, 2));
        expect(deleted.status).toBe(200);
        expect((await request(s.id, crypto.randomUUID(), s.actor.client, modernInverse(deleted.data.operation, createdId))).status).toBe(409);
        const hidden = await stored(s.id), raw = new Y.Doc();
        try {
            Y.applyUpdate(raw, new Uint8Array(hidden.encoded_state));
            const vector = Y.encodeStateVector(raw), block = (raw.getMap('draft').get('blocks') as Y.Map<Y.Map<unknown>>).get(created.data.operation.blockId)!;
            const fragment = block.get('body') as Y.XmlFragment;
            fragment.delete(0, fragment.length);
            fragment.insert(0, [new Y.XmlElement('paragraph')]);
            await expect(commitCollaborationUpdate(fixture.db, s.auth, s.id, 1, Y.encodeStateAsUpdate(raw, vector), hidden.revision)).rejects.toThrow();
            expect(await stored(s.id)).toEqual(hidden);
        }
        finally {
            raw.destroy();
        }
        const restored = await request(s.id, crypto.randomUUID(), s.actor.client, modernInverse(deleted.data.operation, op));
        expect(restored.status).toBe(200);
        expect((await request(s.id, crypto.randomUUID(), s.actor.client, modernInverse(restored.data.operation, createdId, 'remove'))).status).toBe(200);
        const adopted = await request(s.id, crypto.randomUUID(), s.peer.client, modernDelete(s, s.legacy, { sectionId: s.section, previousBlockId: null, nextBlockId: null }, (await stored(s.id)).revision));
        expect(adopted.status).toBe(200);
        expect((await fixture.db `SELECT asset_id FROM media_references WHERE project_id=${s.projectId}`).length).toBe(0);
    }
    finally {
        await a.close();
    }
});
test('modern Text review rejects caller body/stale gap and occupied inverse gap without rebasing', async () => {
    const s = await setup('text-delete-review'), a = connect(s.actor.client, s.id);
    try {
        await a.ready();
        const created = await request(s.id, crypto.randomUUID(), s.actor.client, modernCreate(s)), id = created.data.operation.blockId, reviewed = modernDelete(s, id, created.data.operation.placement, 2);
        await waitFor(() => canonical(a.doc).sections[0]!.blocks.length === 2, 'created');
        write(a.doc, id, 'Changed body');
        await a.ready();
        const before = await counts(s.id);
        expect((await request(s.id, crypto.randomUUID(), s.actor.client, reviewed)).status).toBe(409);
        expect((await request(s.id, crypto.randomUUID(), s.actor.client, { ...reviewed, body: {} })).status).toBe(422);
        expect((await request(s.id, crypto.randomUUID(), s.actor.client, { ...reviewed, expectedRevision: 3, placement: { ...created.data.operation.placement, nextBlockId: null } })).status).toBe(409);
        expect(await counts(s.id)).toEqual(before);
        const op = crypto.randomUUID(), deleted = await request(s.id, op, s.actor.client, { ...reviewed, expectedRevision: 3 });
        expect(deleted.status).toBe(200);
        expect((await request(s.id, crypto.randomUUID(), s.peer.client, modernCreate(s, 4))).status).toBe(200);
        const occupied = await counts(s.id);
        expect((await request(s.id, crypto.randomUUID(), s.actor.client, modernInverse(deleted.data.operation, op))).status).toBe(409);
        expect(await counts(s.id)).toEqual(occupied);
    }
    finally {
        await a.close();
    }
});
test('modern and legacy exact Text receipts recover cold after Restore under current authority', async () => {
    const s = await setup('text-delete-recovery'), a = connect(s.actor.client, s.id);
    let legacy!: Awaited<ReturnType<typeof request>>, modern!: Awaited<ReturnType<typeof request>>, legacyBody!: ReturnType<typeof createBody>, modernBody!: ReturnType<typeof modernDelete>;
    const legacyId = crypto.randomUUID(), modernId = crypto.randomUUID();
    try {
        await a.ready();
        legacyBody = createBody(s);
        legacy = await request(s.id, legacyId, s.actor.client, legacyBody);
        expect(legacy.status).toBe(200);
        modernBody = modernDelete(s, legacy.data.operation.blockId, legacy.data.operation.placement, 2);
        modern = await request(s.id, modernId, s.peer.client, modernBody);
        expect(modern.status).toBe(200);
    }
    finally {
        await a.close();
    }
    expect((await request(s.id, modernId, s.peer.client, modernBody)).data.recovered).toBe(true);
    const point = (await fixture.db `SELECT id::text FROM content_history WHERE content_id=${s.id} AND revision=2`)[0].id;
    expect((await otherRequest(`/api/contents/${s.id}/restore-operations/${crypto.randomUUID()}`, s.actor.client, { historyId: point, expectedGeneration: 1, expectedRevision: 3, confirmation: true })).status).toBe(200);
    for (const [id, client, body, original] of [[legacyId, s.actor.client, legacyBody, legacy], [modernId, s.peer.client, modernBody, modern]] as const) {
        const replay = await request(s.id, id, client, body);
        expect(replay.status).toBe(200);
        expect(replay.data.content.generation).toBe(2);
        expect(replay.data.operation).toEqual(original.data.operation);
        expect((await request(s.id, id, client)).data.operation).toEqual(original.data.operation);
    }
    await fixture.db `DELETE FROM project_memberships WHERE project_id=${s.projectId} AND user_id=${s.peer.userId}`;
    expect((await request(s.id, modernId, s.peer.client)).status).toBe(404);
});
test('modern Text deletion final lease/session/audit failure rolls back watermark, receipt and bytes; purge is strict', async () => {
    const s = await setup('text-delete-rollback'), a = connect(s.actor.client, s.id);
    let resumed: ReturnType<typeof connect> | undefined;
    try {
        await a.ready();
        const created = await request(s.id, crypto.randomUUID(), s.actor.client, modernCreate(s)), body = textProposal(modernDelete(s, created.data.operation.blockId, created.data.operation.placement, 2));
        const initial = await stored(s.id), before = await counts(s.id), anchor = (await fixture.db `SELECT sequence::text FROM document_text_watermarks WHERE content_id=${s.id} AND block_id=${created.data.operation.blockId}`)[0].sequence;
        let reached = false;
        await expect(commitDocumentTextOperation(fixture.db, s.auth, s.id, crypto.randomUUID(), body, 2, async () => { reached = true; throw Error('Synthetic Text lease loss'); })).rejects.toThrow('Synthetic Text lease loss');
        expect(reached).toBe(true);
        reached = false;
        await fixture.db `UPDATE sessions SET expires_at=clock_timestamp()+interval '500 milliseconds' WHERE id=${s.auth.id}`;
        await expect(commitDocumentTextOperation(fixture.db, s.auth, s.id, crypto.randomUUID(), body, 2, async () => { reached = true; await Bun.sleep(600); })).rejects.toThrow();
        expect(reached).toBe(true);
        await fixture.db `UPDATE sessions SET expires_at=clock_timestamp()+interval '1 day' WHERE id=${s.auth.id}`;
        resumed = connect(s.actor.client, s.id);
        await resumed.ready();
        await fixture.db.unsafe(`CREATE FUNCTION reject_text_delete_audit() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN IF NEW.operation='content.draft.text_deleted' THEN RAISE EXCEPTION 'synthetic rollback'; END IF; RETURN NEW; END $$`);
        await fixture.db.unsafe('CREATE TRIGGER reject_text_delete_audit BEFORE INSERT ON audit_events FOR EACH ROW EXECUTE FUNCTION reject_text_delete_audit()');
        try {
            expect((await request(s.id, crypto.randomUUID(), s.actor.client, body)).status).toBe(503);
        }
        finally {
            await fixture.db.unsafe('DROP TRIGGER reject_text_delete_audit ON audit_events');
            await fixture.db.unsafe('DROP FUNCTION reject_text_delete_audit()');
        }
        expect(await stored(s.id)).toEqual(initial);
        expect(await counts(s.id)).toEqual(before);
        expect((await fixture.db `SELECT sequence::text FROM document_text_watermarks WHERE content_id=${s.id} AND block_id=${created.data.operation.blockId}`)[0].sequence).toBe(anchor);
        const op = crypto.randomUUID();
        expect((await request(s.id, op, s.actor.client, body)).status).toBe(200);
        for (const field of ['protocol', 'initial_body', 'causal_anchor', 'generation', 'action', 'body_digest', 'proposal_digest', 'revision']) {
            const invalid = async () => { await fixture.db.unsafe(`UPDATE document_text_operations SET ${field}=NULL WHERE operation_id='${op}'`); };
            await expect(invalid()).rejects.toThrow();
        }
        await a.close();
        await resumed.close();
        await fixture.db.begin(tx => purgeProjectContents(tx, s.projectId));
        expect((await fixture.db `SELECT id FROM document_text_watermarks WHERE content_id=${s.id}`).length).toBe(0);
        const row = (await fixture.db `SELECT * FROM document_text_operations WHERE operation_id=${op}::uuid`)[0];
        for (const field of ['project_id', 'content_id', 'generation', 'block_id', 'action', 'placement', 'body_digest', 'proposal_digest', 'revision', 'protocol', 'source_operation_id', 'initial_body', 'causal_anchor'])
            expect(row[field]).toBeNull();
    }
    finally {
        if (!a.doc.isDestroyed)
            await a.close();
        if (resumed && !resumed.doc.isDestroyed)
            await resumed.close();
    }
});
for (const sourceAction of ['create', 'delete'] as const)
    for (const effect of ['lifecycle', 'move'] as const) {
        test(`modern Text ${sourceAction} inverse refuses foreign ${effect} masked by a later own move`, async () => {
            const s = await setup(`text-delete-barrier-${sourceAction}-${effect}`), a = connect(s.actor.client, s.id);
            try {
                await a.ready();
                const createId = crypto.randomUUID(), created = await request(s.id, createId, s.actor.client, modernCreate(s));
                expect(created.status).toBe(200);
                const id = created.data.operation.blockId;
                let source = created, sourceId = createId;
                if (sourceAction === 'delete') {
                    sourceId = crypto.randomUUID();
                    source = await request(s.id, sourceId, s.actor.client, modernDelete(s, id, created.data.operation.placement, 2));
                    expect(source.status).toBe(200);
                    expect((await request(s.id, crypto.randomUUID(), s.actor.client, modernInverse(source.data.operation, sourceId))).status).toBe(200);
                }
                const A = created.data.operation.placement, B = { sectionId: s.section, previousBlockId: s.legacy, nextBlockId: null };
                if (effect === 'lifecycle') {
                    const peerId = crypto.randomUUID(), peerDelete = await request(s.id, peerId, s.peer.client, modernDelete(s, id, A, (await stored(s.id)).revision));
                    expect(peerDelete.status).toBe(200);
                    expect((await request(s.id, crypto.randomUUID(), s.peer.client, modernInverse(peerDelete.data.operation, peerId))).status).toBe(200);
                }
                else
                    for (const [from, to] of [[A, B], [B, A]])
                        expect((await request(s.id, crypto.randomUUID(), s.peer.client, { generation: 1, move: { blockId: id, source: from, destination: to }, expectedRevision: (await stored(s.id)).revision, expectedMoveOperationId: null }, 'move')).status).toBe(200);
                const own = crypto.randomUUID();
                expect((await request(s.id, own, s.actor.client, { generation: 1, move: { blockId: id, source: A, destination: B }, expectedRevision: (await stored(s.id)).revision, expectedMoveOperationId: null }, 'move')).status).toBe(200);
                const before = await counts(s.id);
                expect((await request(s.id, crypto.randomUUID(), s.actor.client, { ...modernInverse(source.data.operation, sourceId, 'remove'), placement: B, expectedOperationId: own })).status).toBe(409);
                expect(await counts(s.id)).toEqual(before);
                expect((await request(s.id, crypto.randomUUID(), s.actor.client, modernDelete(s, id, B, (await stored(s.id)).revision))).status).toBe(200);
            }
            finally {
                await a.close();
            }
        });
    }
test('legacy seven-field inverse cannot bypass a modern creation causal fence after equal body rewrite and own move', async () => {
    const s = await setup('text-modern-legacy-bypass'), a = connect(s.actor.client, s.id), b = connect(s.peer.client, s.id);
    try {
        await a.ready();
        await b.ready();
        const created = await request(s.id, crypto.randomUUID(), s.actor.client, modernCreate(s)), id = created.data.operation.blockId;
        expect(created.status).toBe(200);
        await waitFor(() => canonical(a.doc).sections[0]!.blocks.length === 2 && canonical(b.doc).sections[0]!.blocks.length === 2, 'created');
        const rewriteEqualBody = (doc: Y.Doc) => {
            const body = getDocumentBody(doc, id), source = (body.get(0) as Y.XmlElement).clone();
            body.delete(0, body.length); body.insert(0, [source]);
        };
        b.doc.transact(() => rewriteEqualBody(b.doc));
        await b.ready();
        await waitFor(async () => !!(await fixture.db `SELECT id FROM document_text_watermarks WHERE content_id=${s.id} AND actor_id=${s.peer.userId}`)[0], 'peer equal ownership');
        await waitFor(() => Buffer.from(Y.encodeStateVector(a.doc)).equals(Buffer.from(Y.encodeStateVector(b.doc))), 'peer synced');
        a.doc.transact(() => rewriteEqualBody(a.doc));
        await a.ready();
        const own = crypto.randomUUID(), destination = { sectionId: s.section, previousBlockId: s.legacy, nextBlockId: null };
        expect((await request(s.id, own, s.actor.client, { generation: 1, move: { blockId: id, source: created.data.operation.placement, destination }, expectedRevision: 2, expectedMoveOperationId: null }, 'move')).status).toBe(200);
        const before = await counts(s.id);
        expect((await request(s.id, crypto.randomUUID(), s.actor.client, { ...inverse(created.data.operation, 'remove', own), placement: destination })).status).toBe(409);
        expect(await counts(s.id)).toEqual(before);
    }
    finally {
        await a.close();
        await b.close();
    }
});
