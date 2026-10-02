import { isDeepStrictEqual } from "node:util";
import type { SQL, TransactionSQL } from 'bun';
import * as Y from 'yjs';
import { createId, canonicalDocumentHeaderProposal, canonicalInitialDocumentHeader, documentHeaderRecords, createDocumentHeader, removeDocumentHeader, restoreDocumentHeader, DocumentMoveConflict, type DocumentHeaderProposal, type DocumentHeaderOperation, type DocumentHeader } from '@ossie/shared';
import { ApiError, authenticatedMutation, assertCurrentSession, type Session } from './core';
import { screenshotAuthority as authority, screenshotCurrent as current } from './document-screenshot';
import { collaborationScratch, persistCollaborationDraft } from './collaboration-store';
import { extensionDigest } from './extension-protocol';
export function headerProposal(contentId: string, body: Record<string, unknown>): DocumentHeaderProposal {
    try {
        if (Object.hasOwn(body, 'contentId'))
            throw new Error();
        const { contentId: _id, ...proposal } = JSON.parse(canonicalDocumentHeaderProposal({ contentId, ...body } as DocumentHeaderProposal & {
            contentId: string;
        }));
        return proposal;
    }
    catch {
        throw new ApiError(422, 'Submit the exact named Header insertion fields.');
    }
}
type Row = DocumentHeaderOperation & {
    contentId: string | null;
    proposalDigest: string | null;
    initialHeader: DocumentHeader | null;
    causalAnchor: string | null;
    actorId: string;
};
async function prior(tx: TransactionSQL, actor: string, operationId: string): Promise<Row | undefined> {
    return (await tx `SELECT actor_id::text AS "actorId",operation_id::text AS "operationId",content_id::text AS "contentId",header_id::text AS "headerId",action,placement,header_digest AS "headerDigest",source_operation_id::text AS "sourceOperationId",generation,revision,proposal_digest AS "proposalDigest",initial_header AS "initialHeader",causal_anchor::text AS "causalAnchor" FROM document_header_operations WHERE actor_id=${actor} AND operation_id=${operationId}::uuid`)[0] as Row | undefined;
}
function receipt(row: Row): DocumentHeaderOperation {
    return { operationId: row.operationId, action: row.action, headerId: row.headerId, placement: row.placement, headerDigest: row.headerDigest, sourceOperationId: row.sourceOperationId, generation: row.generation, revision: row.revision };
}
function match(row: Row | undefined, id: string, generation: number, digest?: string) {
    if (row && !row.contentId)
        throw new ApiError(410, 'This Header insertion is no longer available.');
    if (row && (row.contentId !== id || row.generation !== generation || digest !== undefined && row.proposalDigest !== digest))
        throw new ApiError(409, 'This operation has another Header insertion proposal. Check its exact outcome.');
}
const conflict = () => new ApiError(409, 'This Header or its position changed. Keep it or explicitly Skip this insertion action.');
async function finish(tx: TransactionSQL, auth: Session, assertOwner: () => Promise<void>) {
    await assertOwner();
    await assertCurrentSession(tx, auth);
}
export async function readDocumentHeaderOperation(db: SQL, auth: Session, id: string, generation: number, operationId: string, assertOwner: () => Promise<void>) {
    return authenticatedMutation(db, auth, async (tx) => {
        const row = await authority(tx, auth, id), saved = await prior(tx, auth.user_id, operationId);
        match(saved, id, generation);
        if (!saved && row.generation !== generation)
            throw conflict();
        await finish(tx, auth, assertOwner);
        return { operation: saved ? receipt(saved) : null, ...current(row, id) };
    });
}
export async function commitDocumentHeaderOperation(db: SQL, auth: Session, id: string, operationId: string, proposal: DocumentHeaderProposal, roomRevision: number | null, assertOwner: () => Promise<void>) {
    return authenticatedMutation(db, auth, async (tx) => {
        await tx `SELECT pg_advisory_xact_lock(hashtextextended(${`${auth.user_id}:document-header:${operationId}`},0))`;
        const row = await authority(tx, auth, id), saved = await prior(tx, auth.user_id, operationId), digest = extensionDigest(canonicalDocumentHeaderProposal({ contentId: id, ...proposal }));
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
            throw new ApiError(503, 'Reconnect before changing Header insertions in this Draft.');
        if (proposal.expectedRevision !== null && proposal.expectedRevision !== row.revision)
            throw conflict();
        const previous = collaborationScratch(new Uint8Array(row.encoded_state)), doc = new Y.Doc();
        try {
            Y.applyUpdate(doc, previous.state);
            const vector = Y.encodeStateVector(doc), headerId = proposal.headerId ?? createId();
            let original: Row | undefined;
            if (proposal.action !== 'create') {
                original = await prior(tx, auth.user_id, proposal.sourceOperationId!);
                if (!original || original.contentId !== id || original.generation !== proposal.generation || original.headerId !== headerId || original.action !== 'create' || !original.initialHeader || !original.causalAnchor)
                    throw conflict();
                const latest = (await tx `SELECT actor_id,operation_id,action,placement FROM(
 SELECT actor_id::text,operation_id::text,action,placement,revision FROM document_header_operations WHERE content_id=${id} AND generation=${proposal.generation} AND header_id=${headerId}
 UNION ALL SELECT actor_id::text,operation_id::text,NULL::text,after_placement,revision FROM document_move_operations WHERE content_id=${id} AND generation=${proposal.generation} AND block_id=${headerId}) operations ORDER BY revision DESC LIMIT 1`)[0];
                const target = documentHeaderRecords(doc).find(record => record.id === headerId);
                if (!target || !target.managed || target.deleted !== (proposal.action === 'restore') || !isDeepStrictEqual(target.header, original.initialHeader) || extensionDigest(canonicalInitialDocumentHeader(headerId, original.initialHeader.title)) !== original.headerDigest || latest?.actor_id !== auth.user_id || latest.operation_id !== proposal.expectedOperationId || (proposal.action === 'restore' && (latest.action !== 'remove' || !isDeepStrictEqual(latest.placement, proposal.placement))))
                    throw conflict();
                // The original creation anchor never advances with later own actions. Both
                // native target effects and peer block moves remain barriers after round trips.
                if ((await tx `SELECT id FROM document_header_watermarks WHERE content_id=${id} AND generation=${proposal.generation} AND header_id=${headerId} AND actor_id<>${auth.user_id} AND sequence>${original.causalAnchor}::bigint LIMIT 1`)[0] || (await tx `SELECT id FROM document_move_operations WHERE content_id=${id} AND generation=${proposal.generation} AND block_id=${headerId} AND actor_id<>${auth.user_id} AND revision>${original.revision} LIMIT 1`)[0])
                    throw conflict();
            }
            let changed: ReturnType<typeof createDocumentHeader>;
            try {
                changed = proposal.action === 'create' ? createDocumentHeader(doc, headerId, proposal.title!, proposal.placement, {}) : proposal.action === 'remove' ? removeDocumentHeader(doc, headerId, proposal.placement, {}) : restoreDocumentHeader(doc, headerId, proposal.placement, {});
            }
            catch (error) {
                if (error instanceof DocumentMoveConflict)
                    throw conflict();
                throw new ApiError(422, 'This Header title or position is invalid.');
            }
            const next = collaborationScratch(Y.encodeStateAsUpdate(doc)), update = Y.encodeStateAsUpdate(doc, vector), headerDigest = original?.headerDigest ?? extensionDigest(canonicalInitialDocumentHeader(headerId, changed.header.title));
            const committed = await persistCollaborationDraft(tx, auth, id, proposal.generation, row, previous, next, `content.draft.header_${proposal.action}d`, { headerId, action: proposal.action, placement: changed.placement });
            if (!committed.changed)
                throw conflict();
            const anchor = proposal.action === 'create' ? (await tx `SELECT sequence::text FROM document_header_watermarks WHERE content_id=${id} AND generation=${proposal.generation} AND header_id=${headerId} AND actor_id=${auth.user_id}`)[0]?.sequence : null;
            if (proposal.action === 'create' && !anchor)
                throw conflict();
            await tx `INSERT INTO document_header_operations(actor_id,operation_id,project_id,content_id,generation,header_id,action,placement,header_digest,proposal_digest,revision,source_operation_id,initial_header,causal_anchor) VALUES(${auth.user_id},${operationId}::uuid,${row.project_id},${id},${proposal.generation},${headerId},${proposal.action},${JSON.stringify(changed.placement)}::text::jsonb,${headerDigest},${digest},${committed.revision},${proposal.sourceOperationId}::uuid,${proposal.action === 'create' ? JSON.stringify(changed.header) : null}::text::jsonb,${anchor}::bigint)`;
            await finish(tx, auth, assertOwner);
            return { operation: receipt((await prior(tx, auth.user_id, operationId))!), ...current({ ...row, revision: committed.revision, encoded_state: committed.state }, id), recovered: false, update };
        }
        finally {
            doc.destroy();
        }
    });
}
