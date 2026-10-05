import { afterAll, beforeAll, expect, test } from 'bun:test';
import * as Y from 'yjs';
import { createId, decodeDraft, editDocumentStepSource, type DocumentDraft, type DocumentStep } from '@ossie/shared';
import { ApiError, type Session } from './core';
import { createHttpFixture } from './http-test-fixture';
import { commitDocumentStepOperation, stepProposal } from './document-step-operations';
import { commitCollaborationUpdate, loadCollaborationDraft } from './collaboration-store';

// Explicit isolated acceptance boundary: never run the default full migration helper.
const migrationFiles = [
  "001-entry.sql",
  "002-projects.sql",
  "003-invitation-operations.sql",
  "004-project-lifecycle.sql",
  "005-project-media.sql",
  "006-extension-auth.sql",
  "007-capture.sql",
  "008-drafts.sql",
  "009-document-moves.sql",
  "010-text-operations.sql",
  "011-section-moves.sql",
  "012-section-operations.sql",
  "013-document-history.sql",
  "014-document-restore.sql",
  "015-document-annotations.sql",
  "016-document-redactions.sql",
  "017-document-replacements.sql",
  "018-document-removals.sql",
  "019-document-attachments.sql",
  "020-document-annotation-history.sql",
  "021-document-replacement-history.sql",
  "022-document-removal-history.sql",
  "023-document-attachment-history.sql",
  "024-document-redaction-history.sql",
  "025-document-step-operations.sql",
  "026-document-callout-operations.sql",
  "027-document-header-operations.sql",
  "028-document-divider-operations.sql",
  "029-document-gif-operations.sql",
  "030-document-divider-deletion.sql",
  "031-document-gif-deletion.sql",
  "032-document-header-deletion.sql",
  "033-document-callout-deletion.sql",
  "034-document-text-deletion.sql",
  "035-document-step-deletion.sql",
  "036-document-section-deletion.sql",
  "037-demo-screen-operations.sql",
  "038-demo-chapter-operations.sql",
  "039-demo-screen-moves.sql",
  "040-demo-chapter-moves.sql",
  "041-demo-screen-deletion.sql",
  "042-demo-chapter-deletion.sql",
  "043-demo-guide-destinations.sql",
  "044-demo-guide-operations.sql",
  "045-demo-guide-deletion.sql",
  "046-demo-screen-duplication.sql",
  "047-demo-screen-replacements.sql",
  "048-demo-screen-replacement-crops.sql",
  "049-document-publications.sql",
  "050-document-links.sql",
  "051-document-link-analytics.sql",
  "052-organization-appearance.sql",
  "053-demo-publications.sql",
  "054-demo-links.sql",
  "055-demo-link-analytics.sql",
  "056-shared-link-rename.sql",
  "059-document-block-duplication.sql",
] as const;
const fixture = createHttpFixture(undefined, { schemaPrefix: 'ossie_step_source_095', migrationFiles });
// Execute only as the explicitly approved isolated acceptance run; teardown owns this new schema.
beforeAll(fixture.setup);
afterAll(fixture.teardown);

async function session(userId: string): Promise<Session> {
  return (await fixture.db`SELECT s.id::text,s.user_id::text,u.name,u.email,s.active_organization_id::text
    FROM sessions s JOIN users u ON u.id=s.user_id WHERE s.user_id=${userId} AND s.kind='portal'`)[0] as Session;
}
async function setup(label: string) {
  const owner = await fixture.signup(label), organizationId = await fixture.organization(owner.client, label);
  const project = await fixture.request(`/api/organizations/${organizationId}/projects`, owner.client, { name: label, slug: label });
  expect(project.status).toBe(201);
  const projectId = project.data.project.id as string;
  const created = await fixture.request(`/api/projects/${projectId}/contents`, owner.client,
    { operationId: crypto.randomUUID(), kind: 'document', title: 'Source guide', summary: 'Retained summary' });
  expect(created.status).toBe(201);
  const contentId = created.data.content.id as string, ownerAuth = await session(owner.userId);
  const loaded = await loadCollaborationDraft(fixture.db, ownerAuth, contentId, 1);
  if (loaded.draft.kind !== 'document') throw Error('Expected Document');
  // Real semantic Step creation supplies its immutable creation/ownership record.
  const createdStep = await commitDocumentStepOperation(fixture.db, ownerAuth, contentId, crypto.randomUUID(),
    stepProposal(contentId, { generation: 1, action: 'create', stepId: null, title: 'Source Step',
      placement: { sectionId: loaded.draft.sections[0]!.id, previousBlockId: null, nextBlockId: null },
      expectedRevision: 1, sourceOperationId: null, expectedOperationId: null }), 1, async () => {});
  expect(createdStep.operation.action).toBe('create'); expect(createdStep.operation.revision).toBe(2);
  const member = await fixture.signup(`${label}-member`);
  await fixture.db`INSERT INTO organization_memberships(organization_id,user_id,role) VALUES(${organizationId},${member.userId},'member')`;
  expect((await fixture.request(`/api/projects/${projectId}/members`, owner.client, { userId: member.userId })).status).toBe(200);
  const unrelated = await fixture.request(`/api/projects/${projectId}/contents`, owner.client,
    { operationId: crypto.randomUUID(), kind: 'document', title: 'Independent guide', summary: '' });
  expect(unrelated.status).toBe(201);
  return { owner, ownerAuth, member, memberAuth: await session(member.userId), projectId,
    contentId, stepId: createdStep.operation.stepId, unrelatedId: unrelated.data.content.id as string };
}
function sourceDelta(state: Uint8Array, stepId: string, source: string | null, mixed = false) {
  const doc = new Y.Doc();
  try {
    Y.applyUpdate(doc, state); const vector = Y.encodeStateVector(doc);
    expect(editDocumentStepSource(doc, stepId, source, {})).toBe(true);
    if (mixed) {
      const block = (doc.getMap('draft').get('blocks') as Y.Map<Y.Map<unknown>>).get(stepId)!;
      block.set('assetId', createId()); (block.get('altText') as Y.Text).insert(0, 'Unsupported asset');
    }
    return Y.encodeStateAsUpdate(doc, vector);
  } finally { doc.destroy(); }
}
async function pin(contentId: string, projectId: string) {
  const metadata = await fixture.db`SELECT to_jsonb(c) AS content,to_jsonb(d) AS draft FROM contents c JOIN content_drafts d ON d.content_id=c.id WHERE c.id=${contentId}`;
  const history = await fixture.db`SELECT to_jsonb(h) AS value FROM content_history h WHERE content_id=${contentId} ORDER BY revision,id`;
  const audits = await fixture.db`SELECT to_jsonb(a) AS value FROM audit_events a WHERE target_id=${contentId} ORDER BY id`;
  const references = await fixture.db`SELECT to_jsonb(r) AS value FROM media_references r WHERE project_id=${projectId} ORDER BY to_jsonb(r)::text`;
  const operations = await fixture.db`SELECT to_jsonb(o) AS value FROM document_step_operations o WHERE content_id=${contentId} ORDER BY id`;
  const steps = await fixture.db`SELECT to_jsonb(w) AS value FROM document_step_watermarks w WHERE content_id=${contentId} ORDER BY id`;
  const sections = await fixture.db`SELECT to_jsonb(w) AS value FROM document_section_watermarks w WHERE content_id=${contentId} ORDER BY id`;
  return { metadata, history, audits, references, operations, steps, sections };
}
function step(draft: DocumentDraft, stepId: string): DocumentStep {
  const found = draft.sections.flatMap(section => section.blocks).find(block => block.id === stepId);
  if (found?.type !== 'step') throw Error('Expected Step');
  return found;
}

test('owned schema applies exactly001–056 plus059 and no Content lifecycle/capture-destination migrations', async () => {
  expect((await fixture.db`SELECT name FROM schema_migrations ORDER BY name`).map((row: { name: string }) => row.name)).toEqual([...migrationFiles]);
  expect(await fixture.db`SELECT table_name FROM information_schema.tables WHERE table_schema=${fixture.schema} AND table_name='content_lifecycle_operations'`).toHaveLength(0);
  expect(await fixture.db`SELECT column_name FROM information_schema.columns WHERE table_schema=${fixture.schema} AND table_name='contents' AND column_name='lifecycle_revision'`).toHaveLength(0);
});

test('real store Apply/Clear by Owner and Member persist exact revisions, retained History/Audit and replay conservation', async () => {
  const s = await setup('step-source-store');
  const baseline = await pin(s.contentId, s.projectId), unrelated = await pin(s.unrelatedId, s.projectId);
  let current = await loadCollaborationDraft(fixture.db, s.ownerAuth, s.contentId, 1);
  if (current.draft.kind !== 'document') throw Error('Expected Document');
  const original = structuredClone(current.draft), native = new Y.Doc(); Y.applyUpdate(native, current.state);
  const block = (native.getMap('draft').get('blocks') as Y.Map<Y.Map<unknown>>).get(s.stepId)!;
  const containers = ['title', 'altText', 'body', 'annotations'].map(key => block.get(key));
  try {
    for (const [auth, url] of [[s.ownerAuth, 'https://example.test/retained-source'], [s.memberAuth, null]] as const) {
      const priorProjectRevision = (await fixture.db`SELECT revision FROM projects WHERE id=${s.projectId}`)[0].revision;
      const previousRevision = current.revision, delta = sourceDelta(current.state, s.stepId, url);
      current = await commitCollaborationUpdate(fixture.db, auth, s.contentId, 1, delta, previousRevision);
      expect(current.changed).toBe(true); expect(current.revision).toBe(previousRevision + 1);
      if (current.draft.kind !== 'document') throw Error('Expected Document');
      const expected = structuredClone(original); step(expected, s.stepId).sourceUrl = url;
      expect(current.draft).toEqual(expected);
      Y.applyUpdate(native, current.state);
      expect((native.getMap('draft').get('blocks') as Y.Map<Y.Map<unknown>>).get(s.stepId)).toBe(block);
      ['title', 'altText', 'body', 'annotations'].forEach((key, index) => expect(block.get(key)).toBe(containers[index]));
      const row = (await fixture.db`SELECT c.generation,c.revision,c.editor_id::text,d.generation AS draft_generation,d.revision AS draft_revision,d.encoded_state,d.projection
        FROM contents c JOIN content_drafts d ON d.content_id=c.id WHERE c.id=${s.contentId}`)[0];
      expect(row).toMatchObject({ generation: 1, draft_generation: 1, revision: current.revision, draft_revision: current.revision, editor_id: auth.user_id });
      expect(Buffer.from(row.encoded_state)).toEqual(Buffer.from(current.state)); expect(decodeDraft(row.encoded_state)).toEqual(row.projection);
      const history = (await fixture.db`SELECT h.actor_id::text,h.revision,h.encoded_state,h.projection,a.actor_id::text AS audit_actor,a.operation,a.summary
        FROM content_history h JOIN audit_events a ON a.id=h.audit_event_id WHERE h.content_id=${s.contentId} AND h.revision=${current.revision}`)[0];
      expect(history).toMatchObject({ actor_id: auth.user_id, audit_actor: auth.user_id, revision: current.revision, operation: 'content.draft.edited' });
      expect(Buffer.from(history.encoded_state)).toEqual(Buffer.from(current.state)); expect(history.projection).toEqual(expected);
      expect(history.summary.changes.sourceLinks).toBe(1); expect(JSON.stringify(history.summary)).not.toContain('https:');
      const saved = await pin(s.contentId, s.projectId), projectRevision = (await fixture.db`SELECT revision FROM projects WHERE id=${s.projectId}`)[0].revision;
      expect(projectRevision).toBe(priorProjectRevision + 1);
      const replay = await commitCollaborationUpdate(fixture.db, auth, s.contentId, 1, delta, current.revision);
      expect(replay.changed).toBe(false); expect(replay.revision).toBe(current.revision);
      expect(await pin(s.contentId, s.projectId)).toEqual(saved);
      expect((await fixture.db`SELECT revision FROM projects WHERE id=${s.projectId}`)[0].revision).toBe(projectRevision);
    }
    const final = await pin(s.contentId, s.projectId);
    expect(final.history).toHaveLength(baseline.history.length + 2); expect(final.audits).toHaveLength(baseline.audits.length + 2);
    expect(final.references).toEqual(baseline.references); expect(final.operations).toEqual(baseline.operations);
    expect(final.steps).not.toEqual(baseline.steps);
    expect(await pin(s.unrelatedId, s.projectId)).toEqual(unrelated);
    const prior = await fixture.db`SELECT revision,projection FROM content_history WHERE content_id=${s.contentId} ORDER BY revision`;
    expect(step(prior.find((row: { revision: number }) => row.revision === 2).projection, s.stepId).sourceUrl).toBeNull();
    expect(step(prior.find((row: { revision: number }) => row.revision === 3).projection, s.stepId).sourceUrl).toBe('https://example.test/retained-source');
    expect(step(prior.find((row: { revision: number }) => row.revision === 4).projection, s.stepId).sourceUrl).toBeNull();
    const detail = await fixture.request(`/api/contents/${s.contentId}`, s.member.client);
    expect(detail.status).toBe(200); expect(detail.data.content.revision).toBe(4); expect(detail.data.draft).toEqual(original);
  } finally { native.destroy(); }
});

test('foreign/session/stale/mixed updates and final guard failure conserve durable source and related rows', async () => {
  const s = await setup('step-source-rejection'), loaded = await loadCollaborationDraft(fixture.db, s.ownerAuth, s.contentId, 1);
  const before = await pin(s.contentId, s.projectId), projectBefore = (await fixture.db`SELECT revision,updated_at FROM projects WHERE id=${s.projectId}`)[0];
  const delta = sourceDelta(loaded.state, s.stepId, 'https://example.test/not-committed');
  const outsider = await fixture.signup('step-source-outsider'), foreign = await session(outsider.userId);
  await expect(commitCollaborationUpdate(fixture.db, foreign, s.contentId, 1, delta, loaded.revision)).rejects.toMatchObject({ status: 404 });
  await expect(commitCollaborationUpdate(fixture.db, s.ownerAuth, s.contentId, 1, delta, loaded.revision - 1)).rejects.toMatchObject({ status: 409 });
  await expect(commitCollaborationUpdate(fixture.db, s.ownerAuth, s.contentId, 1,
    sourceDelta(loaded.state, s.stepId, 'https://example.test/mixed', true), loaded.revision)).rejects.toMatchObject({ status: 422 });
  // Actual SQL writes happen before this final ownership guard; rejection must roll back all of them.
  let reachedFinalGuard = false;
  await expect(commitCollaborationUpdate(fixture.db, s.ownerAuth, s.contentId, 1, delta, loaded.revision,
    async () => { reachedFinalGuard = true; throw new ApiError(409, 'Synthetic lost room ownership.'); })).rejects.toMatchObject({ status: 409 });
  expect(reachedFinalGuard).toBe(true);
  await fixture.db`UPDATE sessions SET expires_at=clock_timestamp()-interval '1 second' WHERE id=${s.memberAuth.id}`;
  await expect(commitCollaborationUpdate(fixture.db, s.memberAuth, s.contentId, 1, delta, loaded.revision)).rejects.toMatchObject({ status: 401 });
  expect(await pin(s.contentId, s.projectId)).toEqual(before);
  expect((await fixture.db`SELECT revision,updated_at FROM projects WHERE id=${s.projectId}`)[0]).toEqual(projectBefore);
});
