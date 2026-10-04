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
import { newStorageKey, writeMediaFile } from './media-storage';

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

test('neutral Demo reading and media disclose only its immutable copy and deny after revocation', async () => {
  const label = 'neutral-public-demo';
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
  const saved = await fixture.db.begin(tx => createContent(tx, auth,
    { id: projectId, organizationId }, seed, 'capture', [assetId]));
  const id = saved.content.id as string;
  const published = await fixture.request(`/api/contents/${id}/publication-operations/${crypto.randomUUID()}`, actor.client,
    { generation: 1, revision: 1, draftDigest: createHash('sha256').update(JSON.stringify(seed.canonical)).digest('hex') });
  expect(published.status).toBe(200);
  const created = await fixture.request(`/api/contents/${id}/link-operations/${crypto.randomUUID()}`, actor.client,
    { publicationId: published.data.operation.publication.id, name: 'Private campaign name', slug: 'demo-copy', expiresAt: null });
  expect(created.status).toBe(200);
  const path = `/api/public/links/${label}/${label}/demo-copy`;
  const before = await fixture.db`SELECT * FROM content_drafts WHERE content_id=${id}`;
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
    { linkId: created.data.operation.link.id, revision: 1 });
  expect(revoke.status).toBe(200);
  for (const suffix of ['', `/media/${assetId}`, `/media/${assetId}/original`, `/media/${assetId}/thumbnail`]) {
    const denied = await fixture.request(`${path}${suffix}`);
    expect(denied.status).toBe(404);
    expect(denied.data).toEqual({ error: 'This Link is unavailable.' });
  }
  expect(await fixture.db`SELECT * FROM content_drafts WHERE content_id=${id}`).toEqual(before);
}, 10000);
