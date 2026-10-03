import type { SQL, TransactionSQL } from "bun";
import * as Y from "yjs";
import { createHash } from "node:crypto";
import { annotationBaseline, canonicalAnnotationBaseline, canonicalAnnotationProposal, editDraftLabel, type DocumentAnnotationProposal, type DocumentAnnotationOperation, type DocumentAnnotationStep } from "@ossie/shared";
import { ApiError, assertCurrentSession, authenticatedMutation, type Session } from "./core";
import { documentStep, retainedStep, screenshotAuthority as authority, screenshotCurrent as current, screenshotStep as step, screenshotBaseline as baseline, protectedScreenshot } from "./document-screenshot";
import { unavailableContent } from "./content-validation";
import { collaborationScratch, persistCollaborationDraft, type LockedCollaborationDraft } from "./collaboration-store";
import type { MediaStorage } from "./media-storage";
export const annotationDigest = (value: string) => createHash("sha256").update(value).digest("hex");
export function annotationProposal(contentId: string, body: Record<string, unknown>): DocumentAnnotationProposal {
    try {
        if (Object.keys(body).some(key => key === "contentId"))
            return invalid();
        const { contentId: _id, ...proposal } = JSON.parse(canonicalAnnotationProposal({ contentId, ...body } as DocumentAnnotationProposal & {
            contentId: string;
        }));
        return proposal as DocumentAnnotationProposal;
    }
    catch {
        return invalid();
    }
}
function invalid(): never { throw new ApiError(422, "Check the annotation labels, rectangle, screenshot alt text and saved comparison."); }
export type AnnotationGuard = {
    generation: number;
    stepId: string;
    proposalDigest: string;
};
type OperationRow = Omit<DocumentAnnotationOperation, "createdAt"> & {
    contentId: string | null;
    proposalDigest: string | null;
    createdAt: Date;
    beforeBaseline: unknown; afterBaseline: unknown;
};
async function original(tx: TransactionSQL, storage: MediaStorage, row: LockedCollaborationDraft, id: string, target: DocumentAnnotationStep) {
    const { width, height } = await protectedScreenshot(tx, storage, row, id, target);
    return { width, height };
}
async function operation(tx: TransactionSQL, auth: Session, operationId: string) { return (await tx `SELECT content_id::text AS "contentId",proposal_digest AS "proposalDigest",operation_id::text AS "operationId",step_id::text AS "stepId",asset_id::text AS "assetId",generation,revision,state_digest AS "stateDigest",created_at AS "createdAt",changed,before_baseline AS "beforeBaseline",after_baseline AS "afterBaseline" FROM document_annotation_operations WHERE actor_id=${auth.user_id} AND operation_id=${operationId}::uuid`)[0] as OperationRow | undefined; }
function receipt(row: OperationRow): DocumentAnnotationOperation { return { operationId: row.operationId, stepId: row.stepId, assetId: row.assetId, generation: row.generation, revision: row.revision, stateDigest: row.stateDigest, createdAt: row.createdAt.toISOString(), changed: row.changed, history: row.beforeBaseline && row.afterBaseline ? { before: annotationBaseline(row.beforeBaseline), after: annotationBaseline(row.afterBaseline) } : null }; }
function match(prior: OperationRow | undefined, id: string, guard: AnnotationGuard) {
    if (prior && !prior.contentId)
        throw new ApiError(410, "This Annotation operation is no longer available.");
    if (prior && (prior.contentId !== id || prior.proposalDigest !== guard.proposalDigest || prior.stepId !== guard.stepId || prior.generation !== guard.generation))
        throw new ApiError(409, "This operation has another annotation proposal. Check its exact saved outcome.");
}
async function finish(tx: TransactionSQL, auth: Session, assertOwner: () => Promise<void>) { await assertOwner(); await assertCurrentSession(tx, auth); }
export async function reviewDocumentAnnotations(db: SQL, storage: MediaStorage, auth: Session, id: string, stepId: string, generation: number, assertOwner: () => Promise<void>) {
    return authenticatedMutation(db, auth, async (tx) => {
        const row = await authority(tx, auth, id), saved = current(row, id);
        if (row.generation !== generation)
            throw new ApiError(409, "This Draft changed generation. Reopen its current saved state.");
        const target = step(saved.draft, stepId), source = await original(tx, storage, row, id, target);
        await finish(tx, auth, assertOwner);
        return { content: saved.content, step: target, source, baselineDigest: annotationDigest(canonicalAnnotationBaseline(baseline(target))) };
    });
}
export async function readDocumentAnnotations(db: SQL, auth: Session, id: string, operationId: string, guard: AnnotationGuard, assertOwner: () => Promise<void>) {
    return authenticatedMutation(db, auth, async (tx) => {
        const row = await authority(tx, auth, id), prior = await operation(tx, auth, operationId);
        match(prior, id, guard);
        // Exact durable recovery precedes current Step/generation fences.
        const saved = current(row, id);
        if (!prior) {
            if (row.generation !== guard.generation)
                throw new ApiError(409, "This Draft changed generation. Reopen its current saved state.");
            retainedStep(new Uint8Array(row.encoded_state), guard.stepId);
        }
        await finish(tx, auth, assertOwner);
        return { operation: prior ? receipt(prior) : null, ...saved };
    });
}
export async function commitDocumentAnnotations(db: SQL, storage: MediaStorage, auth: Session, id: string, operationId: string, proposal: DocumentAnnotationProposal, roomRevision: number | null, assertOwner: () => Promise<void>) {
    return authenticatedMutation(db, auth, async (tx) => {
        await tx `SELECT pg_advisory_xact_lock(hashtextextended(${`${auth.user_id}:document-annotation:${operationId}`},0))`;
        const row = await authority(tx, auth, id), prior = await operation(tx, auth, operationId);
        const proposalDigest = annotationDigest(canonicalAnnotationProposal({ contentId: id, ...proposal }));
        match(prior, id, { generation: proposal.generation, stepId: proposal.stepId, proposalDigest });
        if (prior) {
            await finish(tx, auth, assertOwner);
            return { operation: receipt(prior), ...current(row, id), recovered: true, update: null };
        }
        if (row.generation !== proposal.generation)
            throw new ApiError(409, "This Draft changed generation. Reopen its current saved state.");
        if (roomRevision === null || roomRevision !== row.revision)
            throw new ApiError(503, "Reconnect before saving annotations to this Draft.");
        const previous = collaborationScratch(new Uint8Array(row.encoded_state));
        if (previous.draft.kind !== "document")
            throw unavailableContent();
        const target = step(previous.draft, proposal.stepId);
        if (target.assetId !== proposal.assetId || annotationDigest(canonicalAnnotationBaseline(baseline(target))) !== proposal.baselineDigest)
            throw new ApiError(409, "This Step's annotations, viewport or screenshot description changed. Review its current saved state.");
        await original(tx, storage, row, id, target);
        const doc = new Y.Doc();
        let next: ReturnType<typeof collaborationScratch>, update: Uint8Array;
        try {
            Y.applyUpdate(doc, previous.state);
            const vector = Y.encodeStateVector(doc), origin = {};
            const block = (doc.getMap("draft").get("blocks") as Y.Map<Y.Map<unknown>>).get(proposal.stepId)!;
            // Keep every existing container. Only marks, alt characters and explicit
            // role change; native actor history keeps its existing nested identities.
            doc.transact(() => {
                if (proposal.decorative && block.get("decorative") !== true)
                    block.set("decorative", true);
                editDraftLabel(doc, { type: "step", id: proposal.stepId, field: "altText" }, proposal.altText, origin);
                if (!proposal.decorative)
                    block.delete("decorative");
                // Legacy wire omission preserves crop; only explicit null removes.
                // Crop is a plain value, while all retained nested types stay intact.
                if (Object.hasOwn(proposal, "crop") && JSON.stringify(target.crop ?? null) !== JSON.stringify(proposal.crop)) {
                    if (proposal.crop === null)
                        block.delete("crop");
                    else
                        block.set("crop", proposal.crop);
                }
                if (JSON.stringify(target.annotations) !== JSON.stringify(proposal.annotations)) {
                    const marks = block.get("annotations") as Y.Array<unknown>;
                    marks.delete(0, marks.length);
                    marks.insert(0, proposal.annotations);
                }
            }, origin);
            update = Y.encodeStateAsUpdate(doc, vector);
            next = collaborationScratch(Y.encodeStateAsUpdate(doc));
        }
        finally {
            doc.destroy();
        }
        const beforeIds = new Set(target.annotations.map(mark => mark.id)), afterIds = new Set(proposal.annotations.map(mark => mark.id));
        const changes = {
            stepId: target.id,
            stepTitle: target.title,
            annotationsAdded: proposal.annotations.filter(mark => !beforeIds.has(mark.id)).length,
            annotationsRemoved: target.annotations.filter(mark => !afterIds.has(mark.id)).length,
            annotationsChanged: proposal.annotations.filter(mark => beforeIds.has(mark.id) && JSON.stringify(mark) !== JSON.stringify(target.annotations.find(old => old.id === mark.id))).length,
            annotationsOrder: JSON.stringify(target.annotations.map(mark => mark.id)) !== JSON.stringify(proposal.annotations.map(mark => mark.id))
                && target.annotations.length === proposal.annotations.length && target.annotations.every(mark => afterIds.has(mark.id)),
            altText: target.altText !== proposal.altText,
            decorative: target.decorative !== proposal.decorative,
            crop: Object.hasOwn(proposal, "crop") && JSON.stringify(target.crop ?? null) !== JSON.stringify(proposal.crop),
        };
        const result = await persistCollaborationDraft(tx, auth, id, proposal.generation, row, previous, next, "content.draft.annotations_saved", changes);
        if (next.draft.kind !== "document")
            throw unavailableContent();
        const after = baseline(step(next.draft, proposal.stepId)), before = baseline(target);
        const stateDigest = annotationDigest(canonicalAnnotationBaseline(after));
        const anchor = result.changed ? (await tx`SELECT sequence::text FROM document_screenshot_watermarks WHERE content_id=${id} AND generation=${proposal.generation} AND step_id=${proposal.stepId} AND actor_id=${auth.user_id}`)[0]?.sequence : null;
        await tx `INSERT INTO document_annotation_operations(actor_id,operation_id,project_id,content_id,step_id,asset_id,proposal_digest,state_digest,generation,revision,changed,before_baseline,after_baseline,causal_anchor) VALUES(${auth.user_id},${operationId}::uuid,${row.project_id},${id},${proposal.stepId},${proposal.assetId},${proposalDigest},${stateDigest},${proposal.generation},${result.revision},${result.changed},${result.changed ? JSON.stringify(before) : null}::text::jsonb,${result.changed ? JSON.stringify(after) : null}::text::jsonb,${anchor}::bigint)`;
        await finish(tx, auth, assertOwner);
        const saved = current({ ...row, revision: result.revision, encoded_state: result.state }, id);
        return { operation: receipt((await operation(tx, auth, operationId))!), ...saved, recovered: false, update: result.changed ? update : null };
    });
}
