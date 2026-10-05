import { prepareDocumentBlockDuplicate } from './document-block-duplication';
import { foreignContainingSectionEffect } from "./document-section-effects";
import { isDeepStrictEqual } from "node:util";
import type { SQL, TransactionSQL } from 'bun';
import * as Y from 'yjs';
import { createId, canonicalDocumentCalloutProposal, documentCalloutRecords, createDocumentCallout, removeDocumentCallout, restoreDocumentCallout, DocumentMoveConflict, type DocumentCalloutProposal, type DocumentCalloutOperation, type DocumentCallout } from '@ossie/shared';
import { ApiError, authenticatedMutation, assertCurrentSession, type Session } from './core';
import { screenshotAuthority as authority, screenshotCurrent as current } from './document-screenshot';
import { collaborationScratch, persistCollaborationDraft } from './collaboration-store';
import { extensionDigest } from './extension-protocol';
export function calloutProposal(contentId: string, body: Record<string, unknown>): DocumentCalloutProposal {
    try {
        if (Object.hasOwn(body, 'contentId'))
            throw new Error();
        const { contentId: _id, ...proposal } = JSON.parse(canonicalDocumentCalloutProposal({ contentId, ...body } as DocumentCalloutProposal & {
            contentId: string;
        }));
        return proposal;
    }
    catch {
        throw new ApiError(422, 'Submit the exact callout action fields.');
    }
}
type Row = Omit<DocumentCalloutOperation, "duplicateSource"> & {
    duplicateSource: import("@ossie/shared").DocumentBlockDuplicateSource | null;
    contentId: string | null;
    proposalDigest: string | null;
    initialBlock: DocumentCallout | null;
    causalAnchor: string | null;
    actorId: string;
};
async function prior(tx: TransactionSQL, actor: string, operationId: string): Promise<Row | undefined> {
    return (await tx `SELECT duplicate_source AS "duplicateSource",actor_id::text AS "actorId",operation_id::text AS "operationId",content_id::text AS "contentId",block_id::text AS "blockId",callout_type AS "calloutType",action,placement,block_digest AS "blockDigest",source_operation_id::text AS "sourceOperationId",generation,revision,proposal_digest AS "proposalDigest",initial_block AS "initialBlock",causal_anchor::text AS "causalAnchor" FROM document_callout_operations WHERE actor_id=${actor} AND operation_id=${operationId}::uuid`)[0] as Row | undefined;
}
function receipt(row: Row): DocumentCalloutOperation {
    return { operationId: row.operationId, action: row.action, blockId: row.blockId, calloutType: row.calloutType, placement: row.placement, blockDigest: row.blockDigest, sourceOperationId: row.sourceOperationId, generation: row.generation, revision: row.revision, ...(row.action === "duplicate" && row.duplicateSource ? { duplicateSource: row.duplicateSource } : {}) };
}
function match(row: Row | undefined, id: string, generation: number, digest?: string) {
    if (row && !row.contentId)
        throw new ApiError(410, 'This callout action is no longer available.');
    if (row && (row.contentId !== id || row.generation !== generation || digest !== undefined && row.proposalDigest !== digest))
        throw new ApiError(409, 'This operation has another callout proposal. Check its exact outcome.');
}
const conflict = () => new ApiError(409, 'This callout or its position changed. Keep it or explicitly Skip this callout action.');
async function finish(tx: TransactionSQL, auth: Session, assertOwner: () => Promise<void>) {
    await assertOwner();
    await assertCurrentSession(tx, auth);
}
export async function readDocumentCalloutOperation(db: SQL, auth: Session, id: string, generation: number, operationId: string, assertOwner: () => Promise<void>) {
    return authenticatedMutation(db, auth, async (tx) => {
        const row = await authority(tx, auth, id), saved = await prior(tx, auth.user_id, operationId);
        match(saved, id, generation);
        if (!saved && row.generation !== generation)
            throw conflict();
        await finish(tx, auth, assertOwner);
        return { operation: saved ? receipt(saved) : null, ...current(row, id) };
    });
}
export async function commitDocumentCalloutOperation(db: SQL, auth: Session, id: string, operationId: string, proposal: DocumentCalloutProposal, roomRevision: number | null, assertOwner: () => Promise<void>) {
    return authenticatedMutation(db, auth, async (tx) => {
        await tx `SELECT pg_advisory_xact_lock(hashtextextended(${`${auth.user_id}:document-callout:${operationId}`},0))`;
        const row = await authority(tx, auth, id), saved = await prior(tx, auth.user_id, operationId), digest = extensionDigest(canonicalDocumentCalloutProposal({ contentId: id, ...proposal }));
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
            throw new ApiError(503, 'Reconnect before changing callouts in this Draft.');
        if (proposal.expectedRevision !== null && proposal.expectedRevision !== row.revision)
            throw conflict();
        const previous = collaborationScratch(new Uint8Array(row.encoded_state)), doc = new Y.Doc();
        try {
            Y.applyUpdate(doc, previous.state);
            const vector = Y.encodeStateVector(doc), blockId = proposal.action === 'duplicate' ? createId() : proposal.blockId ?? createId();
            const duplication = proposal.action === 'duplicate' ? prepareDocumentBlockDuplicate(doc, blockId, proposal.blockId!, proposal.calloutType, proposal.placement) : null;
            let original: Row | undefined;
            if (proposal.action === 'delete') {
                const target = documentCalloutRecords(doc).find(record => record.id === blockId);
                if (!target || !target.managed || target.deleted || target.block.type !== proposal.calloutType)
                    throw conflict();
            }
            if (proposal.action === 'remove' || proposal.action === 'restore') {
                original = await prior(tx, auth.user_id, proposal.sourceOperationId!);
                if (!original || original.contentId !== id || original.generation !== proposal.generation || original.blockId !== blockId || !['create', 'delete', 'duplicate'].includes(original.action) || original.calloutType !== proposal.calloutType || !original.initialBlock || !original.causalAnchor)
                    throw conflict();
                const latest = (await tx `SELECT actor_id,operation_id,action,placement FROM(
 SELECT actor_id::text,operation_id::text,action,placement,revision FROM document_callout_operations WHERE content_id=${id} AND generation=${proposal.generation} AND block_id=${blockId}
 UNION ALL SELECT actor_id::text,operation_id::text,NULL::text,after_placement,revision FROM document_move_operations WHERE content_id=${id} AND generation=${proposal.generation} AND block_id=${blockId}) operations ORDER BY revision DESC LIMIT 1`)[0];
                const target = documentCalloutRecords(doc).find(record => record.id === blockId);
                const restorable = latest?.action === 'remove' || original.action === 'delete' && latest?.action === 'delete' && latest.operation_id === original.operationId;
                if (!target || !target.managed || target.deleted !== (proposal.action === 'restore') || !isDeepStrictEqual(target.block, original.initialBlock) || extensionDigest(JSON.stringify(target.block)) !== original.blockDigest || latest?.actor_id !== auth.user_id || latest.operation_id !== proposal.expectedOperationId || (proposal.action === 'restore' && (!restorable || !isDeepStrictEqual(latest.placement, proposal.placement))))
                    throw conflict();
                // The original action anchor never advances with later own actions. Both
                // native target effects and peer block moves remain barriers after round trips.
                if(await foreignContainingSectionEffect(tx,id,proposal.generation,blockId,auth.user_id,original.revision))throw conflict();
                if ((await tx `SELECT id FROM document_callout_watermarks WHERE content_id=${id} AND generation=${proposal.generation} AND block_id=${blockId} AND actor_id<>${auth.user_id} AND sequence>${original.causalAnchor}::bigint LIMIT 1`)[0] || (await tx `SELECT id FROM (SELECT id FROM document_move_operations WHERE content_id=${id} AND generation=${proposal.generation} AND block_id=${blockId} AND actor_id<>${auth.user_id} AND revision>${original.revision}
 UNION ALL SELECT id FROM document_callout_operations WHERE content_id=${id} AND generation=${proposal.generation} AND block_id=${blockId} AND actor_id<>${auth.user_id} AND revision>${original.revision}) foreign_effects LIMIT 1`)[0])
                    throw conflict();
            }
            let changed: ReturnType<typeof createDocumentCallout>;
            try {
                changed = duplication ? { placement: duplication.placement, block: duplication.block as import('@ossie/shared').DocumentCallout } : proposal.action === 'create' ? createDocumentCallout(doc, blockId, proposal.calloutType, proposal.placement, {}) : (proposal.action === 'remove' || proposal.action === 'delete') ? removeDocumentCallout(doc, blockId, proposal.placement, {}) : restoreDocumentCallout(doc, blockId, proposal.placement, {});
            }
            catch (error) {
                if (error instanceof DocumentMoveConflict)
                    throw conflict();
                throw new ApiError(422, 'This callout type or position is invalid.');
            }
            const next = collaborationScratch(Y.encodeStateAsUpdate(doc)), update = Y.encodeStateAsUpdate(doc, vector), blockDigest = original?.blockDigest ?? extensionDigest(JSON.stringify(changed.block));
            const auditOperation = original?.action === 'duplicate'
                ? `content.draft.${proposal.calloutType}_duplication_${proposal.action === 'restore' ? 'redone' : 'undone'}`
                : original?.action === 'delete'
                ? `content.draft.${proposal.calloutType}_deletion_${proposal.action === 'restore' ? 'undone' : 'redone'}`
                : `content.draft.${proposal.calloutType}_${proposal.action}d`;
            const committed = await persistCollaborationDraft(tx, auth, id, proposal.generation, row, previous, next, auditOperation, { blockId, calloutType: proposal.calloutType, action: proposal.action, placement: changed.placement });
            if (!committed.changed)
                throw conflict();
            const originalAction = ['create', 'delete', 'duplicate'].includes(proposal.action);
            const anchor = originalAction ? (await tx `SELECT sequence::text FROM document_callout_watermarks WHERE content_id=${id} AND generation=${proposal.generation} AND block_id=${blockId} AND actor_id=${auth.user_id}`)[0]?.sequence : null;
            if (originalAction && !anchor)
                throw conflict();
            await tx `INSERT INTO document_callout_operations(duplicate_source,actor_id,operation_id,project_id,content_id,generation,block_id,callout_type,action,placement,block_digest,proposal_digest,revision,source_operation_id,initial_block,causal_anchor) VALUES(${duplication ? JSON.stringify(duplication.duplicateSource) : null}::text::jsonb,${auth.user_id},${operationId}::uuid,${row.project_id},${id},${proposal.generation},${blockId},${proposal.calloutType},${proposal.action},${JSON.stringify(changed.placement)}::text::jsonb,${blockDigest},${digest},${committed.revision},${proposal.sourceOperationId}::uuid,${originalAction ? JSON.stringify(changed.block) : null}::text::jsonb,${anchor}::bigint)`;
            await finish(tx, auth, assertOwner);
            return { operation: receipt((await prior(tx, auth.user_id, operationId))!), ...current({ ...row, revision: committed.revision, encoded_state: committed.state }, id), recovered: false, update };
        }
        finally {
            doc.destroy();
        }
    });
}
