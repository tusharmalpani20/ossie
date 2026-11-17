import {isDedicatedTestDatabasePath,isDedicatedTestDatabasePort} from './test-database-target';
import { afterAll, beforeAll, expect, test } from 'bun:test';
import { createHash } from 'node:crypto';
import { mkdtemp, readdir, rename, rm } from 'node:fs/promises';
import { join } from 'node:path';
import sharp from 'sharp';
import * as Y from 'yjs';
import { unzipSync, strFromU8 } from 'fflate';
import { buildCaptureDraft, createId, decodeDraft, editDraftCover, editDocumentIcon,
  editDocumentMetadata, getDraftLabel, type DocumentExportProposal } from '@ossie/shared';
import { createHttpFixture } from './http-test-fixture';
import { createContent } from './content-store';
import { commitCollaborationUpdate, loadCollaborationDraft } from './collaboration-store';
import { newStorageKey, writeMediaFile } from './media-storage';
import type { Session } from './core';

const enabled = Bun.env.OSSIE_EXPORT_SOURCE_ACCEPTANCE === '1';
const storage = { storageRoot: '', maxFileBytes: 1024 * 1024 };
const fixture = createHttpFixture(storage, { schemaPrefix: 'ossie_export_sources_119' });
const sha = (bytes: string | Uint8Array) => createHash('sha256').update(bytes).digest('hex');
let evidence = '';
beforeAll(async () => {
  if (!enabled) return;
  const target = new URL(Bun.env.DATABASE_URL ?? '');
  if (!['postgres:', 'postgresql:'].includes(target.protocol) || target.hostname !== '127.0.0.1'
    || !isDedicatedTestDatabasePort(target.port) || !isDedicatedTestDatabasePath(target.pathname) || target.search)
    throw Error('Use the authorized exact local test database.');
  storage.storageRoot = await mkdtemp('/tmp/ossie-export-sources-media-119-');
  evidence = await mkdtemp('/tmp/ossie-export-sources-evidence-119-');
  await fixture.setup();
  console.log(JSON.stringify({ schema: fixture.schema, media: storage.storageRoot, evidence }));
});
afterAll(async () => {
  if (!enabled) return;
  try { await fixture.teardown(); }
  finally { if (storage.storageRoot) await rm(storage.storageRoot, { recursive: true, force: true }); }
});
async function inspect(args: string[]) {
  const command = Bun.spawn(args, { stdout: 'pipe', stderr: 'pipe' });
  const [stdout, stderr, code] = await Promise.all([
    new Response(command.stdout).text(), new Response(command.stderr).text(), command.exited]);
  if (code !== 0) throw Error(`Owned export inspection failed (${code}): ${stderr.slice(0, 200)}`);
  return stdout;
}
// Complete synthetic table pins catch read-path writes outside the content rows.
async function pin() {
  const tables = await fixture.db`SELECT tablename FROM pg_tables WHERE schemaname=${fixture.schema} ORDER BY tablename`;
  const rows: Record<string, string> = {};
  for (const { tablename } of tables) {
    if (!/^[a-z0-9_]+$/.test(tablename)) throw Error('Invalid owned table.');
    const value = await fixture.db.unsafe(`SELECT coalesce(jsonb_agg(value ORDER BY value::text),'[]'::jsonb)::text AS value FROM (SELECT to_jsonb(t) AS value FROM "${tablename}" t) source`);
    rows[tablename] = sha(value[0].value);
  }
  const files: Record<string, string> = {};
  for (const name of (await readdir(storage.storageRoot, { recursive: true })).sort()) {
    const file = Bun.file(join(storage.storageRoot, name));
    if (await file.exists()) files[name] = sha(await file.bytes());
  }
  return { rows, files };
}

test.skipIf(!enabled)('current metadata and cover export from frozen Publication independently of a later saved Draft in all formats', async () => {
  const owner = await fixture.signup('export-current-owner');
  const organizationId = await fixture.organization(owner.client, 'export-current-organization');
  const project = await fixture.request(`/api/organizations/${organizationId}/projects`, owner.client,
    { name: 'Current export sources', slug: 'export-current-project' });
  expect(project.status).toBe(201);
  const projectId = project.data.project.id as string;
  const auth = (await fixture.db`SELECT s.id::text,s.user_id::text,u.name,u.email,s.active_organization_id::text
    FROM sessions s JOIN users u ON u.id=s.user_id WHERE s.user_id=${owner.userId} AND s.kind='portal'`)[0] as Session;
  async function asset(label: string, width: number, height: number, color: string) {
    const bytes = await sharp({ create: { width, height, channels: 3, background: color } }).png().toBuffer();
    const id = createId(), key = newStorageKey(), thumbnail = newStorageKey();
    await writeMediaFile(storage, key, bytes);
    await writeMediaFile(storage, thumbnail, await sharp(bytes).webp().toBuffer());
    await fixture.db`INSERT INTO media_assets(id,project_id,creator_id,filename,title,mime_type,width,height,byte_size,sha256,original_key,thumbnail_key)
      VALUES(${id},${projectId},${owner.userId},${`${label}.png`},${label},'image/png',${width},${height},${bytes.length},${sha(bytes)},${key},${thumbnail})`;
    return { id, key, bytes };
  }
  const image = await asset('Instruction original', 96, 48, '#225599');
  const cover = await asset('Publication cover original', 120, 60, '#f753a4');
  const seed = buildCaptureDraft('document', 'Published procedure', 'Frozen published summary', [{ assetId: image.id,
    width: 96, height: 48, instruction: 'Inspect the blue control', altText: 'Blue instruction image',
    sourceUrl: 'https://example.test/literal', click: { x: .5, y: .5 } }]);
  const doc = new Y.Doc();
  try {
    Y.applyUpdate(doc, seed.state);
    expect(editDraftCover(doc, null, { assetId: cover.id, altText: 'Distinct published pink cover' }, {})).toBe(true);
    expect(editDocumentIcon(doc, null, '👩🏽‍💻', {})).toBe(true);
    expect(editDocumentMetadata(doc, { locale: 'en', tags: [] }, { locale: 'hi-IN', tags: ['Published tag'] }, {})).toBe(true);
    seed.state = Y.encodeStateAsUpdate(doc); seed.canonical = decodeDraft(seed.state);
  } finally { doc.destroy(); }
  const created = await fixture.db.begin(tx => createContent(tx, auth, { id: projectId, organizationId }, seed, 'capture', [image.id, cover.id]));
  const id = created.content.id as string, base = `/api/contents/${id}/exports`;
  const published = await fixture.request(`/api/contents/${id}/publication-operations/${crypto.randomUUID()}`, owner.client,
    { generation: 1, revision: 1, draftDigest: sha(JSON.stringify(seed.canonical)) });
  expect(published.status).toBe(200);
  const publicationId = published.data.operation.publication.id as string;
  const current = await loadCollaborationDraft(fixture.db, auth, id, 1), update = new Y.Doc();
  try {
    Y.applyUpdate(update, current.state); const vector = Y.encodeStateVector(update);
    expect(editDraftCover(update, { assetId: cover.id, altText: 'Distinct published pink cover' }, null, {})).toBe(true);
    expect(editDocumentIcon(update, '👩🏽‍💻', '🐙', {})).toBe(true);
    expect(editDocumentMetadata(update, { locale: 'hi-IN', tags: ['Published tag'] }, { locale: 'fr', tags: ['Current tag'] }, {})).toBe(true);
    const title = getDraftLabel(update, { type: 'draft', field: 'title' });
    update.transact(() => { title.delete(0, title.length); title.insert(0, 'Current unpublished procedure'); }, {});
    const saved = await commitCollaborationUpdate(fixture.db, auth, id, 1, Y.encodeStateAsUpdate(update, vector), 1, undefined, storage);
    expect(saved.changed).toBe(true); expect(saved.revision).toBe(2);
  } finally { update.destroy(); }
  const member = await fixture.signup('export-current-member');
  await fixture.db`INSERT INTO organization_memberships(organization_id,user_id,role) VALUES(${organizationId},${member.userId},'member')`;
  expect((await fixture.request(`/api/projects/${projectId}/members`, owner.client, { userId: member.userId })).status).toBe(200);
  const review = await fixture.request(`${base}/review`, member.client);
  expect(review.status).toBe(200); expect(review.data.publication.id).toBe(publicationId);
  expect(review.data.publication.title).toBe('Published procedure');
  expect(review.data.draft.title).toBe('Current unpublished procedure');
  expect(review.data.draft.source.revision).toBe(2);
  const baseline = await pin();
  async function prepare(source: DocumentExportProposal['source'], format: DocumentExportProposal['format']) {
    const body = { source, format, publicationTheme: review.data.publicationTheme, publicationFontPair: review.data.publicationFontPair,
      options: { includeContents: true, includeSourceLinks: true, includeCaptions: true, themeColors: true },
      ...(format === 'pdf' ? { pdf: { pageSize: 'a4', orientation: 'portrait', includeCover: true, printBackground: true, imageQuality: 'original' } } : {}) };
    const requestId = crypto.randomUUID();
    const response = await fetch(`${fixture.origin}${base}/${requestId}`, { method: 'POST', headers: { cookie: member.client.cookie,
      origin: fixture.origin, 'content-type': 'application/json' }, body: JSON.stringify(body) });
    return { response, body, requestId };
  }
  for (const source of [{ kind: 'publication' as const, publicationId }, review.data.draft.source]) {
    const retained = source.kind === 'publication', label = retained ? 'publication' : 'draft';
    for (const format of ['html', 'markdown', 'pdf'] as const) {
      const { response, body, requestId } = await prepare(source, format);
      expect(response.status).toBe(200);
      const bytes = new Uint8Array(await response.arrayBuffer());
      expect(response.headers.get('x-ossie-export-request')).toBe(requestId);
      expect(response.headers.get('x-ossie-export-proposal')).toBe(sha(JSON.stringify(body)));
      expect(response.headers.get('x-ossie-export-sha256')).toBe(sha(bytes));
      expect(response.headers.get('content-length')).toBe(String(bytes.length));
      expect(response.headers.get('cache-control')).toBe('no-store');
      const expectedTitle = retained ? 'Published procedure' : 'Current unpublished procedure';
      const path = join(evidence, `${label}-${format}.${format === 'pdf' ? 'pdf' : 'zip'}`);
      await Bun.write(path, bytes);
      if (format === 'pdf') {
        expect(response.headers.get('content-type')).toBe('application/pdf');
        const text = await inspect(['pdftotext', path, '-']);
        expect(text).toContain(expectedTitle); expect(text).toContain('Inspect the blue control');
        expect(text).toContain(retained ? '👩🏽‍💻' : '🐙');
        expect(text).toContain(retained ? 'Publication published' : 'Unpublished saved Draft');
        if (retained) expect(text).not.toContain('Current unpublished procedure');
        const images = await inspect(['pdfimages', '-list', path]);
        expect(images).toMatch(/image\s+96\s+48/);
        expect(/image\s+120\s+60/.test(images)).toBe(retained);
        // Chromium emits a tagged catalog language; inspect original PDF bytes,
        // rather than inferring it from filename or text extraction.
        expect(Buffer.from(bytes).toString('latin1')).toContain(`/Lang (${retained ? 'hi-IN' : 'fr'})`);
        await inspect(['pdftoppm', '-scale-to', '1000', '-png', path, join(evidence, `${label}-pdf-page`)]);
      } else {
        expect(response.headers.get('content-type')).toBe('application/zip');
        const files = unzipSync(bytes), text = strFromU8(files[format === 'html' ? 'index.html' : 'guide.md']!);
        expect(text).toContain(expectedTitle); expect(text).toContain(retained ? '👩🏽‍💻' : '🐙');
        expect(format === 'html' ? text : strFromU8(files['README.txt']!)).toContain(retained ? 'hi-IN' : 'fr');
        expect(text).toContain(retained ? 'Publication published' : 'Unpublished saved Draft');
        if (retained) expect(text).not.toContain('Current unpublished procedure');
        const media = Object.entries(files).filter(([name]) => name.startsWith('media/'));
        expect(media.length).toBe(retained ? 2 : 1);
        if (format === 'html') expect(media.some(([, value]) => sha(value) === sha(image.bytes))).toBe(true);
        expect(media.some(([, value]) => sha(value) === sha(cover.bytes))).toBe(retained);
      }
    }
  }
  expect(await pin()).toEqual(baseline);
  // A historical cover missing on disk may not silently disappear from an
  // immutable export or poison the unrelated current Draft source.
  const original = join(storage.storageRoot, cover.key), moved = `${original}.fixture-missing`;
  await rename(original, moved);
  try {
    for (const format of ['html', 'markdown', 'pdf'] as const) {
      const { response } = await prepare({ kind: 'publication', publicationId }, format);
      expect(response.status).toBe(422); expect(response.headers.get('content-disposition')).toBeNull();
      expect(response.headers.get('x-ossie-export-sha256')).toBeNull();
      expect(await response.json()).toEqual({ error: 'A referenced image is unavailable. Review the selected Document source and its media.' });
    }
    const { response } = await prepare(review.data.draft.source, 'html');
    expect(response.status).toBe(200); await response.arrayBuffer();
  } finally { await rename(moved, original); }
  expect(await pin()).toEqual(baseline);
  await fixture.db`DELETE FROM project_memberships WHERE project_id=${projectId} AND user_id=${member.userId}`;
  for (const format of ['html', 'markdown', 'pdf'] as const) {
    const { response } = await prepare({ kind: 'publication', publicationId }, format);
    expect(response.status).toBe(404); expect(response.headers.get('content-disposition')).toBeNull();
    await response.arrayBuffer();
  }
  await Bun.write(join(evidence, 'source-pins.json'), JSON.stringify(baseline, null, 2));
}, 60000);
