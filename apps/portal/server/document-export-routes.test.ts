import { afterAll, beforeAll, expect, test } from 'bun:test';
import { createHash } from 'node:crypto';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import sharp from 'sharp';
import * as Y from 'yjs';
import { buildCaptureDraft, createDocumentGif, createId, decodeDraft, type DocumentDraft } from '@ossie/shared';
import type { Session } from './core';
import { createContent } from './content-store';
import { createHttpFixture } from './http-test-fixture';
import { newStorageKey, writeMediaFile } from './media-storage';

const storage = { storageRoot: '', maxFileBytes: 1024 * 1024 }, fixture = createHttpFixture(storage);
const sha = (value: string | Uint8Array) => createHash('sha256').update(value).digest('hex');
beforeAll(async () => { storage.storageRoot = await mkdtemp(join(tmpdir(), 'ossie-export-074-')); await fixture.setup(); });
afterAll(async () => { await fixture.teardown(); if (storage.storageRoot) await rm(storage.storageRoot, { recursive: true, force: true }); });
async function setup(label: string, includeGif = false) {
  const actor = await fixture.signup(label), organizationId = await fixture.organization(actor.client, label);
  const project = await fixture.request(`/api/organizations/${organizationId}/projects`, actor.client, { name: label, slug: label });
  expect(project.status).toBe(201);
  const projectId = project.data.project.id as string;
  const auth = (await fixture.db`SELECT s.id::text,user_id::text,u.name,u.email,active_organization_id::text FROM sessions s
    JOIN users u ON u.id=s.user_id WHERE user_id=${actor.userId} AND kind='portal'`)[0] as Session;
  const bytes = await sharp({ create: { width: 9, height: 7, channels: 4, background: { r: 53, g: 86, b: 190, alpha: 1 } } }).png().toBuffer();
  const assetId = createId(), originalKey = newStorageKey(), thumbnailKey = newStorageKey();
  await writeMediaFile(storage, originalKey, bytes); await writeMediaFile(storage, thumbnailKey, await sharp(bytes).webp().toBuffer());
  await fixture.db`INSERT INTO media_assets(id,project_id,creator_id,filename,title,mime_type,width,height,byte_size,sha256,original_key,thumbnail_key)
    VALUES(${assetId},${projectId},${actor.userId},'private-name.png','Private label','image/png',9,7,${bytes.length},${sha(bytes)},${originalKey},${thumbnailKey})`;
  const seed = buildCaptureDraft('document', 'Exported immutable guide', '', [{ assetId, width: 9, height: 7,
    instruction: 'Inspect the picture', altText: 'A blue square', sourceUrl: null, click: { x: .2, y: .4 } }]);
  let gifId: string | undefined, gifBytes: Buffer | undefined;
  if (includeGif) {
    gifId = createId(); gifBytes = await sharp(bytes).gif().toBuffer();
    const key = newStorageKey(), preview = newStorageKey();
    await writeMediaFile(storage, key, gifBytes); await writeMediaFile(storage, preview, await sharp(bytes).webp().toBuffer());
    await fixture.db`INSERT INTO media_assets(id,project_id,creator_id,filename,title,mime_type,width,height,byte_size,sha256,original_key,thumbnail_key)
      VALUES(${gifId},${projectId},${actor.userId},'private.gif','Private GIF label','image/gif',9,7,${gifBytes.length},${sha(gifBytes)},${key},${preview})`;
    const doc = new Y.Doc();
    try {
      Y.applyUpdate(doc, seed.state); const draft = decodeDraft(seed.state) as DocumentDraft;
      createDocumentGif(doc, createId(), { assetId: gifId, altText: 'A local GIF' },
        { sectionId: draft.sections[0]!.id, previousBlockId: draft.sections[0]!.blocks[0]!.id, nextBlockId: null }, {});
      seed.state = Y.encodeStateAsUpdate(doc); seed.canonical = decodeDraft(seed.state);
    } finally { doc.destroy(); }
  }
  const created = await fixture.db.begin(tx => createContent(tx, auth, { id: projectId, organizationId }, seed, 'capture', [assetId, ...(gifId ? [gifId] : [])]));
  const id = created.content.id as string;
  const published = await fixture.request(`/api/contents/${id}/publication-operations/${crypto.randomUUID()}`, actor.client,
    { generation: 1, revision: 1, draftDigest: sha(JSON.stringify(decodeDraft(seed.state))) });
  expect(published.status).toBe(200);
  return { actor, auth, organizationId, projectId, id, publicationId: published.data.operation.publication.id as string,
    assetId, bytes, gifBytes, originalKey, seed, base: `/api/contents/${id}/exports` };
}
type Setup = Awaited<ReturnType<typeof setup>>;
function proposal(s: Setup) { return { source: { kind: 'publication', publicationId: s.publicationId }, format: 'html', publicationTheme: 'ossie-pop', publicationFontPair: 'ossie-pop',
  options: { includeContents: true, includeSourceLinks: true, includeCaptions: true, themeColors: true } }; }
function prepare(s: Setup, body: object, client = s.actor.client, requestId = crypto.randomUUID()) {
  return fetch(`${fixture.origin}${s.base}/${requestId}`, { method: 'POST', headers: { cookie: client.cookie, origin: fixture.origin, 'content-type': 'application/json' }, body: JSON.stringify(body) });
}

test('font-only publication appearance changes reject stale Prepare and package the fresh selected pair', async () => {
  const s = await setup('export-font-pair');
  const initial = await prepare(s, proposal(s));
  expect(initial.status).toBe(200); await initial.arrayBuffer();
  await fixture.db`UPDATE organizations SET publication_font_pair='atelier' WHERE id=${s.organizationId}`;
  const stale = await prepare(s, proposal(s));
  await stale.arrayBuffer();
  expect(stale.status).toBe(409);
  const review = await fixture.request(`${s.base}/review`, s.actor.client);
  expect(review.data.publicationTheme).toBe('ossie-pop');
  expect(review.data.publicationFontPair).toBe('atelier');
  const fresh = await prepare(s, { ...proposal(s), publicationFontPair: review.data.publicationFontPair });
  expect(fresh.status).toBe(200);
  const { unzipSync, strFromU8 } = await import('fflate');
  const archive = unzipSync(new Uint8Array(await fresh.arrayBuffer()));
  expect(strFromU8(archive['index.html']!)).toContain('data-ossie-font-pair="atelier"');
  expect(strFromU8(archive['styles.css']!)).toContain("font-family: 'Literata Variable'");
  expect(strFromU8(archive['styles.css']!)).toContain("font-family: 'Instrument Sans Variable'");
});
async function member(s: Setup, label: string) {
  const actor = await fixture.signup(label);
  await fixture.db`INSERT INTO organization_memberships(organization_id,user_id,role) VALUES(${s.organizationId},${actor.userId},'member')`;
  expect((await fixture.request(`/api/projects/${s.projectId}/members`, s.actor.client, { userId: actor.userId })).status).toBe(200);
  return actor;
}

test('authorized export review and packaged immutable Publication prepare are read-only and independent of Link availability', async () => {
  const s = await setup('export-source'), reader = await member(s, 'export-member'), outsider = await fixture.signup('export-outsider');
  const linked = await fixture.request(`/api/contents/${s.id}/link-operations/${crypto.randomUUID()}`, s.actor.client,
    { publicationId: s.publicationId, name: 'Revoked independently', slug: 'reader', expiresAt: null });
  expect(linked.status).toBe(200);
  expect((await fixture.request(`/api/contents/${s.id}/link-revoke-operations/${crypto.randomUUID()}`, s.actor.client,
    { linkId: linked.data.operation.link.id, revision: 1 })).status).toBe(200);
  const baseline = { refs: await fixture.db`SELECT asset_id::text,reference_kind,reference_id::text FROM media_references WHERE project_id=${s.projectId} ORDER BY asset_id,reference_kind,reference_id`,
    audit: (await fixture.db`SELECT count(*)::int AS count FROM audit_events WHERE project_id=${s.projectId}`)[0].count };
  expect((await fixture.request(`${s.base}/review`)).status).toBe(401);
  expect((await prepare(s, proposal(s), { cookie: '' })).status).toBe(401);
  expect((await fixture.request(`${s.base}/review`, outsider.client)).status).toBe(404);
  const review = await fixture.request(`${s.base}/review`, reader.client);
  expect(review.status).toBe(200);
  expect(Object.keys(review.data).sort()).toEqual(['canExportDraft', 'content', 'draft', 'publication', 'publicationFontPair', 'publicationTheme']);
  expect(review.data.content).toEqual({ id: s.id, projectId: s.projectId, title: 'Exported immutable guide' });
  expect(review.data.draft.source).toEqual({ kind: 'draft', generation: 1, revision: 1, draftDigest: sha(JSON.stringify(s.seed.canonical)) });
  expect(review.data.draft.savedAt).toMatch(/^\d{4}-/); expect(review.data.canExportDraft).toBe(true);
  expect(review.data.publication.id).toBe(s.publicationId);
  const requestId = crypto.randomUUID();
  const response = await prepare(s, proposal(s), reader.client, requestId);
  expect(response.status).toBe(200); expect(response.headers.get('content-type')).toBe('application/zip');
  const bytes = new Uint8Array(await response.arrayBuffer());
  expect(bytes.slice(0, 2)).toEqual(new Uint8Array([80, 75]));
  expect(response.headers.get('x-ossie-export-request')).toBe(requestId);
  expect(response.headers.get('x-ossie-export-proposal')).toBe(sha(JSON.stringify(proposal(s))));
  const { unzipSync } = await import('fflate');
  const entries = unzipSync(bytes);
  expect(new TextDecoder().decode(entries['index.html'])).toContain('Exported immutable guide');
  expect(entries['media/asset-1.png']).toEqual(new Uint8Array(s.bytes));
  expect(response.headers.get('x-ossie-export-sha256')).toBe(sha(bytes));
  expect(response.headers.get('content-length')).toBe(String(bytes.length));
  expect(response.headers.get('x-ossie-export-filename')).toMatch(/^[a-z0-9-]+\.zip$/);
  expect(response.headers.get('content-disposition')).toContain('attachment;');
  expect(response.headers.get('cache-control')).toBe('no-store'); expect(response.headers.get('x-content-type-options')).toBe('nosniff');
  const again = await prepare(s, proposal(s), reader.client, requestId); expect(again.status).toBe(200); await again.arrayBuffer();
  const draftResponse = await prepare(s, { ...proposal(s), source: review.data.draft.source }, reader.client);
  expect(draftResponse.status).toBe(200); await draftResponse.arrayBuffer();
  expect((await fixture.db`SELECT encoded_state,generation,revision FROM content_drafts WHERE content_id=${s.id}`)[0])
    .toEqual({ encoded_state: Buffer.from(s.seed.state), generation: 1, revision: 1 });
  expect((await fixture.db`SELECT count(*)::int AS count FROM content_history WHERE content_id=${s.id}`)[0].count).toBe(1);
  expect((await fixture.db`SELECT count(*)::int AS count FROM document_publications WHERE content_id=${s.id}`)[0].count).toBe(1);
  expect(await fixture.db`SELECT asset_id::text,reference_kind,reference_id::text FROM media_references WHERE project_id=${s.projectId} ORDER BY asset_id,reference_kind,reference_id`).toEqual(baseline.refs);
  expect((await fixture.db`SELECT count(*)::int AS count FROM audit_events WHERE project_id=${s.projectId}`)[0].count).toBe(baseline.audit);
  expect(sha(await Bun.file(join(storage.storageRoot, s.originalKey)).bytes())).toBe(sha(s.bytes));
  await fixture.db`DELETE FROM project_memberships WHERE project_id=${s.projectId} AND user_id=${reader.userId}`;
  expect((await prepare(s, proposal(s), reader.client)).status).toBe(404);
});

test('export rejects stale saved Draft and theme proposals, cross-source IDs, malformed options and external POST origin', async () => {
  const s = await setup('export-fences'), review = await fixture.request(`${s.base}/review`, s.actor.client);
  expect(review.status).toBe(200);
  await fixture.db`UPDATE contents SET revision=2 WHERE id=${s.id}`;
  await fixture.db`UPDATE content_drafts SET revision=2 WHERE content_id=${s.id}`;
  expect((await prepare(s, { ...proposal(s), source: review.data.draft.source })).status).toBe(409);
  const immutable = await prepare(s, proposal(s)); expect(immutable.status).toBe(200); await immutable.arrayBuffer();
  await fixture.db`UPDATE organizations SET publication_theme='atelier' WHERE id=${s.organizationId}`;
  expect((await prepare(s, proposal(s))).status).toBe(409);
  const foreign = await setup('export-foreign-publication');
  expect((await prepare(s, { ...proposal(s), publicationTheme: 'atelier', source: { kind: 'publication', publicationId: foreign.publicationId } })).status).toBe(404);
  expect((await prepare(s, { ...proposal(s), surprise: true })).status).toBe(422);
  expect((await prepare(s, { ...proposal(s), options: { ...proposal(s).options, themeColors: 'true' } })).status).toBe(422);
  const crossSite = await fetch(`${fixture.origin}${s.base}/${crypto.randomUUID()}`, { method: 'POST', headers: { cookie: s.actor.client.cookie,
    origin: 'https://external.example', 'content-type': 'application/json' }, body: JSON.stringify(proposal(s)) });
  expect(crossSite.status).toBe(403);
});

test('export fails the complete preparation for corrupt or missing-source media and deleted content', async () => {
  const s = await setup('export-media');
  await writeFile(join(storage.storageRoot, s.originalKey), new Uint8Array([1, 2, 3]));
  const failed = await prepare(s, proposal(s)); expect(failed.status).toBe(422);
  expect(failed.headers.get('content-type')).toContain('application/json'); expect(failed.headers.get('content-disposition')).toBeNull();
  expect(JSON.stringify(await failed.json())).not.toContain('private-name');
  await writeFile(join(storage.storageRoot, s.originalKey), s.bytes);
  await fixture.db`DELETE FROM media_references WHERE reference_kind='draft' AND reference_id=${s.id} AND asset_id=${s.assetId}`;
  const review = await fixture.request(`${s.base}/review`, s.actor.client); expect(review.status).toBe(200);
  expect((await prepare(s, { ...proposal(s), source: review.data.draft.source })).status).toBe(422);
  const retained = await prepare(s, proposal(s)); expect(retained.status).toBe(200); await retained.arrayBuffer();
  await fixture.db`UPDATE contents SET deleted_at=clock_timestamp() WHERE id=${s.id}`;
  expect((await prepare(s, proposal(s))).status).toBe(404);
});

test('export denies a session expiring during a real retained-media lock wait', async () => {
  for (const format of ['html', 'markdown', 'pdf']) {
    const s = await setup(`export-late-${format}`);
    let acquired!: () => void, release!: () => void, blockerPid = 0;
    const held = new Promise<void>(resolve => { acquired = resolve; }), resume = new Promise<void>(resolve => { release = resolve; });
    const blocker = fixture.db.begin(async tx => { blockerPid = (await tx`SELECT pg_backend_pid() AS pid`)[0].pid; await tx`SELECT id FROM media_assets WHERE id=${s.assetId} FOR UPDATE`; acquired(); await resume; });
    await held;
    try {
      await fixture.db`UPDATE sessions SET expires_at=clock_timestamp()+interval '2 seconds' WHERE id=${s.auth.id}`;
      const response = prepare(s, format === 'pdf' ? pdfProposal(s) : { ...proposal(s), format });
      let waiting = false;
      for (let attempt = 0; attempt < 40; attempt++) {
        if ((await fixture.db`SELECT count(*)::int AS count FROM pg_stat_activity WHERE ${blockerPid}=ANY(pg_blocking_pids(pid))`)[0].count) { waiting = true; break; }
        await Bun.sleep(25);
      }
      expect(waiting).toBe(true); await Bun.sleep(2100); release(); await blocker;
      expect((await response).status).toBe(401);
    } finally { release(); await blocker; }
  }
}, 10000);


test('configured input/output and concurrent preparation budgets fail without partial downloads and release admission', async () => {
  const s = await setup('export-budgets');
  const names = ['EXPORT_MAX_INPUT_BYTES', 'EXPORT_MAX_OUTPUT_BYTES', 'EXPORT_MAX_CONCURRENT'] as const;
  const prior = names.map(name => process.env[name]);
  let release: (() => void) | undefined, blocker: Promise<unknown> | undefined;
  try {
    process.env.EXPORT_MAX_INPUT_BYTES = '1';
    await writeFile(join(storage.storageRoot, s.originalKey), new Uint8Array([1, 2, 3]));
    const tooLarge = await prepare(s, proposal(s)); expect(tooLarge.status).toBe(413);
    expect(tooLarge.headers.get('content-disposition')).toBeNull();
    await writeFile(join(storage.storageRoot, s.originalKey), s.bytes);
    delete process.env.EXPORT_MAX_INPUT_BYTES;
    process.env.EXPORT_MAX_OUTPUT_BYTES = '1';
    expect((await prepare(s, proposal(s))).status).toBe(413);
    delete process.env.EXPORT_MAX_OUTPUT_BYTES;
    process.env.EXPORT_MAX_CONCURRENT = '1';
    let acquired!: () => void, pid = 0;
    const held = new Promise<void>(resolve => { acquired = resolve; }), resume = new Promise<void>(resolve => { release = resolve; });
    blocker = fixture.db.begin(async tx => { pid = (await tx`SELECT pg_backend_pid() AS pid`)[0].pid;
      await tx`SELECT id FROM media_assets WHERE id=${s.assetId} FOR UPDATE`; acquired(); await resume; });
    await held;
    const first = prepare(s, proposal(s));
    let waiting = false;
    for (let attempt = 0; attempt < 40; attempt++) {
      if ((await fixture.db`SELECT count(*)::int AS count FROM pg_stat_activity WHERE ${pid}=ANY(pg_blocking_pids(pid))`)[0].count) { waiting = true; break; }
      await Bun.sleep(25);
    }
    expect(waiting).toBe(true);
    expect((await prepare(s, proposal(s))).status).toBe(503);
    release!(); await blocker;
    const success = await first; expect(success.status).toBe(200); await success.arrayBuffer();
    const retry = await prepare(s, proposal(s)); expect(retry.status).toBe(200); await retry.arrayBuffer();
  } finally {
    release?.(); await blocker;
    names.forEach((name, i) => { if (prior[i] === undefined) delete process.env[name]; else process.env[name] = prior[i]; });
    await writeFile(join(storage.storageRoot, s.originalKey), s.bytes);
  }
});


test('Markdown prepare uses the same private source boundary and packages local PNG/GIF without mutating immutable records', async () => {
  const s = await setup('export-markdown', true), reader = await member(s, 'markdown-member');
  const before = { draft: (await fixture.db`SELECT encoded_state,generation,revision FROM content_drafts WHERE content_id=${s.id}`)[0],
    refs: await fixture.db`SELECT asset_id::text,reference_kind,reference_id::text FROM media_references WHERE project_id=${s.projectId} ORDER BY asset_id,reference_kind,reference_id`,
    events: (await fixture.db`SELECT count(*)::int AS count FROM audit_events WHERE project_id=${s.projectId}`)[0].count };
  const selected = { ...proposal(s), format: 'markdown' }, requestId = crypto.randomUUID();
  const response = await prepare(s, selected, reader.client, requestId);
  expect(response.status).toBe(200);
  const bytes = new Uint8Array(await response.arrayBuffer()), { unzipSync } = await import('fflate'), entries = unzipSync(bytes);
  expect(entries['guide.md']).toBeDefined(); expect(entries['index.html']).toBeUndefined();
  const markdown = new TextDecoder().decode(entries['guide.md']);
  expect(markdown).toContain('Exported immutable guide'); expect(markdown).toContain('Inspect the picture'); expect(markdown).toContain('A local GIF');
  expect(Object.values(entries).some(value => sha(value) === sha(s.bytes))).toBe(true);
  expect(Object.values(entries).some(value => sha(value) === sha(s.gifBytes!))).toBe(true);
  expect(response.headers.get('x-ossie-export-request')).toBe(requestId);
  expect(response.headers.get('x-ossie-export-proposal')).toBe(sha(JSON.stringify(selected)));
  expect(response.headers.get('x-ossie-export-sha256')).toBe(sha(bytes));
  expect(response.headers.get('x-ossie-export-filename')).toBe('exported-immutable-guide-markdown.zip');
  expect(response.headers.get('content-length')).toBe(String(bytes.length)); expect(response.headers.get('cache-control')).toBe('no-store');
  expect((await prepare(s, { ...selected, format: 'pdf' })).status).toBe(422);
  const review = await fixture.request(`${s.base}/review`, reader.client);
  await fixture.db`UPDATE contents SET revision=2 WHERE id=${s.id}`; await fixture.db`UPDATE content_drafts SET revision=2 WHERE content_id=${s.id}`;
  expect((await prepare(s, { ...selected, source: review.data.draft.source }, reader.client)).status).toBe(409);
  await fixture.db`UPDATE contents SET revision=1 WHERE id=${s.id}`; await fixture.db`UPDATE content_drafts SET revision=1 WHERE content_id=${s.id}`;
  await fixture.db`UPDATE organizations SET publication_theme='atelier' WHERE id=${s.organizationId}`;
  expect((await prepare(s, selected, reader.client)).status).toBe(409);
  await fixture.db`UPDATE organizations SET publication_theme='ossie-pop' WHERE id=${s.organizationId}`;
  expect((await fixture.db`SELECT encoded_state,generation,revision FROM content_drafts WHERE content_id=${s.id}`)[0]).toEqual(before.draft);
  expect(await fixture.db`SELECT asset_id::text,reference_kind,reference_id::text FROM media_references WHERE project_id=${s.projectId} ORDER BY asset_id,reference_kind,reference_id`).toEqual(before.refs);
  expect((await fixture.db`SELECT count(*)::int AS count FROM audit_events WHERE project_id=${s.projectId}`)[0].count).toBe(before.events);
  expect((await fixture.db`SELECT count(*)::int AS count FROM content_history WHERE content_id=${s.id}`)[0].count).toBe(1);
  expect((await fixture.db`SELECT count(*)::int AS count FROM document_publications WHERE content_id=${s.id}`)[0].count).toBe(1);
  expect(sha(await Bun.file(join(storage.storageRoot, s.originalKey)).bytes())).toBe(sha(s.bytes));
});

function pdfProposal(s: Setup) {
  return { ...proposal(s), format: 'pdf', pdf: { pageSize: 'a4', orientation: 'portrait', includeCover: true, printBackground: true, imageQuality: 'original' } };
}

test('real sandboxed Chromium PDF uses the frozen private source, exact receipt and preserves original Draft/Publication/media', async () => {
  const s = await setup('export-pdf', true), reader = await member(s, 'pdf-member'), outsider = await fixture.signup('pdf-outsider');
  const before = { draft: (await fixture.db`SELECT encoded_state,generation,revision FROM content_drafts WHERE content_id=${s.id}`)[0],
    refs: await fixture.db`SELECT asset_id::text,reference_kind,reference_id::text FROM media_references WHERE project_id=${s.projectId} ORDER BY asset_id,reference_kind,reference_id`,
    audit: (await fixture.db`SELECT count(*)::int AS count FROM audit_events WHERE project_id=${s.projectId}`)[0].count };
  const requestId = crypto.randomUUID(), selected = pdfProposal(s);
  expect((await prepare(s, selected, { cookie: '' })).status).toBe(401);
  expect((await prepare(s, selected, outsider.client)).status).toBe(404);
  const response = await prepare(s, selected, reader.client, requestId);
  expect(response.status).toBe(200); expect(response.headers.get('content-type')).toBe('application/pdf');
  const bytes = new Uint8Array(await response.arrayBuffer());
  expect(new TextDecoder().decode(bytes.slice(0, 5))).toBe('%PDF-');
  expect(response.headers.get('x-ossie-export-request')).toBe(requestId);
  expect(response.headers.get('x-ossie-export-proposal')).toBe(sha(JSON.stringify(selected)));
  expect(response.headers.get('x-ossie-export-sha256')).toBe(sha(bytes));
  expect(response.headers.get('x-ossie-export-filename')).toBe('exported-immutable-guide-pdf.pdf');
  expect(response.headers.get('content-disposition')).toBe('attachment; filename="exported-immutable-guide-pdf.pdf"');
  expect(response.headers.get('content-length')).toBe(String(bytes.length)); expect(response.headers.get('cache-control')).toBe('no-store');
  expect(response.headers.get('x-content-type-options')).toBe('nosniff');
  const text = Bun.spawn(['pdftotext', '-', '-'], { stdin: bytes, stdout: 'pipe', stderr: 'pipe' });
  expect(await new Response(text.stdout).text()).toContain('Exported immutable guide'); expect(await text.exited).toBe(0);
  expect((await fixture.db`SELECT encoded_state,generation,revision FROM content_drafts WHERE content_id=${s.id}`)[0]).toEqual(before.draft);
  expect(await fixture.db`SELECT asset_id::text,reference_kind,reference_id::text FROM media_references WHERE project_id=${s.projectId} ORDER BY asset_id,reference_kind,reference_id`).toEqual(before.refs);
  expect((await fixture.db`SELECT count(*)::int AS count FROM audit_events WHERE project_id=${s.projectId}`)[0].count).toBe(before.audit);
  expect((await fixture.db`SELECT count(*)::int AS count FROM content_history WHERE content_id=${s.id}`)[0].count).toBe(1);
  expect((await fixture.db`SELECT count(*)::int AS count FROM document_publications WHERE content_id=${s.id}`)[0].count).toBe(1);
  expect(sha(await Bun.file(join(storage.storageRoot, s.originalKey)).bytes())).toBe(sha(s.bytes));
  const review = await fixture.request(`${s.base}/review`, reader.client);
  await fixture.db`UPDATE contents SET revision=2 WHERE id=${s.id}`; await fixture.db`UPDATE content_drafts SET revision=2 WHERE content_id=${s.id}`;
  expect((await prepare(s, { ...selected, source: review.data.draft.source }, reader.client)).status).toBe(409);
  await fixture.db`UPDATE organizations SET publication_theme='atelier' WHERE id=${s.organizationId}`;
  expect((await prepare(s, selected, reader.client)).status).toBe(409);
  expect((await prepare(s, { ...proposal(s), format: 'pdf' })).status).toBe(422);
  expect((await prepare(s, { ...selected, pdf: { ...selected.pdf, imageQuality: 'thumbnail' } })).status).toBe(422);
}, 20000);

test('unavailable Chromium fails PDF alone without partial attachment or native diagnostics and releases admission', async () => {
  const s = await setup('export-pdf-unavailable');
  const previous = process.env.PDF_CHROMIUM_EXECUTABLE, concurrent = process.env.EXPORT_MAX_CONCURRENT;
  try {
    process.env.PDF_CHROMIUM_EXECUTABLE = '/tmp/ossie-no-such-chromium-076'; process.env.EXPORT_MAX_CONCURRENT = '1';
    for (let attempt = 0; attempt < 2; attempt++) {
      const response = await prepare(s, pdfProposal(s));
      expect(response.status).toBe(503); expect(response.headers.get('content-type')).toContain('application/json');
      expect(response.headers.get('content-disposition')).toBeNull(); expect(response.headers.get('x-ossie-export-filename')).toBeNull();
      const error = JSON.stringify(await response.json()); expect(error).toContain('Chromium');
      expect(error).not.toContain('/tmp/ossie-no-such-chromium'); expect(error).not.toContain('LaunchOptions');
    }
    const html = await prepare(s, proposal(s)); expect(html.status).toBe(200); await html.arrayBuffer();
  } finally {
    if (previous === undefined) delete process.env.PDF_CHROMIUM_EXECUTABLE; else process.env.PDF_CHROMIUM_EXECUTABLE = previous;
    if (concurrent === undefined) delete process.env.EXPORT_MAX_CONCURRENT; else process.env.EXPORT_MAX_CONCURRENT = concurrent;
  }
});

test('PDF final session check denies output after an admitted real Chromium render outlasts the session', async () => {
  const s = await setup('export-pdf-final-session');
  const wrapper = join(storage.storageRoot, 'delayed-pdf-chromium.sh'), marker = join(storage.storageRoot, 'pdf-render-entered');
  const previous = process.env.PDF_CHROMIUM_EXECUTABLE;
  // A test-owned launch delay makes expiry deterministic without changing any
  // Chromium arguments or disabling its sandbox, or adding production hooks.
  await writeFile(wrapper, `#!/bin/sh\nprintf 'started' > '${marker}'\nsleep 2.5\nexec /usr/bin/chromium "$@"\n`, { mode: 0o700 });
  try {
    process.env.PDF_CHROMIUM_EXECUTABLE = wrapper;
    await fixture.db`UPDATE sessions SET expires_at=clock_timestamp()+interval '2 seconds' WHERE id=${s.auth.id}`;
    const pending = prepare(s, pdfProposal(s));
    let entered = false;
    for (let attempt = 0; attempt < 100; attempt++) {
      if (await Bun.file(marker).exists()) { entered = true; break; }
      await Bun.sleep(20);
    }
    expect(entered).toBe(true);
    const response = await pending;
    expect(response.status).toBe(401); expect(response.headers.get('content-disposition')).toBeNull();
    expect(response.headers.get('x-ossie-export-filename')).toBeNull();
    expect(await response.json()).toEqual({ error: 'Sign in to continue.' });
  } finally {
    if (previous === undefined) delete process.env.PDF_CHROMIUM_EXECUTABLE; else process.env.PDF_CHROMIUM_EXECUTABLE = previous;
    await rm(wrapper, { force: true }); await rm(marker, { force: true });
  }
}, 15000);

test('PDF rendering failure reports safe scoped422 without partial output and releases admission for retry', async () => {
  const s = await setup('export-pdf-render-error');
  const wrapper = join(storage.storageRoot, 'no-fonts-pdf-chromium.sh');
  const previous = process.env.PDF_CHROMIUM_EXECUTABLE, concurrent = process.env.EXPORT_MAX_CONCURRENT;
  await writeFile(wrapper, '#!/bin/sh\nexec /usr/bin/chromium --disable-remote-fonts "$@"\n', { mode: 0o700 });
  try {
    process.env.EXPORT_MAX_CONCURRENT = '1';
    // Even a matching immutable hash/size cannot turn malformed bytes into a
    // verified source. This failure is deliberately before PDF native rendering.
    const corrupt = new Uint8Array([1, 2, 3]);
    await writeFile(join(storage.storageRoot, s.originalKey), corrupt);
    await fixture.db`UPDATE media_assets SET byte_size=${corrupt.length},sha256=${sha(corrupt)} WHERE id=${s.assetId}`;
    const invalid = await prepare(s, pdfProposal(s)); expect(invalid.status).toBe(422);
    expect(invalid.headers.get('content-disposition')).toBeNull();
    expect(await invalid.json()).toEqual({ error: 'A referenced image is unavailable. Review the selected Document source and its media.' });
    await writeFile(join(storage.storageRoot, s.originalKey), s.bytes);
    await fixture.db`UPDATE media_assets SET byte_size=${s.bytes.length},sha256=${sha(s.bytes)} WHERE id=${s.assetId}`;
    // The source now verifies. Blocking remote fonts in actual Chromium reaches
    // its separate required-font readiness gate with sandbox unchanged.
    process.env.PDF_CHROMIUM_EXECUTABLE = wrapper;
    const response = await prepare(s, pdfProposal(s));
    expect(response.status).toBe(422); expect(response.headers.get('content-type')).toContain('application/json');
    expect(response.headers.get('content-disposition')).toBeNull(); expect(response.headers.get('x-ossie-export-filename')).toBeNull();
    expect(await response.json()).toEqual({ error: 'This Document could not be prepared for PDF. Check its images and retry the reviewed export.' });
    if (previous === undefined) delete process.env.PDF_CHROMIUM_EXECUTABLE; else process.env.PDF_CHROMIUM_EXECUTABLE = previous;
    const retried = await prepare(s, pdfProposal(s)); expect(retried.status).toBe(200);
    expect(new TextDecoder().decode(new Uint8Array(await retried.arrayBuffer()).slice(0, 5))).toBe('%PDF-');
  } finally {
    if (previous === undefined) delete process.env.PDF_CHROMIUM_EXECUTABLE; else process.env.PDF_CHROMIUM_EXECUTABLE = previous;
    if (concurrent === undefined) delete process.env.EXPORT_MAX_CONCURRENT; else process.env.EXPORT_MAX_CONCURRENT = concurrent;
    await writeFile(join(storage.storageRoot, s.originalKey), s.bytes);
    await fixture.db`UPDATE media_assets SET byte_size=${s.bytes.length},sha256=${sha(s.bytes)} WHERE id=${s.assetId}`;
    await rm(wrapper, { force: true });
  }
}, 15000);
