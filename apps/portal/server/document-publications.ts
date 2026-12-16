import type { SQL, TransactionSQL } from 'bun';
import {
  canManageProjectContent, canonicalDocumentPublicationProposal, decodeDraft, documentPublicationReadiness,
  validateDocumentPublicationOperation, type DocumentDraft, type DocumentPublication,
  type DocumentPublicationDetail, type DocumentPublicationOperation, type DocumentPublicationProposal,
  type DocumentPublicationReview, type DocumentPublicationReviewIssue,
} from '@ossie/shared';
import { ApiError, assertCurrentSession, authenticatedMutation, type Session } from './core';
import { projectAccess } from './projects';
import { unavailableContent } from './content-validation';
import { extensionDigest } from './extension-protocol';
import { protectMediaReference } from './media-assets';
import { verifiedLibraryScreenshot } from './document-screenshot';
import type { MediaStorage } from './media-storage';

type Scope = {
  id: string; projectId: string; organizationId: string; generation: number; revision: number;
  draftGeneration: number; draftRevision: number; schemaVersion: number; state: Uint8Array; canPublish: boolean;
};
type PublicationRow = {
  id: string; projectId: string; contentId: string; sourceHistoryId: string;
  sourceGeneration: number; sourceRevision: number; draftDigest: string; canonicalText: string;
  publisherId: string; publisherName: string; publishedAt: Date;
  auditEventId: string;
  sectionCount: number; blockCount: number; stepCount: number; mediaCount: number;
};
type OperationRow = { contentId: string | null; projectId: string | null; publicationId: string | null; proposalDigest: string | null };
const unavailablePublication = () => new ApiError(404, 'This Publication is unavailable.');
const corruptPublication = () => new ApiError(409, 'This saved Publication is unavailable.');

export function documentPublicationProposal(contentId: string, body: Record<string, unknown>): DocumentPublicationProposal {
  try {
    if (Object.hasOwn(body, 'contentId')) throw Error();
    const { contentId: _id, ...proposal } = JSON.parse(canonicalDocumentPublicationProposal({ contentId, ...body } as DocumentPublicationProposal & { contentId: string }));
    return proposal;
  } catch { throw new ApiError(422, 'Review the exact saved Document before publishing.'); }
}
async function operationLock(tx: TransactionSQL, actorId: string, operationId: string) {
  await tx`SELECT pg_advisory_xact_lock(hashtextextended(${`${actorId}:document-publication:${operationId}`},0))`;
}
async function authority(tx: TransactionSQL, auth: Session, id: string, manage: boolean): Promise<Scope> {
  if ((await tx`SELECT kind FROM sessions WHERE id=${auth.id}`)[0]?.kind !== 'portal')
    throw new ApiError(401, 'Sign in to continue.');
  const target = (await tx`SELECT project_id::text FROM contents WHERE id=${id}`)[0];
  if (!target) throw unavailableContent();
  let project;
  try { project = await projectAccess(tx, auth, target.project_id, manage); }
  catch (error) {
    if (error instanceof ApiError && error.status === 404) throw unavailableContent();
    if (error instanceof ApiError && error.status === 403)
      throw new ApiError(403, 'Only Project Owners, Project Admins and Organization Admins can publish this Document.');
    throw error;
  }
  const row = (await tx`SELECT c.id::text,c.project_id::text AS "projectId",c.organization_id::text AS "organizationId",
    c.generation,c.revision,d.generation AS "draftGeneration",d.revision AS "draftRevision",
    d.schema_version AS "schemaVersion",d.encoded_state AS state FROM contents c JOIN content_drafts d ON d.content_id=c.id
    WHERE c.id=${id} AND c.kind='document' AND c.deleted_at IS NULL FOR UPDATE OF c,d`)[0] as Omit<Scope, 'canPublish'> | undefined;
  if (!row || row.schemaVersion !== 1 || row.generation !== row.draftGeneration || row.revision !== row.draftRevision)
    throw unavailableContent();
  return { ...row, canPublish: canManageProjectContent(project.role) };
}
function savedDocument(scope: Scope): DocumentDraft {
  try {
    const draft = decodeDraft(new Uint8Array(scope.state));
    if (draft.kind !== 'document') throw Error();
    return draft;
  } catch { throw unavailableContent(); }
}
async function prior(tx: TransactionSQL, actorId: string, operationId: string) {
  return (await tx`SELECT content_id::text AS "contentId",project_id::text AS "projectId",publication_id::text AS "publicationId",
    proposal_digest AS "proposalDigest" FROM document_publication_operations WHERE actor_id=${actorId} AND operation_id=${operationId}::uuid`)[0] as OperationRow | undefined;
}
function match(saved: OperationRow | undefined, scope: Scope, digest?: string) {
  if (saved && !saved.contentId) throw new ApiError(410, 'This Publish operation is no longer available.');
  if (saved && (saved.contentId !== scope.id || saved.projectId !== scope.projectId || digest !== undefined && saved.proposalDigest !== digest))
    throw new ApiError(409, 'This operation has another Publish proposal. Check its exact outcome.');
}
/** Caller must authorize and lock the recorded Project/content before reading. */
export async function readStoredDocumentPublication(tx: TransactionSQL, scope: { id: string; projectId: string }, publicationId: string): Promise<DocumentPublicationDetail> {
  const row = (await tx`SELECT id::text,project_id::text AS "projectId",content_id::text AS "contentId",source_history_id::text AS "sourceHistoryId",
    source_generation AS "sourceGeneration",source_revision AS "sourceRevision",draft_digest AS "draftDigest",canonical_text AS "canonicalText",
    publisher_id::text AS "publisherId",publisher_name AS "publisherName",published_at AS "publishedAt",
    audit_event_id::text AS "auditEventId",
    section_count AS "sectionCount",block_count AS "blockCount",step_count AS "stepCount",media_count AS "mediaCount"
    FROM document_publications WHERE id=${publicationId} AND content_id=${scope.id} AND project_id=${scope.projectId}`)[0] as PublicationRow | undefined;
  if (!row) throw unavailablePublication();
  try {
    const source = (await tx`SELECT encoded_state,generation,revision,schema_version FROM content_history
      WHERE id=${row.sourceHistoryId} AND content_id=${scope.id} AND project_id=${scope.projectId}`)[0];
    if (!source || source.schema_version !== 1 || source.generation !== row.sourceGeneration || source.revision !== row.sourceRevision)
      throw Error();
    const draft = decodeDraft(new Uint8Array(source.encoded_state));
    if (draft.kind !== 'document' || JSON.stringify(draft) !== row.canonicalText || extensionDigest(row.canonicalText) !== row.draftDigest)
      throw Error();
    const readiness = documentPublicationReadiness(draft), counts = readiness.counts;
    if (!readiness.ready || row.sectionCount !== counts.sectionCount || row.blockCount !== counts.blockCount
      || row.stepCount !== counts.stepCount || row.mediaCount !== counts.mediaCount) throw Error();
    const claims: { assetId: string }[] = await tx`SELECT asset_id::text AS "assetId" FROM media_references
      WHERE reference_kind='publication' AND reference_id=${row.id} AND project_id=${scope.projectId} ORDER BY asset_id`;
    if (JSON.stringify(claims.map(claim => claim.assetId)) !== JSON.stringify(readiness.assetIds)) throw Error();
    const audit = (await tx`SELECT actor_id::text,operation,summary FROM audit_events
      WHERE id=${row.auditEventId} AND target_id=${scope.id} AND project_id=${scope.projectId}`)[0];
    if (!audit || audit.actor_id !== row.publisherId || audit.operation !== 'content.document.published'
      || audit.summary.generation !== row.sourceGeneration || audit.summary.revision !== row.sourceRevision
      || audit.summary.sectionCount !== counts.sectionCount || audit.summary.blockCount !== counts.blockCount
      || audit.summary.stepCount !== counts.stepCount || audit.summary.mediaCount !== counts.mediaCount) throw Error();
    const metadata: DocumentPublication = {
      id: row.id, contentId: row.contentId, projectId: row.projectId, kind: 'document', title: draft.title, summary: draft.summary,
      publishedAt: row.publishedAt.toISOString(), publishedBy: { id: row.publisherId, name: row.publisherName },
      source: { generation: row.sourceGeneration, revision: row.sourceRevision, draftDigest: row.draftDigest },
      sectionCount: row.sectionCount, blockCount: row.blockCount, stepCount: row.stepCount, mediaCount: row.mediaCount,
    };
    // Validate the same strict metadata boundary used by confirmed client recovery.
    validateDocumentPublicationOperation({ operationId: '00000000-0000-0000-0000-000000000000', publication: metadata });
    return { publication: metadata, draft };
  } catch { throw corruptPublication(); }
}
/** Read versions only after the caller has established current Document access. */
export async function storedDocumentPublications(tx: TransactionSQL, scope: { id: string; projectId: string }) {
  const rows = await tx`SELECT id::text FROM document_publications WHERE content_id=${scope.id} AND project_id=${scope.projectId}
    ORDER BY published_at DESC,id DESC`;
  const publications: DocumentPublication[] = [];
  for (const row of rows) publications.push((await readStoredDocumentPublication(tx, scope, row.id)).publication);
  return publications;
}
async function recoveredPublication(tx: TransactionSQL, scope: Scope, saved: OperationRow, actorId: string) {
  const publication = (await readStoredDocumentPublication(tx, scope, saved.publicationId!)).publication;
  // A scoped pointer must also bind the exact source proposal and its publisher.
  if (publication.publishedBy.id !== actorId || saved.proposalDigest !==
    extensionDigest(canonicalDocumentPublicationProposal({ contentId: scope.id, ...publication.source }))) throw corruptPublication();
  return publication;
}
export async function reviewStoredDocumentMedia(tx: TransactionSQL, storage: MediaStorage, scope: { id: string; projectId: string }, draft: DocumentDraft) {
  const issues: DocumentPublicationReviewIssue[] = [];
  const cache = new Map<string, Awaited<ReturnType<typeof verifiedLibraryScreenshot>> | null>();
  // The cover shares verification with reused content images, while naming its
  // own repair location in an authorized review.
  if (draft.cover) {
    const assetId = draft.cover.assetId;
    const claim = (await tx`SELECT asset_id FROM media_references WHERE asset_id=${assetId} AND project_id=${scope.projectId}
      AND reference_kind='draft' AND reference_id=${scope.id}`)[0];
    try {
      if (!claim) throw new ApiError(422, 'Document cover image is unavailable.');
      cache.set(assetId, await verifiedLibraryScreenshot(tx, storage, scope.projectId, assetId));
    } catch (error) {
      if (!(error instanceof ApiError)) throw error;
      cache.set(assetId, null);
      issues.push({ code: 'media-unavailable', location: { field: 'cover' }, assetId });
    }
  }
  for (const section of draft.sections) for (const block of section.blocks) {
    if (block.type !== 'gif' && (block.type !== 'step' || block.assetId === null)) continue;
    const assetId = block.assetId!;
    if (!cache.has(assetId)) {
      const claim = (await tx`SELECT asset_id FROM media_references WHERE asset_id=${assetId} AND project_id=${scope.projectId}
        AND reference_kind='draft' AND reference_id=${scope.id}`)[0];
      try { cache.set(assetId, claim ? await verifiedLibraryScreenshot(tx, storage, scope.projectId, assetId) : null); }
      catch (error) {
        if (!(error instanceof ApiError)) throw error;
        cache.set(assetId, null);
      }
    }
    const asset = cache.get(assetId);
    if (!asset || block.type === 'gif' && asset.mimeType !== 'image/gif') {
      issues.push({ code: 'media-unavailable', location: { field: 'image', sectionId: section.id, blockId: block.id }, assetId });
      continue;
    }
    if (block.type === 'step' && block.crop) {
      const crop = block.crop;
      const arithmetic = [(asset.width * crop.width) / (asset.height * crop.height), 100 / crop.width, 100 / crop.height,
        (-100 * crop.x) / crop.width, (-100 * crop.y) / crop.height];
      // Match the existing cropProjection display bounds exactly; valid source
      // rectangles can still overflow or collapse the reader's CSS arithmetic.
      if (arithmetic.some(value => !Number.isFinite(value) || Math.abs(value) > 1e12) || arithmetic[0]! < 1e-12)
        issues.push({ code: 'crop-unpreviewable', location: { field: 'crop', sectionId: section.id, blockId: block.id }, assetId });
    }
  }
  return issues;
}
export async function reviewDocumentPublication(db: SQL, storage: MediaStorage, auth: Session, id: string): Promise<DocumentPublicationReview> {
  return authenticatedMutation(db, auth, async tx => {
    const scope = await authority(tx, auth, id, false), draft = savedDocument(scope);
    const source = { generation: scope.generation, revision: scope.revision, draftDigest: extensionDigest(JSON.stringify(draft)) };
    const readiness = documentPublicationReadiness(draft);
    const issues = [...readiness.issues, ...await reviewStoredDocumentMedia(tx, storage, scope, draft)];
    const publications = await storedDocumentPublications(tx, scope), latestPublication = publications[0] ?? null;
    await assertCurrentSession(tx, auth);
    return { content: { id, projectId: scope.projectId, kind: 'document', title: draft.title, generation: scope.generation, revision: scope.revision },
      draft, source, readiness: { ...readiness, issues, ready: issues.length === 0 }, canPublish: scope.canPublish,
      publications, latestPublication, changedSincePublication: latestPublication ? latestPublication.source.draftDigest !== source.draftDigest : null };
  });
}
export async function readDocumentPublication(db: SQL, auth: Session, id: string, publicationId: string) {
  return authenticatedMutation(db, auth, async tx => {
    const scope = await authority(tx, auth, id, false), result = await readStoredDocumentPublication(tx, scope, publicationId);
    await assertCurrentSession(tx, auth);
    return result;
  });
}
export async function readDocumentPublicationOperation(db: SQL, auth: Session, id: string, operationId: string) {
  return authenticatedMutation(db, auth, async tx => {
    await operationLock(tx, auth.user_id, operationId);
    const scope = await authority(tx, auth, id, false), saved = await prior(tx, auth.user_id, operationId);
    match(saved, scope);
    const operation = saved ? { operationId, publication: await recoveredPublication(tx, scope, saved, auth.user_id) } : null;
    await assertCurrentSession(tx, auth);
    return { operation };
  });
}
export async function createDocumentPublication(db: SQL, storage: MediaStorage, auth: Session, id: string,
  operationId: string, proposal: DocumentPublicationProposal): Promise<{ operation: DocumentPublicationOperation }> {
  canonicalDocumentPublicationProposal({ contentId: id, ...proposal });
  return authenticatedMutation(db, auth, tx => createDocumentPublicationForActor(tx, storage, {
    userId: auth.user_id, name: auth.name, assertCurrent: current => assertCurrentSession(current, auth),
  }, id, operationId, proposal, (current, target) => authority(current, auth, target, true)));
}

/** Caller supplies verified actor authority; acquire the native operation lock before target/tenant locks. */
export async function createDocumentPublicationForActor(
  tx: TransactionSQL, storage: MediaStorage,
  actor: { userId: string; name: string; assertCurrent(tx: TransactionSQL): Promise<void> },
  id: string, operationId: string, proposal: DocumentPublicationProposal,
  authorize: (tx: TransactionSQL, id: string) => Promise<Scope>,
): Promise<{ operation: DocumentPublicationOperation }> {
  const proposalDigest = extensionDigest(canonicalDocumentPublicationProposal({ contentId: id, ...proposal }));
  await operationLock(tx, actor.userId, operationId);
  const scope = await authorize(tx, id), saved = await prior(tx, actor.userId, operationId);
  if (scope.id !== id || !scope.canPublish) throw new ApiError(403, 'Only Project Owners, Project Admins and Organization Admins can publish this Document.');
  match(saved, scope, proposalDigest);
  if (saved) {
    const operation = { operationId, publication: await recoveredPublication(tx, scope, saved, actor.userId) };
    await actor.assertCurrent(tx);
    return { operation };
  }
  const draft = savedDocument(scope), canonical = JSON.stringify(draft);
  if (scope.generation !== proposal.generation || scope.revision !== proposal.revision || extensionDigest(canonical) !== proposal.draftDigest)
    throw new ApiError(409, 'This saved Document changed. Review it again before publishing.');
  const readiness = documentPublicationReadiness(draft), issues = [...readiness.issues, ...await reviewStoredDocumentMedia(tx, storage, scope, draft)];
  if (issues.length) throw new ApiError(422, 'Fix the Publication review issues before publishing.', undefined, { issues });
  const history = (await tx`SELECT id::text,encoded_state FROM content_history WHERE content_id=${id} AND project_id=${scope.projectId}
    AND generation=${scope.generation} AND revision=${scope.revision}`)[0];
  if (!history || JSON.stringify(decodeDraft(new Uint8Array(history.encoded_state))) !== canonical) throw unavailableContent();
  const counts = readiness.counts;
  const audit = (await tx`INSERT INTO audit_events(actor_id,organization_id,project_id,target_id,operation,summary)
    VALUES(${actor.userId},${scope.organizationId},${scope.projectId},${id},'content.document.published',
    ${JSON.stringify({ generation: scope.generation, revision: scope.revision, sectionCount: counts.sectionCount,
      blockCount: counts.blockCount, stepCount: counts.stepCount, mediaCount: counts.mediaCount })}::text::jsonb) RETURNING id::text`)[0];
  const created = (await tx`INSERT INTO document_publications(project_id,content_id,source_history_id,source_generation,source_revision,
    draft_digest,canonical_text,publisher_id,publisher_name,audit_event_id,section_count,block_count,step_count,media_count)
    VALUES(${scope.projectId},${id},${history.id},${scope.generation},${scope.revision},${proposal.draftDigest},${canonical},
    ${actor.userId},${actor.name},${audit.id},${counts.sectionCount},${counts.blockCount},${counts.stepCount},${counts.mediaCount}) RETURNING id::text`)[0];
  for (const assetId of readiness.assetIds) await protectMediaReference(tx, scope.projectId, assetId, 'publication', created.id);
  await tx`INSERT INTO document_publication_operations(actor_id,operation_id,project_id,content_id,publication_id,proposal_digest)
    VALUES(${actor.userId},${operationId}::uuid,${scope.projectId},${id},${created.id},${proposalDigest})`;
  await tx`UPDATE projects SET revision=revision+1,updated_at=clock_timestamp() WHERE id=${scope.projectId}`;
  const operation = { operationId, publication: (await readStoredDocumentPublication(tx, scope, created.id)).publication };
  await actor.assertCurrent(tx);
  return { operation };
}
