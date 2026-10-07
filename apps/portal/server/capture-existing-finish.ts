import type { SQL, TransactionSQL } from 'bun';
import * as Y from 'yjs';
import { DraftValidationError, DocumentMoveConflict, prepareDocumentCaptureInsertion, prepareDemoCaptureInsertion, validateCaptureBatchSource } from '@ossie/shared';
import { ApiError, assertCurrentSession, authenticatedMutation, type Session } from './core';
import { captureAccess, captureReceipt, requireLiveCapture, expiredCapture } from './capture-store';
import { contentOperationLock, readContent } from './content-store';
import { goneContentOperation, contentOperation } from './content-validation';
import { existingCaptureFinishProposal } from './capture-existing-validation';
import { captureReadNotAborted, checkedCaptureSource, readCaptureDestinationSourceInTransaction } from './capture-destination-source';
import { readCaptureFinishInputs } from './capture-finish-inputs';
import { releaseCaptureReferences } from './capture-maintenance';
import { extensionDigest } from './extension-protocol';
import { projectAudit } from './projects';
import { collaborationScratch, persistCollaborationDraft, type LockedCollaborationDraft } from './collaboration-store';
import type { MediaStorage } from './media-storage';

type Scope = { sessionId: string; instanceId: string; origin: string };
async function batchContent(tx: TransactionSQL, id: string) {
  const content = await readContent(tx, id);
  if (content.id !== id || typeof content.revision !== 'number' || !Number.isSafeInteger(content.revision) || content.revision < 1)
    throw new ApiError(503, 'The saved capture destination revision could not be confirmed.');
  return { ...content, id, revision: content.revision };
}
/** Caller reserves the original room tail before SQL; this command never modifies a live Y.Doc. */
export async function commitExistingCaptureFinish(db: SQL, storage: MediaStorage, auth: Session, rawScope: Scope,
  body: unknown, roomRevision: number | null, assertOwner: () => Promise<void>, signal: AbortSignal) {
  const scope = { ...rawScope }, input = structuredClone(body);
  const operationId = contentOperation(input && typeof input === 'object' ? (input as Record<string, unknown>).operationId : undefined);
  captureReadNotAborted(signal); await assertOwner();
  return authenticatedMutation(db, auth, async tx => {
    await tx`SELECT pg_advisory_xact_lock(hashtextextended(${`${auth.user_id}:capture-finish-request:${scope.sessionId}`},0))`;
    // Match new-content Finish: actor/UUID precedes Organization/Project/capture locks.
    await contentOperationLock(tx, auth.user_id, operationId, 'finish');
    const { project, captureSession } = await captureAccess(tx, auth, scope.sessionId, scope.instanceId, scope.origin);
    const proposal = existingCaptureFinishProposal(input, captureSession.destination);
    const digest = extensionDigest(JSON.stringify({ sessionId: scope.sessionId, instanceId: scope.instanceId, origin: scope.origin, ...proposal }));
    await assertCurrentSession(tx, auth); captureReadNotAborted(signal);
    const prior = (await tx`SELECT session_id::text,content_id::text,proposal_digest,batch_source
      FROM capture_finish_operations WHERE actor_id=${auth.user_id} AND operation_id=${proposal.operationId}`)[0];
    if (prior && !prior.content_id) throw goneContentOperation();
    if (prior) {
      if (prior.session_id !== scope.sessionId || prior.proposal_digest !== digest || !prior.batch_source)
        throw new ApiError(409, 'This Finish operation already has another proposal. Check its saved outcome.');
      if (prior.content_id !== proposal.destination.contentId || captureSession.state !== 'finished' || captureSession.contentId !== prior.content_id)
        throw new ApiError(503, 'The original capture batch could not be confirmed.');
      let batchSource;
      try { batchSource = validateCaptureBatchSource(prior.batch_source); }
      catch { throw new ApiError(503, 'The retained capture batch could not be confirmed.'); }
      if (batchSource.actorId !== auth.user_id || batchSource.contentId !== prior.content_id
        || batchSource.captureSessionId !== scope.sessionId || batchSource.operationId !== proposal.operationId
        || batchSource.kind !== proposal.destination.kind || batchSource.generation !== proposal.destination.expectedGeneration
        || batchSource.revision !== proposal.destination.expectedRevision + 1
        || JSON.stringify(batchSource.placement) !== JSON.stringify(proposal.destination.placement))
        throw new ApiError(503, 'The retained capture batch has another scope.');
      const content = await batchContent(tx, prior.content_id);
      await assertOwner(); await assertCurrentSession(tx, auth); captureReadNotAborted(signal);
      return { content, captureSession, batchSource, recovered: true, update: null };
    }
    await requireLiveCapture(tx, scope.sessionId);
    if (!['active', 'paused'].includes(captureSession.state) || captureSession.revision !== proposal.revision)
      throw new ApiError(409, 'This Capture Session changed. Review its current state.');
    const target = proposal.destination;
    const source = await readCaptureDestinationSourceInTransaction(tx, auth, project.id, target, signal);
    checkedCaptureSource(source, project.id, target);
    if (roomRevision !== null && roomRevision !== source.content.revision)
      throw new ApiError(503, 'The saved Draft and collaboration room differ. Reconnect before Finish.');
    const inputs = await readCaptureFinishInputs(tx, storage, project.id, scope.sessionId, proposal.actions, signal, auth.user_id);
    await assertCurrentSession(tx, auth); await requireLiveCapture(tx, scope.sessionId); await assertOwner();
    const previous = collaborationScratch(source.state);
    let prepared;
    try {
      prepared = target.kind === 'document'
        ? prepareDocumentCaptureInsertion(previous.state, inputs, target.placement)
        : prepareDemoCaptureInsertion(previous.state, inputs, target.placement);
    } catch (error) {
      if (error instanceof DocumentMoveConflict) throw new ApiError(409, 'The insertion position changed. Review the current destination again.');
      if (error instanceof DraftValidationError) throw new ApiError(422, 'The reviewed batch exceeds supported structure or size bounds.');
      throw error;
    }
    const next = collaborationScratch(prepared.state);
    const row: LockedCollaborationDraft = { organization_id: project.organizationId, project_id: project.id,
      kind: target.kind, generation: source.content.generation, revision: source.content.revision,
      encoded_state: previous.state, schema_version: source.schemaVersion,
      draft_generation: source.content.generation, draft_revision: source.content.revision };
    const committed = await persistCollaborationDraft(tx, auth, target.contentId, row.generation, row, previous, next,
      'content.draft.capture_inserted', { captureSessionId: scope.sessionId, insertedIds: prepared.insertedIds, placement: target.placement });
    if (!committed.changed) throw new ApiError(503, 'The capture batch could not be saved.');
    const units = next.draft.kind === 'document' ? next.draft.sections.flatMap(s => s.blocks).filter(b => prepared.insertedIds.includes(b.id))
      : next.draft.chapters.flatMap(c => c.screens).filter(s => prepared.insertedIds.includes(s.id));
    // Screenshot causality ordinarily tracks changes to existing Steps. Seed the
    // batch's new Steps so a later peer edit away/back cannot pass an inverse guard.
    if (target.kind === 'document') for (const id of prepared.insertedIds)
      await tx`INSERT INTO document_screenshot_watermarks(content_id,generation,step_id,actor_id)
        VALUES (${target.contentId},${row.generation},${id},${auth.user_id}) ON CONFLICT DO NOTHING`;
    const anchors = target.kind === 'document'
      ? await tx`SELECT w.step_id::text AS id,w.sequence::text,s.sequence::text AS "screenshotSequence"
          FROM document_step_watermarks w JOIN document_screenshot_watermarks s
          ON s.content_id=w.content_id AND s.generation=w.generation AND s.step_id=w.step_id AND s.actor_id=w.actor_id
          WHERE w.content_id=${target.contentId} AND w.generation=${row.generation} AND w.actor_id=${auth.user_id}`
      : await tx`SELECT screen_id::text AS id,sequence::text FROM demo_screen_watermarks WHERE content_id=${target.contentId} AND generation=${row.generation} AND actor_id=${auth.user_id}`;
    const batchSource = validateCaptureBatchSource({ actorId: auth.user_id, contentId: target.contentId, captureSessionId: scope.sessionId,
      operationId: proposal.operationId, kind: target.kind, generation: row.generation, revision: committed.revision,
      placement: target.placement, insertedIds: prepared.insertedIds,
      insertedGuideIds: 'insertedGuideIds' in prepared ? prepared.insertedGuideIds : [], units,
      // SQL row order is unspecified; retained anchors follow reviewed unit order.
      anchors: prepared.insertedIds.map(id => anchors.find((a: { id: string }) => a.id === id)) });
    if (batchSource.anchors.length !== prepared.insertedIds.length) throw new ApiError(503, 'The capture batch history could not be retained.');
    const finished = await tx`UPDATE capture_sessions SET state='finished',finished_content_id=${target.contentId},finished_at=clock_timestamp(),revision=revision+1,updated_at=clock_timestamp()
      WHERE id=${scope.sessionId} AND state IN ('active','paused') AND recovery_deadline>clock_timestamp() RETURNING id`;
    if (!finished[0]) throw expiredCapture();
    await releaseCaptureReferences(tx, scope.sessionId);
    await tx`INSERT INTO capture_finish_operations(actor_id,operation_id,project_id,session_id,content_id,proposal_digest,batch_source)
      VALUES (${auth.user_id},${proposal.operationId},${project.id},${scope.sessionId},${target.contentId},${digest},${JSON.stringify(batchSource)}::text::jsonb)`;
    await projectAudit(tx, auth, project, 'capture.session.finished', { captureSessionId: scope.sessionId, contentId: target.contentId, kind: target.kind });
    const content = await batchContent(tx, target.contentId), finishedReceipt = await captureReceipt(tx, scope.sessionId);
    await assertOwner(); await assertCurrentSession(tx, auth); captureReadNotAborted(signal);
    const before = new Y.Doc(), after = new Y.Doc();
    try {
      Y.applyUpdate(before, previous.state); Y.applyUpdate(after, committed.state);
      const update = Y.encodeStateAsUpdate(after, Y.encodeStateVector(before));
      return { content, captureSession: finishedReceipt, batchSource, recovered: false, update };
    } finally { before.destroy(); after.destroy(); }
  });
}
