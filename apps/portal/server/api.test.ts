import { afterAll, beforeAll, expect, test } from "bun:test";
import type { SQL } from "bun";
import { createApi } from "./api";
import { migrate } from "./database";
import { createHttpFixture, type Client } from "./http-test-fixture";

const fixture = createHttpFixture();
const { schema, request, signup, organization, invite } = fixture;
let db: SQL;
beforeAll(async () => {
  await fixture.setup();
  db = fixture.db;
});
afterAll(fixture.teardown);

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

test("signup accepts an eight-character password and rejects seven characters", async () => {
  const signupWith = (password: string) => request("/api/auth/signup", undefined, {
    name: "Password boundary", email: "password-boundary@example.test", password, confirmation: password,
  });
  expect((await signupWith("1234567")).status).toBe(422);
  expect((await signupWith("x".repeat(129))).status).toBe(422);
  expect((await signupWith("12345678")).status).toBe(201);
  expect((await request("/api/auth/signin", { cookie: "" }, { email: "password-boundary@example.test", password: "12345678" })).status).toBe(200);
  expect((await request("/api/auth/signup", undefined, { name: "Maximum boundary", email: "password-max@example.test", password: "x".repeat(128), confirmation: "x".repeat(128) })).status).toBe(201);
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
  const applied = await db`SELECT name FROM schema_migrations ORDER BY name`;
  await migrate(db);
  expect(await db`SELECT name FROM schema_migrations ORDER BY name`).toEqual(applied);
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

async function joinOrganization(adminClient: Client, org: string, client: Client, role = "member") {
  const issued = await invite(adminClient, org, role);
  expect((await request(`/api/invitations/${issued.token}/accept`, client, {})).status).toBe(200);
}

test("Project roster, eligible candidates, add/remove, and inherited access enforce permissions", async () => {
  const adminActor = await signup("roster-admin");
  const owner = await signup("roster-owner");
  const candidate = await signup("roster-candidate");
  const otherAdmin = await signup("roster-admin-two");
  const outsider = await signup("roster-outsider");
  const org = await organization(adminActor.client, "roster-org");
  await joinOrganization(adminActor.client, org, owner.client);
  await joinOrganization(adminActor.client, org, candidate.client);
  await joinOrganization(adminActor.client, org, otherAdmin.client, "admin");
  const created = await createProject(owner.client, org, "Roster Project", "roster-project");
  const id = created.data.project.id;
  expect((await request(`/api/projects/${id}/members`, outsider.client)).status).toBe(404);
  expect((await request(`/api/projects/${id}/members/${owner.userId}/remove`, outsider.client, {})).status).toBe(404);
  expect((await request(`/api/projects/${id}/ownership`, outsider.client, { userId: outsider.userId, expectedOwnerId: owner.userId })).status).toBe(404);
  expect((await request(`/api/projects/${id}/member-candidates`, candidate.client)).status).toBe(404);
  const eligible = await request(`/api/projects/${id}/member-candidates?kind=add`, owner.client);
  expect(eligible.data.items.map((person: { userId: string }) => person.userId)).toEqual([candidate.userId]);
  const transferChoices = await request(`/api/projects/${id}/member-candidates?kind=transfer`, owner.client);
  expect(transferChoices.data.items.map((person: { userId: string }) => person.userId).sort()).toEqual([adminActor.userId, candidate.userId, otherAdmin.userId].sort());
  expect((await request(`/api/projects/${id}/members`, owner.client, { userId: outsider.userId })).status).toBe(404);
  expect((await request(`/api/projects/${id}/members`, owner.client, { userId: otherAdmin.userId })).status).toBe(409);
  const added = await request(`/api/projects/${id}/members`, owner.client, { userId: candidate.userId });
  expect(added.status).toBe(200);
  expect(added.data.project.revision).toBe(2);
  expect((await request(`/api/projects/${id}/members`, owner.client, { userId: candidate.userId })).status).toBe(409);
  const roster = await request(`/api/projects/${id}/members`, candidate.client);
  expect(roster.status).toBe(200);
  expect(roster.data.totalAll).toBe(2);
  const searched = await request(`/api/projects/${id}/members?q=ROSTER-CANDIDATE@&page=99&pageSize=50`, owner.client);
  expect(searched.data.total).toBe(1);
  expect(searched.data.page).toBe(1);
  expect(searched.data.items[0].userId).toBe(candidate.userId);
  expect((await request(`/api/projects/${id}/members?pageSize=10`, owner.client)).status).toBe(422);
  expect(roster.data.items[0].userId).toBe(owner.userId);
  expect(roster.data.items[0].role).toBe("owner");
  expect(roster.data.items[1].email).toBe("roster-candidate@example.test");
  expect((await request(`/api/projects/${id}/member-candidates`, candidate.client)).status).toBe(403);
  expect((await request(`/api/projects/${id}/members/${owner.userId}/remove`, candidate.client, {})).status).toBe(403);
  expect((await request(`/api/projects/${id}/members/${owner.userId}/remove`, owner.client, {})).status).toBe(409);
  expect((await request(`/api/projects/${id}/members/${candidate.userId}`, owner.client)).data.member.role).toBe("member");
  const removed = await request(`/api/projects/${id}/members/${candidate.userId}/remove`, otherAdmin.client, {});
  expect(removed.status).toBe(200);
  expect(removed.data.project.revision).toBe(3);
  expect((await request(`/api/projects/${id}/members/${candidate.userId}`, owner.client)).data.member).toBeNull();
  expect((await request(`/api/projects/${id}/members`, candidate.client)).status).toBe(404);
  expect((await request(`/api/projects/${id}/members/${candidate.userId}/remove`, owner.client, {})).status).toBe(409);
  await db`DELETE FROM organization_memberships WHERE organization_id=${org} AND user_id=${candidate.userId}`;
  expect((await request(`/api/projects/${id}/members`, owner.client, { userId: candidate.userId })).status).toBe(404);
  expect(await db`SELECT id FROM audit_events WHERE project_id=${id} AND operation IN ('project.member.added','project.member.removed')`).toHaveLength(2);
});

test("ownership transfer keeps former Owner as Member and rejects concurrent/stale proposals", async () => {
  const adminActor = await signup("transfer-admin");
  const owner = await signup("transfer-owner");
  const target = await signup("transfer-target");
  const contender = await signup("transfer-contender");
  const org = await organization(adminActor.client, "transfer-org");
  await joinOrganization(adminActor.client, org, owner.client);
  await joinOrganization(adminActor.client, org, target.client);
  await joinOrganization(adminActor.client, org, contender.client, "admin");
  const created = await createProject(owner.client, org, "Transfer Project", "transfer-project");
  const id = created.data.project.id;
  const results = await Promise.all([
    request(`/api/projects/${id}/ownership`, adminActor.client, { userId: target.userId, expectedOwnerId: owner.userId }),
    request(`/api/projects/${id}/ownership`, contender.client, { userId: contender.userId, expectedOwnerId: owner.userId }),
  ]);
  expect(results.map(r => r.status).sort()).toEqual([200, 409]);
  const winner = results.find(result => result.status === 200)!.data.project;
  expect(winner.revision).toBe(2);
  const current = await request(`/api/projects/${id}`, owner.client);
  expect(current.data.project.role).toBe("member");
  expect(current.data.project.owner.id).toBe(winner.owner.id);
  expect((await request(`/api/projects/${id}/members/${owner.userId}`, adminActor.client)).data.member.role).toBe("member");
  expect((await request(`/api/projects/${id}/ownership`, owner.client, { userId: target.userId, expectedOwnerId: winner.owner.id })).status).toBe(403);
  expect((await request(`/api/projects/${id}/ownership`, adminActor.client, { userId: winner.owner.id, expectedOwnerId: winner.owner.id })).status).toBe(409);
  expect(await db`SELECT user_id::text FROM project_memberships WHERE project_id=${id} AND role='owner'`).toEqual(expect.arrayContaining([expect.objectContaining({ user_id: winner.owner.id })]));
  expect(await db`SELECT id FROM project_memberships WHERE project_id=${id} AND role='owner'`).toHaveLength(1);
  expect(await db`SELECT id FROM audit_events WHERE project_id=${id} AND operation='project.ownership.transferred'`).toHaveLength(1);
  const transferBack = await request(`/api/projects/${id}/ownership`, adminActor.client, { userId: owner.userId, expectedOwnerId: winner.owner.id });
  expect(transferBack.status).toBe(200);
  expect(transferBack.data.project.revision).toBe(3);
});

test("membership and transfer audit failures roll back roles, ownership and revisions", async () => {
  const owner = await signup("member-rollback-owner");
  const candidate = await signup("member-rollback-candidate");
  const org = await organization(owner.client, "member-rollback-org");
  await joinOrganization(owner.client, org, candidate.client);
  const created = await createProject(owner.client, org, "Rollback Membership", "rollback-membership");
  const id = created.data.project.id;
  await db.unsafe(`CREATE FUNCTION ${schema}.reject_membership_audit() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN IF NEW.operation IN ('project.member.added','project.member.removed','project.ownership.transferred') THEN RAISE EXCEPTION 'test rejection'; END IF; RETURN NEW; END $$`);
  await db.unsafe(`CREATE TRIGGER reject_membership_audit BEFORE INSERT ON audit_events FOR EACH ROW EXECUTE FUNCTION ${schema}.reject_membership_audit()`);
  expect((await request(`/api/projects/${id}/members`, owner.client, { userId: candidate.userId })).status).toBe(503);
  expect((await request(`/api/projects/${id}/members/${candidate.userId}`, owner.client)).data.member).toBeNull();
  expect((await request(`/api/projects/${id}/ownership`, owner.client, { userId: candidate.userId, expectedOwnerId: owner.userId })).status).toBe(503);
  const stillOwned = await request(`/api/projects/${id}`, owner.client);
  expect(stillOwned.data.project.owner.id).toBe(owner.userId);
  expect(stillOwned.data.project.revision).toBe(1);
  expect(await db`SELECT id FROM project_memberships WHERE project_id=${id}`).toHaveLength(1);
  await db.unsafe("DROP TRIGGER reject_membership_audit ON audit_events");
  await request(`/api/projects/${id}/members`, owner.client, { userId: candidate.userId });
  await db.unsafe(`CREATE TRIGGER reject_membership_audit BEFORE INSERT ON audit_events FOR EACH ROW EXECUTE FUNCTION ${schema}.reject_membership_audit()`);
  expect((await request(`/api/projects/${id}/members/${candidate.userId}/remove`, owner.client, {})).status).toBe(503);
  expect((await request(`/api/projects/${id}/members/${candidate.userId}`, owner.client)).data.member.role).toBe("member");
  await db.unsafe("DROP TRIGGER reject_membership_audit ON audit_events");
});


test("Project management and invitation writes from separate Admin sessions do not deadlock", async () => {
  const actor = await signup("lock-order-admin");
  const candidate = await signup("lock-order-candidate");
  const org = await organization(actor.client, "lock-order-org");
  await joinOrganization(actor.client, org, candidate.client);
  const secondSession = { cookie: "" };
  expect((await request("/api/auth/signin", secondSession, { email: "lock-order-admin@example.test", password: "test-password-123" })).status).toBe(200);
  const id = (await createProject(actor.client, org, "Lock Order", "lock-order")).data.project.id;
  let unlock!: () => void;
  let locked!: () => void;
  const acquired = new Promise<void>(resolve => { locked = resolve; });
  const release = new Promise<void>(resolve => { unlock = resolve; });
  const holder = db.begin(async tx => {
    await tx`SELECT id FROM organizations WHERE id=${org} FOR UPDATE`;
    locked();
    await release;
  });
  await acquired;
  // Queue the Project write first. A membership-first invitation would then hold
  // its actor membership while waiting for the Organization, creating a cycle.
  const adding = request(`/api/projects/${id}/members`, actor.client, { userId: candidate.userId });
  await new Promise(resolve => setTimeout(resolve, 100));
  const issuing = request(`/api/organizations/${org}/invitations`, secondSession, { role: "member" });
  await new Promise(resolve => setTimeout(resolve, 100));
  unlock();
  await holder;
  expect((await adding).status).toBe(200);
  expect((await issuing).status).toBe(201);
});

test("waiting membership writes freshly recheck removed candidates and actor authority", async () => {
  const actor = await signup("fresh-admin");
  const owner = await signup("fresh-owner");
  const candidate = await signup("fresh-candidate");
  const org = await organization(actor.client, "fresh-org");
  await joinOrganization(actor.client, org, owner.client);
  await joinOrganization(actor.client, org, candidate.client);
  const id = (await createProject(owner.client, org, "Fresh Authority", "fresh-authority")).data.project.id;
  async function whileOrganizationLocked(work: () => ReturnType<typeof request>, change: (tx: import("bun").TransactionSQL) => Promise<unknown>) {
    let unlock!: () => void;
    let locked!: () => void;
    const acquired = new Promise<void>(resolve => { locked = resolve; });
    const release = new Promise<void>(resolve => { unlock = resolve; });
    const holder = db.begin(async tx => {
      await tx`SELECT id FROM organizations WHERE id=${org} FOR UPDATE`;
      locked();
      await release;
      await change(tx);
    });
    await acquired;
    const pending = work();
    await new Promise(resolve => setTimeout(resolve, 100));
    unlock();
    await holder;
    return pending;
  }
  const removed = await whileOrganizationLocked(
    () => request(`/api/projects/${id}/ownership`, actor.client, { userId: candidate.userId, expectedOwnerId: owner.userId }),
    tx => tx`DELETE FROM organization_memberships WHERE organization_id=${org} AND user_id=${candidate.userId}`,
  );
  expect(removed.status).toBe(404);
  const demoted = await whileOrganizationLocked(
    () => request(`/api/projects/${id}/members`, actor.client, { userId: owner.userId }),
    tx => tx`UPDATE organization_memberships SET role='member' WHERE organization_id=${org} AND user_id=${actor.userId}`,
  );
  expect(demoted.status).toBe(404);
  const project = (await request(`/api/projects/${id}`, owner.client)).data.project;
  expect(project.owner.id).toBe(owner.userId);
  expect(project.revision).toBe(1);
  expect(await db`SELECT id FROM audit_events WHERE project_id=${id} AND operation IN ('project.member.added','project.ownership.transferred')`).toHaveLength(0);
});


test("member collections search beyond the first page and preserve bounded deterministic results", async () => {
  const owner = await signup("zz-page-owner");
  const org = await organization(owner.client, "member-page-org");
  const id = (await createProject(owner.client, org, "Member Pages", "member-pages")).data.project.id;
  await db.begin(async tx => {
    const users = await tx`INSERT INTO users(name,email,password_hash)
      SELECT 'Page Member '||lpad(n::text,2,'0'),'page-member-'||n||'@example.test',u.password_hash
      FROM generate_series(0,30) n CROSS JOIN users u WHERE u.id=${owner.userId} RETURNING id`;
    for (const user of users) await tx`INSERT INTO organization_memberships(organization_id,user_id,role) VALUES (${org},${user.id},'member')`;
  });
  const first = (await request(`/api/projects/${id}/member-candidates`, owner.client)).data;
  const second = (await request(`/api/projects/${id}/member-candidates?page=2`, owner.client)).data;
  expect(first.items).toHaveLength(25);
  expect(second.items).toHaveLength(6);
  expect(first.totalAll).toBe(31);
  expect(second.items[0].name).toBe("Page Member 25");
  expect(new Set([...first.items, ...second.items].map(person => person.userId)).size).toBe(31);
  const search = (await request(`/api/projects/${id}/member-candidates?q=PAGE-MEMBER-30@`, owner.client)).data;
  expect(search.total).toBe(1);
  expect(search.totalAll).toBe(31);
  expect(search.items[0].name).toBe("Page Member 30");
  expect((await request(`/api/projects/${id}/member-candidates?q=%25`, owner.client)).data.total).toBe(0);
  expect((await request(`/api/projects/${id}/member-candidates?pageSize=50`, owner.client)).data.items).toHaveLength(31);
  expect((await request(`/api/projects/${id}/member-candidates?pageSize=100`, owner.client)).data.items).toHaveLength(31);
  await db`INSERT INTO project_memberships(project_id,organization_id,user_id,role)
    SELECT ${id},organization_id,user_id,'member' FROM organization_memberships WHERE organization_id=${org} AND role='member'`;
  const roster = (await request(`/api/projects/${id}/members`, owner.client)).data;
  const last = (await request(`/api/projects/${id}/members?page=99`, owner.client)).data;
  expect(roster.items[0].userId).toBe(owner.userId);
  expect(roster.items[1].name).toBe("Page Member 00");
  expect(last.page).toBe(2);
  expect(last.items).toHaveLength(7);
  expect((await request(`/api/projects/${id}/member-candidates`, owner.client)).data.totalAll).toBe(0);
});

test("Organization roster and role changes require Admin authority and preserve direct Project access", async () => {
  const actor = await signup("org-role-admin");
  const owner = await signup("org-role-owner");
  const member = await signup("org-role-member");
  const outsider = await signup("org-role-outsider");
  const org = await organization(actor.client, "org-role-team");
  await joinOrganization(actor.client, org, owner.client);
  await joinOrganization(actor.client, org, member.client);
  const project = (await createProject(owner.client, org, "Role Owner", "role-owner")).data.project;
  const directProject = (await createProject(actor.client, org, "Role Direct Member", "role-direct-member")).data.project;
  expect((await request(`/api/projects/${directProject.id}/members`, actor.client, { userId: member.userId })).status).toBe(200);
  expect((await request(`/api/organizations/${org}/members`, member.client)).status).toBe(403);
  expect((await request(`/api/organizations/${org}/members`, outsider.client)).status).toBe(404);
  expect((await request(`/api/organizations/${org}/members/${owner.userId}`, outsider.client)).status).toBe(404);
  expect((await request(`/api/organizations/${org}/members/${owner.userId}/role`, outsider.client, { expectedRole: "member", role: "admin" })).status).toBe(404);
  const roster = (await request(`/api/organizations/${org}/members`, actor.client)).data;
  expect(roster.actorUserId).toBe(actor.userId);
  expect(roster.adminCount).toBe(1);
  expect(roster.totalAll).toBe(3);
  expect(roster.items.find((person: { userId: string }) => person.userId === owner.userId).ownedProjectCount).toBe(1);
  const detail = (await request(`/api/organizations/${org}/members/${owner.userId}`, actor.client)).data;
  expect(detail.member.status).toBe("active");
  expect(detail.ownedProjects).toEqual([{ id: project.id, name: project.name, slug: project.slug, deletedAt: null }]);
  expect((await request(`/api/organizations/${org}/members/${outsider.userId}`, actor.client)).data.member).toBeNull();
  const promote = await request(`/api/organizations/${org}/members/${owner.userId}/role`, actor.client, { expectedRole: "member", role: "admin" });
  expect(promote.data).toEqual({ ok: true, userId: owner.userId, role: "admin", self: false });
  const stale = await request(`/api/organizations/${org}/members/${owner.userId}/role`, actor.client, { expectedRole: "member", role: "admin" });
  expect(stale.status).toBe(409);
  expect(stale.data.member.role).toBe("admin");
  expect((await request(`/api/organizations/${org}/members/${owner.userId}/role`, actor.client, { expectedRole: "admin", role: "member" })).status).toBe(200);
  expect((await request(`/api/projects/${project.id}`, owner.client)).data.project.role).toBe("owner");
  expect((await request(`/api/organizations/${org}/members`, owner.client)).status).toBe(403);
  expect((await request(`/api/organizations/${org}/members/${member.userId}/role`, actor.client, { expectedRole: "member", role: "admin" })).status).toBe(200);
  expect((await request(`/api/projects/${project.id}`, member.client)).data.project.role).toBe("admin");
  expect((await request(`/api/organizations/${org}/members/${member.userId}/role`, actor.client, { expectedRole: "admin", role: "member" })).status).toBe(200);
  expect((await request(`/api/projects/${project.id}`, member.client)).status).toBe(404);
  expect((await request(`/api/projects/${directProject.id}`, member.client)).data.project.role).toBe("member");
  expect(await db`SELECT id FROM audit_events WHERE organization_id=${org} AND operation='membership.role.changed'`).toHaveLength(4);
});

test("concurrent self-demotion and removal retain one Organization Admin and confirm without private roster", async () => {
  const first = await signup("last-admin-one");
  const second = await signup("last-admin-two");
  const org = await organization(first.client, "last-admin-team");
  await joinOrganization(first.client, org, second.client, "admin");
  const demotions = await Promise.all([first, second].map(actor => request(`/api/organizations/${org}/members/${actor.userId}/role`, actor.client, { expectedRole: "admin", role: "member" })));
  expect(demotions.map(result => result.status).sort()).toEqual([200, 409]);
  expect(demotions.find(result => result.status === 200)!.data.self).toBe(true);
  expect(demotions.find(result => result.status === 200)!.data.items).toBeUndefined();
  const demoted = demotions[0]!.status === 200 ? first : second;
  const remaining = demotions[0]!.status === 200 ? second : first;
  expect((await request(`/api/organizations/${org}/members`, demoted.client)).status).toBe(403);
  expect((await request(`/api/organizations/${org}/members/${demoted.userId}/role`, remaining.client, { expectedRole: "member", role: "admin" })).status).toBe(200);
  const removals = await Promise.all([first, second].map(actor => request(`/api/organizations/${org}/members/${actor.userId}/remove`, actor.client, {})));
  expect(removals.map(result => result.status).sort()).toEqual([200, 409]);
  const removed = removals[0]!.status === 200 ? first : second;
  expect(removals.find(result => result.status === 200)!.data).toEqual({ ok: true, userId: removed.userId, removed: true, self: true });
  expect((await request(`/api/organizations/${org}/members`, removed.client)).status).toBe(404);
  expect((await request("/api/session", removed.client)).data.activeOrganizationId).toBeNull();
  expect(await db`SELECT id FROM organization_memberships WHERE organization_id=${org} AND role='admin'`).toHaveLength(1);
});

test("Organization removal blocks owners, cleans direct Projects atomically and preserves other tenant sessions", async () => {
  const actor = await signup("org-remove-admin");
  const member = await signup("org-remove-member");
  const org = await organization(actor.client, "org-remove-team");
  const other = await organization(member.client, "org-remove-other");
  const otherProject = (await createProject(member.client, other, "Other Tenant", "other-tenant")).data.project;
  await joinOrganization(actor.client, org, member.client);
  const owned = (await createProject(member.client, org, "Owned Until Transfer", "owned-until-transfer")).data.project;
  const actorProject = (await createProject(actor.client, org, "Direct Membership", "direct-membership")).data.project;
  await request(`/api/projects/${actorProject.id}/members`, actor.client, { userId: member.userId });
  const blocked = await request(`/api/organizations/${org}/members/${member.userId}/remove`, actor.client, {});
  expect(blocked.status).toBe(409);
  expect(blocked.data.ownedProjects).toEqual([{ id: owned.id, name: owned.name, slug: owned.slug, deletedAt: null }]);
  expect(await db`SELECT id FROM organization_memberships WHERE organization_id=${org} AND user_id=${member.userId}`).toHaveLength(1);
  await request(`/api/projects/${owned.id}/ownership`, actor.client, { userId: actor.userId, expectedOwnerId: member.userId });
  const sessionsBefore = await db`SELECT id::text FROM sessions WHERE user_id=${member.userId}`;
  expect((await request(`/api/organizations/${org}/members/${member.userId}/remove`, actor.client, {})).status).toBe(200);
  expect((await request(`/api/organizations/${org}/members/${member.userId}`, actor.client)).data.member).toBeNull();
  expect(await db`SELECT id FROM project_memberships WHERE organization_id=${org} AND user_id=${member.userId}`).toHaveLength(0);
  expect((await request(`/api/projects/${actorProject.id}`, actor.client)).data.project.revision).toBe(3);
  expect((await request(`/api/projects/${owned.id}`, actor.client)).data.project.revision).toBe(3);
  expect((await request(`/api/projects/${owned.id}`, member.client)).status).toBe(404);
  expect((await request(`/api/organizations/${org}/projects`, member.client)).status).toBe(403);
  expect((await request(`/api/organizations/${org}/members/${actor.userId}/remove`, member.client, {})).status).toBe(404);
  const state = (await request("/api/session", member.client)).data;
  expect(state.user.id).toBe(member.userId);
  expect(state.activeOrganizationId).toBeNull();
  expect(state.organizations.map((organization: { id: string }) => organization.id)).toEqual([other]);
  expect(await db`SELECT id::text FROM sessions WHERE user_id=${member.userId}`).toEqual(sessionsBefore);
  expect((await request(`/api/projects/${otherProject.id}`, member.client)).status).toBe(200);
  expect((await request("/api/organizations/select", member.client, { organizationId: other })).status).toBe(200);
});

test("Organization member audit failure rolls back roles, cleanup and Project revisions", async () => {
  const actor = await signup("org-rollback-admin");
  const member = await signup("org-rollback-member");
  const org = await organization(actor.client, "org-rollback-team");
  await joinOrganization(actor.client, org, member.client);
  const project = (await createProject(actor.client, org, "Organization Rollback", "organization-rollback")).data.project;
  await request(`/api/projects/${project.id}/members`, actor.client, { userId: member.userId });
  await db.unsafe(`CREATE FUNCTION ${schema}.reject_organization_audit() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN IF NEW.operation IN ('membership.role.changed','membership.removed') THEN RAISE EXCEPTION 'test rejection'; END IF; RETURN NEW; END $$`);
  await db.unsafe(`CREATE TRIGGER reject_organization_audit BEFORE INSERT ON audit_events FOR EACH ROW EXECUTE FUNCTION ${schema}.reject_organization_audit()`);
  try {
    expect((await request(`/api/organizations/${org}/members/${member.userId}/role`, actor.client, { expectedRole: "member", role: "admin" })).status).toBe(503);
    expect((await request(`/api/organizations/${org}/members/${member.userId}/remove`, actor.client, {})).status).toBe(503);
    expect((await request(`/api/organizations/${org}/members/${member.userId}`, actor.client)).data.member.role).toBe("member");
    expect((await request(`/api/projects/${project.id}`, actor.client)).data.project.revision).toBe(2);
    expect((await request(`/api/projects/${project.id}`, member.client)).data.project.role).toBe("member");
  } finally {
    await db.unsafe("DROP TRIGGER reject_organization_audit ON audit_events");
  }
});

test("Organization member recovery serializes with writes and freshly rechecks waiting actor authority", async () => {
  const actor = await signup("org-fresh-admin");
  const member = await signup("org-fresh-member");
  const org = await organization(actor.client, "org-fresh-team");
  await joinOrganization(actor.client, org, member.client);
  let releaseSession!: () => void;
  let sessionLocked!: () => void;
  const sessionAcquired = new Promise<void>(resolve => { sessionLocked = resolve; });
  const sessionRelease = new Promise<void>(resolve => { releaseSession = resolve; });
  const sessionHolder = db.begin(async tx => {
    await tx`SELECT id FROM sessions WHERE user_id=${actor.userId} FOR UPDATE`;
    sessionLocked();
    await sessionRelease;
  });
  await sessionAcquired;
  const changing = request(`/api/organizations/${org}/members/${member.userId}/role`, actor.client, { expectedRole: "member", role: "admin" });
  await new Promise(resolve => setTimeout(resolve, 100));
  const checking = request(`/api/organizations/${org}/members/${member.userId}`, actor.client);
  expect(await Promise.race([checking.then(() => "returned"), new Promise<string>(resolve => setTimeout(() => resolve("waiting"), 100))])).toBe("waiting");
  releaseSession();
  await sessionHolder;
  expect((await changing).status).toBe(200);
  expect((await checking).data.member.role).toBe("admin");
  let releaseOrganization!: () => void;
  let organizationLocked!: () => void;
  const organizationAcquired = new Promise<void>(resolve => { organizationLocked = resolve; });
  const organizationRelease = new Promise<void>(resolve => { releaseOrganization = resolve; });
  const organizationHolder = db.begin(async tx => {
    await tx`SELECT id FROM organizations WHERE id=${org} FOR UPDATE`;
    organizationLocked();
    await organizationRelease;
    await tx`UPDATE organization_memberships SET role='member' WHERE organization_id=${org} AND user_id=${actor.userId}`;
  });
  await organizationAcquired;
  const removing = request(`/api/organizations/${org}/members/${member.userId}/remove`, actor.client, {});
  await new Promise(resolve => setTimeout(resolve, 100));
  releaseOrganization();
  await organizationHolder;
  expect((await removing).status).toBe(403);
  expect((await request(`/api/organizations/${org}/members/${member.userId}`, member.client)).data.member.role).toBe("admin");
});

test("ownership transfer and Organization removal races cannot orphan a Project", async () => {
  const first = await signup("org-race-admin-one");
  const second = await signup("org-race-admin-two");
  const owner = await signup("org-race-owner");
  const recipient = await signup("org-race-recipient");
  const candidate = await signup("org-race-candidate");
  const org = await organization(first.client, "org-race-team");
  await joinOrganization(first.client, org, second.client, "admin");
  await joinOrganization(first.client, org, owner.client);
  await joinOrganization(first.client, org, recipient.client);
  await joinOrganization(first.client, org, candidate.client);
  const project = (await createProject(owner.client, org, "Owner Race", "owner-race")).data.project;
  const [removal, transfer] = await Promise.all([
    request(`/api/organizations/${org}/members/${owner.userId}/remove`, first.client, {}),
    request(`/api/projects/${project.id}/ownership`, second.client, { userId: recipient.userId, expectedOwnerId: owner.userId }),
  ]);
  expect(transfer.status).toBe(200);
  expect([200, 409]).toContain(removal.status);
  if (removal.status === 409) expect((await request(`/api/organizations/${org}/members/${owner.userId}/remove`, first.client, {})).status).toBe(200);
  expect((await request(`/api/projects/${project.id}`, first.client)).data.project.owner.id).toBe(recipient.userId);
  expect(await db`SELECT id FROM project_memberships WHERE project_id=${project.id} AND role='owner'`).toHaveLength(1);
  expect(await db`SELECT id FROM organization_memberships WHERE organization_id=${org} AND user_id=${owner.userId}`).toHaveLength(0);
  const another = (await createProject(first.client, org, "Recipient Race", "recipient-race")).data.project;
  const [candidateRemoval, candidateTransfer] = await Promise.all([
    request(`/api/organizations/${org}/members/${candidate.userId}/remove`, first.client, {}),
    request(`/api/projects/${another.id}/ownership`, second.client, { userId: candidate.userId, expectedOwnerId: first.userId }),
  ]);
  expect([[200, 404], [409, 200]]).toContainEqual([candidateRemoval.status, candidateTransfer.status]);
  expect(await db`SELECT id FROM project_memberships WHERE project_id=${another.id} AND role='owner'`).toHaveLength(1);
  expect((await request(`/api/projects/${another.id}`, first.client)).data.project.owner.id).toBe(candidateTransfer.status === 200 ? candidate.userId : first.userId);
});

test("Organization member collection searches all pages, filters roles and sorts name or joined stably", async () => {
  const actor = await signup("zz-org-page-admin");
  const org = await organization(actor.client, "org-page-team");
  await db.begin(async tx => {
    const users = await tx`INSERT INTO users(name,email,password_hash)
      SELECT 'Organization Page '||lpad(n::text,2,'0'),'organization-page-'||n||'@example.test',u.password_hash
      FROM generate_series(0,30) n CROSS JOIN users u WHERE u.id=${actor.userId} RETURNING id`;
    for (const user of users) await tx`INSERT INTO organization_memberships(organization_id,user_id,role) VALUES (${org},${user.id},'member')`;
    await tx`UPDATE organization_memberships SET created_at='2026-01-01' WHERE organization_id=${org}`;
  });
  const first = (await request(`/api/organizations/${org}/members`, actor.client)).data;
  const second = (await request(`/api/organizations/${org}/members?page=2`, actor.client)).data;
  expect(first.items).toHaveLength(25);
  expect(second.items).toHaveLength(7);
  expect(first.totalAll).toBe(32);
  expect(first.adminCount).toBe(1);
  expect(first.items[0].name).toBe("Organization Page 00");
  expect(second.items[0].name).toBe("Organization Page 25");
  expect(new Set([...first.items, ...second.items].map(person => person.userId)).size).toBe(32);
  const search = (await request(`/api/organizations/${org}/members?q=ORGANIZATION-PAGE-30@`, actor.client)).data;
  expect(search.total).toBe(1);
  expect(search.totalAll).toBe(32);
  expect(search.adminCount).toBe(1);
  expect(search.items[0].name).toBe("Organization Page 30");
  const admins = (await request(`/api/organizations/${org}/members?role=admin`, actor.client)).data;
  expect(admins.total).toBe(1);
  expect(admins.items[0].userId).toBe(actor.userId);
  expect((await request(`/api/organizations/${org}/members?role=member`, actor.client)).data.total).toBe(31);
  expect((await request(`/api/organizations/${org}/members?q=%25`, actor.client)).data.total).toBe(0);
  expect((await request(`/api/organizations/${org}/members?pageSize=50`, actor.client)).data.items).toHaveLength(32);
  expect((await request(`/api/organizations/${org}/members?pageSize=100`, actor.client)).data.items).toHaveLength(32);
  expect((await request(`/api/organizations/${org}/members?page=99`, actor.client)).data.page).toBe(2);
  const joined1 = (await request(`/api/organizations/${org}/members?sort=joined`, actor.client)).data.items;
  const joined2 = (await request(`/api/organizations/${org}/members?sort=joined`, actor.client)).data.items;
  expect(joined1.map((person: { userId: string }) => person.userId)).toEqual(joined2.map((person: { userId: string }) => person.userId));
  expect(joined1.map((person: { userId: string }) => person.userId)).toEqual(joined1.map((person: { userId: string }) => person.userId).sort().reverse());
  expect((await request(`/api/organizations/${org}/members?sort=unknown`, actor.client)).status).toBe(422);
  expect((await request(`/api/organizations/${org}/members?role=owner`, actor.client)).status).toBe(422);
  expect((await request(`/api/organizations/${org}/members?pageSize=10`, actor.client)).status).toBe(422);
});

test("owned Project removal review is bounded, searchable and counts all blockers", async () => {
  const actor = await signup("owned-page-admin");
  const owner = await signup("owned-page-owner");
  const outsider = await signup("owned-page-outsider");
  const org = await organization(actor.client, "owned-page-team");
  await joinOrganization(actor.client, org, owner.client);
  for (let n = 0; n < 31; n++) {
    expect((await createProject(owner.client, org, `Owned Page ${String(n).padStart(2, "0")}`, `owned-page-${n}`)).status).toBe(201);
  }
  const path = `/api/organizations/${org}/members/${owner.userId}`;
  const detail = (await request(path, actor.client)).data;
  expect(detail.ownedProjects).toHaveLength(25);
  expect(detail.ownedProjectCount).toBe(31);
  expect(detail.ownedProjectsTotal).toBe(31);
  expect(detail.member.ownedProjectCount).toBe(31);
  const blocked = await request(`${path}/remove`, actor.client, {});
  expect(blocked.status).toBe(409);
  expect(blocked.data.ownedProjects).toHaveLength(25);
  expect(blocked.data.ownedProjectsTotal).toBe(31);
  const second = (await request(`${path}/owned-projects?page=2`, actor.client)).data;
  expect(second.items).toHaveLength(6);
  expect(second.total).toBe(31);
  expect(second.items[0].name).toBe("Owned Page 25");
  const search = (await request(`${path}/owned-projects?q=OWNED-PAGE-30`, actor.client)).data;
  expect(search.total).toBe(1);
  expect(search.totalAll).toBe(31);
  expect(search.items[0].name).toBe("Owned Page 30");
  expect((await request(`${path}/owned-projects?q=%25`, actor.client)).data.total).toBe(0);
  expect((await request(`${path}/owned-projects?pageSize=100`, actor.client)).data.items).toHaveLength(31);
  expect((await request(`${path}/owned-projects?pageSize=10`, actor.client)).status).toBe(422);
  expect((await request(`${path}/owned-projects`, owner.client)).status).toBe(403);
  expect((await request(`${path}/owned-projects`, outsider.client)).status).toBe(404);
});

test("session recovery waits for self-membership mutations and reads fresh Organization context", async () => {
  const actor = await signup("session-recovery-admin");
  const otherAdmin = await signup("session-recovery-other");
  const org = await organization(actor.client, "session-recovery-team");
  const otherOrg = await organization(actor.client, "session-recovery-elsewhere");
  await joinOrganization(actor.client, org, otherAdmin.client, "admin");
  expect((await request("/api/organizations/select", actor.client, { organizationId: org })).status).toBe(200);
  async function sessionAfter(work: () => ReturnType<typeof request>) {
    let unlock!: () => void;
    let locked!: () => void;
    const acquired = new Promise<void>(resolve => { locked = resolve; });
    const release = new Promise<void>(resolve => { unlock = resolve; });
    const holder = db.begin(async tx => {
      await tx`SELECT id FROM sessions WHERE user_id=${actor.userId} FOR UPDATE`;
      locked();
      await release;
    });
    await acquired;
    const mutation = work();
    await new Promise(resolve => setTimeout(resolve, 100));
    const recovery = request("/api/session", actor.client);
    const early = await Promise.race([
      recovery.then(() => "returned"),
      new Promise<string>(resolve => setTimeout(() => resolve("waiting"), 100)),
    ]);
    unlock();
    await holder;
    expect(early).toBe("waiting");
    expect((await mutation).status).toBe(200);
    const result = await recovery;
    expect(result.status).toBe(200);
    return result.data;
  }
  const switched = await sessionAfter(() => request("/api/organizations/select", actor.client, { organizationId: otherOrg }));
  expect(switched.activeOrganizationId).toBe(otherOrg);
  expect((await request("/api/organizations/select", actor.client, { organizationId: org })).status).toBe(200);
  const demoted = await sessionAfter(() => request(`/api/organizations/${org}/members/${actor.userId}/role`, actor.client, { expectedRole: "admin", role: "member" }));
  expect(demoted.activeOrganizationId).toBe(org);
  expect(demoted.organizations.find((organization: { id: string }) => organization.id === org).role).toBe("member");
  expect((await request(`/api/organizations/${org}/members/${actor.userId}/role`, otherAdmin.client, { expectedRole: "member", role: "admin" })).status).toBe(200);
  const removed = await sessionAfter(() => request(`/api/organizations/${org}/members/${actor.userId}/remove`, actor.client, {}));
  expect(removed.user.id).toBe(actor.userId);
  expect(removed.activeOrganizationId).toBeNull();
  expect(removed.organizations.map((organization: { id: string }) => organization.id)).toEqual([otherOrg]);
});

test("session recovery rechecks expiry after waiting and signed-out recovery remains public", async () => {
  const actor = await signup("session-expiry-wait");
  let unlock!: () => void;
  let locked!: () => void;
  const acquired = new Promise<void>(resolve => { locked = resolve; });
  const release = new Promise<void>(resolve => { unlock = resolve; });
  const holder = db.begin(async tx => {
    await tx`SELECT id FROM sessions WHERE user_id=${actor.userId} FOR UPDATE`;
    locked();
    await release;
    await tx`UPDATE sessions SET expires_at=clock_timestamp()-interval '1 second' WHERE user_id=${actor.userId}`;
  });
  await acquired;
  const recovery = request("/api/session", actor.client);
  const early = await Promise.race([
    recovery.then(() => "returned"),
    new Promise<string>(resolve => setTimeout(() => resolve("waiting"), 100)),
  ]);
  unlock();
  await holder;
  expect(early).toBe("waiting");
  expect((await recovery).status).toBe(401);
  expect((await request("/api/session")).data).toEqual({ user: null, organizations: [], activeOrganizationId: null });
  expect((await request("/api/session", actor.client)).data.user).toBeNull();
});

test('portal session carries independent internal font pairs through Organization selection and signout', async () => {
  const actor = await signup('session-appearance');
  const first = await organization(actor.client, 'session-appearance-first'), second = await organization(actor.client, 'session-appearance-second');
  const changed = await request(`/api/organizations/${first}/appearance-operations/${crypto.randomUUID()}`, actor.client,
    { expectedRevision: 1, internal: { preset: 'confetti', fontPair: 'midnight-signal' }, publication: { preset: 'ossie-pop', fontPair: 'ossie-pop' } });
  expect(changed.status).toBe(200);
  const selected = await request('/api/organizations/select', actor.client, { organizationId: first });
  expect(selected.data.activeOrganizationId).toBe(first);
  expect(selected.data.organizations.find((row: { id: string }) => row.id === first)).toMatchObject({ internalTheme: 'confetti', internalFontPair: 'midnight-signal' });
  const refreshed = await request('/api/session', actor.client);
  expect(refreshed.data.organizations.find((row: { id: string }) => row.id === first)).toMatchObject({ internalTheme: 'confetti', internalFontPair: 'midnight-signal' });
  const switched = await request('/api/organizations/select', actor.client, { organizationId: second });
  expect(switched.data.activeOrganizationId).toBe(second);
  expect(switched.data.organizations.find((row: { id: string }) => row.id === second)).toMatchObject({ internalTheme: 'ossie-pop', internalFontPair: 'ossie-pop' });
  expect((await request('/api/auth/signout', actor.client, {})).status).toBe(200);
  expect((await request('/api/session', actor.client)).data).toMatchObject({ user: null, organizations: [], activeOrganizationId: null });
});
