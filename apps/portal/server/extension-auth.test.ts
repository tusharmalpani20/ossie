import { afterAll, beforeAll, expect, test } from "bun:test";
import { createHash, randomBytes } from "node:crypto";
import type { SQL } from "bun";
import { createHttpFixture, type Client } from "./http-test-fixture";
import { createApi } from "./api";

const fixture = createHttpFixture();
let db: SQL;
beforeAll(async () => { await fixture.setup(); db = fixture.db; });
afterAll(async () => { await fixture.teardown(); });
const hash = (value: string) => createHash("sha256").update(value).digest("hex");
const random = () => randomBytes(32).toString("base64url");
function proof(instanceId: string) {
  const code = random(); const verifier = random(); const credential = random();
  return { code, verifier, credential, approval: { operationId: crypto.randomUUID(), instanceId, code,
    codeChallenge: createHash("sha256").update(verifier).digest("base64url"), credentialDigest: hash(credential) } };
}
async function extension(path: string, credential?: string, body?: object, origin?: string) {
  const response = await fetch(`${fixture.origin}/api/extension${path}`, { method: body ? "POST" : "GET",
    headers: { ...(credential ? { Authorization: `Bearer ${credential}` } : {}), ...(body ? { "Content-Type": "application/json" } : {}), ...(origin ? { Origin: origin } : {}) },
    ...(body ? { body: JSON.stringify(body) } : {}) });
  return { status: response.status, data: await response.json(), headers: response.headers };
}
async function approve(client: Client, instanceId: string) {
  const pending = proof(instanceId);
  const result = await fixture.request("/api/extension/authorizations", client, pending.approval);
  expect(result.status).toBe(201);
  return { ...pending, authorization: result.data.authorization };
}
async function exchange(pending: ReturnType<typeof proof>) {
  return await extension("/session/exchange", undefined, { instanceId: pending.approval.instanceId, code: pending.code, codeVerifier: pending.verifier, credential: pending.credential });
}

test("discovery is public, stable and truthful, and an independent extension session recovers exact exchange", async () => {
  const discovery = await fixture.request("/.well-known/ossie");
  expect(discovery.status).toBe(200);
  expect(discovery.data).toMatchObject({ instance: { origin: fixture.origin, name: "Ossie" }, protocol: { major: 1 }, capabilities: { extensionSignIn: true, capture: true } });
  expect((await fixture.request("/.well-known/ossie")).data.instance.id).toBe(discovery.data.instance.id);
  const actor = await fixture.signup("extension-contract");
  const pending = await approve(actor.client, discovery.data.instance.id);
  expect((await extension("/session", pending.credential)).status).toBe(401);
  const result = await exchange(pending);
  expect(result.status).toBe(201);
  expect(result.data.user.id).toBe(actor.userId);
  expect(result.data).not.toHaveProperty("credential");
  expect((await exchange(pending)).status).toBe(200);
  expect((await extension("/session", pending.credential)).data.session.id).toBe(result.data.session.id);
  expect((await extension("/session", actor.client.cookie.split("=")[1])).status).toBe(401);
  expect((await fixture.request("/api/session", { cookie: `ossie_session=${pending.credential}` })).data.user).toBeNull();
});

test("portal approvals are actor-scoped, proof-exact, disclosure-free and revocable", async () => {
  const instanceId = (await fixture.request("/.well-known/ossie")).data.instance.id;
  const actor = await fixture.signup("extension-approvals");
  const other = await fixture.signup("extension-approvals-other");
  const pending = await approve(actor.client, instanceId);
  const path = `/api/extension/authorizations/${pending.approval.operationId}`;
  expect(pending.authorization).toMatchObject({ operationId: pending.approval.operationId, status: "ready", codeDigest: hash(pending.code), codeChallenge: pending.approval.codeChallenge, credentialDigest: pending.approval.credentialDigest });
  expect(pending.authorization).not.toHaveProperty("code");
  const replay = await fixture.request("/api/extension/authorizations", actor.client, pending.approval);
  expect(replay.status).toBe(200);
  expect(replay.data.recovered).toBe(true);
  expect((await fixture.request("/api/extension/authorizations", actor.client, { ...pending.approval, code: random() })).status).toBe(409);
  expect((await fixture.request(path, other.client)).data.authorization).toBeNull();
  expect((await fixture.request(`${path}/revoke`, other.client, {})).status).toBe(404);
  expect((await fixture.request("/api/extension/authorizations", actor.client, proof(instanceId).approval, { origin: "https://unrelated.example" })).status).toBe(403);
  expect((await fixture.request(`${path}/revoke`, actor.client, {})).data.authorization.status).toBe("revoked");
  expect((await fixture.request(`${path}/revoke`, actor.client, {})).status).toBe(200);
  expect((await exchange(pending)).status).toBe(410);
  expect(await db`SELECT id FROM audit_events WHERE actor_id=${actor.userId} AND operation='extension.authorization.revoked'`).toHaveLength(1);
  const fresh = await approve(actor.client, instanceId);
  expect((await exchange(fresh)).status).toBe(201);
  expect((await fixture.request(`/api/extension/authorizations/${fresh.approval.operationId}/revoke`, actor.client, {})).status).toBe(409);
  const events = await db`SELECT summary FROM audit_events WHERE actor_id=${actor.userId}`;
  const serialized = JSON.stringify(events);
  for (const secret of [pending.code, pending.verifier, pending.credential, fresh.code, fresh.verifier, fresh.credential]) expect(serialized).not.toContain(secret);
});

test("codes require the exact instance, origin, verifier and independent candidate credential", async () => {
  const instanceId = (await fixture.request("/.well-known/ossie")).data.instance.id;
  const actor = await fixture.signup("extension-bindings");
  const pending = await approve(actor.client, instanceId);
  const valid = { instanceId, code: pending.code, codeVerifier: pending.verifier, credential: pending.credential };
  for (const change of [{ code: random() }, { codeVerifier: random() }, { credential: random() }, { instanceId: actor.userId }]) expect((await extension("/session/exchange", undefined, { ...valid, ...change })).status).toBe(410);
  const alternateOrigin = createApi(db, "https://another.example");
  const mismatch = await alternateOrigin(new Request("https://another.example/api/extension/session/exchange", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(valid) }));
  expect(mismatch.status).toBe(410);
  const second = createHttpFixture();
  await second.setup();
  try {
    const discovery = await second.request("/.well-known/ossie");
    expect(discovery.data.instance.id).not.toBe(instanceId);
    const response = await fetch(`${second.origin}/api/extension/session/exchange`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(valid) });
    expect(response.status).toBe(410);
  } finally { await second.teardown(); }
  expect(await db`SELECT id FROM sessions WHERE user_id=${actor.userId} AND kind='extension'`).toHaveLength(0);
  expect((await exchange(pending)).status).toBe(201);
});

test("concurrent exchanges and grant revoke races preserve exactly one consumption and session", async () => {
  const instanceId = (await fixture.request("/.well-known/ossie")).data.instance.id;
  const actor = await fixture.signup("extension-concurrent");
  const pending = await approve(actor.client, instanceId);
  const results = await Promise.all(Array.from({ length: 6 }, () => exchange(pending)));
  expect(results.map(result => result.status).sort()).toEqual([200, 200, 200, 200, 200, 201]);
  expect(new Set(results.map(result => result.data.session.id)).size).toBe(1);
  expect(await db`SELECT id FROM sessions WHERE user_id=${actor.userId} AND kind='extension'`).toHaveLength(1);
  expect(await db`SELECT id FROM audit_events WHERE actor_id=${actor.userId} AND operation='extension.session.created'`).toHaveLength(1);
  const competing = await approve(actor.client, instanceId);
  const [consumed, revoked] = await Promise.all([exchange(competing), fixture.request(`/api/extension/authorizations/${competing.approval.operationId}/revoke`, actor.client, {})]);
  expect([[201, 409], [410, 200]]).toContainEqual([consumed.status, revoked.status]);
  const receipt = (await fixture.request(`/api/extension/authorizations/${competing.approval.operationId}`, actor.client)).data.authorization;
  expect(receipt.status).toBe(consumed.status === 201 ? "consumed" : "revoked");
});

test("extension signout and expiry never recreate a consumed session or affect portal cookies", async () => {
  const instanceId = (await fixture.request("/.well-known/ossie")).data.instance.id;
  const actor = await fixture.signup("extension-signout");
  const pending = await approve(actor.client, instanceId);
  const activated = await exchange(pending);
  expect((await extension("/session/signout", pending.credential, {})).status).toBe(200);
  expect((await extension("/session", pending.credential)).status).toBe(401);
  expect((await exchange(pending)).status).toBe(410);
  expect(await db`SELECT id FROM sessions WHERE id=${activated.data.session.id}`).toHaveLength(0);
  expect((await fixture.request("/api/session", actor.client)).data.user.id).toBe(actor.userId);
  const next = await approve(actor.client, instanceId);
  await exchange(next);
  expect((await fixture.request("/api/auth/signout", actor.client, {})).status).toBe(200);
  expect((await extension("/session", next.credential)).status).toBe(200);
  await db`UPDATE sessions SET expires_at=clock_timestamp()-interval '1 second' WHERE credential_digest=${hash(next.credential)}`;
  expect((await exchange(next)).status).toBe(410);
  expect((await extension("/session", next.credential)).status).toBe(401);
});

test("approval, exchange and signout audit failures roll back every credential boundary", async () => {
  const instanceId = (await fixture.request("/.well-known/ossie")).data.instance.id;
  const actor = await fixture.signup("extension-audit");
  const pending = proof(instanceId);
  await db.unsafe(`CREATE FUNCTION ${fixture.schema}.reject_extension_audit() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN IF NEW.operation LIKE 'extension.%' THEN RAISE EXCEPTION 'test rejection'; END IF; RETURN NEW; END $$`);
  const install = `CREATE TRIGGER reject_extension_audit BEFORE INSERT ON audit_events FOR EACH ROW EXECUTE FUNCTION ${fixture.schema}.reject_extension_audit()`;
  await db.unsafe(install);
  try {
    expect((await fixture.request("/api/extension/authorizations", actor.client, pending.approval)).status).toBe(503);
    expect((await fixture.request(`/api/extension/authorizations/${pending.approval.operationId}`, actor.client)).data.authorization).toBeNull();
  } finally { await db.unsafe("DROP TRIGGER reject_extension_audit ON audit_events"); }
  expect((await fixture.request("/api/extension/authorizations", actor.client, pending.approval)).status).toBe(201);
  await db.unsafe(install);
  try {
    expect((await exchange(pending)).status).toBe(503);
    expect((await extension("/session", pending.credential)).status).toBe(401);
    expect((await fixture.request(`/api/extension/authorizations/${pending.approval.operationId}`, actor.client)).data.authorization.status).toBe("ready");
  } finally { await db.unsafe("DROP TRIGGER reject_extension_audit ON audit_events"); }
  expect((await exchange(pending)).status).toBe(201);
  await db.unsafe(install);
  try {
    expect((await extension("/session/signout", pending.credential, {})).status).toBe(503);
    expect((await extension("/session", pending.credential)).status).toBe(200);
  } finally { await db.unsafe("DROP TRIGGER reject_extension_audit ON audit_events"); }
});

test("exchange recovery waits on the candidate lock and code expiry is checked after grant waits", async () => {
  const instanceId = (await fixture.request("/.well-known/ossie")).data.instance.id;
  const actor = await fixture.signup("extension-recovery-lock");
  const pending = await approve(actor.client, instanceId);
  let activated!: Promise<Awaited<ReturnType<typeof exchange>>>;
  let checked!: Promise<Awaited<ReturnType<typeof extension>>>;
  let premature = false;
  await db.begin(async tx => {
    await tx`SELECT pg_advisory_xact_lock(hashtextextended(${`extension-credential:${hash(pending.credential)}`},0))`;
    activated = exchange(pending);
    await Bun.sleep(60);
    checked = extension("/session", pending.credential).then(result => { premature = true; return result; });
    await Bun.sleep(60);
    expect(premature).toBe(false);
  });
  expect((await activated).status).toBe(201);
  expect((await checked).status).toBe(200);
  const expiring = await approve(actor.client, instanceId);
  await db`UPDATE extension_authorizations SET expires_at=clock_timestamp()+interval '150 milliseconds' WHERE id=${expiring.authorization.id}`;
  let response!: Promise<Awaited<ReturnType<typeof exchange>>>;
  await db.begin(async tx => {
    await tx`SELECT id FROM extension_authorizations WHERE id=${expiring.authorization.id} FOR UPDATE`;
    response = exchange(expiring);
    await Bun.sleep(250);
  });
  expect((await response).status).toBe(410);
  expect((await extension("/session", expiring.credential)).status).toBe(401);
  expect((await fixture.request(`/api/extension/authorizations/${expiring.approval.operationId}`, actor.client)).data.authorization.status).toBe("expired");
});

test("destination collections stay bounded and isolated, and current membership/deletion clears selections", async () => {
  const instanceId = (await fixture.request("/.well-known/ossie")).data.instance.id;
  const actor = await fixture.signup("extension-destinations");
  const pending = await approve(actor.client, instanceId); await exchange(pending);
  const empty = await extension("/organizations", pending.credential);
  expect(empty.data).toMatchObject({ items: [], total: 0, totalAll: 0, page: 1, pageSize: 25 });
  const organizations: string[] = [];
  for (let index = 0; index < 26; index++) organizations.push(await fixture.organization(actor.client, `extension-org-${String(index).padStart(2, "0")}`));
  expect((await fixture.request(`/api/organizations/${organizations[25]}/appearance-operations/${crypto.randomUUID()}`, actor.client,
    { expectedRevision: 1, internal: { preset: 'atelier', fontPair: 'quiet-current' }, publication: { preset: 'ossie-pop', fontPair: 'ossie-pop' } })).status).toBe(200);
  const page = await extension("/organizations?page=2&pageSize=25", pending.credential);
  expect(page.data).toMatchObject({ total: 26, totalAll: 26, page: 2 });
  expect(page.data.items).toHaveLength(1);
  expect(page.data.items[0]).toMatchObject({ id: organizations[25], role: "admin", internalTheme: "atelier", internalFontPair: "quiet-current" });
  expect((await extension("/organizations?q=org-25", pending.credential)).data.items[0].id).toBe(organizations[25]);
  expect((await extension(`/organizations/${organizations[25]}`, pending.credential)).data.organization).toMatchObject({id:organizations[25],internalTheme:"atelier",internalFontPair:"quiet-current"});
  const org = organizations[0]!;
  const created = await fixture.request(`/api/organizations/${org}/projects`, actor.client, { name: "Only Visible Project", slug: "only-visible" });
  const id = created.data.project.id;
  const otherProject = await fixture.request(`/api/organizations/${organizations[1]}/projects`, actor.client, { name: "Other Tenant Project", slug: "other-tenant" });
  const projects = await extension(`/organizations/${org}/projects`, pending.credential);
  expect(projects.data.items.map((item: { id: string }) => item.id)).toEqual([id]);
  expect((await extension(`/projects/${id}`, pending.credential)).data.project.role).toBe("admin");
  expect((await extension(`/organizations/${org}/projects`, pending.credential, { name: "Forbidden Creation", slug: "forbidden" })).status).toBe(404);
  const member = await fixture.signup("extension-destinations-member");
  await db`INSERT INTO organization_memberships(organization_id,user_id,role) VALUES (${org},${member.userId},'member')`;
  await fixture.request(`/api/projects/${id}/members`, actor.client, { userId: member.userId });
  const memberPending = await approve(member.client, instanceId); await exchange(memberPending);
  expect((await extension(`/projects/${id}`, memberPending.credential)).data.project.role).toBe("member");
  expect((await extension(`/projects/${otherProject.data.project.id}`, memberPending.credential)).status).toBe(404);
  const review = (await fixture.request(`/api/projects/${id}/lifecycle`, actor.client)).data;
  await fixture.request(`/api/projects/${id}/delete`, actor.client, { revision: review.project.revision, confirmationName: review.project.name, dependencies: review.dependencies });
  expect((await extension(`/projects/${id}`, memberPending.credential)).status).toBe(404);
  expect((await extension(`/organizations/${org}/projects`, memberPending.credential)).data.totalAll).toBe(0);
  expect((await extension(`/organizations/${org}/projects?status=deleted`, pending.credential)).status).toBe(422);
  await fixture.request(`/api/organizations/${org}/members/${member.userId}/remove`, actor.client, {});
  expect((await extension(`/organizations/${org}`, memberPending.credential)).status).toBe(404);
  expect((await extension("/organizations", memberPending.credential)).data.items).toEqual([]);
  expect((await extension("/session", memberPending.credential)).status).toBe(200);
});

test("extension transport is bounded and bearer-only without granting website cookie CORS", async () => {
  const instanceId = (await fixture.request("/.well-known/ossie")).data.instance.id;
  const actor = await fixture.signup("extension-transport");
  const pending = await approve(actor.client, instanceId); await exchange(pending);
  expect((await fixture.request("/api/extension/session", actor.client)).status).toBe(401);
  expect((await extension("/session", pending.credential, undefined, "https://unrelated.example")).status).toBe(403);
  const extensionOrigin = `chrome-extension://${"a".repeat(32)}`;
  const allowed = await extension("/session", pending.credential, undefined, extensionOrigin);
  expect(allowed.status).toBe(200);
  expect(allowed.headers.get("Access-Control-Allow-Origin")).toBe(extensionOrigin);
  expect(allowed.headers.has("Access-Control-Allow-Credentials")).toBe(false);
  const preflight = await fetch(`${fixture.origin}/api/extension/session/exchange`, { method: "OPTIONS", headers: { Origin: extensionOrigin, "Access-Control-Request-Method": "POST", "Access-Control-Request-Headers": "Content-Type" } });
  expect(preflight.status).toBe(204);
  expect(preflight.headers.has("Access-Control-Allow-Credentials")).toBe(false);
  expect((await extension("/session/exchange", undefined, { code: "bad" })).status).toBe(422);
  expect((await extension("/session/exchange", undefined, { data: "x".repeat(17000) })).status).toBe(413);
  const unsupported = await fetch(`${fixture.origin}/api/extension/session/exchange`, { method: "POST", headers: { "Content-Type": "text/plain" }, body: "{}" });
  expect(unsupported.status).toBe(415);
  const malformed = await fetch(`${fixture.origin}/api/extension/session/exchange`, { method: "POST", headers: { "Content-Type": "application/json" }, body: "[" });
  expect(malformed.status).toBe(400);
});

test("approval/session/destination reads freshly reject expiry after operation, session and Organization waits", async () => {
  const instanceId = (await fixture.request("/.well-known/ossie")).data.instance.id;
  const actor = await fixture.signup("extension-expiry-waits");
  const pending = await approve(actor.client, instanceId); await exchange(pending);
  const org = await fixture.organization(actor.client, "extension-expiry-org");
  await db`UPDATE sessions SET expires_at=clock_timestamp()+interval '150 milliseconds' WHERE credential_digest=${hash(pending.credential)}`;
  let read!: Promise<Awaited<ReturnType<typeof extension>>>;
  await db.begin(async tx => {
    await tx`SELECT id FROM organizations WHERE id=${org} FOR UPDATE`;
    read = extension(`/organizations/${org}`, pending.credential);
    await Bun.sleep(250);
  });
  expect((await read).status).toBe(401);
  const another = await approve(actor.client, instanceId); const activated = await exchange(another);
  await db`UPDATE sessions SET expires_at=clock_timestamp()+interval '150 milliseconds' WHERE id=${activated.data.session.id}`;
  await db.begin(async tx => {
    await tx`SELECT id FROM sessions WHERE id=${activated.data.session.id} FOR UPDATE`;
    read = extension("/session", another.credential);
    await Bun.sleep(250);
  });
  expect((await read).status).toBe(401);
  const proposal = proof(instanceId);
  await db`UPDATE sessions SET expires_at=clock_timestamp()+interval '150 milliseconds' WHERE user_id=${actor.userId} AND kind='portal'`;
  let approval!: Promise<Awaited<ReturnType<typeof fixture.request>>>;
  await db.begin(async tx => {
    await tx`SELECT pg_advisory_xact_lock(hashtextextended(${`extension-approval:${actor.userId}:${proposal.approval.operationId}`},0))`;
    approval = fixture.request("/api/extension/authorizations", actor.client, proposal.approval);
    await Bun.sleep(250);
  });
  expect((await approval).status).toBe(401);
  expect(await db`SELECT id FROM extension_authorizations WHERE actor_id=${actor.userId} AND operation_id=${proposal.approval.operationId}`).toHaveLength(0);
});

test("approval recovery from a second portal session waits for the exact operation to commit", async () => {
  const instanceId = (await fixture.request("/.well-known/ossie")).data.instance.id;
  const actor = await fixture.signup("extension-approval-recovery");
  const second = { cookie: "" };
  expect((await fixture.request("/api/auth/signin", second, { email: "extension-approval-recovery@example.test", password: "test-password-123" })).status).toBe(200);
  const pending = proof(instanceId);
  let created!: Promise<Awaited<ReturnType<typeof fixture.request>>>;
  let checked!: Promise<Awaited<ReturnType<typeof fixture.request>>>;
  let resolved = false;
  await db.begin(async tx => {
    await tx`SELECT pg_advisory_xact_lock(hashtextextended(${`extension-approval:${actor.userId}:${pending.approval.operationId}`},0))`;
    created = fixture.request("/api/extension/authorizations", actor.client, pending.approval);
    await Bun.sleep(60);
    checked = fixture.request(`/api/extension/authorizations/${pending.approval.operationId}`, second).then(result => { resolved = true; return result; });
    await Bun.sleep(60);
    expect(resolved).toBe(false);
  });
  expect((await created).status).toBe(201);
  const recovered = await checked;
  expect(recovered.status).toBe(200);
  expect(recovered.data.authorization).toMatchObject({ status: "ready", codeDigest: hash(pending.code), codeChallenge: pending.approval.codeChallenge, credentialDigest: pending.approval.credentialDigest });
});

test("queued signout, recovery and exact exchange cannot resurrect or deadlock a revoked session", async () => {
  const instanceId = (await fixture.request("/.well-known/ossie")).data.instance.id;
  const actor = await fixture.signup("extension-signout-recovery");
  const pending = await approve(actor.client, instanceId); await exchange(pending);
  let signedOut!: Promise<Awaited<ReturnType<typeof extension>>>;
  let checked!: Promise<Awaited<ReturnType<typeof extension>>>;
  let replay!: Promise<Awaited<ReturnType<typeof exchange>>>;
  await db.begin(async tx => {
    await tx`SELECT pg_advisory_xact_lock(hashtextextended(${`extension-credential:${hash(pending.credential)}`},0))`;
    signedOut = extension("/session/signout", pending.credential, {});
    await Bun.sleep(60);
    checked = extension("/session", pending.credential);
    replay = exchange(pending);
    await Bun.sleep(60);
  });
  expect((await signedOut).status).toBe(200);
  expect((await checked).status).toBe(401);
  expect((await replay).status).toBe(410);
  expect(await db`SELECT id FROM sessions WHERE credential_digest=${hash(pending.credential)}`).toHaveLength(0);
  expect(await db`SELECT id FROM audit_events WHERE actor_id=${actor.userId} AND operation='extension.session.revoked'`).toHaveLength(1);
});
