import type { SQL, TransactionSQL } from 'bun';
import { isDeepStrictEqual } from 'node:util';
import {
  CONTENT_RECOVERY_DAYS, validateContentDeleteProposal, validateContentRestoreProposal,
  validateContentLifecycleReceipt, type ContentDeleteProposal, type ContentRestoreProposal,
  validateContentLifecycleResult, type ContentLifecycleResult,
  type ContentLifecycleKind, type ContentLifecycleReview, type ContentLifecycleReceipt,
} from '@ossie/shared';
import { ApiError, assertCurrentSession, authenticatedMutation, type Session } from './core';
import { extensionDigest } from './extension-protocol';
import { contentLifecycleAuditSummary, contentLifecycleProposalDigest } from './content-lifecycle-records';
import { lockedContentLifecycle, readContentLifecycleRecord, verifyContentLifecyclePredecessor } from './content-lifecycle-review';

type Action = 'delete' | 'restore';
type Proposal = ContentDeleteProposal | ContentRestoreProposal;
type OwnerCheck = () => Promise<void>;
export type { ContentLifecycleResult } from '@ossie/shared';
const conflict = (review?: ContentLifecycleReview) => new ApiError(409,
  'This Content changed. Review its current state before continuing.', undefined, review ? { review } : undefined);
function result(operation: ContentLifecycleReceipt | null, review: ContentLifecycleReview): ContentLifecycleResult {
  const validated = validateContentLifecycleResult({ operation, review });
  if (!validated) throw conflict();
  return validated;
}
function requestCurrent(signal?: AbortSignal) {
  if (signal?.aborted) throw new ApiError(408, 'The Content lifecycle request was interrupted.');
}
async function admission(tx: TransactionSQL, auth: Session, operationId: string, signal?: AbortSignal) {
  requestCurrent(signal);
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(operationId))
    throw new ApiError(404, 'This Content operation is unavailable.');
  if ((await tx`SELECT kind FROM sessions WHERE id=${auth.id}`)[0]?.kind !== 'portal')
    throw new ApiError(401, 'Sign in to continue.');
  // Both actions share actor/UUID serialization, so one identity cannot be reused
  // for a different action or target across sessions.
  await tx`SELECT pg_advisory_xact_lock(hashtextextended(${`${auth.user_id}:content-lifecycle:${operationId}`},0))`;
  await assertCurrentSession(tx, auth);
  requestCurrent(signal);
  const row = (await tx`SELECT actor_id::text,operation_id::text,project_id::text,content_id::text,kind,action,
    proposal_digest,receipt_text,receipt_digest,audit_event_id::text FROM content_lifecycle_operations
    WHERE actor_id=${auth.user_id} AND operation_id=${operationId}::uuid`)[0];
  if (row?.content_id === null) {
    const privateFields = ['project_id', 'content_id', 'kind', 'action', 'proposal_digest',
      'receipt_text', 'receipt_digest', 'audit_event_id'];
    if (!privateFields.every(key => row[key] === null)) throw conflict();
    // The actor's stripped identity discloses no purged Project or Content facts.
    throw new ApiError(410, 'This Content operation is no longer available.');
  }
  return row;
}
async function prior(tx: TransactionSQL, auth: Session, operationId: string,
  action: Action, review: ContentLifecycleReview, row: Record<string, unknown> | undefined, digest?: string) {
  if (!row) return null;
  if (digest !== undefined && row.proposal_digest !== digest) throw conflict(review);
  const { content } = review;
  const scope = {
    actorId: auth.user_id, operationId, action, contentId: content.id,
    projectId: content.projectId, organizationId: content.organizationId, kind: content.kind,
  };
  const record = await readContentLifecycleRecord(tx, String(row.audit_event_id), scope, digest);
  await verifyContentLifecyclePredecessor(tx, record, scope);
  return record.receipt;
}
async function finalGuard(tx: TransactionSQL, auth: Session, checkOwner: OwnerCheck, signal?: AbortSignal) {
  await checkOwner();
  await assertCurrentSession(tx, auth);
  requestCurrent(signal);
}

/** Exact GET recovery returns a historical outcome plus separately authorized current metadata. */
export function readContentLifecycleOperation(db: SQL, auth: Session, contentId: string,
  kind: ContentLifecycleKind, operationId: string, action: Action, checkOwner: OwnerCheck, signal?: AbortSignal) {
  return authenticatedMutation(db, auth, async tx => {
    const row = await admission(tx, auth, operationId, signal);
    const { review } = await lockedContentLifecycle(tx, auth, contentId, kind, signal);
    const operation = await prior(tx, auth, operationId, action, review, row);
    await finalGuard(tx, auth, checkOwner, signal);
    return result(operation, review);
  });
}

/** The caller reserves the collaboration room before this transaction acquires tenant locks. */
export function commitContentLifecycle(db: SQL, auth: Session, contentId: string,
  operationId: string, action: Action, value: unknown, checkOwner: OwnerCheck, signal?: AbortSignal) {
  const proposal: Proposal | null = action === 'delete' ? validateContentDeleteProposal(value)
    : action === 'restore' ? validateContentRestoreProposal(value) : null;
  if (!proposal) throw new ApiError(422, 'Review the current Content before continuing.');
  const proposalDigest = contentLifecycleProposalDigest(contentId, action, proposal);
  return authenticatedMutation(db, auth, async tx => {
    const row = await admission(tx, auth, operationId, signal);
    const before = await lockedContentLifecycle(tx, auth, contentId, proposal.kind, signal);
    const recovered = await prior(tx, auth, operationId, action, before.review, row, proposalDigest);
    if (recovered) {
      await finalGuard(tx, auth, checkOwner, signal);
      return result(recovered, before.review);
    }
    const { content } = before.review;
    if (content.generation !== proposal.expectedGeneration || content.revision !== proposal.expectedRevision
      || content.lifecycleRevision !== proposal.expectedLifecycleRevision || content.lifecycleRevision >= 1000000000)
      throw conflict(before.review);
    if (action === 'delete') {
      const deletion = proposal as ContentDeleteProposal;
      if (content.deletedAt !== null) throw conflict(before.review);
      if (deletion.confirmationTitle !== content.title)
        throw new ApiError(422, 'Type the current Content title exactly to confirm deletion.',
          { confirmationTitle: 'The title does not match.' });
      if (!isDeepStrictEqual(deletion.dependencies, before.review.dependencies)) throw conflict(before.review);
    } else if (content.deletedAt === null || !before.review.canRestore) throw conflict(before.review);
    await finalGuard(tx, auth, checkOwner, signal);
    // One database-clock snapshot binds reviewed expiry counts, logical deletion
    // time and the immutable receipt. Lock waits never extend its recovery window.
    const deletedAt = action === 'delete' ? before.review.asOf : null;
    const recoveryDeadline = deletedAt
      ? new Date(Date.parse(deletedAt) + CONTENT_RECOVERY_DAYS * 86400000).toISOString() : null;
    const receipt = validateContentLifecycleReceipt({ operationId, actorId: auth.user_id, action,
      review: { ...before.review, content: { ...content, lifecycleRevision: content.lifecycleRevision + 1,
        deletedAt, recoveryDeadline }, canRestore: action === 'delete' } });
    if (!receipt) throw conflict(before.review);
    const text = JSON.stringify(receipt), receiptDigest = extensionDigest(text);
    const summary = contentLifecycleAuditSummary(receipt, proposalDigest, receiptDigest, before.lifecycleAuditId);
    const event = (await tx`INSERT INTO audit_events(actor_id,organization_id,project_id,target_id,operation,summary)
      VALUES(${auth.user_id},${content.organizationId},${content.projectId},${contentId},
      ${`content.${content.kind}.${action === 'delete' ? 'deleted' : 'restored'}`},${JSON.stringify(summary)}::text::jsonb)
      RETURNING id::text`)[0];
    const changed = await tx`UPDATE contents SET lifecycle_revision=lifecycle_revision+1,lifecycle_audit_id=${event.id},
      deleted_at=${deletedAt}::timestamptz,recovery_deadline=${recoveryDeadline}::timestamptz
      WHERE id=${contentId} AND generation=${proposal.expectedGeneration} AND revision=${proposal.expectedRevision}
      AND lifecycle_revision=${proposal.expectedLifecycleRevision}
      AND ((${action}='delete' AND deleted_at IS NULL) OR
        (${action}='restore' AND deleted_at IS NOT NULL AND recovery_deadline>clock_timestamp())) RETURNING id`;
    if (!changed[0]) throw conflict(before.review);
    await tx`INSERT INTO content_lifecycle_operations(actor_id,operation_id,project_id,content_id,kind,action,
      proposal_digest,receipt_text,receipt_digest,audit_event_id)
      VALUES(${auth.user_id},${operationId}::uuid,${content.projectId},${contentId},${content.kind},${action},
      ${proposalDigest},${text},${receiptDigest},${event.id})`;
    await tx`UPDATE projects SET revision=revision+1,updated_at=clock_timestamp() WHERE id=${content.projectId}`;
    const current = await lockedContentLifecycle(tx, auth, contentId, content.kind, signal);
    await finalGuard(tx, auth, checkOwner, signal);
    return result(receipt, current.review);
  });
}
