import { afterAll, beforeAll, expect, test } from 'bun:test';
import { buildBlankDraft, buildCaptureDraft, createId, decodeDraft, type DemoDraft, type DraftBootstrap } from '@ossie/shared';
import { createHttpFixture } from './http-test-fixture';
import { createContent } from './content-store';
import { ApiError, type Session } from './core';
import { demoPublicationRoutes } from './demo-publication-routes';
import { commitCollaborationUpdate } from './collaboration-store';
import { commitContentRestore } from './document-restore';
import { purgeExpiredProjects } from './project-maintenance';

import { createHash } from 'node:crypto';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import sharp from 'sharp';
import * as Y from 'yjs';
import { newStorageKey, writeMediaFile } from './media-storage';

const storage = { storageRoot: '', maxFileBytes: 25 * 1024 * 1024 };
const fixture = createHttpFixture(storage);
const sha = (v: string | Uint8Array) => createHash('sha256').update(v).digest('hex');
beforeAll(async () => { storage.storageRoot = await mkdtemp(join(tmpdir(), 'ossie-demo-publication-081-')); await fixture.setup(); });
afterAll(async () => { await fixture.teardown(); if (storage.storageRoot) await rm(storage.storageRoot, { recursive: true, force: true }); });
async function authFor(userId: string) {
  return (await fixture.db`SELECT s.id::text,user_id::text,u.name,u.email,active_organization_id::text
    FROM sessions s JOIN users u ON u.id=s.user_id WHERE user_id=${userId} AND kind='portal'`)[0] as Session;
}
async function setup(label: string) {
  const actor = await fixture.signup(label), organizationId = await fixture.organization(actor.client, label);
  const projectId = (await fixture.request(`/api/organizations/${organizationId}/projects`, actor.client, { name: label, slug: label })).data.project.id as string;
  const auth = await authFor(actor.userId);
  const bytes = await sharp({ create: { width: 9, height: 7, channels: 4, background: { r: 180, g: 45, b: 90, alpha: 1 } } }).png().toBuffer();
  const assetId = createId(), key = newStorageKey();
  await writeMediaFile(storage, key, bytes);
  await fixture.db`INSERT INTO media_assets(id,project_id,creator_id,filename,title,mime_type,width,height,byte_size,sha256,original_key,thumbnail_key)
    VALUES(${assetId},${projectId},${actor.userId},'source.png','Protected Demo original','image/png',9,7,${bytes.length},${sha(bytes)},${key},${newStorageKey()})`;
  const seed = buildCaptureDraft('demo', 'Recorded Demo', 'Immutable instructions', [{ assetId, width: 9, height: 7, instruction: 'Finish this flow', altText: 'Finish button', sourceUrl: null, click: { x: .5, y: .5 } }]);
  const base = { actor, organizationId, projectId, auth, assetId, key, bytes };
  return seedContent(base, seed);
}
type Base = { actor: Awaited<ReturnType<typeof fixture.signup>>; organizationId: string; projectId: string; auth: Session; assetId: string; key: string; bytes: Uint8Array };
async function seedContent(base: Base, seed: DraftBootstrap, assets = [base.assetId]) {
  const created = await fixture.db.begin(tx => createContent(tx, base.auth, { id: base.projectId, organizationId: base.organizationId }, seed, 'capture', assets));
  return { ...base, id: created.content.id as string, draft: decodeDraft(seed.state) as DemoDraft, state: seed.state };
}
type Setup = Awaited<ReturnType<typeof setup>>;
const proposal = (s: Setup) => ({ generation: 1, revision: 1, draftDigest: sha(JSON.stringify(s.draft)) });
function mutateSeed(s: Setup, change: (doc: Y.Doc, draft: DemoDraft) => void): DraftBootstrap {
  const doc = new Y.Doc();
  try { Y.applyUpdate(doc, s.state); change(doc, s.draft); const state = Y.encodeStateAsUpdate(doc); return { state, canonical: decodeDraft(state) }; }
  finally { doc.destroy(); }
}


test('an authorized saved empty Demo has a repairable publication review without changing its Draft', async () => {
  const actor = await fixture.signup('demo-publication-review');
  const organizationId = await fixture.organization(actor.client, 'demo-publication-review');
  const project = await fixture.request(`/api/organizations/${organizationId}/projects`, actor.client,
    { name: 'Demo publication review', slug: 'demo-publication-review' });
  expect(project.status).toBe(201);
  const projectId = project.data.project.id as string;
  const auth = (await fixture.db`SELECT s.id::text,user_id::text,u.name,u.email,active_organization_id::text
    FROM sessions s JOIN users u ON u.id=s.user_id WHERE user_id=${actor.userId} AND kind='portal'`)[0] as Session;
  const seed = buildBlankDraft('demo', 'Review this Demo', 'Keep this saved summary');
  const created = await fixture.db.begin(tx => createContent(tx, auth, { id: projectId, organizationId }, seed, 'blank'));
  const id = created.content.id as string;
  const before = await fixture.db`SELECT encoded_state,projection,generation,revision FROM content_drafts WHERE content_id=${id}`;
  const review = await fixture.request(`/api/contents/${id}/publication-review`, actor.client);
  expect(review.status).toBe(200);
  expect(review.data.content).toMatchObject({ id, projectId, kind: 'demo', title: 'Review this Demo', generation: 1, revision: 1 });
  expect(review.data.draft).toEqual(seed.canonical);
  expect(review.data.canPublish).toBe(true);
  expect(review.data.readiness.ready).toBe(false);
  expect(review.data.readiness.issues).toEqual([
    { code: 'missing-start', location: { field: 'chapters', chapterId: seed.canonical.kind === 'demo' ? seed.canonical.chapters[0]!.id : '', screenId: null, overlayId: null } },
  ]);
  const refused = await fixture.request(`/api/contents/${id}/publication-operations/${crypto.randomUUID()}`, actor.client, review.data.source);
  expect(refused.status).toBe(422);
  expect(refused.data.issues).toEqual(review.data.readiness.issues);
  expect((await fixture.db`SELECT count(*)::int AS n FROM demo_publications WHERE content_id=${id}`)[0].n).toBe(0);
  expect(review.data.latestPublication).toBeNull();
  expect(review.data.publications).toEqual([]);
  expect(review.data.changedSincePublication).toBeNull();
  expect(await fixture.db`SELECT encoded_state,projection,generation,revision FROM content_drafts WHERE content_id=${id}`).toEqual(before);
});

test('real HTTP publishes a captured playable Demo once, protects exact originals and leaves Draft/history unchanged', async () => {
  const s = await setup('demo-publish-original'), uuid = crypto.randomUUID();
  const before = await fixture.db`SELECT encoded_state,projection,generation,revision FROM content_drafts WHERE content_id=${s.id}`;
  const review = await fixture.request(`/api/contents/${s.id}/publication-review`, s.actor.client);
  expect(review.status).toBe(200); expect(review.data.readiness.ready).toBe(true);
  const saved = await fixture.request(`/api/contents/${s.id}/publication-operations/${uuid}`, s.actor.client, proposal(s));
  expect(saved.status).toBe(200);
  expect(saved.data.operation).toMatchObject({ operationId: uuid, publication: { kind: 'demo', contentId: s.id, projectId: s.projectId,
    chapterCount: 1, screenCount: 1, overlayCount: 1, mediaCount: 1, source: proposal(s) } });
  const pid = saved.data.operation.publication.id;
  expect((await fixture.request(`/api/contents/${s.id}/publications/${pid}`, s.actor.client)).data.draft).toEqual(s.draft);
  expect((await fixture.request(`/api/contents/${s.id}/publication-operations/${uuid}`, s.actor.client, proposal(s))).data).toEqual(saved.data);
  expect((await fixture.request(`/api/contents/${s.id}/publication-operations/${uuid}`, s.actor.client, { ...proposal(s), revision: 2 })).status).toBe(409);
  expect((await fixture.db`SELECT count(*)::int AS n FROM demo_publications WHERE content_id=${s.id}`)[0].n).toBe(1);
  expect(await fixture.db`SELECT encoded_state,projection,generation,revision FROM content_drafts WHERE content_id=${s.id}`).toEqual(before);
  expect((await fixture.db`SELECT count(*)::int AS n FROM content_history WHERE content_id=${s.id}`)[0].n).toBe(1);
  expect((await fixture.db`SELECT asset_id::text FROM media_references WHERE reference_kind='publication' AND reference_id=${pid}`).map((r: {asset_id:string}) => r.asset_id)).toEqual([s.assetId]);
  expect(await Bun.file(join(storage.storageRoot, s.key)).bytes()).toEqual(new Uint8Array(s.bytes));
});

test('contained crop publishes and reads the same immutable source while preserving Draft and original bytes',async()=>{
 const base=await setup('demo-contained-crop'),crop={x:.1,y:.1,width:.7,height:.7};
 const s=await seedContent(base,mutateSeed(base,(doc,d)=>screenMap(doc,d).set('crop',crop))),uuid=crypto.randomUUID();
 const before=await fixture.db`SELECT * FROM content_drafts WHERE content_id=${s.id}`;
 const review=await fixture.request(`/api/contents/${s.id}/publication-review`,s.actor.client);
 expect(review.status).toBe(200);expect(review.data.readiness.ready).toBe(true);expect(review.data.readiness.issues).toEqual([]);expect(review.data.draft).toEqual(s.draft);
 const saved=await fixture.request(`/api/contents/${s.id}/publication-operations/${uuid}`,s.actor.client,proposal(s));expect(saved.status).toBe(200);
 const id=saved.data.operation.publication.id;expect(saved.data.operation).toMatchObject({operationId:uuid,publication:{source:proposal(s),chapterCount:1,screenCount:1,overlayCount:1,mediaCount:1}});
 const detail=await fixture.request(`/api/contents/${s.id}/publications/${id}`,s.actor.client);expect(detail.status).toBe(200);expect(detail.data.draft).toEqual(s.draft);
 expect((await fixture.request(`/api/contents/${s.id}/publication-operations/${uuid}`,s.actor.client)).data).toEqual(saved.data);
 expect(await fixture.db`SELECT * FROM content_drafts WHERE content_id=${s.id}`).toEqual(before);
 expect((await fixture.db`SELECT count(*)::int AS n FROM content_history WHERE content_id=${s.id}`)[0].n).toBe(1);
 expect((await fixture.db`SELECT asset_id::text FROM media_references WHERE reference_kind='publication' AND reference_id=${id}`).map((row:any)=>row.asset_id)).toEqual([s.assetId]);
 expect(await Bun.file(join(storage.storageRoot,s.key)).bytes()).toEqual(new Uint8Array(s.bytes));
});

async function direct(s: Setup, suffix: string, body?: object, signal?: AbortSignal) {
  const req = new Request(`${fixture.origin}/api/contents/${s.id}/${suffix}`, {
    method: body ? 'POST' : 'GET', headers: body ? { origin: fixture.origin, 'content-type': 'application/json' } : {},
    ...(body ? { body: JSON.stringify(body) } : {}), signal,
  });
  try { const r = await demoPublicationRoutes(fixture.db, storage, req, s.auth, fixture.origin); return { status: r!.status, data: await r!.json() }; }
  catch (error) { if (!(error instanceof ApiError)) throw error; return { status: error.status, data: { error: error.message, ...error.data } }; }
}
function screenMap(doc: Y.Doc, draft: DemoDraft) {
  return (doc.getMap('draft').get('screens') as Y.Map<Y.Map<unknown>>).get(draft.chapters[0]!.screens[0]!.id)!;
}
function destination(doc: Y.Doc, draft: DemoDraft, value: Record<string, string>) {
  const overlay = (doc.getMap('draft').get('overlays') as Y.Map<Y.Map<unknown>>).get(draft.chapters[0]!.screens[0]!.overlays[0]!.id)!;
  overlay.set('destination', new Y.Map(Object.entries(value)));
}

test('orphan routes, cycles and unsafe crop projections stay repairable without rewriting source', async () => {
  const base = await setup('demo-publication-blockers');
  for (const [change, code] of [
    [(doc: Y.Doc, d: DemoDraft) => destination(doc, d, { type: 'screen', screenId: createId() }), 'missing-screen'],
    [(doc: Y.Doc, d: DemoDraft) => destination(doc, d, { type: 'screen', screenId: d.chapters[0]!.screens[0]!.id }), 'no-reachable-finish'],
    [(doc: Y.Doc, d: DemoDraft) => {screenMap(doc,d).set('crop',{x:0,y:0,width:1e-14,height:1});const overlay=(doc.getMap('draft').get('overlays') as Y.Map<Y.Map<unknown>>).get(d.chapters[0]!.screens[0]!.overlays[0]!.id)!;(overlay.get('point') as Y.Map<unknown>).set('x',5e-15);}, 'presentation-unavailable'],
  ] as const) {
    const s = await seedContent(base, mutateSeed(base, change));
    const review = await fixture.request(`/api/contents/${s.id}/publication-review`, s.actor.client);
    expect(review.status).toBe(200); expect(review.data.readiness.ready).toBe(false);
    expect(review.data.draft).toEqual(s.draft);
    expect(review.data.readiness.issues).toEqual(expect.arrayContaining([expect.objectContaining({ code })]));
    const rejected = await fixture.request(`/api/contents/${s.id}/publication-operations/${crypto.randomUUID()}`, s.actor.client, proposal(s));
    expect(rejected.status).toBe(422);
    expect((await fixture.db`SELECT count(*)::int AS n FROM demo_publications WHERE content_id=${s.id}`)[0].n).toBe(0);
  }
  // A corrupt native accessibility field cannot bypass strict saved-source decode.
  const doc = new Y.Doc();
  try {
    Y.applyUpdate(doc, base.state); const label = screenMap(doc, base.draft).get('altText') as Y.Text;
    label.delete(0, label.length); label.insert(0, '   ');
    await fixture.db`UPDATE content_drafts SET encoded_state=${Buffer.from(Y.encodeStateAsUpdate(doc))} WHERE content_id=${base.id}`;
  } finally { doc.destroy(); }
  expect((await fixture.request(`/api/contents/${base.id}/publication-review`, base.actor.client)).status).toBe(404);
});

test('media review verifies same-Project claims, original SHA/decode and literal Screen dimensions', async () => {
  const base = await setup('demo-publication-media');
  const mismatched = await seedContent(base, mutateSeed(base, (doc, draft) => screenMap(doc, draft).set('width', 10)));
  const review = await fixture.request(`/api/contents/${mismatched.id}/publication-review`, base.actor.client);
  expect(review.data.readiness.issues).toEqual([{ code: 'image-dimensions-mismatch', assetId: base.assetId,
    location: { field: 'image', chapterId: mismatched.draft.chapters[0]!.id, screenId: mismatched.draft.chapters[0]!.screens[0]!.id } }]);
  expect((await fixture.request(`/api/contents/${mismatched.id}/publication-operations/${crypto.randomUUID()}`, base.actor.client, proposal(mismatched))).status).toBe(422);
  await fixture.db`DELETE FROM media_references WHERE reference_kind='draft' AND reference_id=${base.id}`;
  expect((await fixture.request(`/api/contents/${base.id}/publication-review`, base.actor.client)).data.readiness.issues[0].code).toBe('media-unavailable');
  const other = await setup('demo-publication-foreign-media');
  const foreign = await seedContent(other, mutateSeed(other, (doc, draft) => screenMap(doc, draft).set('assetId', base.assetId)), []);
  expect((await fixture.request(`/api/contents/${foreign.id}/publication-review`, other.actor.client)).data.readiness.issues[0].code).toBe('media-unavailable');
  await fixture.db`UPDATE media_assets SET sha256=${'0'.repeat(64)} WHERE id=${other.assetId}`;
  expect((await fixture.request(`/api/contents/${other.id}/publication-review`, other.actor.client)).data.readiness.issues[0].code).toBe('media-unavailable');
  const invalidImage = new TextEncoder().encode('A correctly hashed file that is not an image');
  await Bun.write(join(storage.storageRoot, other.key), invalidImage);
  await fixture.db`UPDATE media_assets SET sha256=${sha(invalidImage)},byte_size=${invalidImage.length} WHERE id=${other.assetId}`;
  expect((await fixture.request(`/api/contents/${other.id}/publication-review`, other.actor.client)).data.readiness.issues[0].code).toBe('media-unavailable');
  await rm(join(storage.storageRoot, other.key));
  expect((await fixture.request(`/api/contents/${other.id}/publication-operations/${crypto.randomUUID()}`, other.actor.client, proposal(other))).status).toBe(422);
});

test('Member can privately review/read but only publisher with current read access can recover own operation after role loss', async () => {
  const s = await setup('demo-publication-roles'), member = await fixture.signup('demo-publication-member');
  await fixture.db`INSERT INTO organization_memberships(organization_id,user_id,role) VALUES(${s.organizationId},${member.userId},'member')`;
  expect((await fixture.request(`/api/projects/${s.projectId}/members`, s.actor.client, { userId: member.userId })).status).toBe(200);
  const review = await fixture.request(`/api/contents/${s.id}/publication-review`, member.client);
  expect(review.status).toBe(200); expect(review.data.canPublish).toBe(false);
  expect((await fixture.request(`/api/contents/${s.id}/publication-operations/${crypto.randomUUID()}`, member.client, proposal(s))).status).toBe(403);
  const uuid = crypto.randomUUID(), saved = await fixture.request(`/api/contents/${s.id}/publication-operations/${uuid}`, s.actor.client, proposal(s));
  const pid = saved.data.operation.publication.id;
  expect((await fixture.request(`/api/contents/${s.id}/publications/${pid}`, member.client)).data.draft).toEqual(s.draft);
  expect((await fixture.request(`/api/contents/${s.id}/publication-operations/${uuid}`, member.client)).data.operation).toBeNull();
  const outsider = await fixture.signup('demo-publication-outsider');
  expect((await fixture.request(`/api/contents/${s.id}/publications/${pid}`, outsider.client)).status).toBe(404);
  await fixture.db.begin(async tx => {
    await tx`UPDATE projects SET owner_id=${member.userId} WHERE id=${s.projectId}`;
    await tx`UPDATE project_memberships SET role=CASE WHEN user_id=${member.userId} THEN 'owner' ELSE 'member' END WHERE project_id=${s.projectId}`;
    await tx`UPDATE organization_memberships SET role='member' WHERE organization_id=${s.organizationId} AND user_id=${s.actor.userId}`;
  });
  expect((await fixture.request(`/api/contents/${s.id}/publication-operations/${uuid}`, s.actor.client, proposal(s))).status).toBe(403);
  expect((await fixture.request(`/api/contents/${s.id}/publication-operations/${uuid}`, s.actor.client)).data).toEqual(saved.data);
  await fixture.db`DELETE FROM project_memberships WHERE project_id=${s.projectId} AND user_id=${s.actor.userId}`;
  expect((await fixture.request(`/api/contents/${s.id}/publication-operations/${uuid}`, s.actor.client)).status).toBe(404);
});

test('exact concurrent UUID is one commit; stale source rejects while receipt survives newer save and Restore', async () => {
  const s = await setup('demo-publication-recovery'), uuid = crypto.randomUUID();
  const responses = await Promise.all([direct(s, `publication-operations/${uuid}`, proposal(s)), direct(s, `publication-operations/${uuid}`, proposal(s))]);
  expect(responses.map(r => r.status)).toEqual([200, 200]); expect(responses[0]!.data).toEqual(responses[1]!.data);
  const stored = responses[0]!.data;
  const other = await seedContent(s, { state: s.state, canonical: s.draft });
  expect((await direct(other, `publication-operations/${uuid}`)).status).toBe(409);
  const doc = new Y.Doc();
  try {
    Y.applyUpdate(doc, s.state); const vector = Y.encodeStateVector(doc), summary = doc.getMap('draft').get('summary') as Y.Text;
    summary.insert(summary.length, ' Updated');
    await commitCollaborationUpdate(fixture.db, s.auth, s.id, 1, Y.encodeStateAsUpdate(doc, vector), 1);
  } finally { doc.destroy(); }
  expect((await direct(s, 'publication-review')).data.changedSincePublication).toBe(true);
  expect((await direct(s, `publication-operations/${crypto.randomUUID()}`, proposal(s))).status).toBe(409);
  const historyId = (await fixture.db`SELECT id::text FROM content_history WHERE content_id=${s.id} AND revision=1`)[0].id;
  await commitContentRestore(fixture.db, storage, s.auth, s.id, crypto.randomUUID(), { historyId, expectedGeneration: 1, expectedRevision: 2, confirmation: true }, async () => {}, 'demo');
  expect((await direct(s, `publication-operations/${uuid}`, proposal(s))).data).toEqual(stored);
  expect((await direct(s, `publications/${stored.operation.publication.id}`)).data.draft).toEqual(s.draft);
  expect((await fixture.db`SELECT count(*)::int AS n FROM demo_publications WHERE content_id=${s.id}`)[0].n).toBe(1);
});

test('stored copy rejects corrupt source, counts, claims and Audit, instead of returning a plausible immutable copy', async () => {
  const s = await setup('demo-publication-integrity'), uuid = crypto.randomUUID();
  const saved = await direct(s, `publication-operations/${uuid}`, proposal(s)), pid = saved.data.operation.publication.id;
  const changed = JSON.stringify({ ...s.draft, summary: 'Unrecorded substitution' });
  await fixture.db`UPDATE demo_publications SET canonical_text=${changed},draft_digest=${sha(changed)} WHERE id=${pid}`;
  expect((await direct(s, `publications/${pid}`)).status).toBe(409);
  await fixture.db`UPDATE demo_publications SET canonical_text=${JSON.stringify(s.draft)},draft_digest=${proposal(s).draftDigest},screen_count=2 WHERE id=${pid}`;
  expect((await direct(s, `publication-operations/${uuid}`)).status).toBe(409);
  await fixture.db`UPDATE demo_publications SET screen_count=1 WHERE id=${pid}`;
  await fixture.db`DELETE FROM media_references WHERE reference_kind='publication' AND reference_id=${pid}`;
  expect((await direct(s, `publications/${pid}`)).status).toBe(409);
  await fixture.db`INSERT INTO media_references(asset_id,project_id,reference_kind,reference_id) VALUES(${s.assetId},${s.projectId},'publication',${pid})`;
  await fixture.db`UPDATE audit_events SET summary='{}'::jsonb WHERE id=(SELECT audit_event_id FROM demo_publications WHERE id=${pid})`;
  expect((await direct(s, `publications/${pid}`)).status).toBe(409);
  for (const field of ['project_id', 'content_id', 'publication_id', 'proposal_digest'])
    await expect((async () => { await fixture.db.unsafe(`UPDATE demo_publication_operations SET ${field}=NULL WHERE actor_id=$1::ulid AND operation_id=$2::uuid`, [s.actor.userId, uuid]); })()).rejects.toThrow();
});

test('expiry during final write and abort after a media lock wait roll back every Publication effect', async () => {
  const s = await setup('demo-publication-expiry');
  await fixture.db.unsafe('CREATE SEQUENCE demo_publication_delay_reached');
  await fixture.db.unsafe(`CREATE FUNCTION delay_demo_publication_test() RETURNS trigger LANGUAGE plpgsql AS $$
    BEGIN IF NEW.operation='content.demo.published' THEN PERFORM nextval('demo_publication_delay_reached'); PERFORM pg_sleep(0.4); END IF; RETURN NEW; END $$`);
  await fixture.db.unsafe('CREATE TRIGGER delay_demo_publication_test BEFORE INSERT ON audit_events FOR EACH ROW EXECUTE FUNCTION delay_demo_publication_test()');
  try {
    await fixture.db`UPDATE sessions SET expires_at=clock_timestamp()+interval '250 milliseconds' WHERE id=${s.auth.id}`;
    expect((await direct(s, `publication-operations/${crypto.randomUUID()}`, proposal(s))).status).toBe(401);
    expect((await fixture.db.unsafe('SELECT is_called FROM demo_publication_delay_reached'))[0].is_called).toBe(true);
    expect((await fixture.db`SELECT count(*)::int AS n FROM demo_publications WHERE content_id=${s.id}`)[0].n).toBe(0);
    expect((await fixture.db`SELECT count(*)::int AS n FROM audit_events WHERE target_id=${s.id} AND operation='content.demo.published'`)[0].n).toBe(0);
    expect((await fixture.db`SELECT count(*)::int AS n FROM demo_publication_operations WHERE content_id=${s.id}`)[0].n).toBe(0);
    expect((await fixture.db`SELECT count(*)::int AS n FROM media_references WHERE project_id=${s.projectId} AND reference_kind='publication'`)[0].n).toBe(0);
  } finally {
    await fixture.db.unsafe('DROP TRIGGER delay_demo_publication_test ON audit_events');
    await fixture.db.unsafe('DROP FUNCTION delay_demo_publication_test()');
    await fixture.db.unsafe('DROP SEQUENCE demo_publication_delay_reached');
  }
  const aborted = await setup('demo-publication-abort'), controller = new AbortController();
  let acquired!: () => void, release!: () => void;
  const locked = new Promise<void>(r => { acquired = r; }), gate = new Promise<void>(r => { release = r; });
  let blockerPid = 0;
  const blocker = fixture.db.begin(async tx => { blockerPid = (await tx`SELECT pg_backend_pid() AS pid`)[0].pid; await tx`SELECT id FROM media_assets WHERE id=${aborted.assetId} FOR UPDATE`; acquired(); await gate; });
  await locked;
  const uuid = crypto.randomUUID(), response = direct(aborted, `publication-operations/${uuid}`, proposal(aborted), controller.signal);
  // Prove the Publish transaction is waiting on the held asset row before aborting.
  let waiting = false;
  try {
    for (let i = 0; i < 100; i++) {
      const rows = await fixture.db`SELECT count(*)::int AS n FROM pg_stat_activity
        WHERE pid<>pg_backend_pid() AND ${blockerPid}::int=ANY(pg_blocking_pids(pid))`;
      if (rows[0].n) { waiting = true; break; }
      await Bun.sleep(10);
    }
    expect(waiting).toBe(true); controller.abort();
  } finally { release(); await blocker; }
  expect((await response).status).toBe(499);
  expect((await fixture.db`SELECT count(*)::int AS n FROM demo_publications WHERE content_id=${aborted.id}`)[0].n).toBe(0);
  expect((await fixture.db`SELECT count(*)::int AS n FROM demo_publication_operations WHERE operation_id=${uuid}::uuid`)[0].n).toBe(0);
  expect((await fixture.db`SELECT count(*)::int AS n FROM audit_events WHERE target_id=${aborted.id} AND operation='content.demo.published'`)[0].n).toBe(0);
});

test('Project lifecycle counts Demo copies and operations; expiry purge removes copies before History and scrubs receipts', async () => {
  const s = await setup('demo-publication-purge');
  const before = (await fixture.request(`/api/projects/${s.projectId}/lifecycle`, s.actor.client)).data;
  const uuid = crypto.randomUUID(), saved = await direct(s, `publication-operations/${uuid}`, proposal(s));
  expect(saved.status).toBe(200);
  expect((await fixture.request(`/api/projects/${s.projectId}/delete`, s.actor.client,
    { revision: before.project.revision, dependencies: before.dependencies, confirmationName: before.project.name })).status).toBe(409);
  const current = (await fixture.request(`/api/projects/${s.projectId}/lifecycle`, s.actor.client)).data;
  expect(current.dependencies.publications).toBe(before.dependencies.publications + 1);
  expect(current.dependencies.creationOperations).toBe(before.dependencies.creationOperations + 1);
  const deleted = await fixture.request(`/api/projects/${s.projectId}/delete`, s.actor.client,
    { revision: current.project.revision, dependencies: current.dependencies, confirmationName: current.project.name });
  expect(deleted.status).toBe(200);
  expect((await direct(s, `publications/${saved.data.operation.publication.id}`)).status).toBe(404);
  expect((await fixture.db`SELECT count(*)::int AS n FROM demo_publications WHERE content_id=${s.id}`)[0].n).toBe(1);
  expect((await fixture.request(`/api/projects/${s.projectId}/restore`, s.actor.client, { revision: deleted.data.project.revision })).status).toBe(200);
  expect((await direct(s, `publication-operations/${uuid}`)).data).toEqual(saved.data);
  const active = (await fixture.request(`/api/projects/${s.projectId}/lifecycle`, s.actor.client)).data;
  await fixture.request(`/api/projects/${s.projectId}/delete`, s.actor.client,
    { revision: active.project.revision, dependencies: active.dependencies, confirmationName: active.project.name });
  await fixture.db`UPDATE projects SET deleted_at=clock_timestamp()-interval '31 days',recovery_deadline=clock_timestamp()-interval '1 day' WHERE id=${s.projectId}`;
  expect(await purgeExpiredProjects(fixture.db)).toMatchObject({ purged: 1, failed: 0 });
  expect((await fixture.db`SELECT count(*)::int AS n FROM demo_publications WHERE project_id=${s.projectId}`)[0].n).toBe(0);
  expect((await fixture.db`SELECT count(*)::int AS n FROM content_history WHERE project_id=${s.projectId}`)[0].n).toBe(0);
  expect((await fixture.db`SELECT project_id,content_id,publication_id,proposal_digest FROM demo_publication_operations WHERE actor_id=${s.actor.userId} AND operation_id=${uuid}::uuid`)[0])
    .toEqual({ project_id: null, content_id: null, publication_id: null, proposal_digest: null });
});

test('hidden retained missing media is excluded from the copy, while exact source History remains a Publish fence', async () => {
  const base = await setup('demo-publication-hidden');
  const hiddenId = createId();
  const hiddenBytes = await sharp({ create: { width: 9, height: 7, channels: 4, background: { r: 181, g: 45, b: 90, alpha: 1 } } }).png().toBuffer();
  await fixture.db`INSERT INTO media_assets(id,project_id,creator_id,filename,title,mime_type,width,height,byte_size,sha256,original_key,thumbnail_key)
    VALUES(${hiddenId},${base.projectId},${base.actor.userId},'hidden.png','Retained missing original','image/png',9,7,${hiddenBytes.length},${sha(hiddenBytes)},${newStorageKey()},${newStorageKey()})`;
  const captured = buildCaptureDraft('demo', 'Only visible flow', '', [base.assetId, hiddenId].map((assetId, i) => ({ assetId, width: 9, height: 7,
    instruction: `Screen ${i + 1}`, altText: `Screenshot ${i + 1}`, sourceUrl: null, click: { x: .5, y: .5 } })));
  const complete = { ...base, draft: captured.canonical as DemoDraft, state: captured.state };
  const retained = mutateSeed(complete, (doc, d) => {
    const chapter = d.chapters[0]!, hidden = chapter.screens[1]!;
    (doc.getMap('draft').get('screens') as Y.Map<Y.Map<unknown>>).get(hidden.id)!.set('deleted', true);
    const parent = (doc.getMap('draft').get('chapters') as Y.Map<Y.Map<unknown>>).get(chapter.id)!;
    (parent.get('screenOrder') as Y.Array<string>).delete(1, 1);
    destination(doc, d, { type: 'finish' });
  });
  const s = await seedContent(base, retained, [base.assetId, hiddenId]);
  const review = await direct(s, 'publication-review');
  expect(review.data.readiness.ready).toBe(true); expect(review.data.readiness.assetIds).toEqual([base.assetId]);
  const history = (await fixture.db`SELECT id::text,encoded_state FROM content_history WHERE content_id=${s.id}`)[0];
  const altered = mutateSeed(s, doc => { const summary = doc.getMap('draft').get('summary') as Y.Text; summary.insert(0, 'Unrecorded history'); });
  await fixture.db`UPDATE content_history SET encoded_state=${Buffer.from(altered.state)} WHERE id=${history.id}`;
  const failedUuid = crypto.randomUUID();
  expect((await direct(s, `publication-operations/${failedUuid}`, proposal(s))).status).toBe(404);
  expect((await fixture.db`SELECT count(*)::int AS n FROM demo_publications WHERE content_id=${s.id}`)[0].n).toBe(0);
  expect((await fixture.db`SELECT count(*)::int AS n FROM audit_events WHERE target_id=${s.id} AND operation='content.demo.published'`)[0].n).toBe(0);
  await fixture.db`UPDATE content_history SET encoded_state=${history.encoded_state} WHERE id=${history.id}`;
  const saved = await direct(s, `publication-operations/${crypto.randomUUID()}`, proposal(s));
  expect(saved.status).toBe(200);
  const publicationId = saved.data.operation.publication.id;
  expect((await fixture.db`SELECT asset_id::text FROM media_references WHERE reference_kind='publication' AND reference_id=${publicationId}`).map((r: {asset_id:string}) => r.asset_id)).toEqual([base.assetId]);
  expect((await direct(s, `publications/${publicationId}`)).data.draft).toEqual(s.draft);
  expect((await fixture.db`SELECT count(*)::int AS n FROM media_references WHERE asset_id=${hiddenId} AND reference_kind IN('draft','history')`)[0].n).toBe(2);
  expect(await Bun.file(join(storage.storageRoot, base.key)).bytes()).toEqual(new Uint8Array(base.bytes));
});

test('exact operation recovery rejects corrupt proposal digest and a same-content Publication belonging to another actor', async () => {
  const s = await setup('demo-publication-receipt-binding'), uuid = crypto.randomUUID();
  const saved = await direct(s, `publication-operations/${uuid}`, proposal(s));
  const digest = sha(JSON.stringify({ contentId: s.id, ...proposal(s) }));
  await fixture.db`UPDATE demo_publication_operations SET proposal_digest=${'0'.repeat(64)} WHERE actor_id=${s.actor.userId} AND operation_id=${uuid}::uuid`;
  expect((await direct(s, `publication-operations/${uuid}`)).status).toBe(409);
  await fixture.db`UPDATE demo_publication_operations SET proposal_digest=${digest} WHERE actor_id=${s.actor.userId} AND operation_id=${uuid}::uuid`;
  const other = await fixture.signup('demo-publication-second-admin');
  await fixture.db`INSERT INTO organization_memberships(organization_id,user_id,role) VALUES(${s.organizationId},${other.userId},'admin')`;
  const peer = await fixture.request(`/api/contents/${s.id}/publication-operations/${crypto.randomUUID()}`, other.client, proposal(s));
  expect(peer.status).toBe(200);
  await fixture.db`UPDATE demo_publication_operations SET publication_id=${peer.data.operation.publication.id} WHERE actor_id=${s.actor.userId} AND operation_id=${uuid}::uuid`;
  expect((await direct(s, `publication-operations/${uuid}`)).status).toBe(409);
  expect((await direct(s, `publication-operations/${uuid}`, proposal(s))).status).toBe(409);
  await fixture.db`UPDATE demo_publication_operations SET publication_id=${saved.data.operation.publication.id} WHERE actor_id=${s.actor.userId} AND operation_id=${uuid}::uuid`;
  expect((await direct(s, `publication-operations/${uuid}`)).data).toEqual(saved.data);
});

test('deleted Demo with retained Publication denies review, publishing, private detail and own recovery', async () => {
  const s = await setup('demo-publication-deleted-content'), uuid = crypto.randomUUID();
  const saved = await fixture.request(`/api/contents/${s.id}/publication-operations/${uuid}`, s.actor.client, proposal(s));
  expect(saved.status).toBe(200);
  await fixture.db`UPDATE contents SET deleted_at=clock_timestamp() WHERE id=${s.id}`;
  expect((await fixture.request(`/api/contents/${s.id}/publication-review`, s.actor.client)).status).toBe(404);
  expect((await fixture.request(`/api/contents/${s.id}/publication-operations/${crypto.randomUUID()}`, s.actor.client, proposal(s))).status).toBe(404);
  expect((await fixture.request(`/api/contents/${s.id}/publications/${saved.data.operation.publication.id}`, s.actor.client)).status).toBe(404);
  expect((await fixture.request(`/api/contents/${s.id}/publication-operations/${uuid}`, s.actor.client)).status).toBe(404);
  expect((await fixture.db`SELECT count(*)::int AS n FROM demo_publications WHERE content_id=${s.id}`)[0].n).toBe(1);
});


test('excluded Crop Guide review names its exact point repair and Publish preserves all retained data on refusal', async () => {
 const base = await setup('demo-crop-guide-repair');
 const crop = {x:.6,y:.2,width:.3,height:.6};
 const s = await seedContent(base, mutateSeed(base, (doc,d)=>screenMap(doc,d).set('crop',crop)));
 const screen = s.draft.chapters[0]!.screens[0]!;
 const expected = {code:'guide-outside-crop',location:{field:'point',chapterId:s.draft.chapters[0]!.id,screenId:screen.id,overlayId:screen.overlays[0]!.id}};
 const beforeDraft = await fixture.db`SELECT encoded_state,projection,generation,revision FROM content_drafts WHERE content_id=${s.id}`;
 const beforeHistory = await fixture.db`SELECT * FROM content_history WHERE content_id=${s.id} ORDER BY id`;
 const beforeAudit = await fixture.db`SELECT * FROM audit_events WHERE target_id=${s.id} ORDER BY id`;
 const beforeMedia = await fixture.db`SELECT * FROM media_references WHERE reference_id=${s.id} ORDER BY asset_id,reference_kind,reference_id`;
 const review = await fixture.request(`/api/contents/${s.id}/publication-review`,s.actor.client);
 expect(review.status).toBe(200);
 expect(review.data.readiness.issues).toContainEqual(expected);
 expect(review.data.readiness.ready).toBe(false);
 expect(review.data.draft).toEqual(s.draft);
 const operationId=crypto.randomUUID();
 const refused = await fixture.request(`/api/contents/${s.id}/publication-operations/${operationId}`,s.actor.client,proposal(s));
 expect(refused.status).toBe(422);
 expect(await fixture.db`SELECT encoded_state,projection,generation,revision FROM content_drafts WHERE content_id=${s.id}`).toEqual(beforeDraft);
 expect(await fixture.db`SELECT * FROM content_history WHERE content_id=${s.id} ORDER BY id`).toEqual(beforeHistory);
 expect(await fixture.db`SELECT * FROM audit_events WHERE target_id=${s.id} ORDER BY id`).toEqual(beforeAudit);
 expect(await fixture.db`SELECT * FROM media_references WHERE reference_id=${s.id} ORDER BY asset_id,reference_kind,reference_id`).toEqual(beforeMedia);
 expect((await fixture.db`SELECT count(*)::int AS n FROM demo_publication_operations WHERE actor_id=${s.actor.userId} AND operation_id=${operationId}::uuid`)[0].n).toBe(0);
 expect((await fixture.db`SELECT count(*)::int AS n FROM demo_publications WHERE content_id=${s.id}`)[0].n).toBe(0);
 expect(await Bun.file(join(storage.storageRoot,s.key)).bytes()).toEqual(new Uint8Array(s.bytes));
});

test('publication review lists immutable Demo versions newest first',async()=>{
 const s=await setup('versions-review');
 const saved=await fixture.request(`/api/contents/${s.id}/publication-operations/${crypto.randomUUID()}`,s.actor.client,proposal(s));
 expect(saved.status).toBe(200);
 const pid=saved.data.operation.publication.id;
  const second = await fixture.request(`/api/contents/${s.id}/publication-operations/${crypto.randomUUID()}`, s.actor.client, proposal(s));
  expect(second.status).toBe(200);
  const versions = await fixture.request(`/api/contents/${s.id}/publication-review`, s.actor.client);
  expect(versions.data.publications.map((copy: {id: string}) => copy.id)).toEqual([second.data.operation.publication.id, pid]);
  expect(versions.data.latestPublication.id).toBe(second.data.operation.publication.id);

  expect((await fixture.request(`/api/contents/${s.id}/publications/${pid}`, s.actor.client)).data.draft).toEqual(s.draft);
});
