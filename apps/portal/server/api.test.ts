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

async function createProject(client: Client, org: string, name: string, slug: string, operationId?: string) {
  return request(`/api/organizations/${org}/projects`, client, { name, slug, description: "", ...(operationId ? { operationId } : {}) });
}

test("Project creation is actor-idempotent, owner-consistent, unique and audited", async () => {
  const owner = await signup("project-creator");
  const org = await organization(owner.client, "project-org");
  const operationId = crypto.randomUUID();
  const results = await Promise.all([createProject(owner.client, org, "First Project", "first-project", operationId), createProject(owner.client, org, "First Project", "first-project", operationId)]);
  expect(results.map(r => r.status).sort()).toEqual([200, 201]);
  const project = results[0]!.data.project;
  expect(results[1]!.data.project.id).toBe(project.id);
  expect(project.role).toBe("admin");
  expect(project.owner.id).toBe(owner.userId);
  expect(project.memberCount).toBe(1);
  expect(project.revision).toBe(1);
  expect((await request(`/api/organizations/${org}/project-operations/${operationId}`, owner.client)).data.project.id).toBe(project.id);
  expect((await createProject(owner.client, org, "Different", "different", operationId)).status).toBe(409);
  expect((await createProject(owner.client, org, "FIRST PROJECT", "unique-slug")).data.fields.name).toBeDefined();
  expect((await createProject(owner.client, org, "Unique Name", "first-project")).data.fields.slug).toBeDefined();
  expect((await createProject(owner.client, org, " ", "blank-project")).status).toBe(422);
  const events = await db`SELECT operation,project_id::text FROM audit_events WHERE target_id=${project.id}`;
  expect(events).toHaveLength(1);
  expect(events[0].project_id).toBe(project.id);
  const summary = await db`SELECT summary FROM audit_events WHERE target_id=${project.id}`;
  expect(summary[0].summary.name).toBe("First Project");
  await expect(db.begin(async tx => { await tx`DELETE FROM project_memberships WHERE project_id=${project.id} AND role='owner'`; })).rejects.toBeDefined();
  expect(await db`SELECT id FROM project_memberships WHERE project_id=${project.id} AND role='owner'`).toHaveLength(1);
  await migrate(db);
  expect(await db`SELECT name FROM schema_migrations`).toHaveLength(2);
  expect((await request(`/api/projects/${project.id}`, owner.client)).status).toBe(200);
});

test("Project tenant visibility and Owner/Admin identity writes use fresh access", async () => {
  const adminActor = await signup("project-admin");
  const member = await signup("project-member");
  const outsider = await signup("project-outsider");
  const org = await organization(adminActor.client, "permission-org");
  const link = await invite(adminActor.client, org);
  await request(`/api/invitations/${link.token}/accept`, member.client, {});
  const owned = await createProject(member.client, org, "Member Owned", "member-owned");
  expect(owned.status).toBe(201);
  expect(owned.data.project.role).toBe("owner");
  const adminOwned = await createProject(adminActor.client, org, "Admin Owned", "admin-owned");
  const id = adminOwned.data.project.id;
  expect((await request(`/api/projects/${id}`, member.client)).status).toBe(404);
  expect((await request(`/api/projects/${id}/settings`, member.client, { name: "Blocked", description: "", revision: 1 })).status).toBe(404);
  expect((await request(`/api/organizations/${org}/projects`, member.client)).data.totalAll).toBe(1);
  expect((await request(`/api/organizations/${org}/projects`, outsider.client)).status).toBe(403);
  expect((await request(`/api/projects/${id}`, outsider.client)).status).toBe(404);
  expect((await request(`/api/organizations/${org}/project-operations/${crypto.randomUUID()}`, outsider.client)).status).toBe(404);
  await db`INSERT INTO project_memberships(project_id,organization_id,user_id,role) VALUES (${id},${org},${member.userId},'member')`;
  const direct = await request(`/api/projects/${id}`, member.client);
  expect(direct.data.project.role).toBe("member");
  expect(direct.data.project.memberCount).toBe(2);
  expect((await request(`/api/projects/${id}/settings`, member.client, { name: "Blocked", description: "", revision: 1 })).status).toBe(403);
  expect((await request(`/api/organizations/${org}/projects?role=member`, member.client)).data.total).toBe(1);
  expect((await request(`/api/organizations/${org}/projects?role=owner`, member.client)).data.total).toBe(1);
  await db`DELETE FROM project_memberships WHERE project_id=${id} AND user_id=${member.userId}`;
  expect((await request(`/api/projects/${id}`, member.client)).status).toBe(404);
  expect((await request(`/api/projects/${owned.data.project.id}/settings`, adminActor.client, { name: "Admin Changed", description: "", revision: 1 })).status).toBe(200);
});

test("Project collection searches all authorized pages with literal queries and deterministic sorting", async () => {
  const owner = await signup("collection-owner");
  const org = await organization(owner.client, "collection-org");
  for (let n = 0; n < 31; n++) {
    const result = await createProject(owner.client, org, `Project ${String(n).padStart(2, "0")}`, `project-${n}`);
    expect(result.status).toBe(201);
  }
  const first = await request(`/api/organizations/${org}/projects?sort=name`, owner.client);
  const second = await request(`/api/organizations/${org}/projects?sort=name&page=2`, owner.client);
  expect(first.data.items).toHaveLength(25);
  expect(second.data.items).toHaveLength(6);
  expect(first.data.total).toBe(31);
  expect(first.data.totalAll).toBe(31);
  expect(first.data.items[0].name).toBe("Project 00");
  expect(second.data.items[0].name).toBe("Project 25");
  expect(new Set([...first.data.items, ...second.data.items].map(p => p.id)).size).toBe(31);
  const search = await request(`/api/organizations/${org}/projects?q=Project%2030`, owner.client);
  expect(search.data.total).toBe(1);
  expect(search.data.totalAll).toBe(31);
  expect(search.data.items[0].name).toBe("Project 30");
  expect((await request(`/api/organizations/${org}/projects?q=%25`, owner.client)).data.total).toBe(0);
  expect((await request(`/api/organizations/${org}/projects?q=_`, owner.client)).data.total).toBe(0);
  expect((await request(`/api/organizations/${org}/projects?pageSize=50`, owner.client)).data.items).toHaveLength(31);
  const beyond = await request(`/api/organizations/${org}/projects?page=99&sort=name`, owner.client);
  expect(beyond.data.page).toBe(2);
  expect(beyond.data.items).toHaveLength(6);
  expect((await request(`/api/organizations/${org}/projects?q=missing&page=99`, owner.client)).data.page).toBe(1);
  expect((await request(`/api/organizations/${org}/project-operations/${"x".repeat(1000)}`, owner.client)).status).toBe(404);
  expect((await request(`/api/organizations/${org}/projects?page=0`, owner.client)).status).toBe(422);
  expect((await request(`/api/organizations/${org}/projects?pageSize=10`, owner.client)).status).toBe(422);
  await db`UPDATE projects SET updated_at='2026-01-01' WHERE organization_id=${org}`;
  const stable1 = await request(`/api/organizations/${org}/projects`, owner.client);
  const stable2 = await request(`/api/organizations/${org}/projects`, owner.client);
  expect(stable1.data.items.map((p: { id: string }) => p.id)).toEqual(stable2.data.items.map((p: { id: string }) => p.id));
});

test("Project settings and explicit slug writes preserve revisions and audit atomicity", async () => {
  const owner = await signup("settings-owner");
  const org = await organization(owner.client, "settings-org");
  const created = await createProject(owner.client, org, "Original", "original-project");
  const id = created.data.project.id;
  const races = await Promise.all([
    request(`/api/projects/${id}/settings`, owner.client, { name: "Proposal One", description: "line one\nline two", revision: 1 }),
    request(`/api/projects/${id}/settings`, owner.client, { name: "Proposal Two", description: "", revision: 1 }),
  ]);
  expect(races.map(r => r.status).sort()).toEqual([200, 409]);
  const latest = races.find(r => r.status === 200)!.data.project;
  const stale = races.find(r => r.status === 409)!;
  expect(stale.data.project.revision).toBe(2);
  expect(stale.data.project.name).toBe(latest.name);
  expect(latest.slug).toBe("original-project");
  expect((await request(`/api/projects/${id}/slug`, owner.client, { slug: "new-project", revision: 2 })).status).toBe(422);
  const changed = await request(`/api/projects/${id}/slug`, owner.client, { slug: "new-project", revision: 2, confirmation: true });
  expect(changed.data.project.slug).toBe("new-project");
  expect(changed.data.project.revision).toBe(3);
  const other = await createProject(owner.client, org, "Other", "other-project");
  expect((await request(`/api/projects/${id}/slug`, owner.client, { slug: other.data.project.slug, revision: 3, confirmation: true })).status).toBe(409);
  await db.unsafe(`CREATE FUNCTION ${schema}.reject_project_audit() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN IF NEW.operation LIKE 'project.%' THEN RAISE EXCEPTION 'test rejection'; END IF; RETURN NEW; END $$`);
  await db.unsafe(`CREATE TRIGGER reject_project_audit BEFORE INSERT ON audit_events FOR EACH ROW EXECUTE FUNCTION ${schema}.reject_project_audit()`);
  expect((await request(`/api/projects/${id}/settings`, owner.client, { name: "Must Roll Back", description: "", revision: 3 })).status).toBe(503);
  const operationId = crypto.randomUUID();
  expect((await createProject(owner.client, org, "No Partial", "no-partial", operationId)).status).toBe(503);
  expect(await db`SELECT id FROM projects WHERE slug='no-partial'`).toHaveLength(0);
  expect(await db`SELECT id FROM project_create_operations WHERE operation_id=${operationId}`).toHaveLength(0);
  expect((await request(`/api/projects/${id}`, owner.client)).data.project.revision).toBe(3);
  await db.unsafe("DROP TRIGGER reject_project_audit ON audit_events");
});

test("invitation expiry is checked after a lock wait and recovery reads serialize on session", async () => {
  const owner = await signup("lock-owner");
  const recipient = await signup("lock-recipient");
  const org = await organization(owner.client, "lock-org");
  const issued = await invite(owner.client, org);
  await db`UPDATE invitations SET expires_at=clock_timestamp()+interval '200 milliseconds' WHERE id=${issued.id}`;
  let unlock!: () => void;
  let locked!: () => void;
  const acquired = new Promise<void>(resolve => { locked = resolve; });
  const release = new Promise<void>(resolve => { unlock = resolve; });
  const holder = db.begin(async tx => {
    await tx`SELECT id FROM invitations WHERE id=${issued.id} FOR UPDATE`;
    locked();
    await release;
  });
  await acquired;
  const accepting = request(`/api/invitations/${issued.token}/accept`, recipient.client, {});
  await new Promise(resolve => setTimeout(resolve, 300));
  unlock();
  await holder;
  expect((await accepting).status).toBe(404);
  expect(await db`SELECT id FROM organization_memberships WHERE organization_id=${org} AND user_id=${recipient.userId}`).toHaveLength(0);

  let releaseSession!: () => void;
  let sessionLocked!: () => void;
  const sessionAcquired = new Promise<void>(resolve => { sessionLocked = resolve; });
  const sessionRelease = new Promise<void>(resolve => { releaseSession = resolve; });
  const sessionHolder = db.begin(async tx => {
    await tx`SELECT id FROM sessions WHERE user_id=${owner.userId} FOR UPDATE`;
    sessionLocked();
    await sessionRelease;
  });
  await sessionAcquired;
  const statusRequest = request(`/api/organizations/${org}/project-operations/${crypto.randomUUID()}`, owner.client);
  const pending = await Promise.race([statusRequest.then(() => "returned"), new Promise<string>(resolve => setTimeout(() => resolve("waiting"), 100))]);
  releaseSession();
  await sessionHolder;
  expect(pending).toBe("waiting");
  expect((await statusRequest).status).toBe(404);
});
