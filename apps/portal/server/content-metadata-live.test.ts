import { afterAll, beforeAll, expect, test } from 'bun:test';
import { createHash } from 'node:crypto';
import { mkdtemp, rm, rename, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import sharp from 'sharp';
import * as Y from 'yjs';
import { buildBlankDraft, buildCaptureDraft, createDocumentHeader, createId, decodeDraft,
  editDraftCover, editDocumentMetadata, editDocumentIcon, historyOperationInfo, type DraftCover } from '@ossie/shared';
import { createHttpFixture } from './http-test-fixture';
import { createContent } from './content-store';
import { commitCollaborationUpdate, loadCollaborationDraft } from './collaboration-store';
import { commitContentRestore } from './document-restore';
import { ApiError, type Session } from './core';
import { newStorageKey, writeMediaFile } from './media-storage';

// This is real authenticated SQL/HTTP acceptance, separate from mounted editor/ACK tests.
// Every mutation belongs to this new synthetic schema and private media directory.
const storage = { storageRoot: '', maxFileBytes: 1 };
const fixture = createHttpFixture(storage, { schemaPrefix: 'ossie_metadata_live_108' });
const sha = (value: string | Uint8Array) => createHash('sha256').update(value).digest('hex');
beforeAll(async () => {
  storage.storageRoot = await mkdtemp('/tmp/ossie-metadata-live-108-');
  await fixture.setup();
  console.log(JSON.stringify({ metadataLiveSchema: fixture.schema, metadataLiveMedia: storage.storageRoot }));
});
afterAll(async () => {
  try { await fixture.teardown(); } finally { if (storage.storageRoot) await rm(storage.storageRoot, { recursive: true, force: true }); }
});
async function authFor(userId: string): Promise<Session> {
  return (await fixture.db`SELECT s.id::text,s.user_id::text,u.name,u.email,s.active_organization_id::text
    FROM sessions s JOIN users u ON u.id=s.user_id WHERE s.user_id=${userId} AND s.kind='portal'`)[0] as Session;
}
async function setup(label: string, kind: 'document' | 'demo') {
  const actor = await fixture.signup(label), organizationId = await fixture.organization(actor.client, label);
  const project = await fixture.request(`/api/organizations/${organizationId}/projects`, actor.client, { name: label, slug: label });
  expect(project.status).toBe(201);
  const projectId = project.data.project.id as string, auth = await authFor(actor.userId);
  let seed = buildBlankDraft(kind, 'Literal saved title', 'Retained summary');
  const baseAssets: string[] = [], doc = new Y.Doc();
  try {
    const draft = decodeDraft(seed.state);
    if (draft.kind === 'document') Y.applyUpdate(doc, seed.state);
    if (draft.kind === 'document') createDocumentHeader(doc, createId(), 'Header without screenshot',
      { sectionId: draft.sections[0]!.id, previousBlockId: null, nextBlockId: null }, {});
    else {
      const screen = await asset({ actor, projectId }, '#225599'); baseAssets.push(screen.id);
      seed = buildCaptureDraft('demo', 'Literal saved title', 'Retained summary', [{ assetId: screen.id, width: 20, height: 12,
        instruction: 'Finish this walkthrough', altText: 'Captured finish button', sourceUrl: null, click: { x: .5, y: .5 } }]);
      Y.applyUpdate(doc, seed.state);
    }
    seed.state = Y.encodeStateAsUpdate(doc); seed.canonical = decodeDraft(seed.state);
  } finally { doc.destroy(); }
  const created = await fixture.db.begin(tx => createContent(tx, auth, { id: projectId, organizationId }, seed, kind === 'demo' ? 'capture' : 'blank', baseAssets));
  return { actor, auth, organizationId, projectId, id: created.content.id as string, kind, baseAssets };
}
type Setup = Awaited<ReturnType<typeof setup>>;
async function asset(s: Pick<Setup, 'projectId' | 'actor'>, color = '#8755d7', missing = false) {
  const bytes = await sharp({ create: { width: 20, height: 12, channels: 3, background: color } }).png().toBuffer();
  const id = createId(), key = newStorageKey();
  if (!missing) await writeMediaFile(storage, key, bytes);
  await fixture.db`INSERT INTO media_assets(id,project_id,creator_id,filename,title,mime_type,width,height,byte_size,sha256,original_key,thumbnail_key)
    VALUES(${id},${s.projectId},${s.actor.userId},'cover.png','Protected cover','image/png',20,12,${bytes.length},${sha(bytes)},${key},${newStorageKey()})`;
  return { id, key, bytes };
}
function delta(state: Uint8Array, change: (doc: Y.Doc) => void) {
  const doc = new Y.Doc();
  try { Y.applyUpdate(doc, state); const vector = Y.encodeStateVector(doc); change(doc); return Y.encodeStateAsUpdate(doc, vector); }
  finally { doc.destroy(); }
}
async function saveCover(s: Setup, value: DraftCover | null) {
  const current = await loadCollaborationDraft(fixture.db, s.auth, s.id, 1);
  const update = delta(current.state, doc => { expect(editDraftCover(doc, current.draft.cover, value, {})).toBe(true); });
  return await commitCollaborationUpdate(fixture.db, s.auth, s.id, 1, update, current.revision, undefined, storage);
}
async function pin(s: Setup) {
  return {
    content: await fixture.db`SELECT to_jsonb(c) AS value,to_jsonb(d) AS draft FROM contents c JOIN content_drafts d ON d.content_id=c.id WHERE c.id=${s.id}`,
    project: await fixture.db`SELECT revision,updated_at FROM projects WHERE id=${s.projectId}`,
    history: await fixture.db`SELECT to_jsonb(h) AS value FROM content_history h WHERE content_id=${s.id} ORDER BY revision,id`,
    audit: await fixture.db`SELECT to_jsonb(a) AS value FROM audit_events a WHERE target_id=${s.id} ORDER BY id`,
    references: await fixture.db`SELECT to_jsonb(r) AS value FROM media_references r WHERE project_id=${s.projectId} ORDER BY to_jsonb(r)::text`,
    publications: await fixture.db.unsafe(`SELECT to_jsonb(p) AS value FROM ${s.kind}_publications p WHERE content_id=$1 ORDER BY id`, [s.id]),
    operations: await fixture.db.unsafe(`SELECT to_jsonb(p) AS value FROM ${s.kind}_publication_operations p WHERE content_id=$1 ORDER BY id`, [s.id]),
  };
}
async function claims(s: Setup, kind: string, referenceId: string) {
  return (await fixture.db`SELECT asset_id::text FROM media_references WHERE project_id=${s.projectId}
    AND reference_kind=${kind} AND reference_id=${referenceId} ORDER BY asset_id`).map((row: {asset_id: string}) => row.asset_id);
}
for (const kind of ['document', 'demo'] as const) {
  test(`${kind} cover-only original Save/Clear preserves exact history, no-op receipts and original bytes`, async () => {
    const s = await setup(`metadata-${kind}-claims`, kind), original = await asset(s);
    const before = await loadCollaborationDraft(fixture.db, s.auth, s.id, 1), cover = { assetId: original.id, altText: 'Private literal <cover> description' };
    const update = delta(before.state, doc => { editDraftCover(doc, null, cover, {}); });
    const saved = await commitCollaborationUpdate(fixture.db, s.auth, s.id, 1, update, before.revision, undefined, storage);
    expect(saved.changed).toBe(true); expect(saved.revision).toBe(2); expect(saved.draft.cover).toEqual(cover);
    const row = (await fixture.db`SELECT h.id::text,h.actor_id::text,h.encoded_state,h.projection,a.operation,a.summary
      FROM content_history h JOIN audit_events a ON a.id=h.audit_event_id WHERE h.content_id=${s.id} AND h.revision=2`)[0];
    expect(row.actor_id).toBe(s.actor.userId); expect(row.operation).toBe('content.draft.edited');
    expect(row.projection).toEqual(saved.draft); expect(Buffer.from(row.encoded_state)).toEqual(Buffer.from(saved.state));
    expect(row.summary.changes.cover).toBe(true); expect(historyOperationInfo(row.operation, row.summary).summary).toBe('Cover image edited.');
    expect(JSON.stringify(row.summary)).not.toContain(original.id); expect(JSON.stringify(row.summary)).not.toContain('Private');
    expect(await claims(s, 'draft', s.id)).toEqual([...s.baseAssets, original.id].sort()); expect(await claims(s, 'history', row.id)).toEqual([...s.baseAssets, original.id].sort());
    const pinned = await pin(s);
    const replay = await commitCollaborationUpdate(fixture.db, s.auth, s.id, 1, update, saved.revision, undefined, storage);
    expect(replay.changed).toBe(false); expect(await pin(s)).toEqual(pinned);
    // A broken original must not prevent clearing its current cover reference.
    const path = join(storage.storageRoot, original.key), hidden = path + '.held'; await rename(path, hidden);
    try { const cleared = await saveCover(s, null); expect(cleared.draft.cover).toBeNull(); }
    finally { await rename(hidden, path); }
    expect(await claims(s, 'draft', s.id)).toEqual(s.baseAssets); expect(await claims(s, 'history', row.id)).toEqual([...s.baseAssets, original.id].sort());
    const detail = await fixture.request(`/api/contents/${s.id}`, s.actor.client);
    expect(detail.status).toBe(200); expect(detail.data.draft.cover).toBeNull(); expect(detail.data.content.revision).toBe(3);
    expect(sha(await Bun.file(path).bytes())).toBe(sha(original.bytes));
  }, 30000);

  test(`${kind} foreign/missing/corrupt/dimension-mismatched cover Save and final ownership callback refusal reject atomically`, async () => {
    const s = await setup(`metadata-${kind}-reject`, kind), foreign = await setup(`metadata-${kind}-foreign`, kind);
    const other = await asset(foreign), missing = await asset(s, '#552299', true), valid = await asset(s, '#994466');
    const current = await loadCollaborationDraft(fixture.db, s.auth, s.id, 1);
    const attempt = async (id: string, owner?: () => Promise<void>) => commitCollaborationUpdate(fixture.db, s.auth, s.id, 1,
      delta(current.state, doc => { editDraftCover(doc, null, { assetId: id, altText: 'Exact scoped cover' }, {}); }), current.revision, owner, storage);
    for (const id of [other.id, missing.id]) {
      const before = await pin(s); await expect(attempt(id)).rejects.toMatchObject({ status: 422 }); expect(await pin(s)).toEqual(before);
    }
    const path = join(storage.storageRoot, valid.key); await writeFile(path, new Uint8Array(valid.bytes.length).fill(1));
    try { const before = await pin(s); await expect(attempt(valid.id)).rejects.toMatchObject({ status: 422 }); expect(await pin(s)).toEqual(before); }
    finally { await writeFile(path, valid.bytes); }
    await fixture.db`UPDATE media_assets SET width=21 WHERE id=${valid.id}`;
    try { const before = await pin(s); await expect(attempt(valid.id)).rejects.toMatchObject({ status: 422 }); expect(await pin(s)).toEqual(before); }
    finally { await fixture.db`UPDATE media_assets SET width=20 WHERE id=${valid.id}`; }
    const before = await pin(s); let reached = false;
    // Synthetic final guard refusal proves rollback, not a real revoked role/session.
    await expect(attempt(valid.id, async () => { reached = true; throw new ApiError(409, 'Synthetic final ownership callback refusal'); })).rejects.toMatchObject({ status: 409 });
    expect(reached).toBe(true); expect(await pin(s)).toEqual(before); expect(sha(await Bun.file(path).bytes())).toBe(sha(valid.bytes));
  }, 30000);

  test(`${kind} Publish protects a distinct cover-only original, missing original rejects, later Clear/Restore cannot change immutable Publication`, async () => {
    const s = await setup(`metadata-${kind}-publish`, kind), original = await asset(s), cover = { assetId: original.id, altText: 'Published cover only' };
    let current = await saveCover(s, cover);
    if (kind === 'document') {
      const update = delta(current.state, doc => { editDocumentIcon(doc, null, '👩🏽‍💻', {}); });
      current = await commitCollaborationUpdate(fixture.db, s.auth, s.id, 1, update, current.revision, undefined, storage);
    }
    const historyId = (await fixture.db`SELECT id::text FROM content_history WHERE content_id=${s.id} AND revision=${current.revision}`)[0].id as string;
    const proposal = { generation: 1, revision: current.revision, draftDigest: sha(JSON.stringify(current.draft)) };
    const path = join(storage.storageRoot, original.key), hidden = path + '.held'; await rename(path, hidden);
    try {
      const before = await pin(s), review = await fixture.request(`/api/contents/${s.id}/publication-review`, s.actor.client);
      expect(review.status).toBe(200); expect(review.data.readiness.ready).toBe(false);
      expect(review.data.readiness.issues).toContainEqual({ code: 'media-unavailable', location: { field: 'cover' }, assetId: original.id });
      const failed = await fixture.request(`/api/contents/${s.id}/publication-operations/${crypto.randomUUID()}`, s.actor.client, proposal);
      expect(failed.status).toBe(422); expect(await pin(s)).toEqual(before);
    } finally { await rename(hidden, path); }
    const published = await fixture.request(`/api/contents/${s.id}/publication-operations/${crypto.randomUUID()}`, s.actor.client, proposal);
    expect(published.status).toBe(200); expect(published.data.operation.publication.mediaCount).toBe(s.baseAssets.length + 1);
    const publicationId = published.data.operation.publication.id as string;
    expect(await claims(s, 'publication', publicationId)).toEqual([...s.baseAssets, original.id].sort());
    const immutable = await fixture.db.unsafe(`SELECT to_jsonb(p) AS value FROM ${kind}_publications p WHERE id=$1`, [publicationId]);
    const read = await fixture.request(`/api/contents/${s.id}/publications/${publicationId}`, s.actor.client);
    expect(read.status).toBe(200); expect(read.data.draft).toEqual(current.draft);
    current = await saveCover(s, null);
    if (kind === 'document') {
      const update = delta(current.state, doc => { editDocumentIcon(doc, '👩🏽‍💻', '🐙', {}); });
      current = await commitCollaborationUpdate(fixture.db, s.auth, s.id, 1, update, current.revision, undefined, storage);
    }
    expect(await claims(s, 'draft', s.id)).toEqual(s.baseAssets);
    expect((await fixture.request(`/api/contents/${s.id}/publications/${publicationId}`, s.actor.client)).data).toEqual(read.data);
    expect(await fixture.db.unsafe(`SELECT to_jsonb(p) AS value FROM ${kind}_publications p WHERE id=$1`, [publicationId])).toEqual(immutable);
    const guard = { historyId, expectedGeneration: 1, expectedRevision: current.revision, confirmation: true as const };
    await rename(path, hidden);
    try { const before = await pin(s); await expect(commitContentRestore(fixture.db, storage, s.auth, s.id, crypto.randomUUID(), guard, async () => {}, kind)).rejects.toMatchObject({ status: 409 }); expect(await pin(s)).toEqual(before); }
    finally { await rename(hidden, path); }
    const restored = await commitContentRestore(fixture.db, storage, s.auth, s.id, crypto.randomUUID(), guard, async () => {}, kind);
    expect(restored.content.generation).toBe(2); expect(restored.draft.cover).toEqual(cover);
    expect(await claims(s, 'draft', s.id)).toEqual([...s.baseAssets, original.id].sort()); expect(await claims(s, 'publication', publicationId)).toEqual([...s.baseAssets, original.id].sort());
    expect(await fixture.db.unsafe(`SELECT to_jsonb(p) AS value FROM ${kind}_publications p WHERE id=$1`, [publicationId])).toEqual(immutable);
    expect(sha(await Bun.file(path).bytes())).toBe(sha(original.bytes));
  }, 30000);
}

test('both kinds reject Publish from an intentionally corrupted saved foreign cover without a local claim', async () => {
  for (const kind of ['document', 'demo'] as const) {
    const s = await setup(`metadata-${kind}-foreign-publish`, kind), foreign = await setup(`metadata-${kind}-protected-source`, kind);
    const original = await asset(foreign);
    await saveCover(foreign, { assetId: original.id, altText: 'Protected original cover' });
    const current = await loadCollaborationDraft(fixture.db, s.auth, s.id, 1), doc = new Y.Doc();
    let state: Uint8Array;
    try {
      Y.applyUpdate(doc, current.state);
      editDraftCover(doc, null, { assetId: original.id, altText: 'Intentionally invalid foreign cover' }, {});
      state = Y.encodeStateAsUpdate(doc);
    } finally { doc.destroy(); }
    const corruptDraft = decodeDraft(state);
    // Deliberately corrupt only our synthetic saved source. Trusted creation/Save guards
    // stay intact, and no local claim is fabricated for the other Project's original.
    await fixture.db`UPDATE content_drafts SET encoded_state=${Buffer.from(state)},projection=${JSON.stringify(corruptDraft)}::text::jsonb WHERE content_id=${s.id}`;
    expect(await claims(s, 'draft', s.id)).toEqual(s.baseAssets);
    expect(await claims(foreign, 'draft', foreign.id)).toEqual([...foreign.baseAssets, original.id].sort());
    const before = await pin(s), protectedBefore = await pin(foreign);
    const review = await fixture.request(`/api/contents/${s.id}/publication-review`, s.actor.client);
    expect(review.status).toBe(200); expect(review.data.readiness.ready).toBe(false);
    expect(review.data.readiness.issues).toContainEqual({ code: 'media-unavailable', location: { field: 'cover' }, assetId: original.id });
    const failed = await fixture.request(`/api/contents/${s.id}/publication-operations/${crypto.randomUUID()}`, s.actor.client,
      { generation: 1, revision: current.revision, draftDigest: sha(JSON.stringify(corruptDraft)) });
    expect(failed.status).toBe(422); expect(await pin(s)).toEqual(before); expect(await pin(foreign)).toEqual(protectedBefore);
    expect(sha(await Bun.file(join(storage.storageRoot, original.key)).bytes())).toBe(sha(original.bytes));
  }
}, 30000);

test('Document metadata and literal icon Save emit value-free actor History/Audit and no-op adds no durable revision', async () => {
  const s = await setup('metadata-document-private', 'document'), current = await loadCollaborationDraft(fixture.db, s.auth, s.id, 1);
  const update = delta(current.state, doc => {
    editDocumentMetadata(doc, { locale: 'en', tags: [] }, { locale: 'hi-IN', tags: ['प्रक्रिया', 'Literal <private>'] }, {});
    editDocumentIcon(doc, null, '👩🏽‍💻', {});
  });
  const saved = await commitCollaborationUpdate(fixture.db, s.auth, s.id, 1, update, current.revision, undefined, storage);
  expect(saved.changed).toBe(true); expect(saved.draft).toMatchObject({ locale: 'hi-IN', tags: ['प्रक्रिया', 'Literal <private>'], icon: '👩🏽‍💻' });
  const row = (await fixture.db`SELECT h.actor_id::text,h.projection,h.encoded_state,a.summary,a.operation FROM content_history h JOIN audit_events a ON a.id=h.audit_event_id WHERE h.content_id=${s.id} AND h.revision=2`)[0];
  expect(row.actor_id).toBe(s.actor.userId); expect(row.projection).toEqual(saved.draft); expect(decodeDraft(row.encoded_state)).toEqual(saved.draft);
  expect(row.summary.changes).toMatchObject({ documentLocale: true, documentTags: true, documentIcon: true });
  expect(historyOperationInfo(row.operation, row.summary).summary).toBe('Document icon edited; Document language edited; Document tags edited.');
  for (const privateValue of ['hi-IN', 'Literal', '👩🏽‍💻', 'प्रक्रिया']) expect(JSON.stringify(row.summary)).not.toContain(privateValue);
  const before = await pin(s), noop = await commitCollaborationUpdate(fixture.db, s.auth, s.id, 1, update, saved.revision, undefined, storage);
  expect(noop.changed).toBe(false); expect(noop.revision).toBe(2); expect(await pin(s)).toEqual(before);
  const read = await fixture.request(`/api/contents/${s.id}`, s.actor.client); expect(read.status).toBe(200); expect(read.data.draft).toEqual(saved.draft);
}, 30000);
