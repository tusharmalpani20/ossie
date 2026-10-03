import { foreignContainingSectionEffect } from "./document-section-effects";
import { modernTextProposal, readDocumentTextOperation as readModernOrLegacyText, commitDocumentTextOperation as commitModernText } from "./document-modern-text-operations";
import type { DocumentTextProposal } from "@ossie/shared";
import { screenshotAuthority } from "./document-screenshot";
import type { SQL, TransactionSQL } from "bun";
import * as Y from "yjs";
import { createId, decodeDraft, createDocumentText, removeDocumentText, restoreDocumentText, documentTextRecords, DocumentMoveConflict, type DocumentBlockPlacement } from "@ossie/shared";
import { ApiError, assertCurrentSession, authenticatedMutation, type Session } from "./core";
import { requiredDraftId } from "./content-validation";
import { readContent } from "./content-store";
import { extensionDigest } from "./extension-protocol";
import { collaborationScratch, persistCollaborationDraft } from "./collaboration-store";
import { documentPlacement, moveGeneration, moveOperationId } from "./document-moves";
export type LegacyTextProposal = {
    generation: number;
    action: "create" | "remove" | "restore";
    blockId: string | null;
    placement: DocumentBlockPlacement;
    expectedRevision: number | null;
    expectedOperationId: string | null;
    expectedBodyDigest: string | null;
};
export type TextProposal = LegacyTextProposal | DocumentTextProposal;
export function textProposal(body: Record<string, unknown>): TextProposal {
    if (Object.hasOwn(body, "sourceOperationId")) return modernTextProposal(body);
    const fields = ["generation", "action", "blockId", "placement", "expectedRevision", "expectedOperationId", "expectedBodyDigest"];
    if (Object.keys(body).length !== fields.length || Object.keys(body).some(key => !fields.includes(key)))
        throw new ApiError(422, "Submit the exact supported Text fields.");
    const generation = moveGeneration(body.generation), placement = documentPlacement(body.placement);
    if (body.action === "create" && body.blockId === null && Number.isSafeInteger(body.expectedRevision) && Number(body.expectedRevision) >= 1 && body.expectedOperationId === null && body.expectedBodyDigest === null)
        return { generation, action: "create", blockId: null, placement, expectedRevision: Number(body.expectedRevision), expectedOperationId: null, expectedBodyDigest: null };
    if ((body.action === "remove" || body.action === "restore") && typeof body.blockId === "string" && body.expectedRevision === null && typeof body.expectedOperationId === "string" && typeof body.expectedBodyDigest === "string" && /^[0-9a-f]{64}$/.test(body.expectedBodyDigest))
        return { generation, action: body.action, blockId: requiredDraftId(body.blockId), placement, expectedRevision: null, expectedOperationId: moveOperationId(body.expectedOperationId), expectedBodyDigest: body.expectedBodyDigest };
    throw new ApiError(422, "Choose a valid Text insertion or history guard.");
}
type TextRow = {
    protocol: string | null;
    content_id: string | null;
    generation: number | null;
    blockId: string | null;
    action: TextProposal["action"] | null;
    placement: DocumentBlockPlacement | null;
    bodyDigest: string | null;
    proposal_digest: string | null;
    operationId: string;
    revision: number | null;
};
async function priorOperation(tx: TransactionSQL, auth: Session, id: string) {
    return (await tx `SELECT protocol,content_id::text,generation,block_id::text AS "blockId",action,placement,body_digest AS "bodyDigest",proposal_digest,operation_id::text AS "operationId",revision
  FROM document_text_operations WHERE actor_id=${auth.user_id} AND operation_id=${id}::uuid`)[0] as TextRow | undefined;
}
function receipt(row: TextRow | undefined) { return row ? { operationId: row.operationId, action: row.action, blockId: row.blockId, placement: row.placement, bodyDigest: row.bodyDigest, generation: row.generation, revision: row.revision } : null; }
async function outcome(tx: TransactionSQL, id: string, state: Uint8Array, operation: TextRow | undefined) {
    const content = await readContent(tx, id);
    // Keep the complete legacy Content response while giving the room coordinator
    // a validated committed revision for its in-memory state.
    if (typeof content.revision !== "number" || !Number.isSafeInteger(content.revision) || content.revision < 1)
        throw new ApiError(500, "This Text's saved revision is unavailable.");
    return { operation: receipt(operation), content: { ...content, revision: content.revision }, draft: decodeDraft(state), stateBase64: Buffer.from(state).toString("base64") };
}
const stale = () => new ApiError(409, "This Text or its position changed. Review the current Draft before changing its history.");
export async function readDocumentTextOperation(db: SQL, auth: Session, id: string, generation: number, operationId: string, assertOwner: () => Promise<void>) {
    return readModernOrLegacyText(db, auth, id, generation, operationId, assertOwner);
}
export async function commitDocumentTextOperation(db: SQL, auth: Session, id: string, operationId: string, proposal: TextProposal, roomRevision: number | null, assertOwner: () => Promise<void>) {
    if ("sourceOperationId" in proposal) return commitModernText(db, auth, id, operationId, proposal, roomRevision, assertOwner);
    return authenticatedMutation(db, auth, async (tx) => {
        await tx `SELECT pg_advisory_xact_lock(hashtextextended(${`${auth.user_id}:document-text:${operationId}`},0))`;
        const row = await screenshotAuthority(tx, auth, id), prior = await priorOperation(tx, auth, operationId);
        if (prior && !prior.content_id)
            throw new ApiError(410, "This Text operation is no longer available.");
        const digest = extensionDigest(JSON.stringify({ contentId: id, ...proposal }));
        if (prior) {
            if (prior.protocol !== "legacy" || prior.content_id !== id || prior.generation !== proposal.generation || prior.proposal_digest !== digest)
                throw new ApiError(409, "This operation has another Text proposal. Check its saved outcome.");
            const result = await outcome(tx, id, new Uint8Array(row.encoded_state), prior);
            await assertCurrentSession(tx, auth);
            await assertOwner();
            return { ...result, recovered: true, update: null };
        }
        if (row.generation !== proposal.generation) throw stale();
        if (roomRevision === null) throw new ApiError(503, "Reconnect before changing this Text.");
        if (row.kind !== "document" || row.revision !== roomRevision)
            throw stale();
        if (proposal.expectedRevision !== null && row.revision !== proposal.expectedRevision)
            throw stale();
        const previous = collaborationScratch(new Uint8Array(row.encoded_state)), doc = new Y.Doc();
        try {
            Y.applyUpdate(doc, previous.state);
            const vector = Y.encodeStateVector(doc), blockId = proposal.blockId ?? createId();
            if (proposal.action !== "create") {
                // Only the immutable creation digest permits insertion Undo;
                // a caller cannot replace it with a hash of peer-written prose.
                const original = (await tx `SELECT actor_id::text,body_digest,revision FROM document_text_operations WHERE content_id=${id} AND generation=${proposal.generation} AND block_id=${blockId} AND action='create' AND protocol='legacy'`)[0];
                // Both move and lifecycle receipts advance the structural guard.
                const latest = (await tx `SELECT actor_id,operation_id,action,placement FROM (
          SELECT actor_id::text,operation_id::text,action,placement,revision FROM document_text_operations WHERE content_id=${id} AND generation=${proposal.generation} AND block_id=${blockId}
          UNION ALL SELECT actor_id::text,operation_id::text,NULL::text AS action,after_placement AS placement,revision FROM document_move_operations WHERE content_id=${id} AND generation=${proposal.generation} AND block_id=${blockId}) operations ORDER BY revision DESC LIMIT 1`)[0];
                const block = documentTextRecords(doc).find(record => record.id === blockId);
                if (!original || original.actor_id !== auth.user_id || original.body_digest !== proposal.expectedBodyDigest
                    || !latest || latest.actor_id !== auth.user_id || latest.operation_id !== proposal.expectedOperationId
                    || (proposal.action === "restore" && (latest.action !== "remove" || latest.placement.sectionId !== proposal.placement.sectionId || latest.placement.previousBlockId !== proposal.placement.previousBlockId || latest.placement.nextBlockId !== proposal.placement.nextBlockId))
                    || !block || block.deleted !== (proposal.action === "restore") || extensionDigest(JSON.stringify(block.body)) !== original.body_digest)
                    throw stale();
                if(await foreignContainingSectionEffect(tx,id,proposal.generation,blockId,auth.user_id,original.revision))throw stale();
            }
            let changed: ReturnType<typeof createDocumentText>;
            try {
                changed = proposal.action === "create" ? createDocumentText(doc, blockId, proposal.placement, {}) : proposal.action === "remove" ? removeDocumentText(doc, blockId, proposal.placement, {}) : restoreDocumentText(doc, blockId, proposal.placement, {});
            }
            catch (error) {
                if (error instanceof DocumentMoveConflict)
                    throw stale();
                throw new ApiError(422, "This Text position is invalid.");
            }
            const current = collaborationScratch(Y.encodeStateAsUpdate(doc)), update = Y.encodeStateAsUpdate(doc, vector), bodyDigest = extensionDigest(JSON.stringify(changed.body));
            const committed = await persistCollaborationDraft(tx, auth, id, proposal.generation, row, previous, current, `content.draft.text_${proposal.action}d`, { blockId, action: proposal.action, placement: changed.placement });
            if (!committed.changed)
                throw stale();
            await tx `INSERT INTO document_text_operations(actor_id,operation_id,project_id,content_id,generation,block_id,action,placement,body_digest,proposal_digest,revision)
        VALUES (${auth.user_id},${operationId}::uuid,${row.project_id},${id},${proposal.generation},${blockId},${proposal.action},${JSON.stringify(changed.placement)}::text::jsonb,${bodyDigest},${digest},${committed.revision})`;
            const result = await outcome(tx, id, committed.state, await priorOperation(tx, auth, operationId));
            await assertCurrentSession(tx, auth);
            await assertOwner();
            return { ...result, recovered: false, update };
        }
        finally {
            doc.destroy();
        }
    });
}
