import type { SQL, TransactionSQL } from "bun";
import * as Y from "yjs";
import { replacementState, canonicalAnnotationBaseline, canonicalRedactionProposal, canonicalRedactionState, editDraftLabel, type DocumentRedactionProposal, type DocumentRedactionOperation } from "@ossie/shared";
import { ApiError, assertCurrentSession, authenticatedMutation, type Session } from "./core";
import { collaborationScratch, persistCollaborationDraft } from "./collaboration-store";
import { unavailableContent } from "./content-validation";
import { annotationDigest, type AnnotationGuard } from "./document-annotations";
import { documentStep, retainedStep, screenshotAuthority, screenshotCurrent, screenshotStep, screenshotBaseline, protectedScreenshot } from "./document-screenshot";
import { inspectRedactionSource, renderRedaction } from "./media-redaction";
import { newStorageKey, writeMediaFile, type MediaStorage } from "./media-storage";
export function redactionProposal(contentId: string, body: Record<string, unknown>): DocumentRedactionProposal {
    try {
        if (Object.hasOwn(body, "contentId"))
            throw new Error("Untrusted scope");
        const { contentId: _id, ...proposal } = JSON.parse(canonicalRedactionProposal({ contentId, ...body } as DocumentRedactionProposal & {
            contentId: string;
        }));
        return proposal;
    }
    catch {
        throw new ApiError(422, "Review the redaction region, screenshot description and confirmation.");
    }
}
type OperationRow = Omit<DocumentRedactionOperation, "createdAt"> & {
    contentId: string | null;
    proposalDigest: string | null;
    createdAt: Date;
    beforeState: unknown;
    afterState: unknown;
};
async function operation(tx: TransactionSQL, auth: Session, operationId: string) {
    return (await tx `SELECT content_id::text AS "contentId",proposal_digest AS "proposalDigest",operation_id::text AS "operationId",
    step_id::text AS "stepId",source_asset_id::text AS "sourceAssetId",asset_id::text AS "assetId",generation,revision,
    state_digest AS "stateDigest",created_at AS "createdAt",before_state AS "beforeState",after_state AS "afterState" FROM document_redaction_operations WHERE actor_id=${auth.user_id} AND operation_id=${operationId}::uuid`)[0] as OperationRow | undefined;
}
function receipt(row: OperationRow): DocumentRedactionOperation {
    return { operationId: row.operationId, stepId: row.stepId, sourceAssetId: row.sourceAssetId, assetId: row.assetId,
        generation: row.generation, revision: row.revision, stateDigest: row.stateDigest, createdAt: row.createdAt.toISOString(), history: row.beforeState && row.afterState ? { before: replacementState(row.beforeState), after: replacementState(row.afterState) } : null };
}
function match(prior: OperationRow | undefined, id: string, guard: AnnotationGuard) {
    if (prior && !prior.contentId)
        throw new ApiError(410, "This redaction operation is no longer available.");
    if (prior && (prior.contentId !== id || prior.proposalDigest !== guard.proposalDigest || prior.stepId !== guard.stepId || prior.generation !== guard.generation))
        throw new ApiError(409, "This operation belongs to another redaction proposal. Check its exact saved outcome.");
}
async function finish(tx: TransactionSQL, auth: Session, assertOwner: () => Promise<void>) {
    await assertOwner();
    await assertCurrentSession(tx, auth);
}
export async function reviewDocumentRedaction(db: SQL, storage: MediaStorage, auth: Session, id: string, stepId: string, generation: number, assertOwner: () => Promise<void>) {
    return authenticatedMutation(db, auth, async (tx) => {
        const row = await screenshotAuthority(tx, auth, id), saved = screenshotCurrent(row, id);
        if (row.generation !== generation)
            throw new ApiError(409, "This Draft changed generation. Reopen its current saved state.");
        const target = screenshotStep(saved.draft, stepId), original = await protectedScreenshot(tx, storage, row, id, target);
        let source: Awaited<ReturnType<typeof inspectRedactionSource>>;
        try {
            source = await inspectRedactionSource(original.bytes);
        }
        catch {
            throw new ApiError(422, "This screenshot cannot be safely rendered within this deployment's image limits.");
        }
        if (source.width !== original.width || source.height !== original.height)
            throw new ApiError(409, "This screenshot's retained dimensions are unavailable.");
        await finish(tx, auth, assertOwner);
        return { content: saved.content, step: target, source: { width: source.width, height: source.height, pages: source.pages },
            baselineDigest: annotationDigest(canonicalAnnotationBaseline(screenshotBaseline(target))) };
    });
}
export async function readDocumentRedaction(db: SQL, auth: Session, id: string, operationId: string, guard: AnnotationGuard, assertOwner: () => Promise<void>) {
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
export async function commitDocumentRedaction(db: SQL, storage: MediaStorage, auth: Session, id: string, operationId: string, proposal: DocumentRedactionProposal, roomRevision: number | null, assertOwner: () => Promise<void>) {
    // Durable reservations precede the long session/tenant transaction. Rollback
    // leaves cleanup jobs; never nest a new pool transaction after taking locks.
    const keys = [newStorageKey(), newStorageKey()];
    await db.begin(async (tx) => {
        for (const key of keys)
            await tx `INSERT INTO media_file_cleanup(storage_key) VALUES (${key})`;
    });
    return authenticatedMutation(db, auth, async (tx) => {
        await tx `SELECT pg_advisory_xact_lock(hashtextextended(${`${auth.user_id}:document-redaction:${operationId}`},0))`;
        const row = await screenshotAuthority(tx, auth, id), prior = await operation(tx, auth, operationId);
        const proposalDigest = annotationDigest(canonicalRedactionProposal({ contentId: id, ...proposal }));
        match(prior, id, { generation: proposal.generation, stepId: proposal.stepId, proposalDigest });
        if (prior) {
            await tx `DELETE FROM media_file_cleanup WHERE storage_key IN (${keys[0]},${keys[1]})`;
            await finish(tx, auth, assertOwner);
            return { operation: receipt(prior), ...screenshotCurrent(row, id), recovered: true, update: null };
        }
        if (row.generation !== proposal.generation)
            throw new ApiError(409, "This Draft changed generation. Reopen its current saved state.");
        if (roomRevision === null || roomRevision !== row.revision)
            throw new ApiError(503, "Reconnect before creating a redacted copy for this Draft.");
        const previous = collaborationScratch(new Uint8Array(row.encoded_state));
        if (previous.draft.kind !== "document")
            throw unavailableContent();
        const target = screenshotStep(previous.draft, proposal.stepId);
        if (target.assetId !== proposal.assetId || annotationDigest(canonicalAnnotationBaseline(screenshotBaseline(target))) !== proposal.baselineDigest)
            throw new ApiError(409, "This Step's screenshot, annotations, viewport or description changed. Review its current saved state.");
        const original = await protectedScreenshot(tx, storage, row, id, target);
        const rendered = await renderRedaction(original.bytes, proposal.region, storage.maxFileBytes);
        if (rendered.width !== original.width || rendered.height !== original.height)
            throw new ApiError(409, "This screenshot's retained dimensions are unavailable.");
        const reserved = await tx `SELECT storage_key FROM media_file_cleanup WHERE storage_key IN (${keys[0]},${keys[1]}) ORDER BY storage_key FOR UPDATE`;
        if (reserved.length !== 2)
            throw new ApiError(503, "Image storage could not be confirmed. Check this redaction's saved outcome.");
        await assertCurrentSession(tx, auth);
        await writeMediaFile(storage, keys[0]!, rendered.bytes);
        await writeMediaFile(storage, keys[1]!, rendered.thumbnail);
        await assertCurrentSession(tx, auth);
        const extension = rendered.mimeType === "image/png" ? "png" : "webp", filename = `redacted-${target.id}.${extension}`;
        const assetId = (await tx `INSERT INTO media_assets(project_id,creator_id,filename,title,alt_text,mime_type,width,height,byte_size,sha256,original_key,thumbnail_key,source_type,source_asset_id)
      VALUES(${row.project_id},${auth.user_id},${filename},${"Redacted screenshot"},${proposal.altText},${rendered.mimeType},${rendered.width},${rendered.height},${rendered.bytes.length},${rendered.sha256},${keys[0]},${keys[1]},'derivative',${target.assetId}) RETURNING id::text`)[0].id as string;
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
            }, origin);
            update = Y.encodeStateAsUpdate(doc, vector);
            next = collaborationScratch(Y.encodeStateAsUpdate(doc));
        }
        finally {
            doc.destroy();
        }
        const result = await persistCollaborationDraft(tx, auth, id, proposal.generation, row, previous, next, "content.draft.redacted", {
            stepId: target.id, stepTitle: target.title, sourceAssetId: target.assetId, derivativeAssetId: assetId,
            region: proposal.region, annotationsRemoved: target.annotations.length, altText: target.altText !== proposal.altText, decorative: target.decorative !== proposal.decorative,
        });
        if (next.draft.kind !== "document")
            throw unavailableContent();
        const stateDigest = annotationDigest(canonicalRedactionState({ assetId, ...screenshotBaseline(screenshotStep(next.draft, target.id)) }));
        const before = replacementState({ assetId: target.assetId, ...screenshotBaseline(target) });
        const after = replacementState({ assetId, ...screenshotBaseline(screenshotStep(next.draft, target.id)) });
        const anchor = (await tx `SELECT sequence::text FROM document_screenshot_watermarks WHERE content_id=${id} AND generation=${proposal.generation} AND step_id=${target.id} AND actor_id=${auth.user_id}`)[0]?.sequence;
        await tx `INSERT INTO document_redaction_operations(actor_id,operation_id,project_id,content_id,step_id,source_asset_id,asset_id,proposal_digest,state_digest,generation,revision,before_state,after_state,causal_anchor)
      VALUES(${auth.user_id},${operationId}::uuid,${row.project_id},${id},${target.id},${target.assetId},${assetId},${proposalDigest},${stateDigest},${proposal.generation},${result.revision},${JSON.stringify(before)}::text::jsonb,${JSON.stringify(after)}::text::jsonb,${anchor}::bigint)`;
        await tx `DELETE FROM media_file_cleanup WHERE storage_key IN (${keys[0]},${keys[1]})`;
        await finish(tx, auth, assertOwner);
        return { operation: receipt((await operation(tx, auth, operationId))!), ...screenshotCurrent({ ...row, revision: result.revision, encoded_state: result.state }, id), recovered: false, update };
    });
}
