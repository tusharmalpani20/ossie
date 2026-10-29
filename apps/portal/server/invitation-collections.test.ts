import { afterAll, beforeAll, expect, test } from "bun:test";
import type { SQL } from "bun";
import { createHttpFixture } from "./http-test-fixture";

const fixture = createHttpFixture();
const { schema, request, signup, organization, invite } = fixture;
let db: SQL;
beforeAll(async () => { await fixture.setup(); db = fixture.db; });
afterAll(fixture.teardown);

test("same-second invitation references identify independent credentials through revoke and expiry", async () => {
  const actor = await signup("invitation-reference-admin");
  const org = await organization(actor.client, "invitation-reference-team");
  const first = await invite(actor.client, org);
  const second = await invite(actor.client, org);
  const base = `/api/organizations/${org}/invitations`;
  await db`UPDATE invitations SET created_at=date_trunc('second',now()) WHERE id IN (${first.id},${second.id})`;
  const list = (await request(base, actor.client)).data;
  expect(list.invitations).toHaveLength(2);
  expect(new Set(list.invitations.map((row: { id: string }) => row.id)).size).toBe(2);
  expect(list.invitations[0].createdAt).toBe(list.invitations[1].createdAt);
  for (const issued of [first, second]) {
    expect(issued.id).toMatch(/^[0-9A-HJKMNP-TV-Z]{26}$/);
    expect(issued.id).not.toBe(issued.token);
    expect(JSON.stringify(list)).not.toContain(issued.token);
    expect((await request(`/api/invitations/${issued.id}`)).status).toBe(404);
  }
  expect((await request(`${base}/${first.id}/revoke`, actor.client, {})).status).toBe(200);
  expect((await request(`${base}/${first.id}`, actor.client)).data.invitation).toMatchObject({ id: first.id, status: "revoked" });
  expect((await request(`/api/invitations/${first.token}`)).status).toBe(404);
  expect((await request(`/api/invitations/${second.token}`)).status).toBe(200);
  await db`UPDATE invitations SET expires_at=now()-interval '1 second' WHERE id=${second.id}`;
  expect((await request(`${base}?status=expired`, actor.client)).data.invitations[0]).toMatchObject({ id: second.id, status: "expired" });
  expect((await request(`/api/invitations/${second.token}`)).status).toBe(404);
});

test("invitation collections search full pages, filter roles/status and sort ties deterministically", async () => {
  const actor = await signup("invitation-page-admin");
  const second = await signup("invitation-page-second");
  const member = await signup("invitation-page-member");
  const outsider = await signup("invitation-page-outsider");
  const org = await organization(actor.client, "invitation-page-team");
  await db`INSERT INTO organization_memberships(organization_id,user_id,role) VALUES (${org},${second.userId},'admin'),(${org},${member.userId},'member')`;
  const ids: string[] = [];
  for (let n = 0; n < 32; n++) {
    const issued = await invite(n === 31 ? second.client : actor.client, org, n % 2 ? "admin" : "member");
    ids.push(issued.id);
    await db`UPDATE invitations SET created_at='2026-01-01',
      accepted_at=CASE WHEN ${n % 4} IN (1,3) THEN now() ELSE NULL END,
      revoked_at=CASE WHEN ${n % 4}=3 THEN now() ELSE NULL END,
      expires_at=CASE WHEN ${n % 4}=2 THEN now()-interval '1 day' ELSE now()+interval '1 day' END WHERE id=${issued.id}`;
  }
  const base = `/api/organizations/${org}/invitations`;
  const first = (await request(base, actor.client)).data;
  const secondPage = (await request(`${base}?page=2`, actor.client)).data;
  expect(first.invitations).toHaveLength(25);
  expect(secondPage.invitations).toHaveLength(7);
  expect(first.total).toBe(32);
  expect(first.totalAll).toBe(32);
  expect([...first.invitations, ...secondPage.invitations].map(row => row.id)).toEqual([...ids].sort().reverse());
  expect((await request(`${base}?sort=oldest&pageSize=50`, actor.client)).data.invitations.map((row: { id: string }) => row.id)).toEqual([...ids].sort());
  expect((await request(`${base}?pageSize=100`, actor.client)).data.invitations).toHaveLength(32);
  expect((await request(`${base}?page=99`, actor.client)).data.page).toBe(2);
  for (const status of ["ready", "used", "expired", "revoked"]) {
    const filtered = (await request(`${base}?status=${status}`, actor.client)).data;
    expect(filtered.total).toBe(8);
    expect(filtered.totalAll).toBe(32);
    expect(filtered.invitations.every((row: { status: string }) => row.status === status)).toBe(true);
  }
  expect((await request(`${base}?role=admin`, actor.client)).data.total).toBe(16);
  expect((await request(`${base}?role=member&status=ready`, actor.client)).data.total).toBe(8);
  const searched = (await request(`${base}?q=INVITATION-PAGE-SECOND@`, actor.client)).data;
  expect(searched.total).toBe(1);
  expect(searched.invitations[0].creator).toEqual({ id: second.userId, name: "invitation-page-second", email: "invitation-page-second@example.test" });
  expect((await request(`${base}?q=${ids[0]}`, actor.client)).data.total).toBe(1);
  expect((await request(`${base}?q=%25`, actor.client)).data.total).toBe(0);
  expect((await request(`${base}?q=_`, actor.client)).data.total).toBe(0);
  expect((await request(`${base}?q=missing&page=99`, actor.client)).data.page).toBe(1);
  expect((await request(`${base}?pageSize=10`, actor.client)).status).toBe(422);
  expect((await request(`${base}?sort=name`, actor.client)).status).toBe(422);
  expect((await request(`${base}?status=unknown`, actor.client)).status).toBe(422);
  expect((await request(base, member.client)).status).toBe(403);
  expect((await request(base, outsider.client)).status).toBe(403);
  expect((await request(`${base}/${ids[0]}`, actor.client)).data.invitation.id).toBe(ids[0]);
  expect((await request(`${base}/${ids[0]}`, outsider.client)).status).toBe(403);
  const otherOrg = await organization(actor.client, "invitation-page-other");
  expect((await request(`/api/organizations/${otherOrg}/invitations/${ids[0]}`, actor.client)).data.invitation).toBeNull();
});

test("invitation creation operations are actor-scoped, durable and never replay raw credentials", async () => {
  const actor = await signup("invitation-operation-admin");
  const second = await signup("invitation-operation-second");
  const org = await organization(actor.client, "invitation-operation-team");
  const other = await organization(actor.client, "invitation-operation-other");
  await db`INSERT INTO organization_memberships(organization_id,user_id,role) VALUES (${org},${second.userId},'admin')`;
  const base = `/api/organizations/${org}/invitations`;
  const operationId = crypto.randomUUID();
  const first = await request(base, actor.client, { role: "member", operationId });
  expect(first.status).toBe(201);
  expect(first.data.url).toBeString();
  const token = new URL(first.data.url).pathname.split("/")[2]!;
  const replay = await request(base, actor.client, { role: "member", operationId });
  expect(replay.status).toBe(200);
  expect(replay.data.url).toBeNull();
  expect(replay.data.recovered).toBe(true);
  expect(replay.data.invitation.id).toBe(first.data.invitation.id);
  const lookedUp = await request(`/api/organizations/${org}/invitation-operations/${operationId}`, actor.client);
  expect(lookedUp.data.invitation.id).toBe(first.data.invitation.id);
  expect(JSON.stringify(lookedUp.data)).not.toContain(token);
  expect(JSON.stringify(replay.data)).not.toContain(token);
  const stored = await db`SELECT to_jsonb(op)::text AS value FROM invitation_create_operations op WHERE operation_id=${operationId}`;
  expect(stored[0].value).not.toContain(token);
  expect(JSON.stringify((await request(base, actor.client)).data)).not.toContain(token);
  const audits = await db`SELECT summary::text AS summary FROM audit_events WHERE target_id=${first.data.invitation.id}`;
  expect(JSON.stringify(audits)).not.toContain(token);
  expect((await request(`/api/invitations/${token}`)).status).toBe(200);
  expect(await db`SELECT id FROM audit_events WHERE target_id=${first.data.invitation.id} AND operation='invitation.created'`).toHaveLength(1);
  expect((await request(base, actor.client, { role: "admin", operationId })).status).toBe(409);
  expect((await request(`/api/organizations/${other}/invitations`, actor.client, { role: "member", operationId })).status).toBe(409);
  expect((await request(`/api/organizations/${other}/invitation-operations/${operationId}`, actor.client)).data.invitation).toBeNull();
  expect((await request(`/api/organizations/${org}/invitation-operations/${operationId}`, second.client)).data.invitation).toBeNull();
  const secondCreation = await request(base, second.client, { role: "member", operationId });
  expect(secondCreation.status).toBe(201);
  expect(secondCreation.data.invitation.id).not.toBe(first.data.invitation.id);
  expect((await request(base, actor.client, { role: "member", operationId: "bad-operation" })).status).toBe(422);
  const ulidOperation = (await db`SELECT gen_ulid()::text AS id`)[0].id;
  expect((await request(base, actor.client, { role: "admin", operationId: ulidOperation })).status).toBe(201);
  expect((await request(`/api/organizations/${org}/invitation-operations/${ulidOperation}`, actor.client)).data.invitation.role).toBe("admin");
  expect((await request(`/api/organizations/${org}/invitation-operations/${crypto.randomUUID()}`, actor.client)).data.invitation).toBeNull();
  expect((await request(`/api/organizations/${org}/invitation-operations/bad`, actor.client)).status).toBe(404);
  expect((await request(`${base}/${first.data.invitation.id}/revoke`, actor.client, {})).status).toBe(200);
  const revokedReplay = await request(base, actor.client, { role: "member", operationId });
  expect(revokedReplay.data.invitation.status).toBe("revoked");
  expect(revokedReplay.data.url).toBeNull();
  expect((await request(`/api/invitations/${token}`)).status).toBe(404);
});

test("invitation operation races across sessions or scopes create exactly one invitation", async () => {
  const actor = await signup("invitation-race-admin");
  const org = await organization(actor.client, "invitation-race-team");
  const other = await organization(actor.client, "invitation-race-other");
  const secondSession = { cookie: "" };
  expect((await request("/api/auth/signin", secondSession, { email: "invitation-race-admin@example.test", password: "test-password-123" })).status).toBe(200);
  const operationId = crypto.randomUUID();
  const races = await Promise.all([
    request(`/api/organizations/${org}/invitations`, actor.client, { role: "admin", operationId }),
    request(`/api/organizations/${org}/invitations`, secondSession, { role: "admin", operationId }),
  ]);
  expect(races.map(result => result.status).sort()).toEqual([200, 201]);
  expect(races[0]!.data.invitation.id).toBe(races[1]!.data.invitation.id);
  expect(races.filter(result => result.data.url)).toHaveLength(1);
  const acrossId = crypto.randomUUID();
  const across = await Promise.all([
    request(`/api/organizations/${org}/invitations`, actor.client, { role: "member", operationId: acrossId }),
    request(`/api/organizations/${other}/invitations`, secondSession, { role: "member", operationId: acrossId }),
  ]);
  expect(across.map(result => result.status).sort()).toEqual([201, 409]);
  expect(await db`SELECT id FROM invitation_create_operations WHERE actor_id=${actor.userId} AND operation_id IN (${operationId},${acrossId})`).toHaveLength(2);
});

test("invitation audit failure rolls back operation creation and revocation", async () => {
  const actor = await signup("invitation-audit-admin");
  const org = await organization(actor.client, "invitation-audit-team");
  const existing = await invite(actor.client, org);
  const operationId = crypto.randomUUID();
  await db.unsafe(`CREATE FUNCTION ${schema}.reject_invitation_audit() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN IF NEW.operation LIKE 'invitation.%' THEN RAISE EXCEPTION 'test rejection'; END IF; RETURN NEW; END $$`);
  await db.unsafe(`CREATE TRIGGER reject_invitation_audit BEFORE INSERT ON audit_events FOR EACH ROW EXECUTE FUNCTION ${schema}.reject_invitation_audit()`);
  try {
    expect((await request(`/api/organizations/${org}/invitations`, actor.client, { role: "member", operationId })).status).toBe(503);
    expect((await request(`/api/organizations/${org}/invitation-operations/${operationId}`, actor.client)).data.invitation).toBeNull();
    expect(await db`SELECT id FROM invitations WHERE organization_id=${org}`).toHaveLength(1);
    expect(await db`SELECT id FROM invitation_create_operations WHERE operation_id=${operationId}`).toHaveLength(0);
    expect((await request(`/api/organizations/${org}/invitations/${existing.id}/revoke`, actor.client, {})).status).toBe(503);
    expect((await request(`/api/organizations/${org}/invitations/${existing.id}`, actor.client)).data.invitation.status).toBe("ready");
  } finally {
    await db.unsafe("DROP TRIGGER reject_invitation_audit ON audit_events");
  }
  expect((await request(`/api/organizations/${org}/invitations`, actor.client, { role: "member", operationId })).status).toBe(201);
});

test("invitation operation, target and collection recovery wait for queued actor mutations", async () => {
  const actor = await signup("invitation-queued-admin");
  const org = await organization(actor.client, "invitation-queued-team");
  const base = `/api/organizations/${org}/invitations`;
  async function afterSessionLock<T>(work: () => Promise<T>) {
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
    const pending = work();
    await new Promise(resolve => setTimeout(resolve, 200));
    unlock();
    await holder;
    return pending;
  }
  const operationId = crypto.randomUUID();
  const created = await afterSessionLock(async () => {
    const mutation = request(base, actor.client, { role: "admin", operationId });
    await new Promise(resolve => setTimeout(resolve, 50));
    const checking = request(`/api/organizations/${org}/invitation-operations/${operationId}`, actor.client);
    expect(await Promise.race([checking.then(() => "returned"), new Promise<string>(resolve => setTimeout(() => resolve("waiting"), 50))])).toBe("waiting");
    expect((await mutation).status).toBe(201);
    const status = await checking;
    expect(status.status).toBe(200);
    expect(status.data.invitation).not.toBeNull();
    return status.data.invitation;
  });
  await afterSessionLock(async () => {
    const mutation = request(`${base}/${created.id}/revoke`, actor.client, {});
    await new Promise(resolve => setTimeout(resolve, 50));
    const checking = request(`${base}/${created.id}`, actor.client);
    const listing = request(`${base}?status=ready&q=${created.id}`, actor.client);
    expect(await Promise.race([checking.then(() => "returned"), new Promise<string>(resolve => setTimeout(() => resolve("waiting"), 50))])).toBe("waiting");
    expect((await mutation).status).toBe(200);
    expect((await checking).data.invitation.status).toBe("revoked");
    expect((await listing).data.total).toBe(0);
  });
});

test("invitation reads classify expiry after Organization lock waits and reject stale Admin authority", async () => {
  const actor = await signup("invitation-fresh-admin");
  const org = await organization(actor.client, "invitation-fresh-team");
  const issued = await invite(actor.client, org);
  const base = `/api/organizations/${org}/invitations`;
  let unlock!: () => void;
  let locked!: () => void;
  let acquired = new Promise<void>(resolve => { locked = resolve; });
  let release = new Promise<void>(resolve => { unlock = resolve; });
  let holder = db.begin(async tx => {
    await tx`SELECT id FROM organizations WHERE id=${org} FOR UPDATE`;
    await tx`UPDATE invitations SET expires_at=clock_timestamp()+interval '200 milliseconds' WHERE id=${issued.id}`;
    locked();
    await release;
  });
  await acquired;
  const target = request(`${base}/${issued.id}`, actor.client);
  const ready = request(`${base}?status=ready`, actor.client);
  await new Promise(resolve => setTimeout(resolve, 300));
  unlock();
  await holder;
  expect((await target).data.invitation.status).toBe("expired");
  expect((await ready).data.total).toBe(0);
  const expired = (await request(`${base}?status=expired`, actor.client)).data;
  expect(expired.total).toBe(1);
  expect(expired.invitations).toHaveLength(1);
  acquired = new Promise<void>(resolve => { locked = resolve; });
  release = new Promise<void>(resolve => { unlock = resolve; });
  holder = db.begin(async tx => {
    await tx`SELECT id FROM organizations WHERE id=${org} FOR UPDATE`;
    locked();
    await release;
    await tx`UPDATE organization_memberships SET role='member' WHERE organization_id=${org} AND user_id=${actor.userId}`;
  });
  await acquired;
  const deniedTarget = request(`${base}/${issued.id}`, actor.client);
  const deniedList = request(base, actor.client);
  const deniedOperation = request(`/api/organizations/${org}/invitation-operations/${crypto.randomUUID()}`, actor.client);
  await new Promise(resolve => setTimeout(resolve, 100));
  unlock();
  await holder;
  for (const result of await Promise.all([deniedTarget, deniedList, deniedOperation])) {
    expect(result.status).toBe(403);
    expect(result.data.invitation).toBeUndefined();
    expect(result.data.invitations).toBeUndefined();
    expect(result.data.totalAll).toBeUndefined();
  }
});

test("invitation Admin routes reject sessions that expire during Organization lock waits", async () => {
  const actor = await signup("invitation-org-expiry-admin");
  const org = await organization(actor.client, "invitation-org-expiry-team");
  const issued = await invite(actor.client, org);
  await db`UPDATE sessions SET expires_at=clock_timestamp()+interval '200 milliseconds' WHERE user_id=${actor.userId}`;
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
  const base = `/api/organizations/${org}/invitations`;
  const target = request(`${base}/${issued.id}`, actor.client);
  const collection = request(base, actor.client);
  const creation = request(base, actor.client, { role: "member", operationId: crypto.randomUUID() });
  await new Promise(resolve => setTimeout(resolve, 300));
  unlock();
  await holder;
  for (const result of await Promise.all([target, collection, creation])) {
    expect(result.status).toBe(401);
    expect(result.data.invitation).toBeUndefined();
    expect(result.data.invitations).toBeUndefined();
  }
  expect(await db`SELECT id FROM invitations WHERE organization_id=${org}`).toHaveLength(1);
});
