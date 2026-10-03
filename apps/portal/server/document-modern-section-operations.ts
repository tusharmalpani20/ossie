import { isDeepStrictEqual } from "node:util";
import type { SQL, TransactionSQL } from 'bun';
import * as Y from 'yjs';
import { createId, canonicalDocumentSectionProposal, documentSectionRecords, createDocumentSection, removeDocumentSection, restoreDocumentSection, DocumentMoveConflict, type DocumentSectionProposal, type DocumentSectionOperation, type DocumentSection } from '@ossie/shared';
import { ApiError, authenticatedMutation, assertCurrentSession, type Session } from './core';
import { screenshotAuthority as authority, screenshotCurrent as current, verifiedLibraryScreenshot } from './document-screenshot';
import { collaborationScratch, persistCollaborationDraft } from './collaboration-store';
import { extensionDigest } from './extension-protocol';
import type { MediaStorage } from './media-storage';
export function modernSectionProposal(body: Record<string, unknown>): DocumentSectionProposal {
    try {
        const proposal = JSON.parse(canonicalDocumentSectionProposal(body as DocumentSectionProposal));
        return proposal;
    }
    catch {
        throw new ApiError(422, 'Submit the exact section action fields.');
    }
}
type Row = DocumentSectionOperation & {
    contentId: string | null;
    proposalDigest: string | null;
    initialSection: DocumentSection | null;
    causalAnchor: string | null;
    actorId: string;
    protocol: string | null;
    titleDigest: string | null;
};
async function prior(tx: TransactionSQL, actor: string, operationId: string): Promise<Row | undefined> {
    return (await tx `SELECT actor_id::text AS "actorId",operation_id::text AS "operationId",content_id::text AS "contentId",section_id::text AS "sectionId",protocol,action,placement,section_digest AS "sectionDigest",title_digest AS "titleDigest",source_operation_id::text AS "sourceOperationId",generation,revision,proposal_digest AS "proposalDigest",initial_section AS "initialSection",causal_anchor::text AS "causalAnchor" FROM document_section_operations WHERE actor_id=${actor} AND operation_id=${operationId}::uuid`)[0] as Row | undefined;
}
function receipt(row: Row) {
    return { operationId: row.operationId, action: row.action, sectionId: row.sectionId, placement: row.placement, ...(row.protocol === 'modern' ? { sectionDigest: row.sectionDigest } : { titleDigest: row.titleDigest }), ...(row.protocol === 'modern' ? { sourceOperationId: row.sourceOperationId } : {}), generation: row.generation, revision: row.revision };
}
function match(row: Row | undefined, id: string, generation: number, digest?: string) {
    if (row && !row.contentId)
        throw new ApiError(410, 'This section action is no longer available.');
    if (row && (row.contentId !== id || row.generation !== generation || digest !== undefined && row.proposalDigest !== digest))
        throw new ApiError(409, 'This operation has another section proposal. Check its exact outcome.');
}
const conflict = () => new ApiError(409, 'This section or its position changed. Keep it or explicitly Skip this section action.');
async function finish(tx: TransactionSQL, auth: Session, assertOwner: () => Promise<void>) {
    await assertOwner();
    await assertCurrentSession(tx, auth);
}
export async function readDocumentSectionOperation(db: SQL, auth: Session, id: string, generation: number, operationId: string, assertOwner: () => Promise<void>) {
    return authenticatedMutation(db, auth, async (tx) => {
        const row = await authority(tx, auth, id), saved = await prior(tx, auth.user_id, operationId);
        match(saved, id, generation);
        if (!saved && row.generation !== generation)
            throw conflict();
        await finish(tx, auth, assertOwner);
        return { operation: saved ? receipt(saved) : null, ...current(row, id) };
    });
}
export async function commitDocumentSectionOperation(db: SQL, auth: Session, id: string, operationId: string, proposal: DocumentSectionProposal, storage: MediaStorage, roomRevision: number | null, assertOwner: () => Promise<void>) {
    return authenticatedMutation(db, auth, async (tx) => {
        await tx `SELECT pg_advisory_xact_lock(hashtextextended(${`${auth.user_id}:document-section:${operationId}`},0))`;
        const row = await authority(tx, auth, id), saved = await prior(tx, auth.user_id, operationId), digest = extensionDigest(JSON.stringify({ contentId: id, ...JSON.parse(canonicalDocumentSectionProposal(proposal)) }));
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
            throw new ApiError(503, 'Reconnect before changing sections in this Draft.');
        if (proposal.expectedRevision !== null && proposal.expectedRevision !== row.revision)
            throw conflict();
        const previous = collaborationScratch(new Uint8Array(row.encoded_state)), doc = new Y.Doc();
        try {
            Y.applyUpdate(doc, previous.state);
            const vector = Y.encodeStateVector(doc), sectionId = proposal.sectionId ?? createId();
            let original: Row | undefined;
            if (proposal.action === 'delete') {
                const target = documentSectionRecords(doc).find(record => record.id === sectionId);
                if (!target || target.deleted)
                    throw conflict();
            }
            if (proposal.action === 'remove' || proposal.action === 'restore') {
                original = await prior(tx, auth.user_id, proposal.sourceOperationId!);
                if (!original || original.contentId !== id || original.generation !== proposal.generation || original.sectionId !== sectionId || !['create', 'delete'].includes(original.action) || original.protocol !== 'modern' || !original.initialSection || !original.causalAnchor)
                    throw conflict();
                const latest = (await tx `SELECT actor_id,operation_id,action,placement FROM(
 SELECT actor_id::text,operation_id::text,action,placement,revision FROM document_section_operations WHERE content_id=${id} AND generation=${proposal.generation} AND section_id=${sectionId}
 UNION ALL SELECT actor_id::text,operation_id::text,NULL::text,after_placement,revision FROM document_section_move_operations WHERE content_id=${id} AND generation=${proposal.generation} AND section_id=${sectionId}) operations ORDER BY revision DESC LIMIT 1`)[0];
                const target = documentSectionRecords(doc).find(record => record.id === sectionId);
                const restorable = latest?.action === 'remove' || original.action === 'delete' && latest?.action === 'delete' && latest.operation_id === original.operationId;
                if (!target || !target.managed || target.deleted !== (proposal.action === 'restore') || !isDeepStrictEqual(target.section, original.initialSection) || extensionDigest(JSON.stringify(target.section)) !== original.sectionDigest || latest?.actor_id !== auth.user_id || latest.operation_id !== proposal.expectedOperationId || (proposal.action === 'restore' && (!restorable || !isDeepStrictEqual(latest.placement, proposal.placement))))
                    throw conflict();
                // The original action anchor never advances with later own actions. Both
                // native target effects and peer block moves remain barriers after round trips.
                if ((await tx `SELECT id FROM document_section_watermarks WHERE content_id=${id} AND generation=${proposal.generation} AND section_id=${sectionId} AND actor_id<>${auth.user_id} AND sequence>${original.causalAnchor}::bigint LIMIT 1`)[0] || (await tx `SELECT id FROM (SELECT id FROM document_section_move_operations WHERE content_id=${id} AND generation=${proposal.generation} AND section_id=${sectionId} AND actor_id<>${auth.user_id} AND revision>${original.revision}
 UNION ALL SELECT id FROM document_section_operations WHERE content_id=${id} AND generation=${proposal.generation} AND section_id=${sectionId} AND actor_id<>${auth.user_id} AND revision>${original.revision}) foreign_effects LIMIT 1`)[0])
                    throw conflict();
            }
            if (proposal.action === 'restore' && original) {
                const assets = new Map<string, boolean>();
                for (const block of original.initialSection!.blocks) {
                    if (block.type === 'gif')
                        assets.set(block.assetId, true);
                    if (block.type === 'step' && block.assetId !== null && !assets.has(block.assetId))
                        assets.set(block.assetId, false);
                }
                for (const [assetId, gif] of assets) {
                    const asset = await verifiedLibraryScreenshot(tx, storage, row.project_id, assetId);
                    if (gif && asset.mimeType !== 'image/gif')
                        throw conflict();
                }
            }
            const beforeSection = documentSectionRecords(doc).find(record => record.id === sectionId)?.section;
            let changed: ReturnType<typeof createDocumentSection>;
            try {
                changed = proposal.action === 'create' ? createDocumentSection(doc, sectionId, proposal.title!, proposal.placement, {}) : (proposal.action === 'remove' || proposal.action === 'delete') ? removeDocumentSection(doc, sectionId, proposal.placement, {}) : restoreDocumentSection(doc, sectionId, proposal.placement, {});
            }
            catch (error) {
                if (error instanceof DocumentMoveConflict) {
                    if (error.message.includes("at least one active Section"))
                        throw new ApiError(409, error.message);
                    throw conflict();
                }
                throw new ApiError(422, 'This section type or position is invalid.');
            }
            const changedSection = beforeSection ?? documentSectionRecords(doc).find(record => record.id === sectionId)!.section;
            const next = collaborationScratch(Y.encodeStateAsUpdate(doc)), update = Y.encodeStateAsUpdate(doc, vector), sectionDigest = original?.sectionDigest ?? extensionDigest(JSON.stringify(changedSection));
            const auditOperation = original?.action === 'delete'
                ? `content.draft.section_deletion_${proposal.action === 'restore' ? 'undone' : 'redone'}`
                : `content.draft.section_${proposal.action}d`;
            const committed = await persistCollaborationDraft(tx, auth, id, proposal.generation, row, previous, next, auditOperation, { sectionId, action: proposal.action, placement: changed.placement });
            if (!committed.changed)
                throw conflict();
            const originalAction = proposal.action === 'create' || proposal.action === 'delete';
            const anchor = originalAction ? (await tx `SELECT sequence::text FROM document_section_watermarks WHERE content_id=${id} AND generation=${proposal.generation} AND section_id=${sectionId} AND actor_id=${auth.user_id}`)[0]?.sequence : null;
            if (originalAction && !anchor)
                throw conflict();
            await tx `INSERT INTO document_section_operations(actor_id,operation_id,project_id,content_id,generation,section_id,protocol,action,placement,section_digest,proposal_digest,revision,source_operation_id,initial_section,causal_anchor) VALUES(${auth.user_id},${operationId}::uuid,${row.project_id},${id},${proposal.generation},${sectionId},'modern',${proposal.action},${JSON.stringify(changed.placement)}::text::jsonb,${sectionDigest},${digest},${committed.revision},${proposal.sourceOperationId}::uuid,${originalAction ? JSON.stringify(changedSection) : null}::text::jsonb,${anchor}::bigint)`;
            await finish(tx, auth, assertOwner);
            return { operation: receipt((await prior(tx, auth.user_id, operationId))!), ...current({ ...row, revision: committed.revision, encoded_state: committed.state }, id), recovered: false, update };
        }
        finally {
            doc.destroy();
        }
    });
}
