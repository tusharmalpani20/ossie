import {isDedicatedTestDatabasePath,isDedicatedTestDatabasePort} from './test-database-target';
import { afterAll, beforeAll, expect, test } from 'bun:test';
import { createHash, randomBytes } from 'node:crypto';
import { createId, type CaptureDestination } from '@ossie/shared';
import { createHttpFixture } from './http-test-fixture';
import { ApiError, authenticatedMutation, type Session } from './core';
import { startCaptureInTransaction } from './capture-start';

const http = createHttpFixture(undefined, { schemaPrefix: 'ossie_capture_start_088' });
beforeAll(async () => {
  const target = new URL(Bun.env.DATABASE_URL ?? '');
  if (target.hostname !== '127.0.0.1' || !isDedicatedTestDatabasePort(target.port) || !isDedicatedTestDatabasePath(target.pathname))
    throw Error('Require the authorized local test database.');
  await http.setup();
  console.info('Started owned capture Start schema:', http.schema);
}, 20000);
afterAll(async () => {
  await http.teardown();
  console.info('Closed owned capture Start schema:', http.schema);
});
async function scenario(kind: 'document' | 'demo', label: string) {
  const actor = await http.signup(label), org = await http.organization(actor.client, label);
  const project = await http.request(`/api/organizations/${org}/projects`, actor.client, { name: label, slug: label });
  expect(project.status).toBe(201);
  const projectId = project.data.project.id as string;
  const created = await http.request(`/api/projects/${projectId}/contents`, actor.client,
    { operationId: crypto.randomUUID(), kind, title: `  Existing ${kind} 🐙  `, summary: 'Private existing source.' });
  expect(created.status).toBe(201);
  const contentId = created.data.content.id as string, draft = created.data.draft;
  const destination: CaptureDestination = kind === 'document'
    ? { type: 'existing', kind, contentId, expectedGeneration: 1, expectedRevision: 1,
      placement: { sectionId: draft.sections[0].id, previousBlockId: null, nextBlockId: null } }
    : { type: 'existing', kind, contentId, expectedGeneration: 1, expectedRevision: 1,
      placement: { chapterId: draft.chapters[0].id, previousScreenId: null, nextScreenId: null } };
  const instanceId = (await http.request('/.well-known/ossie')).data.instance.id as string;
  const auths: Session[] = [];
  for (let login = 0; login < 2; login++) {
    const credential = randomBytes(32).toString('base64url'), verifier = randomBytes(32).toString('base64url'), code = randomBytes(32).toString('base64url');
    const hash = (value: string, encoding: 'hex' | 'base64url') => createHash('sha256').update(value).digest(encoding);
    expect((await http.request('/api/extension/authorizations', actor.client, { instanceId, operationId: crypto.randomUUID(), code,
      codeChallenge: hash(verifier, 'base64url'), credentialDigest: hash(credential, 'hex') })).status).toBe(201);
    const exchanged = await fetch(`${http.origin}/api/extension/session/exchange`, { method: 'POST',
      headers: { authorization: `Bearer ${credential}`, 'content-type': 'application/json' },
      body: JSON.stringify({ instanceId, code, codeVerifier: verifier, credential }) });
    expect(exchanged.status).toBe(201);
    const sessionId = (await exchanged.json()).session.id as string;
    const auth = (await http.db`SELECT s.id::text,s.user_id::text,s.active_organization_id::text,u.name,u.email
      FROM sessions s JOIN users u ON u.id=s.user_id WHERE s.id=${sessionId} AND s.kind='extension'`)[0] as Session;
    auths.push(auth);
  }
  const auth = auths[0]!;
  const scope = { projectId, instanceId, origin: http.origin };
  const starter = (session: Session) => (target = destination, operationId = crypto.randomUUID(), signal = new AbortController().signal) =>
    authenticatedMutation(http.db, session, tx => startCaptureInTransaction(tx, session, scope, { operationId, destination: target }, signal));
  return { actor, auth, scope, destination, contentId, start: starter(auth), secondStart: starter(auths[1]!) };
}
async function source(id: string) {
  return { content: await http.db`SELECT to_jsonb(c) row FROM contents c WHERE id=${id}`,
    draft: await http.db`SELECT to_jsonb(d) row FROM content_drafts d WHERE content_id=${id}`,
    history: await http.db`SELECT to_jsonb(h) row FROM content_history h WHERE content_id=${id} ORDER BY id` };
}
async function writes(projectId: string) {
  return { sessions: await http.db`SELECT to_jsonb(s) row FROM capture_sessions s WHERE project_id=${projectId} ORDER BY id`,
    receipts: await http.db`SELECT to_jsonb(o) row FROM capture_create_operations o WHERE project_id=${projectId} ORDER BY operation_id`,
    audit: await http.db`SELECT to_jsonb(a) row FROM audit_events a WHERE project_id=${projectId} ORDER BY id`,
    project: await http.db`SELECT revision,updated_at FROM projects WHERE id=${projectId}` };
}
async function rejected(work: () => Promise<unknown>, status: number) {
  try { await work(); throw Error('Expected refusal.'); }
  catch (error) { expect(error).toBeInstanceOf(ApiError); expect((error as ApiError).status).toBe(status); }
}

for (const kind of ['document', 'demo'] as const) test(`${kind}: real existing-target Start freezes one original without changing authoring and recovers before stale source`, async () => {
  const s = await scenario(kind, `capture-start-${kind}`), original = await source(s.contentId);
  const before = await writes(s.scope.projectId), operationId = crypto.randomUUID();
  const results = await Promise.all([s.start(s.destination, operationId), s.secondStart(s.destination, operationId)]);
  expect(results.filter(result => result.recovered)).toHaveLength(1);
  expect(results[0].captureSession.id).toBe(results[1].captureSession.id);
  expect(results[0].captureSession.destination).toEqual(s.destination);
  expect(await source(s.contentId)).toEqual(original);
  const after = await writes(s.scope.projectId);
  expect(after.sessions).toHaveLength(1); expect(after.receipts).toHaveLength(1);
  expect(after.sessions[0].row.frozen_destination).toEqual(s.destination);
  expect(after.project[0].revision).toBe(before.project[0].revision + 1);
  expect(after.audit.map((row: { row: { operation: string } }) => row.row.operation)).toEqual(['project.created', 'content.draft.created', 'capture.session.started']);
  const replacement = JSON.stringify({ ...s.destination, expectedRevision: 2 });
  await expect((async () => {
    await http.db`UPDATE capture_sessions SET frozen_destination=${replacement}::text::jsonb WHERE id=${results[0].captureSession.id}`;
  })()).rejects.toThrow('Capture destination cannot change');
  expect(await writes(s.scope.projectId)).toEqual(after);
  // Change only this owned target's metadata fence to establish recovery order.
  // A new Start must reject; exact recovery must retain the original frozen target.
  await http.db`UPDATE contents SET revision=revision+1 WHERE id=${s.contentId}`;
  await http.db`UPDATE content_drafts SET revision=revision+1 WHERE content_id=${s.contentId}`;
  const changedSource = await source(s.contentId);
  const recovered = await s.start(s.destination, operationId);
  expect(recovered.recovered).toBe(true); expect(recovered.captureSession).toEqual(results[0].captureSession);
  await rejected(() => s.start(), 409);
  const changed = { ...s.destination, expectedRevision: 2 };
  await rejected(() => s.start(changed, operationId), 409);
  expect(await source(s.contentId)).toEqual(changedSource);
  expect(await writes(s.scope.projectId)).toEqual(after);
}, 20000);

test('real existing-target Start refuses stale, foreign, missing-gap, cancelled and expired-session writes atomically', async () => {
  const s = await scenario('document', 'capture-start-fences');
  const foreign = await scenario('document', 'capture-start-foreign');
  const before = await writes(s.scope.projectId), original = await source(s.contentId);
  await rejected(() => s.start({ ...s.destination, expectedRevision: 2 }), 409);
  await rejected(() => s.start({ ...s.destination, contentId: foreign.contentId }), 404);
  await rejected(() => s.start({ ...s.destination, kind: 'demo', placement: { chapterId: createId(), previousScreenId: null, nextScreenId: null } }), 404);
  await rejected(() => s.start({ ...s.destination, kind: 'document', placement: { sectionId: createId(), previousBlockId: null, nextBlockId: null } }), 409);
  const cancelled = new AbortController(); cancelled.abort();
  await rejected(() => s.start(s.destination, crypto.randomUUID(), cancelled.signal), 408);
  await http.db`UPDATE sessions SET expires_at=clock_timestamp()-interval '1 second' WHERE id=${s.auth.id}`;
  await rejected(() => s.start(), 401);
  expect(await writes(s.scope.projectId)).toEqual(before);
  expect(await source(s.contentId)).toEqual(original);
}, 20000);
