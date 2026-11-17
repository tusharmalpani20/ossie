import {isDedicatedTestDatabasePath,isDedicatedTestDatabasePort} from './test-database-target';
import { afterAll, beforeAll, expect, test } from 'bun:test';
import { createHash, randomBytes } from 'node:crypto';
import { mkdtemp, rm } from 'node:fs/promises';
import sharp from 'sharp';
import type { ContentLifecycleReview } from '@ossie/shared';
import { createHttpFixture, type Client } from './http-test-fixture';
import { createCollaboration } from './collaboration';
import { createApi } from './api';

// Actual PostgreSQL and authenticated HTTP acceptance for plans105–107/113.
// This proves route/query behavior, not native extension or mounted UI behavior.
// Run: bun --env-file=.env.local test apps/portal/server/overview-recents-live.test.ts
let root: string, fixture: ReturnType<typeof createHttpFixture>;
let service: Awaited<ReturnType<typeof createCollaboration>>, server: ReturnType<typeof Bun.serve>;
beforeAll(async () => {
  const target = new URL(Bun.env.DATABASE_URL ?? '');
  if (target.hostname !== '127.0.0.1' || !isDedicatedTestDatabasePort(target.port) || !isDedicatedTestDatabasePath(target.pathname))
    throw Error('Require the authorized local test database.');
  root = await mkdtemp('/tmp/ossie-overview-recents-113-');
  fixture = createHttpFixture({ storageRoot: root }, { schemaPrefix: 'ossie_overview_recents' });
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
  console.info('Closed overview recents fixture:', JSON.stringify({ schema: fixture?.schema, storageRoot: root }));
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
const sha = (value: string) => createHash('sha256').update(value).digest('hex');
type Record = { id: string; projectId: string; kind: 'document' | 'demo'; title: string; updatedAt: string; hasPublication: boolean; count: number };
async function pins() {
  const result: { table: string; rows: unknown }[] = [];
  // Application row snapshots exclude session last-seen and the collaboration lease.
  for (const table of ['organizations', 'organization_memberships', 'projects', 'project_memberships', 'contents', 'content_drafts', 'content_history',
    'media_assets', 'media_references', 'capture_sessions', 'capture_actions', 'capture_create_operations', 'capture_action_operations', 'capture_finish_operations', 'document_publications', 'demo_publications', 'document_links', 'demo_links', 'audit_events'])
    result.push({ table, rows: await fixture.db.unsafe(`SELECT to_jsonb(r) row FROM ${table} r ORDER BY to_jsonb(r)::text`) });
  return result;
}
const expectedRecent = (rows: Record[]) => rows.map(row => ({ id: row.id, projectId: row.projectId, kind: row.kind, title: row.title,
  updatedAt: row.updatedAt, hasPublication: row.hasPublication, ...(row.kind === 'document' ? { stepCount: row.count } : { screenCount: row.count }) }));
function denied(result: { status: number; data: unknown }, status: number, error: string) {
  expect(result.status).toBe(status); expect(result.data).toEqual({ error });
}
function ordered(rows: Record[]) { return [...rows].sort((a, b) => b.updatedAt.localeCompare(a.updatedAt) || b.id.localeCompare(a.id)).slice(0, 6); }
async function overview(path: string, client: Client) {
  const response = await fetch(`${server.url.origin}${path}`, { headers: { cookie: client.cookie } });
  expect(response.headers.get('Cache-Control')).toBe('no-store, private'); expect(response.status).toBe(200); return response.json();
}
test('actual home snapshots and Bearer recents enforce tenant/role/lifecycle filters, minimal DTOs and millisecond ties', async () => {
  const admin = await fixture.signup('overview-admin'), org = await fixture.organization(admin.client, 'overview-team');
  expect(await overview(`/api/organizations/${org}/overview`, admin.client)).toEqual({ organizationId: org, totals: { projects: 0, documents: 0, demos: 0, members: 1 }, recent: [] });
  const member = await fixture.signup('overview-member'), orgOnly = await fixture.signup('overview-org-only'), otherOwner = await fixture.signup('overview-other-owner');
  for (const user of [member, orgOnly, otherOwner]) { const invitation = await fixture.invite(admin.client, org); expect((await fixture.request(`/api/invitations/${invitation.token}/accept`, user.client, {})).status).toBe(200); }
  async function project(client: Client, organizationId: string, label: string) { const response = await fixture.request(`/api/organizations/${organizationId}/projects`, client, { name: label, slug: label }); expect(response.status).toBe(201); return response.data.project.id as string; }
  const projectId = await project(admin.client, org, 'overview-main'), otherProject = await project(otherOwner.client, org, 'overview-private');
  expect(await fixture.db`SELECT user_id FROM project_memberships WHERE project_id=${otherProject} AND user_id=${admin.userId}`).toHaveLength(0);
  expect((await fixture.request(`/api/projects/${projectId}/members`, admin.client, { userId: member.userId })).status).toBe(200);
  const memberCredential = await login(member.client), adminCredential = await login(admin.client), orgOnlyCredential = await login(orgOnly.client);
  const projectPath = `/api/projects/${projectId}/overview`, orgPath = `/api/organizations/${org}/overview`, recentPath = `/projects/${projectId}/recent-contents`;
  expect(await overview(projectPath, member.client)).toMatchObject({ projectId, totals: { documents: 0, demos: 0, mediaAssets: 0, activeLinks: 0 }, recent: [], workflow: { publishedGuides: 0, work: [], expiringLinks: [] } });
  expect((await extension(recentPath, memberCredential)).data).toEqual({ projectId, items: [] });
  const records: Record[] = [];
  async function blank(pid: string, owner: Client, kind: 'document' | 'demo', title: string) {
    const saved = await fixture.request(`/api/projects/${pid}/contents`, owner, { operationId: crypto.randomUUID(), kind, title, summary: 'Private prose must not appear in overview' }); expect(saved.status).toBe(201);
    const row: Record = { id: saved.data.content.id, projectId: pid, kind, title, updatedAt: '2026-10-08T12:34:56.123Z', hasPublication: false, count: 0 }; records.push(row); return row;
  }
  async function capture(kind: 'document' | 'demo', title: string) {
    const started = await extension(`/projects/${projectId}/capture-sessions`, adminCredential, { operationId: crypto.randomUUID(), kind }); expect(started.status).toBe(201);
    const input = await upload(started.data.captureSession.id, adminCredential, kind === 'document' ? 'orange' : 'green');
    const saved = await extension(`/capture-sessions/${started.data.captureSession.id}/finish`, adminCredential, { operationId: crypto.randomUUID(), revision: 2,
      destination: { type: 'new', kind }, title, summary: 'Private capture prose', actions: [{ actionId: input.action.id, instruction: 'Private instruction', altText: 'Private alternative text' }] }); expect(saved.status).toBe(201);
    const row: Record = { id: saved.data.content.id, projectId, kind, title, updatedAt: '2026-10-08T12:34:56.123Z', hasPublication: false, count: 1 }; records.push(row); return row;
  }
  async function publish(row: Record) { const detail = await fixture.request(`/api/contents/${row.id}`, admin.client);
    const result = await request(`/api/contents/${row.id}/publication-operations/${crypto.randomUUID()}`, admin.client, { generation: 1, revision: 1, draftDigest: sha(JSON.stringify(detail.data.draft)) }); expect(result.status).toBe(200); row.hasPublication = true; return result.data.operation.publication.id as string; }
  async function link(row: Record, publicationId: string, slug: string, expiresAt: string | null = null) { const result = await request(`/api/contents/${row.id}/link-operations/${crypto.randomUUID()}`, admin.client, { publicationId, name: 'Private Link report label', slug, expiresAt }); expect(result.status).toBe(200); return result.data.operation.link; }
  // Make an unpublished blank the oldest tied ID, so both published kinds remain
  // inside the six-row response while the seventh active item is still excluded.
  await blank(projectId, admin.client, 'document', 'Unpublished Document 0');
  const capturedDoc = await capture('document', 'Published Document'), capturedDemo = await capture('demo', 'Published Demo');
  const docPub = await publish(capturedDoc), demoPub = await publish(capturedDemo);
  await link(capturedDoc, docPub, 'active-document'); await link(capturedDoc, docPub, 'second-active-document'); await link(capturedDemo, demoPub, 'active-demo');
  const revoked = await link(capturedDoc, docPub, 'revoked'); expect((await request(`/api/contents/${capturedDoc.id}/link-revoke-operations/${crypto.randomUUID()}`, admin.client, { linkId: revoked.id, revision: 1 })).status).toBe(200);
  const expiresAt = new Date(Date.now() + 600).toISOString(); await link(capturedDemo, demoPub, 'expired', expiresAt);
  for (let n = 1; n < 3; n++) await blank(projectId, admin.client, 'document', `Unpublished Document ${n}`);
  for (let n = 0; n < 2; n++) await blank(projectId, admin.client, 'demo', `Unpublished Demo ${n}`);
  const deletedContent = await capture('document', 'Deleted private Content'), deletedPub = await publish(deletedContent); await link(deletedContent, deletedPub, 'deleted-content-link');
  const lifecycle = await request(`/api/contents/${deletedContent.id}/lifecycle?kind=document`, admin.client); expect(lifecycle.status).toBe(200);
  const review = lifecycle.data as ContentLifecycleReview;
  expect((await request(`/api/contents/${deletedContent.id}/lifecycle-delete-operations/${crypto.randomUUID()}`, admin.client, { kind: 'document', expectedGeneration: review.content.generation,
    expectedRevision: review.content.revision, expectedLifecycleRevision: review.content.lifecycleRevision, confirmationTitle: review.content.title, dependencies: review.dependencies })).status).toBe(200);
  const sibling = [await blank(otherProject, otherOwner.client, 'document', 'Sibling private Document'), await blank(otherProject, otherOwner.client, 'demo', 'Sibling private Demo')];
  sibling.forEach(row => row.updatedAt = '2026-10-08T12:34:56.124Z');
  const deletedProject = await project(admin.client, org, 'overview-deleted'); await blank(deletedProject, admin.client, 'demo', 'Deleted Project private Demo');
  const deletedReview = await fixture.request(`/api/projects/${deletedProject}/lifecycle`, admin.client); expect((await fixture.request(`/api/projects/${deletedProject}/delete`, admin.client,
    { revision: deletedReview.data.project.revision, confirmationName: 'overview-deleted', dependencies: deletedReview.data.dependencies })).status).toBe(200);
  const foreignOrg = await fixture.organization(admin.client, 'overview-foreign'), foreignProject = await project(admin.client, foreignOrg, 'overview-foreign-project');
  await blank(foreignProject, admin.client, 'document', 'Foreign tenant private label');
  // Declared clock fixture: actual PostgreSQL microseconds differ while the wire
  // milliseconds tie. Reverse microsecond order against IDs to expose wrong precision.
  const active = records.filter(row => row.projectId === projectId && row.id !== deletedContent.id);
  expect(active).toHaveLength(7);
  const ascendingIds = [...active].sort((a, b) => a.id.localeCompare(b.id));
  for (let n = 0; n < ascendingIds.length; n++) await fixture.db`UPDATE contents SET updated_at=${`2026-10-08T12:34:56.123${String(999 - n).padStart(3, '0')}Z`}::timestamptz WHERE id=${ascendingIds[n]!.id}`;
  for (const row of sibling) await fixture.db`UPDATE contents SET updated_at='2026-10-08T12:34:56.124001Z'::timestamptz WHERE id=${row.id}`;
  await Bun.sleep(Math.max(1, Date.parse(expiresAt) - Date.now() + 30));
  const before = await pins(), recent = expectedRecent(ordered(active));
  const memberProject = await overview(projectPath, member.client); expect(memberProject).toMatchObject({ projectId, totals: { documents: 4, demos: 3, mediaAssets: 2, activeLinks: 3 }, recent, workflow: { publishedGuides: 2, expiringLinks: [] } });
  expect(memberProject.workflow.work).toEqual(expectedRecent(ordered(active.filter(row => !row.hasPublication))).map(row => ({ ...row, updatedBy: { id: admin.userId, name: 'overview-admin' }, publicationState: 'unpublished' })));
  expect(await overview(projectPath, admin.client)).toMatchObject({ ...memberProject, workflow: { ...memberProject.workflow, asOf: expect.any(String) } });
  const extensionRecent = await extension(recentPath, memberCredential); expect(extensionRecent.status).toBe(200); expect(extensionRecent.data).toEqual({ projectId, items: recent });
  expect(extensionRecent.data.items.filter((row: { hasPublication: boolean }) => row.hasPublication).map((row: { kind: string }) => row.kind).sort()).toEqual(['demo', 'document']);
  const minimalKeys = ['id', 'projectId', 'kind', 'title', 'updatedAt', 'hasPublication'];
  for (const row of extensionRecent.data.items) expect(Object.keys(row).sort()).toEqual([...minimalKeys, row.kind === 'document' ? 'stepCount' : 'screenCount'].sort());
  const orgRecent = (rows: Record[]) => ordered(rows).map(row => ({ id: row.id, projectId: row.projectId, projectName: row.projectId === projectId ? 'overview-main' : 'overview-private', kind: row.kind, title: row.title, updatedAt: row.updatedAt }));
  expect(await overview(orgPath, member.client)).toEqual({ organizationId: org, totals: { projects: 1, documents: 4, demos: 3, members: 4 }, recent: orgRecent(active) });
  expect(await overview(orgPath, admin.client)).toEqual({ organizationId: org, totals: { projects: 2, documents: 5, demos: 4, members: 4 }, recent: orgRecent([...active, ...sibling]) });
  expect(await overview(orgPath, orgOnly.client)).toEqual({ organizationId: org, totals: { projects: 0, documents: 0, demos: 0, members: 4 }, recent: [] });
  const projectListPath = `/api/organizations/${org}/projects?overview=1&pageSize=25&page=1`;
  const memberList = await fixture.request(projectListPath, member.client);
  expect(memberList.status).toBe(200);
  expect(memberList.data.items.map((row: {id: string}) => row.id)).toEqual([projectId]);
  expect(memberList.data.items[0].overview).toEqual({ documents: 4, demos: 3, sharedGuides: 2, lastContentUpdatedAt: '2026-10-08T12:34:56.123Z' });
  const adminList = await fixture.request(projectListPath, admin.client);
  expect(adminList.status).toBe(200);
  expect(adminList.data.items.map((row: {id: string}) => row.id).sort()).toEqual([projectId, otherProject].sort());
  expect(adminList.data.items.find((row: {id: string}) => row.id === otherProject).overview).toEqual({ documents: 1, demos: 1, sharedGuides: 0, lastContentUpdatedAt: '2026-10-08T12:34:56.124Z' });
  const orgOnlyList = await fixture.request(projectListPath, orgOnly.client);
  expect(orgOnlyList.status).toBe(200); expect(orgOnlyList.data.items).toEqual([]);

  denied(await request(projectPath, orgOnly.client), 404, 'This Project is unavailable.'); denied(await extension(recentPath, orgOnlyCredential), 404, 'This Project is unavailable.');
  expect((await request(`/api/projects/${otherProject}/overview`, member.client)).status).toBe(404); expect((await extension(`/projects/${otherProject}/recent-contents`, memberCredential)).status).toBe(404);
  denied(await request(`/api/organizations/${foreignOrg}/overview`, member.client), 403, 'This Organization is unavailable.'); expect((await extension(`/projects/${foreignProject}/recent-contents`, memberCredential)).status).toBe(404);
  denied(await request(`/api/projects/${deletedProject}/overview`, admin.client), 404, 'This Project is unavailable.'); expect((await extension(`/projects/${deletedProject}/recent-contents`, adminCredential)).status).toBe(404);
  expect((await request(`/api/extension${recentPath}`, member.client)).status).toBe(401);
  expect((await extension(`${recentPath}?limit=6`, memberCredential)).status).toBe(422); expect((await request(`${projectPath}?limit=6`, member.client)).status).toBe(422);
  expect(await pins()).toEqual(before);
  expect((await fixture.request(`/api/projects/${projectId}/members/${member.userId}/remove`, admin.client, {})).status).toBe(200);
  denied(await request(projectPath, member.client), 404, 'This Project is unavailable.'); expect((await extension(recentPath, memberCredential)).status).toBe(404);
  expect(await overview(orgPath, member.client)).toEqual({ organizationId: org, totals: { projects: 0, documents: 0, demos: 0, members: 4 }, recent: [] });
  // Isolated credential-expiry setup, with distinct portal and extension sessions.
  await fixture.db`UPDATE sessions SET expires_at=clock_timestamp()-interval '1 second' WHERE user_id=${orgOnly.userId}`;
  expect((await request(orgPath, orgOnly.client)).status).toBe(401); expect((await extension(recentPath, orgOnlyCredential)).status).toBe(401);
}, 20000);
