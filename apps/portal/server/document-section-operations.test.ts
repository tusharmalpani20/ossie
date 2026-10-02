import { afterAll, beforeAll, expect, test } from "bun:test";
import * as Y from "yjs";
import { HocuspocusProvider, HocuspocusProviderWebsocket } from "@hocuspocus/provider";
import { ActorDraftUndo, buildCaptureDraft, createId, decodeDraft, documentBlockPlacement, getDocumentBody, insertDocumentText, type DocumentDraft } from "@ossie/shared";
import { createHttpFixture, type Client } from "./http-test-fixture";
import { createApi } from "./api";
import { createCollaboration } from "./collaboration";
import { createContent, purgeProjectContents } from "./content-store";
import { commitDocumentSectionOperation, sectionProposal } from "./document-section-operations";
import { extensionDigest } from "./extension-protocol";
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
    const response = await fetch(`${server.url.origin}/api/contents/${id}/section-operations/${op}${body ? "" : `?generation=${generation}`}`, {
        method: body ? "POST" : "GET", headers: { cookie: client.cookie, ...(body ? { "content-type": "application/json", origin: fixture.origin } : {}), ...headers }, ...(body ? { body: JSON.stringify(body) } : {})
    });
    return { status: response.status, data: await response.json() };
}
async function setup(label: string, threeSections = false) {
    const actor = await fixture.signup(label), org = await fixture.organization(actor.client, label);
    const projectId = (await fixture.request(`/api/organizations/${org}/projects`, actor.client, { name: label, slug: label })).data.project.id as string;
    const auth = (await fixture.db `SELECT s.id::text,user_id::text,u.name,u.email,active_organization_id::text FROM sessions s JOIN users u ON u.id=s.user_id WHERE user_id=${actor.userId} AND kind='portal'`)[0] as Session;
    const assets: string[] = [];
    for (let i = 0; i < 2; i++)
        assets.push((await fixture.db `INSERT INTO media_assets(project_id,creator_id,filename,title,mime_type,width,height,byte_size,sha256,original_key,thumbnail_key)
    VALUES (${projectId},${actor.userId},'synthetic.png','Synthetic','image/png',800,600,10,${(crypto.randomUUID() + crypto.randomUUID()).replaceAll('-', '')},${(crypto.randomUUID() + crypto.randomUUID()).replaceAll('-', '').slice(0, 48)},${(crypto.randomUUID() + crypto.randomUUID()).replaceAll('-', '').slice(0, 48)}) RETURNING id::text`)[0].id);
    const bootstrap = buildCaptureDraft("document", "Document", "", assets.map((assetId, i) => ({ assetId, width: 800, height: 600, instruction: `Step ${i + 1}`, altText: `Image ${i + 1}`, sourceUrl: null, click: { x: .5, y: .5 } })));
    const doc = new Y.Doc();
    Y.applyUpdate(doc, bootstrap.state);
    const first = canonical(doc).sections[0]!, textId = insertDocumentText(doc, { sectionId: first.id, beforeBlockId: first.blocks[1]!.id }, {}), second = createId();
    const root = doc.getMap("draft"), title = new Y.Text();
    title.insert(0, "Empty section");
    (root.get("sections") as Y.Map<unknown>).set(second, new Y.Map<unknown>([["id", second], ["title", title], ["blockOrder", new Y.Array<string>()]]));
    (root.get("sectionOrder") as Y.Array<string>).push([second]);
    const third = createId();
    if (threeSections) {
        const title = new Y.Text();
        title.insert(0, "Third section");
        (root.get("sections") as Y.Map<unknown>).set(third, new Y.Map<unknown>([["id", third], ["title", title], ["blockOrder", new Y.Array<string>()]]));
        (root.get("sectionOrder") as Y.Array<string>).push([third]);
    }
    bootstrap.state = Y.encodeStateAsUpdate(doc);
    bootstrap.canonical = canonical(doc);
    doc.destroy();
    const created = await fixture.db.begin(tx => createContent(tx, auth, { id: projectId, organizationId: org }, bootstrap, "capture", assets));
    const other = await fixture.signup(`${label}-member`);
    await fixture.db `INSERT INTO organization_memberships(organization_id,user_id,role) VALUES (${org},${other.userId},'member')`;
    expect((await fixture.request(`/api/projects/${projectId}/members`, actor.client, { userId: other.userId })).status).toBe(200);
    return { actor, other, auth, org, projectId, id: created.content.id as string, assets, first: first.id, second, third, textId, blocks: bootstrap.canonical.kind === 'document' ? bootstrap.canonical.sections[0]!.blocks.map(b => b.id) : [] };
}
function placement(doc: Y.Doc, id: string) { const sections = canonical(doc).sections, index = sections.findIndex(s => s.id === id); return { previousSectionId: sections[index - 1]?.id ?? null, nextSectionId: sections[index + 1]?.id ?? null }; }
function createProposal(s: {
    second: string;
}, revision = 1) { return { generation: 1, action: "create", sectionId: null, title: "Notes", placement: { previousSectionId: s.second, nextSectionId: null }, expectedRevision: revision, expectedOperationId: null, expectedTitleDigest: null }; }
function inverse(operation: {
    sectionId: string;
    placement: unknown;
    operationId: string;
    titleDigest: string;
}, action: "remove" | "restore", expectedOperationId = operation.operationId) { return { generation: 1, action, sectionId: operation.sectionId, title: null, placement: operation.placement, expectedRevision: null, expectedOperationId, expectedTitleDigest: operation.titleDigest }; }
async function counts(id: string) { return { history: (await fixture.db `SELECT id FROM content_history WHERE content_id=${id}`).length, audit: (await fixture.db `SELECT id FROM audit_events WHERE target_id=${id}`).length, operations: (await fixture.db `SELECT id FROM document_section_operations WHERE content_id=${id}`).length }; }
test("Section lifecycle and native title/move Undo preserve the original nested identity", async () => {
    const s = await setup("section-life"), a = connect(s.actor.client, s.id), b = connect(s.other.client, s.id);
    let actor: ActorDraftUndo | null = null;
    try {
        await a.ready();
        await b.ready();
        const op = crypto.randomUUID(), body = createProposal(s), created = await request(s.id, op, s.actor.client, body);
        expect(created.status).toBe(200);
        const record = created.data.operation;
        expect(record).toMatchObject({ operationId: op, action: "create", revision: 2, generation: 1 });
        await waitFor(() => canonical(a.doc).sections.length === 3 && canonical(b.doc).sections.length === 3, "creation fanout");
        const sections = a.doc.getMap("draft").get("sections") as Y.Map<Y.Map<unknown>>, section = sections.get(record.sectionId)!, title = section.get("title"), order = section.get("blockOrder");
        expect((await request(s.id, op, s.actor.client, body)).data.recovered).toBe(true);
        expect(await counts(s.id)).toEqual({ history: 2, audit: 2, operations: 1 });
        expect((await request(s.id, op, s.other.client)).data.operation).toBeNull();
        actor = new ActorDraftUndo(a.doc);
        actor.edit({ type: "section", id: record.sectionId, field: "title" }, "Edited Notes");
        actor.stopCapturing();
        await waitFor(() => !a.provider.hasUnsyncedChanges && canonical(b.doc).sections[2]!.title === "Edited Notes", "native title saved");
        const moved = await moveSection(s.id, s.actor.client, { sectionId: record.sectionId, source: record.placement, destination: { previousSectionId: null, nextSectionId: s.first } }, 3);
        expect(moved.status).toBe(200);
        const unmove = await moveSection(s.id, s.actor.client, { sectionId: record.sectionId, source: moved.data.operation.after, destination: moved.data.operation.before }, null, moved.data.operation.operationId);
        expect(unmove.status).toBe(200);
        await waitFor(() => canonical(a.doc).sections[2]?.id === record.sectionId, "unmoved");
        actor.undo();
        await waitFor(() => !a.provider.hasUnsyncedChanges && canonical(b.doc).sections[2]!.title === "Notes", "native title Undo");
        const removed = await request(s.id, crypto.randomUUID(), s.actor.client, inverse(record, "remove", unmove.data.operation.operationId));
        expect(removed.status).toBe(200);
        await waitFor(() => canonical(a.doc).sections.length === 2, "removed");
        expect((await request(s.id, crypto.randomUUID(), s.actor.client, { ...inverse(removed.data.operation, "restore"), placement: { previousSectionId: null, nextSectionId: s.first } })).status).toBe(409);
        const restored = await request(s.id, crypto.randomUUID(), s.actor.client, inverse(removed.data.operation, "restore"));
        expect(restored.status).toBe(200);
        await waitFor(() => canonical(a.doc).sections.length === 3 && canonical(b.doc).sections.length === 3, "restored");
        expect(sections.get(record.sectionId)).toBe(section);
        expect(section.get("title")).toBe(title);
        expect(section.get("blockOrder")).toBe(order);
        actor.redo();
        await waitFor(() => !a.provider.hasUnsyncedChanges && canonical(b.doc).sections[2]!.title === "Edited Notes", "native title Redo");
        const redoMove = await moveSection(s.id, s.actor.client, { sectionId: record.sectionId, source: moved.data.operation.before, destination: moved.data.operation.after }, null, unmove.data.operation.operationId);
        expect(redoMove.status).toBe(200);
        expect(await counts(s.id)).toEqual({ history: 10, audit: 10, operations: 3 });
        const recovered = await request(s.id, op, s.actor.client);
        expect(recovered.data.operation.revision).toBe(2);
        expect(recovered.data.content.revision).toBe(10);
        expect(decodeDraft(Buffer.from(recovered.data.stateBase64, "base64"))).toEqual(recovered.data.draft);
    }
    finally {
        actor?.destroy();
        await a.close();
        await b.close();
    }
});
async function moveSection(id: string, client: Client, move: object, revision: number | null, expectedMoveOperationId: string | null = null) { const response = await fetch(`${server.url.origin}/api/contents/${id}/section-move-operations/${crypto.randomUUID()}`, { method: "POST", headers: { cookie: client.cookie, origin: fixture.origin, "content-type": "application/json" }, body: JSON.stringify({ generation: 1, move, expectedRevision: revision, expectedMoveOperationId }) }); return { status: response.status, data: await response.json() }; }
test("Section lifecycle refuses peer title/digest replacement, attached blocks and peer move-away/back", async () => {
    const s = await setup("section-life-guards"), a = connect(s.actor.client, s.id), b = connect(s.other.client, s.id);
    try {
        await a.ready();
        await b.ready();
        const created = await request(s.id, crypto.randomUUID(), s.actor.client, createProposal(s)), record = created.data.operation;
        expect(created.status).toBe(200);
        await waitFor(() => canonical(b.doc).sections.length === 3, "created");
        const section = (b.doc.getMap("draft").get("sections") as Y.Map<Y.Map<unknown>>).get(record.sectionId)!, title = section.get("title") as Y.Text;
        title.insert(0, "Peer ");
        await waitFor(() => !b.provider.hasUnsyncedChanges && canonical(a.doc).sections[2]!.title === "Peer Notes", "peer title saved");
        expect((await request(s.id, crypto.randomUUID(), s.actor.client, inverse(record, "remove"))).status).toBe(409);
        expect((await request(s.id, crypto.randomUUID(), s.actor.client, { ...inverse(record, "remove"), expectedTitleDigest: extensionDigest("Peer Notes") })).status).toBe(409);
        title.delete(0, 5);
        await waitFor(() => !b.provider.hasUnsyncedChanges && canonical(a.doc).sections[2]!.title === "Notes", "title restored");
        const textId = insertDocumentText(b.doc, { sectionId: record.sectionId, beforeBlockId: null }, {});
        await waitFor(() => !b.provider.hasUnsyncedChanges && canonical(a.doc).sections[2]!.blocks.length === 1, "peer child saved");
        expect((await request(s.id, crypto.randomUUID(), s.actor.client, inverse(record, "remove"))).status).toBe(409);
        // Legacy Text can be removed by its own writer, leaving the new Section empty.
        const root = b.doc.getMap("draft");
        b.doc.transact(() => { (section.get("blockOrder") as Y.Array<string>).delete(0, 1); (root.get("blocks") as Y.Map<unknown>).delete(textId); });
        await waitFor(() => !b.provider.hasUnsyncedChanges && canonical(a.doc).sections[2]!.blocks.length === 0, "empty again");
        const away = await moveSection(s.id, s.other.client, { sectionId: record.sectionId, source: record.placement, destination: { previousSectionId: null, nextSectionId: s.first } }, 6);
        expect(away.status).toBe(200);
        const back = await moveSection(s.id, s.other.client, { sectionId: record.sectionId, source: away.data.operation.after, destination: record.placement }, 7);
        expect(back.status).toBe(200);
        expect((await request(s.id, crypto.randomUUID(), s.actor.client, inverse(record, "remove"))).status).toBe(409);
        expect((await request(s.id, crypto.randomUUID(), s.actor.client, inverse(record, "remove", back.data.operation.operationId))).status).toBe(409);
        expect((await request(s.id, crypto.randomUUID(), s.other.client, inverse(record, "remove", back.data.operation.operationId))).status).toBe(409);
    }
    finally {
        await a.close();
        await b.close();
    }
});
test("raw Section membership, managed flags and hidden titles reject without durable byte changes", async () => {
    const s = await setup("section-life-raw"), a = connect(s.actor.client, s.id);
    try {
        await a.ready();
        const created = await request(s.id, crypto.randomUUID(), s.actor.client, createProposal(s)), record = created.data.operation;
        expect(created.status).toBe(200);
        async function rejected(mutate: (doc: Y.Doc) => void, revision: number) { const before = (await fixture.db `SELECT encoded_state FROM content_drafts WHERE content_id=${s.id}`)[0].encoded_state, doc = new Y.Doc(); try {
            Y.applyUpdate(doc, before);
            const vector = Y.encodeStateVector(doc);
            mutate(doc);
            await expect(commitCollaborationUpdate(fixture.db, s.auth, s.id, 1, Y.encodeStateAsUpdate(doc, vector), revision)).rejects.toThrow();
            expect((await fixture.db `SELECT encoded_state FROM content_drafts WHERE content_id=${s.id}`)[0].encoded_state).toEqual(before);
        }
        finally {
            doc.destroy();
        } }
        await rejected(doc => ((doc.getMap("draft").get("sections") as Y.Map<Y.Map<unknown>>).get(record.sectionId)!).delete("deleted"), 2);
        await rejected(doc => { const root = doc.getMap("draft"), order = root.get("sectionOrder") as Y.Array<string>, sections = root.get("sections") as Y.Map<unknown>; order.delete(order.toArray().indexOf(s.second), 1); sections.delete(s.second); }, 2);
        await rejected(doc => { const root = doc.getMap("draft"), id = createId(), title = new Y.Text(); title.insert(0, "Raw hidden"); (root.get("sections") as Y.Map<unknown>).set(id, new Y.Map<unknown>([["id", id], ["title", title], ["blockOrder", new Y.Array()], ["deleted", true]])); }, 2);
        const removed = await request(s.id, crypto.randomUUID(), s.actor.client, inverse(record, "remove"));
        expect(removed.status).toBe(200);
        await rejected(doc => { const title = (doc.getMap("draft").get("sections") as Y.Map<Y.Map<unknown>>).get(record.sectionId)!.get("title") as Y.Text; title.insert(0, "Hidden edit"); }, 3);
        await rejected(doc => (doc.getMap("draft").get("sections") as Y.Map<unknown>).delete(record.sectionId), 3);
        expect(await counts(s.id)).toEqual({ history: 3, audit: 3, operations: 2 });
    }
    finally {
        await a.close();
    }
});
test("Section lifecycle audit/final-owner failure rolls back state, history and receipt", async () => {
    const s = await setup("section-life-rollback"), a = connect(s.actor.client, s.id), b = connect(s.other.client, s.id);
    try {
        await a.ready();
        await b.ready();
        const body = createProposal(s), op = crypto.randomUUID(), initial = (await fixture.db `SELECT c.revision,d.encoded_state FROM contents c JOIN content_drafts d ON d.content_id=c.id WHERE c.id=${s.id}`)[0];
        await expect(commitDocumentSectionOperation(fixture.db, s.auth, s.id, op, sectionProposal(body), 1, async () => { throw new Error("Synthetic owner loss"); })).rejects.toThrow("Synthetic owner loss");
        await fixture.db.unsafe(`CREATE FUNCTION reject_section_lifecycle() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN IF NEW.operation='content.draft.section_created' THEN RAISE EXCEPTION 'synthetic rollback'; END IF; RETURN NEW; END $$`);
        await fixture.db.unsafe(`CREATE TRIGGER reject_section_lifecycle BEFORE INSERT ON audit_events FOR EACH ROW EXECUTE FUNCTION reject_section_lifecycle()`);
        try {
            expect((await request(s.id, op, s.actor.client, body)).status).toBe(503);
        }
        finally {
            await fixture.db.unsafe('DROP TRIGGER reject_section_lifecycle ON audit_events');
            await fixture.db.unsafe('DROP FUNCTION reject_section_lifecycle()');
        }
        expect(await counts(s.id)).toEqual({ history: 1, audit: 1, operations: 0 });
        expect((await fixture.db `SELECT c.revision,d.encoded_state FROM contents c JOIN content_drafts d ON d.content_id=c.id WHERE c.id=${s.id}`)[0]).toEqual(initial);
        expect(canonical(a.doc).sections).toHaveLength(2);
        expect(canonical(b.doc).sections).toHaveLength(2);
        expect((await request(s.id, op, s.actor.client)).data.operation).toBeNull();
        expect((await request(s.id, op, s.actor.client, body)).status).toBe(200);
    }
    finally {
        await a.close();
        await b.close();
    }
});
test("Section streamed status, fresh authority, cold/nonowner lease and purge preserve exact outcomes", async () => {
    const s = await setup("section-life-status");
    let a: ReturnType<typeof connect> | undefined;
    let controller!: ReadableStreamDefaultController<Uint8Array>;
    try {
        const op = crypto.randomUUID(), body = createProposal(s);
        expect((await request(s.id, op, s.actor.client, body)).status).toBe(503);
        const nonowner = await createCollaboration(fixture.db, fixture.origin);
        try {
            const api = createApi(fixture.db, fixture.origin, undefined, nonowner), result = await api(new Request(`${fixture.origin}/api/contents/${s.id}/section-operations/${op}?generation=1`, { headers: { cookie: s.actor.client.cookie } }));
            expect(result.status).toBe(503);
            expect(await result.json()).not.toHaveProperty("operation");
        }
        finally {
            await nonowner.close();
        }
        expect((await request(s.id, op, s.actor.client)).data.operation).toBeNull();
        a = connect(s.actor.client, s.id);
        await a.ready();
        const json = JSON.stringify(body), entered = new Promise<void>(resolve => { admitted = resolve; }), stream = new ReadableStream<Uint8Array>({ start(c) { controller = c; c.enqueue(new TextEncoder().encode(json.slice(0, 20))); } }), pending = fetch(`${server.url.origin}/api/contents/${s.id}/section-operations/${op}`, { method: "POST", headers: { cookie: s.actor.client.cookie, origin: fixture.origin, "content-type": "application/json" }, body: stream });
        await entered;
        let resolved = false;
        const status = request(s.id, op, s.actor.client).then(r => { resolved = true; return r; });
        await Bun.sleep(50);
        expect(resolved).toBe(false);
        controller.enqueue(new TextEncoder().encode(json.slice(20)));
        controller.close();
        expect((await pending).status).toBe(200);
        expect((await status).data.operation.operationId).toBe(op);
        expect(await counts(s.id)).toEqual({ history: 2, audit: 2, operations: 1 });
        expect((await request(s.id, op, s.actor.client, { ...body, title: "Another title" })).status).toBe(409);
        expect((await request(s.id, op, { cookie: "" })).status).toBe(401);
        expect((await request(s.id, op, s.actor.client, body, 1, { origin: "https://foreign.test" })).status).toBe(403);
        expect((await request(s.id, op, s.actor.client, undefined, 2)).status).toBe(409);
        const foreign = await fixture.signup("section-life-foreign");
        expect((await request(s.id, op, foreign.client)).status).toBe(404);
        expect((await request(s.id, op, foreign.client, body)).status).toBe(404);
        await fixture.db `DELETE FROM project_memberships WHERE project_id=${s.projectId} AND user_id=${s.other.userId}`;
        expect((await request(s.id, op, s.other.client)).status).toBe(404);
        await expect(fixture.db.begin(async (tx) => { await purgeProjectContents(tx, s.projectId); throw new Error("Synthetic purge rollback"); })).rejects.toThrow("Synthetic purge rollback");
        expect((await request(s.id, op, s.actor.client)).data.operation.operationId).toBe(op);
        await a.close();
        await fixture.db.begin(tx => purgeProjectContents(tx, s.projectId));
        const tombstone = (await fixture.db `SELECT project_id,content_id,generation,section_id,action,placement,title_digest,proposal_digest,revision FROM document_section_operations WHERE actor_id=${s.actor.userId} AND operation_id=${op}::uuid`)[0];
        expect(Object.values(tombstone).every(value => value === null)).toBe(true);
        expect((await request(s.id, op, s.actor.client)).status).toBe(404);
    }
    finally {
        admitted = null;
        try {
            controller.close();
        }
        catch { }
        await a?.close();
    }
});
test("disconnect during Section creation keeps the pinned room until committed revision reload", async () => {
    const s = await setup("section-life-pin"), a = connect(s.actor.client, s.id);
    let release!: () => void, blocker: Promise<unknown> | undefined;
    try {
        await a.ready();
        const op = crypto.randomUUID(), body = createProposal(s);
        let locked!: () => void;
        const held = new Promise<void>(resolve => { locked = resolve; }), gate = new Promise<void>(resolve => { release = resolve; });
        blocker = fixture.db.begin(async (tx) => { await tx `SELECT id FROM contents WHERE id=${s.id} FOR UPDATE`; locked(); await gate; });
        await held;
        const entered = new Promise<void>(resolve => { admitted = resolve; }), pending = request(s.id, op, s.actor.client, body);
        await entered;
        await Bun.sleep(80);
        await a.close();
        release();
        await blocker;
        const created = await pending;
        expect(created.status).toBe(200);
        const reloaded = connect(s.actor.client, s.id);
        try {
            await reloaded.ready();
            expect(canonical(reloaded.doc).sections[2]!.id).toBe(created.data.operation.sectionId);
            (reloaded.doc.getMap("draft").get("summary") as Y.Text).insert(0, "After lifecycle reload");
            await waitFor(() => !reloaded.provider.hasUnsyncedChanges, "reloaded ACK");
            const current = await request(s.id, op, s.actor.client);
            expect(current.data.content.revision).toBe(3);
            expect(current.data.draft.summary).toBe("After lifecycle reload");
        }
        finally {
            await reloaded.close();
        }
    }
    finally {
        admitted = null;
        release?.();
        await blocker;
        await a.close();
    }
});
test("Section creation wire titles and guards reject unsupported values", () => {
    const body = createProposal({ second: createId() });
    for (const title of [null, [], "", " ", "x".repeat(256), "bad\0title"])
        expect(() => sectionProposal({ ...body, title })).toThrow();
    expect(() => sectionProposal({ ...body, placement: { previousSectionId: [body.placement.previousSectionId], nextSectionId: null } })).toThrow();
    expect(() => sectionProposal({ ...body, extra: true })).toThrow();
    expect(sectionProposal({ ...body, title: " Notes " }).title).toBe("Notes");
});

test.each(["section-map", "section-title", "section-order", "text-map", "text-body", "step-map", "step-body"])("raw identical node replacement %s rejects without persistence or peer identity loss", async (field) => {
  const s = await setup(`section-node-${field}`), a = connect(s.actor.client, s.id), b = connect(s.other.client, s.id);
  try {
    await a.ready();
    await b.ready();
    const created = await request(s.id, crypto.randomUUID(), s.actor.client, createProposal(s));
    expect(created.status).toBe(200);
    const removed = await request(s.id, crypto.randomUUID(), s.actor.client, inverse(created.data.operation, "remove"));
    expect(removed.status).toBe(200);
    async function textAction(body: object) { const response = await fetch(`${server.url.origin}/api/contents/${s.id}/text-operations/${crypto.randomUUID()}`, { method: "POST", headers: { cookie: s.actor.client.cookie, origin: fixture.origin, "content-type": "application/json" }, body: JSON.stringify(body) }); return { status: response.status, data: await response.json() }; }
    const textCreated = await textAction({ generation: 1, action: "create", blockId: null, placement: { sectionId: s.first, previousBlockId: s.blocks.at(-1), nextBlockId: null }, expectedRevision: 3, expectedOperationId: null, expectedBodyDigest: null });
    expect(textCreated.status).toBe(200);
    const textRemoved = await textAction({ generation: 1, action: "remove", blockId: textCreated.data.operation.blockId, placement: textCreated.data.operation.placement, expectedRevision: null, expectedOperationId: textCreated.data.operation.operationId, expectedBodyDigest: textCreated.data.operation.bodyDigest });
    expect(textRemoved.status).toBe(200);
    const sectionId = created.data.operation.sectionId, textId = textCreated.data.operation.blockId;
    await waitFor(() => { const section = (a.doc.getMap("draft").get("sections") as Y.Map<Y.Map<unknown>>).get(sectionId), text = (a.doc.getMap("draft").get("blocks") as Y.Map<Y.Map<unknown>>).get(textId), peerSection = (b.doc.getMap("draft").get("sections") as Y.Map<Y.Map<unknown>>).get(sectionId), peerText = (b.doc.getMap("draft").get("blocks") as Y.Map<Y.Map<unknown>>).get(textId); return section?.get("deleted") === true && text?.get("deleted") === true && peerSection?.get("deleted") === true && peerText?.get("deleted") === true; }, "retained records synced");
    const peerSection = (b.doc.getMap("draft").get("sections") as Y.Map<Y.Map<unknown>>).get(sectionId)!, peerTitle = peerSection.get("title"), peerOrder = peerSection.get("blockOrder"), peerText = (b.doc.getMap("draft").get("blocks") as Y.Map<Y.Map<unknown>>).get(textId)!, peerBody = peerText.get("body"), peerStep = (b.doc.getMap("draft").get("blocks") as Y.Map<Y.Map<unknown>>).get(s.blocks[0]!)!, peerStepBody = peerStep.get("body"), before = (await fixture.db `SELECT encoded_state FROM content_drafts WHERE content_id=${s.id}`)[0].encoded_state;
    let closed = false;
    a.provider.on("close", () => { closed = true; });
    const root = a.doc.getMap("draft"), sections = root.get("sections") as Y.Map<Y.Map<unknown>>, blocks = root.get("blocks") as Y.Map<Y.Map<unknown>>, title = new Y.Text();
    title.insert(0, "Notes");
    const body = new Y.XmlFragment();
    body.insert(0, [new Y.XmlElement("paragraph")]);
    a.doc.transact(() => { if (field === "section-map")
      sections.set(sectionId, new Y.Map<unknown>([["id", sectionId], ["title", title], ["blockOrder", new Y.Array<string>()], ["deleted", true]]));
    else if (field === "section-title")
      sections.get(sectionId)!.set("title", title);
    else if (field === "section-order")
      sections.get(sectionId)!.set("blockOrder", new Y.Array<string>());
    else if (field === "text-map")
      blocks.set(textId, new Y.Map<unknown>([["id", textId], ["type", "text"], ["body", body], ["deleted", true]]));
    else if (field === "text-body")
      blocks.get(textId)!.set("body", body);
    else if (field === "step-body")
      blocks.get(s.blocks[0]!)!.set("body", body);
    else {
      const id = s.blocks[0]!, old = blocks.get(id)!, label = new Y.Text(), alt = new Y.Text();
      label.insert(0, (old.get("title") as Y.Text).toString());
      alt.insert(0, (old.get("altText") as Y.Text).toString());
      blocks.set(id, new Y.Map<unknown>([["id", id], ["type", "step"], ["title", label], ["body", body], ["sourceUrl", old.get("sourceUrl")], ["assetId", old.get("assetId")], ["altText", alt], ["annotations", new Y.Array()]]));
    } });
    await waitFor(() => closed, "unsupported identity writer closed");
    a.websocket.disconnect();
    expect((await fixture.db `SELECT encoded_state FROM content_drafts WHERE content_id=${s.id}`)[0].encoded_state).toEqual(before);
    expect(await counts(s.id)).toEqual({ history: 5, audit: 5, operations: 2 });
    expect(peerSection.get("title")).toBe(peerTitle);
    expect(peerSection.get("blockOrder")).toBe(peerOrder);
    expect(peerText.get("body")).toBe(peerBody);
    expect(peerStep.get("body")).toBe(peerStepBody);
    const restored = await request(s.id, crypto.randomUUID(), s.actor.client, inverse(removed.data.operation, "restore"));
    expect(restored.status).toBe(200);
    expect((await textAction({ generation: 1, action: "restore", blockId: textId, placement: textCreated.data.operation.placement, expectedRevision: null, expectedOperationId: textRemoved.data.operation.operationId, expectedBodyDigest: textCreated.data.operation.bodyDigest })).status).toBe(200);
    await waitFor(() => canonical(b.doc).sections.length === 3 && canonical(b.doc).sections[0]!.blocks.length === 4, "legitimate restore after rejection");
    expect((b.doc.getMap("draft").get("sections") as Y.Map<Y.Map<unknown>>).get(sectionId)).toBe(peerSection);
    expect(peerSection.get("title")).toBe(peerTitle);
    expect((b.doc.getMap("draft").get("blocks") as Y.Map<Y.Map<unknown>>).get(textId)).toBe(peerText);
    expect(peerText.get("body")).toBe(peerBody);
    expect(peerStep.get("body")).toBe(peerStepBody);
  }
  finally {
    await a.close();
    await b.close();
  }
});
