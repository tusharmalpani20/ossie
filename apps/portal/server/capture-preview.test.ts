import { beforeAll, afterAll, expect, test } from "bun:test";
import { createHash, randomBytes } from "node:crypto";
import { mkdtemp, rm, unlink, writeFile } from "node:fs/promises";
import sharp from "sharp";
import type { SQL } from "bun";
import { createHttpFixture, type Client } from "./http-test-fixture";

let fixture: ReturnType<typeof createHttpFixture>; let db: SQL; let root: string;
beforeAll(async () => { root = await mkdtemp("/tmp/ossie-preview-"); fixture = createHttpFixture({ storageRoot: root }); await fixture.setup(); db = fixture.db; });
afterAll(async () => { await fixture?.teardown(); if (root) await rm(root, { recursive: true, force: true }); });
const digest = (value: string) => createHash("sha256").update(value).digest("hex");
async function api(path: string, credential: string, body?: object) {
  const response = await fetch(`${fixture.origin}/api/extension${path}`, { method: body ? "POST" : "GET", headers: { Authorization: `Bearer ${credential}`, ...(body ? { "Content-Type": "application/json" } : {}) }, ...(body ? { body: JSON.stringify(body) } : {}) });
  return { status: response.status, data: await response.json() };
}
async function login(client: Client) {
  const credential = randomBytes(32).toString("base64url"), verifier = randomBytes(32).toString("base64url"), code = randomBytes(32).toString("base64url");
  const instanceId = (await fixture.request("/.well-known/ossie")).data.instance.id;
  expect((await fixture.request("/api/extension/authorizations", client, { instanceId, operationId: crypto.randomUUID(), code, codeChallenge: createHash("sha256").update(verifier).digest("base64url"), credentialDigest: digest(credential) })).status).toBe(201);
  expect((await api("/session/exchange", credential, { instanceId, code, codeVerifier: verifier, credential })).status).toBe(201);
  return credential;
}
async function setup(label: string) {
  const actor = await fixture.signup(label); const org = await fixture.organization(actor.client, `${label}-org`);
  const project = await fixture.request(`/api/organizations/${org}/projects`, actor.client, { name: label, slug: label });
  return { actor, org, projectId: project.data.project.id as string, credential: await login(actor.client) };
}
async function capture(projectId: string, credential: string) {
  const started = await api(`/projects/${projectId}/capture-sessions`, credential, { operationId: crypto.randomUUID(), kind: "document" }); expect(started.status).toBe(201);
  const sessionId = started.data.captureSession.id as string;
  const original = await sharp({ create: { width: 800, height: 600, channels: 4, background: "purple" } }).png().toBuffer();
  const body = new FormData(); body.set("screenshot", new File([original], "synthetic.png", { type: "image/png" }));
  body.set("metadata", JSON.stringify({ instruction: "Click button", pageTitle: "Synthetic", sourceUrl: "https://example.test/path", viewport: { width: 1024, height: 768 }, click: { x: 0.5, y: 0.5 }, target: { tag: "button", role: "button" }, capturedAt: new Date().toISOString() }));
  const saved = await fetch(`${fixture.origin}/api/extension/capture-sessions/${sessionId}/actions/${crypto.randomUUID()}`, { method: "POST", headers: { Authorization: `Bearer ${credential}` }, body }); expect(saved.status).toBe(201);
  const result = await saved.json();
  const path = `/api/extension/capture-sessions/${sessionId}/actions/${result.action.id}/thumbnail`;
  return { sessionId, actionId: result.action.id as string, assetId: result.asset.id as string, path, original };
}
async function preview(path: string, credential: string, extra: Record<string, string> = {}) { return fetch(fixture.origin + path, { headers: { Authorization: `Bearer ${credential}`, ...extra } }); }

test("initiating author receives only the generated bounded private WebP derivative", async () => {
  const { actor, projectId, credential } = await setup("preview-contract"), saved = await capture(projectId, credential);
  const response = await preview(saved.path, credential);
  expect(response.status).toBe(200); expect(response.headers.get("Content-Type")).toBe("image/webp");
  expect(response.headers.get("X-Ossie-Source-Width")).toBe("800");
  expect(response.headers.get("X-Ossie-Source-Height")).toBe("600");
  expect(response.headers.get("Cache-Control")).toBe("no-store"); expect(response.headers.get("X-Content-Type-Options")).toBe("nosniff");
  const bytes = Buffer.from(await response.arrayBuffer()); expect(bytes.byteLength).toBeLessThanOrEqual(512 * 1024); expect(bytes.equals(saved.original)).toBe(false);
  expect(await sharp(bytes).metadata()).toMatchObject({ format: "webp", width: 480, height: 360 });
  const second = await login(actor.client); expect((await preview(saved.path, second)).status).toBe(200);
  expect(await db`SELECT id FROM audit_events WHERE project_id=${projectId} AND operation LIKE '%preview%'`).toHaveLength(0);
});

test("cookie/Bearer, initiating actor, session/action and original-origin boundaries do not become a media proxy", async () => {
  const { actor, org, projectId, credential } = await setup("preview-isolation"), saved = await capture(projectId, credential);
  const member = await fixture.signup("preview-isolation-member");
  await db`INSERT INTO organization_memberships(organization_id,user_id,role) VALUES (${org},${member.userId},'admin')`;
  const otherActor = await login(member.client);
  expect((await preview(saved.path, otherActor)).status).toBe(404);
  const otherSession = await capture(projectId, credential);
  expect((await preview(otherSession.path.replace(otherSession.actionId, saved.actionId), credential)).status).toBe(404);
  expect((await preview(saved.path.replace(saved.actionId, saved.assetId), credential)).status).toBe(404);
  expect((await preview(saved.path.replace(saved.actionId, "Z".repeat(26)), credential)).status).toBe(404);
  expect((await fetch(fixture.origin + saved.path, { headers: { Cookie: actor.client.cookie } })).status).toBe(401);
  expect((await preview(saved.path, actor.client.cookie.split("=")[1]!)).status).toBe(401);
  expect((await preview(saved.path, credential, { Origin: "https://untrusted.test" })).status).toBe(403);
  const trusted = await preview(saved.path, credential, { Origin: `chrome-extension://${"a".repeat(32)}` });
  expect(trusted.status).toBe(200); expect(trusted.headers.get("Access-Control-Allow-Origin")).toBe(`chrome-extension://${"a".repeat(32)}`);
  expect(trusted.headers.get("Access-Control-Expose-Headers")).toBe("X-Ossie-Source-Width, X-Ossie-Source-Height");
  await db`UPDATE capture_sessions SET origin='https://another-instance.test' WHERE id=${saved.sessionId}`;
  expect((await preview(saved.path, credential)).status).toBe(404);
});

test("a credential from another deployment cannot authorize local captures even with matching request paths", async () => {
  const { projectId, credential } = await setup("preview-tenant"), saved = await capture(projectId, credential);
  const otherRoot = await mkdtemp("/tmp/ossie-preview-other-");
  const other = createHttpFixture({ storageRoot: otherRoot });
  try {
    await other.setup();
    const response = await fetch(other.origin + saved.path, { headers: { Authorization: `Bearer ${credential}` } });
    expect(response.status).toBe(401); expect(await response.text()).not.toContain(saved.assetId);
    expect((await preview(saved.path, credential)).status).toBe(200);
  } finally { await other.teardown(); await rm(otherRoot, { recursive: true, force: true }); }
});

test("paused/discarded confirmed actions remain inspectable, detached/finished/deleted targets do not", async () => {
  const { actor, projectId, credential } = await setup("preview-state"), saved = await capture(projectId, credential);
  const paused = await api(`/capture-sessions/${saved.sessionId}/pause`, credential, { revision: 2 }); expect(paused.status).toBe(200);
  expect((await preview(saved.path, credential)).status).toBe(200);
  expect((await api(`/capture-sessions/${saved.sessionId}/discard`, credential, { revision: paused.data.captureSession.revision })).status).toBe(200);
  expect((await preview(saved.path, credential)).status).toBe(200);
  expect((await fixture.request(`/api/projects/${projectId}/media/${saved.assetId}/delete`, actor.client, { revision: 1 })).status).toBe(200);
  expect((await preview(saved.path, credential)).status).toBe(404);
  const finished = await capture(projectId, credential);
  expect((await api(`/capture-sessions/${finished.sessionId}/finish`, credential, { operationId: crypto.randomUUID(), revision: 2, destination: { type: "new", kind: "document" }, title: "Reviewed", summary: "", actions: [{ actionId: finished.actionId, instruction: "Click button", altText: "Synthetic purple page" }] })).status).toBe(201);
  expect((await preview(finished.path, credential)).status).toBe(410);
  const active = await capture(projectId, credential);
  const review = await fixture.request(`/api/projects/${projectId}/lifecycle`, actor.client);
  expect((await fixture.request(`/api/projects/${projectId}/delete`, actor.client, { revision: review.data.project.revision, dependencies: review.data.dependencies, confirmationName: review.data.project.name })).status).toBe(200);
  expect((await preview(active.path, credential)).status).toBe(404);
});

test("preview lock waits freshly reject session/capture expiry and removed Project membership", async () => {
  const { actor, org, projectId, credential } = await setup("preview-fresh"), saved = await capture(projectId, credential);
  await db`UPDATE capture_sessions SET recovery_deadline=clock_timestamp()+interval '150 milliseconds' WHERE id=${saved.sessionId}`;
  let pending!: Promise<Response>;
  await db.begin(async tx => { await tx`SELECT id FROM projects WHERE id=${projectId} FOR UPDATE`; pending = preview(saved.path, credential); await Bun.sleep(250); });
  expect((await pending).status).toBe(410);
  const next = await capture(projectId, credential);
  await db`UPDATE sessions SET expires_at=clock_timestamp()+interval '150 milliseconds' WHERE credential_digest=${digest(credential)}`;
  await db.begin(async tx => { await tx`SELECT id FROM organizations WHERE id=${org} FOR UPDATE`; pending = preview(next.path, credential); await Bun.sleep(250); });
  expect((await pending).status).toBe(401);
  const member = await fixture.signup("preview-fresh-member");
  await db`INSERT INTO organization_memberships(organization_id,user_id,role) VALUES (${org},${member.userId},'member')`;
  expect((await fixture.request(`/api/projects/${projectId}/members`, actor.client, { userId: member.userId })).status).toBe(200);
  const token = await login(member.client), memberCapture = await capture(projectId, token);
  await db.begin(async tx => {
    await tx`SELECT id FROM organizations WHERE id=${org} FOR UPDATE`;
    pending = preview(memberCapture.path, token); await Bun.sleep(100);
    await tx`DELETE FROM project_memberships WHERE project_id=${projectId} AND user_id=${member.userId}`;
  });
  const denied = await pending; expect(denied.status).toBe(404); expect(await denied.text()).not.toContain(memberCapture.assetId);
});

test("missing, oversized or invalid derivative files return only a bounded generic availability failure", async () => {
  const { projectId, credential } = await setup("preview-file"), saved = await capture(projectId, credential);
  const key = (await db`SELECT thumbnail_key FROM media_assets WHERE id=${saved.assetId}`)[0].thumbnail_key;
  await unlink(`${root}/${key}`);
  for (const bytes of [null, Buffer.alloc(512 * 1024 + 1), Buffer.from("not a generated WebP")]) {
    if (bytes) await writeFile(`${root}/${key}`, bytes, { mode: 0o600 });
    const response = await preview(saved.path, credential); expect(response.status).toBe(503);
    const error = await response.text(); expect(error).not.toContain(root); expect(error).not.toContain(key); expect(error).not.toContain(saved.assetId);
  }
});
