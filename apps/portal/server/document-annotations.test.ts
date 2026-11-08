import * as Y from "yjs";
import { HocuspocusProvider, HocuspocusProviderWebsocket } from "@hocuspocus/provider";
import { commitDocumentAnnotations, annotationDigest } from "./document-annotations";
import { commitCollaborationUpdate } from "./collaboration-store";
import { purgeProjectContents } from "./content-store";
import { afterAll, beforeAll, expect, test } from "bun:test";
import { buildCaptureDraft, createId, canonicalAnnotationProposal, canonicalAnnotationBaseline, editDraftLabel, getDocumentBody, type DocumentAnnotationProposal, type DocumentDraft } from "@ossie/shared";
import { createHash, randomBytes } from "node:crypto";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createHttpFixture, type Client } from "./http-test-fixture";
import { createCollaboration } from "./collaboration";
import { createApi } from "./api";
import { createContent } from "./content-store";
import { newStorageKey, writeMediaFile, readMediaFile } from "./media-storage";
import type { Session } from "./core";
const fixture = createHttpFixture();
let admitted: (() => void) | null = null;
let service: Awaited<ReturnType<typeof createCollaboration>>, server: ReturnType<typeof Bun.serve>, storageRoot: string;
beforeAll(async () => {
    await fixture.setup();
    storageRoot = await mkdtemp(join(tmpdir(), "ossie-annotations-"));
    service = await createCollaboration(fixture.db, fixture.origin, { storageRoot, maxFileBytes: 1 });
    const api = createApi(fixture.db, fixture.origin, { storageRoot }, { ...service, moveRequest: (auth, id, work) => service.moveRequest(auth, id, async () => { const notify = admitted; admitted = null; notify?.(); return work(); }) });
    server = Bun.serve({ port: 0, websocket: service.adapter.websocket, fetch(request, s) { return request.headers.get("upgrade") ? service.adapter.handleUpgrade(request, s) : api(request); } });
});
afterAll(async () => {
    await service?.close();
    server?.stop(true);
    await fixture.teardown();
    if (storageRoot)
        await rm(storageRoot, { recursive: true, force: true });
});
async function request(path: string, client: Client, body?: object) { const response = await fetch(`${server.url.origin}${path}`, { method: body ? "POST" : "GET", headers: { cookie: client.cookie, ...(body ? { "content-type": "application/json", origin: fixture.origin } : {}) }, ...(body ? { body: JSON.stringify(body) } : {}) }); return { status: response.status, data: await response.json() }; }
async function setup(label: string) {
    const actor = await fixture.signup(label), org = await fixture.organization(actor.client, label);
    const projectId = (await fixture.request(`/api/organizations/${org}/projects`, actor.client, { name: label, slug: label })).data.project.id as string;
    const auth = (await fixture.db `SELECT s.id::text,user_id::text,u.name,u.email,active_organization_id::text FROM sessions s JOIN users u ON u.id=s.user_id WHERE user_id=${actor.userId} AND kind='portal'`)[0] as Session;
    const assetId = createId(), key = newStorageKey(), bytes = Buffer.from("retained-original-" + label);
    await writeMediaFile({ storageRoot, maxFileBytes: 1 }, key, bytes);
    await fixture.db `INSERT INTO media_assets(id,project_id,creator_id,filename,title,sha256,mime_type,byte_size,width,height,original_key,thumbnail_key) VALUES(${assetId},${projectId},${actor.userId},'original.png','Original',${createHash("sha256").update(bytes).digest("hex")},'image/png',${bytes.length},800,600,${key},${newStorageKey()})`;
    const bootstrap = buildCaptureDraft("document", "Screenshot guide", "", [{ assetId, width: 800, height: 600, instruction: "Click button", altText: "A screenshot", sourceUrl: null, click: { x: 0.1, y: 0.2 } }]);
    const content = await fixture.db.begin(tx => createContent(tx, auth, { id: projectId, organizationId: org }, bootstrap, "capture", [assetId]));
    const draft = bootstrap.canonical as DocumentDraft, step = draft.sections[0]!.blocks[0]!;
    return { actor, auth, org, projectId, id: content.content.id as string, stepId: step.id, assetId, key, bytes };
}
test("authorized editor reviews current screenshot annotation baseline and oriented source", async () => {
    const s = await setup("annotation-review");
    const review = await request(`/api/contents/${s.id}/steps/${s.stepId}/annotation-review?generation=1`, s.actor.client);
    expect(review.status).toBe(200);
    expect(review.data.source).toEqual({ width: 800, height: 600 });
    expect(review.data.step).toMatchObject({ id: s.stepId, assetId: s.assetId, annotations: [], altText: "A screenshot", decorative: false });
    expect(review.data.baselineDigest).toMatch(/^[0-9a-f]{64}$/);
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
const Socket = WebSocket as unknown as new (url: string, options: {
    headers: Record<string, string>;
}) => WebSocket;
function connect(client: Client, id: string, generation = 1) {
    class AuthSocket extends Socket {
        constructor(url: string) { super(url, { headers: { cookie: client.cookie, origin: fixture.origin } }); }
    }
    const websocket = new HocuspocusProviderWebsocket({ url: `${server.url.origin.replace("http:", "ws:")}/api/collaboration/${id}/${generation}`, WebSocketPolyfill: AuthSocket, maxAttempts: 1, delay: 10, minDelay: 10, jitter: false });
    const doc = new Y.Doc(), provider = new HocuspocusProvider({ websocketProvider: websocket, name: `draft:${id}:${generation}`, document: doc, token: "", flushDelay: false });
    provider.attach();
    return { doc, provider, websocket, async ready() { await waitFor(() => provider.isSynced && !provider.hasUnsyncedChanges, "provider synced"); }, async close() { provider.destroy(); websocket.destroy(); doc.destroy(); await Bun.sleep(20); } };
}
type Scope = Awaited<ReturnType<typeof setup>>;
const path = (s: Scope, op: string) => `/api/contents/${s.id}/annotation-operations/${op}`;
async function proposal(s: Scope): Promise<DocumentAnnotationProposal> { const review = await request(`/api/contents/${s.id}/steps/${s.stepId}/annotation-review?generation=1`, s.actor.client); expect(review.status).toBe(200); return { generation: 1, stepId: s.stepId, assetId: s.assetId, baselineDigest: review.data.baselineDigest, annotations: [{ id: createId(), type: "highlight", x: 0.125, y: 0.25, width: 0.5, height: 0.5, label: "Button" }], altText: "Screenshot with target", decorative: false }; }
function rectangle(proposal: DocumentAnnotationProposal) {
    const mark = proposal.annotations[0];
    if (!mark || mark.type === "arrow")
        throw new Error("Expected rectangle fixture");
    return mark;
}
const query = (s: Scope, body: DocumentAnnotationProposal) => `?generation=${body.generation}&stepId=${body.stepId}&proposalDigest=${annotationDigest(canonicalAnnotationProposal({ contentId: s.id, ...body }))}`;
async function snapshot(s: Scope) { return { state: await fixture.db `SELECT encoded_state,projection,revision,generation FROM content_drafts WHERE content_id=${s.id}`, content: await fixture.db `SELECT revision,generation FROM contents WHERE id=${s.id}`, project: await fixture.db `SELECT revision FROM projects WHERE id=${s.projectId}`, audits: await fixture.db `SELECT id::text FROM audit_events WHERE target_id=${s.id} ORDER BY id`, history: await fixture.db `SELECT id::text FROM content_history WHERE content_id=${s.id} ORDER BY id`, receipts: await fixture.db `SELECT operation_id FROM document_annotation_operations WHERE content_id=${s.id}`, media: await fixture.db `SELECT reference_kind,reference_id::text,asset_id::text FROM media_references WHERE project_id=${s.projectId} ORDER BY reference_kind,reference_id,asset_id` }; }
test("loaded Save fans out, preserves peer prose and containers, exact cold replay returns newer state", async () => {
    const s = await setup("annotation-save"), a = connect(s.actor.client, s.id), b = connect(s.actor.client, s.id);
    try {
        await a.ready();
        await b.ready();
        const body = await proposal(s), op = crypto.randomUUID();
        const block = (a.doc.getMap("draft").get("blocks") as Y.Map<Y.Map<unknown>>).get(s.stepId)!, array = block.get("annotations"), alt = block.get("altText"), title = block.get("title"), fragment = getDocumentBody(a.doc, s.stepId);
        const text = new Y.XmlText();
        text.insert(0, "Peer prose survives");
        (getDocumentBody(b.doc, s.stepId).get(0) as Y.XmlElement).insert(0, [text]);
        await b.ready();
        const saved = await request(path(s, op), s.actor.client, body);
        expect(saved.status).toBe(200);
        expect(saved.data.operation).toMatchObject({ operationId: op, stepId: s.stepId, assetId: s.assetId, generation: 1, revision: 3, changed: true, stateDigest: annotationDigest(canonicalAnnotationBaseline({ annotations: body.annotations, altText: body.altText, decorative: false })) });
        await waitFor(() => (block.get("annotations") as Y.Array<unknown>).length === 1, "Highlight fanout");
        expect(block.get("annotations")).toBe(array);
        expect(block.get("altText")).toBe(alt);
        expect(block.get("title")).toBe(title);
        expect(getDocumentBody(a.doc, s.stepId)).toBe(fragment);
        expect(fragment.toString()).toContain("Peer prose survives");
        editDraftLabel(a.doc, { type: "step", id: s.stepId, field: "title" }, "Newer Step title", {});
        await a.ready();
        await a.close();
        await b.close();
        const recovered = await request(path(s, op), s.actor.client, body);
        expect(recovered.status).toBe(200);
        expect(recovered.data.recovered).toBe(true);
        expect(recovered.data.operation).toEqual(saved.data.operation);
        expect(recovered.data.content.revision).toBe(4);
        const status = await request(path(s, op) + query(s, body), s.actor.client);
        expect(status.data.operation).toEqual(saved.data.operation);
        expect(status.data.draft.sections[0].blocks[0].title).toBe("Newer Step title");
        expect((await request(path(s, op), s.actor.client, { ...body, altText: "Substituted" })).status).toBe(409);
        expect((await fixture.db `SELECT count(*)::int AS n FROM document_annotation_operations WHERE content_id=${s.id}`)[0].n).toBe(1);
        const history = await fixture.request(`/api/contents/${s.id}/history?type=annotations&q=Annotation`, s.actor.client);
        expect(history.data.total).toBe(1);
        expect(history.data.items[0].summary).toBe("Annotation added; Screenshot alt text edited.");
    }
    finally {
        await a.close();
        await b.close();
    }
});
test("no-op receipt changes no revision/audit/history while target conflicts and cold new saves reject", async () => {
    const s = await setup("annotation-noop"), body = await proposal(s), before = await snapshot(s);
    expect((await request(path(s, crypto.randomUUID()), s.actor.client, body)).status).toBe(503);
    expect(await snapshot(s)).toEqual(before);
    const a = connect(s.actor.client, s.id);
    try {
        await a.ready();
        const noop = { ...body, annotations: [], altText: "A screenshot" }, op = crypto.randomUUID();
        const saved = await request(path(s, op), s.actor.client, noop);
        expect(saved.status).toBe(200);
        expect(saved.data.operation.changed).toBe(false);
        expect(saved.data.content.revision).toBe(1);
        const after = await snapshot(s);
        expect({ ...after, receipts: [] }).toEqual(before);
        editDraftLabel(a.doc, { type: "step", id: s.stepId, field: "altText" }, "Peer description", {});
        await a.ready();
        expect((await request(path(s, crypto.randomUUID()), s.actor.client, body)).status).toBe(409);
        const fresh = await proposal(s), decorative = { ...fresh, altText: "", decorative: true };
        const decorated = await request(path(s, crypto.randomUUID()), s.actor.client, decorative);
        expect(decorated.status).toBe(200);
        expect(decorated.data.draft.sections[0].blocks[0]).toMatchObject({ decorative: true, altText: "" });
    }
    finally {
        await a.close();
    }
});
test("original size/hash/protection failures block review and Save without mutation", async () => {
    const s = await setup("annotation-original"), body = await proposal(s), a = connect(s.actor.client, s.id);
    try {
        await a.ready();
        const before = await snapshot(s);
        await fixture.db `UPDATE media_assets SET sha256=${"0".repeat(64)} WHERE id=${s.assetId}`;
        expect((await request(`/api/contents/${s.id}/steps/${s.stepId}/annotation-review?generation=1`, s.actor.client)).status).toBe(409);
        expect((await request(path(s, crypto.randomUUID()), s.actor.client, body)).status).toBe(409);
        expect(await snapshot(s)).toEqual(before);
        await fixture.db `UPDATE media_assets SET sha256=${createHash("sha256").update(s.bytes).digest("hex")},byte_size=${s.bytes.length + 1} WHERE id=${s.assetId}`;
        expect((await request(path(s, crypto.randomUUID()), s.actor.client, body)).status).toBe(409);
        await fixture.db `UPDATE media_assets SET byte_size=${s.bytes.length} WHERE id=${s.assetId}`;
        await fixture.db `DELETE FROM media_references WHERE reference_kind='draft' AND reference_id=${s.id}`;
        expect((await request(path(s, crypto.randomUUID()), s.actor.client, body)).status).toBe(409);
    }
    finally {
        await a.close();
    }
});
test("final lease loss rolls receipt, bytes, metadata, media, history and audit back atomically", async () => {
    const s = await setup("annotation-rollback"), body = await proposal(s), before = await snapshot(s);
    await expect(commitDocumentAnnotations(fixture.db, { storageRoot, maxFileBytes: 1 }, s.auth, s.id, crypto.randomUUID(), body, 1, async () => { throw new Error("ownership lost"); })).rejects.toThrow("ownership lost");
    expect(await snapshot(s)).toEqual(before);
});
test("ordinary Member reads and saves; foreign/deleted/extension scopes cannot recover private outcomes", async () => {
    const s = await setup("annotation-member"), member = await fixture.signup("annotation-member-actor"), foreign = await fixture.signup("annotation-foreign"), body = await proposal(s), op = crypto.randomUUID();
    body.annotations.push({ ...rectangle(body), id: createId(), type: "box" });
    await fixture.db `INSERT INTO organization_memberships(organization_id,user_id,role) VALUES(${s.org},${member.userId},'member')`;
    await fixture.db `INSERT INTO project_memberships(project_id,organization_id,user_id,role) VALUES(${s.projectId},${s.org},${member.userId},'member')`;
    const a = connect(member.client, s.id);
    try {
        await a.ready();
        const saved = await request(path(s, op), member.client, body);
        expect(saved.status).toBe(200);
        const review = `/api/contents/${s.id}/steps/${s.stepId}/annotation-review?generation=1`;
        expect((await request(review, member.client)).status).toBe(200);
        expect((await request(path(s, op) + query(s, body), foreign.client)).status).toBe(404);
        expect((await request(path(s, op), foreign.client, body)).status).toBe(404);
        const instanceId = (await fixture.request("/.well-known/ossie")).data.instance.id, code = randomBytes(32).toString("base64url"), verifier = randomBytes(32).toString("base64url"), credential = randomBytes(32).toString("base64url");
        expect((await fixture.request("/api/extension/authorizations", member.client, { operationId: crypto.randomUUID(), instanceId, code, codeChallenge: createHash("sha256").update(verifier).digest("base64url"), credentialDigest: createHash("sha256").update(credential).digest("hex") })).status).toBe(201);
        expect((await fetch(`${fixture.origin}/api/extension/session/exchange`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ instanceId, code, codeVerifier: verifier, credential }) })).status).toBe(201);
        for (const endpoint of [review, path(s, op) + query(s, body)]) {
            expect((await request(endpoint, { cookie: `ossie_session=${credential}` })).status).toBe(401);
            expect((await fetch(server.url.origin + endpoint, { headers: { Authorization: `Bearer ${credential}` } })).status).toBe(401);
        }
        await fixture.db `DELETE FROM project_memberships WHERE project_id=${s.projectId} AND user_id=${member.userId}`;
        expect((await request(path(s, op) + query(s, body), member.client)).status).toBe(404);
        await fixture.db `UPDATE projects SET deleted_at=clock_timestamp(),recovery_deadline=clock_timestamp()+interval '30 days' WHERE id=${s.projectId}`;
        expect((await request(review, s.actor.client)).status).toBe(404);
    }
    finally {
        await a.close();
    }
});
test("strict JSON/query/origin fields reject before writes, including large valid labels", async () => {
    const s = await setup("annotation-strict"), body = await proposal(s), before = await snapshot(s), op = crypto.randomUUID();
    for (const invalid of [{ ...body, contentId: s.id }, { ...body, extra: true }, { ...body, generation: "1" }, { ...body, decorative: "false" }, { ...body, stepId: [s.stepId] }, { ...body, baselineDigest: "bad" }, { ...body, annotations: [{ ...body.annotations[0], label: "\uD800" }] }, { ...body, annotations: [{ ...body.annotations[0], x: 1 }] }])
        expect((await request(path(s, op), s.actor.client, invalid)).status).toBe(422);
    for (const search of ["", query(s, body) + "&extra=1", query(s, body) + "&generation=1", query(s, body).replace("generation=1", "generation=1e0")])
        expect((await request(path(s, op) + search, s.actor.client)).status).toBe(422);
    const foreign = await fetch(server.url.origin + path(s, op), { method: "POST", headers: { cookie: s.actor.client.cookie, origin: "https://other.test", "content-type": "application/json" }, body: JSON.stringify(body) });
    expect(foreign.status).toBe(403);
    expect(await snapshot(s)).toEqual(before);
    const a = connect(s.actor.client, s.id);
    try {
        await a.ready();
        const large = { ...body, annotations: Array.from({ length: 200 }, () => ({ ...rectangle(body), id: createId(), label: "a".repeat(1000) })) };
        expect((await request(path(s, crypto.randomUUID()), s.actor.client, large)).status).toBe(200);
    }
    finally {
        await a.close();
    }
});
test("old-generation exact receipt survives Restore; unmatched old proposals and purge private linkage reject", async () => {
    const s = await setup("annotation-generation"), a = connect(s.actor.client, s.id), body = await proposal(s), op = crypto.randomUUID();
    try {
        await a.ready();
        const saved = await request(path(s, op), s.actor.client, body);
        expect(saved.status).toBe(200);
        const history = (await fixture.request(`/api/contents/${s.id}/history`, s.actor.client)).data.items.at(-1).id;
        const restored = await request(`/api/contents/${s.id}/restore-operations/${crypto.randomUUID()}`, s.actor.client, { historyId: history, expectedGeneration: 1, expectedRevision: 2, confirmation: true });
        expect(restored.status).toBe(200);
        const status = await request(path(s, op) + query(s, body), s.actor.client);
        expect(status.status).toBe(200);
        expect(status.data.operation).toEqual(saved.data.operation);
        expect(status.data.content.generation).toBe(2);
        expect(status.data.draft.sections[0].blocks[0].annotations).toEqual([]);
        expect((await request(path(s, op), s.actor.client, body)).data.recovered).toBe(true);
        expect((await request(path(s, crypto.randomUUID()) + query(s, body), s.actor.client)).status).toBe(409);
        await fixture.db.begin(tx => purgeProjectContents(tx, s.projectId));
        const row = (await fixture.db `SELECT project_id,content_id,step_id,asset_id,proposal_digest,state_digest,generation,revision,changed FROM document_annotation_operations WHERE actor_id=${s.actor.userId} AND operation_id=${op}::uuid`)[0];
        expect(Object.values(row).every(value => value === null)).toBe(true);
        expect((await request(path(s, op) + query(s, body), s.actor.client)).status).toBe(404);
    }
    finally {
        await a.close();
    }
});
test("raw canonical-equal annotation reinsertion, marks and Decorative bypasses reject without mutation", async () => {
    const s = await setup("annotation-raw"), body = await proposal(s);
    body.annotations.push({ ...rectangle(body), id: createId(), type: "box" });
    body.annotations.push({ id: createId(), type: "arrow", x: 0.9, y: 0.8, endX: 0.1, endY: 0.2, label: "Raw guard Arrow" });
    body.annotations.push({ ...rectangle(body), id: createId(), type: "blur" });
    await commitDocumentAnnotations(fixture.db, { storageRoot, maxFileBytes: 1 }, s.auth, s.id, crypto.randomUUID(), body, 1, async () => { });
    const before = await snapshot(s), state = before.state[0].encoded_state;
    for (const field of ["item", "array", "alt", "title", "mark", "decorative", "arrowItem", "arrowEndpoint", "blurItem", "blurGeometry"]) {
        const doc = new Y.Doc();
        Y.applyUpdate(doc, new Uint8Array(state));
        const vector = Y.encodeStateVector(doc), block = (doc.getMap("draft").get("blocks") as Y.Map<Y.Map<unknown>>).get(s.stepId)!, marks = block.get("annotations") as Y.Array<unknown>;
        if (field === "item") {
            const mark = marks.get(0);
            marks.delete(0, 1);
            marks.insert(0, [mark]);
        }
        if (field === "array") {
            const next = new Y.Array();
            next.insert(0, marks.toArray());
            block.set("annotations", next);
        }
        if (field === "alt" || field === "title") {
            const key = field === "alt" ? "altText" : "title", value = new Y.Text();
            value.insert(0, (block.get(key) as Y.Text).toString());
            block.set(key, value);
        }
        if (field === "mark") {
            marks.delete(0, 1);
            marks.insert(0, [{ ...body.annotations[0], label: "Raw modified" }]);
        }
        if (field === "arrowItem" || field === "arrowEndpoint") {
            const arrow = marks.get(2) as Record<string, unknown>;
            marks.delete(2, 1);
            marks.insert(2, [field === "arrowItem" ? arrow : { ...arrow, endX: 0.5 }]);
        }
        if (field === "blurItem" || field === "blurGeometry") {
            const blur = marks.get(3) as Record<string, unknown>;
            marks.delete(3, 1);
            marks.insert(3, [field === "blurItem" ? blur : { ...blur, x: 0.2 }]);
        }
        if (field === "decorative")
            block.set("decorative", true);
        await expect(commitCollaborationUpdate(fixture.db, s.auth, s.id, 1, Y.encodeStateAsUpdate(doc, vector), 2)).rejects.toThrow("unsupported structure");
        doc.destroy();
        expect(await snapshot(s)).toEqual(before);
    }
});
test("streamed POST admission serializes exact status before body consumption; nonowner never reports absence", async () => {
    const s = await setup("annotation-stream"), body = await proposal(s), op = crypto.randomUUID(), a = connect(s.actor.client, s.id);
    let other: Awaited<ReturnType<typeof createCollaboration>> | undefined, otherServer: ReturnType<typeof Bun.serve> | undefined;
    try {
        await a.ready();
        let controller!: ReadableStreamDefaultController<Uint8Array>;
        const stream = new ReadableStream<Uint8Array>({ start(value) { controller = value; } });
        const entered = new Promise<void>(resolve => { admitted = resolve; });
        const post = fetch(server.url.origin + path(s, op), { method: "POST", headers: { cookie: s.actor.client.cookie, origin: fixture.origin, "content-type": "application/json" }, body: stream, duplex: "half" } as RequestInit);
        await entered;
        let settled = false;
        const status = request(path(s, op) + query(s, body), s.actor.client).then(result => { settled = true; return result; });
        await Bun.sleep(40);
        expect(settled).toBe(false);
        controller.enqueue(new TextEncoder().encode(JSON.stringify(body)));
        controller.close();
        expect((await post).status).toBe(200);
        expect((await status).data.operation.operationId).toBe(op);
        other = await createCollaboration(fixture.db, fixture.origin, { storageRoot });
        const api = createApi(fixture.db, fixture.origin, { storageRoot }, other);
        otherServer = Bun.serve({ port: 0, fetch: api });
        const response = await fetch(otherServer.url.origin + path(s, crypto.randomUUID()) + query(s, body), { headers: { cookie: s.actor.client.cookie } });
        expect(response.status).toBe(503);
    }
    finally {
        admitted = null;
        otherServer?.stop(true);
        await other?.close();
        await a.close();
    }
});
test("session expiry at final boundary rolls a complete staged Save back", async () => {
    const s = await setup("annotation-expiry"), body = await proposal(s), before = await snapshot(s);
    let reachedFinalGuard = false;
    await fixture.db `UPDATE sessions SET expires_at=clock_timestamp()+interval '350 milliseconds' WHERE id=${s.auth.id}`;
    await expect(commitDocumentAnnotations(fixture.db, { storageRoot, maxFileBytes: 1 }, s.auth, s.id, crypto.randomUUID(), body, 1, async () => { reachedFinalGuard = true; await Bun.sleep(400); })).rejects.toThrow("Sign in");
    expect(reachedFinalGuard).toBe(true);
    expect(await snapshot(s)).toEqual(before);
});
test("disconnect during SQL wait keeps room pinned through commit and fresh reload exact state", async () => {
    const s = await setup("annotation-pin"), body = await proposal(s), a = connect(s.actor.client, s.id);
    let unlock!: () => void, locked!: () => void;
    await a.ready();
    const entered = new Promise<void>(resolve => { locked = resolve; }), released = new Promise<void>(resolve => { unlock = resolve; });
    const blocker = fixture.db.begin(async (tx) => { await tx `SELECT id FROM projects WHERE id=${s.projectId} FOR UPDATE`; locked(); await released; });
    await entered;
    const pending = request(path(s, crypto.randomUUID()), s.actor.client, body);
    try {
        await waitFor(async () => (await fixture.db `SELECT count(*)::int AS n FROM pg_stat_activity WHERE wait_event_type='Lock' AND query LIKE '%FROM projects%FOR UPDATE%'`)[0].n > 0, "Save blocked after pin");
        await a.close();
        unlock();
        await blocker;
        const saved = await pending;
        expect(saved.status).toBe(200);
        const fresh = connect(s.actor.client, s.id);
        try {
            await fresh.ready();
            const marks = ((fresh.doc.getMap("draft").get("blocks") as Y.Map<Y.Map<unknown>>).get(s.stepId)!.get("annotations") as Y.Array<unknown>).toArray();
            expect(marks).toEqual(body.annotations);
            expect((await fixture.db `SELECT revision FROM content_drafts WHERE content_id=${s.id}`)[0].revision).toBe(2);
        }
        finally {
            await fresh.close();
        }
    }
    finally {
        unlock();
        await blocker;
        await a.close();
        await pending;
    }
}, 15000);
test("membership removed during tenant lock wait denies Save before any durable writes", async () => {
    const s = await setup("annotation-access-wait"), member = await fixture.signup("annotation-wait-member"), body = await proposal(s);
    await fixture.db `INSERT INTO organization_memberships(organization_id,user_id,role) VALUES(${s.org},${member.userId},'member')`;
    await fixture.db `INSERT INTO project_memberships(project_id,organization_id,user_id,role) VALUES(${s.projectId},${s.org},${member.userId},'member')`;
    const a = connect(member.client, s.id);
    let release!: () => void, notify!: () => void;
    await a.ready();
    const before = await snapshot(s), entered = new Promise<void>(done => { notify = done; }), released = new Promise<void>(done => { release = done; });
    const blocker = fixture.db.begin(async (tx) => { await tx `SELECT id FROM organizations WHERE id=${s.org} FOR UPDATE`; notify(); await released; await tx `DELETE FROM project_memberships WHERE project_id=${s.projectId} AND user_id=${member.userId}`; });
    await entered;
    const pending = request(path(s, crypto.randomUUID()), member.client, body);
    try {
        await waitFor(async () => (await fixture.db `SELECT count(*)::int AS n FROM pg_stat_activity WHERE wait_event_type='Lock' AND query LIKE '%FROM organizations%FOR UPDATE%'`)[0].n > 0, "Save waiting on tenant authority");
        release();
        await blocker;
        expect((await pending).status).toBe(404);
        expect(await snapshot(s)).toEqual(before);
    }
    finally {
        release();
        await blocker;
        await pending;
        await a.close();
    }
}, 15000);
test("mixed Box Save retains exact kinds, replays once and same-ID type change counts as edit", async () => {
    const s = await setup("annotation-box"), a = connect(s.actor.client, s.id);
    try {
        await a.ready();
        const initial = await proposal(s), box = { ...rectangle(initial), id: createId(), type: "box" as const };
        const mixed = { ...initial, annotations: [initial.annotations[0]!, box] }, op = crypto.randomUUID();
        const saved = await request(path(s, op), s.actor.client, mixed);
        expect(saved.status).toBe(200);
        expect(saved.data.draft.sections[0].blocks[0].annotations).toEqual(mixed.annotations);
        const replay = await request(path(s, op), s.actor.client, mixed);
        expect(replay.status).toBe(200);
        expect(replay.data.recovered).toBe(true);
        expect(replay.data.operation).toEqual(saved.data.operation);
        expect((await request(path(s, op) + query(s, mixed), s.actor.client)).data.operation).toEqual(saved.data.operation);
        const fresh = await proposal(s), changed = { ...fresh, annotations: [{ ...rectangle(initial), type: "box" }, box] };
        expect((await request(path(s, crypto.randomUUID()), s.actor.client, changed)).status).toBe(200);
        const history = (await fixture.request(`/api/contents/${s.id}/history?type=annotations`, s.actor.client)).data;
        expect(history.items[0].summary).toBe("Annotation edited.");
        expect(history.items[1].summary).toBe("2 Annotations added; Screenshot alt text edited.");
        const restored = await request(`/api/contents/${s.id}/restore-operations/${crypto.randomUUID()}`, s.actor.client, { historyId: history.items[1].id, expectedGeneration: 1, expectedRevision: 3, confirmation: true });
        expect(restored.status).toBe(200);
        expect(restored.data.draft.sections[0].blocks[0].annotations).toEqual(mixed.annotations);
        expect((await request(path(s, op) + query(s, mixed), s.actor.client)).data.operation).toEqual(saved.data.operation);
    }
    finally {
        await a.close();
    }
});
test("Member saves directed mixed Arrows with exact replay, status and retained Restore", async () => {
    const s = await setup("annotation-arrow"), member = await fixture.signup("annotation-arrow-member");
    await fixture.db `INSERT INTO organization_memberships(organization_id,user_id,role) VALUES(${s.org},${member.userId},'member')`;
    await fixture.db `INSERT INTO project_memberships(project_id,organization_id,user_id,role) VALUES(${s.projectId},${s.org},${member.userId},'member')`;
    const a = connect(member.client, s.id);
    try {
        await a.ready();
        const initial = await proposal(s), arrows = [{ id: createId(), type: "arrow" as const, x: 0.9, y: 0.8, endX: 0.1, endY: 0.2, label: "Reverse" }, { id: createId(), type: "arrow" as const, x: 0, y: 0.5, endX: 1, endY: 0.5, label: "Horizontal" }, { id: createId(), type: "arrow" as const, x: 0.5, y: 1, endX: 0.5, endY: 0, label: "Vertical" }];
        const mixed = { ...initial, annotations: [...initial.annotations, { ...rectangle(initial), id: createId(), type: "box" as const }, ...arrows] }, op = crypto.randomUUID();
        const saved = await request(path(s, op), member.client, mixed);
        expect(saved.status).toBe(200);
        expect(saved.data.draft.sections[0].blocks[0].annotations).toEqual(mixed.annotations);
        expect((await request(path(s, op), member.client, mixed)).data.operation).toEqual(saved.data.operation);
        const guard = query(s, mixed);
        expect((await request(path(s, op) + guard, member.client)).data.operation).toEqual(saved.data.operation);
        const before = await snapshot(s);
        expect((await request(path(s, crypto.randomUUID()), member.client, mixed)).status).toBe(409);
        expect(await snapshot(s)).toEqual(before);
        const event = (await fixture.request(`/api/contents/${s.id}/history?type=annotations`, member.client)).data.items[0];
        expect(event.summary).toBe("5 Annotations added; Screenshot alt text edited.");
        const restored = await request(`/api/contents/${s.id}/restore-operations/${crypto.randomUUID()}`, s.actor.client, { historyId: event.id, expectedGeneration: 1, expectedRevision: 2, confirmation: true });
        expect(restored.status).toBe(200);
        expect(restored.data.draft.sections[0].blocks[0].annotations).toEqual(mixed.annotations);
        expect((await request(path(s, op) + guard, member.client)).data.operation).toEqual(saved.data.operation);
    }
    finally {
        await a.close();
    }
});
test("Member saves visual Blur with mixed exact recovery and retained original media", async () => {
    const s = await setup("annotation-blur"), member = await fixture.signup("annotation-blur-member");
    await fixture.db `INSERT INTO organization_memberships(organization_id,user_id,role) VALUES(${s.org},${member.userId},'member')`;
    await fixture.db `INSERT INTO project_memberships(project_id,organization_id,user_id,role) VALUES(${s.projectId},${s.org},${member.userId},'member')`;
    const a = connect(member.client, s.id);
    try {
        await a.ready();
        const initial = await proposal(s), blur = { ...rectangle(initial), id: createId(), type: "blur" as const };
        const mixed = { ...initial, annotations: [...initial.annotations, { ...rectangle(initial), id: createId(), type: "box" as const }, { id: createId(), type: "arrow" as const, x: 1, y: 0, endX: 0, endY: 1, label: "Direction" }, blur] }, op = crypto.randomUUID();
        const mediaBefore = await fixture.db `SELECT original_key,sha256,byte_size,width,height FROM media_assets WHERE id=${s.assetId}`;
        const saved = await request(path(s, op), member.client, mixed);
        expect(saved.status).toBe(200);
        expect(saved.data.draft.sections[0].blocks[0]).toMatchObject({ assetId: s.assetId, annotations: mixed.annotations });
        expect(Buffer.from(await readMediaFile({ storageRoot, maxFileBytes: 1 }, s.key, s.bytes.length))).toEqual(s.bytes);
        expect((await request(path(s, op), member.client, mixed)).data.operation).toEqual(saved.data.operation);
        const guard = query(s, mixed);
        expect((await request(path(s, op) + guard, member.client)).data.operation).toEqual(saved.data.operation);
        const before = await snapshot(s);
        expect((await request(path(s, crypto.randomUUID()), member.client, mixed)).status).toBe(409);
        expect(await snapshot(s)).toEqual(before);
        expect(await fixture.db `SELECT original_key,sha256,byte_size,width,height FROM media_assets WHERE id=${s.assetId}`).toEqual(mediaBefore);
        const event = (await fixture.request(`/api/contents/${s.id}/history?type=annotations`, member.client)).data.items[0];
        expect(event.summary).toBe("4 Annotations added; Screenshot alt text edited.");
        const restored = await request(`/api/contents/${s.id}/restore-operations/${crypto.randomUUID()}`, s.actor.client, { historyId: event.id, expectedGeneration: 1, expectedRevision: 2, confirmation: true });
        expect(restored.status).toBe(200);
        expect(restored.data.draft.sections[0].blocks[0].annotations).toEqual(mixed.annotations);
        expect((await request(path(s, op) + guard, member.client)).data.operation).toEqual(saved.data.operation);
    }
    finally {
        await a.close();
    }
});
test("Member applies Crop, legacy omission preserves it, and explicit removal/recovery/Restore retain marks", async () => {
    const s = await setup("annotation-crop"), member = await fixture.signup("annotation-crop-member");
    await fixture.db `INSERT INTO organization_memberships(organization_id,user_id,role) VALUES(${s.org},${member.userId},'member')`;
    await fixture.db `INSERT INTO project_memberships(project_id,organization_id,user_id,role) VALUES(${s.projectId},${s.org},${member.userId},'member')`;
    const a = connect(member.client, s.id);
    const review = () => request(`/api/contents/${s.id}/steps/${s.stepId}/annotation-review?generation=1`, member.client);
    try {
        await a.ready();
        const body = await proposal(s), crop = { x: 0.2, y: 0.1, width: 0.6, height: 0.8 };
        const annotations = [...body.annotations, { ...rectangle(body), id: createId(), type: "box" as const }, { ...rectangle(body), id: createId(), type: "blur" as const }, { id: createId(), type: "arrow" as const, x: 1, y: 0, endX: 0, endY: 1, label: "Direction" }];
        const initial = { ...body, annotations, crop }, op = crypto.randomUUID();
        const block = (a.doc.getMap("draft").get("blocks") as Y.Map<Y.Map<unknown>>).get(s.stepId)!, marks = block.get("annotations"), alt = block.get("altText"), title = block.get("title"), fragment = getDocumentBody(a.doc, s.stepId);
        const mediaBefore = await fixture.db `SELECT original_key,sha256,byte_size,width,height FROM media_assets WHERE id=${s.assetId}`;
        const saved = await request(path(s, op), member.client, initial);
        expect(saved.status).toBe(200);
        expect(saved.data.draft.sections[0].blocks[0]).toMatchObject({ crop, annotations, assetId: s.assetId });
        const fresh = await review();
        expect(fresh.data.step.crop).toEqual(crop);
        expect(fresh.data.baselineDigest).toBe(annotationDigest(canonicalAnnotationBaseline({ annotations, altText: initial.altText, decorative: false, crop })));
        const legacy = { generation: 1, stepId: s.stepId, assetId: s.assetId, baselineDigest: fresh.data.baselineDigest, annotations, altText: "Legacy client description", decorative: false };
        const preserved = await request(path(s, crypto.randomUUID()), member.client, legacy);
        expect(preserved.status).toBe(200);
        expect(preserved.data.draft.sections[0].blocks[0].crop).toEqual(crop);
        expect(preserved.data.operation.stateDigest).toBe(annotationDigest(canonicalAnnotationBaseline({ annotations, altText: legacy.altText, decorative: false, crop })));
        const prose = new Y.XmlText();
        prose.insert(0, "Peer prose survives viewport edit");
        (fragment.get(0) as Y.XmlElement).insert(0, [prose]);
        await a.ready();
        const current = await review(), changedCrop = { x: 0.1, y: 0.2, width: 0.8, height: 0.6 }, change = { ...legacy, baselineDigest: current.data.baselineDigest, crop: changedCrop };
        const changed = await request(path(s, crypto.randomUUID()), member.client, change);
        expect(changed.status).toBe(200);
        expect(changed.data.draft.sections[0].blocks[0].crop).toEqual(changedCrop);
        expect(changed.data.draft.sections[0].blocks[0].body.content[0]).toEqual({ type: "markdown", text: "Peer prose survives viewport edit" });
        expect(block.get("annotations")).toBe(marks);
        expect(block.get("altText")).toBe(alt);
        expect(block.get("title")).toBe(title);
        expect(getDocumentBody(a.doc, s.stepId)).toBe(fragment);
        const cropPoint = (await fixture.request(`/api/contents/${s.id}/history?type=annotations&q=Screenshot%20crop%20changed`, member.client)).data;
        expect(cropPoint.total).toBe(2);
        expect(cropPoint.items[0].summary).toBe("Screenshot crop changed.");
        const noop = { ...change, baselineDigest: (await review()).data.baselineDigest }, before = await snapshot(s), noSave = await request(path(s, crypto.randomUUID()), member.client, noop);
        expect(noSave.status).toBe(200);
        expect(noSave.data.operation.changed).toBe(false);
        const after = await snapshot(s);
        expect({ ...after, receipts: [] }).toEqual({ ...before, receipts: [] });
        expect((await request(path(s, crypto.randomUUID()), member.client, initial)).status).toBe(409);
        const removed = await request(path(s, crypto.randomUUID()), member.client, { ...noop, crop: null });
        expect(removed.status).toBe(200);
        expect(removed.data.draft.sections[0].blocks[0]).not.toHaveProperty("crop");
        expect((await request(path(s, op) + query(s, initial), member.client)).data.operation).toEqual(saved.data.operation);
        expect((await request(path(s, op), member.client, initial)).data.recovered).toBe(true);
        const restored = await request(`/api/contents/${s.id}/restore-operations/${crypto.randomUUID()}`, s.actor.client, { historyId: cropPoint.items[0].id, expectedGeneration: 1, expectedRevision: removed.data.content.revision, confirmation: true });
        expect(restored.status).toBe(200);
        expect(restored.data.draft.sections[0].blocks[0]).toMatchObject({ crop: changedCrop, annotations, assetId: s.assetId });
        const status = await request(path(s, op) + query(s, initial), member.client);
        expect(status.data.operation).toEqual(saved.data.operation);
        expect(status.data.content.generation).toBe(2);
        expect(status.data.draft.sections[0].blocks[0].crop).toEqual(changedCrop);
        expect(await fixture.db `SELECT original_key,sha256,byte_size,width,height FROM media_assets WHERE id=${s.assetId}`).toEqual(mediaBefore);
        expect(Buffer.from(await readMediaFile({ storageRoot, maxFileBytes: 1 }, s.key, s.bytes.length))).toEqual(s.bytes);
    }
    finally {
        await a.close();
    }
});
test("raw Crop add/change/remove and null storage reject; final lease rollback retains uncropped state", async () => {
    const s = await setup("annotation-crop-raw"), body = await proposal(s), crop = { x: 0.2, y: 0.1, width: 0.6, height: 0.8 }, before = await snapshot(s);
    await expect(commitDocumentAnnotations(fixture.db, { storageRoot, maxFileBytes: 1 }, s.auth, s.id, crypto.randomUUID(), { ...body, crop }, 1, async () => { throw new Error("ownership lost"); })).rejects.toThrow("ownership lost");
    expect(await snapshot(s)).toEqual(before);
    const raw = async (state: Uint8Array, revision: number, value: unknown, remove = false) => { const doc = new Y.Doc(); try {
        Y.applyUpdate(doc, state);
        const vector = Y.encodeStateVector(doc), block = (doc.getMap("draft").get("blocks") as Y.Map<Y.Map<unknown>>).get(s.stepId)!;
        if (remove)
            block.delete("crop");
        else
            block.set("crop", value);
        await expect(commitCollaborationUpdate(fixture.db, s.auth, s.id, 1, Y.encodeStateAsUpdate(doc, vector), revision)).rejects.toThrow("unsupported structure");
    }
    finally {
        doc.destroy();
    } };
    await raw(new Uint8Array(before.state[0].encoded_state), 1, crop);
    expect(await snapshot(s)).toEqual(before);
    await commitDocumentAnnotations(fixture.db, { storageRoot, maxFileBytes: 1 }, s.auth, s.id, crypto.randomUUID(), { ...body, crop }, 1, async () => { });
    const cropped = await snapshot(s);
    for (const value of [{ ...crop, x: 0.1 }, null]) {
        await raw(new Uint8Array(cropped.state[0].encoded_state), 2, value);
        expect(await snapshot(s)).toEqual(cropped);
    }
    await raw(new Uint8Array(cropped.state[0].encoded_state), 2, undefined, true);
    expect(await snapshot(s)).toEqual(cropped);
});
