import { prepareDocumentBlockDuplicate } from './document-block-duplication';
import { foreignContainingSectionEffect } from "./document-section-effects";
import { isDeepStrictEqual } from "node:util";
import type { SQL, TransactionSQL } from 'bun';
import * as Y from 'yjs';
import { createId, canonicalDocumentDividerProposal, canonicalInitialDocumentDivider, documentDividerRecords, createDocumentDivider, removeDocumentDivider, restoreDocumentDivider, DocumentMoveConflict, type DocumentDividerProposal, type DocumentDividerOperation } from '@ossie/shared';
import { ApiError, authenticatedMutation, assertCurrentSession, type Session } from './core';
import { screenshotAuthority as authority, screenshotCurrent as current } from './document-screenshot';
import { collaborationScratch, persistCollaborationDraft } from './collaboration-store';
import { extensionDigest } from './extension-protocol';
export function dividerProposal(contentId: string, body: Record<string, unknown>): DocumentDividerProposal {
    try {
        if (Object.hasOwn(body, 'contentId'))
            throw new Error();
        const { contentId: _id, ...proposal } = JSON.parse(canonicalDocumentDividerProposal({ contentId, ...body } as DocumentDividerProposal & {
            contentId: string;
        }));
        return proposal;
    }
    catch {
        throw new ApiError(422, 'Submit the exact Divider action fields.');
    }
}
type Row = Omit<DocumentDividerOperation, "duplicateSource"> & {
    duplicateSource: import("@ossie/shared").DocumentBlockDuplicateSource | null;
    contentId: string | null;
    proposalDigest: string | null;
    actorId: string;
};
async function prior(tx: TransactionSQL, actor: string, operationId: string): Promise<Row | undefined> {
    return (await tx `SELECT duplicate_source AS "duplicateSource",actor_id::text AS "actorId",operation_id::text AS "operationId",content_id::text AS "contentId",divider_id::text AS "dividerId",action,placement,divider_digest AS "dividerDigest",source_operation_id::text AS "sourceOperationId",generation,revision,proposal_digest AS "proposalDigest" FROM document_divider_operations WHERE actor_id=${actor} AND operation_id=${operationId}::uuid`)[0] as Row | undefined;
}
function receipt(row: Row): DocumentDividerOperation {
    return { operationId: row.operationId, action: row.action, dividerId: row.dividerId, placement: row.placement, dividerDigest: row.dividerDigest, sourceOperationId: row.sourceOperationId, generation: row.generation, revision: row.revision, ...(row.action === "duplicate" && row.duplicateSource ? { duplicateSource: row.duplicateSource } : {}) };
}
function match(row: Row | undefined, id: string, generation: number, digest?: string) {
    if (row && !row.contentId)
        throw new ApiError(410, 'This Divider insertion is no longer available.');
    if (row && (row.contentId !== id || row.generation !== generation || digest !== undefined && row.proposalDigest !== digest))
        throw new ApiError(409, 'This operation has another Divider insertion proposal. Check its exact outcome.');
}
const conflict = () => new ApiError(409, 'This Divider or its position changed. Review it or explicitly Skip this history action.');
async function finish(tx: TransactionSQL, auth: Session, assertOwner: () => Promise<void>) {
    await assertOwner();
    await assertCurrentSession(tx, auth);
}
export async function readDocumentDividerOperation(db: SQL, auth: Session, id: string, generation: number, operationId: string, assertOwner: () => Promise<void>) {
    return authenticatedMutation(db, auth, async (tx) => {
        const row = await authority(tx, auth, id), saved = await prior(tx, auth.user_id, operationId);
        match(saved, id, generation);
        if (!saved && row.generation !== generation)
            throw conflict();
        await finish(tx, auth, assertOwner);
        return { operation: saved ? receipt(saved) : null, ...current(row, id) };
    });
}
export async function commitDocumentDividerOperation(db: SQL, auth: Session, id: string, operationId: string, proposal: DocumentDividerProposal, roomRevision: number | null, assertOwner: () => Promise<void>) {
    return authenticatedMutation(db, auth, async (tx) => {
        await tx `SELECT pg_advisory_xact_lock(hashtextextended(${`${auth.user_id}:document-divider:${operationId}`},0))`;
        const row = await authority(tx, auth, id), saved = await prior(tx, auth.user_id, operationId), digest = extensionDigest(canonicalDocumentDividerProposal({ contentId: id, ...proposal }));
        match(saved, id, proposal.generation, digest);
        // Current authority precedes recovery. Immutable receipt precedes generation
        // and loaded-room fences so earlier confirmed outcomes remain recoverable.
        if (saved) {
            await finish(tx, auth, assertOwner);
            return { operation: receipt(saved), ...current(row, id), recovered: true, update: null };
        }
        if (row.generation !== proposal.generation)
            throw conflict();
        if (roomRevision === null || roomRevision !== row.revision)
            throw new ApiError(503, 'Reconnect before changing Divider insertions in this Draft.');
        if (proposal.expectedRevision !== null && proposal.expectedRevision !== row.revision)
            throw conflict();
        const previous = collaborationScratch(new Uint8Array(row.encoded_state)), doc = new Y.Doc();
        try {
            Y.applyUpdate(doc, previous.state);
            const vector = Y.encodeStateVector(doc), dividerId = proposal.action === 'duplicate' ? createId() : proposal.dividerId ?? createId();
            const duplication = proposal.action === 'duplicate' ? prepareDocumentBlockDuplicate(doc, dividerId, proposal.dividerId!, 'divider', proposal.placement) : null;
            let original: Row | undefined;
            if (proposal.action === 'remove' || proposal.action === 'restore') {
                original = await prior(tx, auth.user_id, proposal.sourceOperationId!);
                if (!original || original.contentId !== id || original.generation !== proposal.generation || original.dividerId !== dividerId || !['create', 'delete', 'duplicate'].includes(original.action))
                    throw conflict();
                const latest = (await tx `SELECT actor_id,operation_id,action,placement FROM(
 SELECT actor_id::text,operation_id::text,action,placement,revision FROM document_divider_operations WHERE content_id=${id} AND generation=${proposal.generation} AND divider_id=${dividerId}
 UNION ALL SELECT actor_id::text,operation_id::text,NULL::text,after_placement,revision FROM document_move_operations WHERE content_id=${id} AND generation=${proposal.generation} AND block_id=${dividerId}) operations ORDER BY revision DESC LIMIT 1`)[0];
                const target = documentDividerRecords(doc).find(record => record.id === dividerId);
                const restorable = latest?.action === 'remove' || (original.action === 'delete' && latest?.action === 'delete' && latest.operation_id === original.operationId);
                if (!target || !target.managed || target.deleted !== (proposal.action === 'restore') || extensionDigest(JSON.stringify(target.divider)) !== original.dividerDigest || extensionDigest(canonicalInitialDocumentDivider(dividerId)) !== original.dividerDigest || latest?.actor_id !== auth.user_id || latest.operation_id !== proposal.expectedOperationId || (proposal.action === 'restore' && (!restorable || !isDeepStrictEqual(latest.placement, proposal.placement))))
                    throw conflict();
                // A later own move cannot mask another actor's move or lifecycle
                // round trip. The original action's revision never advances.
                if(await foreignContainingSectionEffect(tx,id,proposal.generation,dividerId,auth.user_id,original.revision))throw conflict();
                if ((await tx `SELECT id FROM (
 SELECT id FROM document_move_operations WHERE content_id=${id} AND generation=${proposal.generation} AND block_id=${dividerId} AND actor_id<>${auth.user_id} AND revision>${original.revision}
 UNION ALL SELECT id FROM document_divider_operations WHERE content_id=${id} AND generation=${proposal.generation} AND divider_id=${dividerId} AND actor_id<>${auth.user_id} AND revision>${original.revision}) foreign_effects LIMIT 1`)[0])
                    throw conflict();
            }
            let changed: ReturnType<typeof createDocumentDivider>;
            try {
                changed = duplication ? { placement: duplication.placement, divider: duplication.block as import('@ossie/shared').DocumentDivider } : proposal.action === 'create' ? createDocumentDivider(doc, dividerId, proposal.placement, {}) : proposal.action === 'restore' ? restoreDocumentDivider(doc, dividerId, proposal.placement, {}) : removeDocumentDivider(doc, dividerId, proposal.placement, {});
            }
            catch (error) {
                if (error instanceof DocumentMoveConflict)
                    throw conflict();
                throw new ApiError(422, 'This Divider position is invalid.');
            }
            const next = collaborationScratch(Y.encodeStateAsUpdate(doc)), update = Y.encodeStateAsUpdate(doc, vector), dividerDigest = original?.dividerDigest ?? extensionDigest(canonicalInitialDocumentDivider(dividerId));
            const auditOperation = original?.action === 'duplicate'
                ? `content.draft.divider_duplication_${proposal.action === 'restore' ? 'redone' : 'undone'}`
                : original?.action === 'delete'
                ? `content.draft.divider_deletion_${proposal.action === 'restore' ? 'undone' : 'redone'}`
                : `content.draft.divider_${proposal.action}d`;
            const committed = await persistCollaborationDraft(tx, auth, id, proposal.generation, row, previous, next, auditOperation, { dividerId, action: proposal.action, sourceAction: original?.action ?? proposal.action, placement: changed.placement });
            if (!committed.changed)
                throw conflict();
            await tx `INSERT INTO document_divider_operations(duplicate_source,actor_id,operation_id,project_id,content_id,generation,divider_id,action,placement,divider_digest,proposal_digest,revision,source_operation_id) VALUES(${duplication ? JSON.stringify(duplication.duplicateSource) : null}::text::jsonb,${auth.user_id},${operationId}::uuid,${row.project_id},${id},${proposal.generation},${dividerId},${proposal.action},${JSON.stringify(changed.placement)}::text::jsonb,${dividerDigest},${digest},${committed.revision},${proposal.sourceOperationId}::uuid)`;
            await finish(tx, auth, assertOwner);
            return { operation: receipt((await prior(tx, auth.user_id, operationId))!), ...current({ ...row, revision: committed.revision, encoded_state: committed.state }, id), recovered: false, update };
        }
        finally {
            doc.destroy();
        }
    });
}
