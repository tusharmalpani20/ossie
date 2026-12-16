import { afterAll, beforeAll, expect, test } from "bun:test";
import { readdir } from "node:fs/promises";
import { migrate } from "./database";
import { createHttpFixture } from "./http-test-fixture";

const fixture = createHttpFixture();
const { signup, request, organization } = fixture;
beforeAll(async () => { await fixture.setup(); });
afterAll(fixture.teardown);

async function setup(prefix: string) {
  const orgAdmin = await signup(prefix + "-org");
  const org = await organization(orgAdmin.client, prefix);
  const user = async (name: string) => {
    const person = await signup(prefix + "-" + name);
    await fixture.db`INSERT INTO organization_memberships(organization_id,user_id,role) VALUES (${org},${person.userId},'member')`;
    return person;
  };
  const owner = await user("owner"), manager = await user("manager");
  const create = async (slug: string) => {
    const created = await request(`/api/organizations/${org}/projects`, owner.client, { name: slug, slug });
    expect(created.status).toBe(201);
    return "/api/projects/" + created.data.project.id;
  };
  const path = await create(prefix);
  return { orgAdmin, org, owner, manager, path, user, create };
}

test("Project Admin can manage ordinary members and settings only in the assigned Project", async () => {
  const { orgAdmin, owner, manager, org, path, user, create } = await setup("scoped-admin");
  const peer = await user("peer"), member = await user("member");
  const add = path + "/members";
  const another = await create("another");
  expect((await request(add, owner.client, { userId: manager.userId, role: "owner" })).status).toBe(422);
  expect((await request(add, owner.client, { userId: manager.userId, role: "admin" })).status).toBe(200);
  expect((await request(add, orgAdmin.client, { userId: peer.userId, role: "admin" })).status).toBe(200);
  expect((await request(another, manager.client)).status).toBe(404);
  await request(another + "/members", owner.client, { userId: manager.userId });
  expect((await request(another, manager.client)).data.project.role).toBe("member");
  expect((await request(another + "/members", manager.client, { userId: member.userId })).status).toBe(403);
  const list = await request(`/api/organizations/${org}/projects?role=project_admin`, manager.client);
  expect(list.data.items).toHaveLength(1);
  expect(list.data.items[0].role).toBe("project_admin");
  expect((await request(path + "/member-candidates", manager.client)).status).toBe(200);
  expect((await request(path + "/member-candidates?kind=transfer", manager.client)).status).toBe(403);
  expect((await request(add, manager.client, { userId: member.userId, role: "admin" })).status).toBe(403);
  expect((await request(add, manager.client, { userId: member.userId })).status).toBe(200);
  expect((await request(add + "/" + member.userId + "/role", manager.client, { expectedRole: "member", role: "admin" })).status).toBe(403);
  expect((await request(add + "/" + peer.userId + "/role", manager.client, { expectedRole: "admin", role: "member" })).status).toBe(403);
  for (const target of [peer, manager, owner]) {
    expect((await request(add + "/" + target.userId + "/remove", manager.client, {})).status).toBe(403);
  }
  expect((await request(add + "/" + member.userId + "/remove", manager.client, {})).status).toBe(200);
  const { project } = (await request(path, manager.client)).data;
  const updated = await request(path + "/settings", manager.client, { revision: project.revision, name: "Renamed", description: "Changed" });
  expect(updated.data.project).toMatchObject({ name: "Renamed", description: "Changed", role: "project_admin" });
  const { dependencies } = (await request(path + "/lifecycle", owner.client)).data;
  const current = updated.data.project.revision;
  expect((await request(path + "/slug", manager.client, { revision: current, confirmation: true, slug: "another-slug" })).status).toBe(403);
  expect((await request(path + "/ownership", manager.client, { expectedOwnerId: owner.userId, userId: peer.userId })).status).toBe(403);
  expect((await request(path + "/lifecycle", manager.client)).status).toBe(403);
  const proposal = { revision: current, dependencies, confirmationName: "Renamed" };
  expect((await request(path + "/delete", manager.client, proposal)).status).toBe(403);
  expect((await request(path + "/delete", owner.client, proposal)).status).toBe(200);
  expect((await request(path + "/restore", manager.client, {revision: current + 1})).status).toBe(404);
  expect((await request(path + "/restore", owner.client, {revision: current + 1})).status).toBe(200);
  expect((await request(path, manager.client)).data.project.role).toBe("project_admin");
});

test("concurrent role changes apply once, respect ownership and revoke management immediately", async () => {
  const { orgAdmin, owner, manager, path, org } = await setup("role-review");
  const added = await request(path + "/members", owner.client, { userId: manager.userId });
  const projectId = added.data.project.id;
  const target = path + "/members/" + manager.userId;
  const promotion = { expectedRole: "member", role: "admin" };
  expect((await request(target + "/role", manager.client, promotion)).status).toBe(403);
  expect((await request(target + "/role", owner.client, { role: "admin" })).status).toBe(422);
  expect((await request(target + "/role", owner.client, { ...promotion, role: "owner" })).status).toBe(422);
  expect((await request(path + "/members/" + owner.userId + "/role", orgAdmin.client, promotion)).status).toBe(409);
  const results = await Promise.all([owner, orgAdmin].map(actor => request(target + "/role", actor.client, promotion)));
  expect(results.map(r => r.status).sort()).toEqual([200,409]);
  expect((await request(target, owner.client)).data.member).toMatchObject({role:"admin", organizationRole:"member"});
  expect((await request(target + "/remove", owner.client, {expectedRole:"member"})).status).toBe(409);
  const audit = await fixture.db`SELECT summary FROM audit_events WHERE project_id=${projectId} AND operation='project.member.role.changed'`;
  expect(audit).toHaveLength(1);
  expect(audit[0].summary).toMatchObject({userId: manager.userId, previousRole:"member", role:"admin"});
  expect((await request(target + "/role", orgAdmin.client, { expectedRole:"admin", role:"member" })).status).toBe(200);
  expect((await request(path + "/member-candidates", manager.client)).status).toBe(403);
  expect((await request(target + "/role", owner.client, promotion)).status).toBe(200);
  expect((await request(path + "/ownership", owner.client, { userId: manager.userId, expectedOwnerId: owner.userId })).status).toBe(200);
  expect((await request(path, manager.client)).data.project.role).toBe("owner");
  expect((await request(path, owner.client)).data.project.role).toBe("member");
  expect((await request(path + "/members/" + owner.userId + "/role", manager.client, promotion)).status).toBe(200);
  expect((await request(`/api/organizations/${org}/members/${owner.userId}/remove`, orgAdmin.client, {})).status).toBe(200);
  expect((await request(path, owner.client)).status).toBe(404);
});

test("upgrading preserves existing memberships, ownership and the single owner constraint", async () => {
  const files = await readdir(new URL("./migrations/", import.meta.url));
  const migrationFiles = files.filter(file => file.endsWith(".sql") && file < "078-").sort();
  const previous = createHttpFixture(undefined, { migrationFiles });
  try {
    await previous.setup();
    const actor = await previous.signup("existing-owner");
    const member = await previous.signup("existing-member");
    const org = await previous.organization(actor.client, "existing-org");
    const db = previous.db;
    await db`INSERT INTO organization_memberships(organization_id,user_id,role) VALUES (${org},${member.userId},'member')`;
    const created = await previous.request(`/api/organizations/${org}/projects`, actor.client, { name: "Existing", slug: "existing" });
    const id = created.data.project.id;
    await db`INSERT INTO project_memberships(project_id,organization_id,user_id,role) VALUES (${id},${org},${member.userId},'member')`;
    const roster = () => db`SELECT id::text, user_id::text, role, created_at FROM project_memberships ORDER BY id`;
    const before = await roster();
    expect(before).toHaveLength(2);
    await migrate(db);
    expect(await roster()).toEqual(before);
    await db`UPDATE project_memberships SET role='admin' WHERE user_id=${member.userId}`;
    expect((await previous.request(`/api/projects/${id}`, member.client)).data.project.role).toBe("project_admin");
    await expect(db`UPDATE project_memberships SET role='owner' WHERE user_id=${member.userId}`).rejects.toMatchObject({ errno: "23505" });
    await expect(db`UPDATE project_memberships SET role='admin' WHERE user_id=${actor.userId}`).rejects.toMatchObject({ errno: "23514" });
  } finally {
    await previous.teardown();
  }
});
