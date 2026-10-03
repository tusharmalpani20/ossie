import type { SQL, TransactionSQL } from "bun";
import * as Y from "yjs";
import { replacementState, canonicalAnnotationBaseline, canonicalReplacementProposal, canonicalReplacementState, editDraftLabel, type DocumentReplacementProposal, type DocumentReplacementOperation } from "@ossie/shared";
import { ApiError, assertCurrentSession, authenticatedMutation, type Session } from "./core";
import { collaborationScratch, persistCollaborationDraft } from "./collaboration-store";
import { unavailableContent } from "./content-validation";
import { annotationDigest, type AnnotationGuard } from "./document-annotations";
import { documentStep, retainedStep, screenshotAuthority, screenshotCurrent, screenshotStep, screenshotBaseline, verifiedLibraryScreenshot } from "./document-screenshot";
import type { MediaStorage } from "./media-storage";
export function replacementProposal(contentId: string, body: Record<string, unknown>): DocumentReplacementProposal {
    try {
        if (Object.hasOwn(body, "contentId"))
            throw new Error("Untrusted scope");
        const { contentId: _id, ...proposal } = JSON.parse(canonicalReplacementProposal({ contentId, ...body } as DocumentReplacementProposal & {
            contentId: string;
        }));
        return proposal;
    }
    catch {
        throw new ApiError(422, "Review the chosen screenshot, description and confirmation.");
    }
}
type OperationRow = Omit<DocumentReplacementOperation, "createdAt"> & {
    contentId: string | null;
    proposalDigest: string | null;
    createdAt: Date;
    beforeState: unknown; afterState: unknown;
};
async function operation(tx: TransactionSQL, auth: Session, operationId: string) {
    return (await tx `SELECT content_id::text AS "contentId",proposal_digest AS "proposalDigest",operation_id::text AS "operationId",
    step_id::text AS "stepId",source_asset_id::text AS "sourceAssetId",asset_id::text AS "assetId",generation,revision,
    state_digest AS "stateDigest",created_at AS "createdAt",before_state AS "beforeState",after_state AS "afterState" FROM document_replacement_operations WHERE actor_id=${auth.user_id} AND operation_id=${operationId}::uuid`)[0] as OperationRow | undefined;
}
function receipt(row: OperationRow): DocumentReplacementOperation {
    return { operationId: row.operationId, stepId: row.stepId, sourceAssetId: row.sourceAssetId, assetId: row.assetId,
        generation: row.generation, revision: row.revision, stateDigest: row.stateDigest, createdAt: row.createdAt.toISOString(), history: row.beforeState && row.afterState ? {before: replacementState(row.beforeState), after: replacementState(row.afterState)} : null };
}
function match(prior: OperationRow | undefined, id: string, guard: AnnotationGuard) {
    if (prior && !prior.contentId)
        throw new ApiError(410, "This replacement operation is no longer available.");
    if (prior && (prior.contentId !== id || prior.proposalDigest !== guard.proposalDigest || prior.stepId !== guard.stepId || prior.generation !== guard.generation))
        throw new ApiError(409, "This operation belongs to another replacement proposal. Check its exact saved outcome.");
}
async function finish(tx: TransactionSQL, auth: Session, assertOwner: () => Promise<void>) {
    await assertOwner();
    await assertCurrentSession(tx, auth);
}
export async function reviewDocumentReplacement(db: SQL, storage: MediaStorage, auth: Session, id: string, stepId: string, generation: number, replacementAssetId: string, assertOwner: () => Promise<void>) {
    return authenticatedMutation(db, auth, async (tx) => {
        const row = await screenshotAuthority(tx, auth, id), saved = screenshotCurrent(row, id);
        if (row.generation !== generation)
            throw new ApiError(409, "This Draft changed generation. Reopen its current saved state.");
        const target = screenshotStep(saved.draft, stepId);
        if (target.assetId === replacementAssetId)
            throw new ApiError(422, "Choose a different screenshot.");
        const replacement = await verifiedLibraryScreenshot(tx, storage, row.project_id, replacementAssetId);
        await finish(tx, auth, assertOwner);
        return { content: saved.content, step: target, replacement,
            baselineDigest: annotationDigest(canonicalAnnotationBaseline(screenshotBaseline(target))) };
    });
}
export async function readDocumentReplacement(db: SQL, auth: Session, id: string, operationId: string, guard: AnnotationGuard, assertOwner: () => Promise<void>) {
    return authenticatedMutation(db, auth, async (tx) => {
        const row = await screenshotAuthority(tx, auth, id), prior = await operation(tx, auth, operationId);
        match(prior, id, guard);
        const saved = screenshotCurrent(row, id);
        if (!prior) {
            if (row.generation !== guard.generation)
                throw new ApiError(409, "This Draft changed generation. Reopen its current saved state.");
            retainedStep(new Uint8Array(row.encoded_state), guard.stepId);
        }
        await finish(tx, auth, assertOwner);
        return { operation: prior ? receipt(prior) : null, ...saved };
    });
}
export async function commitDocumentReplacement(db: SQL, storage: MediaStorage, auth: Session, id: string, operationId: string, proposal: DocumentReplacementProposal, roomRevision: number | null, assertOwner: () => Promise<void>) {
    return authenticatedMutation(db, auth, async (tx) => {
        await tx `SELECT pg_advisory_xact_lock(hashtextextended(${`${auth.user_id}:document-replacement:${operationId}`},0))`;
        const row = await screenshotAuthority(tx, auth, id), prior = await operation(tx, auth, operationId);
        const proposalDigest = annotationDigest(canonicalReplacementProposal({ contentId: id, ...proposal }));
        match(prior, id, { generation: proposal.generation, stepId: proposal.stepId, proposalDigest });
        if (prior) {
            await finish(tx, auth, assertOwner);
            return { operation: receipt(prior), ...screenshotCurrent(row, id), recovered: true, update: null };
        }
        if (row.generation !== proposal.generation)
            throw new ApiError(409, "This Draft changed generation. Reopen its current saved state.");
        if (roomRevision === null || roomRevision !== row.revision)
            throw new ApiError(503, "Reconnect before replacing this Draft screenshot.");
        const previous = collaborationScratch(new Uint8Array(row.encoded_state));
        if (previous.draft.kind !== "document")
            throw unavailableContent();
        const target = screenshotStep(previous.draft, proposal.stepId);
        if (target.assetId !== proposal.assetId || annotationDigest(canonicalAnnotationBaseline(screenshotBaseline(target))) !== proposal.baselineDigest)
            throw new ApiError(409, "This Step's screenshot, annotations, viewport or description changed. Review its current saved state.");
        await verifiedLibraryScreenshot(tx, storage, row.project_id, proposal.replacementAssetId);
        const assetId = proposal.replacementAssetId;
        const doc = new Y.Doc();
        let next: ReturnType<typeof collaborationScratch>, update: Uint8Array;
        try {
            Y.applyUpdate(doc, previous.state);
            const vector = Y.encodeStateVector(doc), origin = {};
            const block = (doc.getMap("draft").get("blocks") as Y.Map<Y.Map<unknown>>).get(target.id)!;
            doc.transact(() => {
                block.set("assetId", assetId);
                if (proposal.decorative)
                    block.set("decorative", true);
                editDraftLabel(doc, { type: "step", id: target.id, field: "altText" }, proposal.altText, origin);
                if (!proposal.decorative)
                    block.delete("decorative");
                const marks = block.get("annotations") as Y.Array<unknown>;
                if (marks.length)
                    marks.delete(0, marks.length);
                block.delete("crop");
            }, origin);
            update = Y.encodeStateAsUpdate(doc, vector);
            next = collaborationScratch(Y.encodeStateAsUpdate(doc));
        }
        finally {
            doc.destroy();
        }
        const result = await persistCollaborationDraft(tx, auth, id, proposal.generation, row, previous, next, "content.draft.screenshot-replaced", {
            stepId: target.id, stepTitle: target.title, sourceAssetId: target.assetId, replacementAssetId: assetId,
            cropRemoved: !!target.crop, annotationsRemoved: target.annotations.length, altText: target.altText !== proposal.altText, decorative: target.decorative !== proposal.decorative,
        });
        if (next.draft.kind !== "document")
            throw unavailableContent();
        const before = {assetId: target.assetId, ...screenshotBaseline(target)}, after = {assetId, ...screenshotBaseline(screenshotStep(next.draft, target.id))};
        const stateDigest = annotationDigest(canonicalReplacementState(after));
        const anchor = (await tx`SELECT sequence::text FROM document_screenshot_watermarks WHERE content_id=${id} AND generation=${proposal.generation} AND step_id=${target.id} AND actor_id=${auth.user_id}`)[0]?.sequence;
        await tx `INSERT INTO document_replacement_operations(actor_id,operation_id,project_id,content_id,step_id,source_asset_id,asset_id,proposal_digest,state_digest,generation,revision,before_state,after_state,causal_anchor)
      VALUES(${auth.user_id},${operationId}::uuid,${row.project_id},${id},${target.id},${target.assetId},${assetId},${proposalDigest},${stateDigest},${proposal.generation},${result.revision},${JSON.stringify(before)}::text::jsonb,${JSON.stringify(after)}::text::jsonb,${anchor}::bigint)`;
        await finish(tx, auth, assertOwner);
        return { operation: receipt((await operation(tx, auth, operationId))!), ...screenshotCurrent({ ...row, revision: result.revision, encoded_state: result.state }, id), recovered: false, update };
    });
}
