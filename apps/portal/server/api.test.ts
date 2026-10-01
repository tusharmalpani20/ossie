import { afterAll, beforeAll, expect, test } from "bun:test";
import { SQL } from "bun";
import { createApi } from "./api";
import { migrate } from "./database";

// Tests use an independently named schema and never reset the configured application schema.
const schema = `ossie_test_${crypto.randomUUID().replaceAll("-", "")}`;
let admin: SQL;
let db: SQL;
let server: ReturnType<typeof Bun.serve>;
let origin: string;
type Client = { cookie: string };
async function request(path: string, client: Client = { cookie: "" }, body?: object, headers: Record<string, string> = {}) {
  const response = await fetch(`${origin}${path}`, {
    method: body ? "POST" : "GET",
    headers: { cookie: client.cookie, ...(body ? { "content-type": "application/json", origin } : {}), ...headers },
    ...(body ? { body: JSON.stringify(body) } : {}),
  });
  const setCookie = response.headers.get("set-cookie");
  if (setCookie) client.cookie = setCookie.split(";")[0]!;
  return { status: response.status, data: await response.json(), cookie: setCookie };
}
async function signup(label: string) {
  const client = { cookie: "" };
  const result = await request("/api/auth/signup", client, { name: label, email: `${label}@example.test`, password: "test-password-123", confirmation: "test-password-123" });
  expect(result.status).toBe(201);
  return { client, userId: result.data.user.id as string };
}
async function organization(client: Client, label: string) {
  const result = await request("/api/organizations", client, { name: label, slug: label });
  expect(result.status).toBe(201);
  return result.data.activeOrganizationId as string;
}
async function invite(client: Client, organizationId: string, role = "member") {
  const result = await request(`/api/organizations/${organizationId}/invitations`, client, { role });
  expect(result.status).toBe(201);
  return { token: new URL(result.data.url).pathname.split("/")[2]!, id: result.data.invitation.id as string };
}
beforeAll(async () => {
  if (!Bun.env.DATABASE_URL) throw new Error("Run with --env-file=.env.local to configure test PostgreSQL.");
  admin = new SQL(Bun.env.DATABASE_URL);
  await admin.unsafe(`CREATE SCHEMA ${schema}`);
  const testUrl = new URL(Bun.env.DATABASE_URL);
  testUrl.searchParams.set("options", `-c search_path=${schema},public`);
  db = new SQL({ url: testUrl.toString(), max: 4 });
  await migrate(db);
  server = Bun.serve({ port: 0, fetch: createApi(db) });
  origin = server.url.origin;
});
afterAll(async () => {
  server?.stop(true);
  await db?.close();
  if (admin) { await admin.unsafe(`DROP SCHEMA ${schema} CASCADE`); await admin.close(); }
});

test("account validation, duplicate normalization, generic sign-in, cookie lifecycle, and audit", async () => {
  expect((await request("/api/auth/signup", undefined, { name: "", email: "bad", password: "short", confirmation: "no" })).status).toBe(422);
  const { client, userId } = await signup("alice");
  expect(client.cookie).toMatch(/^ossie_session=[A-Za-z0-9_-]{43}$/);
  expect((await request("/api/session", client)).data.user.id).toBe(userId);
  expect((await request("/api/auth/signup", undefined, { name: "ALICE", email: "ALICE@example.test", password: "test-password-123", confirmation: "test-password-123" })).status).toBe(409);
  const unknown = await request("/api/auth/signin", undefined, { email: "unknown@example.test", password: "test-password-123" });
  const wrong = await request("/api/auth/signin", undefined, { email: "alice@example.test", password: "wrong-password" });
  expect(unknown).toEqual(wrong);
  const oldCookie = client.cookie;
  expect((await request("/api/auth/signout", client, {})).status).toBe(200);
  expect((await request("/api/session", { cookie: oldCookie })).data.user).toBeNull();
  expect((await request("/api/auth/signin", client, { email: "alice@example.test", password: "test-password-123" })).status).toBe(200);
  const sessions = await db`SELECT credential_digest FROM sessions WHERE user_id=${userId}`;
  expect(sessions[0].credential_digest).not.toContain(client.cookie.split("=")[1]);
  const events = await db`SELECT operation FROM audit_events WHERE actor_id=${userId}`;
  expect(events.map((e: { operation: string }) => e.operation)).toContain("session.revoked");
});

test("tenant isolation, invitation privacy, permissions, and single-use acceptance", async () => {
  const a = await signup("owner");
  const b = await signup("recipient");
  const c = await signup("outsider");
  const org = await organization(a.client, "team-one");
  const other = await organization(c.client, "team-two");
  expect((await request("/api/session", b.client)).data.organizations).toEqual([]);
  expect((await request("/api/organizations/select", b.client, { organizationId: org })).status).toBe(403);
  expect((await request(`/api/organizations/${org}/invitations`, c.client)).status).toBe(403);
  expect((await request(`/api/organizations/${org}/invitations`, b.client, { role: "admin" })).status).toBe(403);
  const issued = await invite(a.client, org);
  const ready = await request(`/api/invitations/${issued.token}`);
  expect(ready.data).toEqual({ available: true });
  expect((await request(`/api/invitations/${issued.token}`, b.client)).data.organization.id).toBe(org);
  const list = await request(`/api/organizations/${org}/invitations`, a.client);
  expect(JSON.stringify(list.data)).not.toContain(issued.token);
  const accepted = await request(`/api/invitations/${issued.token}/accept`, b.client, {});
  expect(accepted.status).toBe(200);
  expect(accepted.data.activeOrganizationId).toBe(org);
  expect(accepted.data.organizations[0].role).toBe("member");
  expect((await request(`/api/invitations/${issued.token}`, c.client)).status).toBe(404);
  expect((await request(`/api/invitations/${issued.token}/accept`, c.client, {})).status).toBe(404);
  expect((await request(`/api/organizations/${org}/invitations`, b.client)).status).toBe(403);
  expect((await request(`/api/organizations/${other}/invitations/${issued.id}/revoke`, c.client, {})).status).toBe(404);
  const adminInvite = await invite(a.client, org, "admin");
  expect((await request(`/api/invitations/${adminInvite.token}`, b.client)).data.alreadyMember).toBe(true);
  expect((await request(`/api/invitations/${adminInvite.token}/accept`, b.client, {})).data.organizations[0].role).toBe("member");
});

test("expiry, revoke, and concurrent acceptance preserve one recipient and atomic audit", async () => {
  const owner = await signup("race-owner");
  const left = await signup("race-left");
  const right = await signup("race-right");
  const org = await organization(owner.client, "race-team");
  const expired = await invite(owner.client, org);
  await db`UPDATE invitations SET expires_at=now()-interval '1 second' WHERE id=${expired.id}`;
  expect((await request(`/api/invitations/${expired.token}/accept`, left.client, {})).status).toBe(404);
  const revoked = await invite(owner.client, org);
  expect((await request(`/api/organizations/${org}/invitations/${revoked.id}/revoke`, owner.client, {})).status).toBe(200);
  expect((await request(`/api/invitations/${revoked.token}`)).status).toBe(404);
  const shared = await invite(owner.client, org);
  const results = await Promise.all([request(`/api/invitations/${shared.token}/accept`, left.client, {}), request(`/api/invitations/${shared.token}/accept`, right.client, {})]);
  expect(results.map(r => r.status).sort()).toEqual([200, 404]);
  const events = await db`SELECT operation,summary FROM audit_events WHERE target_id=${shared.id}`;
  expect(events.filter((e: { operation: string }) => e.operation === "invitation.accepted")).toHaveLength(1);
  expect(JSON.stringify(events)).not.toContain(shared.token);
  const contested = await invite(owner.client, org);
  const race = await Promise.all([request(`/api/invitations/${contested.token}/accept`, right.client, {}), request(`/api/organizations/${org}/invitations/${contested.id}/revoke`, owner.client, {})]);
  expect([race[0]!.status, race[1]!.status]).toSatisfy((statuses: number[]) => statuses.join() === "200,409" || statuses.join() === "404,200");
});

test("audit insertion failure rolls back Organization, membership and active selection", async () => {
  const { client } = await signup("rollback");
  await db.unsafe(`CREATE FUNCTION ${schema}.reject_audit() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN IF NEW.operation='organization.created' THEN RAISE EXCEPTION 'test rejection'; END IF; RETURN NEW; END $$`);
  await db.unsafe(`CREATE TRIGGER reject_audit BEFORE INSERT ON audit_events FOR EACH ROW EXECUTE FUNCTION ${schema}.reject_audit()`);
  expect((await request("/api/organizations", client, { name: "Rollback", slug: "rollback-org" })).status).toBe(503);
  expect(await db`SELECT id FROM organizations WHERE slug='rollback-org'`).toHaveLength(0);
  expect((await request("/api/session", client)).data.activeOrganizationId).toBeNull();
  await db.unsafe("DROP TRIGGER reject_audit ON audit_events");
});

test("CSRF origin, content type, bounded body, and expired-session boundaries", async () => {
  const { client, userId } = await signup("boundaries");
  expect((await request("/api/organizations", client, { name: "No", slug: "no" }, { origin: "https://evil.example" })).status).toBe(403);
  expect((await request("/api/organizations", client, { name: "No", slug: "no" }, { "content-type": "text/plain" })).status).toBe(415);
  expect((await request("/api/organizations", client, { name: "x".repeat(17000), slug: "big" })).status).toBe(413);
  await db`UPDATE sessions SET expires_at=now()-interval '1 second' WHERE user_id=${userId}`;
  expect((await request("/api/session", client)).data.user).toBeNull();
  expect((await request("/api/organizations", client, { name: "No", slug: "no" })).status).toBe(401);
});

test("slug conflicts, fresh Admin authority, and production Secure cookie", async () => {
  const owner = await signup("stale-owner");
  const org = await organization(owner.client, "stale-team");
  const other = await signup("slug-owner");
  expect((await request("/api/organizations", other.client, { name: "Duplicate", slug: "STALE-TEAM" })).status).toBe(409);
  await db`UPDATE organization_memberships SET role='member' WHERE user_id=${owner.userId} AND organization_id=${org}`;
  expect((await request(`/api/organizations/${org}/invitations`, owner.client, { role: "member" })).status).toBe(403);
  expect((await request(`/api/organizations/${org}/invitations`, owner.client)).status).toBe(403);
  const secureApi = createApi(db, "https://ossie.example");
  const response = await secureApi(new Request("http://localhost/api/auth/signin", {
    method: "POST", headers: { origin: "https://ossie.example", "content-type": "application/json" },
    body: JSON.stringify({ email: "slug-owner@example.test", password: "test-password-123" }),
  }));
  expect(response.status).toBe(200);
  expect(response.headers.get("set-cookie")).toContain("; Secure");
  expect(response.headers.get("set-cookie")).toContain("; HttpOnly; SameSite=Lax");
  const insecureApi = createApi(db, "http://ossie.example");
  const insecure = await insecureApi(new Request("http://ossie.example/api/auth/signin", {
    method: "POST", headers: { origin: "http://ossie.example", "content-type": "application/json" },
    body: JSON.stringify({ email: "slug-owner@example.test", password: "test-password-123" }),
  }));
  expect(insecure.status).toBe(403);
});
