import { createHash } from "node:crypto";
import type { SQL, TransactionSQL } from "bun";
import * as Y from "yjs";
import { canonicalAnnotationBaseline, canonicalReplacementProposal, canonicalReplacementState, editDraftLabel, type DocumentReplacementProposal, type DocumentReplacementOperation } from "@ossie/shared";
import { ApiError, assertCurrentSession, authenticatedMutation, type Session } from "./core";
import { collaborationScratch, persistCollaborationDraft } from "./collaboration-store";
import { unavailableContent } from "./content-validation";
import { annotationDigest, type AnnotationGuard } from "./document-annotations";
import { documentStep, screenshotAuthority, screenshotCurrent, screenshotStep, screenshotBaseline } from "./document-screenshot";
import { decodeMediaImage } from "./media-image";
import { readMediaFile, type MediaStorage } from "./media-storage";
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
};
async function operation(tx: TransactionSQL, auth: Session, operationId: string) {
    return (await tx `SELECT content_id::text AS "contentId",proposal_digest AS "proposalDigest",operation_id::text AS "operationId",
    step_id::text AS "stepId",source_asset_id::text AS "sourceAssetId",asset_id::text AS "assetId",generation,revision,
    state_digest AS "stateDigest",created_at AS "createdAt" FROM document_replacement_operations WHERE actor_id=${auth.user_id} AND operation_id=${operationId}::uuid`)[0] as OperationRow | undefined;
}
function receipt(row: OperationRow): DocumentReplacementOperation {
    return { operationId: row.operationId, stepId: row.stepId, sourceAssetId: row.sourceAssetId, assetId: row.assetId,
        generation: row.generation, revision: row.revision, stateDigest: row.stateDigest, createdAt: row.createdAt.toISOString() };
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
async function destination(tx: TransactionSQL, storage: MediaStorage, projectId: string, assetId: string) {
    // Destinations may be unused Library assets. Never require an existing Draft
    // claim, and never read the old screenshot as a replacement precondition.
    const asset = (await tx `SELECT id::text,title,alt_text AS "altText",mime_type AS "mimeType",width,height,
      filename,original_key,byte_size::float8 AS size,sha256 FROM media_assets WHERE project_id=${projectId} AND id=${assetId} FOR UPDATE`)[0];
    if (!asset)
        throw new ApiError(404, "This replacement screenshot is unavailable.");
    if (!Number.isSafeInteger(asset.size) || asset.size < 1 || !/^[0-9a-f]{64}$/i.test(asset.sha256))
        throw new ApiError(409, "The chosen screenshot's original is unavailable.");
    let bytes: Buffer;
    try {
        bytes = await readMediaFile(storage, asset.original_key, asset.size);
    }
    catch {
        throw new ApiError(409, "The chosen screenshot's original is unavailable.");
    }
    if (bytes.length !== asset.size)
        throw new ApiError(409, "The chosen screenshot's original is unavailable.");
    if (createHash("sha256").update(bytes).digest("hex") !== asset.sha256.toLowerCase())
        throw new ApiError(409, "The chosen screenshot's original is unavailable.");
    // Reuse complete accepted-format decoding and oriented dimensions. Retained
    // byte_size is authoritative even when today's upload cap is lower.
    const decoded = await decodeMediaImage(bytes, asset.mimeType, asset.filename);
    if (decoded.width !== asset.width || decoded.height !== asset.height)
        throw new ApiError(409, "The chosen screenshot's retained dimensions are unavailable.");
    return { id: asset.id as string, title: asset.title as string, width: asset.width as number,
        height: asset.height as number, mimeType: asset.mimeType as string, altText: asset.altText as string };
}
export async function reviewDocumentReplacement(db: SQL, storage: MediaStorage, auth: Session, id: string, stepId: string, generation: number, replacementAssetId: string, assertOwner: () => Promise<void>) {
    return authenticatedMutation(db, auth, async (tx) => {
        const row = await screenshotAuthority(tx, auth, id), saved = screenshotCurrent(row, id);
        if (row.generation !== generation)
            throw new ApiError(409, "This Draft changed generation. Reopen its current saved state.");
        const target = screenshotStep(saved.draft, stepId);
        if (target.assetId === replacementAssetId)
            throw new ApiError(422, "Choose a different screenshot.");
        const replacement = await destination(tx, storage, row.project_id, replacementAssetId);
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
            documentStep(saved.draft, guard.stepId);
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
        await destination(tx, storage, row.project_id, proposal.replacementAssetId);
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
        const stateDigest = annotationDigest(canonicalReplacementState({ assetId, ...screenshotBaseline(screenshotStep(next.draft, target.id)) }));
        await tx `INSERT INTO document_replacement_operations(actor_id,operation_id,project_id,content_id,step_id,source_asset_id,asset_id,proposal_digest,state_digest,generation,revision)
      VALUES(${auth.user_id},${operationId}::uuid,${row.project_id},${id},${target.id},${target.assetId},${assetId},${proposalDigest},${stateDigest},${proposal.generation},${result.revision})`;
        await finish(tx, auth, assertOwner);
        return { operation: receipt((await operation(tx, auth, operationId))!), ...screenshotCurrent({ ...row, revision: result.revision, encoded_state: result.state }, id), recovered: false, update };
    });
}
