import { purgeExpiredProjects } from "./project-maintenance";
import * as Y from "yjs";
import { HocuspocusProvider, HocuspocusProviderWebsocket } from "@hocuspocus/provider";
import { commitDocumentRedaction } from "./document-redactions";
import { commitCollaborationUpdate } from "./collaboration-store";
import { cleanupMediaFiles, readMediaFile } from "./media-storage";
import { purgeProjectContents } from "./content-store";
import { afterAll, beforeAll, expect, test } from "bun:test";
import sharp from "sharp";
import { createHash } from "node:crypto";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { buildCaptureDraft, createId, decodeDraft, canonicalRedactionProposal, canonicalRedactionState, getDocumentBody, type DocumentRedactionProposal, type DocumentDraft } from "@ossie/shared";
import { createHttpFixture, type Client } from "./http-test-fixture";
import { createCollaboration } from "./collaboration";
import { createApi } from "./api";
import { createContent } from "./content-store";
import { newStorageKey, writeMediaFile } from "./media-storage";
import type { Session } from "./core";
const fixture = createHttpFixture();
let admitted: (() => void) | null = null;
let service: Awaited<ReturnType<typeof createCollaboration>>, server: ReturnType<typeof Bun.serve>, storageRoot: string;
beforeAll(async () => {
    await fixture.setup();
    storageRoot = await mkdtemp(join(tmpdir(), "ossie-redaction-"));
    service = await createCollaboration(fixture.db, fixture.origin, { storageRoot });
    const api = createApi(fixture.db, fixture.origin, { storageRoot }, { ...service, moveRequest: (auth, id, work) => service.moveRequest(auth, id, async () => { const notify = admitted; admitted = null; notify?.(); return work(); }) });
    server = Bun.serve({ port: 0, websocket: service.adapter.websocket, fetch(request, s) {
            return request.headers.get("upgrade") ? service.adapter.handleUpgrade(request, s) : api(request);
        } });
});
afterAll(async () => {
    await service?.close();
    server?.stop(true);
    await fixture.teardown();
    if (storageRoot)
        await rm(storageRoot, { recursive: true, force: true });
});
async function request(path: string, client: Client, body?: object) {
    const response = await fetch(`${server.url.origin}${path}`, { method: body ? "POST" : "GET", headers: {
            cookie: client.cookie, ...(body ? { "content-type": "application/json", origin: fixture.origin } : {})
        }, ...(body ? { body: JSON.stringify(body) } : {}) });
    return { status: response.status, data: await response.json() };
}
async function setup(label: string, twoSteps = false) {
    const actor = await fixture.signup(label), org = await fixture.organization(actor.client, label);
    const projectId = (await fixture.request(`/api/organizations/${org}/projects`, actor.client, { name: label, slug: label })).data.project.id as string;
    const auth = (await fixture.db `SELECT s.id::text,user_id::text,u.name,u.email,active_organization_id::text FROM sessions s JOIN users u ON u.id=s.user_id WHERE user_id=${actor.userId} AND kind='portal'`)[0] as Session;
    const assetId = createId(), key = newStorageKey();
    const bytes = await sharp({ create: { width: 9, height: 7, channels: 4, background: "#f753a4" } }).png().toBuffer();
    await writeMediaFile({ storageRoot, maxFileBytes: 25 * 1024 * 1024 }, key, bytes);
    await fixture.db `INSERT INTO media_assets(id,project_id,creator_id,filename,title,sha256,mime_type,byte_size,width,height,original_key,thumbnail_key) VALUES(${assetId},${projectId},${actor.userId},'source.png','Source',${createHash("sha256").update(bytes).digest("hex")},'image/png',${bytes.length},9,7,${key},${newStorageKey()})`;
    const input = { assetId, width: 9, height: 7, instruction: "Click", altText: "Pink screenshot", sourceUrl: null, click: { x: .1, y: .2 } };
    const bootstrap = buildCaptureDraft("document", "Pixel guide", "", twoSteps ? [input, input] : [input]);
    const stepId = (bootstrap.canonical as DocumentDraft).sections[0]!.blocks[0]!.id;
    const doc = new Y.Doc();
    try {
        Y.applyUpdate(doc, bootstrap.state);
        const block = (doc.getMap("draft").get("blocks") as Y.Map<Y.Map<unknown>>).get(stepId)!;
        block.set("crop", { x: .1, y: .1, width: .8, height: .8 });
        (block.get("annotations") as Y.Array<unknown>).insert(0, [{ id: createId(), type: "blur", x: .1, y: .2, width: .3, height: .4, label: "Visual only" }]);
        bootstrap.state = Y.encodeStateAsUpdate(doc);
        bootstrap.canonical = decodeDraft(bootstrap.state);
    }
    finally {
        doc.destroy();
    }
    const content = await fixture.db.begin(tx => createContent(tx, auth, { id: projectId, organizationId: org }, bootstrap, "capture", [assetId]));
    return { actor, auth, org, projectId, id: content.content.id as string, stepId, assetId, key, bytes };
}
test("editor reviews protected actual screenshot for pixel-removing operation", async () => {
    const s = await setup("redaction-review");
    const result = await request(`/api/contents/${s.id}/steps/${s.stepId}/redaction-review?generation=1`, s.actor.client);
    expect(result.status).toBe(200);
    expect(result.data.source).toEqual({ width: 9, height: 7, pages: 1 });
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
const path = (s: Scope, operationId: string) => `/api/contents/${s.id}/redaction-operations/${operationId}`;
const hash = (value: string) => createHash("sha256").update(value).digest("hex");
const query = (s: Scope, body: DocumentRedactionProposal) => `?generation=${body.generation}&stepId=${body.stepId}&proposalDigest=${hash(canonicalRedactionProposal({ contentId: s.id, ...body }))}`;
async function proposal(s: Scope): Promise<DocumentRedactionProposal> {
    const result = await request(`/api/contents/${s.id}/steps/${s.stepId}/redaction-review?generation=1`, s.actor.client);
    expect(result.status).toBe(200);
    return { generation: 1, stepId: s.stepId, assetId: result.data.step.assetId, baselineDigest: result.data.baselineDigest,
        region: { x: .13, y: .22, width: .32, height: .36 }, altText: "Screenshot with sensitive pixels removed", decorative: false, confirmation: true };
}
async function snapshot(s: Scope) {
    return { draft: await fixture.db `SELECT encoded_state,projection,revision,generation FROM content_drafts WHERE content_id=${s.id}`,
        content: await fixture.db `SELECT revision,generation FROM contents WHERE id=${s.id}`,
        project: await fixture.db `SELECT revision FROM projects WHERE id=${s.projectId}`,
        audits: await fixture.db `SELECT id FROM audit_events WHERE target_id=${s.id} ORDER BY id`,
        history: await fixture.db `SELECT id FROM content_history WHERE content_id=${s.id} ORDER BY id`,
        receipts: await fixture.db `SELECT operation_id FROM document_redaction_operations WHERE content_id=${s.id}`,
        assets: await fixture.db `SELECT id::text,source_asset_id::text FROM media_assets WHERE project_id=${s.projectId} ORDER BY id`,
        references: await fixture.db `SELECT asset_id::text,reference_kind,reference_id::text FROM media_references WHERE project_id=${s.projectId} ORDER BY asset_id,reference_kind,reference_id` };
}
test("Member creates actual derivative, preserving peer body/containers/Crop and another Step's source", async () => {
    const s = await setup("redaction-member", true), member = await fixture.signup("redaction-member-editor");
    await fixture.db `INSERT INTO organization_memberships(organization_id,user_id,role) VALUES(${s.org},${member.userId},'member')`;
    await fixture.db `INSERT INTO project_memberships(project_id,organization_id,user_id,role) VALUES(${s.projectId},${s.org},${member.userId},'member')`;
    const a = connect(member.client, s.id), b = connect(s.actor.client, s.id);
    try {
        await a.ready();
        await b.ready();
        const body = await proposal(s), operationId = crypto.randomUUID();
        const block = (a.doc.getMap("draft").get("blocks") as Y.Map<Y.Map<unknown>>).get(s.stepId)!;
        const identities = [block, block.get("title"), block.get("altText"), block.get("annotations"), getDocumentBody(a.doc, s.stepId)];
        const peerBody = getDocumentBody(b.doc, s.stepId), paragraph = peerBody.get(0) as Y.XmlElement, prose = new Y.XmlText();
        prose.insert(0, "Peer prose remains");
        paragraph.insert(0, [prose]);
        await b.ready();
        await a.ready();
        const saved = await request(path(s, operationId), member.client, body);
        expect(saved.status).toBe(200);
        expect(saved.data.recovered).toBe(false);
        await a.ready();
        await b.ready();
        const step = saved.data.draft.sections[0].blocks[0];
        expect(step.assetId).not.toBe(s.assetId);
        expect(step.annotations).toEqual([]);
        expect(step.crop).toEqual({ x: .1, y: .1, width: .8, height: .8 });
        expect(JSON.stringify(step.body)).toContain("Peer prose remains");
        expect(saved.data.draft.sections[0].blocks[1].assetId).toBe(s.assetId);
        expect([block, block.get("title"), block.get("altText"), block.get("annotations"), getDocumentBody(a.doc, s.stepId)]).toEqual(identities);
        expect(saved.data.operation.stateDigest).toBe(hash(canonicalRedactionState({ assetId: step.assetId, annotations: [], altText: body.altText, decorative: false, crop: step.crop })));
        const media = (await request(`/api/projects/${s.projectId}/media/${step.assetId}`, member.client)).data.asset;
        expect(media).toMatchObject({ sourceType: "derivative", sourceAssetId: s.assetId, source: { id: s.assetId, title: "Source" }, width: 9, height: 7 });
        const keys = (await fixture.db `SELECT original_key FROM media_assets WHERE id=${step.assetId}`)[0];
        const pixels = await sharp(await readMediaFile({ storageRoot, maxFileBytes: 1 }, keys.original_key)).ensureAlpha().raw().toBuffer();
        expect([...pixels.subarray(40, 44)]).toEqual([0, 0, 0, 255]);
        expect(await readMediaFile({ storageRoot, maxFileBytes: 1 }, s.key)).toEqual(s.bytes);
        expect(await fixture.db `SELECT asset_id FROM media_references WHERE reference_kind='draft' AND reference_id=${s.id}`).toHaveLength(2);
        const audit = (await fixture.db `SELECT summary FROM audit_events WHERE target_id=${s.id} AND operation='content.draft.redacted'`)[0];
        expect(audit.summary.changes).toMatchObject({ sourceAssetId: s.assetId, derivativeAssetId: step.assetId, annotationsRemoved: 1, region: body.region });
        await a.close();
        await b.close();
        const status = await request(path(s, operationId) + query(s, body), member.client);
        expect(status.data.operation).toEqual(saved.data.operation);
        const replay = await request(path(s, operationId), member.client, body);
        expect(replay.status).toBe(200);
        expect(replay.data.recovered).toBe(true);
        expect(await fixture.db `SELECT operation_id FROM document_redaction_operations WHERE content_id=${s.id}`).toHaveLength(1);
        expect(await fixture.db `SELECT id FROM audit_events WHERE target_id=${s.id} AND operation='content.draft.redacted'`).toHaveLength(1);
        await fixture.db `DELETE FROM project_memberships WHERE project_id=${s.projectId} AND user_id=${member.userId}`;
        expect((await request(path(s, operationId) + query(s, body), member.client)).status).toBe(404);
    }
    finally {
        await a.close();
        await b.close();
    }
}, 15000);
test("single Step switches exact Draft protection while historical original remains restorable", async () => {
    const s = await setup("redaction-generation"), a = connect(s.actor.client, s.id), body = await proposal(s), op = crypto.randomUUID();
    try {
        await a.ready();
        const saved = await request(path(s, op), s.actor.client, body);
        expect(saved.status).toBe(200);
        expect(await fixture.db `SELECT asset_id FROM media_references WHERE asset_id=${s.assetId} AND reference_kind='draft' AND reference_id=${s.id}`).toHaveLength(0);
        expect(await fixture.db `SELECT asset_id FROM media_references WHERE asset_id=${s.assetId} AND reference_kind='history'`).toHaveLength(1);
        expect((await request(`/api/projects/${s.projectId}/media/${s.assetId}/delete`, s.actor.client, { revision: 1 })).status).toBe(409);
        const history = (await fixture.request(`/api/contents/${s.id}/history`, s.actor.client)).data.items.at(-1).id;
        const restored = await request(`/api/contents/${s.id}/restore-operations/${crypto.randomUUID()}`, s.actor.client, { historyId: history, expectedGeneration: 1, expectedRevision: 2, confirmation: true });
        expect(restored.status).toBe(200);
        expect(restored.data.draft.sections[0].blocks[0].assetId).toBe(s.assetId);
        const status = await request(path(s, op) + query(s, body), s.actor.client);
        expect(status.data.operation).toEqual(saved.data.operation);
        expect(status.data.content.generation).toBe(2);
        expect((await request(path(s, op), s.actor.client, body)).data.recovered).toBe(true);
        expect((await request(path(s, crypto.randomUUID()) + query(s, body), s.actor.client)).status).toBe(409);
        await fixture.db.begin(tx => purgeProjectContents(tx, s.projectId));
        const tombstone = (await fixture.db `SELECT project_id,content_id,step_id,source_asset_id,asset_id,proposal_digest,state_digest,generation,revision FROM document_redaction_operations WHERE actor_id=${s.actor.userId} AND operation_id=${op}::uuid`)[0];
        expect(Object.values(tombstone).every(value => value === null)).toBe(true);
        await fixture.db `UPDATE projects SET deleted_at=clock_timestamp()-interval '31 days',recovery_deadline=clock_timestamp()-interval '1 day' WHERE id=${s.projectId}`;
        expect((await purgeExpiredProjects(fixture.db)).purged).toBe(1);
        expect(await fixture.db `SELECT id FROM media_assets WHERE project_id=${s.projectId}`).toHaveLength(0);
        expect(await fixture.db `SELECT operation_id FROM document_redaction_operations WHERE actor_id=${s.actor.userId} AND content_id IS NULL`).toHaveLength(1);
    }
    finally {
        await a.close();
    }
});
test("cold new operations, competing targets and changed UUID proposals do not attach assets", async () => {
    const s = await setup("redaction-conflict"), body = await proposal(s), op = crypto.randomUUID(), before = await snapshot(s);
    expect((await request(path(s, op), s.actor.client, body)).status).toBe(503);
    expect(await snapshot(s)).toEqual(before);
    const a = connect(s.actor.client, s.id);
    try {
        await a.ready();
        const stale = { ...body, baselineDigest: "0".repeat(64) };
        expect((await request(path(s, op), s.actor.client, stale)).status).toBe(409);
        expect(await snapshot(s)).toEqual(before);
        expect((await request(path(s, op), s.actor.client, body)).status).toBe(200);
        const after = await snapshot(s);
        expect((await request(path(s, op), s.actor.client, { ...body, altText: "Different reviewed proposal" })).status).toBe(409);
        expect(await snapshot(s)).toEqual(after);
        // Distinct confirmed commands can yield identical bytes but distinct provenance.
        const newer = await proposal(s);
        newer.altText = body.altText;
        const again = await request(path(s, crypto.randomUUID()), s.actor.client, newer);
        expect(again.status).toBe(200);
        expect(await fixture.db `SELECT id FROM media_assets WHERE project_id=${s.projectId} AND source_type='derivative'`).toHaveLength(2);
    }
    finally {
        await a.close();
    }
});
test("final lease loss and session expiry roll back attached files/state/receipt while cleanup remains durable", async () => {
    for (const mode of ["lease", "expiry"] as const) {
        const s = await setup(`redaction-rollback-${mode}`), body = await proposal(s), before = await snapshot(s);
        let reached = false;
        if (mode === "expiry")
            await fixture.db `UPDATE sessions SET expires_at=clock_timestamp()+interval '500 milliseconds' WHERE id=${s.auth.id}`;
        await expect(commitDocumentRedaction(fixture.db, { storageRoot, maxFileBytes: 100000 }, s.auth, s.id, crypto.randomUUID(), body, 1, async () => {
            reached = true;
            if (mode === "lease")
                throw new Error("owner lost");
            await Bun.sleep(550);
        })).rejects.toThrow(mode === "lease" ? "owner lost" : "Sign in");
        expect(reached).toBe(true);
        expect(await snapshot(s)).toEqual(before);
        expect((await fixture.db `SELECT storage_key FROM media_file_cleanup`).length).toBeGreaterThanOrEqual(2);
        await cleanupMediaFiles(fixture.db, { storageRoot, maxFileBytes: 100000 });
    }
}, 15000);
test("protected source size/hash and actual decode failures block review and Save without attachment", async () => {
    const s = await setup("redaction-source"), a = connect(s.actor.client, s.id), body = await proposal(s);
    try {
        await a.ready();
        await fixture.db `UPDATE media_assets SET sha256=${"0".repeat(64)} WHERE id=${s.assetId}`;
        const before = await snapshot(s);
        expect((await request(`/api/contents/${s.id}/steps/${s.stepId}/redaction-review?generation=1`, s.actor.client)).status).toBe(409);
        expect((await request(path(s, crypto.randomUUID()), s.actor.client, body)).status).toBe(409);
        expect(await snapshot(s)).toEqual(before);
        const invalidKey = newStorageKey(), invalidBytes = Buffer.from("not a decodable screenshot");
        await writeMediaFile({ storageRoot, maxFileBytes: 100000 }, invalidKey, invalidBytes);
        await fixture.db `UPDATE media_assets SET original_key=${invalidKey},byte_size=${invalidBytes.length},sha256=${createHash("sha256").update(invalidBytes).digest("hex")} WHERE id=${s.assetId}`;
        expect((await request(`/api/contents/${s.id}/steps/${s.stepId}/redaction-review?generation=1`, s.actor.client)).status).toBe(422);
        expect((await request(path(s, crypto.randomUUID()), s.actor.client, body)).status).toBe(422);
        expect(await snapshot(s)).toEqual(before);
    }
    finally {
        await a.close();
    }
});
test("raw asset switching remains denied even to an authorized editor", async () => {
    const s = await setup("redaction-raw"), before = await snapshot(s);
    const row = (await fixture.db `SELECT encoded_state FROM content_drafts WHERE content_id=${s.id}`)[0];
    const doc = new Y.Doc();
    try {
        Y.applyUpdate(doc, row.encoded_state);
        const vector = Y.encodeStateVector(doc);
        (doc.getMap("draft").get("blocks") as Y.Map<Y.Map<unknown>>).get(s.stepId)!.set("assetId", createId());
        await expect(commitCollaborationUpdate(fixture.db, s.auth, s.id, 1, Y.encodeStateAsUpdate(doc, vector), 1)).rejects.toMatchObject({ status: 422 });
        expect(await snapshot(s)).toEqual(before);
    }
    finally {
        doc.destroy();
    }
});
test("streamed POST status cannot overtake admission, and nonowner status cannot report absence", async () => {
    const s = await setup("redaction-stream"), body = await proposal(s), op = crypto.randomUUID(), a = connect(s.actor.client, s.id);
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
        otherServer = Bun.serve({ port: 0, fetch: createApi(fixture.db, fixture.origin, { storageRoot }, other) });
        expect((await fetch(otherServer.url.origin + path(s, crypto.randomUUID()) + query(s, body), { headers: { cookie: s.actor.client.cookie } })).status).toBe(503);
    }
    finally {
        admitted = null;
        otherServer?.stop(true);
        await other?.close();
        await a.close();
    }
});
test("strict scope/confirmation and foreign authority reject before attachment or private recovery", async () => {
    const s = await setup("redaction-private"), foreign = await fixture.signup("redaction-foreign"), body = await proposal(s), op = crypto.randomUUID();
    const before = await snapshot(s);
    for (const invalid of [{ ...body, confirmation: false }, { ...body, crop: null }, { ...body, assetId: [s.assetId] },
        { ...body, region: { ...body.region, strength: 10 } }, { ...body, altText: "\ud800" }])
        expect((await request(path(s, op), s.actor.client, invalid)).status).toBe(422);
    expect((await request(path(s, op) + query(s, body) + "&extra=1", s.actor.client)).status).toBe(422);
    expect((await request(path(s, op) + query(s, body), foreign.client)).status).toBe(404);
    expect((await request(path(s, op), foreign.client, body)).status).toBe(404);
    const denied = await fetch(server.url.origin + path(s, op), { method: "POST", headers: { cookie: s.actor.client.cookie,
            origin: "https://outside.example", "content-type": "application/json" }, body: JSON.stringify(body) });
    expect(denied.status).toBe(403);
    expect(await snapshot(s)).toEqual(before);
});
test("membership loss during tenant wait prevents derivative insertion", async () => {
    const s = await setup("redaction-access-wait"), member = await fixture.signup("redaction-wait-member"), body = await proposal(s);
    await fixture.db `INSERT INTO organization_memberships(organization_id,user_id,role) VALUES(${s.org},${member.userId},'member')`;
    await fixture.db `INSERT INTO project_memberships(project_id,organization_id,user_id,role) VALUES(${s.projectId},${s.org},${member.userId},'member')`;
    const a = connect(member.client, s.id);
    await a.ready();
    let release!: () => void, notify!: () => void;
    const before = await snapshot(s), entered = new Promise<void>(done => { notify = done; }), released = new Promise<void>(done => { release = done; });
    const blocker = fixture.db.begin(async (tx) => {
        await tx `SELECT id FROM organizations WHERE id=${s.org} FOR UPDATE`;
        notify();
        await released;
        await tx `DELETE FROM project_memberships WHERE project_id=${s.projectId} AND user_id=${member.userId}`;
    });
    await entered;
    const pending = request(path(s, crypto.randomUUID()), member.client, body);
    try {
        await waitFor(async () => (await fixture.db `SELECT count(*)::int AS n FROM pg_stat_activity WHERE wait_event_type='Lock' AND query LIKE '%FROM organizations%FOR UPDATE%'`)[0].n > 0, "redaction waits for authority");
        release();
        await blocker;
        expect((await pending).status).toBe(404);
        expect(await snapshot(s)).toEqual(before);
        expect((await request(path(s, crypto.randomUUID()) + query(s, body), member.client)).status).toBe(404);
    }
    finally {
        release();
        await blocker;
        await pending;
        await a.close();
    }
}, 15000);
test("disconnect while waiting on Project keeps the room pinned until durable fanout", async () => {
    const s = await setup("redaction-pin"), body = await proposal(s), a = connect(s.actor.client, s.id);
    await a.ready();
    let release!: () => void, notify!: () => void;
    const entered = new Promise<void>(done => { notify = done; }), released = new Promise<void>(done => { release = done; });
    const blocker = fixture.db.begin(async (tx) => { await tx `SELECT id FROM projects WHERE id=${s.projectId} FOR UPDATE`; notify(); await released; });
    await entered;
    const pending = request(path(s, crypto.randomUUID()), s.actor.client, body);
    try {
        await waitFor(async () => (await fixture.db `SELECT count(*)::int AS n FROM pg_stat_activity WHERE wait_event_type='Lock' AND query LIKE '%FROM projects%FOR UPDATE%'`)[0].n > 0, "redaction waits after pin");
        await a.close();
        release();
        await blocker;
        const saved = await pending;
        expect(saved.status).toBe(200);
        const fresh = connect(s.actor.client, s.id);
        try {
            await fresh.ready();
            expect((fresh.doc.getMap("draft").get("blocks") as Y.Map<Y.Map<unknown>>).get(s.stepId)!.get("assetId")).toBe(saved.data.operation.assetId);
        }
        finally {
            await fresh.close();
        }
    }
    finally {
        release();
        await blocker;
        await pending;
        await a.close();
    }
}, 15000);
test("normal uploads exclude derivative SHA candidates and retain upload/capture dedup semantics", async () => {
    const s = await setup("redaction-dedup"), body = await proposal(s), a = connect(s.actor.client, s.id);
    try {
        await a.ready();
        const saved = await request(path(s, crypto.randomUUID()), s.actor.client, body);
        expect(saved.status).toBe(200);
        const derivativeId = saved.data.operation.assetId, keys = (await fixture.db `SELECT original_key FROM media_assets WHERE id=${derivativeId}`)[0];
        const bytes = await readMediaFile({ storageRoot, maxFileBytes: 100000 }, keys.original_key);
        async function upload() {
            const response = await fetch(`${server.url.origin}/api/projects/${s.projectId}/media/uploads/${crypto.randomUUID()}?filename=ordinary.png`, {
                method: "POST", headers: { cookie: s.actor.client.cookie, origin: fixture.origin, "content-type": "image/png" }, body: bytes
            });
            return { status: response.status, data: await response.json() };
        }
        const ordinary = await upload();
        expect(ordinary.status).toBe(201);
        expect(ordinary.data.asset.id).not.toBe(derivativeId);
        expect(ordinary.data.asset.sourceType).toBe("upload");
        expect(ordinary.data.asset.sourceAssetId).toBeNull();
        const duplicate = await upload();
        expect(duplicate.status).toBe(200);
        expect(duplicate.data.asset.id).toBe(ordinary.data.asset.id);
        await fixture.db.begin(tx => purgeProjectContents(tx, s.projectId));
        expect((await request(`/api/projects/${s.projectId}/media/${s.assetId}/delete`, s.actor.client, { revision: 1 })).status).toBe(200);
        const relation = (await request(`/api/projects/${s.projectId}/media/${derivativeId}`, s.actor.client)).data.asset;
        expect(relation.sourceAssetId).toBeNull();
        expect(relation.source).toBeNull();
    }
    finally {
        await a.close();
    }
});
