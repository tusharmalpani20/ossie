import {isDedicatedTestDatabasePath,isDedicatedTestDatabasePort} from './test-database-target';
import { purgeExpiredProjects } from './project-maintenance';
import { afterAll, beforeAll, expect, test } from 'bun:test';
import { createHash, randomBytes } from 'node:crypto';
import { mkdtemp, rm } from 'node:fs/promises';
import sharp from 'sharp';
import type { ContentLifecycleReview } from '@ossie/shared';
import { createHttpFixture, type Client } from './http-test-fixture';
import { createCollaboration } from './collaboration';
import { createApi } from './api';
import { readMediaFile, cleanupMediaFiles, mediaStorageConfig } from './media-storage';
import { seedStepScreenshotCaptureReceipt } from './step-screenshot-capture-lifecycle-test-fixture';

// Mixed current-schema cleanup acceptance, with real HTTP synthetic capture input.
// Deadline advancement below is isolated test setup, not a thirty-day wait.
// Run: bun --env-file=.env.local test apps/portal/server/project-purge-mixed.test.ts
let root: string, fixture: ReturnType<typeof createHttpFixture>;
let service: Awaited<ReturnType<typeof createCollaboration>>, server: ReturnType<typeof Bun.serve>;
beforeAll(async () => {
  const target = new URL(Bun.env.DATABASE_URL ?? '');
  if (target.hostname !== '127.0.0.1' || !isDedicatedTestDatabasePort(target.port) || !isDedicatedTestDatabasePath(target.pathname))
    throw Error('Require the authorized local test database.');
  root = await mkdtemp('/tmp/ossie-mixed-project-purge-087-');
  fixture = createHttpFixture({ storageRoot: root }, { schemaPrefix: 'ossie_mixed_project_purge' });
  await fixture.setup(); service = await createCollaboration(fixture.db, fixture.origin, { storageRoot: root });
  const api = createApi(fixture.db, fixture.origin, { storageRoot: root }, service);
  server = Bun.serve({ hostname: '127.0.0.1', port: 0, websocket: service.adapter.websocket,
    fetch(req, listener) { return new URL(req.url).pathname.startsWith('/api/collaboration/') ? service.adapter.handleUpgrade(req, listener) : api(req); } });
});
afterAll(async () => {
  try { await service?.close(); } finally {
    server?.stop(true);
    try { await fixture?.teardown(); } finally { if (root) await rm(root, { recursive: true, force: true }); }
  }
  console.info('Closed mixed Project purge fixture:', JSON.stringify({ schema: fixture?.schema, storageRoot: root }));
});
async function request(path: string, client: Client, body?: object) {
  const response = await fetch(new URL(path, server.url), { method: body ? 'POST' : 'GET',
    headers: { cookie: client.cookie, ...(body ? { Origin: fixture.origin, 'Content-Type': 'application/json' } : {}) },
    ...(body ? { body: JSON.stringify(body) } : {}) });
  return { status: response.status, data: await response.json() };
}
async function extension(path: string, credential: string, body?: object) {
  const response = await fetch(`${server.url.origin}/api/extension${path}`, { method: body ? 'POST' : 'GET',
    headers: { Authorization: `Bearer ${credential}`, ...(body ? { 'Content-Type': 'application/json' } : {}) },
    ...(body ? { body: JSON.stringify(body) } : {}) });
  return { status: response.status, data: await response.json() };
}
async function login(client: Client) {
  const credential = randomBytes(32).toString('base64url'), verifier = randomBytes(32).toString('base64url'), code = randomBytes(32).toString('base64url');
  const instanceId = (await fixture.request('/.well-known/ossie')).data.instance.id;
  expect((await fixture.request('/api/extension/authorizations', client, { instanceId, operationId: crypto.randomUUID(), code,
    codeChallenge: createHash('sha256').update(verifier).digest('base64url'), credentialDigest: createHash('sha256').update(credential).digest('hex') })).status).toBe(201);
  expect((await extension('/session/exchange', credential, { instanceId, code, codeVerifier: verifier, credential })).status).toBe(201);
  return credential;
}
async function upload(sessionId: string, credential: string, color: string) {
  const bytes = await sharp({ create: { width: 16, height: 12, channels: 4, background: color } }).png().toBuffer();
  const form = new FormData(); form.set('screenshot', new File([new Uint8Array(bytes)], 'synthetic.png', { type: 'image/png' }));
  form.set('metadata', JSON.stringify({ instruction: 'Synthetic original', pageTitle: 'Synthetic', sourceUrl: 'https://example.test/private',
    viewport: { width: 800, height: 600 }, click: { x: .25, y: .75 }, target: { tag: 'button', role: 'button' }, capturedAt: new Date().toISOString() }));
  const response = await fetch(`${server.url.origin}/api/extension/capture-sessions/${sessionId}/actions/${crypto.randomUUID()}`, { method: 'POST', headers: { Authorization: `Bearer ${credential}` }, body: form });
  expect(response.status).toBe(201); return { ...await response.json(), bytes };
}
const sha = (value: string | Uint8Array) => createHash('sha256').update(value).digest('hex');
const children = ['project_memberships', 'contents', 'content_drafts', 'content_history', 'media_assets', 'media_references',
  'capture_sessions', 'capture_actions', 'capture_derivative_assets', 'document_publications', 'demo_publications',
  'document_links', 'demo_links', 'document_link_visits', 'document_link_events', 'demo_link_visits', 'demo_link_events', 'audit_events'];
const receipts = ['project_create_operations', 'capture_create_operations', 'capture_action_operations', 'capture_finish_operations',
  'capture_redaction_operations', 'content_lifecycle_operations', 'document_publication_operations', 'demo_publication_operations',
  'document_link_operations', 'demo_link_operations', 'step_screenshot_capture_operations'];
async function snapshot(projectId: string) {
  const rows: Record<string, unknown> = { project: await fixture.db`SELECT to_jsonb(p) row FROM projects p WHERE id=${projectId}` };
  for (const table of [...children, ...receipts]) rows[table] = await fixture.db.unsafe(`SELECT to_jsonb(r) row FROM ${table} r WHERE project_id=$1::ulid ORDER BY to_jsonb(r)::text`, [projectId]);
  const files = await fixture.db`SELECT original_key,thumbnail_key FROM media_assets WHERE project_id=${projectId} ORDER BY id`;
  rows.files = await Promise.all(files.flatMap((row: { original_key: string; thumbnail_key: string }) => [row.original_key, row.thumbnail_key]).map(async (key: string) => ({ key, sha: sha(await readMediaFile({ storageRoot: root, maxFileBytes: 100000 }, key)) })));
  return rows;
}
async function captured(actor: Awaited<ReturnType<typeof fixture.signup>>, credential: string, projectId: string, label: string, kind: 'document' | 'demo') {
  const start = await extension(`/projects/${projectId}/capture-sessions`, credential, { operationId: crypto.randomUUID(), kind }); expect(start.status).toBe(201);
  const sessionId = start.data.captureSession.id as string, original = await upload(sessionId, credential, 'purple'), redactionId = crypto.randomUUID();
  const redacted = await extension(`/capture-sessions/${sessionId}/redactions/${redactionId}`, credential,
    { actionId: original.action.id, sourceAssetId: original.asset.id, region: { x: .25, y: .25, width: .5, height: .5 }, confirmation: true }); expect(redacted.status).toBe(201);
  const finished = await extension(`/capture-sessions/${sessionId}/finish`, credential, { operationId: crypto.randomUUID(), revision: 2,
    destination: { type: 'new', kind }, title: `Private ${kind}`, summary: 'Retained source', actions: [
      { actionId: original.action.id, instruction: 'Finish this flow', altText: 'Removed pixels', redactionOperationId: redactionId }] }); expect(finished.status).toBe(201);
  const contentId = finished.data.content.id as string, detail = await fixture.request(`/api/contents/${contentId}`, actor.client);
  const publication = await request(`/api/contents/${contentId}/publication-operations/${crypto.randomUUID()}`, actor.client,
    { generation: 1, revision: 1, draftDigest: sha(JSON.stringify(detail.data.draft)) }); expect(publication.status).toBe(200);
  const linked = await request(`/api/contents/${contentId}/link-operations/${crypto.randomUUID()}`, actor.client,
    { publicationId: publication.data.operation.publication.id, name: 'Private reporting label', slug: kind, expiresAt: null }); expect(linked.status).toBe(200);
  const path = `/api/public/links/${label}/${projectId === targetProject ? 'mixed-target' : 'mixed-control'}/${kind}`, visitKey = randomBytes(32).toString('hex');
  const analyticsPath = kind === 'document' ? path.replace('/links/', '/documents/') : path;
  const ingest = (body: object) => fetch(`${server.url.origin}${analyticsPath}/analytics`, { method: 'POST', headers: { Origin: fixture.origin,
    'Content-Type': 'application/json', 'sec-fetch-site': 'same-origin', 'sec-fetch-mode': 'cors', 'sec-fetch-dest': 'empty', 'user-agent': 'Ossie synthetic browser test' }, body: JSON.stringify(body) });
  expect((await request(path, { cookie: '' })).status).toBe(200); expect((await ingest({ kind: 'view', visitKey })).status).toBe(204);
  if (kind === 'document') { const step = detail.data.draft.sections[0].blocks[0]; expect((await ingest({ kind: 'reached', visitKey, stepId: step.id })).status).toBe(204); }
  else { const screen = detail.data.draft.chapters[0].screens[0], guide = screen.overlays[0]; expect((await ingest({ kind: 'reached', visitKey, screenId: screen.id })).status).toBe(204); expect((await ingest({ kind: 'finish', visitKey, screenId: screen.id, guideId: guide.id })).status).toBe(204); }
  return { contentId, sessionId, redactionId, path, assetId: redacted.data.operation.assetId as string, originalAssetId: original.asset.id as string,
    redactionQuery: new URLSearchParams({ actionId: original.action.id, sourceAssetId: original.asset.id, proposalDigest: redacted.data.operation.proposalDigest }).toString() };
}
let targetProject: string;
test('mixed Project purge atomically strips private receipts/copies/analytics, drains media and preserves another Project', async () => {
  const label = 'mixed-purge-org', actor = await fixture.signup(label), org = await fixture.organization(actor.client, label), credential = await login(actor.client);
  async function project(slug: string) { const result = await fixture.request(`/api/organizations/${org}/projects`, actor.client, { name: slug, slug, operationId: crypto.randomUUID() }); expect(result.status).toBe(201); return result.data.project.id as string; }
  targetProject = await project('mixed-target'); const controlProject = await project('mixed-control');
  const document = await captured(actor, credential, targetProject, label, 'document'), demo = await captured(actor, credential, targetProject, label, 'demo');
  const control = await captured(actor, credential, controlProject, label, 'document');
  for (const [projectId, source] of [[targetProject, document], [controlProject, control]] as const)
    await seedStepScreenshotCaptureReceipt(fixture.db, { actorId: actor.userId, projectId, contentId: source.contentId,
      assetId: source.originalAssetId, origin: fixture.origin });
  const controlBefore = await snapshot(controlProject);
  const controlPublic = await request(control.path, { cookie: '' });
  const review = await request(`/api/contents/${document.contentId}/lifecycle?kind=document`, actor.client); expect(review.status).toBe(200);
  const fences = (value: ContentLifecycleReview) => ({ kind: value.content.kind, expectedGeneration: value.content.generation, expectedRevision: value.content.revision, expectedLifecycleRevision: value.content.lifecycleRevision });
  const deletion = await request(`/api/contents/${document.contentId}/lifecycle-delete-operations/${crypto.randomUUID()}`, actor.client,
    { ...fences(review.data), confirmationTitle: review.data.content.title, dependencies: review.data.dependencies }); expect(deletion.status).toBe(200);
  expect((await request(`/api/contents/${document.contentId}/lifecycle-restore-operations/${crypto.randomUUID()}`, actor.client, fences(deletion.data.review))).status).toBe(200);
  const projectReview = await fixture.request(`/api/projects/${targetProject}/lifecycle`, actor.client); expect(projectReview.status).toBe(200);
  expect(projectReview.data.dependencies).toMatchObject({ documents: 1, demos: 1, publications: 2, sharedLinks: 2, analyticsEvents: 6, captureSessions: 2 });
  expect((await fixture.request(`/api/projects/${targetProject}/delete`, actor.client, { revision: projectReview.data.project.revision, confirmationName: 'mixed-target', dependencies: projectReview.data.dependencies })).status).toBe(200);
  // Explicit clock setup: only this already-deleted disposable Project is due.
  await fixture.db`UPDATE projects SET deleted_at=clock_timestamp()-interval '31 days',recovery_deadline=clock_timestamp()-interval '1 day' WHERE id=${targetProject}`;
  const before = await snapshot(targetProject), queueBefore = await fixture.db`SELECT * FROM media_file_cleanup ORDER BY storage_key`;
  await fixture.db.unsafe('CREATE TABLE owned_future_reference(project_id ulid NOT NULL REFERENCES projects(id))');
  await fixture.db`INSERT INTO owned_future_reference(project_id) VALUES(${targetProject})`;
  try { expect(await purgeExpiredProjects(fixture.db, 1)).toEqual({ purged: 0, failed: 1 }); expect(await snapshot(targetProject)).toEqual(before); expect(await snapshot(controlProject)).toEqual(controlBefore); expect(await fixture.db`SELECT * FROM media_file_cleanup ORDER BY storage_key`).toEqual(queueBefore); }
  finally { await fixture.db.unsafe('DROP TABLE owned_future_reference'); }
  expect(await purgeExpiredProjects(fixture.db, 1)).toEqual({ purged: 1, failed: 0 });
  expect(await fixture.db`SELECT id FROM projects WHERE id=${targetProject}`).toHaveLength(0);
  for (const table of children) expect(await fixture.db.unsafe(`SELECT 1 FROM ${table} WHERE project_id=$1::ulid`, [targetProject])).toHaveLength(0);
  for (const table of receipts) {
    const previous = before[table] as { row: Record<string, unknown> }[]; expect(previous.length).toBeGreaterThan(0);
    for (const entry of previous) { const rows = await fixture.db.unsafe(`SELECT to_jsonb(r) row FROM ${table} r WHERE id=$1::ulid`, [entry.row.id as string]); expect(rows).toHaveLength(1);
      const tombstone = rows[0].row; expect(tombstone.actor_id).toBe(entry.row.actor_id); expect(tombstone.operation_id).toBe(entry.row.operation_id);
      for (const [key, value] of Object.entries(tombstone)) if (!['id', 'actor_id', 'operation_id', 'created_at'].includes(key)) expect(value).toBeNull(); }
  }
  const reservations = await fixture.db`SELECT link_slug FROM public_document_paths WHERE organization_slug=${label} AND project_slug='mixed-target' ORDER BY link_slug`;
  expect(reservations.map((row: { link_slug: string }) => row.link_slug)).toEqual(['demo', 'document']);
  for (const s of [document, demo]) { const publicResult = await request(s.path, { cookie: '' }); expect(publicResult).toEqual({ status: 404, data: { error: 'This Link is unavailable.' } });
    expect((await fixture.request(`/api/contents/${s.contentId}`, actor.client)).status).toBe(404); expect((await extension(`/capture-sessions/${s.sessionId}`, credential)).status).toBe(404);
    const lateRedaction = await extension(`/capture-sessions/${s.sessionId}/redactions/${s.redactionId}?${s.redactionQuery}`, credential);
    expect([404, 410]).toContain(lateRedaction.status); expect(lateRedaction.data).not.toHaveProperty('operation'); }
  const ownedFiles = before.files as { key: string; sha: string }[];
  expect((await fixture.db`SELECT storage_key FROM media_file_cleanup ORDER BY storage_key`).map((row: { storage_key: string }) => row.storage_key)).toEqual(ownedFiles.map(file => file.key).sort());
  expect(await cleanupMediaFiles(fixture.db, mediaStorageConfig({ storageRoot: root }))).toEqual({ removed: ownedFiles.length, failed: 0 });
  expect(await fixture.db`SELECT storage_key FROM media_file_cleanup`).toHaveLength(0);
  for (const file of ownedFiles) expect(await Bun.file(`${root}/${file.key}`).exists()).toBe(false);
  expect(await snapshot(controlProject)).toEqual(controlBefore); expect(await request(control.path, { cookie: '' })).toEqual(controlPublic);
  expect(await purgeExpiredProjects(fixture.db, 1)).toEqual({ purged: 0, failed: 0 });
}, 20000);
