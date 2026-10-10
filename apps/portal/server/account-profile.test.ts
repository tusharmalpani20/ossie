import { afterAll, beforeAll, expect, test } from 'bun:test';
import { createHttpFixture } from './http-test-fixture';

const fixture = createHttpFixture(undefined, { schemaPrefix: 'ossie_account_profile' });
beforeAll(fixture.setup);
afterAll(fixture.teardown);

test('profile update authenticates the current account, trims signup-sized names and refreshes every session', async () => {
  const actor = await fixture.signup('profile-actor');
  const other = await fixture.signup('profile-other');
  const second = { cookie: '' };
  expect((await fixture.request('/api/auth/signin', second, { email: 'profile-actor@example.test', password: 'test-password-123' })).status).toBe(200);
  expect((await fixture.request('/api/account/profile', undefined, { name: 'Changed' })).status).toBe(401);
  expect((await fixture.request('/api/account/profile', actor.client, { name: 'Changed' }, { origin: 'https://foreign.example' })).status).toBe(403);
  for (const name of ['', '   ', 'a'.repeat(121), 17]) {
    const invalid = await fixture.request('/api/account/profile', actor.client, { name });
    expect(invalid.status).toBe(422);
    expect(invalid.data.fields.name).toBe('Enter a name of 1–120 characters.');
  }
  const updated = await fixture.request('/api/account/profile', actor.client, { name: '  New display name  ', userId: other.userId, email: 'not-authority@example.test' });
  expect(updated.status).toBe(200);
  expect(updated.data).toEqual({ user: { id: actor.userId, name: 'New display name', email: 'profile-actor@example.test' } });
  for (const client of [actor.client, second]) expect((await fixture.request('/api/session', client)).data.user).toEqual(updated.data.user);
  expect((await fixture.request('/api/session', other.client)).data.user.name).toBe('profile-other');
  const events = await fixture.db`SELECT actor_id::text,target_id::text,organization_id,summary FROM audit_events WHERE operation='user.profile.updated' AND actor_id=${actor.userId}`;
  expect(events).toEqual([{ actor_id: actor.userId, target_id: actor.userId, organization_id: null, summary: {} }]);
  expect((await fixture.request('/api/account/profile', second, { name: 'New display name' })).status).toBe(200);
  expect(await fixture.db`SELECT id FROM audit_events WHERE operation='user.profile.updated' AND actor_id=${actor.userId}`).toHaveLength(1);
  expect((await fixture.request('/api/account/profile', actor.client, { name: 'a'.repeat(120) })).status).toBe(200);
  await fixture.db`UPDATE sessions SET expires_at=clock_timestamp()-interval '1 second' WHERE user_id=${actor.userId}`;
  expect((await fixture.request('/api/account/profile', actor.client, { name: 'Expired change' })).status).toBe(401);
  expect((await fixture.db`SELECT name FROM users WHERE id=${actor.userId}`)[0].name).toBe('a'.repeat(120));
});

test('profile update rolls back the name when its durable audit cannot commit', async () => {
  const actor = await fixture.signup('profile-rollback');
  await fixture.db.unsafe(`CREATE FUNCTION ${fixture.schema}.reject_profile_audit() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN IF NEW.operation='user.profile.updated' THEN RAISE EXCEPTION 'Synthetic profile audit failure'; END IF; RETURN NEW; END $$`);
  await fixture.db.unsafe(`CREATE TRIGGER reject_profile_audit BEFORE INSERT ON audit_events FOR EACH ROW EXECUTE FUNCTION ${fixture.schema}.reject_profile_audit()`);
  try {
    expect((await fixture.request('/api/account/profile', actor.client, { name: 'Must roll back' })).status).toBe(503);
    expect((await fixture.request('/api/session', actor.client)).data.user.name).toBe('profile-rollback');
    expect(await fixture.db`SELECT id FROM audit_events WHERE operation='user.profile.updated' AND actor_id=${actor.userId}`).toHaveLength(0);
  } finally {
    await fixture.db.unsafe('DROP TRIGGER reject_profile_audit ON audit_events');
    await fixture.db.unsafe(`DROP FUNCTION ${fixture.schema}.reject_profile_audit()`);
  }
});

test('profile update rechecks database-clock expiry after waiting for the account row', async () => {
  const actor = await fixture.signup('profile-expiry');
  await fixture.db`UPDATE sessions SET expires_at=clock_timestamp()+interval '2 seconds' WHERE user_id=${actor.userId}`;
  let pending: ReturnType<typeof fixture.request>;
  await fixture.db.begin(async tx => {
    await tx`SELECT id FROM users WHERE id=${actor.userId} FOR UPDATE`;
    pending = fixture.request('/api/account/profile', actor.client, { name: 'Late change' });
    // Keep the actual database row locked beyond the session expiry. The
    // authenticated request must recheck once the dependent lock is released.
    await Bun.sleep(2200);
  });
  expect((await pending!).status).toBe(401);
  expect((await fixture.db`SELECT name FROM users WHERE id=${actor.userId}`)[0].name).toBe('profile-expiry');
  expect(await fixture.db`SELECT id FROM audit_events WHERE operation='user.profile.updated' AND actor_id=${actor.userId}`).toHaveLength(0);
});
