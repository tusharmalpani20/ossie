import { afterAll, beforeAll, expect, test } from 'bun:test';
import { createHash } from 'node:crypto';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import sharp from 'sharp';
import * as Y from 'yjs';
import { buildBlankDraft, buildCaptureDraft, createDocumentHeader, createDocumentGif, createDocumentDivider, createId, decodeDraft,
  getDocumentBody, insertDocumentText, type DocumentDraft, type DraftBootstrap } from '@ossie/shared';
import { ApiError, type Session } from './core';
import { createHttpFixture } from './http-test-fixture';
import { createContent } from './content-store';
import { documentPublicationRoutes } from './document-publication-routes';
import { commitCollaborationUpdate } from './collaboration-store';
import { commitDocumentRestore } from './document-restore';
import { newStorageKey, writeMediaFile } from './media-storage';
import { purgeExpiredProjects } from './project-maintenance';

const storageOptions = { storageRoot: '', maxFileBytes: 1 };
const fixture = createHttpFixture(storageOptions);
let storageRoot: string;
const sha = (value: string | Uint8Array) => createHash('sha256').update(value).digest('hex');
beforeAll(async () => {
  storageRoot = await mkdtemp(join(tmpdir(), 'ossie-publication-071-'));
  storageOptions.storageRoot = storageRoot;
  await fixture.setup();
});
afterAll(async () => {
  await fixture.teardown();
  if (storageRoot) await rm(storageRoot, { recursive: true, force: true });
});
async function setup(label: string) {
  const actor = await fixture.signup(label);
  const organizationId = await fixture.organization(actor.client, label);
  const projectId = (await fixture.request(`/api/organizations/${organizationId}/projects`, actor.client,
    { name: label, slug: label })).data.project.id as string;
  const auth = (await fixture.db`SELECT s.id::text,user_id::text,u.name,u.email,active_organization_id::text
    FROM sessions s JOIN users u ON u.id=s.user_id WHERE user_id=${actor.userId} AND kind='portal'`)[0] as Session;
  const seed = buildBlankDraft('document', 'Reviewed Document', 'Saved summary');
  const doc = new Y.Doc();
  try {
    Y.applyUpdate(doc, seed.state);
    const initial = decodeDraft(seed.state) as DocumentDraft;
    createDocumentHeader(doc, createId(), 'Read the sources', {
      sectionId: initial.sections[0]!.id, previousBlockId: null, nextBlockId: null,
    }, {});
    seed.state = Y.encodeStateAsUpdate(doc);
    seed.canonical = decodeDraft(seed.state);
  } finally { doc.destroy(); }
  const created = await fixture.db.begin(tx => createContent(tx, auth,
    { id: projectId, organizationId }, seed, 'blank'));
  return { actor, auth, projectId, organizationId, id: created.content.id as string,
    draft: seed.canonical as DocumentDraft, state: seed.state };
}
async function request(id: string, auth: Session, suffix: string, body?: object) {
  const req = new Request(`${fixture.origin}/api/contents/${id}/${suffix}`, {
    method: body ? 'POST' : 'GET', headers: body ? { origin: fixture.origin, 'content-type': 'application/json' } : {},
    ...(body ? { body: JSON.stringify(body) } : {}),
  });
  try {
    const response = await documentPublicationRoutes(fixture.db, { storageRoot, maxFileBytes: 25 * 1024 * 1024 }, req, auth, fixture.origin)
      ?? Response.json({ error: 'Missing route' }, { status: 404 });
    return { status: response.status, data: await response.json() };
  } catch (error) {
    if (!(error instanceof ApiError)) throw error;
    return { status: error.status, data: { error: error.message, ...error.data } };
  }
}
test('Owner explicitly publishes a saved Header-only Document without changing its Draft', async () => {
  const s = await setup('publication-owner');
  const operationId = crypto.randomUUID();
  const saved = await request(s.id, s.auth, `publication-operations/${operationId}`, {
    generation: 1, revision: 1, draftDigest: sha(JSON.stringify(s.draft)),
  });
  expect(saved.status).toBe(200);
  expect(saved.data.operation).toMatchObject({ operationId, publication: {
    contentId: s.id, projectId: s.projectId, title: s.draft.title,
    source: { generation: 1, revision: 1, draftDigest: sha(JSON.stringify(s.draft)) },
    sectionCount: 1, blockCount: 1, stepCount: 0, mediaCount: 0,
  } });
  const row = (await fixture.db`SELECT encoded_state,revision,generation FROM content_drafts WHERE content_id=${s.id}`)[0];
  expect(row.encoded_state).toEqual(s.state);
  expect({ revision: row.revision, generation: row.generation }).toEqual({ revision: 1, generation: 1 });
  expect((await fixture.db`SELECT count(*)::int AS count FROM content_history WHERE content_id=${s.id}`)[0].count).toBe(1);
});

type Setup = Awaited<ReturnType<typeof setup>>;
const proposal = (s: Setup) => ({ generation: 1, revision: 1, draftDigest: sha(JSON.stringify(s.draft)) });
async function authFor(userId: string): Promise<Session> {
  return (await fixture.db`SELECT s.id::text,user_id::text,u.name,u.email,active_organization_id::text
    FROM sessions s JOIN users u ON u.id=s.user_id WHERE user_id=${userId} AND kind='portal'`)[0] as Session;
}
async function member(s: Setup, label: string) {
  const actor = await fixture.signup(label);
  await fixture.db`INSERT INTO organization_memberships(organization_id,user_id,role) VALUES(${s.organizationId},${actor.userId},'member')`;
  expect((await fixture.request(`/api/projects/${s.projectId}/members`, s.actor.client, { userId: actor.userId })).status).toBe(200);
  return { ...actor, auth: await authFor(actor.userId) };
}
async function seedContent(s: Setup, seed: DraftBootstrap, assets: string[] = []): Promise<Setup> {
  const created = await fixture.db.begin(tx => createContent(tx, s.auth,
    { id: s.projectId, organizationId: s.organizationId }, seed, 'capture', assets));
  return { ...s, id: created.content.id as string, draft: decodeDraft(seed.state) as DocumentDraft, state: seed.state };
}
let assetColor = 100;
async function asset(s: Setup, mimeType: 'image/png' | 'image/gif', missing = false) {
  const pipeline = sharp({ create: { width: 9, height: 7, channels: 4,
    background: { r: assetColor++, g: 53, b: 185, alpha: 1 } } });
  const bytes = await (mimeType === 'image/gif' ? pipeline.gif() : pipeline.png()).toBuffer();
  const id = createId(), key = newStorageKey();
  if (!missing) await writeMediaFile({ storageRoot, maxFileBytes: 1 }, key, bytes);
  await fixture.db`INSERT INTO media_assets(id,project_id,creator_id,filename,title,mime_type,width,height,byte_size,sha256,original_key,thumbnail_key)
    VALUES(${id},${s.projectId},${s.actor.userId},${mimeType === 'image/gif' ? 'source.gif' : 'source.png'},'Protected original',${mimeType},9,7,${bytes.length},${sha(bytes)},${key},${newStorageKey()})`;
  return { id, key, bytes };
}
function mutateSeed(seed: DraftBootstrap, change: (doc: Y.Doc) => void) {
  const doc = new Y.Doc();
  try {
    Y.applyUpdate(doc, seed.state);
    change(doc);
    seed.state = Y.encodeStateAsUpdate(doc);
    seed.canonical = decodeDraft(seed.state);
  } finally { doc.destroy(); }
}

test('real API dispatch distinguishes Project read from Publish authority and preserves exact recovery after role loss', async () => {
  const s = await setup('publication-roles'), other = await member(s, 'publication-member');
  const review = await fixture.request(`/api/contents/${s.id}/publication-review`, other.client);
  expect(review.status).toBe(200);
  expect(review.data).toMatchObject({ canPublish: false, readiness: { ready: true }, latestPublication: null, publications: [] });
  expect((await fixture.request(`/api/contents/${s.id}/publication-operations/${crypto.randomUUID()}`, other.client, proposal(s))).status).toBe(403);
  const uuid = crypto.randomUUID(), published = await fixture.request(`/api/contents/${s.id}/publication-operations/${uuid}`, s.actor.client, proposal(s));
  expect(published.status).toBe(200);
  const publication = published.data.operation.publication;
  const publishedReview = await fixture.request(`/api/contents/${s.id}/publication-review`, other.client);
  expect(publishedReview.status).toBe(200);
  expect(publishedReview.data.publications).toEqual([publication]);
  expect(publishedReview.data.latestPublication).toEqual(publication);
  expect((await fixture.request(`/api/contents/${s.id}/publications/${publication.id}`, other.client)).data.draft).toEqual(s.draft);
  expect((await fixture.request(`/api/contents/${s.id}/publication-operations/${uuid}`, other.client)).data.operation).toBeNull();
  const outsider = await fixture.signup('publication-outsider');
  expect((await fixture.request(`/api/contents/${s.id}/publications/${publication.id}`, outsider.client)).status).toBe(404);
  expect((await fixture.request(`/api/contents/${s.id}/publication-operations/${crypto.randomUUID()}`, outsider.client, proposal(s))).status).toBe(404);
  // The deferred exactly-one-owner constraint observes a coherent transfer,
  // while the original publisher remains a Project Member for exact recovery.
  await fixture.db.begin(async tx => {
    await tx`UPDATE projects SET owner_id=${other.userId} WHERE id=${s.projectId}`;
    await tx`UPDATE project_memberships SET role=CASE WHEN user_id=${other.userId} THEN 'owner' ELSE 'member' END
      WHERE project_id=${s.projectId} AND user_id IN(${s.actor.userId},${other.userId})`;
    await tx`UPDATE organization_memberships SET role='member' WHERE organization_id=${s.organizationId} AND user_id=${s.actor.userId}`;
  });
  expect((await fixture.request(`/api/contents/${s.id}/publication-operations/${uuid}`, s.actor.client, proposal(s))).status).toBe(403);
  expect((await fixture.request(`/api/contents/${s.id}/publication-operations/${uuid}`, s.actor.client)).data.operation).toEqual(published.data.operation);
  await fixture.db`DELETE FROM project_memberships WHERE project_id=${s.projectId} AND user_id=${s.actor.userId}`;
  expect((await fixture.request(`/api/contents/${s.id}/publication-operations/${uuid}`, s.actor.client)).status).toBe(404);
});

test('concurrent exact UUID commits one copy and recovery survives newer edits and whole-Draft Restore', async () => {
  const s = await setup('publication-recovery'), uuid = crypto.randomUUID();
  const results = await Promise.all([request(s.id, s.auth, `publication-operations/${uuid}`, proposal(s)),
    request(s.id, s.auth, `publication-operations/${uuid}`, proposal(s))]);
  expect(results.map(result => result.status)).toEqual([200, 200]);
  expect(results[0]!.data).toEqual(results[1]!.data);
  const operation = results[0]!.data.operation;
  expect((await fixture.db`SELECT count(*)::int AS count FROM document_publications WHERE content_id=${s.id}`)[0].count).toBe(1);
  expect((await request(s.id, s.auth, `publication-operations/${uuid}`, { ...proposal(s), revision: 2 })).status).toBe(409);
  const another = await seedContent(s, { state: s.state, canonical: s.draft });
  expect((await request(another.id, s.auth, `publication-operations/${uuid}`)).status).toBe(409);
  const doc = new Y.Doc();
  try {
    Y.applyUpdate(doc, s.state);
    const vector = Y.encodeStateVector(doc), summary = doc.getMap('draft').get('summary') as Y.Text;
    summary.insert(summary.length, ' — newer saved content');
    await commitCollaborationUpdate(fixture.db, s.auth, s.id, 1, Y.encodeStateAsUpdate(doc, vector), 1);
  } finally { doc.destroy(); }
  const changed = await request(s.id, s.auth, 'publication-review');
  expect(changed.data.changedSincePublication).toBe(true);
  expect((await request(s.id, s.auth, `publication-operations/${crypto.randomUUID()}`, proposal(s))).status).toBe(409);
  const historyId = (await fixture.db`SELECT id::text FROM content_history WHERE content_id=${s.id} AND generation=1 AND revision=1`)[0].id;
  await commitDocumentRestore(fixture.db, { storageRoot, maxFileBytes: 1 }, s.auth, s.id, crypto.randomUUID(),
    { historyId, expectedGeneration: 1, expectedRevision: 2, confirmation: true }, async () => {});
  expect((await request(s.id, s.auth, `publication-operations/${uuid}`, proposal(s))).data.operation).toEqual(operation);
  expect((await request(s.id, s.auth, `publications/${operation.publication.id}`)).data.draft).toEqual(s.draft);
  expect((await request(s.id, s.auth, `publication-operations/${crypto.randomUUID()}`)).data.operation).toBeNull();
  await fixture.db`UPDATE users SET name='Changed profile name' WHERE id=${s.actor.userId}`;
  expect((await request(s.id, s.auth, `publication-operations/${uuid}`)).data.operation.publication.publishedBy.name).toBe(operation.publication.publishedBy.name);
});

test('rich Text list content publishes verbatim while blank and Divider-only documents remain incomplete', async () => {
  const s = await setup('publication-rich');
  const seed = buildBlankDraft('document', 'Written instructions', '');
  mutateSeed(seed, doc => {
    const initial = decodeDraft(seed.state) as DocumentDraft;
    const id = insertDocumentText(doc, { sectionId: initial.sections[0]!.id, beforeBlockId: null }, {});
    const body = getDocumentBody(doc, id);
    body.delete(0, body.length);
    const list = new Y.XmlElement('bulletList'), item = new Y.XmlElement('listItem'), paragraph = new Y.XmlElement('paragraph'), text = new Y.XmlText();
    text.insert(0, 'Read the cited source', { bold: {} });
    paragraph.insert(0, [text]); item.insert(0, [paragraph]); list.insert(0, [item]); body.insert(0, [list]);
  });
  const rich = await seedContent(s, seed), uuid = crypto.randomUUID();
  const saved = await request(rich.id, rich.auth, `publication-operations/${uuid}`, proposal(rich));
  expect(saved.status).toBe(200);
  expect((await request(rich.id, rich.auth, `publications/${saved.data.operation.publication.id}`)).data.draft).toEqual(rich.draft);
  for (const divider of [false, true]) {
    const emptySeed = buildBlankDraft('document', 'Blank Document', '');
    if (divider) mutateSeed(emptySeed, doc => {
      const draft = decodeDraft(emptySeed.state) as DocumentDraft;
      createDocumentDivider(doc, createId(), { sectionId: draft.sections[0]!.id, previousBlockId: null, nextBlockId: null }, {});
    });
    const empty = await seedContent(s, emptySeed);
    const blocked = await request(empty.id, empty.auth, `publication-operations/${crypto.randomUUID()}`, proposal(empty));
    expect(blocked.status).toBe(422);
    expect(blocked.data.issues).toEqual([{ code: 'content-required', location: { field: 'sections' } }]);
  }
});

test('visible protected originals and crop display arithmetic block precisely; hidden missing originals are excluded', async () => {
  const base = await setup('publication-images'), visible = await asset(base, 'image/png'), hidden = await asset(base, 'image/png', true);
  const seed = buildCaptureDraft('document', 'Images', '', [visible, hidden].map((image, index) => ({
    assetId: image.id, width: 9, height: 7, instruction: `Step ${index + 1}`, altText: `Image ${index + 1}`, sourceUrl: null, click: { x: .2, y: .4 },
  })));
  mutateSeed(seed, doc => {
    const draft = decodeDraft(seed.state) as DocumentDraft;
    const blocks = doc.getMap('draft').get('blocks') as Y.Map<Y.Map<unknown>>;
    blocks.get(draft.sections[0]!.blocks[1]!.id)!.set('deleted', true);
    const section = (doc.getMap('draft').get('sections') as Y.Map<Y.Map<unknown>>).get(draft.sections[0]!.id)!;
    (section.get('blockOrder') as Y.Array<string>).delete(1, 1);
    blocks.get(draft.sections[0]!.blocks[0]!.id)!.set('crop', { x: 0, y: 0, width: 1e-11, height: 1 });
  });
  const cropped = await seedContent(base, seed, [visible.id, hidden.id]);
  const review = await request(cropped.id, cropped.auth, 'publication-review');
  expect(review.data.readiness.issues).toEqual([{ code: 'crop-unpreviewable',
    location: { field: 'crop', sectionId: cropped.draft.sections[0]!.id, blockId: cropped.draft.sections[0]!.blocks[0]!.id }, assetId: visible.id }]);
  expect((await request(cropped.id, cropped.auth, `publication-operations/${crypto.randomUUID()}`, proposal(cropped))).status).toBe(422);
  mutateSeed(seed, doc => {
    const draft = decodeDraft(seed.state) as DocumentDraft;
    (doc.getMap('draft').get('blocks') as Y.Map<Y.Map<unknown>>).get(draft.sections[0]!.blocks[0]!.id)!.set('crop', { x: .1, y: .2, width: .6, height: .5 });
  });
  const valid = await seedContent(base, seed, [visible.id, hidden.id]);
  expect((await request(valid.id, valid.auth, 'publication-review')).data.readiness.assetIds).toEqual([visible.id]);
  const uuid = crypto.randomUUID(), saved = await request(valid.id, valid.auth, `publication-operations/${uuid}`, proposal(valid));
  expect(saved.status).toBe(200);
  const publicationId = saved.data.operation.publication.id;
  expect((await fixture.db`SELECT asset_id::text FROM media_references WHERE reference_kind='publication' AND reference_id=${publicationId}`).map((row: { asset_id: string }) => row.asset_id)).toEqual([visible.id]);
  expect((await request(valid.id, valid.auth, `publications/${publicationId}`)).data.draft).toEqual(valid.draft);
  expect(await Bun.file(join(storageRoot, visible.key)).bytes()).toEqual(visible.bytes);
  await rm(join(storageRoot, visible.key));
  const missingReview = await request(valid.id, valid.auth, 'publication-review');
  expect(missingReview.data.readiness.issues[0]).toMatchObject({ code: 'media-unavailable', assetId: visible.id });
  expect((await request(valid.id, valid.auth, `publication-operations/${uuid}`, proposal(valid))).data).toEqual(saved.data);
  expect((await request(valid.id, valid.auth, `publications/${publicationId}`)).status).toBe(200);
});

test('GIF publishing verifies actual GIF format rather than trusting the block label', async () => {
  const s = await setup('publication-gif'), gif = await asset(s, 'image/gif'), png = await asset(s, 'image/png');
  for (const image of [gif, png]) {
    const seed = buildBlankDraft('document', 'Animated instructions', '');
    mutateSeed(seed, doc => {
      const draft = decodeDraft(seed.state) as DocumentDraft;
      createDocumentGif(doc, createId(), { assetId: image.id, altText: 'Cursor opens the source panel' },
        { sectionId: draft.sections[0]!.id, previousBlockId: null, nextBlockId: null }, {});
    });
    const target = await seedContent(s, seed, [image.id]);
    const saved = await request(target.id, target.auth, `publication-operations/${crypto.randomUUID()}`, proposal(target));
    expect(saved.status).toBe(image === gif ? 200 : 422);
    if (image === png) expect(saved.data.issues[0].code).toBe('media-unavailable');
  }
  expect(await Bun.file(join(storageRoot, gif.key)).bytes()).toEqual(gif.bytes);
});

test('stored copies reject malformed schema and corrupt digest or literal content; live receipts reject null private fields', async () => {
  const s = await setup('publication-integrity'), uuid = crypto.randomUUID();
  const saved = await request(s.id, s.auth, `publication-operations/${uuid}`, proposal(s));
  const id = saved.data.operation.publication.id;
  for (const canonical of ['{}', '{"kind":null,"schemaVersion":1}', '{"kind":"document"}', '{"kind":"document","schemaVersion":null}']) {
    await expect((async () => { await fixture.db`UPDATE document_publications SET canonical_text=${canonical} WHERE id=${id}`; })()).rejects.toThrow();
  }
  const changed = JSON.stringify({ ...s.draft, summary: 'Unrecorded corruption' });
  await fixture.db`UPDATE document_publications SET canonical_text=${changed},draft_digest=${sha(changed)} WHERE id=${id}`;
  expect((await request(s.id, s.auth, `publications/${id}`)).status).toBe(409);
  await fixture.db`UPDATE document_publications SET canonical_text=${JSON.stringify(s.draft)},draft_digest=${sha(JSON.stringify(s.draft))} WHERE id=${id}`;
  for (const field of ['project_id', 'content_id', 'publication_id', 'proposal_digest']) {
    await expect((async () => {
      await fixture.db.unsafe(`UPDATE document_publication_operations SET ${field}=NULL WHERE actor_id=$1::ulid AND operation_id=$2::uuid`, [s.actor.userId, uuid]);
    })()).rejects.toThrow();
  }
  expect((await request(s.id, s.auth, `publication-operations/${uuid}`)).data).toEqual(saved.data);
});

test('expiry during the final Publication write rolls back copy, Audit, claims and receipt', async () => {
  const s = await setup('publication-expiry'), uuid = crypto.randomUUID();
  await fixture.db.unsafe('CREATE SEQUENCE publication_delay_reached');
  await fixture.db.unsafe(`CREATE FUNCTION delay_publication_test() RETURNS trigger LANGUAGE plpgsql AS $$
    BEGIN IF NEW.operation='content.document.published' THEN PERFORM nextval('publication_delay_reached'); PERFORM pg_sleep(0.4); END IF; RETURN NEW; END $$`);
  await fixture.db.unsafe('CREATE TRIGGER delay_publication_test BEFORE INSERT ON audit_events FOR EACH ROW EXECUTE FUNCTION delay_publication_test()');
  try {
    await fixture.db`UPDATE sessions SET expires_at=clock_timestamp()+interval '250 milliseconds' WHERE id=${s.auth.id}`;
    const failed = await request(s.id, s.auth, `publication-operations/${uuid}`, proposal(s));
    expect(failed.status).toBe(401);
    // Sequence effects survive rollback: prove this reached the delayed write,
    // rather than passing through an already-expired initial session check.
    expect((await fixture.db.unsafe('SELECT is_called FROM publication_delay_reached'))[0].is_called).toBe(true);
    expect((await fixture.db`SELECT count(*)::int AS count FROM document_publications WHERE content_id=${s.id}`)[0].count).toBe(0);
    expect((await fixture.db`SELECT count(*)::int AS count FROM audit_events WHERE target_id=${s.id} AND operation='content.document.published'`)[0].count).toBe(0);
    expect((await fixture.db`SELECT count(*)::int AS count FROM document_publication_operations WHERE operation_id=${uuid}::uuid`)[0].count).toBe(0);
  } finally {
    await fixture.db.unsafe('DROP TRIGGER delay_publication_test ON audit_events');
    await fixture.db.unsafe('DROP FUNCTION delay_publication_test()');
    await fixture.db.unsafe('DROP SEQUENCE publication_delay_reached');
  }
});

test('Publish invalidates Project deletion review, soft deletion preserves copies, and expiry purge scrubs private receipts', async () => {
  const s = await setup('publication-retention');
  const before = (await fixture.request(`/api/projects/${s.projectId}/lifecycle`, s.actor.client)).data;
  const uuid = crypto.randomUUID(), saved = await fixture.request(`/api/contents/${s.id}/publication-operations/${uuid}`, s.actor.client, proposal(s));
  expect(saved.status).toBe(200);
  const stale = await fixture.request(`/api/projects/${s.projectId}/delete`, s.actor.client,
    { revision: before.project.revision, dependencies: before.dependencies, confirmationName: before.project.name });
  expect(stale.status).toBe(409);
  const current = (await fixture.request(`/api/projects/${s.projectId}/lifecycle`, s.actor.client)).data;
  expect(current.dependencies.publications).toBe(1);
  const deleted = await fixture.request(`/api/projects/${s.projectId}/delete`, s.actor.client,
    { revision: current.project.revision, dependencies: current.dependencies, confirmationName: current.project.name });
  expect(deleted.status).toBe(200);
  expect((await fixture.request(`/api/contents/${s.id}/publications/${saved.data.operation.publication.id}`, s.actor.client)).status).toBe(404);
  expect((await fixture.db`SELECT count(*)::int AS count FROM document_publications WHERE content_id=${s.id}`)[0].count).toBe(1);
  const restored = await fixture.request(`/api/projects/${s.projectId}/restore`, s.actor.client, { revision: deleted.data.project.revision });
  expect(restored.status).toBe(200);
  expect((await fixture.request(`/api/contents/${s.id}/publication-operations/${uuid}`, s.actor.client)).data).toEqual(saved.data);
  const active = (await fixture.request(`/api/projects/${s.projectId}/lifecycle`, s.actor.client)).data;
  await fixture.request(`/api/projects/${s.projectId}/delete`, s.actor.client,
    { revision: active.project.revision, dependencies: active.dependencies, confirmationName: active.project.name });
  await fixture.db`UPDATE projects SET deleted_at=clock_timestamp()-interval '31 days',recovery_deadline=clock_timestamp()-interval '1 day' WHERE id=${s.projectId}`;
  expect(await purgeExpiredProjects(fixture.db)).toMatchObject({ purged: 1, failed: 0 });
  expect((await fixture.db`SELECT count(*)::int AS count FROM document_publications WHERE project_id=${s.projectId}`)[0].count).toBe(0);
  expect((await fixture.db`SELECT project_id,content_id,publication_id,proposal_digest FROM document_publication_operations WHERE actor_id=${s.actor.userId} AND operation_id=${uuid}::uuid`)[0])
    .toEqual({ project_id: null, content_id: null, publication_id: null, proposal_digest: null });
});

test('private Document publication review, creation and exact recovery reject deleted Content', async () => {
  const s = await setup('publication-deleted-content'), uuid = crypto.randomUUID();
  const saved = await fixture.request(`/api/contents/${s.id}/publication-operations/${uuid}`, s.actor.client, proposal(s));
  expect(saved.status).toBe(200);
  const publicationId = saved.data.operation.publication.id;
  await fixture.db`UPDATE contents SET deleted_at=clock_timestamp() WHERE id=${s.id}`;
  for (const suffix of ['publication-review', `publications/${publicationId}`, `publication-operations/${uuid}`])
    expect((await fixture.request(`/api/contents/${s.id}/${suffix}`, s.actor.client)).status).toBe(404);
  expect((await fixture.request(`/api/contents/${s.id}/publication-operations/${crypto.randomUUID()}`, s.actor.client, proposal(s))).status).toBe(404);
  expect((await fixture.db`SELECT count(*)::int AS count FROM document_publications WHERE content_id=${s.id}`)[0].count).toBe(1);
  await fixture.db`UPDATE contents SET deleted_at=NULL WHERE id=${s.id}`;
  expect((await fixture.request(`/api/contents/${s.id}/publication-operations/${uuid}`, s.actor.client)).data).toEqual(saved.data);
});

test('exact Document Publish recovery rejects corrupted proposal digest and a valid peer Publication pointer', async () => {
  const s = await setup('publication-receipt-binding'), uuid = crypto.randomUUID();
  const saved = await fixture.request(`/api/contents/${s.id}/publication-operations/${uuid}`, s.actor.client, proposal(s));
  expect(saved.status).toBe(200);
  const original = (await fixture.db`SELECT publication_id::text,proposal_digest FROM document_publication_operations WHERE actor_id=${s.actor.userId} AND operation_id=${uuid}::uuid`)[0];
  await fixture.db`UPDATE document_publication_operations SET proposal_digest=${'f'.repeat(64)} WHERE actor_id=${s.actor.userId} AND operation_id=${uuid}::uuid`;
  expect((await fixture.request(`/api/contents/${s.id}/publication-operations/${uuid}`, s.actor.client)).status).toBe(409);
  await fixture.db`UPDATE document_publication_operations SET proposal_digest=${original.proposal_digest} WHERE actor_id=${s.actor.userId} AND operation_id=${uuid}::uuid`;
  const peer = await member(s, 'publication-receipt-peer');
  await fixture.db`UPDATE organization_memberships SET role='admin' WHERE organization_id=${s.organizationId} AND user_id=${peer.userId}`;
  const peerCopy = await fixture.request(`/api/contents/${s.id}/publication-operations/${crypto.randomUUID()}`, peer.client, proposal(s));
  expect(peerCopy.status).toBe(200);
  await fixture.db`UPDATE document_publication_operations SET publication_id=${peerCopy.data.operation.publication.id} WHERE actor_id=${s.actor.userId} AND operation_id=${uuid}::uuid`;
  expect((await fixture.request(`/api/contents/${s.id}/publication-operations/${uuid}`, s.actor.client)).status).toBe(409);
  expect((await fixture.request(`/api/contents/${s.id}/publication-operations/${uuid}`, s.actor.client, proposal(s))).status).toBe(409);
  await fixture.db`UPDATE document_publication_operations SET publication_id=${original.publication_id} WHERE actor_id=${s.actor.userId} AND operation_id=${uuid}::uuid`;
  expect((await fixture.request(`/api/contents/${s.id}/publication-operations/${uuid}`, s.actor.client)).data).toEqual(saved.data);
});
