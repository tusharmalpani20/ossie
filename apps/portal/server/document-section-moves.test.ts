import { afterAll, beforeAll, expect, test } from "bun:test";
import * as Y from "yjs";
import { HocuspocusProvider, HocuspocusProviderWebsocket } from "@hocuspocus/provider";
import { buildCaptureDraft, createId, decodeDraft, documentBlockPlacement, getDocumentBody, insertDocumentText, type DocumentDraft } from "@ossie/shared";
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
async function waitFor(check: () => boolean | Promise<boolean>, label: string) { const until = Date.now() + 5000; while (Date.now() < until) {
    if (await check())
        return;
    await Bun.sleep(10);
} throw new Error(`Timed out: ${label}`); }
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
    const response = await fetch(`${server.url.origin}/api/contents/${id}/section-move-operations/${op}${body ? "" : `?generation=${generation}`}`, {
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
function proposal(doc: Y.Doc, sectionId: string, previousSectionId: string | null, nextSectionId: string | null, revision: number | null, expectedMoveOperationId: string | null = null) { return { generation: 1, move: { sectionId, source: placement(doc, sectionId), destination: { previousSectionId, nextSectionId } }, expectedRevision: revision, expectedMoveOperationId }; }
async function counts(id: string) { return { history: (await fixture.db `SELECT id FROM content_history WHERE content_id=${id}`).length, audit: (await fixture.db `SELECT id FROM audit_events WHERE target_id=${id}`).length, operations: (await fixture.db `SELECT id FROM document_section_move_operations WHERE content_id=${id}`).length }; }
test("Section moves preserve children, exact recovery and peer body edits through inverse", async () => {
    const s = await setup("section-durable"), a = connect(s.actor.client, s.id), b = connect(s.other.client, s.id);
    try {
        await a.ready();
        await b.ready();
        const original = canonical(a.doc), root = a.doc.getMap("draft"), sections = root.get("sections") as Y.Map<Y.Map<unknown>>, section = sections.get(s.first), order = section!.get("blockOrder"), op = crypto.randomUUID(), body = proposal(a.doc, s.first, s.second, null, 1);
        const moved = await request(s.id, op, s.actor.client, body);
        expect(moved.status).toBe(200);
        expect(moved.data.operation).toMatchObject({ operationId: op, sectionId: s.first, revision: 2, generation: 1 });
        await waitFor(() => canonical(b.doc).sections[1]?.id === s.first, "Section fanout");
        expect(moved.data.draft.sections[1]).toEqual(original.sections[0]);
        expect(sections.get(s.first)).toBe(section);
        expect(section!.get("blockOrder")).toBe(order);
        const text = b.doc.getMap("draft").get("summary") as Y.Text;
        b.doc.transact(() => { text.insert(0, "Peer prose survives"); const paragraph = new Y.XmlElement("paragraph"), prose = new Y.XmlText(); prose.insert(0, "Child prose survives"); paragraph.insert(0, [prose]); const body = getDocumentBody(b.doc, s.textId); body.delete(0, body.length); body.insert(0, [paragraph]); });
        await waitFor(() => !b.provider.hasUnsyncedChanges && canonical(a.doc).summary === "Peer prose survives", "peer commit");
        const retry = await request(s.id, op, s.actor.client, body);
        expect(retry.status).toBe(200);
        expect(retry.data.recovered).toBe(true);
        expect(retry.data.content.revision).toBe(3);
        expect(await counts(s.id)).toEqual({ history: 3, audit: 3, operations: 1 });
        expect(decodeDraft(Buffer.from(retry.data.stateBase64, "base64"))).toEqual(retry.data.draft);
        const undone = await request(s.id, crypto.randomUUID(), s.actor.client, { generation: 1, move: { sectionId: s.first, source: moved.data.operation.after, destination: moved.data.operation.before }, expectedRevision: null, expectedMoveOperationId: op });
        expect(undone.status).toBe(200);
        expect(undone.data.draft.sections[0].blocks.map((block: {
            id: string;
        }) => block.id)).toEqual(original.sections[0]!.blocks.map(block => block.id));
        expect(JSON.stringify(undone.data.draft)).toContain("Child prose survives");
        expect(undone.data.draft.summary).toBe("Peer prose survives");
        expect((await request(s.id, op, s.other.client)).data.operation).toBeNull();
        const audit = (await fixture.db `SELECT summary FROM audit_events WHERE target_id=${s.id} AND operation='content.draft.section_moved'`)[0].summary;
        expect(audit.changes).toMatchObject({ sectionId: s.first, fromPosition: 1, toPosition: 2 });
        expect(JSON.stringify(audit)).not.toContain("Step 1");
    }
    finally {
        await a.close();
        await b.close();
    }
});
test("Section exact guards reject stale/no-op/concurrent moves and peer away/back inverse", async () => {
    const s = await setup("section-guards"), a = connect(s.actor.client, s.id), b = connect(s.other.client, s.id);
    try {
        await a.ready();
        await b.ready();
        const body = proposal(a.doc, s.first, s.second, null, 1), op = crypto.randomUUID();
        const results = await Promise.all([request(s.id, op, s.actor.client, body), request(s.id, crypto.randomUUID(), s.other.client, body)]);
        expect(results.map(r => r.status).sort()).toEqual([200, 409]);
        const winner = results.find(r => r.status === 200)!, owner = results[0]!.status === 200 ? s.actor : s.other, peer = owner === s.actor ? s.other : s.actor;
        const inverse = { generation: 1, move: { sectionId: s.first, source: winner.data.operation.after, destination: winner.data.operation.before }, expectedRevision: 2, expectedMoveOperationId: null };
        expect((await request(s.id, crypto.randomUUID(), peer.client, inverse)).status).toBe(200);
        expect((await request(s.id, crypto.randomUUID(), peer.client, { ...body, expectedRevision: 3 })).status).toBe(200);
        expect((await request(s.id, crypto.randomUUID(), owner.client, { ...inverse, expectedRevision: null, expectedMoveOperationId: winner.data.operation.operationId })).status).toBe(409);
        expect((await request(s.id, crypto.randomUUID(), owner.client, { ...body, expectedRevision: 4 })).status).toBe(409);
        expect(await counts(s.id)).toEqual({ history: 4, audit: 4, operations: 3 });
    }
    finally {
        await a.close();
        await b.close();
    }
});
test("Section audit/final-owner rollback and raw order denial preserve exact bytes", async () => {
    const s = await setup("section-rollback"), a = connect(s.actor.client, s.id), b = connect(s.other.client, s.id);
    try {
        await a.ready();
        await b.ready();
        const body = proposal(a.doc, s.first, s.second, null, 1), initial = (await fixture.db `SELECT c.revision,d.encoded_state FROM contents c JOIN content_drafts d ON d.content_id=c.id WHERE c.id=${s.id}`)[0], op = crypto.randomUUID();
        await expect(commitDocumentSectionMove(fixture.db, s.auth, s.id, op, sectionMoveProposal(body), 1, async () => { throw new Error("Synthetic owner loss"); })).rejects.toThrow("Synthetic owner loss");
        await fixture.db.unsafe(`CREATE FUNCTION reject_section_audit() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN IF NEW.operation='content.draft.section_moved' THEN RAISE EXCEPTION 'synthetic rollback'; END IF; RETURN NEW; END $$`);
        await fixture.db.unsafe(`CREATE TRIGGER reject_section_audit BEFORE INSERT ON audit_events FOR EACH ROW EXECUTE FUNCTION reject_section_audit()`);
        try {
            expect((await request(s.id, op, s.actor.client, body)).status).toBe(503);
        }
        finally {
            await fixture.db.unsafe('DROP TRIGGER reject_section_audit ON audit_events');
            await fixture.db.unsafe('DROP FUNCTION reject_section_audit()');
        }
        const scratch = new Y.Doc();
        Y.applyUpdate(scratch, initial.encoded_state);
        const vector = Y.encodeStateVector(scratch), order = scratch.getMap("draft").get("sectionOrder") as Y.Array<string>;
        order.delete(0, 1);
        order.push([s.first]);
        await expect(commitCollaborationUpdate(fixture.db, s.auth, s.id, 1, Y.encodeStateAsUpdate(scratch, vector), 1)).rejects.toThrow("unsupported structure");
        scratch.destroy();
        expect(await counts(s.id)).toEqual({ history: 1, audit: 1, operations: 0 });
        expect((await fixture.db `SELECT c.revision,d.encoded_state FROM contents c JOIN content_drafts d ON d.content_id=c.id WHERE c.id=${s.id}`)[0]).toEqual(initial);
        expect(canonical(a.doc).sections[0]!.id).toBe(s.first);
        expect(canonical(b.doc).sections[0]!.id).toBe(s.first);
        expect((await request(s.id, op, s.actor.client, body)).status).toBe(200);
    }
    finally {
        await a.close();
        await b.close();
    }
});
test("Section status queues behind streamed body and exact receipt survives fresh authority/purge boundaries", async () => {
    const s = await setup("section-status"), a = connect(s.actor.client, s.id);
    let controller!: ReadableStreamDefaultController<Uint8Array>;
    try {
        await a.ready();
        const op = crypto.randomUUID(), body = JSON.stringify(proposal(a.doc, s.first, s.second, null, 1)), entered = new Promise<void>(resolve => { admitted = resolve; }), stream = new ReadableStream<Uint8Array>({ start(c) { controller = c; c.enqueue(new TextEncoder().encode(body.slice(0, 20))); } }), pending = fetch(`${server.url.origin}/api/contents/${s.id}/section-move-operations/${op}`, { method: "POST", headers: { cookie: s.actor.client.cookie, origin: fixture.origin, "content-type": "application/json" }, body: stream });
        await entered;
        let resolved = false;
        const status = request(s.id, op, s.actor.client).then(r => { resolved = true; return r; });
        await Bun.sleep(50);
        expect(resolved).toBe(false);
        controller.enqueue(new TextEncoder().encode(body.slice(20)));
        controller.close();
        expect((await pending).status).toBe(200);
        expect((await status).data.operation.operationId).toBe(op);
        expect(await counts(s.id)).toEqual({ history: 2, audit: 2, operations: 1 });
        expect((await request(s.id, op, { cookie: "" })).status).toBe(401);
        expect((await request(s.id, op, s.actor.client, JSON.parse(body), 1, { origin: "https://foreign.test" })).status).toBe(403);
        expect((await request(s.id, op, s.actor.client, undefined, 2)).status).toBe(409);
        const foreign = await fixture.signup("section-foreign");
        expect((await request(s.id, op, foreign.client)).status).toBe(404);
        await fixture.db `DELETE FROM project_memberships WHERE project_id=${s.projectId} AND user_id=${s.other.userId}`;
        expect((await request(s.id, op, s.other.client)).status).toBe(404);
        await a.close();
        expect((await request(s.id, op, s.actor.client)).status).toBe(200);
        expect((await request(s.id, crypto.randomUUID(), s.actor.client, { ...JSON.parse(body), expectedRevision: 2 })).status).toBe(503);
        await expect(fixture.db.begin(async (tx) => { await purgeProjectContents(tx, s.projectId); throw new Error("Synthetic purge rollback"); })).rejects.toThrow("Synthetic purge rollback");
        expect((await request(s.id, op, s.actor.client)).data.operation.operationId).toBe(op);
        await fixture.db.begin(tx => purgeProjectContents(tx, s.projectId));
        const tombstone = (await fixture.db `SELECT actor_id::text,operation_id::text,project_id,content_id,generation,section_id,proposal_digest,before_placement,after_placement,revision FROM document_section_move_operations WHERE actor_id=${s.actor.userId} AND operation_id=${op}::uuid`)[0];
        expect(tombstone).toEqual({ actor_id: s.actor.userId, operation_id: op, project_id: null, content_id: null, generation: null, section_id: null, proposal_digest: null, before_placement: null, after_placement: null, revision: null });
        expect((await request(s.id, op, s.actor.client)).status).toBe(404);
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
test("Section wire placements reject coercible IDs and unknown fields before mutation", () => {
    const id = createId(), body = { generation: 1, move: { sectionId: id, source: { previousSectionId: null, nextSectionId: null }, destination: { previousSectionId: null, nextSectionId: id } }, expectedRevision: 1, expectedMoveOperationId: null };
    for (const move of [{ ...body.move, sectionId: [id] }, { ...body.move, source: { previousSectionId: [id], nextSectionId: null } }, { ...body.move, destination: { previousSectionId: null, nextSectionId: id, unknown: true } }])
        expect(() => sectionMoveProposal({ ...body, move })).toThrow();
});
test("child block moves do not disable a Section inverse or lose protected assets", async () => {
    const s = await setup("section-child"), a = connect(s.actor.client, s.id), b = connect(s.other.client, s.id);
    try {
        await a.ready();
        await b.ready();
        const op = crypto.randomUUID(), moved = await request(s.id, op, s.actor.client, proposal(a.doc, s.first, s.second, null, 1));
        expect(moved.status).toBe(200);
        await waitFor(() => canonical(b.doc).sections[1]?.id === s.first, "Section moved");
        const blockId = s.blocks[0]!, body = { generation: 1, move: { blockId, source: documentBlockPlacement(canonical(b.doc), blockId), destination: { sectionId: s.second, previousBlockId: null, nextBlockId: null } }, expectedRevision: 2, expectedMoveOperationId: null };
        const response = await fetch(`${server.url.origin}/api/contents/${s.id}/move-operations/${crypto.randomUUID()}`, { method: "POST", headers: { cookie: s.other.client.cookie, origin: fixture.origin, "content-type": "application/json" }, body: JSON.stringify(body) });
        expect(response.status).toBe(200);
        const inverse = await request(s.id, crypto.randomUUID(), s.actor.client, { generation: 1, move: { sectionId: s.first, source: moved.data.operation.after, destination: moved.data.operation.before }, expectedRevision: null, expectedMoveOperationId: op });
        expect(inverse.status).toBe(200);
        expect(inverse.data.draft.sections[0].id).toBe(s.first);
        expect(inverse.data.draft.sections[0].blocks.map((x: {
            id: string;
        }) => x.id)).not.toContain(blockId);
        expect(inverse.data.draft.sections[1].blocks[0].id).toBe(blockId);
        expect((await fixture.db `SELECT asset_id::text FROM media_references WHERE reference_kind='draft' AND reference_id=${s.id}`).map((r: {
            asset_id: string;
        }) => r.asset_id).sort()).toEqual([...s.assets].sort());
    }
    finally {
        await a.close();
        await b.close();
    }
});
test("disconnect during commit keeps the pinned room alive and reloads the committed revision", async () => {
    const s = await setup("section-disconnect"), a = connect(s.actor.client, s.id);
    let release!: () => void;
    let blocker: Promise<unknown> | undefined;
    try {
        await a.ready();
        const op = crypto.randomUUID(), body = proposal(a.doc, s.first, s.second, null, 1);
        let locked!: () => void;
        const held = new Promise<void>(resolve => { locked = resolve; }), gate = new Promise<void>(resolve => { release = resolve; });
        blocker = fixture.db.begin(async (tx) => { await tx `SELECT id FROM contents WHERE id=${s.id} FOR UPDATE`; locked(); await gate; });
        await held;
        const entered = new Promise<void>(resolve => { admitted = resolve; });
        let completed = false;
        const pending = request(s.id, op, s.actor.client, body).then(result => { completed = true; return result; });
        await entered;
        await Bun.sleep(80);
        expect(completed).toBe(false);
        await a.close();
        release();
        await blocker;
        expect((await pending).status).toBe(200);
        expect((await request(s.id, op, s.actor.client)).data.content.revision).toBe(2);
        const reloaded = connect(s.actor.client, s.id);
        try {
            await reloaded.ready();
            expect(canonical(reloaded.doc).sections[1]!.id).toBe(s.first);
            (reloaded.doc.getMap("draft").get("summary") as Y.Text).insert(0, "After reload");
            await waitFor(() => !reloaded.provider.hasUnsyncedChanges, "reloaded room revision ACK");
            const current = await request(s.id, op, s.actor.client);
            expect(current.data.content.revision).toBe(3);
            expect(current.data.draft.summary).toBe("After reload");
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
test("another process without the owner lease cannot report operation absence", async () => {
    const s = await setup("section-nonowner"), other = await createCollaboration(fixture.db, fixture.origin);
    try {
        const api = createApi(fixture.db, fixture.origin, undefined, other);
        const response = await api(new Request(`${fixture.origin}/api/contents/${s.id}/section-move-operations/${crypto.randomUUID()}?generation=1`, { headers: { cookie: s.actor.client.cookie } }));
        expect(response.status).toBe(503);
        expect(await response.json()).not.toHaveProperty("operation");
    }
    finally {
        await other.close();
    }
});
test("two own Section moves Undo and Redo chronologically using the latest confirmed guard", async () => {
    const s = await setup("section-chain", true), a = connect(s.actor.client, s.id);
    try {
        await a.ready();
        const first = await request(s.id, crypto.randomUUID(), s.actor.client, proposal(a.doc, s.first, s.second, s.third, 1));
        expect(first.status).toBe(200);
        const second = await request(s.id, crypto.randomUUID(), s.actor.client, { generation: 1, move: { sectionId: s.first, source: first.data.operation.after, destination: { previousSectionId: s.third, nextSectionId: null } }, expectedRevision: 2, expectedMoveOperationId: null });
        expect(second.status).toBe(200);
        let current = second;
        for (const destination of [first.data.operation.after, first.data.operation.before, first.data.operation.after, second.data.operation.after]) {
            current = await request(s.id, crypto.randomUUID(), s.actor.client, { generation: 1, move: { sectionId: s.first, source: current.data.operation.after, destination }, expectedRevision: null, expectedMoveOperationId: current.data.operation.operationId });
            expect(current.status).toBe(200);
        }
        expect(current.data.draft.sections.map((x: {
            id: string;
        }) => x.id)).toEqual([s.second, s.third, s.first]);
        expect(await counts(s.id)).toEqual({ history: 7, audit: 7, operations: 6 });
    }
    finally {
        await a.close();
    }
});
