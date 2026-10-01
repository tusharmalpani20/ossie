import { beforeAll, afterAll, expect, test } from "bun:test";
import { createHash, randomBytes } from "node:crypto";
import { mkdtemp, readdir, rm } from "node:fs/promises";
import sharp from "sharp";
import type { SQL } from "bun";
import { createHttpFixture } from "./http-test-fixture";
import { createApi } from "./api";
import { cleanupMediaFiles, mediaStorageConfig } from "./media-storage";

let fixture: ReturnType<typeof createHttpFixture>; let db: SQL; let root: string;
beforeAll(async () => { root = await mkdtemp("/tmp/ossie-capture-"); fixture = createHttpFixture({ storageRoot: root, maxFileBytes: 2048 }); await fixture.setup(); db = fixture.db; });
afterAll(async () => { await fixture?.teardown(); if (root) await rm(root, { recursive: true, force: true }); });
const digest = (value: string) => createHash("sha256").update(value).digest("hex");
async function extension(path: string, credential: string, body?: object) {
  const response = await fetch(`${fixture.origin}/api/extension${path}`, { method: body ? "POST" : "GET", headers: { Authorization: `Bearer ${credential}`, ...(body ? { "Content-Type": "application/json" } : {}) }, ...(body ? { body: JSON.stringify(body) } : {}) });
  return { status: response.status, data: await response.json() };
}
async function setup(label: string) {
  const actor = await fixture.signup(label); const org = await fixture.organization(actor.client, `${label}-org`);
  const project = await fixture.request(`/api/organizations/${org}/projects`, actor.client, { name: label, slug: label });
  const credential = await login(actor.client);
  return { actor, org, projectId: project.data.project.id as string, credential };
}
async function login(client: { cookie: string }) {
  const credential = randomBytes(32).toString("base64url"); const verifier = randomBytes(32).toString("base64url"); const code = randomBytes(32).toString("base64url");
  const instanceId = (await fixture.request("/.well-known/ossie")).data.instance.id;
  expect((await fixture.request("/api/extension/authorizations", client, { instanceId, operationId: crypto.randomUUID(), code, codeChallenge: createHash("sha256").update(verifier).digest("base64url"), credentialDigest: digest(credential) })).status).toBe(201);
  expect((await extension("/session/exchange", credential, { instanceId, code, codeVerifier: verifier, credential })).status).toBe(201);
  return credential;
}
const metadata = () => ({ instruction: "Open the button", pageTitle: "Synthetic page", sourceUrl: "https://person:password@example.test/path?q=private#fragment", viewport: { width: 800, height: 600 }, click: { x: 0.25, y: 0.75 }, target: { tag: "button", role: "button" }, capturedAt: new Date().toISOString() });
async function screenshot(color = "purple") { return await sharp({ create: { width: 20, height: 12, channels: 4, background: color } }).png().toBuffer(); }
async function action(sessionId: string, credential: string, bytes: Uint8Array, operationId = crypto.randomUUID(), value: unknown = metadata()) {
  const body = new FormData(); body.set("metadata", JSON.stringify(value)); body.set("screenshot", new File([Buffer.from(bytes)], "capture.png", { type: "image/png" }));
  const response = await fetch(`${fixture.origin}/api/extension/capture-sessions/${sessionId}/actions/${operationId}`, { method: "POST", headers: { Authorization: `Bearer ${credential}` }, body });
  return { status: response.status, data: await response.json(), operationId };
}
test("a capture action immediately commits one sanitized event, Project asset and protected reference", async () => {
  const { actor, projectId, credential } = await setup("capture-contract");
  const operationId = crypto.randomUUID();
  const start = await extension(`/projects/${projectId}/capture-sessions`, credential, { operationId, kind: "document" });
  expect(start.status).toBe(201);
  expect(start.data.captureSession).toMatchObject({ projectId, kind: "document", state: "active", revision: 1, confirmedCount: 0 });
  const bytes = await screenshot(); const saved = await action(start.data.captureSession.id, credential, bytes);
  expect(saved.status).toBe(201);
  expect(saved.data.action).toMatchObject({ sequence: 1, sourceUrl: "https://example.test/path", viewport: { width: 800, height: 600 }, click: { x: 0.25, y: 0.75 } });
  expect(saved.data.asset).toMatchObject({ sourceType: "capture", usageCount: 1 });
  expect(saved.data.confirmedCount).toBe(1);
  expect((await fixture.request(`/api/projects/${projectId}/media?filter=screenshots`, actor.client)).data.items[0].id).toBe(saved.data.asset.id);
  expect((await fixture.request(`/api/projects/${projectId}/media/${saved.data.asset.id}/delete`, actor.client, { revision: 1 })).status).toBe(409);
  expect((await fixture.request("/.well-known/ossie")).data.capabilities.capture).toBe(false);
});

async function start(projectId: string, credential: string, kind = "document", operationId = crypto.randomUUID()) {
  const result = await extension(`/projects/${projectId}/capture-sessions`, credential, { operationId, kind });
  expect(result.status).toBe(201);
  return { ...result.data.captureSession, operationId };
}
async function multipart(bytes: Uint8Array, value: unknown = metadata()) {
  const form = new FormData(); form.set("metadata", JSON.stringify(value)); form.set("screenshot", new File([Buffer.from(bytes)], "capture.png", { type: "image/png" }));
  const request = new Request("http://localhost", { method: "POST", body: form });
  // Bun initializes the multipart boundary when headers are first read.
  const headers = new Headers(request.headers);
  return { bytes: new Uint8Array(await request.arrayBuffer()), headers };
}

test("capture creation is actor-idempotent and frozen, with same-actor recovery across independent logins", async () => {
  const { actor, org, projectId, credential } = await setup("capture-create");
  const second = await login(actor.client); const operationId = crypto.randomUUID();
  const proposal = { operationId, kind: "demo" };
  const results = await Promise.all([credential, second].map(token => extension(`/projects/${projectId}/capture-sessions`, token, proposal)));
  expect(results.map(result => result.status).sort()).toEqual([200, 201]);
  expect(results[0].data.captureSession.id).toBe(results[1].data.captureSession.id);
  const id = results[0].data.captureSession.id;
  expect((await extension(`/capture-sessions/${id}`, second)).data.captureSession.kind).toBe("demo");
  expect((await extension(`/projects/${projectId}/capture-operations/${operationId}`, second)).data.captureSession.id).toBe(id);
  expect((await extension(`/projects/${projectId}/capture-sessions`, credential, { operationId, kind: "document" })).status).toBe(409);
  const member = await fixture.signup("capture-create-member");
  await db`INSERT INTO organization_memberships(organization_id,user_id,role) VALUES (${org},${member.userId},'member')`;
  await fixture.request(`/api/projects/${projectId}/members`, actor.client, { userId: member.userId });
  const memberCredential = await login(member.client);
  expect((await extension(`/capture-sessions/${id}`, memberCredential)).status).toBe(404);
  expect((await extension(`/projects/${projectId}/capture-operations/${operationId}`, memberCredential)).data.captureSession).toBeNull();
  expect((await extension(`/projects/${projectId}/capture-sessions`, credential, { operationId: crypto.randomUUID(), kind: "document", projectId })).status).toBe(422);
  const cookieOnly = await fetch(`${fixture.origin}/api/extension/projects/${projectId}/capture-sessions`, { method: "POST", headers: { Cookie: actor.client.cookie, "Content-Type": "application/json" }, body: JSON.stringify({ operationId: crypto.randomUUID(), kind: "document" }) });
  expect(cookieOnly.status).toBe(401);
  const created = await start(projectId, memberCredential);
  expect(created.projectId).toBe(projectId);
  expect((await db`SELECT count(*)::int AS total FROM capture_sessions WHERE project_id=${projectId}`)[0].total).toBe(2);
});

test("concurrent exact actions save once and distinct captures SHA-reuse only within their Project", async () => {
  const { actor, org, projectId, credential } = await setup("capture-replay");
  const second = await login(actor.client); const capture = await start(projectId, credential);
  const bytes = await screenshot("orange"); const value = metadata(); const operationId = crypto.randomUUID();
  const results = await Promise.all([credential, second].map(token => action(capture.id, token, bytes, operationId, value)));
  expect(results.map(result => result.status).sort()).toEqual([200, 201]);
  expect(results[0].data.action.id).toBe(results[1].data.action.id);
  expect(results[0].data.asset.id).toBe(results[1].data.asset.id);
  expect((await extension(`/capture-sessions/${capture.id}/actions/${operationId}`, second)).data.action.id).toBe(results[0].data.action.id);
  expect((await action(capture.id, credential, bytes, operationId, { ...value, instruction: "Different instruction" })).status).toBe(409);
  expect((await action(capture.id, credential, await screenshot("blue"), operationId, value)).status).toBe(409);
  const duplicate = await action(capture.id, credential, bytes);
  expect(duplicate.status).toBe(201);
  expect(duplicate.data.action.sequence).toBe(2);
  expect(duplicate.data.asset.id).toBe(results[0].data.asset.id);
  expect(duplicate.data.asset.usageCount).toBe(1);
  const other = await fixture.request(`/api/organizations/${org}/projects`, actor.client, { name: "Other Capture", slug: "other-capture" });
  const otherCapture = await start(other.data.project.id, credential);
  expect((await action(otherCapture.id, credential, bytes)).data.asset.id).not.toBe(results[0].data.asset.id);
  expect(await db`SELECT id FROM audit_events WHERE project_id=${projectId} AND operation='capture.action.saved'`).toHaveLength(2);
  expect(await db`SELECT id FROM media_assets WHERE project_id=${projectId}`).toHaveLength(1);
});

test("action outcome checks wait through multipart consumption across independent actor sessions", async () => {
  const { actor, projectId, credential } = await setup("capture-stream");
  const second = await login(actor.client); const capture = await start(projectId, credential);
  const encoded = await multipart(await screenshot("pink")); const operationId = crypto.randomUUID();
  let controller!: ReadableStreamDefaultController<Uint8Array>;
  const body = new ReadableStream<Uint8Array>({ start(value) { controller = value; value.enqueue(encoded.bytes.subarray(0, 100)); } });
  const save = fetch(`${fixture.origin}/api/extension/capture-sessions/${capture.id}/actions/${operationId}`, { method: "POST", headers: { Authorization: `Bearer ${credential}`, "Content-Type": encoded.headers.get("Content-Type")! }, body });
  await Bun.sleep(100); let resolved = false;
  const status = extension(`/capture-sessions/${capture.id}/actions/${operationId}`, second).then(result => { resolved = true; return result; });
  await Bun.sleep(100); const premature = resolved;
  controller.enqueue(encoded.bytes.subarray(100)); controller.close();
  expect((await save).status).toBe(201);
  expect((await status).data.action.sequence).toBe(1);
  expect(premature).toBe(false);
});

test("interrupted body consumption rolls back and releases actor recovery locks", async () => {
  const { actor, projectId, credential } = await setup("capture-abort");
  const second = await login(actor.client); const capture = await start(projectId, credential);
  const encoded = await multipart(await screenshot("red")); const operationId = crypto.randomUUID();
  const abort = new AbortController();
  const body = new ReadableStream<Uint8Array>({ start(controller) { controller.enqueue(encoded.bytes.subarray(0, 100)); } });
  const api = createApi(db, undefined, { storageRoot: root, maxFileBytes: 2048 });
  const response = api(new Request(`${fixture.origin}/api/extension/capture-sessions/${capture.id}/actions/${operationId}`, { method: "POST", headers: { Authorization: `Bearer ${credential}`, "Content-Type": encoded.headers.get("Content-Type")! }, body, signal: abort.signal }));
  await Bun.sleep(100); abort.abort();
  expect((await response).status).toBe(408);
  expect((await extension(`/capture-sessions/${capture.id}/actions/${operationId}`, second)).data.action).toBeNull();
  expect(await db`SELECT id FROM capture_actions WHERE session_id=${capture.id}`).toHaveLength(0);
});

test("metadata rejects forbidden values/DOM/headers and bounds text, source schemes, positions and image transport", async () => {
  const { projectId, credential } = await setup("capture-invalid"); const capture = await start(projectId, credential); const bytes = await screenshot();
  const value = metadata();
  for (const proposal of [
    { ...value, typedValue: "never retain" }, { ...value, cookies: "secret" }, { ...value, headers: {} },
    { ...value, target: { ...value.target, value: "password" } }, { ...value, viewport: { width: 0, height: 600 } },
    { ...value, click: { x: -1, y: 0.5 } }, { ...value, instruction: "x".repeat(1001) },
    { ...value, instruction: "NUL\0instruction" }, { ...value, pageTitle: "NUL\0title" },
    { ...value, sourceUrl: "file:///private" }, { ...value, capturedAt: "invalid" },
  ]) expect((await action(capture.id, credential, bytes, crypto.randomUUID(), proposal)).status).toBe(422);
  expect((await action(capture.id, credential, Buffer.alloc(2049))).status).toBe(413);
  expect((await action(capture.id, credential, Buffer.from("<svg/>"))).status).toBe(422);
  expect((await action(capture.id, credential, bytes, crypto.randomUUID(), { ...value, instruction: "x".repeat(17000) })).status).toBe(422);
  const oversized = await fetch(`${fixture.origin}/api/extension/capture-sessions/${capture.id}/actions/${crypto.randomUUID()}`, { method: "POST", headers: { Authorization: `Bearer ${credential}`, "Content-Type": "multipart/form-data; boundary=test" }, body: Buffer.alloc(27000) });
  expect(oversized.status).toBe(413);
  expect(await db`SELECT id FROM capture_actions WHERE session_id=${capture.id}`).toHaveLength(0);
  expect((await db`SELECT confirmed_count FROM capture_sessions WHERE id=${capture.id}`)[0].confirmed_count).toBe(0);
});

test("Pause/Resume/Discard reject stale state and preserve exact prior action recovery", async () => {
  const { projectId, credential } = await setup("capture-state"); const capture = await start(projectId, credential);
  const bytes = await screenshot("green"); const value = metadata(); const saved = await action(capture.id, credential, bytes, crypto.randomUUID(), value);
  const path = `/capture-sessions/${capture.id}`;
  expect((await extension(`${path}/pause`, credential, { revision: 1 })).status).toBe(409);
  const paused = await extension(`${path}/pause`, credential, { revision: 2 });
  expect(paused.data.captureSession).toMatchObject({ state: "paused", revision: 3, confirmedCount: 1 });
  expect((await action(capture.id, credential, bytes)).status).toBe(409);
  expect((await action(capture.id, credential, bytes, saved.operationId, value)).status).toBe(200);
  expect((await extension(`${path}/resume`, credential, { revision: 3 })).data.captureSession.state).toBe("active");
  expect((await extension(`${path}/discard`, credential, { revision: 3 })).status).toBe(409);
  expect((await extension(`${path}/discard`, credential, { revision: 4 })).data.captureSession.state).toBe("discarded");
  expect((await action(capture.id, credential, bytes)).status).toBe(409);
  expect((await extension(`${path}/actions/${saved.operationId}`, credential)).status).toBe(200);
  expect(await db`SELECT asset_id FROM media_references WHERE reference_kind='capture' AND reference_id=${capture.id}`).toHaveLength(0);
  expect(await db`SELECT id FROM media_assets WHERE id=${saved.data.asset.id}`).toHaveLength(1);
});

test("audit failures roll back capture creation, full action association and discarded protection", async () => {
  const { actor, projectId, credential } = await setup("capture-audit");
  await cleanupMediaFiles(db, mediaStorageConfig({ storageRoot: root }));
  const before = new Set(await readdir(root)); const operationId = crypto.randomUUID();
  await db.unsafe(`CREATE FUNCTION ${fixture.schema}.reject_capture_audit() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN IF NEW.operation LIKE 'capture.%' THEN RAISE EXCEPTION 'test rejection'; END IF; RETURN NEW; END $$`);
  const install = `CREATE TRIGGER reject_capture_audit BEFORE INSERT ON audit_events FOR EACH ROW EXECUTE FUNCTION ${fixture.schema}.reject_capture_audit()`;
  await db.unsafe(install);
  try {
    expect((await extension(`/projects/${projectId}/capture-sessions`, credential, { operationId, kind: "document" })).status).toBe(503);
    expect((await extension(`/projects/${projectId}/capture-operations/${operationId}`, credential)).data.captureSession).toBeNull();
  } finally { await db.unsafe("DROP TRIGGER reject_capture_audit ON audit_events"); }
  const capture = await start(projectId, credential, "document", operationId);
  await db.unsafe(install); const bytes = await screenshot("navy"); const value = metadata(); const actionOperation = crypto.randomUUID();
  try {
    expect((await action(capture.id, credential, bytes, actionOperation, value)).status).toBe(503);
    expect((await extension(`/capture-sessions/${capture.id}/actions/${actionOperation}`, credential)).data.action).toBeNull();
    expect((await extension(`/capture-sessions/${capture.id}`, credential)).data.captureSession).toMatchObject({ confirmedCount: 0, revision: 1 });
    expect(await db`SELECT id FROM media_assets WHERE project_id=${projectId}`).toHaveLength(0);
    expect(await db`SELECT asset_id FROM media_references WHERE reference_id=${capture.id}`).toHaveLength(0);
  } finally { await db.unsafe("DROP TRIGGER reject_capture_audit ON audit_events"); }
  const orphans = (await readdir(root)).filter(key => !before.has(key)); expect(orphans).toHaveLength(2);
  for (const key of orphans) expect(await db`SELECT storage_key FROM media_file_cleanup WHERE storage_key=${key}`).toHaveLength(1);
  await cleanupMediaFiles(db, mediaStorageConfig({ storageRoot: root }));
  expect((await action(capture.id, credential, bytes, actionOperation, value)).status).toBe(201);
  await db.unsafe(install);
  try {
    expect((await extension(`/capture-sessions/${capture.id}/discard`, credential, { revision: 2 })).status).toBe(503);
    expect((await extension(`/capture-sessions/${capture.id}`, credential)).data.captureSession.state).toBe("active");
    expect(await db`SELECT asset_id FROM media_references WHERE reference_id=${capture.id}`).toHaveLength(1);
  } finally { await db.unsafe("DROP TRIGGER reject_capture_audit ON audit_events"); }
  const events = JSON.stringify(await db`SELECT summary FROM audit_events WHERE actor_id=${actor.userId} AND operation LIKE 'capture.%'`);
  expect(events).not.toContain("example.test"); expect(events).not.toContain("Open the button");
});

test("actions are paged by confirmed sequence without loading the whole capture", async () => {
  const { projectId, credential } = await setup("capture-pages"); const capture = await start(projectId, credential); const bytes = await screenshot("yellow");
  for (let index = 0; index < 26; index++) expect((await action(capture.id, credential, bytes)).status).toBe(201);
  const result = await extension(`/capture-sessions/${capture.id}/actions?page=2&pageSize=25`, credential);
  expect(result.data).toMatchObject({ total: 26, totalAll: 26, page: 2, pageSize: 25 });
  expect(result.data.items).toHaveLength(1); expect(result.data.items[0].sequence).toBe(26);
  expect((await extension(`/capture-sessions/${capture.id}/actions?pageSize=24`, credential)).status).toBe(422);
});

test("actions freshly reject session/deadline expiry after locks and membership loss during streaming", async () => {
  const { actor, org, projectId, credential } = await setup("capture-freshness"); const capture = await start(projectId, credential); const bytes = await screenshot();
  await db`UPDATE sessions SET expires_at=clock_timestamp()+interval '150 milliseconds' WHERE credential_digest=${digest(credential)}`;
  let pending!: Promise<Awaited<ReturnType<typeof action>>>;
  await db.begin(async tx => {
    await tx`SELECT id FROM organizations WHERE id=${org} FOR UPDATE`;
    pending = action(capture.id, credential, bytes); await Bun.sleep(250);
  });
  expect((await pending).status).toBe(401);
  const next = await login(actor.client);
  await db`UPDATE capture_sessions SET recovery_deadline=clock_timestamp()+interval '150 milliseconds' WHERE id=${capture.id}`;
  await db.begin(async tx => {
    await tx`SELECT id FROM capture_sessions WHERE id=${capture.id} FOR UPDATE`;
    pending = action(capture.id, next, bytes); await Bun.sleep(250);
  });
  expect((await pending).status).toBe(410);
  expect(await db`SELECT id FROM capture_actions WHERE session_id=${capture.id}`).toHaveLength(0);
  const member = await fixture.signup("capture-freshness-member");
  await db`INSERT INTO organization_memberships(organization_id,user_id,role) VALUES (${org},${member.userId},'member')`;
  await fixture.request(`/api/projects/${projectId}/members`, actor.client, { userId: member.userId });
  const memberToken = await login(member.client); const memberCapture = await start(projectId, memberToken);
  const encoded = await multipart(bytes); let controller!: ReadableStreamDefaultController<Uint8Array>;
  const body = new ReadableStream<Uint8Array>({ start(value) { controller = value; value.enqueue(encoded.bytes.subarray(0, 100)); } });
  const request = fetch(`${fixture.origin}/api/extension/capture-sessions/${memberCapture.id}/actions/${crypto.randomUUID()}`, { method: "POST", headers: { Authorization: `Bearer ${memberToken}`, "Content-Type": encoded.headers.get("Content-Type")! }, body });
  await Bun.sleep(100);
  expect((await fixture.request(`/api/projects/${projectId}/members/${member.userId}/remove`, actor.client, {})).status).toBe(200);
  controller.enqueue(encoded.bytes.subarray(100)); controller.close(); expect((await request).status).toBe(404);
  expect(await db`SELECT id FROM capture_actions WHERE session_id=${memberCapture.id}`).toHaveLength(0);
});
