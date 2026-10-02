import { commitDocumentRemoval } from "./document-removals";
import { purgeExpiredProjects } from "./project-maintenance";
import * as Y from "yjs";
import { HocuspocusProvider, HocuspocusProviderWebsocket } from "@hocuspocus/provider";
import { commitCollaborationUpdate } from "./collaboration-store";
import { purgeProjectContents } from "./content-store";
import { afterAll, beforeAll, expect, test } from "bun:test";
import sharp from "sharp";
import { createHash } from "node:crypto";
import { mkdtemp, rm, unlink, readdir } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { buildCaptureDraft, createId, decodeDraft, getDocumentBody, ActorDraftUndo, canonicalRemovalProposal, canonicalRemovalState, type DocumentRemovalProposal, type DocumentDraft } from "@ossie/shared";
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
    storageRoot = await mkdtemp(join(tmpdir(), "ossie-removal-"));
    service = await createCollaboration(fixture.db, fixture.origin, { storageRoot, maxFileBytes: 1 });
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
    const input = { assetId, width: 9, height: 7, instruction: "Click", altText: "Pink screenshot", sourceUrl: "https://example.test/flow", click: { x: .1, y: .2 } };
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
test("removal review allows a missing old screenshot without reading its file", async () => {
    const s = await setup("removal-missing-old");
    await unlink(join(storageRoot, s.key));
    const result = await request(`/api/contents/${s.id}/steps/${s.stepId}/removal-review?generation=1`, s.actor.client);
    expect(result.status).toBe(200);
    expect(result.data.step).toMatchObject({ assetId: s.assetId, altText: "Pink screenshot" });
    expect(result.data.baselineDigest).toMatch(/^[0-9a-f]{64}$/);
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
const path = (s: Scope, op: string) => `/api/contents/${s.id}/removal-operations/${op}`;
const hash = (value: string) => createHash("sha256").update(value).digest("hex");
const query = (s: Scope, body: DocumentRemovalProposal) => `?generation=${body.generation}&stepId=${body.stepId}&proposalDigest=${hash(canonicalRemovalProposal({ contentId: s.id, ...body }))}`;
async function proposal(s: Scope): Promise<DocumentRemovalProposal> {
    const review = await request(`/api/contents/${s.id}/steps/${s.stepId}/removal-review?generation=1`, s.actor.client);
    expect(review.status).toBe(200);
    return { generation: 1, stepId: s.stepId, assetId: s.assetId, baselineDigest: review.data.baselineDigest, confirmation: true };
}
async function snapshot(s: Scope) {
    return { cleanup: await fixture.db `SELECT storage_key FROM media_file_cleanup ORDER BY storage_key`, draft: await fixture.db `SELECT encoded_state,projection,revision,generation FROM content_drafts WHERE content_id=${s.id}`,
        content: await fixture.db `SELECT revision,generation FROM contents WHERE id=${s.id}`,
        project: await fixture.db `SELECT revision FROM projects WHERE id=${s.projectId}`,
        audits: await fixture.db `SELECT id FROM audit_events WHERE target_id=${s.id} ORDER BY id`,
        history: await fixture.db `SELECT id FROM content_history WHERE content_id=${s.id} ORDER BY id`,
        receipts: await fixture.db `SELECT operation_id FROM document_removal_operations WHERE content_id=${s.id}`,
        assets: await fixture.db `SELECT id::text,sha256,original_key,source_asset_id::text FROM media_assets WHERE project_id=${s.projectId} ORDER BY id`,
        references: await fixture.db `SELECT asset_id::text,reference_kind,reference_id::text FROM media_references WHERE project_id=${s.projectId} ORDER BY asset_id,reference_kind,reference_id` };
}
test("Member removes missing old source, clears marks/Crop and preserves peer prose/nested identity/another Step", async () => {
    const s = await setup("removal-member", true), member = await fixture.signup("removal-editor");
    await fixture.db `INSERT INTO organization_memberships(organization_id,user_id,role) VALUES(${s.org},${member.userId},'member')`;
    await fixture.db `INSERT INTO project_memberships(project_id,organization_id,user_id,role) VALUES(${s.projectId},${s.org},${member.userId},'member')`;
    await unlink(join(storageRoot, s.key));
    const a = connect(member.client, s.id), b = connect(s.actor.client, s.id);
    try {
        await a.ready();
        await b.ready();
        const body = await proposal(s), op = crypto.randomUUID();
        const block = (a.doc.getMap("draft").get("blocks") as Y.Map<Y.Map<unknown>>).get(s.stepId)!;
        const identities = [block, block.get("title"), block.get("altText"), block.get("annotations"), getDocumentBody(a.doc, s.stepId)];
        const paragraph = getDocumentBody(b.doc, s.stepId).get(0) as Y.XmlElement, prose = new Y.XmlText();
        prose.insert(0, "Peer instructions survive removal");
        paragraph.insert(0, [prose]);
        await b.ready();
        await a.ready();
        const filesBefore = (await readdir(storageRoot)).sort();
        const saved = await request(path(s, op), member.client, body);
        expect(saved.status).toBe(200);
        expect(saved.data.recovered).toBe(false);
        await a.ready();
        await b.ready();
        const step = saved.data.draft.sections[0].blocks[0];
        expect(step.assetId).toBe(null);
        expect(step.annotations).toEqual([]);
        expect(step.crop).toBeUndefined();
        expect(step.altText).toBe("Pink screenshot");
        expect(step.sourceUrl).toBe("https://example.test/flow");
        expect(JSON.stringify(step.body)).toContain("Peer instructions survive removal");
        expect(saved.data.draft.sections[0].blocks[1].assetId).toBe(s.assetId);
        expect([block, block.get("title"), block.get("altText"), block.get("annotations"), getDocumentBody(a.doc, s.stepId)]).toEqual(identities);
        expect(saved.data.operation).toMatchObject({ sourceAssetId: s.assetId, stepId: s.stepId, operationId: op });
        expect(saved.data.operation.stateDigest).toBe(hash(canonicalRemovalState({ assetId: null, annotations: [], altText: "Pink screenshot", decorative: false })));
        expect((await readdir(storageRoot)).sort()).toEqual(filesBefore);
        expect(await fixture.db `SELECT asset_id FROM media_references WHERE reference_kind='draft' AND reference_id=${s.id}`).toHaveLength(1);
        const audit = (await fixture.db `SELECT summary FROM audit_events WHERE target_id=${s.id} AND operation='content.draft.screenshot-removed'`)[0];
        expect(audit.summary.changes).toMatchObject({ sourceAssetId: s.assetId, annotationsRemoved: 1, cropRemoved: true });
        await a.close();
        await b.close();
        expect((await request(path(s, op) + query(s, body), member.client)).data.operation).toEqual(saved.data.operation);
        const replay = await request(path(s, op), member.client, body);
        expect(replay.status).toBe(200);
        expect(replay.data.recovered).toBe(true);
        expect(await fixture.db `SELECT id FROM document_removal_operations WHERE content_id=${s.id}`).toHaveLength(1);
        expect(await fixture.db `SELECT id FROM audit_events WHERE target_id=${s.id} AND operation='content.draft.screenshot-removed'`).toHaveLength(1);
        await fixture.db `DELETE FROM project_memberships WHERE project_id=${s.projectId} AND user_id=${member.userId}`;
        expect((await request(path(s, op) + query(s, body), member.client)).status).toBe(404);
    }
    finally {
        await a.close();
        await b.close();
    }
}, 15000);
test("final lease loss and session expiry roll back Draft/reference/history/receipt changes without file work", async () => {
    for (const mode of ["lease", "expiry"] as const) {
        const s = await setup(`removal-rollback-${mode}`), body = await proposal(s), before = await snapshot(s);
        let reached = false;
        if (mode === "expiry")
            await fixture.db `UPDATE sessions SET expires_at=clock_timestamp()+interval '500 milliseconds' WHERE id=${s.auth.id}`;
        await expect(commitDocumentRemoval(fixture.db, s.auth, s.id, crypto.randomUUID(), body, 1, async () => {
            reached = true;
            if (mode === "lease")
                throw new Error("owner lost");
            await Bun.sleep(550);
        })).rejects.toThrow(mode === "lease" ? "owner lost" : "Sign in");
        expect(reached).toBe(true);
        expect(await snapshot(s)).toEqual(before);
    }
}, 15000);
test("streamed POST admission prevents false status absence and nonowner process refuses status", async () => {
    const s = await setup("removal-stream"), body = await proposal(s), op = crypto.randomUUID(), a = connect(s.actor.client, s.id);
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
test("membership removed during tenant wait rejects removal before writes", async () => {
    const s = await setup("removal-access-wait"), member = await fixture.signup("removal-wait-editor"), body = await proposal(s);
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
        await waitFor(async () => (await fixture.db `SELECT count(*)::int AS n FROM pg_stat_activity WHERE wait_event_type='Lock' AND query LIKE '%FROM organizations%FOR UPDATE%'`)[0].n > 0, "removal waits for authority");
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
test("room pin survives final socket disconnect during Project wait", async () => {
    const s = await setup("removal-pin"), body = await proposal(s), a = connect(s.actor.client, s.id);
    await a.ready();
    let release!: () => void, notify!: () => void;
    const entered = new Promise<void>(done => { notify = done; }), released = new Promise<void>(done => { release = done; });
    const blocker = fixture.db.begin(async (tx) => { await tx `SELECT id FROM projects WHERE id=${s.projectId} FOR UPDATE`; notify(); await released; });
    await entered;
    const pending = request(path(s, crypto.randomUUID()), s.actor.client, body);
    try {
        await waitFor(async () => (await fixture.db `SELECT count(*)::int AS n FROM pg_stat_activity WHERE wait_event_type='Lock' AND query LIKE '%FROM projects%FOR UPDATE%'`)[0].n > 0, "removal waits after pin");
        await a.close();
        release();
        await blocker;
        const saved = await pending;
        expect(saved.status).toBe(200);
        const fresh = connect(s.actor.client, s.id);
        try {
            await fresh.ready();
            expect((fresh.doc.getMap("draft").get("blocks") as Y.Map<Y.Map<unknown>>).get(s.stepId)!.get("assetId")).toBeNull();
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
test("last Draft image claim releases while history remains and null-image history restores without file lookup", async () => {
    const s = await setup("removal-history"), body = await proposal(s), op = crypto.randomUUID(), a = connect(s.actor.client, s.id);
    try {
        await a.ready();
        const saved = await request(path(s, op), s.actor.client, body);
        expect(saved.status).toBe(200);
        expect(await fixture.db `SELECT asset_id FROM media_references WHERE reference_kind='draft' AND reference_id=${s.id}`).toHaveLength(0);
        expect(await fixture.db `SELECT asset_id FROM media_references WHERE asset_id=${s.assetId} AND reference_kind='history'`).toHaveLength(1);
        expect((await request(`/api/projects/${s.projectId}/media/${s.assetId}/delete`, s.actor.client, { revision: 1 })).status).toBe(409);
        const history = (await fixture.request(`/api/contents/${s.id}/history`, s.actor.client)).data.items;
        const removedPoint = history[0].id;
        const originalPoint = history.at(-1).id;
        const restoreOriginal = await request(`/api/contents/${s.id}/restore-operations/${crypto.randomUUID()}`, s.actor.client, { historyId: originalPoint, expectedGeneration: 1, expectedRevision: 2, confirmation: true });
        expect(restoreOriginal.status).toBe(200);
        expect(restoreOriginal.data.draft.sections[0].blocks[0].assetId).toBe(s.assetId);
        await unlink(join(storageRoot, s.key));
        const restoreRemoved = await request(`/api/contents/${s.id}/restore-operations/${crypto.randomUUID()}`, s.actor.client, { historyId: removedPoint, expectedGeneration: 2, expectedRevision: 3, confirmation: true });
        expect(restoreRemoved.status).toBe(200);
        expect(restoreRemoved.data.draft.sections[0].blocks[0].assetId).toBeNull();
        expect(await fixture.db `SELECT asset_id FROM media_references WHERE reference_kind='draft' AND reference_id=${s.id}`).toHaveLength(0);
        const status = await request(path(s, op) + query(s, body), s.actor.client);
        expect(status.data.operation).toEqual(saved.data.operation);
        expect(status.data.content.generation).toBe(3);
        expect((await request(path(s, op), s.actor.client, body)).data.recovered).toBe(true);
        expect((await request(path(s, crypto.randomUUID()) + query(s, body), s.actor.client)).status).toBe(409);
        await fixture.db.begin(tx => purgeProjectContents(tx, s.projectId));
        const tombstone = (await fixture.db `SELECT project_id,content_id,step_id,source_asset_id,proposal_digest,state_digest,generation,revision FROM document_removal_operations WHERE actor_id=${s.actor.userId} AND operation_id=${op}::uuid`)[0];
        expect(Object.values(tombstone).every(value => value === null)).toBe(true);
        await fixture.db `UPDATE projects SET deleted_at=clock_timestamp()-interval '31 days',recovery_deadline=clock_timestamp()-interval '1 day' WHERE id=${s.projectId}`;
        expect((await purgeExpiredProjects(fixture.db)).purged).toBe(1);
    }
    finally {
        await a.close();
    }
});
test("cold command, competing alt baseline, changed UUID and raw remove/reattach reject atomically", async () => {
    const s = await setup("removal-conflict"), body = await proposal(s), op = crypto.randomUUID(), before = await snapshot(s);
    expect((await request(path(s, op), s.actor.client, body)).status).toBe(503);
    expect(await snapshot(s)).toEqual(before);
    const a = connect(s.actor.client, s.id);
    try {
        await a.ready();
        const block = (a.doc.getMap("draft").get("blocks") as Y.Map<Y.Map<unknown>>).get(s.stepId)!;
        const alt = block.get("altText") as Y.Text;
        alt.insert(alt.length, " peer");
        await a.ready();
        const changed = await snapshot(s);
        expect((await request(path(s, op), s.actor.client, body)).status).toBe(409);
        expect(await snapshot(s)).toEqual(changed);
        const latest = await proposal(s);
        const state = (await fixture.db `SELECT encoded_state FROM content_drafts WHERE content_id=${s.id}`)[0].encoded_state;
        const raw = new Y.Doc();
        Y.applyUpdate(raw, new Uint8Array(state));
        let vector = Y.encodeStateVector(raw);
        const node = (raw.getMap("draft").get("blocks") as Y.Map<Y.Map<unknown>>).get(s.stepId)!;
        node.set("assetId", null);
        node.delete("crop");
        (node.get("annotations") as Y.Array<unknown>).delete(0, 1);
        await expect(commitCollaborationUpdate(fixture.db, s.auth, s.id, 1, Y.encodeStateAsUpdate(raw, vector), 2)).rejects.toMatchObject({ status: 422 });
        raw.destroy();
        expect(await snapshot(s)).toEqual(changed);
        const removed = await request(path(s, op), s.actor.client, latest);
        expect(removed.status).toBe(200);
        expect((await request(path(s, op), s.actor.client, { ...latest, baselineDigest: "0".repeat(64) })).status).toBe(409);
        const saved = await snapshot(s), rawAgain = new Y.Doc();
        Y.applyUpdate(rawAgain, new Uint8Array(saved.draft[0].encoded_state));
        vector = Y.encodeStateVector(rawAgain);
        (rawAgain.getMap("draft").get("blocks") as Y.Map<Y.Map<unknown>>).get(s.stepId)!.set("assetId", s.assetId);
        await expect(commitCollaborationUpdate(fixture.db, s.auth, s.id, 1, Y.encodeStateAsUpdate(rawAgain, vector), 3)).rejects.toMatchObject({ status: 422 });
        rawAgain.destroy();
        expect(await snapshot(s)).toEqual(saved);
        expect((await request(`/api/contents/${s.id}/steps/${s.stepId}/annotation-review?generation=1`, s.actor.client)).status).toBe(404);
        expect((await request(`/api/contents/${s.id}/steps/${s.stepId}/removal-review?generation=1`, s.actor.client)).status).toBe(404);
        for (const patch of [{ confirmation: false }, { assetId: null }, { assetId: [s.assetId] }, { altText: "hidden" }])
            expect((await request(path(s, crypto.randomUUID()), s.actor.client, { ...latest, ...patch })).status).toBe(422);
        expect(await snapshot(s)).toEqual(saved);
        const outsider = await fixture.signup("removal-outsider");
        expect((await request(path(s, op) + query(s, latest), outsider.client)).status).toBe(404);
    }
    finally {
        await a.close();
    }
});
test("pre-removal native alt Undo persists through the retained container and cannot reattach the image", async () => {
    const s = await setup("removal-native-alt"), a = connect(s.actor.client, s.id);
    let undo: ActorDraftUndo | undefined;
    try {
        await a.ready();
        undo = new ActorDraftUndo(a.doc);
        undo.edit({ type: "step", id: s.stepId, field: "altText" }, "Edited informative image");
        await a.ready();
        const body = await proposal(s), saved = await request(path(s, crypto.randomUUID()), s.actor.client, body);
        expect(saved.status).toBe(200);
        await a.ready();
        undo.undo();
        await a.ready();
        const draft = decodeDraft(new Uint8Array((await fixture.db `SELECT encoded_state FROM content_drafts WHERE content_id=${s.id}`)[0].encoded_state)) as DocumentDraft;
        expect(draft.sections[0]!.blocks[0]).toMatchObject({ assetId: null, altText: "Pink screenshot", annotations: [] });
        undo.redo();
        await a.ready();
        const block = (a.doc.getMap("draft").get("blocks") as Y.Map<Y.Map<unknown>>).get(s.stepId)!;
        expect(block.get("assetId")).toBeNull();
        expect((block.get("altText") as Y.Text).toString()).toBe("Edited informative image");
        undo.edit({ type: "step", id: s.stepId, field: "altText" }, "");
        await a.ready();
        expect(decodeDraft(Y.encodeStateAsUpdate(a.doc))).toMatchObject({ sections: [{ blocks: [{ assetId: null, altText: "" }] }] });
    }
    finally {
        undo?.destroy();
        await a.close();
    }
});
test("unadmitted operation status reports authoritative absence after a peer removed the screenshot", async () => {
    const s = await setup("removal-peer-absence"), body = await proposal(s), a = connect(s.actor.client, s.id);
    try {
        await a.ready();
        expect((await request(path(s, crypto.randomUUID()), s.actor.client, body)).status).toBe(200);
        await a.close();
        for (const family of ["removal", "annotation", "redaction", "replacement"]) {
            const result = await request(`/api/contents/${s.id}/${family}-operations/${crypto.randomUUID()}` + query(s, body), s.actor.client);
            expect(result.status).toBe(200);
            expect(result.data.operation).toBeNull();
            expect(result.data.draft.sections[0].blocks[0].assetId).toBeNull();
        }
    }
    finally {
        await a.close();
    }
});
