import type { SQL, TransactionSQL } from 'bun';
import {
  canManageProjectContent, canonicalDemoPublicationProposal, decodeDraft, demoPublicationReadiness,
  validateDemoPublicationOperation, type DemoDraft, type DemoPublication,
  type DemoPublicationDetail, type DemoPublicationOperation, type DemoPublicationProposal,
  type DemoPublicationReview, type DemoPublicationReviewIssue,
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
  chapterCount: number; screenCount: number; overlayCount: number; mediaCount: number;
};
type OperationRow = { contentId: string | null; projectId: string | null; publicationId: string | null; proposalDigest: string | null };
const unavailablePublication = () => new ApiError(404, 'This Publication is unavailable.');
const corruptPublication = () => new ApiError(409, 'This saved Publication is unavailable.');

export function demoPublicationProposal(contentId: string, body: Record<string, unknown>): DemoPublicationProposal {
  try {
    if (Object.hasOwn(body, 'contentId')) throw Error();
    const { contentId: _id, ...proposal } = JSON.parse(canonicalDemoPublicationProposal({ contentId, ...body } as DemoPublicationProposal & { contentId: string }));
    return proposal;
  } catch { throw new ApiError(422, 'Review the exact saved Demo before publishing.'); }
}
async function operationLock(tx: TransactionSQL, actorId: string, operationId: string) {
  await tx`SELECT pg_advisory_xact_lock(hashtextextended(${`${actorId}:demo-publication:${operationId}`},0))`;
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
      throw new ApiError(403, 'Only Project Owners, Project Admins and Organization Admins can publish this Demo.');
    throw error;
  }
  const row = (await tx`SELECT c.id::text,c.project_id::text AS "projectId",c.organization_id::text AS "organizationId",
    c.generation,c.revision,d.generation AS "draftGeneration",d.revision AS "draftRevision",
    d.schema_version AS "schemaVersion",d.encoded_state AS state FROM contents c JOIN content_drafts d ON d.content_id=c.id
    WHERE c.id=${id} AND c.kind='demo' AND c.deleted_at IS NULL FOR UPDATE OF c,d`)[0] as Omit<Scope, 'canPublish'> | undefined;
  if (!row || row.schemaVersion !== 1 || row.generation !== row.draftGeneration || row.revision !== row.draftRevision)
    throw unavailableContent();
  return { ...row, canPublish: canManageProjectContent(project.role) };
}
function savedDemo(scope: Scope): DemoDraft {
  try {
    const draft = decodeDraft(new Uint8Array(scope.state));
    if (draft.kind !== 'demo') throw Error();
    return draft;
  } catch { throw unavailableContent(); }
}
async function prior(tx: TransactionSQL, actorId: string, operationId: string) {
  return (await tx`SELECT content_id::text AS "contentId",project_id::text AS "projectId",publication_id::text AS "publicationId",
    proposal_digest AS "proposalDigest" FROM demo_publication_operations WHERE actor_id=${actorId} AND operation_id=${operationId}::uuid`)[0] as OperationRow | undefined;
}
function match(saved: OperationRow | undefined, scope: Scope, digest?: string) {
  if (saved && !saved.contentId) throw new ApiError(410, 'This Publish operation is no longer available.');
  if (saved && (saved.contentId !== scope.id || saved.projectId !== scope.projectId || digest !== undefined && saved.proposalDigest !== digest))
    throw new ApiError(409, 'This operation has another Publish proposal. Check its exact outcome.');
}
/** Caller must authorize and lock the recorded Project/content before reading. */
export async function readStoredDemoPublication(tx: TransactionSQL, scope: { id: string; projectId: string }, publicationId: string): Promise<DemoPublicationDetail> {
  const row = (await tx`SELECT id::text,project_id::text AS "projectId",content_id::text AS "contentId",source_history_id::text AS "sourceHistoryId",
    source_generation AS "sourceGeneration",source_revision AS "sourceRevision",draft_digest AS "draftDigest",canonical_text AS "canonicalText",
    publisher_id::text AS "publisherId",publisher_name AS "publisherName",published_at AS "publishedAt",
    audit_event_id::text AS "auditEventId",
    chapter_count AS "chapterCount",screen_count AS "screenCount",overlay_count AS "overlayCount",media_count AS "mediaCount"
    FROM demo_publications WHERE id=${publicationId} AND content_id=${scope.id} AND project_id=${scope.projectId}`)[0] as PublicationRow | undefined;
  if (!row) throw unavailablePublication();
  try {
    const source = (await tx`SELECT encoded_state,generation,revision,schema_version FROM content_history
      WHERE id=${row.sourceHistoryId} AND content_id=${scope.id} AND project_id=${scope.projectId}`)[0];
    if (!source || source.schema_version !== 1 || source.generation !== row.sourceGeneration || source.revision !== row.sourceRevision)
      throw Error();
    const draft = decodeDraft(new Uint8Array(source.encoded_state));
    if (draft.kind !== 'demo' || JSON.stringify(draft) !== row.canonicalText || extensionDigest(row.canonicalText) !== row.draftDigest)
      throw Error();
    const readiness = demoPublicationReadiness(draft), counts = readiness.counts;
    if (!readiness.ready || row.chapterCount !== counts.chapterCount || row.screenCount !== counts.screenCount
      || row.overlayCount !== counts.overlayCount || row.mediaCount !== counts.mediaCount) throw Error();
    const claims: { assetId: string }[] = await tx`SELECT asset_id::text AS "assetId" FROM media_references
      WHERE reference_kind='publication' AND reference_id=${row.id} AND project_id=${scope.projectId} ORDER BY asset_id`;
    if (JSON.stringify(claims.map(claim => claim.assetId)) !== JSON.stringify(readiness.assetIds)) throw Error();
    const audit = (await tx`SELECT actor_id::text,operation,summary FROM audit_events
      WHERE id=${row.auditEventId} AND target_id=${scope.id} AND project_id=${scope.projectId}`)[0];
    if (!audit || audit.actor_id !== row.publisherId || audit.operation !== 'content.demo.published'
      || audit.summary.generation !== row.sourceGeneration || audit.summary.revision !== row.sourceRevision
      || audit.summary.chapterCount !== counts.chapterCount || audit.summary.screenCount !== counts.screenCount
      || audit.summary.overlayCount !== counts.overlayCount || audit.summary.mediaCount !== counts.mediaCount) throw Error();
    const metadata: DemoPublication = {
      id: row.id, contentId: row.contentId, projectId: row.projectId, kind: 'demo', title: draft.title, summary: draft.summary,
      publishedAt: row.publishedAt.toISOString(), publishedBy: { id: row.publisherId, name: row.publisherName },
      source: { generation: row.sourceGeneration, revision: row.sourceRevision, draftDigest: row.draftDigest },
      chapterCount: row.chapterCount, screenCount: row.screenCount, overlayCount: row.overlayCount, mediaCount: row.mediaCount,
    };
    // Validate the same strict metadata boundary used by confirmed client recovery.
    validateDemoPublicationOperation({ operationId: '00000000-0000-0000-0000-000000000000', publication: metadata });
    return { publication: metadata, draft };
  } catch { throw corruptPublication(); }
}
async function recoveredPublication(tx: TransactionSQL, scope: Scope, saved: OperationRow, actorId: string) {
  const publication = (await readStoredDemoPublication(tx, scope, saved.publicationId!)).publication;
  // A scoped FK alone cannot prove this actor's exact operation: corruption may
  // point at a peer's valid Publication or substitute a different source digest.
  if (publication.publishedBy.id !== actorId || saved.proposalDigest !==
    extensionDigest(canonicalDemoPublicationProposal({ contentId: scope.id, ...publication.source }))) throw corruptPublication();
  return publication;
}
async function storedDemoPublications(tx: TransactionSQL, scope: Scope) {
  const rows = await tx`SELECT id::text FROM demo_publications WHERE content_id=${scope.id} AND project_id=${scope.projectId}
    ORDER BY published_at DESC,id DESC`;
  const publications: DemoPublication[] = [];
  for (const row of rows) publications.push((await readStoredDemoPublication(tx, scope, row.id)).publication);
  return publications;
}
export async function reviewStoredDemoMedia(tx: TransactionSQL, storage: MediaStorage, scope: { id: string; projectId: string }, draft: DemoDraft) {
  const issues: DemoPublicationReviewIssue[] = [];
  const cache = new Map<string, Awaited<ReturnType<typeof verifiedLibraryScreenshot>> | null>();
  // The cover shares verification with reused content images, while naming its
  // own repair location in an authorized review.
  if (draft.cover) {
    const assetId = draft.cover.assetId;
    const claim = (await tx`SELECT asset_id FROM media_references WHERE asset_id=${assetId} AND project_id=${scope.projectId}
      AND reference_kind='draft' AND reference_id=${scope.id}`)[0];
    try {
      if (!claim) throw new ApiError(422, 'Demo cover image is unavailable.');
      cache.set(assetId, await verifiedLibraryScreenshot(tx, storage, scope.projectId, assetId));
    } catch (error) {
      if (!(error instanceof ApiError)) throw error;
      cache.set(assetId, null);
      issues.push({ code: 'media-unavailable', location: { field: 'cover' }, assetId });
    }
  }
  for (const chapter of draft.chapters) for (const screen of chapter.screens) {
    if ('cardKind' in screen) continue;
    const { assetId } = screen;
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
    if (!asset) issues.push({ code: 'media-unavailable', location: { field: 'image', chapterId: chapter.id, screenId: screen.id }, assetId });
    else if (asset.width !== screen.width || asset.height !== screen.height)
      issues.push({ code: 'image-dimensions-mismatch', location: { field: 'image', chapterId: chapter.id, screenId: screen.id }, assetId });
  }
  return issues;
}
function assertNotAborted(signal?: AbortSignal) {
  if (signal?.aborted) throw new ApiError(499, 'This Publication request was cancelled. Check its outcome before trying again.');
}
async function finalAuthority(tx: TransactionSQL, auth: Session, signal?: AbortSignal) {
  await assertCurrentSession(tx, auth);
  assertNotAborted(signal);
}
export async function reviewDemoPublication(db: SQL, storage: MediaStorage, auth: Session, id: string, signal?: AbortSignal): Promise<DemoPublicationReview> {
  assertNotAborted(signal);
  return authenticatedMutation(db, auth, async tx => {
    const scope = await authority(tx, auth, id, false), draft = savedDemo(scope);
    const source = { generation: scope.generation, revision: scope.revision, draftDigest: extensionDigest(JSON.stringify(draft)) };
    const readiness = demoPublicationReadiness(draft);
    const issues = [...readiness.issues, ...await reviewStoredDemoMedia(tx, storage, scope, draft)];
    const publications = await storedDemoPublications(tx, scope), latestPublication = publications[0] ?? null;
    await finalAuthority(tx, auth, signal);
    return { content: { id, projectId: scope.projectId, kind: 'demo', title: draft.title, generation: scope.generation, revision: scope.revision },
      draft, source, readiness: { ...readiness, issues, ready: issues.length === 0 }, canPublish: scope.canPublish,
      publications, latestPublication, changedSincePublication: latestPublication ? latestPublication.source.draftDigest !== source.draftDigest : null };
  });
}
export async function readDemoPublication(db: SQL, auth: Session, id: string, publicationId: string, signal?: AbortSignal) {
  assertNotAborted(signal);
  return authenticatedMutation(db, auth, async tx => {
    const scope = await authority(tx, auth, id, false), result = await readStoredDemoPublication(tx, scope, publicationId);
    await finalAuthority(tx, auth, signal);
    return result;
  });
}
export async function readDemoPublicationOperation(db: SQL, auth: Session, id: string, operationId: string, signal?: AbortSignal) {
  assertNotAborted(signal);
  return authenticatedMutation(db, auth, async tx => {
    await operationLock(tx, auth.user_id, operationId);
    const scope = await authority(tx, auth, id, false), saved = await prior(tx, auth.user_id, operationId);
    match(saved, scope);
    const operation = saved ? { operationId, publication: await recoveredPublication(tx, scope, saved, auth.user_id) } : null;
    await finalAuthority(tx, auth, signal);
    return { operation };
  });
}
export async function createDemoPublication(db: SQL, storage: MediaStorage, auth: Session, id: string,
  operationId: string, proposal: DemoPublicationProposal, signal?: AbortSignal): Promise<{ operation: DemoPublicationOperation }> {
  canonicalDemoPublicationProposal({ contentId: id, ...proposal });
  assertNotAborted(signal);
  return authenticatedMutation(db, auth, tx => createDemoPublicationForActor(tx, storage, {
    userId: auth.user_id, name: auth.name, assertCurrent: current => finalAuthority(current, auth, signal),
  }, id, operationId, proposal, (current, target) => authority(current, auth, target, true), signal));
}

/** Caller supplies verified actor authority; acquire the native operation lock before target/tenant locks. */
export async function createDemoPublicationForActor(
  tx: TransactionSQL, storage: MediaStorage,
  actor: { userId: string; name: string; assertCurrent(tx: TransactionSQL): Promise<void> },
  id: string, operationId: string, proposal: DemoPublicationProposal,
  authorize: (tx: TransactionSQL, id: string) => Promise<Scope>, signal?: AbortSignal,
): Promise<{ operation: DemoPublicationOperation }> {
  const proposalDigest = extensionDigest(canonicalDemoPublicationProposal({ contentId: id, ...proposal }));
  assertNotAborted(signal);
  await operationLock(tx, actor.userId, operationId);
  const scope = await authorize(tx, id), saved = await prior(tx, actor.userId, operationId);
  if (scope.id !== id || !scope.canPublish) throw new ApiError(403, 'Only Project Owners, Project Admins and Organization Admins can publish this Demo.');
  match(saved, scope, proposalDigest);
  if (saved) {
    const operation = { operationId, publication: await recoveredPublication(tx, scope, saved, actor.userId) };
    await actor.assertCurrent(tx);
    assertNotAborted(signal);
    return { operation };
  }
  assertNotAborted(signal);
  const draft = savedDemo(scope), canonical = JSON.stringify(draft);
  if (scope.generation !== proposal.generation || scope.revision !== proposal.revision || extensionDigest(canonical) !== proposal.draftDigest)
    throw new ApiError(409, 'This saved Demo changed. Review it again before publishing.');
  const readiness = demoPublicationReadiness(draft), issues = [...readiness.issues, ...await reviewStoredDemoMedia(tx, storage, scope, draft)];
  if (issues.length) throw new ApiError(422, 'Fix the Publication review issues before publishing.', undefined, { issues });
  const history = (await tx`SELECT id::text,encoded_state FROM content_history WHERE content_id=${id} AND project_id=${scope.projectId}
    AND generation=${scope.generation} AND revision=${scope.revision}`)[0];
  if (!history || JSON.stringify(decodeDraft(new Uint8Array(history.encoded_state))) !== canonical) throw unavailableContent();
  await actor.assertCurrent(tx);
  assertNotAborted(signal);
  const counts = readiness.counts;
  const audit = (await tx`INSERT INTO audit_events(actor_id,organization_id,project_id,target_id,operation,summary)
    VALUES(${actor.userId},${scope.organizationId},${scope.projectId},${id},'content.demo.published',
    ${JSON.stringify({ generation: scope.generation, revision: scope.revision, chapterCount: counts.chapterCount,
      screenCount: counts.screenCount, overlayCount: counts.overlayCount, mediaCount: counts.mediaCount })}::text::jsonb) RETURNING id::text`)[0];
  const created = (await tx`INSERT INTO demo_publications(project_id,content_id,source_history_id,source_generation,source_revision,
    draft_digest,canonical_text,publisher_id,publisher_name,audit_event_id,chapter_count,screen_count,overlay_count,media_count)
    VALUES(${scope.projectId},${id},${history.id},${scope.generation},${scope.revision},${proposal.draftDigest},${canonical},
    ${actor.userId},${actor.name},${audit.id},${counts.chapterCount},${counts.screenCount},${counts.overlayCount},${counts.mediaCount}) RETURNING id::text`)[0];
  for (const assetId of readiness.assetIds) await protectMediaReference(tx, scope.projectId, assetId, 'publication', created.id);
  await tx`INSERT INTO demo_publication_operations(actor_id,operation_id,project_id,content_id,publication_id,proposal_digest)
    VALUES(${actor.userId},${operationId}::uuid,${scope.projectId},${id},${created.id},${proposalDigest})`;
  await tx`UPDATE projects SET revision=revision+1,updated_at=clock_timestamp() WHERE id=${scope.projectId}`;
  const operation = { operationId, publication: (await readStoredDemoPublication(tx, scope, created.id)).publication };
  await actor.assertCurrent(tx);
  assertNotAborted(signal);
  return { operation };
}
