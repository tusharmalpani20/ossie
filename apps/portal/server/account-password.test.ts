import { afterAll, beforeAll, expect, test } from "bun:test";
import { createHash, randomBytes } from "node:crypto";
import { lockAccountPassword } from "./account-password";
import { type Session } from "./core";
import { createHttpFixture, type Client } from "./http-test-fixture";

const fixture = createHttpFixture();
beforeAll(fixture.setup);
afterAll(fixture.teardown);
const oldPassword = "test-password-123";
const newPassword = "updated-password-456";
const clients = new Map<string, Client>();
const payload = { currentPassword: oldPassword, newPassword, confirmation: newPassword };
async function actor(label: string) {
  const signed = await fixture.signup(label);
  const digest = createHash("sha256").update(signed.client.cookie.split("=")[1]!).digest("hex");
  const rows = await fixture.db`SELECT s.id::text,s.user_id::text,u.name,u.email,s.active_organization_id::text FROM sessions s JOIN users u ON u.id=s.user_id WHERE credential_digest=${digest}`;
  clients.set(rows[0].id, signed.client);
  return { ...signed, auth: rows[0] as Session };
}
async function change(auth: Session | null, body: object = payload, headers: Record<string, string> = {}) {
  return fixture.request("/api/account/password", auth ? clients.get(auth.id) : undefined, body, headers);
}

test("password validation requires an authenticated same-origin JSON request and exposes no secrets", async () => {
  const a = await actor("password-validation");
  expect((await change(null)).status).toBe(401);
  expect((await fixture.request("/api/account/password", a.client)).status).toBe(404);
  expect((await change(a.auth, { ...payload, padding: "x".repeat(17000) })).status).toBe(413);
  expect((await change(a.auth, payload, { origin: "https://other.example" })).status).toBe(403);
  expect((await change(a.auth, payload, { "content-type": "text/plain" })).status).toBe(415);
  expect((await change(a.auth, { ...payload, currentPassword: "" })).data.fields.currentPassword).toBeDefined();
  expect((await change(a.auth, { ...payload, newPassword: "short" })).data.fields.newPassword).toBeDefined();
  expect((await change(a.auth, { ...payload, newPassword: "x".repeat(129) })).status).toBe(422);
  expect((await change(a.auth, { ...payload, confirmation: "different" })).data.fields.confirmation).toBeDefined();
  expect((await change(a.auth, { ...payload, newPassword: oldPassword, confirmation: oldPassword })).data.fields.newPassword).toBeDefined();
  const wrong = await change(a.auth, { ...payload, currentPassword: "wrong-password" });
  expect(wrong.status).toBe(422);
  expect(wrong.data.fields.currentPassword).toBe("The current password is incorrect.");
  expect(JSON.stringify(wrong)).not.toContain("wrong-password");
  expect((await fixture.db`SELECT id FROM audit_events WHERE actor_id=${a.userId} AND operation='user.password.changed'`).length).toBe(0);
  expect(await Bun.password.verify(oldPassword, (await fixture.db`SELECT password_hash FROM users WHERE id=${a.userId}`)[0].password_hash)).toBe(true);
});

test("password changes accept eight characters and reject seven", async () => {
  const a = await actor("password-length-boundary");
  expect((await change(a.auth, { currentPassword: oldPassword, newPassword: "1234567", confirmation: "1234567" })).status).toBe(422);
  expect((await change(a.auth, { currentPassword: oldPassword, newPassword: "12345678", confirmation: "12345678" })).status).toBe(200);
  expect((await fixture.request("/api/auth/signin", { cookie: "" }, { email: a.auth.email, password: "12345678" })).status).toBe(200);
});

test("changing password keeps this session, revokes other portal and extension sessions, and makes the new password usable", async () => {
  const a = await actor("password-success");
  const second = { cookie: "" };
  expect((await fixture.request("/api/auth/signin", second, { email: a.auth.email, password: oldPassword })).status).toBe(200);
  const instanceId = (await fixture.request("/.well-known/ossie")).data.instance.id;
  const extensionProof = () => {
    const code = randomBytes(32).toString("base64url");
    const codeVerifier = randomBytes(32).toString("base64url");
    const credential = randomBytes(32).toString("base64url");
    return { code, codeVerifier, credential, approval: { operationId: crypto.randomUUID(), instanceId, code,
      codeChallenge: createHash("sha256").update(codeVerifier).digest("base64url"),
      credentialDigest: createHash("sha256").update(credential).digest("hex") } };
  };
  const connected = extensionProof(); const pending = extensionProof();
  expect((await fixture.request("/api/extension/authorizations", a.client, connected.approval)).status).toBe(201);
  expect((await fixture.request("/api/extension/authorizations", a.client, pending.approval)).status).toBe(201);
  const exchange = async (proof: ReturnType<typeof extensionProof>) => {
    const response = await fetch(`${fixture.origin}/api/extension/session/exchange`, { method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ instanceId, code: proof.code, codeVerifier: proof.codeVerifier, credential: proof.credential }) });
    return response.status;
  };
  expect(await exchange(connected)).toBe(201);
  expect((await fixture.request("/api/account/password", { cookie: `ossie_session=${connected.credential}` }, payload)).status).toBe(401);
  expect((await change(a.auth)).status).toBe(200);
  expect((await fixture.request("/api/session", a.client)).data.user.id).toBe(a.userId);
  expect((await fixture.request("/api/session", second)).data.user).toBeNull();
  expect((await fixture.db`SELECT id::text FROM sessions WHERE user_id=${a.userId}`).map((row: { id: string }) => row.id)).toEqual([a.auth.id]);
  expect((await fixture.request("/api/auth/signin", undefined, { email: a.auth.email, password: oldPassword })).status).toBe(401);
  expect((await fixture.request("/api/auth/signin", undefined, { email: a.auth.email, password: newPassword })).status).toBe(200);
  const events = await fixture.db`SELECT summary FROM audit_events WHERE actor_id=${a.userId} AND operation='user.password.changed'`;
  expect(events).toHaveLength(1);
  expect(events[0].summary).toEqual({ otherSessionsRevoked: 2, extensionApprovalsRevoked: 1 });
  expect(await exchange(connected)).toBe(410);
  expect(await exchange(pending)).toBe(410);
  expect(JSON.stringify(events)).not.toContain(newPassword);
  const hash = (await fixture.db`SELECT password_hash FROM users WHERE id=${a.userId}`)[0].password_hash;
  expect(hash).toStartWith("$argon2id$");
  expect(await Bun.password.verify(newPassword, hash)).toBe(true);
});

test("a competing old-password change cannot succeed after the fresh hash changes", async () => {
  const a = await actor("password-concurrent");
  const results = await Promise.all([change(a.auth), change(a.auth, { ...payload, newPassword: "another-password-789", confirmation: "another-password-789" })]);
  expect(results.map(result => result.status).sort()).toEqual([200, 422]);
  expect((await fixture.db`SELECT id FROM audit_events WHERE actor_id=${a.userId} AND operation='user.password.changed'`).length).toBe(1);

  const expired = await actor("password-expired");
  await fixture.db`UPDATE sessions SET expires_at=clock_timestamp()-interval '1 second' WHERE id=${expired.auth.id}`;
  expect((await change(expired.auth)).status).toBe(401);
  expect(await Bun.password.verify(oldPassword, (await fixture.db`SELECT password_hash FROM users WHERE id=${expired.userId}`)[0].password_hash)).toBe(true);
});

test("audit failure rolls back hash and revocation together", async () => {
  const a = await actor("password-rollback");
  const second = { cookie: "" };
  await fixture.request("/api/auth/signin", second, { email: a.auth.email, password: oldPassword });
  await fixture.db.unsafe(`CREATE FUNCTION reject_password_audit() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN IF NEW.operation='user.password.changed' THEN RAISE EXCEPTION 'test audit failure'; END IF; RETURN NEW; END $$`);
  await fixture.db.unsafe(`CREATE TRIGGER reject_password_audit BEFORE INSERT ON audit_events FOR EACH ROW EXECUTE FUNCTION reject_password_audit()`);
  try {
    const failed = await change(a.auth);
    expect(failed.status).toBe(503);
    expect(JSON.stringify(failed.data)).not.toContain("test audit failure");
  }
  finally { await fixture.db.unsafe(`DROP TRIGGER reject_password_audit ON audit_events`); await fixture.db.unsafe(`DROP FUNCTION reject_password_audit()`); }
  expect(await Bun.password.verify(oldPassword, (await fixture.db`SELECT password_hash FROM users WHERE id=${a.userId}`)[0].password_hash)).toBe(true);
  expect((await fixture.request("/api/session", second)).data.user.id).toBe(a.userId);
  expect((await fixture.db`SELECT id FROM audit_events WHERE actor_id=${a.userId} AND operation='user.password.changed'`).length).toBe(0);
});


test("different actor sessions serialize before session locks rather than deadlocking", async () => {
  const a = await actor("password-two-sessions");
  const second = { cookie: "" };
  await fixture.request("/api/auth/signin", second, { email: a.auth.email, password: oldPassword });
  const digest = createHash("sha256").update(second.cookie.split("=")[1]!).digest("hex");
  const rows = await fixture.db`SELECT s.id::text,s.user_id::text,u.name,u.email,s.active_organization_id::text FROM sessions s JOIN users u ON u.id=s.user_id WHERE credential_digest=${digest}`;
  clients.set(rows[0].id, second);
  const responses = await Promise.all([change(a.auth), change(rows[0] as Session)]);
  expect(responses.map(result => result.status).sort()).toEqual([200, 401]);
  expect((await fixture.db`SELECT id FROM sessions WHERE user_id=${a.userId}`).length).toBe(1);
});

test("a session expiring while waiting for password serialization cannot change the password", async () => {
  const a = await actor("password-expiry-wait");
  let unlock!: () => void; let ready!: () => void;
  const release = new Promise<void>(resolve => { unlock = resolve; });
  const locked = new Promise<void>(resolve => { ready = resolve; });
  const blocker = fixture.db.begin(async tx => { await lockAccountPassword(tx, a.userId); ready(); await release; });
  await locked;
  const pending = change(a.auth);
  try {
    await waitForAccountWaiters(a.userId, 1);
    await fixture.db`UPDATE sessions SET expires_at=clock_timestamp()-interval '1 second' WHERE id=${a.auth.id}`;
  } finally { unlock(); await blocker; }
  expect((await pending).status).toBe(401);
  expect(await Bun.password.verify(oldPassword, (await fixture.db`SELECT password_hash FROM users WHERE id=${a.userId}`)[0].password_hash)).toBe(true);
});


async function waitForAccountWaiters(userId: string, count: number) {
  const key = `account-password:${userId}`;
  for (let attempt = 0; attempt < 150; attempt++) {
    const rows = await fixture.db`SELECT count(*)::int AS count FROM pg_locks WHERE locktype='advisory' AND NOT granted
      AND classid=((hashtextextended(${key},0)>>32)&4294967295)::oid
      AND objid=(hashtextextended(${key},0)&4294967295)::oid AND objsubid=1`;
    if (rows[0].count >= count) return;
    await Bun.sleep(10);
  }
  throw new Error(`Expected ${count} account lock waiters.`);
}

test("old-password sign-in queued after a password change cannot create a stale session", async () => {
  const a = await actor("password-signin-race");
  let unlock!: () => void; let ready!: () => void;
  const release = new Promise<void>(resolve => { unlock = resolve; });
  const locked = new Promise<void>(resolve => { ready = resolve; });
  const blocker = fixture.db.begin(async tx => { await lockAccountPassword(tx, a.userId); ready(); await release; });
  await locked;
  const pending = change(a.auth);
  let signin: ReturnType<typeof fixture.request> | undefined;
  try {
    await waitForAccountWaiters(a.userId, 1);
    signin = fixture.request("/api/auth/signin", undefined, { email: a.auth.email, password: oldPassword });
    await waitForAccountWaiters(a.userId, 2);
  } finally { unlock(); await blocker; }
  expect((await pending).status).toBe(200);
  expect((await signin!).status).toBe(401);
  expect((await fixture.db`SELECT id::text FROM sessions WHERE user_id=${a.userId}`).map((row: { id: string }) => row.id)).toEqual([a.auth.id]);
});
