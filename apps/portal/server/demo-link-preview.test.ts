import { afterAll, beforeAll, expect, test } from 'bun:test';
import { createHash } from 'node:crypto';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import sharp from 'sharp';
import { buildCaptureDraft, createId, decodeDraft } from '@ossie/shared';
import type { Session } from './core';
import { createContent } from './content-store';
import { createHttpFixture } from './http-test-fixture';
import { demoLinkPreviewRoutes } from './demo-link-preview';
import { newStorageKey, writeMediaFile, readMediaFile } from './media-storage';

const storage = { storageRoot: '', maxFileBytes: 1024 * 1024 };
const fixture = createHttpFixture(storage);
beforeAll(async () => { storage.storageRoot = await mkdtemp(join(tmpdir(), 'ossie-demo-preview-082-')); await fixture.setup(); });
afterAll(async () => { await fixture.teardown(); if (storage.storageRoot) await rm(storage.storageRoot, { recursive: true, force: true }); });
async function setup(label: string) {
  const actor = await fixture.signup(label), organizationId = await fixture.organization(actor.client, label);
  const project = await fixture.request(`/api/organizations/${organizationId}/projects`, actor.client, { name: label, slug: label });
  expect(project.status).toBe(201);
  const projectId = project.data.project.id as string;
  const auth = (await fixture.db`SELECT s.id::text,user_id::text,u.name,u.email,active_organization_id::text FROM sessions s
    JOIN users u ON u.id=s.user_id WHERE user_id=${actor.userId} AND kind='portal'`)[0] as Session;
  const bytes = await sharp({ create: { width: 9, height: 7, channels: 4, background: { r: 53, g: 86, b: 190, alpha: 1 } } }).png().toBuffer();
  const thumbnail = await sharp(bytes).webp().toBuffer();
  const assetId = createId(), unrelatedId = createId();
  let originalKey = '';
  for (const asset of [assetId, unrelatedId]) {
    const key = newStorageKey(), preview = newStorageKey();
    if (asset === assetId) originalKey = key;
    const original = asset === assetId ? bytes : await sharp({ create: { width: 9, height: 7, channels: 4, background: { r: 99, g: 40, b: 80, alpha: 1 } } }).png().toBuffer();
    await writeMediaFile(storage, key, original); await writeMediaFile(storage, preview, thumbnail);
    await fixture.db`INSERT INTO media_assets(id,project_id,creator_id,filename,title,mime_type,width,height,byte_size,sha256,original_key,thumbnail_key)
      VALUES(${asset},${projectId},${actor.userId},'private-filename.png','Private Library title','image/png',9,7,${original.length},${createHash('sha256').update(original).digest('hex')},${key},${preview})`;
  }
  const seed = buildCaptureDraft('demo', 'Immutable guide', '', [{ assetId, width: 9, height: 7,
    instruction: 'Inspect the picture', altText: 'A blue square', sourceUrl: null, click: { x: .2, y: .4 } }]);
  const created = await fixture.db.begin(tx => createContent(tx, auth, { id: projectId, organizationId }, seed, 'capture', [assetId]));
  const id = created.content.id as string;
  const publication = await fixture.request(`/api/contents/${id}/publication-operations/${crypto.randomUUID()}`, actor.client,
    { generation: 1, revision: 1, draftDigest: createHash('sha256').update(JSON.stringify(decodeDraft(seed.state))).digest('hex') });
  expect(publication.status).toBe(200);
  const publicationId = publication.data.operation.publication.id as string;
  const linked = await fixture.request(`/api/contents/${id}/link-operations/${crypto.randomUUID()}`, actor.client,
    { publicationId, name: 'Private Link label', slug: 'reader', expiresAt: null });
  expect(linked.status).toBe(200);
  const linkId = linked.data.operation.link.id as string;
  return { actor, auth, organizationId, projectId, id, linkId, publicationId, assetId, unrelatedId, bytes, thumbnail, originalKey,
    state: seed.state, draft: seed.canonical, path: `/api/contents/${id}/links/${linkId}/demo-preview` };
}
async function member(s: Awaited<ReturnType<typeof setup>>, label: string) {
  const actor = await fixture.signup(label);
  await fixture.db`INSERT INTO organization_memberships(organization_id,user_id,role) VALUES(${s.organizationId},${actor.userId},'member')`;
  expect((await fixture.request(`/api/projects/${s.projectId}/members`, s.actor.client, { userId: actor.userId })).status).toBe(200);
  return actor;
}

test('private Link preview requires current Project read access and returns only the exact immutable reader payload', async () => {
  const s = await setup('preview-reader'), reader = await member(s, 'preview-member'), outsider = await fixture.signup('preview-outsider');
  const before = await pinSource(s);
  const references = await fixture.db`SELECT asset_id::text,reference_kind,reference_id::text FROM media_references WHERE project_id=${s.projectId} ORDER BY asset_id,reference_kind,reference_id`;
  const events = (await fixture.db`SELECT count(*)::int AS count FROM audit_events WHERE project_id=${s.projectId}`)[0].count;
  expect((await fixture.request(s.path, s.actor.client)).status).toBe(200);
  expect((await fixture.request(s.path)).status).toBe(401);
  expect((await fixture.request(s.path, outsider.client)).status).toBe(404);
  for (const actor of [s.actor, reader]) {
    const response = await fetch(`${fixture.origin}${s.path}`, { headers: { cookie: actor.client.cookie } });
    expect(response.status).toBe(200); expect(response.headers.get('cache-control')).toBe('no-store');
    expect(response.headers.get('referrer-policy')).toBe('no-referrer');
    expect(await response.json()).toEqual({ kind: 'demo', draft: s.draft, publicationTheme: 'ossie-pop', publicationFontPair: 'ossie-pop' });
  }
  await fixture.db`UPDATE organizations SET publication_theme='atelier' WHERE id=${s.organizationId}`;
  expect((await fixture.request(s.path, reader.client)).data.publicationTheme).toBe('atelier');
  await fixture.db`UPDATE organizations SET publication_font_pair='midnight-signal' WHERE id=${s.organizationId}`;
  expect((await fixture.request(s.path, reader.client)).data).toEqual({ kind: 'demo', draft: s.draft, publicationTheme: 'atelier', publicationFontPair: 'midnight-signal' });
  await fixture.db`DELETE FROM project_memberships WHERE project_id=${s.projectId} AND user_id=${reader.userId}`;
  expect((await fixture.request(s.path, reader.client)).status).toBe(404);
  expect((await fixture.request(`/api/contents/${createId()}/links/${s.linkId}/demo-preview`, s.actor.client)).status).toBe(404);
  for (const suffix of ['?preview=1', '?readerRetry=0', '/extra', '/media/not-an-id/original'])
    expect((await fixture.request(`${s.path}${suffix}`, s.actor.client)).status).toBe(404);
  expect((await fixture.request(s.path, s.actor.client, {})).status).toBe(405);
  const metadata = await fixture.request(`${s.path}/media/${s.assetId}`, reader.client);
  // Reader was removed above; no reduced asset data may survive its authority loss.
  expect(metadata.status).toBe(404);
  const asset = await fixture.request(`${s.path}/media/${s.assetId}`, s.actor.client);
  expect(asset.data).toEqual({ asset: { id: s.assetId, mimeType: 'image/png', width: 9, height: 7 } });
  expect((await fixture.request(`${s.path}/media/${s.assetId}?readerRetry=1`, s.actor.client)).status).toBe(404);
  expect((await fixture.db`SELECT count(*)::int n FROM demo_link_visits WHERE content_id=${s.id}`)[0].n).toBe(0);
  expect((await fixture.db`SELECT count(*)::int n FROM demo_link_events WHERE content_id=${s.id}`)[0].n).toBe(0);
  const saved = (await fixture.db`SELECT encoded_state,generation,revision FROM content_drafts WHERE content_id=${s.id}`)[0];
  expect(saved.encoded_state).toEqual(s.state); expect([saved.generation, saved.revision]).toEqual([1, 1]);
  expect((await fixture.db`SELECT count(*)::int AS count FROM content_history WHERE content_id=${s.id}`)[0].count).toBe(1);
  expect((await fixture.db`SELECT count(*)::int AS count FROM demo_publications WHERE content_id=${s.id}`)[0].count).toBe(1);
  expect((await fixture.db`SELECT publication_id::text,revision FROM demo_links WHERE id=${s.linkId}`)[0]).toEqual({ publication_id: s.publicationId, revision: 1 });
  expect(await fixture.db`SELECT asset_id::text,reference_kind,reference_id::text FROM media_references WHERE project_id=${s.projectId} ORDER BY asset_id,reference_kind,reference_id`).toEqual(references);
  expect((await fixture.db`SELECT count(*)::int AS count FROM audit_events WHERE project_id=${s.projectId}`)[0].count).toBe(events);
  expect((await fixture.db`SELECT count(*)::int AS count FROM demo_link_operations WHERE content_id=${s.id}`)[0].count).toBe(1);
  expect(await pinSource(s)).toEqual(before);
});

test('private preview media binds the chosen Publication, verifies retained bytes and observes Link revocation', async () => {
  const s = await setup('preview-media');
  for (const [variant, bytes] of [['original', s.bytes], ['thumbnail', s.thumbnail]] as const) {
    const url = `${fixture.origin}${s.path}/media/${s.assetId}/${variant}?readerRetry=1`;
    expect((await fetch(url)).status).toBe(401);
    const response = await fetch(url, { headers: { cookie: s.actor.client.cookie } });
    expect(response.status).toBe(200); expect(new Uint8Array(await response.arrayBuffer())).toEqual(new Uint8Array(bytes));
    expect(response.headers.get('cache-control')).toBe('no-store'); expect(response.headers.get('content-disposition')).not.toContain('private-filename');
  }
  expect((await fixture.request(`${s.path}/media/${s.unrelatedId}/original`, s.actor.client)).status).toBe(404);
  for (const query of ['readerRetry=-1', 'readerRetry=01', 'readerRetry=0&readerRetry=1', 'readerRetry=0&preview=1'])
    expect((await fixture.request(`${s.path}/media/${s.assetId}/original?${query}`, s.actor.client)).status).toBe(404);
  await writeFile(join(storage.storageRoot, s.originalKey), new Uint8Array([1, 2, 3]));
  expect((await fixture.request(`${s.path}/media/${s.assetId}/original`, s.actor.client)).status).toBe(404);
  await writeFile(join(storage.storageRoot, s.originalKey), s.bytes);
  expect((await fixture.request(`/api/contents/${s.id}/link-revoke-operations/${crypto.randomUUID()}`, s.actor.client,
    { linkId: s.linkId, revision: 1 })).status).toBe(200);
  for (const suffix of ['', `/media/${s.assetId}`, `/media/${s.assetId}/original`, `/media/${s.assetId}/thumbnail`])
    expect((await fixture.request(`${s.path}${suffix}`, s.actor.client)).status).toBe(404);
});

test('private preview uses the same active Link and deletion gates as its public copy', async () => {
  const s = await setup('preview-lifecycle');
  await fixture.db`UPDATE contents SET deleted_at=clock_timestamp() WHERE id=${s.id}`;
  expect((await fixture.request(s.path, s.actor.client)).status).toBe(404);
  await fixture.db`UPDATE contents SET deleted_at=NULL WHERE id=${s.id}`;
  await fixture.db`UPDATE projects SET deleted_at=clock_timestamp(),recovery_deadline=clock_timestamp()+interval '30 days' WHERE id=${s.projectId}`;
  expect((await fixture.request(s.path, s.actor.client)).status).toBe(404);
  await fixture.db`UPDATE projects SET deleted_at=NULL,recovery_deadline=NULL WHERE id=${s.projectId}`;
  // Use a valid receipt-backed expiring Link rather than corrupting its immutable creation facts.
  const expiresAt = new Date(Date.now() + 1500).toISOString();
  const linked = await fixture.request(`/api/contents/${s.id}/link-operations/${crypto.randomUUID()}`, s.actor.client,
    { publicationId: s.publicationId, name: 'Expires soon', slug: 'expires', expiresAt });
  expect(linked.status).toBe(200);
  const path = `/api/contents/${s.id}/links/${linked.data.operation.link.id}/demo-preview`;
  expect((await fixture.request(path, s.actor.client)).status).toBe(200);
  await Bun.sleep(1600);
  expect((await fixture.request(path, s.actor.client)).status).toBe(404);
  expect((await fixture.request(`${path}/media/${s.assetId}/original`, s.actor.client)).status).toBe(404);
});


test('private preview rejects a session that expires while waiting for its verified media lock', async () => {
  const s = await setup('preview-session-expiry');
  let acquired!: () => void, release!: () => void;
  const held = new Promise<void>(resolve => { acquired = resolve; });
  const resume = new Promise<void>(resolve => { release = resolve; });
  const blocker = fixture.db.begin(async tx => {
    await tx`SELECT id FROM media_assets WHERE id=${s.assetId} FOR UPDATE`;
    acquired(); await resume;
  });
  await held;
  try {
    await fixture.db`UPDATE sessions SET expires_at=clock_timestamp()+interval '2 seconds' WHERE id=${s.auth.id}`;
    const request = fixture.request(`${s.path}/media/${s.assetId}/original`, s.actor.client);
    let waiting = false;
    for (let attempt = 0; attempt < 40; attempt++) {
      const blocked = await fixture.db`SELECT count(*)::int AS count FROM pg_stat_activity
        WHERE wait_event_type='Lock' AND query LIKE '%FROM media_assets WHERE project_id=%'`;
      if (blocked[0].count) { waiting = true; break; }
      await Bun.sleep(25);
    }
    expect(waiting).toBe(true);
    await Bun.sleep(2100);
    release(); await blocker;
    expect((await request).status).toBe(401);
  } finally { release(); await blocker; }
});

async function pinSource(s: Awaited<ReturnType<typeof setup>>) {
 return {
  content: await fixture.db`SELECT * FROM contents WHERE id=${s.id}`,
  draft: await fixture.db`SELECT * FROM content_drafts WHERE content_id=${s.id}`,
  history: await fixture.db`SELECT * FROM content_history WHERE content_id=${s.id} ORDER BY id`,
  publications: await fixture.db`SELECT * FROM demo_publications WHERE content_id=${s.id} ORDER BY id`,
  media: await fixture.db`SELECT * FROM media_assets WHERE project_id=${s.projectId} ORDER BY id`,
  originalSha: createHash('sha256').update(await readMediaFile(storage,s.originalKey)).digest('hex'),
 };
}

test('preview rejects extension sessions and corrupt or foreign immutable targets without authoring changes',async()=>{
 const s=await setup('demo-preview-integrity'),other=await setup('demo-preview-other');
 const before=await pinSource(s);
 const base=await fixture.request(s.path,s.actor.client);expect(base.status).toBe(200);
 expect((await fixture.request(`/api/contents/${s.id}/links/${other.linkId}/demo-preview`,s.actor.client)).status).toBe(404);
 const authorization=(await fixture.db`INSERT INTO extension_authorizations(actor_id,operation_id,instance_id,origin,code_digest,code_challenge,credential_digest)
  SELECT ${s.actor.userId},${crypto.randomUUID()},id,${fixture.origin},${'a'.repeat(64)},${'A'.repeat(43)},${'b'.repeat(64)} FROM deployment_identity RETURNING id::text`)[0].id as string;
 await fixture.db`UPDATE sessions SET kind='extension',extension_authorization_id=${authorization} WHERE id=${s.auth.id}`;
 expect((await fixture.request(s.path,s.actor.client)).status).toBe(401);
 await fixture.db`UPDATE sessions SET kind='portal',extension_authorization_id=NULL WHERE id=${s.auth.id}`;
 const saved=(await fixture.db`SELECT canonical_text FROM demo_publications WHERE id=${s.publicationId}`)[0].canonical_text as string;
 await fixture.db`UPDATE demo_publications SET canonical_text=replace(canonical_text,'Immutable guide','Changed guide') WHERE id=${s.publicationId}`;
 expect((await fixture.request(s.path,s.actor.client)).status).toBe(404);
 expect((await fixture.request(`${s.path}/media/${s.assetId}`,s.actor.client)).status).toBe(404);
 await fixture.db`UPDATE demo_publications SET canonical_text=${saved} WHERE id=${s.publicationId}`;
 expect((await fixture.request(s.path,s.actor.client)).status).toBe(200);
 expect(await pinSource(s)).toEqual(before);
 expect((await fixture.db`SELECT count(*)::int n FROM demo_link_visits WHERE content_id=${s.id}`)[0].n).toBe(0);
});


test('private preview cancels after a real media lock wait and cannot return protected bytes',async()=>{
 const s=await setup('demo-preview-abort');
 const before=await pinSource(s);
 let acquired!:()=>void,release!:()=>void,blockerPid=0;
 const held=new Promise<void>(resolve=>{acquired=resolve;}),resume=new Promise<void>(resolve=>{release=resolve;});
 const blocker=fixture.db.begin(async tx=>{
  await tx`SELECT id FROM media_assets WHERE id=${s.assetId} FOR UPDATE`;
  blockerPid=(await tx`SELECT pg_backend_pid() AS pid`)[0].pid as number;
  acquired();await resume;
 });
 await held;
 try {
  const controller=new AbortController();
  // Direct route boundary retains a signal during a real DB wait; HTTP disconnect propagation is not claimed.
  const pending=demoLinkPreviewRoutes(fixture.db,storage,new Request(`${fixture.origin}${s.path}/media/${s.assetId}/original`,{signal:controller.signal}),s.auth);
  let waiting=false;
  for(let attempt=0;attempt<40;attempt++){
   if((await fixture.db`SELECT count(*)::int n FROM pg_stat_activity WHERE ${blockerPid}=ANY(pg_blocking_pids(pid))`)[0].n){waiting=true;break;}
   await Bun.sleep(25);
  }
  expect(waiting).toBe(true);controller.abort();release();await blocker;
  const response=await pending;expect(response?.status).toBe(503);
  expect(await response?.json()).toEqual({error:'This Link could not be loaded. Try again.'});
  expect(await pinSource(s)).toEqual(before);
  expect((await fixture.db`SELECT count(*)::int n FROM demo_link_visits WHERE content_id=${s.id}`)[0].n).toBe(0);
 }finally{release();await blocker;}
});
