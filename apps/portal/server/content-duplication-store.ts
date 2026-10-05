import type { SQL, TransactionSQL } from 'bun';
import { buildDuplicateDraft, DraftValidationError } from '@ossie/shared';
import { ApiError, assertCurrentSession, authenticatedMutation, type Session } from './core';
import { contentAccess, createContent } from './content-store';
import { lockedDraft } from './collaboration-store';
import { projectAccess } from './projects';
import { duplicateMedia, duplicateSource } from './content-duplication-source';
import { contentDuplicateProposal, contentDuplicateProposalDigest, type ContentDuplicateProposal } from './content-duplication-validation';
import { extensionDigest } from './extension-protocol';
import { verifiedLibraryScreenshot } from './document-screenshot';
import type { MediaStorage } from './media-storage';
import { contentOperation } from './content-validation';

const stale = () => new ApiError(409, 'This saved Draft changed. Review it again before duplicating.');
const gone = () => new ApiError(410, 'This duplication operation is no longer available.');
function notAborted(signal?: AbortSignal) {
  if (signal?.aborted) throw new ApiError(408, 'The duplication request was interrupted. Check its saved outcome.');
}
async function operationLock(tx: TransactionSQL, auth: Session, operationId: string) {
  if ((await tx`SELECT kind FROM sessions WHERE id=${auth.id}`)[0]?.kind !== 'portal') throw new ApiError(401, 'Sign in to continue.');
  await tx`SELECT pg_advisory_xact_lock(hashtextextended(${`${auth.user_id}:content-duplicate:${operationId}`},0))`;
  await assertCurrentSession(tx, auth);
}
type SavedRow = { projectId: string | null; contentId: string | null; proposalDigest: string | null; receiptText: string | null; receiptDigest: string | null };
async function prior(tx: TransactionSQL, auth: Session, operationId: string): Promise<SavedRow | undefined> {
  return (await tx`SELECT project_id::text AS "projectId",content_id::text AS "contentId",proposal_digest AS "proposalDigest",
    receipt_text AS "receiptText",receipt_digest AS "receiptDigest" FROM content_duplicate_operations
    WHERE actor_id=${auth.user_id} AND operation_id=${operationId}::uuid`)[0] as SavedRow | undefined;
}
export type ContentDuplicateReceipt = { operationId: string; projectId: string;
  source: { id: string; kind: 'document' | 'demo'; title: string; generation: number; revision: number; digest: string };
  copy: { id: string; kind: 'document' | 'demo'; title: string; generation: 1; revision: 1 };
  historyId: string; auditEventId: string; createdAt: string };
async function savedReceipt(tx: TransactionSQL, auth: Session, projectId: string, operationId: string, row: SavedRow) {
  if (!row.contentId || !row.projectId) throw gone();
  if (row.projectId !== projectId) throw new ApiError(404, 'This duplication operation is unavailable.');
  // Receipt recovery depends on accessible copied content, never on the current
  // source revision or source readability after a later deletion/restoration.
  await contentAccess(tx, auth, row.contentId);
  if (!row.receiptText || extensionDigest(row.receiptText) !== row.receiptDigest) throw new ApiError(503, 'The saved duplication outcome is unavailable.');
  let receipt: ContentDuplicateReceipt;
  try { receipt = JSON.parse(row.receiptText); } catch { throw new ApiError(503, 'The saved duplication outcome is unavailable.'); }
  if (receipt.operationId !== operationId || receipt.projectId !== projectId || receipt.copy?.id !== row.contentId)
    throw new ApiError(503, 'The saved duplication outcome is unavailable.');
  return receipt;
}
export async function reviewContentDuplicate(db: SQL, auth: Session, sourceContentId: string, generation: number,
  loadedRevision: number | null, assertOwner: () => Promise<void>, signal?: AbortSignal) {
  return authenticatedMutation(db, auth, async tx => {
    notAborted(signal);
    const source = await lockedDraft(tx, auth, sourceContentId, generation);
    if (loadedRevision !== null && loadedRevision !== source.revision) throw stale();
    const { review } = duplicateSource(source, sourceContentId);
    await assertOwner(); await assertCurrentSession(tx, auth); notAborted(signal);
    return { review };
  });
}
export async function readContentDuplicateOperation(db: SQL, auth: Session, projectId: string, operationId: string,
  assertOwner: () => Promise<void>, signal?: AbortSignal) {
  operationId = contentOperation(operationId).toLowerCase();
  return authenticatedMutation(db, auth, async tx => {
    notAborted(signal); await operationLock(tx, auth, operationId);
    await projectAccess(tx, auth, projectId);
    const row = await prior(tx, auth, operationId);
    const operation = row ? await savedReceipt(tx, auth, projectId, operationId, row) : null;
    await assertOwner(); await assertCurrentSession(tx, auth); notAborted(signal);
    return { operation };
  });
}
export async function commitContentDuplicate(db: SQL, auth: Session, projectId: string, operationId: string,
  value: ContentDuplicateProposal, loadedRevision: number | null, assertOwner: () => Promise<void>, storage: MediaStorage | undefined, signal?: AbortSignal) {
  operationId = contentOperation(operationId).toLowerCase();
  const proposal = contentDuplicateProposal(value), proposalDigest = contentDuplicateProposalDigest(projectId, proposal);
  return authenticatedMutation(db, auth, async tx => {
    notAborted(signal); await operationLock(tx, auth, operationId);
    const project = await projectAccess(tx, auth, projectId), previous = await prior(tx, auth, operationId);
    if (previous) {
      const operation = await savedReceipt(tx, auth, projectId, operationId, previous);
      if (previous.proposalDigest !== proposalDigest) throw new ApiError(409, 'This operation already has a different proposal. Check its saved outcome.');
      await assertOwner(); await assertCurrentSession(tx, auth); notAborted(signal);
      return { operation, recovered: true };
    }
    // Reject foreign source scope before lockedDraft can acquire another
    // Organization/Project lock in the opposite order to this Project.
    const scope = (await tx`SELECT project_id::text FROM contents WHERE id=${proposal.sourceContentId}`)[0];
    if (scope?.project_id !== projectId) throw stale();
    const source = await lockedDraft(tx, auth, proposal.sourceContentId, proposal.generation);
    const { review } = duplicateSource(source, proposal.sourceContentId);
    if (source.project_id !== projectId || review.kind !== proposal.kind || review.revision !== proposal.revision
      || review.sourceTitle !== proposal.sourceTitle || review.sourceDigest !== proposal.sourceDigest
      || (loadedRevision !== null && loadedRevision !== source.revision)) throw stale();
    let bootstrap;
    try { bootstrap = buildDuplicateDraft(new Uint8Array(source.encoded_state), proposal.title); }
    catch (error) { if (error instanceof DraftValidationError) throw new ApiError(422, 'This copy exceeds a Draft limit or its saved source is invalid.'); throw error; }
    const originals = duplicateMedia(bootstrap.canonical);
    if (originals.length && !storage) throw new ApiError(503, 'Original media verification is temporarily unavailable.');
    for (const original of originals) {
      const asset = await verifiedLibraryScreenshot(tx, storage!, projectId, original.id);
      if ((original.gif && asset.mimeType !== 'image/gif') || original.dimensions.some(size => size.width !== asset.width || size.height !== asset.height))
        throw new ApiError(409, 'A copied original no longer matches its saved media. Repair the source before duplicating.');
    }
    const created = await createContent(tx, auth, project, bootstrap,
      { type: 'duplicate', contentId: proposal.sourceContentId, generation: proposal.generation, revision: proposal.revision }, originals.map(asset => asset.id));
    const operation: ContentDuplicateReceipt = { operationId, projectId,
      source: { id: proposal.sourceContentId, kind: proposal.kind, title: proposal.sourceTitle, generation: proposal.generation, revision: proposal.revision, digest: proposal.sourceDigest },
      copy: { id: created.content.id as string, kind: proposal.kind, title: proposal.title, generation: 1, revision: 1 },
      historyId: created.historyId, auditEventId: created.auditEventId, createdAt: (created.content.createdAt as Date).toISOString() };
    const receiptText = JSON.stringify(operation), receiptDigest = extensionDigest(receiptText);
    await tx`INSERT INTO content_duplicate_operations(actor_id,operation_id,project_id,source_content_id,content_id,kind,
      source_generation,source_revision,source_digest,source_title,title,proposal_digest,history_id,audit_event_id,receipt_text,receipt_digest)
      VALUES(${auth.user_id},${operationId}::uuid,${projectId},${proposal.sourceContentId},${operation.copy.id},${proposal.kind},
      ${proposal.generation},${proposal.revision},${proposal.sourceDigest},${proposal.sourceTitle},${proposal.title},${proposalDigest},
      ${operation.historyId},${operation.auditEventId},${receiptText},${receiptDigest})`;
    await assertOwner(); await assertCurrentSession(tx, auth); notAborted(signal);
    return { operation, recovered: false };
  });
}
