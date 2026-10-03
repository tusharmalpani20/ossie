import { createHash } from "node:crypto";
import type { SQL, TransactionSQL } from "bun";
import * as Y from "yjs";
import { replacementState, removalState, canonicalAnnotationBaseline, canonicalRemovalProposal, canonicalRemovalState, type DocumentRemovalProposal, type DocumentRemovalOperation } from "@ossie/shared";
import { ApiError, assertCurrentSession, authenticatedMutation, type Session } from "./core";
import { collaborationScratch, persistCollaborationDraft } from "./collaboration-store";
import { unavailableContent } from "./content-validation";
import { annotationDigest, type AnnotationGuard } from "./document-annotations";
import { documentStep, retainedStep, screenshotAuthority, screenshotCurrent, screenshotStep, screenshotBaseline } from "./document-screenshot";
export function removalProposal(contentId: string, body: Record<string, unknown>): DocumentRemovalProposal {
    try {
        if (Object.hasOwn(body, "contentId"))
            throw new Error("Untrusted scope");
        const { contentId: _id, ...proposal } = JSON.parse(canonicalRemovalProposal({ contentId, ...body } as DocumentRemovalProposal & {
            contentId: string;
        }));
        return proposal;
    }
    catch {
        throw new ApiError(422, "Review the screenshot removal and confirmation.");
    }
}
type OperationRow = Omit<DocumentRemovalOperation, "createdAt"> & {
    contentId: string | null;
    proposalDigest: string | null;
    createdAt: Date;
    beforeState: unknown; afterState: unknown;
};
async function operation(tx: TransactionSQL, auth: Session, operationId: string) {
    return (await tx `SELECT content_id::text AS "contentId",proposal_digest AS "proposalDigest",operation_id::text AS "operationId",
    step_id::text AS "stepId",source_asset_id::text AS "sourceAssetId",generation,revision,
    state_digest AS "stateDigest",created_at AS "createdAt",before_state AS "beforeState",after_state AS "afterState" FROM document_removal_operations WHERE actor_id=${auth.user_id} AND operation_id=${operationId}::uuid`)[0] as OperationRow | undefined;
}
function receipt(row: OperationRow): DocumentRemovalOperation {
    return { operationId: row.operationId, stepId: row.stepId, sourceAssetId: row.sourceAssetId,
        generation: row.generation, revision: row.revision, stateDigest: row.stateDigest, createdAt: row.createdAt.toISOString(), history: row.beforeState && row.afterState ? {before: replacementState(row.beforeState), after: removalState(row.afterState)} : null };
}
function match(prior: OperationRow | undefined, id: string, guard: AnnotationGuard) {
    if (prior && !prior.contentId)
        throw new ApiError(410, "This removal operation is no longer available.");
    if (prior && (prior.contentId !== id || prior.proposalDigest !== guard.proposalDigest || prior.stepId !== guard.stepId || prior.generation !== guard.generation))
        throw new ApiError(409, "This operation belongs to another removal proposal. Check its exact saved outcome.");
}
async function finish(tx: TransactionSQL, auth: Session, assertOwner: () => Promise<void>) {
    await assertOwner();
    await assertCurrentSession(tx, auth);
}
export async function reviewDocumentRemoval(db: SQL, auth: Session, id: string, stepId: string, generation: number, assertOwner: () => Promise<void>) {
    return authenticatedMutation(db, auth, async (tx) => {
        const row = await screenshotAuthority(tx, auth, id), saved = screenshotCurrent(row, id);
        if (row.generation !== generation)
            throw new ApiError(409, "This Draft changed generation. Reopen its current saved state.");
        const target = screenshotStep(saved.draft, stepId);
        await finish(tx, auth, assertOwner);
        return { content: saved.content, step: target,
            baselineDigest: annotationDigest(canonicalAnnotationBaseline(screenshotBaseline(target))) };
    });
}
export async function readDocumentRemoval(db: SQL, auth: Session, id: string, operationId: string, guard: AnnotationGuard, assertOwner: () => Promise<void>) {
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
export async function commitDocumentRemoval(db: SQL, auth: Session, id: string, operationId: string, proposal: DocumentRemovalProposal, roomRevision: number | null, assertOwner: () => Promise<void>) {
    return authenticatedMutation(db, auth, async (tx) => {
        await tx `SELECT pg_advisory_xact_lock(hashtextextended(${`${auth.user_id}:document-removal:${operationId}`},0))`;
        const row = await screenshotAuthority(tx, auth, id), prior = await operation(tx, auth, operationId);
        const proposalDigest = annotationDigest(canonicalRemovalProposal({ contentId: id, ...proposal }));
        match(prior, id, { generation: proposal.generation, stepId: proposal.stepId, proposalDigest });
        if (prior) {
            await finish(tx, auth, assertOwner);
            return { operation: receipt(prior), ...screenshotCurrent(row, id), recovered: true, update: null };
        }
        if (row.generation !== proposal.generation)
            throw new ApiError(409, "This Draft changed generation. Reopen its current saved state.");
        if (roomRevision === null || roomRevision !== row.revision)
            throw new ApiError(503, "Reconnect before removing this Draft screenshot.");
        const previous = collaborationScratch(new Uint8Array(row.encoded_state));
        if (previous.draft.kind !== "document")
            throw unavailableContent();
        const target = screenshotStep(previous.draft, proposal.stepId);
        if (target.assetId !== proposal.assetId || annotationDigest(canonicalAnnotationBaseline(screenshotBaseline(target))) !== proposal.baselineDigest)
            throw new ApiError(409, "This Step's screenshot, annotations, viewport or description changed. Review its current saved state.");
        const doc = new Y.Doc();
        let next: ReturnType<typeof collaborationScratch>, update: Uint8Array;
        try {
            Y.applyUpdate(doc, previous.state);
            const vector = Y.encodeStateVector(doc), origin = {};
            const block = (doc.getMap("draft").get("blocks") as Y.Map<Y.Map<unknown>>).get(target.id)!;
            doc.transact(() => {
                block.set("assetId", null);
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
        const result = await persistCollaborationDraft(tx, auth, id, proposal.generation, row, previous, next, "content.draft.screenshot-removed", {
            stepId: target.id, stepTitle: target.title, sourceAssetId: target.assetId,
            cropRemoved: !!target.crop, annotationsRemoved: target.annotations.length,
        });
        if (next.draft.kind !== "document")
            throw unavailableContent();
        const actual = documentStep(next.draft, target.id);
        const before = {assetId: target.assetId, ...screenshotBaseline(target)}, after = removalState({assetId: actual.assetId, annotations: actual.annotations, altText: actual.altText, decorative: actual.decorative === true});
        const stateDigest = annotationDigest(canonicalRemovalState(after));
        const anchor = (await tx`SELECT sequence::text FROM document_screenshot_watermarks WHERE content_id=${id} AND generation=${proposal.generation} AND step_id=${target.id} AND actor_id=${auth.user_id}`)[0]?.sequence;
        await tx `INSERT INTO document_removal_operations(actor_id,operation_id,project_id,content_id,step_id,source_asset_id,proposal_digest,state_digest,generation,revision,before_state,after_state,causal_anchor)
      VALUES(${auth.user_id},${operationId}::uuid,${row.project_id},${id},${target.id},${target.assetId},${proposalDigest},${stateDigest},${proposal.generation},${result.revision},${JSON.stringify(before)}::text::jsonb,${JSON.stringify(after)}::text::jsonb,${anchor}::bigint)`;
        await finish(tx, auth, assertOwner);
        return { operation: receipt((await operation(tx, auth, operationId))!), ...screenshotCurrent({ ...row, revision: result.revision, encoded_state: result.state }, id), recovered: false, update };
    });
}
