import { afterAll, beforeAll, expect, test } from 'bun:test';
import { createHash, randomBytes } from 'node:crypto';
import { createHttpFixture } from './http-test-fixture';
import { loadEmailConfiguration, emailConfigured, runEmailWorkerOnce, type EmailConfiguration, type EmailSender } from './email-delivery';

const config: EmailConfiguration = { apiKey: 'test-key', from: 'Ossie <sender@example.test>', tokenKey: '1'.repeat(64) };
const fixture = createHttpFixture(undefined, { emailConfiguration: config });
beforeAll(async () => { await fixture.setup(); config.publicOrigin = fixture.origin; });
afterAll(fixture.teardown);
const oldPassword = 'test-password-123';
const newPassword = 'new-password-456';
async function forgot(email: string) { return fixture.request('/api/auth/forgot-password', undefined, { email }); }
async function takeToken() {
  let token = '';
  await runEmailWorkerOnce(fixture.db, config, async message => {
    expect(message.html).toContain('src="cid:ossie-octopus"');
    expect(message.attachments?.[0]).toMatchObject({ filename: 'ossie-octopus.png', content_id: 'ossie-octopus', content_type: 'image/png' });
    token = new URL(message.text.match(/http[^\s]+/)![0]).hash.slice('#token='.length);
    return 'provider-test-id';
  });
  return token;
}
async function reset(token: string, password = newPassword) {
  return fixture.request('/api/auth/reset-password', undefined, { token, password, confirmation: password });
}

test('recovery queues encrypted single-use links, hides unknown accounts and revokes every session after reset', async () => {
  const actor = await fixture.signup('recovery-success');
  const second = { cookie: '' };
  await fixture.request('/api/auth/signin', second, { email: 'recovery-success@example.test', password: oldPassword });
  const instanceId = (await fixture.request('/.well-known/ossie')).data.instance.id;
  const code = randomBytes(32).toString('base64url'), verifier = randomBytes(32).toString('base64url'), credential = randomBytes(32).toString('base64url');
  expect((await fixture.request('/api/extension/authorizations', actor.client, { operationId: crypto.randomUUID(), instanceId, code,
    codeChallenge: createHash('sha256').update(verifier).digest('base64url'), credentialDigest: createHash('sha256').update(credential).digest('hex') })).status).toBe(201);
  const known = await forgot('RECOVERY-SUCCESS@example.test');
  const missing = await forgot('recovery-missing@example.test');
  expect(known.status).toBe(200); expect(missing.data).toEqual(known.data);
  const rows = await fixture.db`SELECT encrypted_payload FROM email_messages`;
  expect(rows.length).toBe(1);
  expect(rows[0].encrypted_payload).not.toContain('reset-password');
  const token = await takeToken(); expect(token).toHaveLength(43);
  expect(JSON.stringify(await fixture.db`SELECT * FROM email_messages`)).not.toContain(token);
  expect((await reset(token)).status).toBe(200);
  expect((await reset(token)).status).toBe(400);
  expect((await fixture.request('/api/session', actor.client)).data.user).toBeNull();
  expect((await fixture.request('/api/session', second)).data.user).toBeNull();
  expect((await fixture.db`SELECT id FROM extension_authorizations WHERE actor_id=${actor.userId} AND consumed_at IS NULL AND revoked_at IS NULL`).length).toBe(0);
  expect((await fetch(`${fixture.origin}/api/extension/session/exchange`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ instanceId, code, codeVerifier: verifier, credential }) })).status).toBe(410);
  expect((await fixture.request('/api/auth/signin', undefined, { email: 'recovery-success@example.test', password: oldPassword })).status).toBe(401);
  expect((await fixture.request('/api/auth/signin', undefined, { email: 'recovery-success@example.test', password: newPassword })).status).toBe(200);
  expect((await fixture.db`SELECT * FROM audit_events WHERE actor_id=${actor.userId} AND operation='user.password.reset'`).length).toBe(1);
});

test('replacement, expiry, concurrent use and authenticated password changes invalidate recovery credentials', async () => {
  const actor = await fixture.signup('recovery-invalidation');
  const email = 'recovery-invalidation@example.test';
  await forgot(email); const first = await takeToken();
  await forgot(email); const second = await takeToken();
  expect((await reset(first)).status).toBe(400);
  const attempts = await Promise.all([reset(second), reset(second)]);
  expect(attempts.map(value => value.status).sort()).toEqual([200,400]);
  await forgot(email); const expired = await takeToken();
  await fixture.db`UPDATE password_reset_tokens SET expires_at=clock_timestamp()-interval '1 second' WHERE user_id=${actor.userId}`;
  expect((await reset(expired)).status).toBe(400);
  const client = { cookie: '' };
  await fixture.request('/api/auth/signin', client, { email, password: newPassword });
  await forgot(email); const superseded = await takeToken();
  expect((await fixture.request('/api/account/password', client, { currentPassword: newPassword, newPassword: 'changed-again-789', confirmation: 'changed-again-789' })).status).toBe(200);
  expect((await reset(superseded)).status).toBe(400);
});

test('recovery validates origin and fields and persistently limits known and unknown addresses alike', async () => {
  expect((await fixture.request('/api/auth/forgot-password', undefined, { email: 'x@example.test' }, { origin: 'https://forged.example' })).status).toBe(403);
  expect((await forgot('invalid')).status).toBe(422);
  for (let attempt=0; attempt<5; attempt++) expect((await forgot('limited@example.test')).status).toBe(200);
  expect((await forgot('limited@example.test')).status).toBe(429);
  expect((await reset('not-a-token')).status).toBe(400);
  expect((await reset('a'.repeat(43), 'short')).status).toBe(422);
});

test('durable email retries retain one payload and key, fence concurrent workers and cancel expired tokens', async () => {
  await fixture.signup('recovery-worker');
  await forgot('recovery-worker@example.test');
  const sent: { message: unknown; key: string }[] = [];
  const fail: EmailSender = async (message,key) => { sent.push({ message, key }); throw Error('private-provider-error'); };
  expect(await runEmailWorkerOnce(fixture.db, config, fail)).toBe(true);
  await fixture.db`UPDATE email_messages SET next_attempt_at=clock_timestamp() WHERE state='pending'`;
  let unblock: () => void = () => {};
  let entered: () => void = () => {};
  const waiting = new Promise<void>(resolve => { unblock=resolve; });
  const called = new Promise<void>(resolve => { entered=resolve; });
  const sending = runEmailWorkerOnce(fixture.db, { ...config, from: 'Changed <changed@example.test>' }, async (message,key) => { sent.push({message,key}); entered(); await waiting; return 'accepted-test'; });
  await called;
  expect(await runEmailWorkerOnce(fixture.db, config, fail)).toBe(false);
  unblock(); await sending;
  expect(sent[0]).toEqual(sent[1]);
  const accepted = (await fixture.db`SELECT * FROM email_messages WHERE provider_id='accepted-test'`)[0];
  expect(accepted.state).toBe('accepted'); expect(accepted.encrypted_payload).toBeNull();
  await forgot('recovery-worker@example.test');
  await fixture.db`UPDATE password_reset_tokens SET expires_at=clock_timestamp()-interval '1 second' WHERE consumed_at IS NULL`;
  let sends=0;
  await runEmailWorkerOnce(fixture.db, config, async () => { sends++; return 'unexpected'; });
  expect(sends).toBe(0);
  expect((await fixture.db`SELECT count(*)::int AS count FROM email_messages WHERE state='pending'`)[0].count).toBe(0);
});

test('aggregate recovery throttling limits attempts across different account names', async () => {
  await fixture.db`DELETE FROM recovery_rate_limits`;
  for (let attempt=0; attempt<30; attempt++) expect((await forgot(`aggregate-${attempt}@example.test`)).status).toBe(200);
  expect((await forgot('aggregate-over-limit@example.test')).status).toBe(429);
});


test('missing delivery configuration does not enable sending and malformed encryption keys fail startup', () => {
  expect(emailConfigured(loadEmailConfiguration({}))).toBe(false);
  expect(() => loadEmailConfiguration({ EMAIL_TOKEN_KEY: 'invalid' })).toThrow('64 hexadecimal');
});

test('a changed encryption key fails safely without disclosing or dispatching the queued link', async () => {
  await fixture.db`DELETE FROM recovery_rate_limits`;
  await fixture.signup('recovery-key-rotation');
  await forgot('recovery-key-rotation@example.test');
  let sends=0;
  expect(await runEmailWorkerOnce(fixture.db, { ...config, tokenKey: '2'.repeat(64) }, async () => { sends++; return 'unexpected'; })).toBe(true);
  expect(sends).toBe(0);
  const rows = await fixture.db`SELECT state,encrypted_payload FROM email_messages WHERE recipient='recovery-key-rotation@example.test'`;
  expect(rows[0].state).toBe('failed'); expect(rows[0].encrypted_payload).toBeNull();
});
