import type { SQL, TransactionSQL } from "bun";
import * as Y from "yjs";
import { annotationBaseline, canonicalAnnotationBaseline, canonicalAnnotationHistoryProposal, editDraftLabel, type DocumentAnnotationBaseline, type DocumentAnnotationHistoryProposal, type DocumentAnnotationHistoryOperation } from "@ossie/shared";
import { ApiError, assertCurrentSession, authenticatedMutation, type Session } from "./core";
import { annotationDigest, type AnnotationGuard } from "./document-annotations";
import { screenshotAuthority as authority, screenshotCurrent as current, screenshotStep, screenshotBaseline, documentStep, protectedScreenshot } from "./document-screenshot";
import { collaborationScratch, persistCollaborationDraft } from "./collaboration-store";
import type { MediaStorage } from "./media-storage";
export function annotationHistoryProposal(contentId: string, body: Record<string, unknown>): DocumentAnnotationHistoryProposal {
    try {
        if (Object.hasOwn(body, 'contentId'))
            throw new Error();
        const { contentId: _id, ...proposal } = JSON.parse(canonicalAnnotationHistoryProposal({ contentId, ...body } as DocumentAnnotationHistoryProposal & {
            contentId: string;
        }));
        return proposal;
    }
    catch {
        throw new ApiError(422, 'Check the exact saved annotation action.');
    }
}
type Row = Omit<DocumentAnnotationHistoryOperation, 'createdAt'> & {
    contentId: string | null;
    proposalDigest: string | null;
    createdAt: Date;
};
async function operation(tx: TransactionSQL, auth: Session, operationId: string): Promise<Row | undefined> {
    return (await tx `SELECT content_id::text AS "contentId",operation_id::text AS "operationId",step_id::text AS "stepId",asset_id::text AS "assetId",source_operation_id::text AS "sourceOperationId",action,generation,revision,state_digest AS "stateDigest",proposal_digest AS "proposalDigest",created_at AS "createdAt" FROM document_annotation_history_operations WHERE actor_id=${auth.user_id} AND operation_id=${operationId}::uuid`)[0] as Row | undefined;
}
function receipt(row: Row): DocumentAnnotationHistoryOperation {
    return { operationId: row.operationId, stepId: row.stepId, assetId: row.assetId, sourceOperationId: row.sourceOperationId, action: row.action, generation: row.generation, revision: row.revision, stateDigest: row.stateDigest, createdAt: row.createdAt.toISOString() };
}
function match(prior: Row | undefined, id: string, guard: AnnotationGuard) {
    if (prior && !prior.contentId)
        throw new ApiError(410, 'This saved annotation action is no longer available.');
    if (prior && (prior.contentId !== id || prior.proposalDigest !== guard.proposalDigest || prior.stepId !== guard.stepId || prior.generation !== guard.generation))
        throw new ApiError(409, 'This operation has another saved annotation action. Check its exact outcome.');
}
const conflict = () => new ApiError(409, 'This saved annotation action is unavailable because the Step changed. Keep it or explicitly Skip it.');
async function finish(tx: TransactionSQL, auth: Session, assertOwner: () => Promise<void>) { await assertOwner(); await assertCurrentSession(tx, auth); }
export async function readDocumentAnnotationHistory(db: SQL, auth: Session, id: string, operationId: string, guard: AnnotationGuard, assertOwner: () => Promise<void>) {
    return authenticatedMutation(db, auth, async (tx) => {
        const row = await authority(tx, auth, id), prior = await operation(tx, auth, operationId);
        match(prior, id, guard);
        const saved = current(row, id);
        if (!prior) {
            if (row.generation !== guard.generation)
                throw conflict();
            documentStep(saved.draft, guard.stepId);
        }
        await finish(tx, auth, assertOwner);
        return { operation: prior ? receipt(prior) : null, ...saved };
    });
}
/** All successful screenshot mutations participate; harmless annotation no-ops do not. */
async function latest(tx: TransactionSQL, id: string, generation: number, stepId: string) {
    return (await tx `SELECT actor_id::text,operation_id::text FROM (
  SELECT actor_id,operation_id,revision FROM document_annotation_operations WHERE content_id=${id} AND generation=${generation} AND step_id=${stepId} AND changed IS TRUE
  UNION ALL SELECT actor_id,operation_id,revision FROM document_redaction_operations WHERE content_id=${id} AND generation=${generation} AND step_id=${stepId}
  UNION ALL SELECT actor_id,operation_id,revision FROM document_replacement_operations WHERE content_id=${id} AND generation=${generation} AND step_id=${stepId}
  UNION ALL SELECT actor_id,operation_id,revision FROM document_removal_operations WHERE content_id=${id} AND generation=${generation} AND step_id=${stepId}
  UNION ALL SELECT actor_id,operation_id,revision FROM document_attachment_operations WHERE content_id=${id} AND generation=${generation} AND step_id=${stepId}
  UNION ALL SELECT actor_id,operation_id,revision FROM document_annotation_history_operations WHERE content_id=${id} AND generation=${generation} AND step_id=${stepId}
 ) actions ORDER BY revision DESC LIMIT 1`)[0];
}
function changes(stepId: string, stepTitle: string, before: DocumentAnnotationBaseline, after: DocumentAnnotationBaseline) {
    const old = new Map(before.annotations.map(mark => [mark.id, mark])), next = new Set(after.annotations.map(mark => mark.id));
    return { stepId, stepTitle, annotationsAdded: after.annotations.filter(mark => !old.has(mark.id)).length,
        annotationsRemoved: before.annotations.filter(mark => !next.has(mark.id)).length,
        annotationsChanged: after.annotations.filter(mark => old.has(mark.id) && JSON.stringify(mark) !== JSON.stringify(old.get(mark.id))).length,
        annotationsOrder: before.annotations.length === after.annotations.length && before.annotations.every(mark => next.has(mark.id)) && JSON.stringify(before.annotations.map(mark => mark.id)) !== JSON.stringify(after.annotations.map(mark => mark.id)),
        altText: before.altText !== after.altText, decorative: before.decorative !== after.decorative, crop: JSON.stringify(before.crop ?? null) !== JSON.stringify(after.crop ?? null) };
}
export async function commitDocumentAnnotationHistory(db: SQL, storage: MediaStorage, auth: Session, id: string, operationId: string, proposal: DocumentAnnotationHistoryProposal, roomRevision: number | null, assertOwner: () => Promise<void>) {
    return authenticatedMutation(db, auth, async (tx) => {
        await tx `SELECT pg_advisory_xact_lock(hashtextextended(${`${auth.user_id}:document-annotation-history:${operationId}`},0))`;
        const row = await authority(tx, auth, id), prior = await operation(tx, auth, operationId);
        const proposalDigest = annotationDigest(canonicalAnnotationHistoryProposal({ contentId: id, ...proposal }));
        match(prior, id, { generation: proposal.generation, stepId: proposal.stepId, proposalDigest });
        // Receipt recovery needs only fresh authority; original files and old rooms may no longer exist.
        if (prior) {
            await finish(tx, auth, assertOwner);
            return { operation: receipt(prior), ...current(row, id), recovered: true, update: null };
        }
        if (row.generation !== proposal.generation)
            throw conflict();
        if (roomRevision === null || roomRevision !== row.revision)
            throw new ApiError(503, 'Reconnect before changing saved annotations in this Draft.');
        const source = (await tx `SELECT before_baseline,after_baseline,causal_anchor::text FROM document_annotation_operations WHERE actor_id=${auth.user_id} AND operation_id=${proposal.sourceOperationId}::uuid AND content_id=${id} AND generation=${proposal.generation} AND step_id=${proposal.stepId} AND asset_id=${proposal.assetId} AND changed IS TRUE`)[0];
        if (!source?.before_baseline || !source.after_baseline || !source.causal_anchor)
            throw conflict();
        let before: DocumentAnnotationBaseline, after: DocumentAnnotationBaseline;
        try {
            before = annotationBaseline(source.before_baseline);
            after = annotationBaseline(source.after_baseline);
        }
        catch {
            throw conflict();
        }
        const last = await latest(tx, id, proposal.generation, proposal.stepId);
        if (last?.actor_id !== auth.user_id || last.operation_id !== proposal.expectedOperationId)
            throw conflict();
        // Never move this anchor forward on another own Save or inverse. Any foreign
        // target effect after the original Save stays visible, even after away/back.
        if ((await tx `SELECT id FROM document_screenshot_watermarks WHERE content_id=${id} AND generation=${proposal.generation} AND step_id=${proposal.stepId} AND actor_id<>${auth.user_id} AND sequence>${source.causal_anchor}::bigint LIMIT 1`)[0])
            throw conflict();
        const previous = collaborationScratch(new Uint8Array(row.encoded_state));
        if (previous.draft.kind !== "document")
            throw conflict();
        const target = screenshotStep(previous.draft, proposal.stepId);
        const expected = proposal.action === 'undo' ? after : before, destination = proposal.action === 'undo' ? before : after;
        if (target.assetId !== proposal.assetId || canonicalAnnotationBaseline(screenshotBaseline(target)) !== canonicalAnnotationBaseline(expected))
            throw conflict();
        await protectedScreenshot(tx, storage, row, id, target);
        const doc = new Y.Doc();
        let next: ReturnType<typeof collaborationScratch>, update: Uint8Array;
        try {
            Y.applyUpdate(doc, previous.state);
            const vector = Y.encodeStateVector(doc), origin = {};
            const block = (doc.getMap('draft').get('blocks') as Y.Map<Y.Map<unknown>>).get(proposal.stepId)!;
            doc.transact(() => {
                if (destination.decorative)
                    block.set('decorative', true);
                editDraftLabel(doc, { type: 'step', id: proposal.stepId, field: 'altText' }, destination.altText, origin);
                if (!destination.decorative)
                    block.delete('decorative');
                if (JSON.stringify(target.crop ?? null) !== JSON.stringify(destination.crop ?? null)) {
                    if (destination.crop)
                        block.set('crop', destination.crop);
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
        const result = await persistCollaborationDraft(tx, auth, id, proposal.generation, row, previous, next, proposal.action === 'undo' ? 'content.draft.annotations-undone' : 'content.draft.annotations-redone', changes(target.id, target.title, screenshotBaseline(target), destination));
        if (!result.changed)
            throw conflict();
        if (next.draft.kind !== "document")
            throw conflict();
        const stateDigest = annotationDigest(canonicalAnnotationBaseline(screenshotBaseline(screenshotStep(next.draft, proposal.stepId))));
        await tx `INSERT INTO document_annotation_history_operations(actor_id,operation_id,project_id,content_id,step_id,asset_id,source_operation_id,action,proposal_digest,state_digest,generation,revision) VALUES(${auth.user_id},${operationId}::uuid,${row.project_id},${id},${proposal.stepId},${proposal.assetId},${proposal.sourceOperationId}::uuid,${proposal.action},${proposalDigest},${stateDigest},${proposal.generation},${result.revision})`;
        await finish(tx, auth, assertOwner);
        return { operation: receipt((await operation(tx, auth, operationId))!), ...current({ ...row, revision: result.revision, encoded_state: result.state }, id), recovered: false, update };
    });
}
