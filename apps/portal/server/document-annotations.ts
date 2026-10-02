import type { SQL, TransactionSQL } from "bun";
import * as Y from "yjs";
import { createHash } from "node:crypto";
import { canonicalAnnotationBaseline, canonicalAnnotationProposal, editDraftLabel, type DocumentAnnotationProposal, type DocumentAnnotationOperation, type DocumentAnnotationStep, type DocumentDraft, type DocumentHistoryContext } from "@ossie/shared";
import { ApiError, assertCurrentSession, authenticatedMutation, type Session } from "./core";
import { contentAccess } from "./content-store";
import { unavailableContent } from "./content-validation";
import { collaborationScratch, lockedDraft, persistCollaborationDraft, type LockedCollaborationDraft } from "./collaboration-store";
import { readMediaFile, type MediaStorage } from "./media-storage";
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
};
async function authority(tx: TransactionSQL, auth: Session, id: string) {
    // Take the shared tenant/Project lock before reading the current generation.
    // Receipt recovery is authorized against current state, not its old room.
    await contentAccess(tx, auth, id);
    const current = (await tx `SELECT generation FROM contents WHERE id=${id}`)[0];
    const row = await lockedDraft(tx, auth, id, current.generation);
    if (row.kind !== "document")
        throw unavailableContent();
    return row;
}
function current(row: LockedCollaborationDraft, id: string) {
    const draft = collaborationScratch(new Uint8Array(row.encoded_state)).draft;
    if (draft.kind !== "document")
        throw unavailableContent();
    const content: DocumentHistoryContext = { id, projectId: row.project_id, kind: "document", title: draft.title, revision: row.revision, generation: row.generation };
    return { content, draft, stateBase64: Buffer.from(row.encoded_state).toString("base64") };
}
function step(draft: DocumentDraft, id: string): DocumentAnnotationStep {
    const block = draft.sections.flatMap(section => section.blocks).find(block => block.id === id);
    if (!block || block.type !== "step")
        throw unavailableContent();
    return { id: block.id, title: block.title, assetId: block.assetId, annotations: block.annotations, altText: block.altText, decorative: block.decorative === true, ...(block.crop ? { crop: block.crop } : {}) };
}
function baseline(value: DocumentAnnotationStep) { return { annotations: value.annotations, altText: value.altText, decorative: value.decorative, ...(value.crop ? { crop: value.crop } : {}) }; }
async function original(tx: TransactionSQL, storage: MediaStorage, row: LockedCollaborationDraft, id: string, target: DocumentAnnotationStep) {
    const asset = (await tx `SELECT width,height,original_key,byte_size::float8 AS size,sha256 FROM media_assets a WHERE a.id=${target.assetId} AND a.project_id=${row.project_id}
    AND EXISTS(SELECT 1 FROM media_references r WHERE r.asset_id=a.id AND r.project_id=${row.project_id} AND r.reference_kind='draft' AND r.reference_id=${id}) FOR UPDATE OF a`)[0];
    if (asset && Number.isSafeInteger(asset.size) && asset.size > 0 && /^[0-9a-f]{64}$/i.test(asset.sha256)) {
        try {
            // Retained original size is authoritative even if today's upload cap is lower.
            const bytes = await readMediaFile(storage, asset.original_key, asset.size);
            if (bytes.length === asset.size && createHash("sha256").update(bytes).digest("hex") === asset.sha256.toLowerCase())
                return { width: asset.width as number, height: asset.height as number };
        }
        catch { /* No paths or other private storage metadata escape this boundary. */ }
    }
    throw new ApiError(409, "This Step's protected screenshot is unavailable. Recover its original image before saving annotations.");
}
async function operation(tx: TransactionSQL, auth: Session, operationId: string) { return (await tx `SELECT content_id::text AS "contentId",proposal_digest AS "proposalDigest",operation_id::text AS "operationId",step_id::text AS "stepId",asset_id::text AS "assetId",generation,revision,state_digest AS "stateDigest",created_at AS "createdAt",changed FROM document_annotation_operations WHERE actor_id=${auth.user_id} AND operation_id=${operationId}::uuid`)[0] as OperationRow | undefined; }
function receipt(row: OperationRow): DocumentAnnotationOperation { return { operationId: row.operationId, stepId: row.stepId, assetId: row.assetId, generation: row.generation, revision: row.revision, stateDigest: row.stateDigest, createdAt: row.createdAt.toISOString(), changed: row.changed }; }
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
            step(saved.draft, guard.stepId);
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
        const stateDigest = annotationDigest(canonicalAnnotationBaseline(baseline(step(next.draft, proposal.stepId))));
        await tx `INSERT INTO document_annotation_operations(actor_id,operation_id,project_id,content_id,step_id,asset_id,proposal_digest,state_digest,generation,revision,changed) VALUES(${auth.user_id},${operationId}::uuid,${row.project_id},${id},${proposal.stepId},${proposal.assetId},${proposalDigest},${stateDigest},${proposal.generation},${result.revision},${result.changed})`;
        await finish(tx, auth, assertOwner);
        const saved = current({ ...row, revision: result.revision, encoded_state: result.state }, id);
        return { operation: receipt((await operation(tx, auth, operationId))!), ...saved, recovered: false, update: result.changed ? update : null };
    });
}
