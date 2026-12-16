import * as Y from "yjs";
import { HocuspocusProvider, HocuspocusProviderWebsocket } from "@hocuspocus/provider";
import { buildCaptureDraft, buildBlankDraft, createId, decodeDraft, getDraftLabel, editDraftLabel, type DocumentDraft } from "@ossie/shared";
import { createHash, randomBytes } from "node:crypto";
import { writeFile } from "node:fs/promises";
import { createContent, purgeProjectContents } from "./content-store";
import { commitDocumentRestore } from "./document-restore";
import { commitCollaborationUpdate } from "./collaboration-store";
import { writeMediaFile, newStorageKey } from "./media-storage";
import type { Session } from "./core";
import { afterAll, beforeAll, expect, test } from "bun:test";
import { createCollaboration } from "./collaboration";
import { createApi } from "./api";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createHttpFixture, type Client } from "./http-test-fixture";
const fixture = createHttpFixture();
let admitted: (() => void) | null = null;
let service: Awaited<ReturnType<typeof createCollaboration>>, server: ReturnType<typeof Bun.serve>, storageRoot: string;
beforeAll(async () => {
  await fixture.setup();
  storageRoot = await mkdtemp(join(tmpdir(), "ossie-restore-"));
  service = await createCollaboration(fixture.db, fixture.origin, { storageRoot, maxFileBytes: 1 });
  const api = createApi(fixture.db, fixture.origin, { storageRoot }, { ...service, moveRequest: (auth, id, work) => service.moveRequest(auth, id, async () => { const notify = admitted; admitted = null; notify?.(); return work(); }) });
  server = Bun.serve({ port: 0, websocket: service.adapter.websocket, fetch(request, s) { return request.headers.get("upgrade") ? service.adapter.handleUpgrade(request, s) : api(request); } });
});
afterAll(async () => { await service?.close(); server?.stop(true); await fixture.teardown(); if (storageRoot)
  await rm(storageRoot, { recursive: true, force: true }); });
async function request(path: string, client: Client, body?: object) {
  const response = await fetch(`${server.url.origin}${path}`, { method: body ? "POST" : "GET", headers: { cookie: client.cookie, ...(body ? { "content-type": "application/json", origin: fixture.origin } : {}) }, ...(body ? { body: JSON.stringify(body) } : {}) });
  return { status: response.status, data: await response.json() };
}
async function setup(label: string) {
  const actor = await fixture.signup(label), org = await fixture.organization(actor.client, label);
  const projectId = (await fixture.request(`/api/organizations/${org}/projects`, actor.client, { name: label, slug: label })).data.project.id as string;
  const created = await fixture.request(`/api/projects/${projectId}/contents`, actor.client, { operationId: crypto.randomUUID(), kind: "document", title: "Restore guide", summary: "" });
  expect(created.status).toBe(201);
  const id = created.data.content.id as string;
  const historyId = (await fixture.request(`/api/contents/${id}/history`, actor.client)).data.items[0].id as string;
  return { actor, org, projectId, id, historyId };
}
test("Owner reviews a retained Draft point before whole-Draft Restore", async () => {
  const s = await setup("restore-review");
  const review = await request(`/api/contents/${s.id}/history/${s.historyId}/restore-review`, s.actor.client);
  expect(review.status).toBe(200);
  expect(review.data.content.generation).toBe(1);
  expect(review.data.current).toEqual(review.data.requested);
  expect(review.data.media).toEqual({ required: 0, available: 0, missing: [] });
});
function proposal(s: Awaited<ReturnType<typeof setup>>, generation = 1, revision = 1) { return { historyId: s.historyId, expectedGeneration: generation, expectedRevision: revision, confirmation: true as const }; }
function operationPath(s: Awaited<ReturnType<typeof setup>>, op: string) { return `/api/contents/${s.id}/restore-operations/${op}`; }
function query(body: ReturnType<typeof proposal>) { return `?historyId=${body.historyId}&expectedGeneration=${body.expectedGeneration}&expectedRevision=${body.expectedRevision}`; }
test("cold same-visible Restore increments generation/revision and exact old-generation recovery returns current state", async () => {
  const s = await setup("restore-cold"), op = crypto.randomUUID(), body = proposal(s), path = operationPath(s, op);
  const absent = await request(path + query(body), s.actor.client);
  expect(absent.status).toBe(200);
  expect(absent.data.operation).toBeNull();
  const restored = await request(path, s.actor.client, body);
  expect(restored.status).toBe(200);
  expect(restored.data.recovered).toBe(false);
  expect(restored.data.operation).toMatchObject({ operationId: op, sourceHistoryId: s.historyId, previousGeneration: 1, previousRevision: 1, generation: 2, revision: 2 });
  expect(restored.data.content).toMatchObject({ generation: 2, revision: 2 });
  expect(restored.data.draft.title).toBe("Restore guide");
  const recovered = await request(path, s.actor.client, body);
  expect(recovered.status).toBe(200);
  expect(recovered.data.recovered).toBe(true);
  expect(recovered.data.operation).toEqual(restored.data.operation);
  const status = await request(path + query(body), s.actor.client);
  expect(status.status).toBe(200);
  expect(status.data.operation).toEqual(restored.data.operation);
  const state = (await fixture.db`SELECT encoded_state FROM content_drafts WHERE content_id=${s.id}`)[0].encoded_state;
  const doc = new Y.Doc(); Y.applyUpdate(doc, new Uint8Array(state));
  const vector = Y.encodeStateVector(doc);
  editDraftLabel(doc, { type: "draft", field: "title" }, "Newer saved edit", {});
  await commitCollaborationUpdate(fixture.db, await authFor(s), s.id, 2, Y.encodeStateAsUpdate(doc, vector), 2); doc.destroy();
  const afterEdit = await request(path + query(body), s.actor.client);
  expect(afterEdit.data.operation.revision).toBe(2); expect(afterEdit.data.content.revision).toBe(3); expect(afterEdit.data.draft.title).toBe("Newer saved edit");
  const editReplay = await request(path, s.actor.client, body); expect(editReplay.status).toBe(200); expect(editReplay.data.draft.title).toBe("Newer saved edit");
  const newer = await request(operationPath(s, crypto.randomUUID()), s.actor.client, proposal(s, 2, 3));
  expect(newer.status).toBe(200);
  const afterNewer = await request(path + query(body), s.actor.client);
  expect(afterNewer.data.operation.generation).toBe(2);
  expect(afterNewer.data.content.generation).toBe(3);
  expect((await request(path, s.actor.client, { ...body, expectedRevision: 2 })).status).toBe(409);
  expect((await request(operationPath(s, crypto.randomUUID()), s.actor.client, body)).status).toBe(409);
  const history = await fixture.request(`/api/contents/${s.id}/history?type=restoration`, s.actor.client);
  expect(history.data.total).toBe(2);
  expect(history.data.items[0].label).toBe("Document restored");
  const sourceTime = (await fixture.db `SELECT created_at FROM content_history WHERE id=${s.historyId}`)[0].created_at.toISOString();
  expect(history.data.items[0].summary).toBe(`Restored the Draft saved at ${sourceTime}.`);
  expect((await fixture.request(`/api/contents/${s.id}/history?q=${encodeURIComponent(sourceTime)}`, s.actor.client)).data.total).toBe(2);
  expect((await fixture.db `SELECT count(*)::int AS n FROM content_history WHERE content_id=${s.id}`)[0].n).toBe(4);
  expect((await fixture.db `SELECT count(*)::int AS n FROM audit_events WHERE target_id=${s.id} AND operation='content.draft.restored'`)[0].n).toBe(2);
});
async function authFor(s: Awaited<ReturnType<typeof setup>>) {
  return (await fixture.db `SELECT s.id::text,user_id::text,u.name,u.email,active_organization_id::text FROM sessions s JOIN users u ON u.id=s.user_id WHERE user_id=${s.actor.userId} AND kind='portal'`)[0] as Session;
}
async function snapshot(s: Awaited<ReturnType<typeof setup>>) {
  return { contents: await fixture.db `SELECT title,summary,generation,revision FROM contents WHERE id=${s.id}`, state: await fixture.db `SELECT encoded_state,projection,generation,revision FROM content_drafts WHERE content_id=${s.id}`, project: await fixture.db `SELECT revision FROM projects WHERE id=${s.projectId}`, history: await fixture.db `SELECT id::text,audit_event_id::text FROM content_history WHERE content_id=${s.id} ORDER BY id`, audits: await fixture.db `SELECT id::text FROM audit_events WHERE target_id=${s.id} ORDER BY id`, receipts: await fixture.db `SELECT operation_id FROM document_restore_operations WHERE content_id=${s.id}`, media: await fixture.db `SELECT asset_id::text,reference_kind,reference_id::text FROM media_references WHERE project_id=${s.projectId} ORDER BY asset_id,reference_kind,reference_id` };
}
test("final lease loss and expiry roll back state, history, audit, references, Project revision and receipt", async () => {
  const s = await setup("restore-final-guards"), before = await snapshot(s), auth = await authFor(s);
  await expect(commitDocumentRestore(fixture.db, { storageRoot, maxFileBytes: 1 }, auth, s.id, crypto.randomUUID(), proposal(s), async () => { throw new Error("synthetic owner loss"); })).rejects.toThrow("synthetic owner loss");
  expect(await snapshot(s)).toEqual(before);
  await fixture.db `UPDATE sessions SET expires_at=clock_timestamp()+interval '200 milliseconds' WHERE id=${auth.id}`;
  await expect(commitDocumentRestore(fixture.db, { storageRoot, maxFileBytes: 1 }, auth, s.id, crypto.randomUUID(), proposal(s), async () => { await Bun.sleep(300); })).rejects.toMatchObject({ status: 401 });
  expect(await snapshot(s)).toEqual(before);
});
test("streamed POST admission serializes exact status before its UUID outcome exists", async () => {
  const s = await setup("restore-streamed"), op = crypto.randomUUID(), body = proposal(s), path = operationPath(s, op);
  const secondLogin = { cookie: "" };
  expect((await fixture.request("/api/auth/signin", secondLogin, { email: "restore-streamed@example.test", password: "test-password-123" })).status).toBe(200);
  let controller!: ReadableStreamDefaultController<Uint8Array>, notify!: () => void;
  const accepted = new Promise<void>(resolve => { notify = resolve; });
  admitted = notify;
  const stream = new ReadableStream<Uint8Array>({ start(value) { controller = value; } });
  const pending = fetch(`${server.url.origin}${path}`, { method: "POST", headers: { cookie: s.actor.client.cookie, origin: fixture.origin, "content-type": "application/json" }, body: stream, duplex: "half" } as RequestInit);
  controller.enqueue(new TextEncoder().encode('{"historyId":'));
  await accepted;
  let settled = false;
  const status = request(path + query(body), secondLogin).then(value => { settled = true; return value; });
  await Bun.sleep(100);
  expect(settled).toBe(false);
  controller.enqueue(new TextEncoder().encode(JSON.stringify(body).slice('{"historyId":'.length)));
  controller.close();
  expect((await pending).status).toBe(200);
  const recovered = await status;
  expect(recovered.status).toBe(200);
  expect(recovered.data.operation.operationId).toBe(op);
  expect(recovered.data.content.generation).toBe(2);
});
test("non-owner process cannot report definitive absence", async () => {
  const s = await setup("restore-nonowner"), secondary = await createCollaboration(fixture.db, fixture.origin, { storageRoot });
  const other = Bun.serve({ port: 0, fetch: createApi(fixture.db, fixture.origin, { storageRoot }, secondary) });
  try {
    const response = await fetch(`${other.url.origin}${operationPath(s, crypto.randomUUID())}${query(proposal(s))}`, { headers: { cookie: s.actor.client.cookie } });
    expect(response.status).toBe(503);
    expect(await response.json()).not.toHaveProperty("operation");
  }
  finally {
    other.stop(true);
    await secondary.close();
  }
});
async function captured(label: string) {
  const s = await setup(label), auth = await authFor(s), assets: {
    id: string;
    key: string;
    bytes: Buffer;
  }[] = [];
  for (let i = 0; i < 2; i++) {
    const bytes = Buffer.from(`original-${i}-${crypto.randomUUID()}`), key = newStorageKey();
    await writeMediaFile({ storageRoot, maxFileBytes: 1 }, key, bytes);
    const id = (await fixture.db `INSERT INTO media_assets(project_id,creator_id,filename,title,mime_type,width,height,byte_size,sha256,original_key,thumbnail_key) VALUES (${s.projectId},${s.actor.userId},'historical.png','Historical image','image/png',800,600,${bytes.length},${createHash("sha256").update(bytes).digest("hex")},${key},${newStorageKey()}) RETURNING id::text`)[0].id as string;
    assets.push({ id, key, bytes });
  }
  const bootstrap = buildCaptureDraft("document", "Historical captured guide", "", assets.map((asset, i) => ({ assetId: asset.id, width: 800, height: 600, instruction: `Recorded Step ${i + 1}`, altText: `Image ${i + 1}`, sourceUrl: null, click: { x: .5, y: .5 } })));
  const created = await fixture.db.begin(tx => createContent(tx, auth, { id: s.projectId, organizationId: s.org }, bootstrap, "capture", assets.map(asset => asset.id)));
  s.id = created.content.id as string;
  s.historyId = (await fixture.request(`/api/contents/${s.id}/history`, s.actor.client)).data.items[0].id;
  return { ...s, assets, auth };
}
test("every original is verified by historical protection, exact size and hash regardless of upload cap", async () => {
  const s = await captured("restore-media"), reviewPath = `/api/contents/${s.id}/history/${s.historyId}/restore-review`;
  expect((await request(reviewPath, s.actor.client)).data.media).toEqual({ required: 2, available: 2, missing: [] });
  const asset = s.assets[1]!;
  await writeFile(join(storageRoot, asset.key), Buffer.alloc(asset.bytes.length, 120));
  const before = await snapshot(s), blocked = await request(reviewPath, s.actor.client);
  expect(blocked.status).toBe(200);
  expect(blocked.data.media).toEqual({ required: 2, available: 1, missing: [{ assetId: asset.id, stepTitles: ["Recorded Step 2"] }] });
  expect(JSON.stringify(blocked.data)).not.toContain(asset.key);
  expect((await request(operationPath(s, crypto.randomUUID()), s.actor.client, proposal(s))).status).toBe(409);
  expect(await snapshot(s)).toEqual(before);
  await writeFile(join(storageRoot, asset.key), asset.bytes);
  await fixture.db `DELETE FROM media_references WHERE asset_id=${asset.id} AND reference_kind='history' AND reference_id=${s.historyId}`;
  expect((await request(reviewPath, s.actor.client)).data.media.available).toBe(1);
  await fixture.db `INSERT INTO media_references(asset_id,project_id,reference_kind,reference_id) VALUES (${asset.id},${s.projectId},'history',${s.historyId})`;
  await writeFile(join(storageRoot, asset.key), asset.bytes.subarray(1));
  expect((await request(reviewPath, s.actor.client)).data.media.available).toBe(1);
  await writeFile(join(storageRoot, asset.key), asset.bytes);
  const restored = await commitDocumentRestore(fixture.db, { storageRoot, maxFileBytes: 1 }, s.auth, s.id, crypto.randomUUID(), proposal(s), async () => { });
  expect(restored.content.generation).toBe(2);
  expect(restored.draft.sections[0]!.blocks.map(block => block.type === 'step' ? block.assetId : null)).toEqual(s.assets.map(a => a.id));
  expect((await fixture.db `SELECT count(*)::int AS n FROM media_references WHERE project_id=${s.projectId}`)[0].n).toBe(6);
});
test("Owner/Admin restoration authority remains narrower than Member history inspection", async () => {
  const s = await setup("restore-authority"), member = await fixture.signup("restore-member"), admin = await fixture.signup("restore-admin"), foreign = await fixture.signup("restore-foreign");
  for (const [user, role] of [[member, "member"], [admin, "admin"]] as const)
    await fixture.db `INSERT INTO organization_memberships(organization_id,user_id,role) VALUES (${s.org},${user.userId},${role})`;
  await fixture.request(`/api/projects/${s.projectId}/members`, s.actor.client, { userId: member.userId });
  expect((await fixture.request(`/api/contents/${s.id}/history`, member.client)).status).toBe(200);
  const review = `/api/contents/${s.id}/history/${s.historyId}/restore-review`, path = operationPath(s, crypto.randomUUID()), body = proposal(s), before = await snapshot(s);
  expect((await request(review, admin.client)).status).toBe(200);
  for (const [client, status] of [[member.client, 403], [foreign.client, 404], [{ cookie: "" }, 401]] as const) {
    expect((await request(review, client)).status).toBe(status);
    expect((await request(path + query(body), client)).status).toBe(status);
    expect((await request(path, client, body)).status).toBe(status);
  }
  expect(await snapshot(s)).toEqual(before);
  await fixture.db`UPDATE project_memberships SET role='admin' WHERE project_id=${s.projectId} AND user_id=${member.userId}`;
  expect((await request(review, member.client)).status).toBe(200);
  await fixture.db`UPDATE project_memberships SET role='member' WHERE project_id=${s.projectId} AND user_id=${member.userId}`;
  expect((await request(path, member.client, body)).status).toBe(403);
  const restored = await request(path, admin.client, body);
  expect(restored.status).toBe(200);
  // UUID recovery remains actor-scoped even for another manager.
  expect((await request(path + query(body), s.actor.client)).data.operation).toBeNull();
  await fixture.db `UPDATE organization_memberships SET role='member' WHERE organization_id=${s.org} AND user_id=${admin.userId}`;
  expect((await request(path + query(body), admin.client)).status).toBe(404);
});
test("strict proposal/status fields and unrelated source points reject without writing", async () => {
  const s = await setup("restore-validation"), other = await setup("restore-other-source"), path = operationPath(s, crypto.randomUUID()), body = proposal(s), before = await snapshot(s);
  for (const invalid of [{ ...body, confirmation: false }, { ...body, extra: true }, { ...body, expectedGeneration: "1" }, { ...body, expectedRevision: 0 }, { ...body, expectedRevision: 1.5 }, { ...body, historyId: [body.historyId] }])
    expect((await request(path, s.actor.client, invalid)).status).toBe(422);
  for (const q of ["", query(body) + "&extra=1", query(body) + "&historyId=" + s.historyId, "?historyId=" + s.historyId + "&expectedGeneration=1e0&expectedRevision=1"])
    expect((await request(path + q, s.actor.client)).status).toBe(422);
  expect((await request(path + "?x=1", s.actor.client, body)).status).toBe(422);
  expect((await request(path, s.actor.client, { ...body, historyId: other.historyId })).status).toBe(404);
  expect((await request(path + query({ ...body, historyId: other.historyId }), s.actor.client)).status).toBe(404);
  const crossOrigin = await fetch(`${server.url.origin}${path}`, { method: "POST", headers: { cookie: s.actor.client.cookie, origin: "https://foreign.test", "content-type": "application/json" }, body: JSON.stringify(body) });
  expect(crossOrigin.status).toBe(403);
  expect(await snapshot(s)).toEqual(before);
});
async function waitFor(check: () => boolean | Promise<boolean>, label: string) { const until = Date.now() + 5000; while (Date.now() < until) {
  if (await check())
    return;
  await Bun.sleep(10);
} throw new Error(`Timed out: ${label}`); }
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
test("loaded Restore queues before old provider edits, closes old gates and never merges generations", async () => {
  const s = await setup("restore-live-queue"), a = connect(s.actor.client, s.id), b = connect(s.actor.client, s.id);
  try {
    await a.ready();
    await b.ready();
    editDraftLabel(a.doc, { type: "draft", field: "title" }, "Peer saved title", {});
    await waitFor(async () => !(a.provider.hasUnsyncedChanges) && (await fixture.db `SELECT revision FROM contents WHERE id=${s.id}`)[0].revision === 2, "peer save committed");
    expect((await request(operationPath(s, crypto.randomUUID()), s.actor.client, proposal(s))).status).toBe(409);
    const reviewed = await request(`/api/contents/${s.id}/history/${s.historyId}/restore-review`, s.actor.client);
    expect(reviewed.data.current.title).toBe("Peer saved title");
    let pending: ReturnType<typeof request> | undefined;
    await fixture.db.begin(async (tx) => {
      await tx `SELECT id FROM organizations WHERE id=${s.org} FOR UPDATE`;
      pending = request(operationPath(s, crypto.randomUUID()), s.actor.client, proposal(s, 1, 2));
      await waitFor(async () => (await fixture.db `SELECT count(*)::int AS n FROM pg_stat_activity WHERE wait_event_type='Lock' AND query LIKE '%FROM organizations%FOR UPDATE%'`)[0].n > 0, "restore waiting on tenant lock");
      editDraftLabel(b.doc, { type: "draft", field: "title" }, "Queued old-generation proposal", {});
      await Bun.sleep(100);
    });
    const restored = await pending!;
    expect(restored.status).toBe(200);
    expect(restored.data.content).toMatchObject({ generation: 2, revision: 3 });
    expect(restored.data.draft.title).toBe("Restore guide");
    await waitFor(() => a.websocket.status !== "connected" && b.websocket.status !== "connected", "old gates closed");
    expect(getDraftLabel(b.doc, { type: "draft", field: "title" }).toString()).toContain("Queued old-generation proposal");
    const fresh = connect(s.actor.client, s.id, 2);
    try {
      await fresh.ready();
      expect(getDraftLabel(fresh.doc, { type: "draft", field: "title" }).toString()).toBe("Restore guide");
    }
    finally {
      await fresh.close();
    }
    const current = await fixture.request(`/api/contents/${s.id}`, s.actor.client);
    expect(current.data.draft.title).toBe("Restore guide");
    expect(current.data.content.revision).toBe(3);
    const oldBytes = Y.encodeStateAsUpdate(b.doc);
    await expect(commitCollaborationUpdate(fixture.db, await authFor(s), s.id, 1, oldBytes, 3)).rejects.toMatchObject({ status: 409 });
    expect((await fixture.db `SELECT count(*)::int AS n FROM content_history WHERE content_id=${s.id}`)[0].n).toBe(3);
  }
  finally {
    await a.close();
    await b.close();
  }
}, 15000);
test("Restore source loading ignores unrelated corrupt predecessor and purge strips private receipt linkage", async () => {
  const s = await setup("restore-source-purge"), auth = await authFor(s), state = (await fixture.db `SELECT encoded_state FROM content_drafts WHERE content_id=${s.id}`)[0].encoded_state, doc = new Y.Doc();
  Y.applyUpdate(doc, new Uint8Array(state));
  const vector = Y.encodeStateVector(doc);
  editDraftLabel(doc, { type: "draft", field: "title" }, "Source point", {});
  await commitCollaborationUpdate(fixture.db, auth, s.id, 1, Y.encodeStateAsUpdate(doc, vector), 1);
  doc.destroy();
  const newest = (await fixture.request(`/api/contents/${s.id}/history`, s.actor.client)).data.items[0];
  const initialAudit = (await fixture.db `SELECT audit_event_id::text FROM content_history WHERE id=${s.historyId}`)[0].audit_event_id;
  await fixture.db `UPDATE audit_events SET target_id=${s.projectId} WHERE id=${initialAudit}`;
  const review = await request(`/api/contents/${s.id}/history/${newest.id}/restore-review`, s.actor.client);
  expect(review.status).toBe(200);
  const op = crypto.randomUUID();
  expect((await request(operationPath(s, op), s.actor.client, { ...proposal(s, 1, 2), historyId: newest.id })).status).toBe(200);
  await fixture.db.begin(tx => purgeProjectContents(tx, s.projectId));
  expect((await fixture.db `SELECT actor_id::text,operation_id::text,project_id,content_id,source_history_id,history_id,proposal_digest,previous_generation,previous_revision,generation,revision FROM document_restore_operations WHERE actor_id=${s.actor.userId} AND operation_id=${op}::uuid`)[0]).toEqual({ actor_id: s.actor.userId, operation_id: op, project_id: null, content_id: null, source_history_id: null, history_id: null, proposal_digest: null, previous_generation: null, previous_revision: null, generation: null, revision: null });
  expect((await request(operationPath(s, op) + query(proposal(s)), s.actor.client)).status).toBe(404);
});
test("Restore replaces the Draft media set while preserving all intervening historical protection", async () => {
  const s = await captured("restore-media-set"), blank = buildBlankDraft("document", "Blank historical point", ""), db = fixture.db;
  const blankId = await db.begin(async (tx) => {
    const audit = (await tx `INSERT INTO audit_events(actor_id,organization_id,project_id,target_id,operation,summary) VALUES (${s.actor.userId},${s.org},${s.projectId},${s.id},'content.draft.edited','{"kind":"document","changes":{}}'::jsonb) RETURNING id::text`)[0].id;
    const id = (await tx `INSERT INTO content_history(content_id,project_id,actor_id,audit_event_id,schema_version,generation,revision,encoded_state,projection) VALUES (${s.id},${s.projectId},${s.actor.userId},${audit},1,1,2,${Buffer.from(blank.state)},${JSON.stringify(blank.canonical)}::text::jsonb) RETURNING id::text`)[0].id as string;
    await tx `UPDATE contents SET title='Blank historical point',revision=2 WHERE id=${s.id}`;
    await tx `UPDATE content_drafts SET revision=2,encoded_state=${Buffer.from(blank.state)},projection=${JSON.stringify(blank.canonical)}::text::jsonb WHERE content_id=${s.id}`;
    await tx `DELETE FROM media_references WHERE reference_kind='draft' AND reference_id=${s.id}`;
    return id;
  });
  const restored = await request(operationPath(s, crypto.randomUUID()), s.actor.client, proposal(s, 1, 2));
  expect(restored.status).toBe(200);
  expect((await db `SELECT asset_id::text FROM media_references WHERE reference_kind='draft' AND reference_id=${s.id} ORDER BY asset_id`).map((r: {
    asset_id: string;
  }) => r.asset_id)).toEqual(s.assets.map(a => a.id).sort());
  const blankAgain = await request(operationPath(s, crypto.randomUUID()), s.actor.client, { ...proposal(s, 2, 3), historyId: blankId });
  expect(blankAgain.status).toBe(200);
  expect(await db `SELECT asset_id FROM media_references WHERE reference_kind='draft' AND reference_id=${s.id}`).toHaveLength(0);
  expect((await db `SELECT count(*)::int AS n FROM media_references WHERE project_id=${s.projectId} AND reference_kind='history'`)[0].n).toBe(4);
  expect((await db `SELECT count(*)::int AS n FROM content_history WHERE content_id=${s.id}`)[0].n).toBe(4);
  for (const asset of s.assets)
    expect(await Bun.file(join(storageRoot, asset.key)).bytes()).toEqual(new Uint8Array(asset.bytes));
});
test("real extension credentials and corrupt selected bytes never gain whole-Draft Restore", async () => {
  const s = await setup("restore-extension");
  const instanceId = (await fixture.request("/.well-known/ossie")).data.instance.id, code = randomBytes(32).toString("base64url"), verifier = randomBytes(32).toString("base64url"), credential = randomBytes(32).toString("base64url");
  expect((await fixture.request("/api/extension/authorizations", s.actor.client, { operationId: crypto.randomUUID(), instanceId, code, codeChallenge: createHash("sha256").update(verifier).digest("base64url"), credentialDigest: createHash("sha256").update(credential).digest("hex") })).status).toBe(201);
  const exchange = await fetch(`${fixture.origin}/api/extension/session/exchange`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ instanceId, code, codeVerifier: verifier, credential }) });
  expect(exchange.status).toBe(201);
  const path = operationPath(s, crypto.randomUUID());
  for (const suffix of [`/api/contents/${s.id}/history/${s.historyId}/restore-review`, path + query(proposal(s))]) {
    expect((await request(suffix, { cookie: `ossie_session=${credential}` })).status).toBe(401);
    expect((await fetch(`${server.url.origin}${suffix}`, { headers: { Authorization: `Bearer ${credential}` } })).status).toBe(401);
  }
  await fixture.db `UPDATE content_history SET encoded_state=${Buffer.from([1, 2, 3])} WHERE id=${s.historyId}`;
  const before = await snapshot(s);
  expect((await request(`/api/contents/${s.id}/history/${s.historyId}/restore-review`, s.actor.client)).status).toBe(404);
  expect((await request(path, s.actor.client, proposal(s))).status).toBe(404);
  expect(await snapshot(s)).toEqual(before);
});
test("Restore waits for an already loading old Document before retiring that generation", async () => {
  const s = await setup("restore-loading"), db = fixture.db;
  let provider: ReturnType<typeof connect> | undefined, pending: ReturnType<typeof request> | undefined;
  await db.begin(async (tx) => {
    await tx `SELECT content_id FROM content_drafts WHERE content_id=${s.id} FOR UPDATE`;
    provider = connect(s.actor.client, s.id);
    await waitFor(async () => (await db `SELECT count(*)::int AS n FROM pg_stat_activity WHERE wait_event_type='Lock' AND query LIKE '%FOR UPDATE OF c,d%'`)[0].n > 0, "old loading waiting on Draft row");
    let notify!: () => void;
    const accepted = new Promise<void>(resolve => { notify = resolve; });
    admitted = notify;
    pending = request(operationPath(s, crypto.randomUUID()), s.actor.client, proposal(s));
    await accepted;
    await Bun.sleep(50);
  });
  try {
    expect((await pending!).status).toBe(200);
    const fresh = connect(s.actor.client, s.id, 2);
    try {
      await fresh.ready();
      expect((decodeDraft(Y.encodeStateAsUpdate(fresh.doc)) as DocumentDraft).title).toBe("Restore guide");
    }
    finally {
      await fresh.close();
    }
    expect((await fixture.db `SELECT generation,revision FROM contents WHERE id=${s.id}`)[0]).toEqual({ generation: 2, revision: 2 });
  }
  finally {
    await provider?.close();
  }
}, 15000);
test.each(["review", "status", "commit"] as const)("%s does not disclose or commit after expiry across a tenant lock wait", async (kind) => {
  const s = await setup(`restore-expired-${kind}`), db = fixture.db, path = kind === "review" ? `/api/contents/${s.id}/history/${s.historyId}/restore-review` : operationPath(s, crypto.randomUUID()) + (kind === "status" ? query(proposal(s)) : "");
  const before = await snapshot(s);
  await db `UPDATE sessions SET expires_at=clock_timestamp()+interval '300 milliseconds' WHERE user_id=${s.actor.userId}`;
  let pending: ReturnType<typeof request> | undefined;
  await db.begin(async (tx) => { await tx `SELECT id FROM organizations WHERE id=${s.org} FOR UPDATE`; pending = request(path, s.actor.client, kind === "commit" ? proposal(s) : undefined); await tx `SELECT pg_sleep(0.5)`; });
  expect((await pending!).status).toBe(401);
  expect(await snapshot(s)).toEqual(before);
});
test("fresh authority after a blocked review rejects removed Organization membership and subsequent status/commit", async () => {
  const s = await setup("restore-authority-wait"), db = fixture.db, manager = await fixture.signup("restore-removed-manager");
  await db `INSERT INTO organization_memberships(organization_id,user_id,role) VALUES (${s.org},${manager.userId},'admin')`;
  const before = await snapshot(s);
  let pending: ReturnType<typeof request> | undefined;
  await db.begin(async (tx) => { await tx `SELECT id FROM organizations WHERE id=${s.org} FOR UPDATE`; pending = request(`/api/contents/${s.id}/history/${s.historyId}/restore-review`, manager.client); await tx `SELECT pg_sleep(0.1)`; await tx `DELETE FROM organization_memberships WHERE organization_id=${s.org} AND user_id=${manager.userId}`; });
  expect((await pending!).status).toBe(404);
  const path = operationPath(s, crypto.randomUUID());
  expect((await request(path + query(proposal(s)), manager.client)).status).toBe(404);
  expect((await request(path, manager.client, proposal(s))).status).toBe(404);
  expect(await snapshot(s)).toEqual(before);
});
