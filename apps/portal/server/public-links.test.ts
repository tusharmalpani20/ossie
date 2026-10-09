import { afterAll, beforeAll, expect, test } from 'bun:test';
import { createHash } from 'node:crypto';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import sharp from 'sharp';
import * as Y from 'yjs';
import { buildBlankDraft, buildCaptureDraft, createDocumentHeader, createId, decodeDraft, type DocumentDraft } from '@ossie/shared';
import { createContent } from './content-store';
import type { Session } from './core';
import { createHttpFixture } from './http-test-fixture';
import { publicLinkRoutes } from './public-links';
import { newStorageKey, readMediaFile, writeMediaFile } from './media-storage';

const storage = { storageRoot: '', maxFileBytes: 1024 * 1024 };
const fixture = createHttpFixture(storage);
beforeAll(async () => {
  storage.storageRoot = await mkdtemp(join(tmpdir(), 'ossie-public-links-082-'));
  await fixture.setup();
});
afterAll(async () => {
  await fixture.teardown();
  await rm(storage.storageRoot, { recursive: true, force: true });
});

test('neutral public Link response identifies Document kind while preserving the existing endpoint', async () => {
  const label = 'neutral-public-document';
  const actor = await fixture.signup(label);
  const organizationId = await fixture.organization(actor.client, label);
  const project = await fixture.request(`/api/organizations/${organizationId}/projects`, actor.client,
    { name: 'Neutral public boundary', slug: label });
  expect(project.status).toBe(201);
  const projectId = project.data.project.id as string;
  const auth = (await fixture.db`SELECT s.id::text,user_id::text,u.name,u.email,active_organization_id::text
    FROM sessions s JOIN users u ON u.id=s.user_id WHERE user_id=${actor.userId} AND kind='portal'`)[0] as Session;
  const seed = buildBlankDraft('document', 'Fixed public instructions', 'A kind dispatch regression');
  const doc = new Y.Doc();
  try {
    Y.applyUpdate(doc, seed.state);
    const draft = decodeDraft(seed.state) as DocumentDraft;
    createDocumentHeader(doc, createId(), 'Read this fixed copy', {
      sectionId: draft.sections[0]!.id, previousBlockId: null, nextBlockId: null,
    }, {});
    seed.state = Y.encodeStateAsUpdate(doc);
    seed.canonical = decodeDraft(seed.state);
  } finally { doc.destroy(); }
  const saved = await fixture.db.begin(tx => createContent(tx, auth,
    { id: projectId, organizationId }, seed, 'blank'));
  const id = saved.content.id as string;
  const published = await fixture.request(`/api/contents/${id}/publication-operations/${crypto.randomUUID()}`,
    actor.client, { generation: 1, revision: 1,
      draftDigest: createHash('sha256').update(JSON.stringify(seed.canonical)).digest('hex') });
  expect(published.status).toBe(200);
  const created = await fixture.request(`/api/contents/${id}/link-operations/${crypto.randomUUID()}`, actor.client,
    { publicationId: published.data.operation.publication.id, name: 'Private label stays private', slug: 'fixed-copy', expiresAt: null });
  expect(created.status).toBe(200);
  const suffix = `${label}/${label}/fixed-copy`;
  const legacy = await fixture.request(`/api/public/documents/${suffix}`);
  expect(legacy.status).toBe(200);
  expect(Object.keys(legacy.data).sort()).toEqual(['draft', 'publicationFontPair', 'publicationTheme']);
  const neutral = await fixture.request(`/api/public/links/${suffix}`);
  expect(neutral.status).toBe(200);
  expect(neutral.data).toEqual({ kind: 'document', ...legacy.data });
  expect(JSON.stringify(neutral.data)).not.toContain('Private label stays private');
}, 10000);

async function demoSetup(label: string, expiresAt: string | null = null, cropped = false) {
  const actor = await fixture.signup(label);
  const organizationId = await fixture.organization(actor.client, label);
  const project = await fixture.request(`/api/organizations/${organizationId}/projects`, actor.client,
    { name: 'Public Demo boundary', slug: label });
  expect(project.status).toBe(201);
  const projectId = project.data.project.id as string;
  const auth = (await fixture.db`SELECT s.id::text,user_id::text,u.name,u.email,active_organization_id::text
    FROM sessions s JOIN users u ON u.id=s.user_id WHERE user_id=${actor.userId} AND kind='portal'`)[0] as Session;
  const original = await sharp({ create: { width: 9, height: 7, channels: 4,
    background: { r: 17, g: 96, b: 146, alpha: 1 } } }).png().toBuffer();
  const thumbnail = await sharp(original).webp().toBuffer();
  const assetId = createId(), key = newStorageKey(), previewKey = newStorageKey();
  await writeMediaFile(storage, key, original);
  await writeMediaFile(storage, previewKey, thumbnail);
  const digest = createHash('sha256').update(original).digest('hex');
  await fixture.db`INSERT INTO media_assets(id,project_id,creator_id,filename,title,mime_type,width,height,byte_size,sha256,original_key,thumbnail_key)
    VALUES(${assetId},${projectId},${actor.userId},'private-source.png','Private library title','image/png',9,7,${original.length},${digest},${key},${previewKey})`;
  const seed = buildCaptureDraft('demo', 'Fixed public Demo', 'Public instructions', [{
    assetId, width: 9, height: 7, instruction: 'Finish this saved flow', altText: 'A blue reference image',
    sourceUrl: null, click: { x: .5, y: .5 },
  }]);
  if(cropped){const doc=new Y.Doc();try{Y.applyUpdate(doc,seed.state);const screens=doc.getMap('draft').get('screens') as Y.Map<Y.Map<unknown>>;[...screens.values()][0]!.set('crop',{x:.1,y:.1,width:.7,height:.7});seed.state=Y.encodeStateAsUpdate(doc);seed.canonical=decodeDraft(seed.state);}finally{doc.destroy();}}
  const saved = await fixture.db.begin(tx => createContent(tx, auth,
    { id: projectId, organizationId }, seed, 'capture', [assetId]));
  const id = saved.content.id as string;
  const published = await fixture.request(`/api/contents/${id}/publication-operations/${crypto.randomUUID()}`, actor.client,
    { generation: 1, revision: 1, draftDigest: createHash('sha256').update(JSON.stringify(seed.canonical)).digest('hex') });
  expect(published.status).toBe(200);
  const created = await fixture.request(`/api/contents/${id}/link-operations/${crypto.randomUUID()}`, actor.client,
    { publicationId: published.data.operation.publication.id, name: 'Private campaign name', slug: 'demo-copy', expiresAt });
  expect(created.status).toBe(200);
  const path = `/api/public/links/${label}/${label}/demo-copy`;
  return { actor, auth, organizationId, projectId, id, seed, publicationId: published.data.operation.publication.id as string,
    linkId: created.data.operation.link.id as string, assetId, key, previewKey, original, thumbnail, digest, path, label };
}

type DemoSetup = Awaited<ReturnType<typeof demoSetup>>;

async function pinDemo(s: DemoSetup) {
  return {
    content: await fixture.db`SELECT * FROM contents WHERE id=${s.id}`,
    draft: await fixture.db`SELECT * FROM content_drafts WHERE content_id=${s.id}`,
    history: await fixture.db`SELECT * FROM content_history WHERE content_id=${s.id} ORDER BY id`,
    publication: await fixture.db`SELECT * FROM demo_publications WHERE id=${s.publicationId}`,
    media: await fixture.db`SELECT * FROM media_assets WHERE id=${s.assetId}`,
    originalAuthoringAudit: await fixture.db`SELECT * FROM audit_events WHERE project_id=${s.projectId}
      AND operation IN('content.draft.created','content.demo.published') ORDER BY id`,
    originalSha256: createHash('sha256').update(await readMediaFile(storage, s.key)).digest('hex'),
    references: await fixture.db`SELECT * FROM media_references WHERE project_id=${s.projectId} ORDER BY reference_kind,reference_id`,
  };
}
async function expectDemoUnchanged(s: DemoSetup, before: Awaited<ReturnType<typeof pinDemo>>) {
  expect(await pinDemo(s)).toEqual(before);
  expect(before.originalSha256).toBe(s.digest);
  expect(new Uint8Array(before.draft[0].encoded_state)).toEqual(s.seed.state);
  expect(new Uint8Array(before.history[0].encoded_state)).toEqual(s.seed.state);
}
const variants = (s: DemoSetup) => ['', `/media/${s.assetId}`, `/media/${s.assetId}/original`, `/media/${s.assetId}/thumbnail`];
async function expectUnavailable(s: DemoSetup, includeCopy = true) {
  for (const suffix of variants(s).filter(suffix => includeCopy || suffix)) {
    const denied = await fixture.request(`${s.path}${suffix}`);
    expect(denied.status).toBe(404);
    expect(denied.data).toEqual({ error: 'This Link is unavailable.' });
    expect(JSON.stringify(denied.data)).not.toContain(s.seed.canonical.title);
    expect(JSON.stringify(denied.data)).not.toContain('Private campaign name');
  }
}

test('neutral cropped Demo reading and media disclose only its immutable copy and deny after revocation', async () => {
  const s = await demoSetup('neutral-public-demo',null,true);
  const { actor, id, seed, assetId, original, thumbnail, path } = s;
  const before = await pinDemo(s);
  const read = await fixture.request(path);
  expect(read.status).toBe(200);
  expect(read.data).toEqual({ kind: 'demo', draft: seed.canonical, publicationTheme: 'ossie-pop', publicationFontPair: 'ossie-pop' });
  expect(JSON.stringify(read.data)).not.toContain('Private campaign name');
  const metadata = await fixture.request(`${path}/media/${assetId}`);
  expect(metadata.status).toBe(200);
  expect(metadata.data).toEqual({ asset: { id: assetId, mimeType: 'image/png', width: 9, height: 7 } });
  for (const variant of ['original', 'thumbnail']) {
    const response = await fetch(`${fixture.origin}${path}/media/${assetId}/${variant}`);
    expect(response.status).toBe(200);
    expect(Buffer.from(await response.arrayBuffer())).toEqual(variant === 'original' ? original : thumbnail);
    expect(response.headers.get('cache-control')).toBe('no-store');
  }
  expect((await fixture.request(`${path}/media/${createId()}`)).status).toBe(404);
  const revoke = await fixture.request(`/api/contents/${id}/link-revoke-operations/${crypto.randomUUID()}`, actor.client,
    { linkId: s.linkId, revision: 1 });
  expect(revoke.status).toBe(200);
  for (const suffix of ['', `/media/${assetId}`, `/media/${assetId}/original`, `/media/${assetId}/thumbnail`]) {
    const denied = await fixture.request(`${path}${suffix}`);
    expect(denied.status).toBe(404);
    expect(denied.data).toEqual({ error: 'This Link is unavailable.' });
  }
  await expectDemoUnchanged(s, before);
}, 10000);

test('unknown, expired and deleted Demo scopes return identical generic replies for copy and every media variant', async () => {
  const s = await demoSetup('public-demo-gates', new Date(Date.now() + 900).toISOString());
  const before = await pinDemo(s);
  await expectUnavailable({ ...s, path: s.path.replace('/demo-copy', '/unknown-copy') });
  await fixture.db`UPDATE contents SET deleted_at=clock_timestamp() WHERE id=${s.id}`;
  await expectUnavailable(s);
  await fixture.db`UPDATE contents SET deleted_at=NULL WHERE id=${s.id}`;
  await new Promise(resolve => setTimeout(resolve, 950));
  await expectUnavailable(s);
  await expectDemoUnchanged(s, before);
}, 10000);

test('real Project Delete and Restore resume only the same active copy and original bytes', async () => {
  const s = await demoSetup('public-demo-restore');
  const before = await pinDemo(s);
  const initial = await fixture.request(s.path);
  expect(initial.status).toBe(200);
  const revoked = await fixture.request(`/api/contents/${s.id}/link-operations/${crypto.randomUUID()}`, s.actor.client,
    { publicationId: s.publicationId, name: 'Revoked private label', slug: 'revoked-copy', expiresAt: null });
  expect(revoked.status).toBe(200);
  expect((await fixture.request(`/api/contents/${s.id}/link-revoke-operations/${crypto.randomUUID()}`, s.actor.client,
    { linkId: revoked.data.operation.link.id, revision: 1 })).status).toBe(200);
  const expired = await fixture.request(`/api/contents/${s.id}/link-operations/${crypto.randomUUID()}`, s.actor.client,
    { publicationId: s.publicationId, name: 'Expired private label', slug: 'expired-copy',
      expiresAt: new Date(Date.now() + 500).toISOString() });
  expect(expired.status).toBe(200);
  await new Promise(resolve => setTimeout(resolve, 550));
  const review = await fixture.request(`/api/projects/${s.projectId}/lifecycle`, s.actor.client);
  expect(review.status).toBe(200);
  expect((await fixture.request(`/api/projects/${s.projectId}/delete`, s.actor.client, {
    revision: review.data.project.revision, dependencies: review.data.dependencies,
    confirmationName: 'Public Demo boundary',
  })).status).toBe(200);
  await expectUnavailable(s);
  const deleted = await fixture.request(`/api/projects/${s.projectId}/lifecycle`, s.actor.client);
  expect((await fixture.request(`/api/projects/${s.projectId}/restore`, s.actor.client,
    { revision: deleted.data.project.revision })).status).toBe(200);
  expect((await fixture.request(s.path)).data).toEqual(initial.data);
  for (const variant of ['original', 'thumbnail']) {
    const response = await fetch(`${fixture.origin}${s.path}/media/${s.assetId}/${variant}`);
    expect(response.status).toBe(200);
    expect(Buffer.from(await response.arrayBuffer())).toEqual(variant === 'original' ? s.original : s.thumbnail);
  }
  await expectUnavailable({ ...s, path: s.path.replace('/demo-copy', '/revoked-copy') });
  await expectUnavailable({ ...s, path: s.path.replace('/demo-copy', '/expired-copy') });
  expect((await fixture.db`SELECT revision FROM projects WHERE id=${s.projectId}`)[0].revision)
    .toBe(review.data.project.revision + 2);
  await expectDemoUnchanged(s, before);
}, 10000);

test('current publication appearance is validated independently of immutable Demo bytes and the old Document endpoint', async () => {
  const s = await demoSetup('public-demo-appearance');
  const before = await pinDemo(s);
  const legacyPath = s.path.replace('/api/public/links/', '/api/public/documents/');
  for (const suffix of variants(s)) expect((await fixture.request(legacyPath + suffix)).status).toBe(404);
  await fixture.db`UPDATE organizations SET publication_theme='atelier',publication_font_pair='citrus-field'
    WHERE id=${s.organizationId}`;
  expect((await fixture.request(s.path)).data).toEqual({ kind: 'demo', draft: s.seed.canonical,
    publicationTheme: 'atelier', publicationFontPair: 'citrus-field' });
  await fixture.db`UPDATE organizations SET publication_font_pair='quiet-current' WHERE id=${s.organizationId}`;
  expect((await fixture.request(s.path)).data).toEqual({ kind: 'demo', draft: s.seed.canonical,
    publicationTheme: 'atelier', publicationFontPair: 'quiet-current' });
  // Invalid font pairs cannot enter stored state under the real schema constraint.
  await expect((async () => {
    await fixture.db`UPDATE organizations SET publication_font_pair='unknown-pair' WHERE id=${s.organizationId}`;
  })()).rejects.toThrow();
  expect((await fixture.request(s.path)).data.publicationFontPair).toBe('quiet-current');
  await fixture.db`UPDATE organizations SET publication_theme='unknown-preset' WHERE id=${s.organizationId}`;
  await expectUnavailable(s);
  await fixture.db`UPDATE organizations SET publication_theme='ossie-pop',publication_font_pair='ossie-pop' WHERE id=${s.organizationId}`;
  expect((await fixture.request(s.path)).status).toBe(200);
  await expectDemoUnchanged(s, before);
}, 10000);

test('damaged canonical content, Publication Audit or media claim denies every reduced public response', async () => {
  const s = await demoSetup('public-demo-integrity');
  const before = await pinDemo(s), publication = before.publication[0];
  const altered = JSON.stringify({ ...s.seed.canonical, title: 'Tampered copy title' });
  await fixture.db`UPDATE demo_publications SET canonical_text=${altered} WHERE id=${s.publicationId}`;
  await expectUnavailable(s);
  await fixture.db`UPDATE demo_publications SET canonical_text=${publication.canonical_text} WHERE id=${s.publicationId}`;
  const audit = (await fixture.db`SELECT summary FROM audit_events WHERE id=${publication.audit_event_id}`)[0];
  await fixture.db`UPDATE audit_events SET summary=jsonb_set(summary,'{screenCount}','999'::jsonb)
    WHERE id=${publication.audit_event_id}`;
  await expectUnavailable(s);
  await fixture.db`UPDATE audit_events SET summary=${JSON.stringify(audit.summary)}::text::jsonb WHERE id=${publication.audit_event_id}`;
  await fixture.db`DELETE FROM media_references WHERE reference_kind='publication' AND reference_id=${s.publicationId}`;
  await expectUnavailable(s);
  await fixture.db`INSERT INTO media_references(asset_id,project_id,reference_kind,reference_id)
    VALUES(${s.assetId},${s.projectId},'publication',${s.publicationId})`;
  expect((await fixture.request(s.path)).status).toBe(200);
  await expectDemoUnchanged(s, before);
}, 10000);

test('wrong image dimensions or original SHA deny metadata and bytes without pretending the copy DTO verified media', async () => {
  const s = await demoSetup('public-demo-image-integrity');
  const before = await pinDemo(s);
  await fixture.db`UPDATE media_assets SET width=10 WHERE id=${s.assetId}`;
  await expectUnavailable(s, false);
  // Copy materialization verifies canonical History/claims; image delivery verifies bytes.
  expect((await fixture.request(s.path)).status).toBe(200);
  await fixture.db`UPDATE media_assets SET width=9 WHERE id=${s.assetId}`;
  const corrupt = Buffer.from(s.original);
  corrupt[corrupt.length - 1] = corrupt[corrupt.length - 1]! ^ 1;
  await Bun.write(join(storage.storageRoot, s.key), corrupt);
  await expectUnavailable(s, false);
  expect((await fixture.request(s.path)).status).toBe(200);
  await Bun.write(join(storage.storageRoot, s.key), s.original);
  await expectDemoUnchanged(s, before);
}, 10000);

async function waitForBlockedRequests(blockerPid: number, minimum = 1) {
  const deadline = Date.now() + 2000;
  while ((await fixture.db`SELECT count(*)::int n FROM pg_stat_activity a
    WHERE ${blockerPid}=ANY(pg_blocking_pids(a.pid)) AND a.query LIKE '%organizations%FOR UPDATE%'`)[0].n < minimum) {
    if (Date.now() >= deadline) throw new Error('Expected public request lock wait was not reached.');
    await new Promise(resolve => setTimeout(resolve, 10));
  }
}

test('an original request waiting on a real Organization lock denies after Link expiry', async () => {
  const s = await demoSetup('public-demo-lock-expiry', new Date(Date.now() + 1500).toISOString());
  const before = await pinDemo(s);
  let image!: Promise<Response>;
  await fixture.db.begin(async tx => {
    await tx`SELECT id FROM organizations WHERE id=${s.organizationId} FOR UPDATE`;
    const blockerPid = (await tx`SELECT pg_backend_pid() AS pid`)[0].pid as number;
    image = fetch(`${fixture.origin}${s.path}/media/${s.assetId}/original`);
    await waitForBlockedRequests(blockerPid);
    await tx`SELECT pg_sleep(1.6)`;
  });
  for (const response of [await image, await fetch(`${fixture.origin}${s.path}`)]) {
    expect(response.status).toBe(404);
    expect(await response.json()).toEqual({ error: 'This Link is unavailable.' });
  }
  await expectDemoUnchanged(s, before);
}, 10000);

test('an aborted Request after an actual lock wait cannot deliver private copy or media facts', async () => {
  const s = await demoSetup('public-demo-lock-abort'), before = await pinDemo(s);
  const controller = new AbortController();
  let pending!: Promise<Response | null>;
  await fixture.db.begin(async tx => {
    await tx`SELECT id FROM organizations WHERE id=${s.organizationId} FOR UPDATE`;
    const blockerPid = (await tx`SELECT pg_backend_pid() AS pid`)[0].pid as number;
    // Exercise the production Request/transaction signal, not a claim that a
    // disconnected HTTP client necessarily cancels server execution.
    pending = publicLinkRoutes(fixture.db, storage, new Request(`${fixture.origin}${s.path}`, {
      signal: controller.signal,
    }));
    await waitForBlockedRequests(blockerPid);
    controller.abort();
  });
  const response = await pending;
  expect(response?.status).toBe(503);
  expect(await response?.json()).toEqual({ error: 'This Link could not be loaded. Try again.' });
  await expectDemoUnchanged(s, before);
}, 10000);
