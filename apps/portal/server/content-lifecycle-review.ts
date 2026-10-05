import type { SQL, TransactionSQL } from 'bun';
import {
  validateContentLifecycleReview, type ContentLifecycleReview, type ContentLifecycleKind, type ContentLifecycleReceipt,
} from '@ossie/shared';
import { ApiError, assertCurrentSession, authenticatedMutation, type Session } from './core';
import { projectAccess } from './projects';
import { draftIdPattern, unavailableContent } from './content-validation';
import { validateContentLifecycleRecord, validateContentLifecyclePredecessor } from './content-lifecycle-records';

// This management read verifies lifecycle metadata, not native Draft bytes or media files.
type ContentRow = {
  id: string; organizationId: string; projectId: string; kind: ContentLifecycleKind; title: string;
  generation: number; revision: number; lifecycleRevision: number; deletedAt: Date | null;
  recoveryDeadline: Date | null; lifecycleAuditId: string | null;
  draftProjectId: string; draftGeneration: number; draftRevision: number; schemaVersion: number;
};
function assertNotAborted(signal?: AbortSignal) {
  if (signal?.aborted) throw new ApiError(408, 'The Content lifecycle request was interrupted.');
}
async function currentAuthority(tx: TransactionSQL, auth: Session, signal?: AbortSignal) {
  await assertCurrentSession(tx, auth);
  assertNotAborted(signal);
}
function timestamp(value: Date | null): string | null {
  if (value === null) return null;
  if (!(value instanceof Date) || !Number.isFinite(value.getTime())) throw unavailableContent();
  return value.toISOString();
}

async function dependencies(tx: TransactionSQL, row: ContentRow, asOf: string) {
  // Only these fixed identifiers enter SQL; caller-provided kind cannot become an identifier.
  const links = row.kind === 'document' ? 'document_links' : 'demo_links';
  const publications = row.kind === 'document' ? 'document_publications' : 'demo_publications';
  return (await tx.unsafe(`SELECT
    (SELECT count(*)::float8 FROM ${links} WHERE project_id=$1::ulid AND content_id=$2::ulid) AS links,
    (SELECT count(*)::float8 FROM ${links} WHERE project_id=$1::ulid AND content_id=$2::ulid
      AND revoked_at IS NULL AND (expires_at IS NULL OR expires_at>$3::timestamptz)) AS "activeLinks",
    (SELECT count(*)::float8 FROM ${links} WHERE project_id=$1::ulid AND content_id=$2::ulid
      AND revoked_at IS NULL AND expires_at<=$3::timestamptz) AS "expiredLinks",
    (SELECT count(*)::float8 FROM ${links} WHERE project_id=$1::ulid AND content_id=$2::ulid
      AND revoked_at IS NOT NULL) AS "revokedLinks",
    (SELECT count(*)::float8 FROM ${publications} WHERE project_id=$1::ulid AND content_id=$2::ulid) AS publications,
    (SELECT count(*)::float8 FROM content_history WHERE project_id=$1::ulid AND content_id=$2::ulid) AS "historyVersions",
    (SELECT count(DISTINCT r.asset_id)::float8 FROM media_references r WHERE r.project_id=$1::ulid AND (
      (r.reference_kind='draft' AND r.reference_id=$2::ulid) OR
      (r.reference_kind='history' AND EXISTS(SELECT 1 FROM content_history h WHERE h.project_id=$1::ulid
        AND h.content_id=$2::ulid AND h.id=r.reference_id)) OR
      (r.reference_kind='publication' AND EXISTS(SELECT 1 FROM ${publications} p WHERE p.project_id=$1::ulid
        AND p.content_id=$2::ulid AND p.id=r.reference_id)))) AS "referencedMedia"`, [row.projectId, row.id, asOf]))[0];
}

export type ContentLifecycleRecordScope = {
  contentId: string; projectId: string; organizationId: string; kind: ContentLifecycleKind;
  actorId?: string; operationId?: string; action?: 'delete' | 'restore';
};
/** Read one sealed transition and its Audit. Current authority and chain checks belong to the caller. */
export async function readContentLifecycleRecord(
  tx: TransactionSQL, auditId: string, scope: ContentLifecycleRecordScope, proposalDigest?: string,
): Promise<{ receipt: ContentLifecycleReceipt; row: Record<string, unknown>; audit: Record<string, unknown> }> {
  if (!draftIdPattern.test(auditId)) throw unavailableContent();
  const rows = await tx`SELECT actor_id::text,operation_id::text,project_id::text,content_id::text,kind,action,
    proposal_digest,receipt_text,receipt_digest,audit_event_id::text
    FROM content_lifecycle_operations WHERE audit_event_id=${auditId}`;
  if (rows.length !== 1) throw unavailableContent();
  const row = rows[0] as Record<string, unknown>;
  const audit = (await tx`SELECT id::text,actor_id::text,organization_id::text,project_id::text,target_id::text,operation,summary
    FROM audit_events WHERE id=${auditId}`)[0] as Record<string, unknown> | undefined;
  if (!audit) throw unavailableContent();
  const receipt = validateContentLifecycleRecord(row, audit, scope, proposalDigest);
  return { receipt, row, audit };
}
/** Inspect one predecessor for both current-state reads and historical operation recovery. */
export async function verifyContentLifecyclePredecessor(tx: TransactionSQL,
  saved: { receipt: ContentLifecycleReceipt; audit: Record<string, unknown> }, scope: ContentLifecycleRecordScope) {
  const previousAuditId = (saved.audit.summary as { previousLifecycleAuditId: string | null }).previousLifecycleAuditId;
  const previous = previousAuditId === null ? null : await readContentLifecycleRecord(tx, previousAuditId, {
    contentId: scope.contentId, projectId: scope.projectId, organizationId: scope.organizationId, kind: scope.kind,
  });
  validateContentLifecyclePredecessor(saved.receipt, previous?.receipt ?? null);
}
async function verifyManagedState(tx: TransactionSQL, row: ContentRow) {
  if (!Number.isSafeInteger(row.lifecycleRevision) || row.lifecycleRevision < 2 || row.lifecycleRevision > 1000000000
    || row.lifecycleAuditId === null) throw unavailableContent();
  const scope = { contentId: row.id, projectId: row.projectId, organizationId: row.organizationId, kind: row.kind };
  const saved = await readContentLifecycleRecord(tx, row.lifecycleAuditId, scope);
  const content = saved.receipt.review.content;
  if (content.lifecycleRevision !== row.lifecycleRevision || content.deletedAt !== timestamp(row.deletedAt)
    || content.recoveryDeadline !== timestamp(row.recoveryDeadline)) throw unavailableContent();
  // Active authoring may advance after Restore. Deleted Content must retain the exact reviewed source fences/title.
  if (row.deletedAt !== null && (content.generation !== row.generation || content.revision !== row.revision
    || content.title !== row.title)) throw unavailableContent();
  if (row.deletedAt === null && (row.generation < content.generation || row.revision < content.revision
    || (row.generation === content.generation && row.revision === content.revision && row.title !== content.title)))
    throw unavailableContent();
  await verifyContentLifecyclePredecessor(tx, saved, scope);
}

export async function lockedContentLifecycle(
  tx: TransactionSQL, auth: Session, contentId: string, kind: ContentLifecycleKind, signal?: AbortSignal,
): Promise<{ review: ContentLifecycleReview; lifecycleAuditId: string | null }> {
  assertNotAborted(signal);
  if (!draftIdPattern.test(contentId) || (kind !== 'document' && kind !== 'demo')) throw unavailableContent();
  await currentAuthority(tx, auth, signal);
  if ((await tx`SELECT kind FROM sessions WHERE id=${auth.id}`)[0]?.kind !== 'portal')
    throw new ApiError(401, 'Sign in to continue.');
  const scope = (await tx`SELECT project_id::text FROM contents WHERE id=${contentId}`)[0];
  if (!scope) throw unavailableContent();
  let project;
  try { project = await projectAccess(tx, auth, scope.project_id, true, false); }
  catch (error) {
    if (error instanceof ApiError && (error.status === 403 || error.status === 404)) throw unavailableContent();
    throw error;
  }
  await currentAuthority(tx, auth, signal);
  const row = (await tx`SELECT c.id::text,c.organization_id::text AS "organizationId",c.project_id::text AS "projectId",
    c.kind,c.title,c.generation,c.revision,c.lifecycle_revision AS "lifecycleRevision",c.deleted_at AS "deletedAt",
    c.recovery_deadline AS "recoveryDeadline",c.lifecycle_audit_id::text AS "lifecycleAuditId",
    d.project_id::text AS "draftProjectId",d.generation AS "draftGeneration",d.revision AS "draftRevision",d.schema_version AS "schemaVersion"
    FROM contents c JOIN content_drafts d ON d.content_id=c.id WHERE c.id=${contentId} FOR UPDATE OF c,d`)[0] as ContentRow | undefined;
  await currentAuthority(tx, auth, signal);
  if (!row || row.id !== contentId || row.projectId !== project.id || row.organizationId !== project.organizationId
    || row.kind !== kind || row.draftProjectId !== row.projectId || row.schemaVersion !== 1
    || row.generation !== row.draftGeneration || row.revision !== row.draftRevision) throw unavailableContent();
  if (row.lifecycleRevision === 1) {
    // An old unaudited deletion marker never acquires invented Restore rights.
    if (row.deletedAt !== null || row.recoveryDeadline !== null || row.lifecycleAuditId !== null) throw unavailableContent();
  } else {
    await verifyManagedState(tx, row);
    await currentAuthority(tx, auth, signal);
  }
  const asOf = timestamp((await tx`SELECT date_trunc('milliseconds',clock_timestamp()) AS "asOf"`)[0].asOf)!;
  const deletedAt = timestamp(row.deletedAt), recoveryDeadline = timestamp(row.recoveryDeadline);
  const review = validateContentLifecycleReview({
    content: { id: row.id, organizationId: row.organizationId, projectId: row.projectId, kind: row.kind, title: row.title,
      generation: row.generation, revision: row.revision, lifecycleRevision: row.lifecycleRevision, deletedAt, recoveryDeadline },
    asOf, canRestore: recoveryDeadline !== null && Date.parse(recoveryDeadline) > Date.parse(asOf),
    dependencies: await dependencies(tx, row, asOf),
  });
  if (!review) throw unavailableContent();
  await currentAuthority(tx, auth, signal);
  return { review, lifecycleAuditId: row.lifecycleAuditId };
}

export async function reviewContentLifecycle(
  db: SQL, auth: Session, contentId: string, kind: ContentLifecycleKind,
  checkOwner?: () => Promise<void>, signal?: AbortSignal,
): Promise<ContentLifecycleReview> {
  assertNotAborted(signal);
  return authenticatedMutation(db, auth, async tx => {
    const { review } = await lockedContentLifecycle(tx, auth, contentId, kind, signal);
    await checkOwner?.();
    await currentAuthority(tx, auth, signal);
    return review;
  });
}
