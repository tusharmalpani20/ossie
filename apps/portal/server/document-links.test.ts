import { afterAll, beforeAll, expect, test } from 'bun:test';
import { createHash } from 'node:crypto';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import * as Y from 'yjs';
import sharp from 'sharp';
import { buildBlankDraft, buildCaptureDraft, createDocumentHeader, createId, decodeDraft, type DocumentDraft } from '@ossie/shared';
import type { Session } from './core';
import { createContent } from './content-store';
import { createHttpFixture } from './http-test-fixture';
import { commitCollaborationUpdate } from './collaboration-store';
import { newStorageKey, writeMediaFile } from './media-storage';
import { purgeExpiredProjects } from './project-maintenance';
import { createApi } from './api';

const storage = { storageRoot: '', maxFileBytes: 1024 * 1024 };
const fixture = createHttpFixture(storage);
const sha = (value: string) => createHash('sha256').update(value).digest('hex');
beforeAll(async () => {
  storage.storageRoot = await mkdtemp(join(tmpdir(), 'ossie-document-links-072-'));
  await fixture.setup();
});
afterAll(async () => {
  await fixture.teardown();
  if (storage.storageRoot) await rm(storage.storageRoot, { recursive: true, force: true });
});

async function setup(label: string) {
  const actor = await fixture.signup(label);
  const organizationId = await fixture.organization(actor.client, label);
  const project = await fixture.request(`/api/organizations/${organizationId}/projects`, actor.client,
    { name: label, slug: label });
  expect(project.status).toBe(201);
  const projectId = project.data.project.id as string;
  const auth = (await fixture.db`SELECT s.id::text,user_id::text,u.name,u.email,active_organization_id::text
    FROM sessions s JOIN users u ON u.id=s.user_id WHERE user_id=${actor.userId} AND kind='portal'`)[0] as Session;
  const seed = buildBlankDraft('document', 'Public instructions', 'The immutable reader summary');
  const doc = new Y.Doc();
  try {
    Y.applyUpdate(doc, seed.state);
    const draft = decodeDraft(seed.state) as DocumentDraft;
    createDocumentHeader(doc, createId(), 'Read these instructions', {
      sectionId: draft.sections[0]!.id, previousBlockId: null, nextBlockId: null,
    }, {});
    seed.state = Y.encodeStateAsUpdate(doc);
    seed.canonical = decodeDraft(seed.state);
  } finally { doc.destroy(); }
  const created = await fixture.db.begin(tx => createContent(tx, auth,
    { id: projectId, organizationId }, seed, 'blank'));
  const id = created.content.id as string;
  const published = await fixture.request(`/api/contents/${id}/publication-operations/${crypto.randomUUID()}`,
    actor.client, { generation: 1, revision: 1, draftDigest: sha(JSON.stringify(seed.canonical)) });
  expect(published.status).toBe(200);
  return { actor, auth, organizationId, projectId, id, publicationId: published.data.operation.publication.id as string,
    draft: seed.canonical as DocumentDraft, state: seed.state, orgSlug: label, projectSlug: label };
}
type Setup = Awaited<ReturnType<typeof setup>>;
function createProposal(s: Setup, slug = 'reader') {
  return { publicationId: s.publicationId, name: 'Private reporting label', slug, expiresAt: null };
}
function publicPath(s: Setup, slug = 'reader') {
  return `/api/public/documents/${s.orgSlug}/${s.projectSlug}/${slug}`;
}
async function addMember(s: Setup, label: string) {
  const member = await fixture.signup(label);
  await fixture.db`INSERT INTO organization_memberships(organization_id,user_id,role)
    VALUES(${s.organizationId},${member.userId},'member')`;
  expect((await fixture.request(`/api/projects/${s.projectId}/members`, s.actor.client,
    { userId: member.userId })).status).toBe(200);
  return member;
}

test('public Document share URL uses configured origin and stored path without writes, then denies unavailable Links', async () => {
  const s = await setup('links-share-url');
  const created = await fixture.request(`/api/contents/${s.id}/link-operations/${crypto.randomUUID()}`,
    s.actor.client, createProposal(s));
  expect(created.status).toBe(200);
  const canonicalOrigin = 'https://canonical.example:8443';
  const api = createApi(fixture.db, canonicalOrigin, storage);
  const server = Bun.serve({ hostname: '127.0.0.1', port: 0, fetch: async request =>
    await api(request) ?? new Response('Not found', { status: 404 }) });
  try {
  const tables = await fixture.db`SELECT table_name FROM information_schema.tables
    WHERE table_schema=current_schema() AND table_type='BASE TABLE' ORDER BY table_name`;
  async function snapshot() {
    const result: Record<string, unknown> = {};
    for (const row of tables) {
      const name = row.table_name as string;
      if (!/^[a-z][a-z0-9_]*$/.test(name)) throw Error('Unexpected fixture table');
      result[name] = await fixture.db.unsafe(`SELECT to_jsonb(t) AS row FROM "${name}" t ORDER BY to_jsonb(t)::text`);
    }
    return result;
  }
  async function read(path: string, method = 'GET') {
    const before = await snapshot();
    const response = await fetch(new URL(path, server.url), { method });
    expect(response.headers.get('cache-control')).toBe('no-store');
    expect(response.headers.get('referrer-policy')).toBe('no-referrer');
    expect(response.headers.get('x-content-type-options')).toBe('nosniff');
    const result = { status: response.status, body: await response.json() };
    expect(await snapshot()).toEqual(before);
    return result;
  }
  const path = publicPath(s) + '/share-url';
  const expected = { status: 200, body: { url: `${canonicalOrigin}/${s.orgSlug}/${s.projectSlug}/share/reader` } };
  const denied = { status: 404, body: { error: 'This Link is unavailable.' } };
    expect(await read(path)).toEqual(expected);
    const project = await fixture.request(`/api/projects/${s.projectId}`, s.actor.client);
    expect((await fixture.request(`/api/projects/${s.projectId}/slug`, s.actor.client,
      { slug: 'share-url-renamed', revision: project.data.project.revision, confirmation: true })).status).toBe(200);
    // Existing Links retain their stored path when the Project's current slug changes.
    expect(await read(path)).toEqual(expected);
    expect(await read(publicPath(s, 'never-created') + '/share-url')).toEqual(denied);
    expect(await read(path + '?readerRetry=1')).toEqual(denied);
    expect(await read(path, 'POST')).toEqual(denied);
    await fixture.db`UPDATE contents SET deleted_at=clock_timestamp() WHERE id=${s.id}`;
    expect(await read(path)).toEqual(denied);
    await fixture.db`UPDATE contents SET deleted_at=NULL WHERE id=${s.id}`;
    expect(await read(path)).toEqual(expected);
    expect((await fixture.request(`/api/contents/${s.id}/link-revoke-operations/${crypto.randomUUID()}`,
      s.actor.client, { linkId: created.data.operation.link.id, revision: created.data.operation.link.revision })).status).toBe(200);
    expect(await read(path)).toEqual(denied);
    const expiry = new Date(Date.now() + 2000).toISOString();
    const expiring = await fixture.request(`/api/contents/${s.id}/link-operations/${crypto.randomUUID()}`,
      s.actor.client, { ...createProposal(s, 'expires-soon'), expiresAt: expiry });
    expect(expiring.status).toBe(200);
    const expiringPath = `/api/public/documents/${s.orgSlug}/share-url-renamed/expires-soon/share-url`;
    expect((await read(expiringPath)).status).toBe(200);
    await Bun.sleep(Math.max(0, Date.parse(expiry) - Date.now()) + 50);
    expect(await read(expiringPath)).toEqual(denied);
    const live = await fixture.request(`/api/contents/${s.id}/link-operations/${crypto.randomUUID()}`,
      s.actor.client, createProposal(s, 'project-deleted'));
    expect(live.status).toBe(200);
    const projectPath = `/api/public/documents/${s.orgSlug}/share-url-renamed/project-deleted/share-url`;
    expect((await read(projectPath)).status).toBe(200);
    const lifecycle = await fixture.request(`/api/projects/${s.projectId}/lifecycle`, s.actor.client);
    expect(lifecycle.status).toBe(200);
    expect((await fixture.request(`/api/projects/${s.projectId}/delete`, s.actor.client, {
      revision: lifecycle.data.project.revision, dependencies: lifecycle.data.dependencies,
      confirmationName: 'links-share-url',
    })).status).toBe(200);
    expect(await read(projectPath)).toEqual(denied);
  } finally { await server.stop(true); }
}, 20000);

test('Owner creates a public Document Link after a real immutable Header-only Publication', async () => {
  const s = await setup('links-owner');
  const operationId = crypto.randomUUID();
  const created = await fixture.request(`/api/contents/${s.id}/link-operations/${operationId}`,
    s.actor.client, createProposal(s));
  expect(created.status).toBe(200);
  expect(created.data.operation).toMatchObject({ operationId, action: 'create', link: {
    publicationId: s.publicationId, name: 'Private reporting label', slug: 'reader', revision: 1,
  } });
  const saved = (await fixture.db`SELECT encoded_state,generation,revision FROM content_drafts WHERE content_id=${s.id}`)[0];
  expect(saved.encoded_state).toEqual(s.state);
  expect({ generation: saved.generation, revision: saved.revision }).toEqual({ generation: 1, revision: 1 });
  expect((await fixture.db`SELECT count(*)::int AS count FROM content_history WHERE content_id=${s.id}`)[0].count).toBe(1);
  await fixture.db`INSERT INTO public_document_paths(organization_slug,project_slug,link_slug)
    VALUES(${s.orgSlug},'tampered-path','reader')`;
  await fixture.db`UPDATE document_links SET project_slug='tampered-path' WHERE id=${created.data.operation.link.id}`;
  const damaged = await fixture.request(`/api/public/documents/${s.orgSlug}/tampered-path/reader`);
  expect(damaged.status).toBe(404);
  expect(damaged.data).toEqual((await fixture.request(publicPath(s, 'unknown'))).data);
  expect((await fixture.request(`/api/contents/${s.id}/link-operations/${operationId}`, s.actor.client)).status).toBe(409);
});

test('public media requires the exact Publication claim and allows only the reader retry query', async () => {
  const base = await setup('links-media');
  const bytes = await sharp({ create: { width: 9, height: 7, channels: 4,
    background: { r: 53, g: 86, b: 190, alpha: 1 } } }).png().toBuffer();
  const thumbnail = await sharp(bytes).webp().toBuffer();
  const assetId = createId(), unrelatedId = createId();
  for (const id of [assetId, unrelatedId]) {
    const originalKey = newStorageKey(), thumbnailKey = newStorageKey();
    const original = id === assetId ? bytes : await sharp({ create: { width: 9, height: 7, channels: 4,
      background: { r: 140, g: 80, b: 99, alpha: 1 } } }).png().toBuffer();
    await writeMediaFile(storage, originalKey, original);
    await writeMediaFile(storage, thumbnailKey, thumbnail);
    await fixture.db`INSERT INTO media_assets(id,project_id,creator_id,filename,title,mime_type,width,height,byte_size,sha256,original_key,thumbnail_key)
      VALUES(${id},${base.projectId},${base.actor.userId},'private-filename.png','Private Library label','image/png',9,7,${original.length},${createHash('sha256').update(original).digest('hex')},${originalKey},${thumbnailKey})`;
  }
  const seed = buildCaptureDraft('document', 'Picture instructions', '', [{ assetId, width: 9, height: 7,
    instruction: 'Inspect the picture', altText: 'A blue square', sourceUrl: null, click: { x: .2, y: .4 } }]);
  const created = await fixture.db.begin(tx => createContent(tx, base.auth,
    { id: base.projectId, organizationId: base.organizationId }, seed, 'capture', [assetId]));
  const id = created.content.id as string;
  const published = await fixture.request(`/api/contents/${id}/publication-operations/${crypto.randomUUID()}`, base.actor.client,
    { generation: 1, revision: 1, draftDigest: sha(JSON.stringify(decodeDraft(seed.state))) });
  expect(published.status).toBe(200);
  const s = { ...base, id, publicationId: published.data.operation.publication.id as string };
  const linked = await fixture.request(`/api/contents/${id}/link-operations/${crypto.randomUUID()}`, base.actor.client, createProposal(s));
  expect(linked.status).toBe(200);
  const media = `${fixture.origin}${publicPath(s)}/media/${assetId}`;
  for (const [variant, expected] of [['original', bytes], ['thumbnail', thumbnail]] as const) {
    for (const retry of [0, 1]) {
      const response = await fetch(`${media}/${variant}?readerRetry=${retry}`);
      expect(response.status).toBe(200);
      expect(new Uint8Array(await response.arrayBuffer())).toEqual(new Uint8Array(expected));
      expect(response.headers.get('cache-control')).toBe('no-store');
      expect(response.headers.get('content-disposition')).not.toContain('private-filename');
    }
  }
  for (const query of ['readerRetry=-1', 'readerRetry=01', 'readerRetry=0&readerRetry=1', 'readerRetry=0&download=1', 'unexpected=1'])
    expect((await fetch(`${media}/original?${query}`)).status).toBe(404);
  expect((await fixture.request(`${publicPath(s)}/media/${unrelatedId}/original`)).status).toBe(404);
  const link = linked.data.operation.link;
  expect((await fixture.request(`/api/contents/${id}/link-revoke-operations/${crypto.randomUUID()}`,
    base.actor.client, { linkId: link.id, revision: 1 })).status).toBe(200);
  expect((await fetch(`${media}/original?readerRetry=2`)).status).toBe(404);
  expect((await fetch(`${media}/thumbnail?readerRetry=2`)).status).toBe(404);
});

test('Link management enforces roles and concurrent exact UUID recovery without duplicate creation', async () => {
  const s = await setup('links-roles'), member = await addMember(s, 'links-member');
  expect((await fixture.request(`/api/contents/${s.id}/links`, member.client)).status).toBe(200);
  expect((await fixture.request(`/api/contents/${s.id}/link-operations/${crypto.randomUUID()}`,
    member.client, createProposal(s))).status).toBe(403);
  const operationId = crypto.randomUUID(), route = `/api/contents/${s.id}/link-operations/${operationId}`;
  const results = await Promise.all([fixture.request(route, s.actor.client, createProposal(s)),
    fixture.request(route, s.actor.client, createProposal(s))]);
  expect(results.map(result => result.status)).toEqual([200, 200]);
  expect(results[0]!.data).toEqual(results[1]!.data);
  expect((await fixture.request(route, s.actor.client)).data).toEqual(results[0]!.data);
  expect((await fixture.request(route, s.actor.client, { ...createProposal(s), name: 'Different proposal' })).status).toBe(409);
  expect((await fixture.request(route, member.client)).data.operation).toBeNull();
  const outsider = await fixture.signup('links-outsider');
  expect((await fixture.request(`/api/contents/${s.id}/links`, outsider.client)).status).toBe(404);
  const link = results[0]!.data.operation.link;
  expect((await fixture.request(`/api/contents/${s.id}/link-revoke-operations/${crypto.randomUUID()}`,
    member.client, { linkId: link.id, revision: link.revision })).status).toBe(403);
  await fixture.db.begin(async tx => {
    await tx`UPDATE projects SET owner_id=${member.userId} WHERE id=${s.projectId}`;
    await tx`UPDATE project_memberships SET role=CASE WHEN user_id=${member.userId} THEN 'owner' ELSE 'member' END
      WHERE project_id=${s.projectId} AND user_id IN(${s.actor.userId},${member.userId})`;
    await tx`UPDATE organization_memberships SET role='member' WHERE organization_id=${s.organizationId} AND user_id=${s.actor.userId}`;
  });
  expect((await fixture.request(route, s.actor.client, createProposal(s))).status).toBe(403);
  expect((await fixture.request(route, s.actor.client)).data).toEqual(results[0]!.data);
  await fixture.db`DELETE FROM project_memberships WHERE project_id=${s.projectId} AND user_id=${s.actor.userId}`;
  expect((await fixture.request(route, s.actor.client)).status).toBe(404);
});

test('anonymous reader retains frozen URL and copy, then revoke denies without private metadata', async () => {
  const s = await setup('links-public');
  const createOperationId = crypto.randomUUID();
  const createRoute = `/api/contents/${s.id}/link-operations/${createOperationId}`;
  const created = await fixture.request(createRoute,
    s.actor.client, createProposal(s));
  expect(created.status).toBe(200);
  const link = created.data.operation.link;
  const initial = await fixture.request(publicPath(s));
  expect(initial.status).toBe(200);
  expect(initial.data).toEqual({ draft: s.draft, publicationTheme: 'ossie-pop', publicationFontPair: 'ossie-pop' });
  expect(JSON.stringify(initial.data)).not.toContain('Private reporting label');
  expect(initial.data).not.toHaveProperty('publishedBy');
  expect(initial.data).not.toHaveProperty('operation');
  let intermediatePublicationId: string, newerPublicationId: string;
  const doc = new Y.Doc();
  try {
    Y.applyUpdate(doc, s.state);
    const vector = Y.encodeStateVector(doc);
    const summary = doc.getMap('draft').get('summary') as Y.Text;
    summary.insert(summary.length, ' — a newer saved Draft');
    const auth = (await fixture.db`SELECT s.id::text,user_id::text,u.name,u.email,active_organization_id::text
      FROM sessions s JOIN users u ON u.id=s.user_id WHERE user_id=${s.actor.userId} AND kind='portal'`)[0] as Session;
    await commitCollaborationUpdate(fixture.db, auth, s.id, 1, Y.encodeStateAsUpdate(doc, vector), 1);
    const saved = decodeDraft(Y.encodeStateAsUpdate(doc));
    const published = await fixture.request(`/api/contents/${s.id}/publication-operations/${crypto.randomUUID()}`,
      s.actor.client, { generation: 1, revision: 2, draftDigest: sha(JSON.stringify(saved)) });
    expect(published.status).toBe(200);
    intermediatePublicationId = published.data.operation.publication.id;
    const nextVector = Y.encodeStateVector(doc);
    summary.insert(summary.length, ' — newest');
    await commitCollaborationUpdate(fixture.db, auth, s.id, 1, Y.encodeStateAsUpdate(doc, nextVector), 2);
    const newestDraft = decodeDraft(Y.encodeStateAsUpdate(doc));
    const newest = await fixture.request(`/api/contents/${s.id}/publication-operations/${crypto.randomUUID()}`,
      s.actor.client, { generation: 1, revision: 3, draftDigest: sha(JSON.stringify(newestDraft)) });
    expect(newest.status).toBe(200);
    newerPublicationId = newest.data.operation.publication.id;
  } finally { doc.destroy(); }
  const review = await fixture.request(`/api/contents/${s.id}/links`, s.actor.client);
  expect(review.status).toBe(200);
  expect(Object.keys(review.data).sort()).toEqual(['links', 'canManage', 'publicBaseUrl', 'organizationSlug', 'projectSlug', 'publication', 'publications'].sort());
  expect(review.data.publications).toEqual([
    expect.objectContaining({ id: newerPublicationId!, contentId: s.id, projectId: s.projectId,
      title: s.draft.title, summary: `${s.draft.summary} — a newer saved Draft — newest` }),
    expect.objectContaining({ id: intermediatePublicationId!, contentId: s.id, projectId: s.projectId,
      title: s.draft.title, summary: `${s.draft.summary} — a newer saved Draft` }),
    expect.objectContaining({ id: s.publicationId, contentId: s.id, projectId: s.projectId,
      title: s.draft.title, summary: s.draft.summary }),
  ]);
  expect(review.data.publication.id).toBe(newerPublicationId!);
  // The intermediate copy has no Link, but must remain available for a new Link.
  expect(review.data.links.some((link: { publicationId: string }) => link.publicationId === intermediatePublicationId!)).toBe(false);
  const publicationReview = await fixture.request(`/api/contents/${s.id}/publication-review`, s.actor.client);
  expect(publicationReview.status).toBe(200);
  expect(publicationReview.data.publications).toEqual(review.data.publications);
  expect(publicationReview.data.latestPublication.id).toBe(newerPublicationId!);
  expect(review.data.links[0].publicationId).toBe(s.publicationId);
  // Appearance is live Organization state; content remains the original publication.
  await fixture.db`UPDATE organizations SET publication_theme='confetti' WHERE id=${s.organizationId}`;
  expect((await fixture.request(publicPath(s))).data).toEqual({ draft: s.draft, publicationTheme: 'confetti', publicationFontPair: 'ossie-pop' });
  await fixture.db`UPDATE organizations SET publication_font_pair='atelier' WHERE id=${s.organizationId}`;
  expect((await fixture.request(publicPath(s))).data).toEqual({ draft: s.draft, publicationTheme: 'confetti', publicationFontPair: 'atelier' });
  // These are authorized settings changes, not changes to the immutable Link target.
  const project = await fixture.request(`/api/projects/${s.projectId}`, s.actor.client);
  expect((await fixture.request(`/api/projects/${s.projectId}/slug`, s.actor.client, {
    slug: 'new-project-url', revision: project.data.project.revision, confirmation: true,
  })).status).toBe(200);
  expect((await fixture.request(publicPath(s))).data.draft).toEqual(s.draft);
  expect((await fixture.request(`/api/public/documents/${s.orgSlug}/new-project-url/reader`)).status).toBe(404);
  const operationId = crypto.randomUUID(), route = `/api/contents/${s.id}/link-revoke-operations/${operationId}`;
  const revoked = await fixture.request(route, s.actor.client, { linkId: link.id, revision: link.revision });
  expect(revoked.status).toBe(200);
  expect(revoked.data.operation).toMatchObject({ operationId, action: 'revoke', link: { id: link.id } });
  expect((await fixture.request(route, s.actor.client)).data).toEqual(revoked.data);
  expect((await fixture.request(route, s.actor.client, { linkId: link.id, revision: link.revision })).data).toEqual(revoked.data);
  expect((await fixture.request(createRoute, s.actor.client)).data).toEqual(created.data);
  expect((await fixture.request(createRoute, s.actor.client, createProposal(s))).data).toEqual(created.data);
  const denied = await fixture.request(publicPath(s));
  const unknown = await fixture.request(publicPath(s, 'never-created'));
  expect(denied.status).toBe(404);
  expect(denied.data).toEqual(unknown.data);
  expect(JSON.stringify(denied.data)).not.toContain(s.draft.title);
  expect(JSON.stringify(denied.data)).not.toContain('Private reporting label');
  expect((await fixture.request(`/api/contents/${s.id}/publications/${s.publicationId}`, s.actor.client)).data.draft).toEqual(s.draft);
  // A damaged row cannot erase the independently recorded revocation and reopen access.
  await fixture.db`UPDATE document_links SET revoked_at=NULL,revision=1 WHERE id=${link.id}`;
  expect((await fixture.request(publicPath(s))).data).toEqual(unknown.data);
});

test('expiry, future content deletion and real Project deletion share generic denial; purge never releases the URL', async () => {
  const s = await setup('links-lifecycle');
  const uuid = crypto.randomUUID(), route = `/api/contents/${s.id}/link-operations/${uuid}`;
  const created = await fixture.request(route, s.actor.client, createProposal(s));
  expect(created.status).toBe(200);
  const available = await fixture.request(publicPath(s));
  expect(available.status).toBe(200);
  const unknown = await fixture.request(publicPath(s, 'unknown-path'));
  // Synthetic gate only: individual content Delete/Restore is not shipped in072.
  await fixture.db`UPDATE contents SET deleted_at=clock_timestamp() WHERE id=${s.id}`;
  expect((await fixture.request(publicPath(s))).data).toEqual(unknown.data);
  await fixture.db`UPDATE contents SET deleted_at=NULL WHERE id=${s.id}`;
  expect((await fixture.request(publicPath(s))).data).toEqual(available.data);
  await fixture.db`UPDATE organizations SET publication_theme='not-a-theme' WHERE id=${s.organizationId}`;
  expect((await fixture.request(publicPath(s))).data).toEqual(unknown.data);
  await fixture.db`UPDATE organizations SET publication_theme='ossie-pop' WHERE id=${s.organizationId}`;
  const lifecycle = await fixture.request(`/api/projects/${s.projectId}/lifecycle`, s.actor.client);
  expect(lifecycle.data.dependencies.sharedLinks).toBe(1);
  expect((await fixture.request(`/api/projects/${s.projectId}/delete`, s.actor.client, {
    revision: lifecycle.data.project.revision, dependencies: lifecycle.data.dependencies, confirmationName: 'links-lifecycle',
  })).status).toBe(200);
  const denied = await fixture.request(publicPath(s));
  expect(denied).toMatchObject({ status: 404, data: unknown.data });
  const deleted = await fixture.request(`/api/projects/${s.projectId}/lifecycle`, s.actor.client);
  expect((await fixture.request(`/api/projects/${s.projectId}/restore`, s.actor.client,
    { revision: deleted.data.project.revision })).status).toBe(200);
  expect((await fixture.request(publicPath(s))).data).toEqual(available.data);
  const expiringId = crypto.randomUUID(), expiringRoute = `/api/contents/${s.id}/link-operations/${expiringId}`;
  const expiring = await fixture.request(expiringRoute, s.actor.client, { ...createProposal(s, 'expiring'), expiresAt: new Date(Date.now() + 250).toISOString() });
  expect(expiring.status).toBe(200);
  await new Promise(resolve => setTimeout(resolve, 300));
  expect((await fixture.request(publicPath(s, 'expiring'))).data).toEqual(unknown.data);
  expect((await fixture.request(`/api/projects/${s.projectId}/lifecycle`, s.actor.client)).data.dependencies.sharedLinks).toBe(1);
  // Expiry never changes an already committed operation receipt.
  expect((await fixture.request(expiringRoute, s.actor.client)).data).toEqual(expiring.data);
  await fixture.db`UPDATE projects SET deleted_at=clock_timestamp()-interval '31 days',
    recovery_deadline=clock_timestamp()-interval '1 day' WHERE id=${s.projectId}`;
  expect(await purgeExpiredProjects(fixture.db)).toEqual({ purged: 1, failed: 0 });
  expect((await fixture.request(publicPath(s))).data).toEqual(unknown.data);
  expect((await fixture.db`SELECT organization_slug,project_slug,link_slug FROM public_document_paths
    WHERE organization_slug=${s.orgSlug} AND project_slug=${s.projectSlug} AND link_slug='reader'`).map((row: Record<string, unknown>) => ({ ...row })))
    .toEqual([{ organization_slug: s.orgSlug, project_slug: s.projectSlug, link_slug: 'reader' }]);
  expect((await fixture.db`SELECT project_id,content_id,link_id,receipt_text,receipt_digest,proposal_digest,audit_event_id
    FROM document_link_operations WHERE actor_id=${s.actor.userId} AND operation_id=${uuid}::uuid`)[0])
    .toMatchObject({ project_id: null, content_id: null, link_id: null, receipt_text: null, receipt_digest: null, proposal_digest: null, audit_event_id: null });
  // Reusing the old parent namespace must not reactivate its permanently reserved address.
  const project = await fixture.request(`/api/organizations/${s.organizationId}/projects`, s.actor.client,
    { name: 'New namespace owner', slug: s.projectSlug });
  expect(project.status).toBe(201);
  const projectId = project.data.project.id as string;
  const content = await fixture.db.begin(tx => createContent(tx, s.auth, { id: projectId, organizationId: s.organizationId },
    { state: s.state, canonical: s.draft }, 'blank'));
  const id = content.content.id as string;
  const published = await fixture.request(`/api/contents/${id}/publication-operations/${crypto.randomUUID()}`, s.actor.client,
    { generation: 1, revision: 1, draftDigest: sha(JSON.stringify(s.draft)) });
  expect(published.status).toBe(200);
  expect((await fixture.request(`/api/contents/${id}/link-operations/${crypto.randomUUID()}`, s.actor.client,
    { ...createProposal(s), publicationId: published.data.operation.publication.id })).status).toBe(409);
  expect((await fixture.request(publicPath(s))).data).toEqual(unknown.data);
});

test('session expiry during persistence rolls back Link, public path and immutable receipt', async () => {
  const s = await setup('links-session-expiry');
  await fixture.db.unsafe(`CREATE FUNCTION expire_link_session() RETURNS trigger LANGUAGE plpgsql AS $$
    BEGIN UPDATE sessions SET expires_at=clock_timestamp()-interval '1 second' WHERE id='${s.auth.id}'::ulid;
    RETURN NEW; END $$;
    CREATE TRIGGER expire_link_session BEFORE INSERT ON document_link_operations FOR EACH ROW EXECUTE FUNCTION expire_link_session()`);
  try {
    expect((await fixture.request(`/api/contents/${s.id}/link-operations/${crypto.randomUUID()}`,
      s.actor.client, createProposal(s))).status).toBe(401);
    expect((await fixture.db`SELECT count(*)::int AS count FROM document_links WHERE content_id=${s.id}`)[0].count).toBe(0);
    expect((await fixture.db`SELECT count(*)::int AS count FROM document_link_operations WHERE content_id=${s.id}`)[0].count).toBe(0);
    expect((await fixture.db`SELECT count(*)::int AS count FROM public_document_paths WHERE organization_slug=${s.orgSlug}`)[0].count).toBe(0);
  } finally {
    await fixture.db.unsafe('DROP TRIGGER expire_link_session ON document_link_operations; DROP FUNCTION expire_link_session()');
  }
});

test('late expiry rolls back reservation, Link, receipt and Audit atomically', async () => {
  const s = await setup('links-late-expiry');
  await fixture.db.unsafe(`CREATE FUNCTION delay_link_receipt() RETURNS trigger LANGUAGE plpgsql AS $$
    BEGIN PERFORM pg_sleep(1.2); RETURN NEW; END $$;
    CREATE TRIGGER delay_link_receipt BEFORE INSERT ON document_link_operations FOR EACH ROW EXECUTE FUNCTION delay_link_receipt()`);
  try {
    const result = await fixture.request(`/api/contents/${s.id}/link-operations/${crypto.randomUUID()}`, s.actor.client,
      { ...createProposal(s), expiresAt: new Date(Date.now() + 800).toISOString() });
    expect(result.status).toBe(422);
    expect((await fixture.db`SELECT count(*)::int AS count FROM document_links WHERE content_id=${s.id}`)[0].count).toBe(0);
    expect((await fixture.db`SELECT count(*)::int AS count FROM document_link_operations WHERE content_id=${s.id}`)[0].count).toBe(0);
    expect((await fixture.db`SELECT count(*)::int AS count FROM public_document_paths WHERE organization_slug=${s.orgSlug}`)[0].count).toBe(0);
    expect((await fixture.db`SELECT count(*)::int AS count FROM audit_events WHERE project_id=${s.projectId} AND operation='content.document.link_created'`)[0].count).toBe(0);
  } finally {
    await fixture.db.unsafe('DROP TRIGGER delay_link_receipt ON document_link_operations; DROP FUNCTION delay_link_receipt()');
  }
});
