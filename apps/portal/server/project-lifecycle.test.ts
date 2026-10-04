import { afterAll, beforeAll, expect, test } from "bun:test";
import type { SQL } from "bun";
import { createHttpFixture } from "./http-test-fixture";
import { purgeExpiredProjects } from "./project-maintenance";

const fixture = createHttpFixture();
const { schema, request, signup, organization } = fixture;
let db: SQL;
beforeAll(async () => { await fixture.setup(); db = fixture.db; });
afterAll(fixture.teardown);

async function createProject(client: { cookie: string }, org: string, name: string, slug: string, operationId?: string) {
  const created = await request(`/api/organizations/${org}/projects`, client, { name, slug, operationId });
  expect(created.status).toBe(201);
  return created.data.project;
}

test("Project lifecycle review is management-only, deletion blocks active routes and restore preserves ownership", async () => {
  const actor = await signup("lifecycle-admin");
  const owner = await signup("lifecycle-owner");
  const member = await signup("lifecycle-member");
  const outsider = await signup("lifecycle-outsider");
  const org = await organization(actor.client, "lifecycle-team");
  await db`INSERT INTO organization_memberships(organization_id,user_id,role) VALUES (${org},${owner.userId},'member'),(${org},${member.userId},'member')`;
  const operationId = crypto.randomUUID();
  const project = await createProject(owner.client, org, "Lifecycle Project", "lifecycle-project", operationId);
  expect((await request(`/api/projects/${project.id}/members`, owner.client, { userId: member.userId })).status).toBe(200);
  const statusPath = `/api/projects/${project.id}/lifecycle`;
  const response = await request(statusPath, owner.client);
  expect(response.status).toBe(200);
  const review = response.data;
  expect(review.state).toBe("active");
  expect(review.dependencies).toEqual({ memberships: 2, auditEvents: 2, creationOperations: 1, captureSessions: 0, draftHistory: 0, publications: 0, documents: 0, demos: 0, mediaAssets: 0, sharedLinks: 0, analyticsEvents: 0 });
  expect((await request(statusPath, member.client)).status).toBe(403);
  expect((await request(statusPath, outsider.client)).status).toBe(404);
  const deleted = await request(`/api/projects/${project.id}/delete`, owner.client, { revision: review.project.revision, confirmationName: project.name, dependencies: review.dependencies });
  expect(deleted.status).toBe(200);
  expect(deleted.data.state).toBe("deleted");
  expect(deleted.data.canRestore).toBe(true);
  expect(deleted.data.project.revision).toBe(3);
  expect(new Date(deleted.data.project.recoveryDeadline).valueOf() - new Date(deleted.data.project.deletedAt).valueOf()).toBe(30 * 24 * 60 * 60 * 1000);
  expect((await request(statusPath, member.client)).status).toBe(404);
  for (const client of [owner.client, actor.client, member.client]) {
    expect((await request(`/api/projects/${project.id}`, client)).status).toBe(404);
    expect((await request(`/api/projects/${project.id}/members`, client)).status).toBe(404);
  }
  expect((await request(`/api/projects/${project.id}/member-candidates`, owner.client)).status).toBe(404);
  expect((await request(`/api/projects/${project.id}/settings`, owner.client, { name: "No Rename", revision: 3 })).status).toBe(404);
  expect((await request(`/api/projects/${project.id}/members/${member.userId}/remove`, owner.client, {})).status).toBe(404);
  expect((await request(`/api/organizations/${org}/project-operations/${operationId}`, owner.client)).status).toBe(404);
  expect((await request(`/api/organizations/${org}/projects`, owner.client, { name: project.name, slug: project.slug, operationId })).status).toBe(404);
  expect((await request(`/api/organizations/${org}/projects`, owner.client)).data.totalAll).toBe(0);
  expect((await request(`/api/organizations/${org}/projects?status=deleted`, owner.client)).data.items[0].id).toBe(project.id);
  expect((await request(`/api/organizations/${org}/projects?status=deleted`, member.client)).data.totalAll).toBe(0);
  expect((await request(`/api/projects/${project.id}/restore`, member.client, { revision: 3 })).status).toBe(404);
  const restored = await request(`/api/projects/${project.id}/restore`, actor.client, { revision: 3 });
  expect(restored.status).toBe(200);
  expect(restored.data.state).toBe("active");
  expect(restored.data.project.deletedAt).toBeNull();
  expect(restored.data.project.recoveryDeadline).toBeNull();
  expect(restored.data.project.owner.id).toBe(owner.userId);
  expect((await request(`/api/projects/${project.id}`, member.client)).data.project.role).toBe("member");
  expect(await db`SELECT id FROM audit_events WHERE project_id=${project.id} AND operation IN ('project.deleted','project.restored')`).toHaveLength(2);
});


async function reviewedDelete(client: { cookie: string }, id: string) {
  const review = (await request(`/api/projects/${id}/lifecycle`, client)).data;
  return await request(`/api/projects/${id}/delete`, client, { revision: review.project.revision, confirmationName: review.project.name, dependencies: review.dependencies });
}

async function expireProject(id: string) {
  await db`UPDATE projects SET deleted_at=clock_timestamp()-interval '31 days',recovery_deadline=clock_timestamp()-interval '1 day' WHERE id=${id}`;
}

test("deletion rejects missing, stale dependency/name/revision reviews and retains identity uniqueness", async () => {
  const actor = await signup("lifecycle-review-admin");
  const member = await signup("lifecycle-review-member");
  const org = await organization(actor.client, "lifecycle-review-team");
  await db`INSERT INTO organization_memberships(organization_id,user_id,role) VALUES (${org},${member.userId},'member')`;
  const project = await createProject(actor.client, org, "Reviewed Name", "reviewed-name");
  const path = `/api/projects/${project.id}`;
  const review = (await request(`${path}/lifecycle`, actor.client)).data;
  expect((await request(`${path}/delete`, actor.client, { revision: 1, confirmationName: project.name })).status).toBe(422);
  const wrongName = await request(`${path}/delete`, actor.client, { revision: 1, confirmationName: `${project.name} `, dependencies: review.dependencies });
  expect(wrongName.status).toBe(422);
  expect(wrongName.data.fields.confirmationName).toBeString();
  expect((await request(`${path}/members`, actor.client, { userId: member.userId })).status).toBe(200);
  const stale = await request(`${path}/delete`, actor.client, { revision: 1, confirmationName: project.name, dependencies: review.dependencies });
  expect(stale.status).toBe(409);
  expect(stale.data.lifecycle.project.revision).toBe(2);
  const fresh = (await request(`${path}/lifecycle`, actor.client)).data;
  const staleCounts = await request(`${path}/delete`, actor.client, { revision: 2, confirmationName: project.name, dependencies: { ...fresh.dependencies, auditEvents: 1 } });
  expect(staleCounts.status).toBe(409);
  expect(staleCounts.data.lifecycle.dependencies.auditEvents).toBe(2);
  expect((await request(`${path}/settings`, actor.client, { revision: 2, name: "Current Name", description: "" })).status).toBe(200);
  const renamed = (await request(`${path}/lifecycle`, actor.client)).data;
  expect((await request(`${path}/delete`, actor.client, { revision: 3, confirmationName: project.name, dependencies: renamed.dependencies })).status).toBe(422);
  expect((await reviewedDelete(actor.client, project.id)).status).toBe(200);
  expect((await request(`/api/organizations/${org}/projects`, actor.client, { name: "current name", slug: "different-slug" })).status).toBe(409);
  expect((await request(`/api/organizations/${org}/projects`, actor.client, { name: "Different Name", slug: project.slug })).status).toBe(409);
});

test("deleted Project Owners still block Organization removal and management review identifies deletion", async () => {
  const admin = await signup("lifecycle-owned-admin");
  const owner = await signup("lifecycle-owned-owner");
  const org = await organization(admin.client, "lifecycle-owned-team");
  await db`INSERT INTO organization_memberships(organization_id,user_id,role) VALUES (${org},${owner.userId},'member')`;
  const project = await createProject(owner.client, org, "Deleted Ownership", "deleted-ownership");
  const deleted = await reviewedDelete(owner.client, project.id);
  const blocked = await request(`/api/organizations/${org}/members/${owner.userId}/remove`, admin.client, {});
  expect(blocked.status).toBe(409);
  expect(blocked.data.ownedProjectCount).toBe(1);
  expect(blocked.data.ownedProjects[0].deletedAt).toBe(deleted.data.project.deletedAt);
  expect((await request(`/api/organizations/${org}/members/${owner.userId}/owned-projects`, admin.client)).data.items[0].deletedAt).toBe(deleted.data.project.deletedAt);
  expect((await request(`/api/projects/${project.id}/ownership`, admin.client, { userId: admin.userId, expectedOwnerId: owner.userId })).status).toBe(404);
});

test("lifecycle audit failures roll back deletion and restore without partial identity or membership changes", async () => {
  const actor = await signup("lifecycle-audit-admin");
  const org = await organization(actor.client, "lifecycle-audit-team");
  const project = await createProject(actor.client, org, "Lifecycle Audit", "lifecycle-audit");
  await db.unsafe(`CREATE FUNCTION ${schema}.reject_lifecycle_audit() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN IF NEW.operation IN ('project.deleted','project.restored') THEN RAISE EXCEPTION 'test rejection'; END IF; RETURN NEW; END $$`);
  const trigger = `CREATE TRIGGER reject_lifecycle_audit BEFORE INSERT ON audit_events FOR EACH ROW EXECUTE FUNCTION ${schema}.reject_lifecycle_audit()`;
  await db.unsafe(trigger);
  try {
    expect((await reviewedDelete(actor.client, project.id)).status).toBe(503);
    const active = (await request(`/api/projects/${project.id}/lifecycle`, actor.client)).data;
    expect(active.state).toBe("active");
    expect(active.project.revision).toBe(1);
    await db.unsafe("DROP TRIGGER reject_lifecycle_audit ON audit_events");
    const deleted = await reviewedDelete(actor.client, project.id);
    expect(deleted.status).toBe(200);
    await db.unsafe(trigger);
    expect((await request(`/api/projects/${project.id}/restore`, actor.client, { revision: 2 })).status).toBe(503);
    const unchanged = (await request(`/api/projects/${project.id}/lifecycle`, actor.client)).data;
    expect(unchanged.state).toBe("deleted");
    expect(unchanged.project.recoveryDeadline).toBe(deleted.data.project.recoveryDeadline);
    expect(unchanged.project.revision).toBe(2);
    expect(unchanged.dependencies.memberships).toBe(1);
    expect(unchanged.dependencies.auditEvents).toBe(2);
  } finally {
    await db.unsafe("DROP TRIGGER reject_lifecycle_audit ON audit_events");
  }
});

test("concurrent deletion/restore proposals and ownership changes preserve fresh authority", async () => {
  const actor = await signup("lifecycle-race-admin");
  const second = await signup("lifecycle-race-second");
  const owner = await signup("lifecycle-race-owner");
  const org = await organization(actor.client, "lifecycle-race-team");
  await db`INSERT INTO organization_memberships(organization_id,user_id,role) VALUES (${org},${second.userId},'admin'),(${org},${owner.userId},'member')`;
  const project = await createProject(actor.client, org, "Lifecycle Race", "lifecycle-race");
  const review = (await request(`/api/projects/${project.id}/lifecycle`, actor.client)).data;
  const payload = { revision: 1, confirmationName: project.name, dependencies: review.dependencies };
  const deletions = await Promise.all([actor, second].map(user => request(`/api/projects/${project.id}/delete`, user.client, payload)));
  expect(deletions.map(result => result.status).sort()).toEqual([200, 409]);
  const restorations = await Promise.all([actor, second].map(user => request(`/api/projects/${project.id}/restore`, user.client, { revision: 2 })));
  expect(restorations.map(result => result.status).sort()).toEqual([200, 409]);
  const next = (await request(`/api/projects/${project.id}/lifecycle`, actor.client)).data;
  const [deleting, transferring] = await Promise.all([
    request(`/api/projects/${project.id}/delete`, actor.client, { revision: 3, confirmationName: project.name, dependencies: next.dependencies }),
    request(`/api/projects/${project.id}/ownership`, second.client, { userId: owner.userId, expectedOwnerId: actor.userId }),
  ]);
  expect([[200, 404], [409, 200]]).toContainEqual([deleting.status, transferring.status]);
  expect(await db`SELECT id FROM project_memberships WHERE project_id=${project.id} AND role='owner'`).toHaveLength(1);
  if (transferring.status === 200) {
    const ownerReview = (await request(`/api/projects/${project.id}/lifecycle`, owner.client)).data;
    expect(ownerReview.project.owner.id).toBe(owner.userId);
  }
});

async function whileLocked(lock: (tx: import("bun").TransactionSQL) => Promise<unknown>, work: () => ReturnType<typeof request>, waitMs = 100) {
  let unlock!: () => void;
  let locked!: () => void;
  const acquired = new Promise<void>(resolve => { locked = resolve; });
  const release = new Promise<void>(resolve => { unlock = resolve; });
  const holder = db.begin(async tx => { await lock(tx); locked(); await release; });
  await acquired;
  const pending = work();
  await new Promise(resolve => setTimeout(resolve, waitMs));
  unlock();
  await holder;
  return pending;
}

test("restore uses the deadline after lock waits and lifecycle rechecks sessions after the final Project lock", async () => {
  const actor = await signup("lifecycle-deadline-admin");
  const org = await organization(actor.client, "lifecycle-deadline-team");
  const project = await createProject(actor.client, org, "Lifecycle Deadline", "lifecycle-deadline");
  expect((await reviewedDelete(actor.client, project.id)).status).toBe(200);
  const deadline = await whileLocked(async tx => {
    await tx`SELECT id FROM organizations WHERE id=${org} FOR UPDATE`;
    await tx`UPDATE projects SET deleted_at=clock_timestamp()-interval '1 day',recovery_deadline=clock_timestamp()+interval '200 milliseconds' WHERE id=${project.id}`;
  }, () => request(`/api/projects/${project.id}/restore`, actor.client, { revision: 2 }), 300);
  expect(deadline.status).toBe(409);
  expect(deadline.data.lifecycle.canRestore).toBe(false);
  expect((await request(`/api/projects/${project.id}/lifecycle`, actor.client)).data.state).toBe("deleted");
  await db`UPDATE sessions SET expires_at=clock_timestamp()+interval '200 milliseconds' WHERE user_id=${actor.userId}`;
  const expired = await whileLocked(tx => tx`SELECT id FROM projects WHERE id=${project.id} FOR UPDATE`,
    () => request(`/api/projects/${project.id}/lifecycle`, actor.client), 300);
  expect(expired.status).toBe(401);
  expect(expired.data.project).toBeUndefined();
});

test("lifecycle status and Project collection recovery wait for queued actor deletion", async () => {
  const actor = await signup("lifecycle-recovery-admin");
  const org = await organization(actor.client, "lifecycle-recovery-team");
  const project = await createProject(actor.client, org, "Lifecycle Recovery", "lifecycle-recovery");
  const review = (await request(`/api/projects/${project.id}/lifecycle`, actor.client)).data;
  let status!: ReturnType<typeof request>;
  let collection!: ReturnType<typeof request>;
  const result = await whileLocked(tx => tx`SELECT id FROM sessions WHERE user_id=${actor.userId} FOR UPDATE`, () => {
    const deletion = request(`/api/projects/${project.id}/delete`, actor.client, { revision: 1, confirmationName: project.name, dependencies: review.dependencies });
    setTimeout(() => { status = request(`/api/projects/${project.id}/lifecycle`, actor.client); collection = request(`/api/organizations/${org}/projects`, actor.client); }, 50);
    return deletion;
  }, 150);
  expect(result.status).toBe(200);
  expect((await status).data.state).toBe("deleted");
  expect((await collection).data.totalAll).toBe(0);
});

test("deleted Project discovery counts/searches all pages and reveals only managed identities", async () => {
  const actor = await signup("lifecycle-page-admin");
  const owner = await signup("lifecycle-page-owner");
  const member = await signup("lifecycle-page-member");
  const org = await organization(actor.client, "lifecycle-page-team");
  await db`INSERT INTO organization_memberships(organization_id,user_id,role) VALUES (${org},${owner.userId},'member'),(${org},${member.userId},'member')`;
  for (let n = 0; n < 31; n++) {
    const project = await createProject(owner.client, org, `Deleted Page ${String(n).padStart(2, "0")}`, `deleted-page-${n}`);
    expect((await reviewedDelete(owner.client, project.id)).status).toBe(200);
  }
  await createProject(actor.client, org, "Another Owner", "another-owner");
  const base = `/api/organizations/${org}/projects?status=deleted&sort=name`;
  const first = (await request(base, actor.client)).data;
  const second = (await request(`${base}&page=2`, actor.client)).data;
  expect(first.items).toHaveLength(25);
  expect(second.items).toHaveLength(6);
  expect(first.totalAll).toBe(31);
  expect(second.items[0].name).toBe("Deleted Page 25");
  expect((await request(`${base}&q=DELETED%20PAGE%2030`, owner.client)).data.total).toBe(1);
  expect((await request(`${base}&q=%25`, actor.client)).data.total).toBe(0);
  expect((await request(`${base}&pageSize=50`, owner.client)).data.items).toHaveLength(31);
  expect((await request(base, member.client)).data.totalAll).toBe(0);
  expect((await request(`/api/organizations/${org}/projects`, actor.client)).data.totalAll).toBe(1);
  expect((await request(`/api/organizations/${org}/projects?status=archived`, actor.client)).status).toBe(422);
});

test("expired Project purge is bounded and clears retained operation proposal before rejecting late retries", async () => {
  // Earlier deadline tests intentionally leave an expired Project in this suite.
  await purgeExpiredProjects(db);
  const actor = await signup("lifecycle-purge-admin");
  const org = await organization(actor.client, "lifecycle-purge-team");
  const operations: string[] = [];
  for (let n = 0; n < 27; n++) {
    const operationId = crypto.randomUUID();
    operations.push(operationId);
    const project = await createProject(actor.client, org, `Purge Page ${n}`, `purge-page-${n}`, operationId);
    expect((await reviewedDelete(actor.client, project.id)).status).toBe(200);
    await expireProject(project.id);
  }
  expect(await purgeExpiredProjects(db)).toEqual({ purged: 25, failed: 0 });
  expect(await db`SELECT id FROM projects WHERE organization_id=${org}`).toHaveLength(2);
  expect(await db`SELECT id FROM project_memberships WHERE organization_id=${org}`).toHaveLength(2);
  expect(await db`SELECT id FROM project_create_operations WHERE project_id IS NULL AND proposal IS NULL`).toHaveLength(25);
  expect(await purgeExpiredProjects(db)).toEqual({ purged: 2, failed: 0 });
  expect(await db`SELECT id FROM projects WHERE organization_id=${org}`).toHaveLength(0);
  expect(await db`SELECT id FROM project_memberships WHERE organization_id=${org}`).toHaveLength(0);
  expect(await db`SELECT id FROM audit_events WHERE organization_id=${org} AND operation LIKE 'project.%'`).toHaveLength(0);
  const tombstones = await db`SELECT project_id,proposal FROM project_create_operations WHERE actor_id=${actor.userId}`;
  expect(tombstones).toHaveLength(27);
  expect(tombstones.every((row: { project_id: string | null; proposal: unknown }) => row.project_id === null && row.proposal === null)).toBe(true);
  const late = await request(`/api/organizations/${org}/projects`, actor.client, { name: "Purge Page 0", slug: "purge-page-0", operationId: operations[0] });
  expect(late.status).toBe(410);
  expect(late.data.project).toBeUndefined();
  expect((await request(`/api/organizations/${org}/project-operations/${operations[0]}`, actor.client)).status).toBe(410);
  expect(await db`SELECT id FROM projects WHERE organization_id=${org}`).toHaveLength(0);
  expect(await db`SELECT id FROM audit_events WHERE organization_id=${org} AND operation LIKE 'project.%'`).toHaveLength(0);
  expect((await request("/api/session", actor.client)).data.user.id).toBe(actor.userId);
  await createProject(actor.client, org, "Purge Page 0", "purge-page-0", crypto.randomUUID());
});

test("purge fails safely on unhandled future references and rolls back known children and operation tombstone", async () => {
  const actor = await signup("lifecycle-fk-admin");
  const org = await organization(actor.client, "lifecycle-fk-team");
  const operationId = crypto.randomUUID();
  const project = await createProject(actor.client, org, "FK Protection", "fk-protection", operationId);
  expect((await reviewedDelete(actor.client, project.id)).status).toBe(200);
  await expireProject(project.id);
  await db.unsafe("CREATE TABLE future_project_reference(project_id ulid NOT NULL REFERENCES projects(id))");
  await db`INSERT INTO future_project_reference(project_id) VALUES (${project.id})`;
  try {
    const before = (await request(`/api/projects/${project.id}/lifecycle`, actor.client)).data;
    expect(await purgeExpiredProjects(db, 1)).toEqual({ purged: 0, failed: 1 });
    const after = (await request(`/api/projects/${project.id}/lifecycle`, actor.client)).data;
    expect(after.dependencies).toEqual(before.dependencies);
    expect(after.project.revision).toBe(before.project.revision);
    expect((await db`SELECT project_id::text,proposal FROM project_create_operations WHERE operation_id=${operationId}`)[0].project_id).toBe(project.id);
    expect(after.canRestore).toBe(false);
  } finally {
    await db.unsafe("DROP TABLE future_project_reference");
  }
  expect(await purgeExpiredProjects(db, 1)).toEqual({ purged: 1, failed: 0 });
  expect((await request(`/api/projects/${project.id}/lifecycle`, actor.client)).status).toBe(404);
});

test("purge waits for lifecycle locks and rechecks whether a Project is still due", async () => {
  const actor = await signup("lifecycle-purge-wait-admin");
  const org = await organization(actor.client, "lifecycle-purge-wait-team");
  const project = await createProject(actor.client, org, "Purge Deadline Wait", "purge-deadline-wait");
  expect((await reviewedDelete(actor.client, project.id)).status).toBe(200);
  await expireProject(project.id);
  let unlock!: () => void;
  let locked!: () => void;
  const acquired = new Promise<void>(resolve => { locked = resolve; });
  const release = new Promise<void>(resolve => { unlock = resolve; });
  const holder = db.begin(async tx => {
    await tx`SELECT id FROM organizations WHERE id=${org} FOR UPDATE`;
    await tx`UPDATE projects SET recovery_deadline=clock_timestamp()+interval '1 day' WHERE id=${project.id}`;
    locked();
    await release;
  });
  await acquired;
  // The scan sees the earlier committed expired deadline, then waits for the
  // lifecycle lock; its eventual purge must use the current committed deadline.
  const purge = purgeExpiredProjects(db, 1);
  await new Promise(resolve => setTimeout(resolve, 100));
  unlock();
  await holder;
  expect(await purge).toEqual({ purged: 0, failed: 0 });
  expect((await request(`/api/projects/${project.id}/lifecycle`, actor.client)).data.canRestore).toBe(true);
});
