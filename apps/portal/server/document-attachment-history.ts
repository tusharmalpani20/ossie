import type { SQL, TransactionSQL } from "bun";
import * as Y from "yjs";
import { replacementState, removalState, attachmentHistoryState, canonicalAttachmentHistoryState, canonicalAttachmentHistoryProposal, editDraftLabel, type DocumentStep, type DocumentReplacementState, type DocumentRemovalState, type DocumentAttachmentHistoryProposal, type DocumentAttachmentHistoryOperation } from "@ossie/shared";
import { ApiError, assertCurrentSession, authenticatedMutation, type Session } from "./core";
import { annotationDigest, type AnnotationGuard } from "./document-annotations";
import { screenshotAuthority as authority, screenshotCurrent as current, documentStep, retainedStep, verifiedLibraryScreenshot } from "./document-screenshot";
import { collaborationScratch, persistCollaborationDraft } from "./collaboration-store";
import { latestScreenshotOperation } from "./document-screenshot-history";
import type { MediaStorage } from "./media-storage";
function state(target: DocumentStep) {
    return attachmentHistoryState({ assetId: target.assetId, annotations: target.annotations, altText: target.altText, decorative: target.decorative === true, ...(target.crop ? { crop: target.crop } : {}) });
}
export function attachmentHistoryProposal(contentId: string, body: Record<string, unknown>): DocumentAttachmentHistoryProposal {
    try {
        if (Object.hasOwn(body, 'contentId'))
            throw new Error();
        const { contentId: _id, ...proposal } = JSON.parse(canonicalAttachmentHistoryProposal({ contentId, ...body } as DocumentAttachmentHistoryProposal & {
            contentId: string;
        }));
        return proposal;
    }
    catch {
        throw new ApiError(422, 'Check the exact saved screenshot attachment action.');
    }
}
type Row = Omit<DocumentAttachmentHistoryOperation, 'createdAt'> & {
    contentId: string | null;
    proposalDigest: string | null;
    createdAt: Date;
};
async function operation(tx: TransactionSQL, auth: Session, operationId: string): Promise<Row | undefined> {
    return (await tx `SELECT content_id::text AS "contentId",operation_id::text AS "operationId",step_id::text AS "stepId",source_asset_id::text AS "sourceAssetId",asset_id::text AS "assetId",source_operation_id::text AS "sourceOperationId",action,generation,revision,state_digest AS "stateDigest",proposal_digest AS "proposalDigest",created_at AS "createdAt" FROM document_attachment_history_operations WHERE actor_id=${auth.user_id} AND operation_id=${operationId}::uuid`)[0] as Row | undefined;
}
function receipt(row: Row): DocumentAttachmentHistoryOperation {
    return { operationId: row.operationId, stepId: row.stepId, sourceAssetId: row.sourceAssetId, assetId: row.assetId, sourceOperationId: row.sourceOperationId, action: row.action, generation: row.generation, revision: row.revision, stateDigest: row.stateDigest, createdAt: row.createdAt.toISOString() };
}
function match(prior: Row | undefined, id: string, guard: AnnotationGuard) {
    if (prior && !prior.contentId)
        throw new ApiError(410, 'This saved screenshot attachment action is no longer available.');
    if (prior && (prior.contentId !== id || prior.proposalDigest !== guard.proposalDigest || prior.stepId !== guard.stepId || prior.generation !== guard.generation))
        throw new ApiError(409, 'This operation has another screenshot attachment action. Check its exact outcome.');
}
const conflict = () => new ApiError(409, 'This screenshot attachment action is unavailable because the Step changed. Keep it or explicitly Skip it.');
async function finish(tx: TransactionSQL, auth: Session, assertOwner: () => Promise<void>) { await assertOwner(); await assertCurrentSession(tx, auth); }
export async function readDocumentAttachmentHistory(db: SQL, auth: Session, id: string, operationId: string, guard: AnnotationGuard, assertOwner: () => Promise<void>) {
    return authenticatedMutation(db, auth, async (tx) => {
        const row = await authority(tx, auth, id), prior = await operation(tx, auth, operationId);
        match(prior, id, guard);
        const saved = current(row, id);
        if (!prior) {
            if (row.generation !== guard.generation)
                throw conflict();
            retainedStep(new Uint8Array(row.encoded_state), guard.stepId);
        }
        await finish(tx, auth, assertOwner);
        return { operation: prior ? receipt(prior) : null, ...saved };
    });
}
export async function commitDocumentAttachmentHistory(db: SQL, storage: MediaStorage, auth: Session, id: string, operationId: string, proposal: DocumentAttachmentHistoryProposal, roomRevision: number | null, assertOwner: () => Promise<void>) {
    return authenticatedMutation(db, auth, async (tx) => {
        await tx `SELECT pg_advisory_xact_lock(hashtextextended(${`${auth.user_id}:document-attachment-history:${operationId}`},0))`;
        const row = await authority(tx, auth, id), prior = await operation(tx, auth, operationId), proposalDigest = annotationDigest(canonicalAttachmentHistoryProposal({ contentId: id, ...proposal }));
        match(prior, id, { generation: proposal.generation, stepId: proposal.stepId, proposalDigest });
        // Fresh authority remains mandatory; durable recovery precedes old generation,
        // room and destination-original fences, including a later Restore or removal.
        if (prior) {
            await finish(tx, auth, assertOwner);
            return { operation: receipt(prior), ...current(row, id), recovered: true, update: null };
        }
        if (row.generation !== proposal.generation)
            throw conflict();
        if (roomRevision === null || roomRevision !== row.revision)
            throw new ApiError(503, 'Reconnect before reversing screenshot attachments in this Draft.');
        const source = (await tx `SELECT asset_id::text,before_state,after_state,causal_anchor::text FROM document_attachment_operations WHERE actor_id=${auth.user_id} AND operation_id=${proposal.sourceOperationId}::uuid AND content_id=${id} AND generation=${proposal.generation} AND step_id=${proposal.stepId}`)[0];
        if (!source?.before_state || !source.after_state || !source.causal_anchor)
            throw conflict();
        let before: DocumentRemovalState, after: DocumentReplacementState;
        try {
            before = removalState(source.before_state);
            after = replacementState(source.after_state);
        }
        catch {
            throw conflict();
        }
        if (before.assetId !== null || after.assetId !== source.asset_id || after.annotations.length !== 0 || Object.hasOwn(after, "crop"))
            throw conflict();
        const expected = proposal.action === 'undo' ? after : before, destination = proposal.action === 'undo' ? before : after;
        if (proposal.assetId !== expected.assetId)
            throw conflict();
        const last = await latestScreenshotOperation(tx, id, proposal.generation, proposal.stepId);
        if (last?.actorId !== auth.user_id || last.operationId !== proposal.expectedOperationId)
            throw conflict();
        // Later own attachments or inverses never reset the original foreign barrier.
        if ((await tx `SELECT id FROM document_screenshot_watermarks WHERE content_id=${id} AND generation=${proposal.generation} AND step_id=${proposal.stepId} AND actor_id<>${auth.user_id} AND sequence>${source.causal_anchor}::bigint LIMIT 1`)[0])
            throw conflict();
        const previous = collaborationScratch(new Uint8Array(row.encoded_state));
        if (previous.draft.kind !== 'document')
            throw conflict();
        const target = documentStep(previous.draft, proposal.stepId);
        if (canonicalAttachmentHistoryState(state(target)) !== canonicalAttachmentHistoryState(expected))
            throw conflict();
        // Redo verifies only the restored original using retained byte_size. Undo to
        // null performs no file read, even if the current image is unavailable.
        if (destination.assetId !== null)
            await verifiedLibraryScreenshot(tx, storage, row.project_id, destination.assetId);
        const destinationCrop = destination.assetId === null ? undefined : destination.crop;
        const doc = new Y.Doc();
        let next: ReturnType<typeof collaborationScratch>, update: Uint8Array;
        try {
            Y.applyUpdate(doc, previous.state);
            const vector = Y.encodeStateVector(doc), origin = {};
            const block = (doc.getMap('draft').get('blocks') as Y.Map<Y.Map<unknown>>).get(proposal.stepId)!;
            doc.transact(() => {
                block.set('assetId', destination.assetId);
                if (destination.decorative)
                    block.set('decorative', true);
                editDraftLabel(doc, { type: 'step', id: proposal.stepId, field: 'altText' }, destination.altText, origin);
                if (!destination.decorative)
                    block.delete('decorative');
                if (JSON.stringify(target.crop ?? null) !== JSON.stringify(destinationCrop ?? null)) {
                    if (destinationCrop)
                        block.set('crop', destinationCrop);
                    else
                        block.delete('crop');
                }
                if (JSON.stringify(target.annotations) !== JSON.stringify(destination.annotations)) {
                    const marks = block.get('annotations') as Y.Array<unknown>;
                    marks.delete(0, marks.length);
                    marks.insert(0, destination.annotations);
                }
            }, origin);
            update = Y.encodeStateAsUpdate(doc, vector);
            next = collaborationScratch(Y.encodeStateAsUpdate(doc));
        }
        finally {
            doc.destroy();
        }
        const oldIds = new Set(target.annotations.map(mark => mark.id)), newIds = new Set(destination.annotations.map(mark => mark.id));
        const result = await persistCollaborationDraft(tx, auth, id, proposal.generation, row, previous, next, proposal.action === 'undo' ? 'content.draft.screenshot-attachment-undone' : 'content.draft.screenshot-attachment-redone', {
            stepId: target.id, stepTitle: target.title, sourceAssetId: target.assetId, restoredAssetId: destination.assetId,
            annotationsAdded: destination.annotations.filter(mark => !oldIds.has(mark.id)).length, annotationsRemoved: target.annotations.filter(mark => !newIds.has(mark.id)).length,
            annotationsChanged: destination.annotations.filter(mark => oldIds.has(mark.id) && JSON.stringify(mark) !== JSON.stringify(target.annotations.find(old => old.id === mark.id))).length,
            annotationsOrder: target.annotations.length === destination.annotations.length && target.annotations.every(mark => newIds.has(mark.id)) && JSON.stringify(target.annotations.map(mark => mark.id)) !== JSON.stringify(destination.annotations.map(mark => mark.id)),
            altText: target.altText !== destination.altText, decorative: (target.decorative === true) !== destination.decorative, crop: JSON.stringify(target.crop ?? null) !== JSON.stringify(destinationCrop ?? null)
        });
        if (!result.changed || next.draft.kind !== 'document')
            throw conflict();
        const actual = documentStep(next.draft, proposal.stepId);
        const stateDigest = annotationDigest(canonicalAttachmentHistoryState(state(actual)));
        await tx `INSERT INTO document_attachment_history_operations(actor_id,operation_id,project_id,content_id,step_id,source_asset_id,asset_id,source_operation_id,action,proposal_digest,state_digest,generation,revision) VALUES(${auth.user_id},${operationId}::uuid,${row.project_id},${id},${proposal.stepId},${target.assetId},${destination.assetId},${proposal.sourceOperationId}::uuid,${proposal.action},${proposalDigest},${stateDigest},${proposal.generation},${result.revision})`;
        await finish(tx, auth, assertOwner);
        return { operation: receipt((await operation(tx, auth, operationId))!), ...current({ ...row, revision: result.revision, encoded_state: result.state }, id), recovered: false, update };
    });
}
