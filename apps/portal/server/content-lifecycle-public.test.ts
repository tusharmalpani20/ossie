import {isDedicatedTestDatabasePath,isDedicatedTestDatabasePort} from './test-database-target';
import { afterAll, beforeAll, expect, test } from 'bun:test';
import { createHash, randomBytes } from 'node:crypto';
import { mkdtemp, rm } from 'node:fs/promises';
import sharp from 'sharp';
import type { ContentLifecycleReview } from '@ossie/shared';
import { createHttpFixture, type Client } from './http-test-fixture';
import { createCollaboration } from './collaboration';
import { createApi } from './api';
import { readMediaFile } from './media-storage';

// Real whole-Content lifecycle/public delivery acceptance. Synthetic capture PNGs
// are input; this fixture does not claim native UI, analytics or purge acceptance.
// Run: bun --env-file=.env.local test apps/portal/server/content-lifecycle-public.test.ts
let root: string, fixture: ReturnType<typeof createHttpFixture>;
let service: Awaited<ReturnType<typeof createCollaboration>>, server: ReturnType<typeof Bun.serve>;
beforeAll(async () => {
  const target = new URL(Bun.env.DATABASE_URL ?? '');
  if (target.hostname !== '127.0.0.1' || !isDedicatedTestDatabasePort(target.port) || !isDedicatedTestDatabasePath(target.pathname))
    throw Error('Require the authorized local test database.');
  root = await mkdtemp('/tmp/ossie-content-public-lifecycle-087-');
  fixture = createHttpFixture({ storageRoot: root }, { schemaPrefix: 'ossie_content_public_lifecycle' });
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
  console.info('Closed public Content lifecycle fixture:', JSON.stringify({ schema: fixture?.schema, storageRoot: root }));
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
const fences = (review: ContentLifecycleReview) => ({ kind: review.content.kind, expectedGeneration: review.content.generation,
  expectedRevision: review.content.revision, expectedLifecycleRevision: review.content.lifecycleRevision });
async function immutable(contentId: string, assetId: string, kind: 'document' | 'demo') {
  const publications = kind === 'document'
    ? await fixture.db`SELECT to_jsonb(p) row FROM document_publications p WHERE content_id=${contentId}`
    : await fixture.db`SELECT to_jsonb(p) row FROM demo_publications p WHERE content_id=${contentId}`;
  const links = kind === 'document'
    ? await fixture.db`SELECT to_jsonb(l) row FROM document_links l WHERE content_id=${contentId} ORDER BY id`
    : await fixture.db`SELECT to_jsonb(l) row FROM demo_links l WHERE content_id=${contentId} ORDER BY id`;
  const asset = await fixture.db`SELECT to_jsonb(a) row FROM media_assets a WHERE id=${assetId}`;
  return { publications, links, asset,
    draft: await fixture.db`SELECT to_jsonb(d) row FROM content_drafts d WHERE content_id=${contentId}`,
    history: await fixture.db`SELECT to_jsonb(h) row FROM content_history h WHERE content_id=${contentId} ORDER BY id`,
    metadata: await fixture.db`SELECT title,summary,generation,revision,creator_id,editor_id FROM contents WHERE id=${contentId}`,
    references: await fixture.db`SELECT to_jsonb(r) row FROM media_references r WHERE asset_id=${assetId} ORDER BY reference_kind,reference_id`,
    files: await Promise.all([asset[0].row.original_key, asset[0].row.thumbnail_key].map(async key => sha(await readMediaFile({ storageRoot: root, maxFileBytes: 100000 }, key)))) };
}
async function denied(path: string, assetId: string) {
  for (const suffix of ['', `/media/${assetId}`, `/media/${assetId}/original`, `/media/${assetId}/thumbnail`]) {
    const result = await request(path + suffix, { cookie: '' }); expect(result.status).toBe(404);
    expect(result.data).toEqual({ error: 'This Link is unavailable.' });
  }
}
for (const kind of ['document', 'demo'] as const) test(`${kind}: managed Content Delete pauses public delivery; Restore resumes only active unexpired Links`, async () => {
  const label = `public-lifecycle-${kind}`, actor = await fixture.signup(label), org = await fixture.organization(actor.client, label);
  const projectId = (await fixture.request(`/api/organizations/${org}/projects`, actor.client, { name: label, slug: label })).data.project.id as string;
  const credential = await login(actor.client), start = await extension(`/projects/${projectId}/capture-sessions`, credential, { operationId: crypto.randomUUID(), kind });
  expect(start.status).toBe(201); const captured = await upload(start.data.captureSession.id, credential, 'purple');
  const finished = await extension(`/capture-sessions/${start.data.captureSession.id}/finish`, credential, { operationId: crypto.randomUUID(), revision: 2,
    destination: { type: 'new', kind }, title: 'Private lifecycle source', summary: 'Retained immutable copy',
    actions: [{ actionId: captured.action.id, instruction: 'Original instructions', altText: 'Original pixels' }] });
  expect(finished.status).toBe(201); const contentId = finished.data.content.id as string;
  const detail = await fixture.request(`/api/contents/${contentId}`, actor.client), published = await request(`/api/contents/${contentId}/publication-operations/${crypto.randomUUID()}`, actor.client,
    { generation: 1, revision: 1, draftDigest: sha(JSON.stringify(detail.data.draft)) }); expect(published.status).toBe(200);
  const publicationId = published.data.operation.publication.id as string;
  async function link(slug: string, expiresAt: string | null) {
    const result = await request(`/api/contents/${contentId}/link-operations/${crypto.randomUUID()}`, actor.client,
      { publicationId, name: 'Private reporting label', slug, expiresAt }); expect(result.status).toBe(200); return result.data.operation.link;
  }
  await link('active', null); const revoked = await link('revoked', null);
  expect((await request(`/api/contents/${contentId}/link-revoke-operations/${crypto.randomUUID()}`, actor.client, { linkId: revoked.id, revision: 1 })).status).toBe(200);
  const expiresAt = new Date(Date.now() + 1200).toISOString(); await link('expiring', expiresAt);
  const path = `/api/public/links/${label}/${label}/active`, expiring = path.replace('/active', '/expiring'), revokedPath = path.replace('/active', '/revoked');
  const original = await request(path, { cookie: '' }); expect(original.status).toBe(200); expect(original.data.kind).toBe(kind);
  expect((await request(expiring, { cookie: '' })).status).toBe(200); await denied(revokedPath, captured.asset.id); await denied(path.replace('/active', '/unknown'), captured.asset.id);
  const pin = await immutable(contentId, captured.asset.id, kind); expect(pin.references).toHaveLength(3);
  const review = await request(`/api/contents/${contentId}/lifecycle?kind=${kind}`, actor.client); expect(review.status).toBe(200);
  expect(review.data.dependencies).toMatchObject({ referencedMedia: 1, historyVersions: 1, publications: 1, links: 3 });
  const deletePath = `/api/contents/${contentId}/lifecycle-delete-operations/${crypto.randomUUID()}`;
  const deleteProposal = { ...fences(review.data), confirmationTitle: review.data.content.title, dependencies: review.data.dependencies };
  const deleted = await request(deletePath, actor.client, deleteProposal); expect(deleted.status).toBe(200);
  await denied(path, captured.asset.id); await denied(expiring, captured.asset.id);
  expect(await immutable(contentId, captured.asset.id, kind)).toEqual(pin);
  expect((await fixture.request(`/api/projects/${projectId}/media/${captured.asset.id}/delete`, actor.client, { revision: 1 })).status).toBe(409);
  // A real Link deadline passes while its Content remains managed-deleted.
  await Bun.sleep(Math.max(1, Date.parse(expiresAt) - Date.now() + 30));
  const restorePath = `/api/contents/${contentId}/lifecycle-restore-operations/${crypto.randomUUID()}`, restoreProposal = fences(deleted.data.review);
  const restored = await request(restorePath, actor.client, restoreProposal); expect(restored.status).toBe(200);
  expect((await request(path, { cookie: '' })).data).toEqual(original.data);
  for (const variant of ['original', 'thumbnail']) {
    const response = await fetch(`${server.url.origin}${path}/media/${captured.asset.id}/${variant}`); expect(response.status).toBe(200);
    const bytes = new Uint8Array(await response.arrayBuffer());
    expect(sha(bytes)).toBe(pin.files[variant === 'original' ? 0 : 1]); if (variant === 'original') expect(Buffer.from(bytes)).toEqual(captured.bytes);
  }
  await denied(revokedPath, captured.asset.id); await denied(expiring, captured.asset.id);
  expect(await immutable(contentId, captured.asset.id, kind)).toEqual(pin);
  const audit = await fixture.db`SELECT id,operation,summary FROM audit_events WHERE project_id=${projectId} ORDER BY id`;
  const project = await fixture.db`SELECT revision FROM projects WHERE id=${projectId}`;
  for (const [endpoint, body, receipt] of [[deletePath, deleteProposal, deleted.data.operation], [restorePath, restoreProposal, restored.data.operation]] as const) {
    const checked = await request(`${endpoint}?kind=${kind}`, actor.client); expect(checked.status).toBe(200); expect(checked.data.operation).toEqual(receipt); expect(checked.data.review.content.deletedAt).toBeNull();
    const replay = await request(endpoint, actor.client, body); expect(replay.status).toBe(200); expect(replay.data.operation).toEqual(receipt); expect(replay.data.review.content.deletedAt).toBeNull();
  }
  expect(await fixture.db`SELECT id,operation,summary FROM audit_events WHERE project_id=${projectId} ORDER BY id`).toEqual(audit);
  expect(await fixture.db`SELECT revision FROM projects WHERE id=${projectId}`).toEqual(project);
  expect(await fixture.db`SELECT operation_id FROM content_lifecycle_operations WHERE content_id=${contentId}`).toHaveLength(2);
  expect(audit.filter((row: { operation: string }) => row.operation === `content.${kind}.deleted` || row.operation === `content.${kind}.restored`)).toHaveLength(2);
  expect(await immutable(contentId, captured.asset.id, kind)).toEqual(pin);
}, 20000);
