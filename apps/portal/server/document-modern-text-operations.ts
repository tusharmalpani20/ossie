import { prepareDocumentBlockDuplicate } from './document-block-duplication';
import { foreignContainingSectionEffect } from "./document-section-effects";
import { isDeepStrictEqual } from "node:util";
import type { SQL, TransactionSQL } from 'bun';
import * as Y from 'yjs';
import { createId, canonicalDocumentTextProposal, documentTextRecords, createDocumentText, removeDocumentText, restoreDocumentText, DocumentMoveConflict, type DocumentTextProposal, type DocumentTextOperation, type DraftBody } from '@ossie/shared';
import { ApiError, authenticatedMutation, assertCurrentSession, type Session } from './core';
import { screenshotAuthority as authority, screenshotCurrent as current } from './document-screenshot';
import { collaborationScratch, persistCollaborationDraft } from './collaboration-store';
import { extensionDigest } from './extension-protocol';
export function modernTextProposal(body: Record<string, unknown>): DocumentTextProposal {
    try {
        const proposal = JSON.parse(canonicalDocumentTextProposal(body as DocumentTextProposal));
        return proposal;
    }
    catch {
        throw new ApiError(422, 'Submit the exact text action fields.');
    }
}
type Row = Omit<DocumentTextOperation, "duplicateSource"> & {
    duplicateSource: import("@ossie/shared").DocumentBlockDuplicateSource | null;
    contentId: string | null;
    proposalDigest: string | null;
    initialBody: DraftBody | null;
    causalAnchor: string | null;
    actorId: string;
    protocol: string | null;
};
async function prior(tx: TransactionSQL, actor: string, operationId: string): Promise<Row | undefined> {
    return (await tx `SELECT duplicate_source AS "duplicateSource",actor_id::text AS "actorId",operation_id::text AS "operationId",content_id::text AS "contentId",block_id::text AS "blockId",protocol,action,placement,body_digest AS "bodyDigest",source_operation_id::text AS "sourceOperationId",generation,revision,proposal_digest AS "proposalDigest",initial_body AS "initialBody",causal_anchor::text AS "causalAnchor" FROM document_text_operations WHERE actor_id=${actor} AND operation_id=${operationId}::uuid`)[0] as Row | undefined;
}
function receipt(row: Row) {
    return { operationId: row.operationId, action: row.action, blockId: row.blockId, placement: row.placement, bodyDigest: row.bodyDigest, ...(row.protocol === 'modern' ? { sourceOperationId: row.sourceOperationId } : {}), generation: row.generation, revision: row.revision, ...(row.action === "duplicate" && row.duplicateSource ? { duplicateSource: row.duplicateSource } : {}) };
}
function match(row: Row | undefined, id: string, generation: number, digest?: string) {
    if (row && !row.contentId)
        throw new ApiError(410, 'This text action is no longer available.');
    if (row && (row.contentId !== id || row.generation !== generation || digest !== undefined && row.proposalDigest !== digest))
        throw new ApiError(409, 'This operation has another text proposal. Check its exact outcome.');
}
const conflict = () => new ApiError(409, 'This text or its position changed. Keep it or explicitly Skip this text action.');
async function finish(tx: TransactionSQL, auth: Session, assertOwner: () => Promise<void>) {
    await assertOwner();
    await assertCurrentSession(tx, auth);
}
export async function readDocumentTextOperation(db: SQL, auth: Session, id: string, generation: number, operationId: string, assertOwner: () => Promise<void>) {
    return authenticatedMutation(db, auth, async (tx) => {
        const row = await authority(tx, auth, id), saved = await prior(tx, auth.user_id, operationId);
        match(saved, id, generation);
        if (!saved && row.generation !== generation)
            throw conflict();
        await finish(tx, auth, assertOwner);
        return { operation: saved ? receipt(saved) : null, ...current(row, id) };
    });
}
export async function commitDocumentTextOperation(db: SQL, auth: Session, id: string, operationId: string, proposal: DocumentTextProposal, roomRevision: number | null, assertOwner: () => Promise<void>) {
    return authenticatedMutation(db, auth, async (tx) => {
        await tx `SELECT pg_advisory_xact_lock(hashtextextended(${`${auth.user_id}:document-text:${operationId}`},0))`;
        const row = await authority(tx, auth, id), saved = await prior(tx, auth.user_id, operationId), digest = extensionDigest(JSON.stringify({ contentId: id, ...JSON.parse(canonicalDocumentTextProposal(proposal)) }));
        match(saved, id, proposal.generation, digest);
        if (saved && saved.protocol !== 'modern')
            throw conflict();
        // Current authority precedes recovery. Immutable receipt precedes generation
        // and loaded-room fences so earlier confirmed outcomes remain recoverable.
        if (saved) {
            await finish(tx, auth, assertOwner);
            return { operation: receipt(saved), ...current(row, id), recovered: true, update: null };
        }
        if (row.generation !== proposal.generation)
            throw conflict();
        if (roomRevision === null || roomRevision !== row.revision)
            throw new ApiError(503, 'Reconnect before changing texts in this Draft.');
        if (proposal.expectedRevision !== null && proposal.expectedRevision !== row.revision)
            throw conflict();
        const previous = collaborationScratch(new Uint8Array(row.encoded_state)), doc = new Y.Doc();
        try {
            Y.applyUpdate(doc, previous.state);
            const vector = Y.encodeStateVector(doc), blockId = proposal.action === 'duplicate' ? createId() : proposal.blockId ?? createId();
            const duplication = proposal.action === 'duplicate' ? prepareDocumentBlockDuplicate(doc, blockId, proposal.blockId!, 'text', proposal.placement) : null;
            let original: Row | undefined;
            if (proposal.action === 'delete') {
                const target = documentTextRecords(doc).find(record => record.id === blockId);
                if (!target || target.deleted)
                    throw conflict();
            }
            if (proposal.action === 'remove' || proposal.action === 'restore') {
                original = await prior(tx, auth.user_id, proposal.sourceOperationId!);
                if (!original || original.contentId !== id || original.generation !== proposal.generation || original.blockId !== blockId || !['create', 'delete', 'duplicate'].includes(original.action) || original.protocol !== 'modern' || !original.initialBody || !original.causalAnchor)
                    throw conflict();
                const latest = (await tx `SELECT actor_id,operation_id,action,placement FROM(
 SELECT actor_id::text,operation_id::text,action,placement,revision FROM document_text_operations WHERE content_id=${id} AND generation=${proposal.generation} AND block_id=${blockId}
 UNION ALL SELECT actor_id::text,operation_id::text,NULL::text,after_placement,revision FROM document_move_operations WHERE content_id=${id} AND generation=${proposal.generation} AND block_id=${blockId}) operations ORDER BY revision DESC LIMIT 1`)[0];
                const target = documentTextRecords(doc).find(record => record.id === blockId);
                const restorable = latest?.action === 'remove' || original.action === 'delete' && latest?.action === 'delete' && latest.operation_id === original.operationId;
                if (!target || !target.managed || target.deleted !== (proposal.action === 'restore') || !isDeepStrictEqual(target.body, original.initialBody) || extensionDigest(JSON.stringify(target.body)) !== original.bodyDigest || latest?.actor_id !== auth.user_id || latest.operation_id !== proposal.expectedOperationId || (proposal.action === 'restore' && (!restorable || !isDeepStrictEqual(latest.placement, proposal.placement))))
                    throw conflict();
                // The original action anchor never advances with later own actions. Both
                // native target effects and peer block moves remain barriers after round trips.
                if(await foreignContainingSectionEffect(tx,id,proposal.generation,blockId,auth.user_id,original.revision))throw conflict();
                if ((await tx `SELECT id FROM document_text_watermarks WHERE content_id=${id} AND generation=${proposal.generation} AND block_id=${blockId} AND actor_id<>${auth.user_id} AND sequence>${original.causalAnchor}::bigint LIMIT 1`)[0] || (await tx `SELECT id FROM (SELECT id FROM document_move_operations WHERE content_id=${id} AND generation=${proposal.generation} AND block_id=${blockId} AND actor_id<>${auth.user_id} AND revision>${original.revision}
 UNION ALL SELECT id FROM document_text_operations WHERE content_id=${id} AND generation=${proposal.generation} AND block_id=${blockId} AND actor_id<>${auth.user_id} AND revision>${original.revision}) foreign_effects LIMIT 1`)[0])
                    throw conflict();
            }
            let changed: ReturnType<typeof createDocumentText>;
            try {
                changed = duplication ? { placement: duplication.placement, body: (duplication.block as import('@ossie/shared').DocumentText).body } : proposal.action === 'create' ? createDocumentText(doc, blockId, proposal.placement, {}) : (proposal.action === 'remove' || proposal.action === 'delete') ? removeDocumentText(doc, blockId, proposal.placement, {}) : restoreDocumentText(doc, blockId, proposal.placement, {});
            }
            catch (error) {
                if (error instanceof DocumentMoveConflict)
                    throw conflict();
                throw new ApiError(422, 'This text type or position is invalid.');
            }
            const next = collaborationScratch(Y.encodeStateAsUpdate(doc)), update = Y.encodeStateAsUpdate(doc, vector), bodyDigest = original?.bodyDigest ?? extensionDigest(JSON.stringify(changed.body));
            const auditOperation = original?.action === 'duplicate'
                ? `content.draft.text_duplication_${proposal.action === 'restore' ? 'redone' : 'undone'}`
                : original?.action === 'delete'
                ? `content.draft.text_deletion_${proposal.action === 'restore' ? 'undone' : 'redone'}`
                : `content.draft.text_${proposal.action}d`;
            const committed = await persistCollaborationDraft(tx, auth, id, proposal.generation, row, previous, next, auditOperation, { blockId, action: proposal.action, placement: changed.placement });
            if (!committed.changed)
                throw conflict();
            const originalAction = ['create', 'delete', 'duplicate'].includes(proposal.action);
            const anchor = originalAction ? (await tx `SELECT sequence::text FROM document_text_watermarks WHERE content_id=${id} AND generation=${proposal.generation} AND block_id=${blockId} AND actor_id=${auth.user_id}`)[0]?.sequence : null;
            if (originalAction && !anchor)
                throw conflict();
            await tx `INSERT INTO document_text_operations(duplicate_source,actor_id,operation_id,project_id,content_id,generation,block_id,protocol,action,placement,body_digest,proposal_digest,revision,source_operation_id,initial_body,causal_anchor) VALUES(${duplication ? JSON.stringify(duplication.duplicateSource) : null}::text::jsonb,${auth.user_id},${operationId}::uuid,${row.project_id},${id},${proposal.generation},${blockId},'modern',${proposal.action},${JSON.stringify(changed.placement)}::text::jsonb,${bodyDigest},${digest},${committed.revision},${proposal.sourceOperationId}::uuid,${originalAction ? JSON.stringify(changed.body) : null}::text::jsonb,${anchor}::bigint)`;
            await finish(tx, auth, assertOwner);
            return { operation: receipt((await prior(tx, auth.user_id, operationId))!), ...current({ ...row, revision: committed.revision, encoded_state: committed.state }, id), recovered: false, update };
        }
        finally {
            doc.destroy();
        }
    });
}
