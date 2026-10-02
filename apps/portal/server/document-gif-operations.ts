import { isDeepStrictEqual } from "node:util";
import type { SQL, TransactionSQL } from 'bun';
import * as Y from 'yjs';
import { createId, canonicalDocumentGifProposal, canonicalInitialDocumentGif, documentGifRecords, createDocumentGif, removeDocumentGif, restoreDocumentGif, DocumentMoveConflict, type DocumentGifProposal, type DocumentGifOperation } from '@ossie/shared';
import { ApiError, authenticatedMutation, assertCurrentSession, type Session } from './core';
import { screenshotAuthority as authority, screenshotCurrent as current } from './document-screenshot';
import { verifiedLibraryScreenshot } from './document-screenshot';
import type { MediaStorage } from './media-storage';
import { collaborationScratch, persistCollaborationDraft } from './collaboration-store';
import { extensionDigest } from './extension-protocol';
export function gifProposal(contentId: string, body: Record<string, unknown>): DocumentGifProposal {
    try {
        if (Object.hasOwn(body, 'contentId'))
            throw new Error();
        const { contentId: _id, ...proposal } = JSON.parse(canonicalDocumentGifProposal({ contentId, ...body } as DocumentGifProposal & {
            contentId: string;
        }));
        return proposal;
    }
    catch {
        throw new ApiError(422, 'Submit the exact GIF insertion fields.');
    }
}
type Row = DocumentGifOperation & {
    contentId: string | null;
    proposalDigest: string | null;
    actorId: string;
    initialGif: import("@ossie/shared").DocumentGif | null;
};
async function prior(tx: TransactionSQL, actor: string, operationId: string): Promise<Row | undefined> {
    return (await tx `SELECT actor_id::text AS "actorId",operation_id::text AS "operationId",content_id::text AS "contentId",gif_id::text AS "gifId",action,placement,gif_digest AS "gifDigest",source_operation_id::text AS "sourceOperationId",generation,revision,proposal_digest AS "proposalDigest",initial_gif AS "initialGif" FROM document_gif_operations WHERE actor_id=${actor} AND operation_id=${operationId}::uuid`)[0] as Row | undefined;
}
function receipt(row: Row): DocumentGifOperation {
    return { operationId: row.operationId, action: row.action, gifId: row.gifId, placement: row.placement, gifDigest: row.gifDigest, sourceOperationId: row.sourceOperationId, generation: row.generation, revision: row.revision };
}
function originalDigest(id: string, value: import('@ossie/shared').DocumentGif) {
    const { id: originalId, type, ...input } = value;
    if (originalId !== id || type !== 'gif')
        throw conflict();
    try {
        return extensionDigest(canonicalInitialDocumentGif(id, input));
    }
    catch {
        throw conflict();
    }
}
function match(row: Row | undefined, id: string, generation: number, digest?: string) {
    if (row && !row.contentId)
        throw new ApiError(410, 'This GIF insertion is no longer available.');
    if (row && (row.contentId !== id || row.generation !== generation || digest !== undefined && row.proposalDigest !== digest))
        throw new ApiError(409, 'This operation has another GIF insertion proposal. Check its exact outcome.');
}
const conflict = () => new ApiError(409, 'This GIF or its position changed. Keep it or explicitly Skip this insertion action.');
async function finish(tx: TransactionSQL, auth: Session, assertOwner: () => Promise<void>) {
    await assertOwner();
    await assertCurrentSession(tx, auth);
}
export async function readDocumentGifOperation(db: SQL, auth: Session, id: string, generation: number, operationId: string, assertOwner: () => Promise<void>) {
    return authenticatedMutation(db, auth, async (tx) => {
        const row = await authority(tx, auth, id), saved = await prior(tx, auth.user_id, operationId);
        match(saved, id, generation);
        if (!saved && row.generation !== generation)
            throw conflict();
        await finish(tx, auth, assertOwner);
        return { operation: saved ? receipt(saved) : null, ...current(row, id) };
    });
}
export async function commitDocumentGifOperation(db: SQL, storage: MediaStorage, auth: Session, id: string, operationId: string, proposal: DocumentGifProposal, roomRevision: number | null, assertOwner: () => Promise<void>) {
    return authenticatedMutation(db, auth, async (tx) => {
        await tx `SELECT pg_advisory_xact_lock(hashtextextended(${`${auth.user_id}:document-gif:${operationId}`},0))`;
        const row = await authority(tx, auth, id), saved = await prior(tx, auth.user_id, operationId), digest = extensionDigest(canonicalDocumentGifProposal({ contentId: id, ...proposal }));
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
            throw new ApiError(503, 'Reconnect before changing GIF insertions in this Draft.');
        if (proposal.expectedRevision !== null && proposal.expectedRevision !== row.revision)
            throw conflict();
        const previous = collaborationScratch(new Uint8Array(row.encoded_state)), doc = new Y.Doc();
        try {
            Y.applyUpdate(doc, previous.state);
            const vector = Y.encodeStateVector(doc), gifId = proposal.gifId ?? createId();
            let original: Row | undefined;
            if (proposal.action !== 'create') {
                original = await prior(tx, auth.user_id, proposal.sourceOperationId!);
                if (!original || !original.initialGif || original.initialGif.id !== gifId || original.initialGif.type !== "gif" || original.contentId !== id || original.generation !== proposal.generation || original.gifId !== gifId || original.action !== 'create')
                    throw conflict();
                const latest = (await tx `SELECT actor_id,operation_id,action,placement FROM(
 SELECT actor_id::text,operation_id::text,action,placement,revision FROM document_gif_operations WHERE content_id=${id} AND generation=${proposal.generation} AND gif_id=${gifId}
 UNION ALL SELECT actor_id::text,operation_id::text,NULL::text,after_placement,revision FROM document_move_operations WHERE content_id=${id} AND generation=${proposal.generation} AND block_id=${gifId}) operations ORDER BY revision DESC LIMIT 1`)[0];
                const target = documentGifRecords(doc).find(record => record.id === gifId);
                if (!target || !target.managed || target.deleted !== (proposal.action === 'restore') || extensionDigest(JSON.stringify(target.gif)) !== original.gifDigest || originalDigest(gifId, original.initialGif) !== original.gifDigest || latest?.actor_id !== auth.user_id || latest.operation_id !== proposal.expectedOperationId || (proposal.action === 'restore' && (latest.action !== 'remove' || !isDeepStrictEqual(latest.placement, proposal.placement))))
                    throw conflict();
                // With no mutable payload, foreign target moves are the only supported
                // peer effect. Keep their barrier at the immutable creation revision.
                if ((await tx `SELECT id FROM document_move_operations WHERE content_id=${id} AND generation=${proposal.generation} AND block_id=${gifId} AND actor_id<>${auth.user_id} AND revision>${original.revision} LIMIT 1`)[0])
                    throw conflict();
            }
            // Restore verifies the retained destination, while hide never needs bytes.
            const input = proposal.action === 'create' ? proposal.gif! : { assetId: original!.initialGif!.assetId, altText: original!.initialGif!.altText, ...(original!.initialGif!.decorative ? { decorative: true as const } : {}) };
            if (proposal.action !== 'remove') {
                const asset = await verifiedLibraryScreenshot(tx, storage, row.project_id, input.assetId);
                if (asset.mimeType !== 'image/gif')
                    throw new ApiError(422, 'Choose a GIF from this Project Library.');
            }
            let changed: ReturnType<typeof createDocumentGif>;
            try {
                changed = proposal.action === 'create' ? createDocumentGif(doc, gifId, input, proposal.placement, {}) : proposal.action === 'remove' ? removeDocumentGif(doc, gifId, proposal.placement, {}) : restoreDocumentGif(doc, gifId, proposal.placement, {});
            }
            catch (error) {
                if (error instanceof DocumentMoveConflict)
                    throw conflict();
                throw new ApiError(422, 'This GIF position is invalid.');
            }
            const next = collaborationScratch(Y.encodeStateAsUpdate(doc)), update = Y.encodeStateAsUpdate(doc, vector), gifDigest = original?.gifDigest ?? extensionDigest(canonicalInitialDocumentGif(gifId, input));
            const committed = await persistCollaborationDraft(tx, auth, id, proposal.generation, row, previous, next, `content.draft.gif_${proposal.action}d`, { gifId, action: proposal.action, placement: changed.placement });
            if (!committed.changed)
                throw conflict();
            await tx `INSERT INTO document_gif_operations(actor_id,operation_id,project_id,content_id,generation,gif_id,action,placement,gif_digest,proposal_digest,revision,source_operation_id,initial_gif) VALUES(${auth.user_id},${operationId}::uuid,${row.project_id},${id},${proposal.generation},${gifId},${proposal.action},${JSON.stringify(changed.placement)}::text::jsonb,${gifDigest},${digest},${committed.revision},${proposal.sourceOperationId}::uuid,${proposal.action === "create" ? JSON.stringify(changed.gif) : null}::text::jsonb)`;
            await finish(tx, auth, assertOwner);
            return { operation: receipt((await prior(tx, auth.user_id, operationId))!), ...current({ ...row, revision: committed.revision, encoded_state: committed.state }, id), recovered: false, update };
        }
        finally {
            doc.destroy();
        }
    });
}
