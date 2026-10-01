import { afterAll, beforeAll, expect, test } from "bun:test";
import type { SQL } from "bun";
import { createHttpFixture } from "./http-test-fixture";

const fixture = createHttpFixture();
const { request, signup, organization, invite } = fixture;
let db: SQL;
beforeAll(async () => { await fixture.setup(); db = fixture.db; });
afterAll(fixture.teardown);

async function expiredWhileOrganizationLocked(
  userId: string,
  organizationId: string,
  work: () => ReturnType<typeof request>,
) {
  const auditBefore = await db`SELECT count(*)::int AS count FROM audit_events`;
  await db`UPDATE sessions SET expires_at=clock_timestamp()+interval '300 milliseconds' WHERE user_id=${userId}`;
  let unlock!: () => void;
  let locked!: () => void;
  const acquired = new Promise<void>(resolve => { locked = resolve; });
  const release = new Promise<void>(resolve => { unlock = resolve; });
  const holder = db.begin(async tx => {
    await tx`SELECT id FROM organizations WHERE id=${organizationId} FOR UPDATE`;
    locked();
    await release;
  });
  await acquired;
  const pending = work();
  const early = await Promise.race([
    pending.then(() => "returned"),
    new Promise<string>(resolve => setTimeout(() => resolve("waiting"), 50)),
  ]);
  await new Promise(resolve => setTimeout(resolve, 350));
  unlock();
  await holder;
  const result = await pending;
  expect(early).toBe("waiting");
  expect(result.status).toBe(401);
  expect(result.data).toEqual({ error: "Sign in to continue." });
  expect(await db`SELECT count(*)::int AS count FROM audit_events`).toEqual(auditBefore);
}

test("Organization selection rejects a session expired during its Organization lock wait", async () => {
  const actor = await signup("expiry-select-actor");
  const target = await organization(actor.client, "expiry-select-target");
  const prior = await organization(actor.client, "expiry-select-prior");
  await expiredWhileOrganizationLocked(actor.userId, target,
    () => request("/api/organizations/select", actor.client, { organizationId: target }));
  expect((await db`SELECT active_organization_id::text FROM sessions WHERE user_id=${actor.userId}`)[0].active_organization_id).toBe(prior);
});

test("invitation acceptance cannot consume a credential or join with an expired waiting session", async () => {
  const issuer = await signup("expiry-accept-issuer");
  const actor = await signup("expiry-accept-actor");
  const target = await organization(issuer.client, "expiry-accept-target");
  const prior = await organization(actor.client, "expiry-accept-prior");
  const issued = await invite(issuer.client, target);
  await expiredWhileOrganizationLocked(actor.userId, target,
    () => request(`/api/invitations/${issued.token}/accept`, actor.client, {}));
  expect((await db`SELECT accepted_at FROM invitations WHERE id=${issued.id}`)[0].accepted_at).toBeNull();
  expect(await db`SELECT id FROM organization_memberships WHERE organization_id=${target} AND user_id=${actor.userId}`).toHaveLength(0);
  expect((await db`SELECT active_organization_id::text FROM sessions WHERE user_id=${actor.userId}`)[0].active_organization_id).toBe(prior);
  expect((await request(`/api/invitations/${issued.token}`)).status).toBe(200);
});

test("Project settings writes reject sessions expired while waiting for Project Organization access", async () => {
  const actor = await signup("expiry-project-actor");
  const org = await organization(actor.client, "expiry-project-team");
  const created = await request(`/api/organizations/${org}/projects`, actor.client, { name: "Before Expiry", slug: "before-expiry" });
  expect(created.status).toBe(201);
  const project = created.data.project;
  await expiredWhileOrganizationLocked(actor.userId, org,
    () => request(`/api/projects/${project.id}/settings`, actor.client, { name: "Must Not Save", description: "", revision: 1 }));
  expect((await db`SELECT name,revision FROM projects WHERE id=${project.id}`)[0]).toMatchObject({ name: "Before Expiry", revision: 1 });
});

test("Organization role changes reject sessions expired while waiting for administration access", async () => {
  const actor = await signup("expiry-role-actor");
  const target = await signup("expiry-role-target");
  const org = await organization(actor.client, "expiry-role-team");
  await db`INSERT INTO organization_memberships(organization_id,user_id,role) VALUES (${org},${target.userId},'member')`;
  await expiredWhileOrganizationLocked(actor.userId, org,
    () => request(`/api/organizations/${org}/members/${target.userId}/role`, actor.client, { expectedRole: "member", role: "admin" }));
  expect((await db`SELECT role FROM organization_memberships WHERE organization_id=${org} AND user_id=${target.userId}`)[0].role).toBe("member");
});

test("Project creation rejects expired waiting sessions without an operation or owner row", async () => {
  const actor = await signup("expiry-create-actor");
  const org = await organization(actor.client, "expiry-create-team");
  const operationId = crypto.randomUUID();
  await expiredWhileOrganizationLocked(actor.userId, org,
    () => request(`/api/organizations/${org}/projects`, actor.client, { name: "Must Not Create", slug: "must-not-create", operationId }));
  expect(await db`SELECT id FROM projects WHERE organization_id=${org}`).toHaveLength(0);
  expect(await db`SELECT id FROM project_create_operations WHERE operation_id=${operationId}`).toHaveLength(0);
});

test("Project operation recovery with an expired waiting session returns no private Project", async () => {
  const actor = await signup("expiry-operation-actor");
  const org = await organization(actor.client, "expiry-operation-team");
  const operationId = crypto.randomUUID();
  expect((await request(`/api/organizations/${org}/projects`, actor.client, { name: "Private Identity", slug: "private-identity", operationId })).status).toBe(201);
  await expiredWhileOrganizationLocked(actor.userId, org,
    () => request(`/api/organizations/${org}/project-operations/${operationId}`, actor.client));
});
