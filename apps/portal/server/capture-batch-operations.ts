import type { SQL, TransactionSQL } from 'bun';
import * as Y from 'yjs';
import { canonicalCaptureBatchProposal, validateCaptureBatchSource, prepareCaptureBatchInverse, DocumentMoveConflict,
  type CaptureBatchProposal, type CaptureBatchOperation, type CaptureBatchSource } from '@ossie/shared';
import { ApiError, authenticatedMutation, assertCurrentSession, type Session } from './core';
import { contentAccess, contentOperationLock } from './content-store';
import { contentOperation, requiredDraftId } from './content-validation';
import { moveGeneration } from './document-moves';
import { collaborationScratch, lockedDraft, persistCollaborationDraft, type LockedCollaborationDraft } from './collaboration-store';
import { verifiedLibraryScreenshot } from './document-screenshot';
import type { MediaStorage } from './media-storage';
import { extensionDigest } from './extension-protocol';
import { assertCaptureBatchPeers, captureBatchConflict } from './capture-batch-guards';

type Row = { operationId: string; contentId: string | null; generation: number; action: 'remove' | 'restore';
  sourceOperationId: string; expectedOperationId: string; revision: number; proposalDigest: string };
export function captureBatchProposal(contentId: string, body: unknown): CaptureBatchProposal {
  try {
    if (!body || typeof body !== 'object' || Object.hasOwn(body, 'contentId')) throw Error();
    const { contentId: _id, ...proposal } = JSON.parse(canonicalCaptureBatchProposal({ contentId, ...body }));
    return proposal;
  } catch { throw new ApiError(422, 'Submit the exact supported capture batch action fields.'); }
}
async function lock(tx: TransactionSQL, actor: string, operationId: string) {
  await tx`SELECT pg_advisory_xact_lock(hashtextextended(${`${actor}:capture-batch:${operationId}`},0))`;
}
async function authority(tx: TransactionSQL, auth: Session, id: string) {
  await contentAccess(tx, auth, id);
  const saved = (await tx`SELECT generation FROM contents WHERE id=${id}`)[0];
  return lockedDraft(tx, auth, id, saved.generation);
}
async function prior(tx: TransactionSQL, actor: string, operationId: string): Promise<Row | undefined> {
  return (await tx`SELECT operation_id AS "operationId",content_id::text AS "contentId",generation,action,
    source_operation_id AS "sourceOperationId",expected_operation_id AS "expectedOperationId",revision,proposal_digest AS "proposalDigest"
    FROM capture_batch_operations WHERE actor_id=${actor} AND operation_id=${operationId}`)[0];
}
function match(saved: Row | undefined, id: string, generation: number, digest?: string) {
  if (saved && !saved.contentId) throw new ApiError(410, 'This capture batch action is no longer available.');
  if (saved && (saved.contentId !== id || saved.generation !== generation || digest !== undefined && saved.proposalDigest !== digest))
    throw new ApiError(409, 'This operation has another capture batch proposal. Check its exact outcome.');
}
function receipt(saved: Row): CaptureBatchOperation {
  const { operationId, generation, action, sourceOperationId, expectedOperationId, revision } = saved;
  return { operationId, generation, action, sourceOperationId, expectedOperationId, revision };
}
function current(row: LockedCollaborationDraft, id: string) {
  const draft = collaborationScratch(new Uint8Array(row.encoded_state)).draft;
  return { content: { id, projectId: row.project_id, kind: row.kind, title: draft.title, generation: row.generation, revision: row.revision },
    draft, stateBase64: Buffer.from(row.encoded_state).toString('base64') };
}
async function original(tx: TransactionSQL, auth: Session, id: string, proposal: CaptureBatchProposal): Promise<CaptureBatchSource | null> {
  const saved = (await tx`SELECT content_id::text,session_id::text,batch_source FROM capture_finish_operations
    WHERE actor_id=${auth.user_id} AND operation_id=${proposal.sourceOperationId}`)[0];
  if (saved && !saved.content_id) throw new ApiError(410, 'This capture batch is no longer available.');
  if (!saved) return null;
  if (saved.content_id !== id) throw captureBatchConflict();
  // New-Draft and older Finish receipts have no existing-Draft batch eligibility.
  if (!saved.batch_source) return null;
  let batch;
  try { batch = validateCaptureBatchSource(saved.batch_source); }
  catch { throw new ApiError(503, 'The retained capture batch could not be confirmed.'); }
  if (batch.actorId !== auth.user_id || batch.contentId !== id || batch.captureSessionId !== saved.session_id
    || batch.operationId !== proposal.sourceOperationId || batch.generation !== proposal.generation) throw captureBatchConflict();
  return batch;
}
async function finish(tx: TransactionSQL, auth: Session, assertOwner: () => Promise<void>) {
  await assertOwner(); await assertCurrentSession(tx, auth);
}
export async function readCaptureBatchOperation(db: SQL, auth: Session, id: string, generation: number,
  rawOperationId: string, assertOwner: () => Promise<void>) {
  const operationId = contentOperation(rawOperationId);
  return authenticatedMutation(db, auth, async tx => {
    await lock(tx, auth.user_id, operationId);
    const row = await authority(tx, auth, id), saved = await prior(tx, auth.user_id, operationId);
    match(saved, id, generation);
    if (!saved && row.generation !== generation) throw captureBatchConflict();
    await finish(tx, auth, assertOwner);
    return { operation: saved ? receipt(saved) : null, ...current(row, id) };
  });
}
/** Private eligibility read; only the original actor can retrieve this batch. */
export async function readCaptureBatchSource(db: SQL, auth: Session, id: string, rawGeneration: number,
  rawOperationId: string, assertOwner: () => Promise<void>) {
  requiredDraftId(id);
  const operationId = contentOperation(rawOperationId), generation = moveGeneration(rawGeneration);
  return authenticatedMutation(db, auth, async tx => {
    // Serialize with original Finish, including exact retries, before tenant locks.
    await contentOperationLock(tx, auth.user_id, operationId, 'finish');
    const row = await authority(tx, auth, id);
    if (row.generation !== generation) throw captureBatchConflict();
    const batchSource = await original(tx, auth, id, { generation, sourceOperationId: operationId,
      expectedOperationId: operationId, action: 'remove' });
    if (batchSource && (batchSource.kind !== row.kind || batchSource.revision > row.revision))
      throw new ApiError(503, 'The retained capture batch could not be confirmed.');
    await finish(tx, auth, assertOwner);
    return { batchSource, ...current(row, id) };
  });
}
/** Caller reserves the original room tail; durable commit precedes live fanout. */
export async function commitCaptureBatchOperation(db: SQL, storage: MediaStorage, auth: Session, id: string,
  rawOperationId: string, rawProposal: CaptureBatchProposal, roomRevision: number | null, assertOwner: () => Promise<void>) {
  const operationId = contentOperation(rawOperationId), proposal = captureBatchProposal(id, rawProposal);
  const digest = extensionDigest(canonicalCaptureBatchProposal({ contentId: id, ...proposal }));
  await assertOwner();
  return authenticatedMutation(db, auth, async tx => {
    await lock(tx, auth.user_id, operationId);
    const row = await authority(tx, auth, id), saved = await prior(tx, auth.user_id, operationId);
    match(saved, id, proposal.generation, digest);
    if (saved) {
      await finish(tx, auth, assertOwner);
      return { operation: receipt(saved), ...current(row, id), recovered: true, update: null };
    }
    if (row.generation !== proposal.generation) throw captureBatchConflict();
    if (roomRevision === null || roomRevision !== row.revision) throw new ApiError(503, 'Reconnect before changing this capture batch.');
    const batch = await original(tx, auth, id, proposal);
    if (!batch || batch.kind !== row.kind) throw captureBatchConflict();
    const latest = (await tx`SELECT operation_id,action FROM capture_batch_operations WHERE actor_id=${auth.user_id}
      AND content_id=${id} AND generation=${proposal.generation} AND source_operation_id=${proposal.sourceOperationId} ORDER BY revision DESC LIMIT 1`)[0];
    if ((latest?.operation_id ?? batch.operationId) !== proposal.expectedOperationId
      || proposal.action === 'remove' && latest?.action === 'remove'
      || proposal.action === 'restore' && latest?.action !== 'remove') throw captureBatchConflict();
    await assertCaptureBatchPeers(tx, batch);
    const previous = collaborationScratch(new Uint8Array(row.encoded_state));
    let prepared;
    try { prepared = prepareCaptureBatchInverse(previous.state, batch, proposal.action); }
    catch (error) {
      if (error instanceof DocumentMoveConflict) throw captureBatchConflict();
      throw new ApiError(422, 'The retained batch cannot be changed within the supported Draft bounds.');
    }
    if (proposal.action === 'restore') {
      const assets = [...new Set(batch.units.map(unit => unit.assetId!))].sort();
      for (const assetId of assets) {
        const verified = await verifiedLibraryScreenshot(tx, storage, row.project_id, assetId);
        if (batch.kind === 'demo' && batch.units.some(unit => unit.assetId === assetId && (unit.width !== verified.width || unit.height !== verified.height)))
          throw captureBatchConflict();
      }
    }
    const next = collaborationScratch(prepared.state);
    const committed = await persistCollaborationDraft(tx, auth, id, proposal.generation, row, previous, next,
      `content.draft.capture_batch_${proposal.action === 'remove' ? 'undone' : 'redone'}`,
      { sourceOperationId: proposal.sourceOperationId, insertedIds: batch.insertedIds, action: proposal.action });
    if (!committed.changed) throw captureBatchConflict();
    await tx`INSERT INTO capture_batch_operations(actor_id,operation_id,project_id,content_id,generation,action,source_operation_id,expected_operation_id,proposal_digest,revision)
      VALUES(${auth.user_id},${operationId},${row.project_id},${id},${proposal.generation},${proposal.action},${proposal.sourceOperationId},${proposal.expectedOperationId},${digest},${committed.revision})`;
    await finish(tx, auth, assertOwner);
    const before = new Y.Doc(), after = new Y.Doc();
    try {
      Y.applyUpdate(before, previous.state); Y.applyUpdate(after, committed.state);
      const update = Y.encodeStateAsUpdate(after, Y.encodeStateVector(before));
      return { operation: { operationId, ...proposal, revision: committed.revision },
        ...current({ ...row, revision: committed.revision, draft_revision: committed.revision, encoded_state: committed.state }, id), recovered: false, update };
    } finally { before.destroy(); after.destroy(); }
  });
}
