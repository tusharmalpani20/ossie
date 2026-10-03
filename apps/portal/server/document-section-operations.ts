import { modernSectionProposal, commitDocumentSectionOperation as commitModernSection, readDocumentSectionOperation as readModernOrLegacySection } from "./document-modern-section-operations";
import type { DocumentSectionProposal } from "@ossie/shared";
import type { MediaStorage } from "./media-storage";
import { screenshotAuthority } from "./document-screenshot";
import type { SQL, TransactionSQL } from "bun";
import * as Y from "yjs";
import { createId, decodeDraft, createDocumentSection, removeDocumentSection, restoreDocumentSection, documentSectionRecords, DocumentMoveConflict, type DocumentSectionPlacement } from "@ossie/shared";
import { ApiError, assertCurrentSession, authenticatedMutation, type Session } from "./core";
import { requiredDraftId } from "./content-validation";
import { readContent } from "./content-store";
import { extensionDigest } from "./extension-protocol";
import { lockedDraft, collaborationScratch, persistCollaborationDraft } from "./collaboration-store";
import { moveGeneration, moveOperationId } from "./document-moves";
import { sectionPlacement } from "./document-section-moves";
export type LegacySectionProposal = {
    generation: number;
    action: "create" | "remove" | "restore";
    sectionId: string | null;
    title: string | null;
    placement: DocumentSectionPlacement;
    expectedRevision: number | null;
    expectedOperationId: string | null;
    expectedTitleDigest: string | null;
};
export type SectionProposal=LegacySectionProposal|DocumentSectionProposal;
export function sectionProposal(body: Record<string, unknown>): SectionProposal {
    if(Object.hasOwn(body,"sourceOperationId"))return modernSectionProposal(body);
    const fields = ["generation", "action", "sectionId", "title", "placement", "expectedRevision", "expectedOperationId", "expectedTitleDigest"];
    if (Object.keys(body).length !== fields.length || Object.keys(body).some(key => !fields.includes(key)))
        throw new ApiError(422, "Submit the exact supported Section fields.");
    const generation = moveGeneration(body.generation), placement = sectionPlacement(body.placement);
    const title = typeof body.title === "string" ? body.title.trim() : null;
    if (body.action === "create" && (!title || title.length > 255 || title.includes("\0")))
        throw new ApiError(422, "Enter a Section title of 1–255 characters.", { title: "Enter a Section title of 1–255 characters." });
    if (body.action === "create" && body.sectionId === null && Number.isSafeInteger(body.expectedRevision) && Number(body.expectedRevision) >= 1 && body.expectedOperationId === null && body.expectedTitleDigest === null)
        return { generation, action: "create", sectionId: null, title, placement, expectedRevision: Number(body.expectedRevision), expectedOperationId: null, expectedTitleDigest: null };
    if ((body.action === "remove" || body.action === "restore") && typeof body.sectionId === "string" && body.title === null && body.expectedRevision === null && typeof body.expectedOperationId === "string" && typeof body.expectedTitleDigest === "string" && /^[0-9a-f]{64}$/.test(body.expectedTitleDigest))
        return { generation, action: body.action, sectionId: requiredDraftId(body.sectionId), title: null, placement, expectedRevision: null, expectedOperationId: moveOperationId(body.expectedOperationId), expectedTitleDigest: body.expectedTitleDigest };
    throw new ApiError(422, "Choose a valid Section insertion or history guard.");
}
type SectionRow = {
    protocol:string|null;
    content_id: string | null;
    generation: number | null;
    sectionId: string | null;
    action: SectionProposal["action"] | null;
    placement: DocumentSectionPlacement | null;
    titleDigest: string | null;
    proposal_digest: string | null;
    operationId: string;
    revision: number | null;
};
async function priorOperation(tx: TransactionSQL, auth: Session, id: string) {
    return (await tx `SELECT protocol,content_id::text,generation,section_id::text AS "sectionId",action,placement,title_digest AS "titleDigest",proposal_digest,operation_id::text AS "operationId",revision
  FROM document_section_operations WHERE actor_id=${auth.user_id} AND operation_id=${id}::uuid`)[0] as SectionRow | undefined;
}
function receipt(row: SectionRow | undefined) { return row ? { operationId: row.operationId, action: row.action, sectionId: row.sectionId, placement: row.placement, titleDigest: row.titleDigest, generation: row.generation, revision: row.revision } : null; }
async function outcome(tx: TransactionSQL, id: string, state: Uint8Array, operation: SectionRow | undefined) { const content=await readContent(tx,id);
    if(typeof content.revision!=="number"||!Number.isSafeInteger(content.revision))throw new ApiError(500,"Saved revision is unavailable.");
    return { operation: receipt(operation), content:{...content,revision:content.revision}, draft: decodeDraft(state), stateBase64: Buffer.from(state).toString("base64") }; }
const stale = () => new ApiError(409, "This Section or its position changed. Review the current Draft before changing its history.");
export async function readDocumentSectionOperation(db: SQL, auth: Session, id: string, generation: number, operationId: string, assertOwner: () => Promise<void>) {
    return readModernOrLegacySection(db,auth,id,generation,operationId,assertOwner);
}
export async function commitDocumentSectionOperation(db: SQL, auth: Session, id: string, operationId: string, proposal: SectionProposal, roomRevision: number|null, assertOwner: () => Promise<void>, storage?:MediaStorage) {
    if("sourceOperationId" in proposal) {
        if(!storage)throw new ApiError(503,"Draft media verification is unavailable.");
        return commitModernSection(db,auth,id,operationId,proposal,storage,roomRevision,assertOwner);
    }
    return authenticatedMutation(db, auth, async (tx) => {
        await tx `SELECT pg_advisory_xact_lock(hashtextextended(${`${auth.user_id}:document-section:${operationId}`},0))`;
        const row = await screenshotAuthority(tx,auth,id), prior = await priorOperation(tx, auth, operationId);
        if (prior && !prior.content_id)
            throw new ApiError(410, "This Section operation is no longer available.");
        const digest = extensionDigest(JSON.stringify({ contentId: id, ...proposal }));
        if (prior) {
            if (prior.protocol!=="legacy" || prior.content_id !== id || prior.generation!==proposal.generation || prior.proposal_digest !== digest)
                throw new ApiError(409, "This operation has another Section proposal. Check its saved outcome.");
            const result = await outcome(tx, id, new Uint8Array(row.encoded_state), prior);
            await assertCurrentSession(tx, auth);
            await assertOwner();
            return { ...result, recovered: true, update: null };
        }
        if(row.generation!==proposal.generation)throw stale();
        if(roomRevision===null)throw new ApiError(503,"Reconnect before changing this Section.");
        if (row.kind !== "document" || row.revision !== roomRevision)
            throw stale();
        if (proposal.expectedRevision !== null && row.revision !== proposal.expectedRevision)
            throw stale();
        const previous = collaborationScratch(new Uint8Array(row.encoded_state)), doc = new Y.Doc();
        try {
            Y.applyUpdate(doc, previous.state);
            const vector = Y.encodeStateVector(doc), sectionId = proposal.sectionId ?? createId();
            if (proposal.action !== "create") {
                // Only the immutable creation digest permits insertion Undo;
                // a caller cannot replace it with a hash of a peer-edited title.
                const original = (await tx `SELECT actor_id::text,title_digest FROM document_section_operations WHERE content_id=${id} AND generation=${proposal.generation} AND section_id=${sectionId} AND action='create' AND protocol='legacy'`)[0];
                // Both move and lifecycle receipts advance the structural guard.
                const latest = (await tx `SELECT actor_id,operation_id,action,placement FROM (
          SELECT actor_id::text,operation_id::text,action,placement,revision FROM document_section_operations WHERE content_id=${id} AND generation=${proposal.generation} AND section_id=${sectionId}
          UNION ALL SELECT actor_id::text,operation_id::text,NULL::text AS action,after_placement AS placement,revision FROM document_section_move_operations WHERE content_id=${id} AND generation=${proposal.generation} AND section_id=${sectionId}) operations ORDER BY revision DESC LIMIT 1`)[0];
                const sectionRecord = documentSectionRecords(doc).find(record => record.id === sectionId);
                if (!original || original.actor_id !== auth.user_id || original.title_digest !== proposal.expectedTitleDigest
                    || !latest || latest.actor_id !== auth.user_id || latest.operation_id !== proposal.expectedOperationId
                    || (proposal.action === "restore" && (latest.action !== "remove" || latest.placement.previousSectionId !== proposal.placement.previousSectionId || latest.placement.nextSectionId !== proposal.placement.nextSectionId))
                    || !sectionRecord || sectionRecord.section.blocks.length || sectionRecord.deleted !== (proposal.action === "restore") || extensionDigest(sectionRecord.title) !== original.title_digest)
                    throw stale();
            }
            let changed: ReturnType<typeof createDocumentSection>;
            try {
                changed = proposal.action === "create" ? createDocumentSection(doc, sectionId, proposal.title!, proposal.placement, {}) : proposal.action === "remove" ? removeDocumentSection(doc, sectionId, proposal.placement, {}) : restoreDocumentSection(doc, sectionId, proposal.placement, {});
            }
            catch (error) {
                if (error instanceof DocumentMoveConflict)
                    throw stale();
                throw new ApiError(422, "This Section position is invalid.");
            }
            const current = collaborationScratch(Y.encodeStateAsUpdate(doc)), update = Y.encodeStateAsUpdate(doc, vector), titleDigest = extensionDigest(changed.title);
            const committed = await persistCollaborationDraft(tx, auth, id, proposal.generation, row, previous, current, `content.draft.section_${proposal.action}d`, { sectionId, action: proposal.action, placement: changed.placement });
            if (!committed.changed)
                throw stale();
            await tx `INSERT INTO document_section_operations(actor_id,operation_id,project_id,content_id,generation,section_id,action,placement,title_digest,proposal_digest,revision)
        VALUES (${auth.user_id},${operationId}::uuid,${row.project_id},${id},${proposal.generation},${sectionId},${proposal.action},${JSON.stringify(changed.placement)}::text::jsonb,${titleDigest},${digest},${committed.revision})`;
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
