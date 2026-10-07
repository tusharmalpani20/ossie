import { isDeepStrictEqual } from 'node:util';
import type { SQL, TransactionSQL } from 'bun';
import * as Y from 'yjs';
import { createId, canonicalDemoChapterProposal, canonicalInitialDemoChapter, demoChapterRecords, createDemoChapter, removeDemoChapter, restoreDemoChapter, deleteDemoChapter, restoreDeletedDemoChapter, DocumentMoveConflict, type DemoChapterProposal, type DemoChapterOperation, type DemoChapterStatus } from '@ossie/shared';
import { verifiedLibraryScreenshot } from './document-screenshot';
import type { MediaStorage } from './media-storage';
import { ApiError, authenticatedMutation, assertCurrentSession, type Session } from './core';
import { contentAccess } from './content-store';
import { unavailableContent } from './content-validation';
import { collaborationScratch, persistCollaborationDraft, lockedDraft, type LockedCollaborationDraft } from './collaboration-store';
import { extensionDigest } from './extension-protocol';
export function demoChapterProposal(contentId: string, body: Record<string, unknown>): DemoChapterProposal {
    try {
        if (Object.hasOwn(body, 'contentId'))
            throw new Error();
        const { contentId: _id, ...proposal } = JSON.parse(canonicalDemoChapterProposal({ contentId, ...body } as DemoChapterProposal & {
            contentId: string;
        }));
        return proposal;
    }
    catch {
        throw new ApiError(422, 'Submit the exact Chapter change fields.');
    }
}
async function authority(tx: TransactionSQL, auth: Session, id: string) {
    await contentAccess(tx, auth, id);
    const current = (await tx `SELECT generation FROM contents WHERE id=${id}`)[0];
    const row = await lockedDraft(tx, auth, id, current.generation);
    if (row.kind !== 'demo')
        throw unavailableContent();
    return row;
}
function current(row: LockedCollaborationDraft, id: string): Omit<DemoChapterStatus, 'operation'> {
    const draft = collaborationScratch(new Uint8Array(row.encoded_state)).draft;
    if (draft.kind !== 'demo')
        throw unavailableContent();
    return { content: { id, projectId: row.project_id, kind: 'demo', title: draft.title, revision: row.revision, generation: row.generation }, draft, stateBase64: Buffer.from(row.encoded_state).toString('base64') };
}
type Row = DemoChapterOperation & {
    contentId: string | null;
    proposalDigest: string | null;
    initialChapter: import('@ossie/shared').DemoChapter | null;
    causalAnchor: string | null;
};
async function prior(tx: TransactionSQL, actor: string, operationId: string): Promise<Row | undefined> {
    return (await tx `SELECT operation_id::text AS "operationId",content_id::text AS "contentId",chapter_id::text AS "chapterId",action,placement,chapter_digest AS "chapterDigest",source_operation_id::text AS "sourceOperationId",generation,revision,proposal_digest AS "proposalDigest",initial_chapter AS "initialChapter",causal_anchor::text AS "causalAnchor" FROM demo_chapter_operations WHERE actor_id=${actor} AND operation_id=${operationId}::uuid`)[0] as Row | undefined;
}
function receipt(row: Row): DemoChapterOperation { return { operationId: row.operationId, action: row.action, chapterId: row.chapterId, placement: row.placement, chapterDigest: row.chapterDigest, sourceOperationId: row.sourceOperationId, generation: row.generation, revision: row.revision }; }
function match(row: Row | undefined, id: string, generation: number, digest?: string) {
    if (row && !row.contentId)
        throw new ApiError(410, 'This Chapter change is no longer available.');
    if (row && (row.contentId !== id || row.generation !== generation || digest !== undefined && row.proposalDigest !== digest))
        throw new ApiError(409, 'This operation has another Chapter proposal. Check its exact outcome.');
}
const conflict = () => new ApiError(409, 'This Chapter or its position changed. Review it or explicitly Skip this history action.');
async function finish(tx: TransactionSQL, auth: Session, assertOwner: () => Promise<void>) { await assertOwner(); await assertCurrentSession(tx, auth); }
export async function readDemoChapterOperation(db: SQL, auth: Session, id: string, generation: number, operationId: string, assertOwner: () => Promise<void>) {
    return authenticatedMutation(db, auth, async (tx) => {
        const row = await authority(tx, auth, id), saved = await prior(tx, auth.user_id, operationId);
        match(saved, id, generation);
        if (!saved && row.generation !== generation)
            throw conflict();
        await finish(tx, auth, assertOwner);
        return { operation: saved ? receipt(saved) : null, ...current(row, id) };
    });
}
export async function commitDemoChapterOperation(db: SQL, storage: MediaStorage, auth: Session, id: string, operationId: string, proposal: DemoChapterProposal, roomRevision: number | null, assertOwner: () => Promise<void>) {
    return authenticatedMutation(db, auth, async (tx) => {
        await tx `SELECT pg_advisory_xact_lock(hashtextextended(${`${auth.user_id}:demo-chapter:${operationId}`},0))`;
        const row = await authority(tx, auth, id), saved = await prior(tx, auth.user_id, operationId), digest = extensionDigest(canonicalDemoChapterProposal({ contentId: id, ...proposal }));
        match(saved, id, proposal.generation, digest);
        // Fresh authority precedes exact replay; replay precedes generation/room/media fences.
        if (saved) {
            await finish(tx, auth, assertOwner);
            return { operation: receipt(saved), ...current(row, id), recovered: true, update: null };
        }
        if (row.generation !== proposal.generation)
            throw conflict();
        if (roomRevision === null || roomRevision !== row.revision)
            throw new ApiError(503, 'Reconnect before changing Chapters in this Draft.');
        if (proposal.expectedRevision !== null && proposal.expectedRevision !== row.revision)
            throw conflict();
        const previous = collaborationScratch(new Uint8Array(row.encoded_state)), doc = new Y.Doc();
        try {
            Y.applyUpdate(doc, previous.state);
            const vector = Y.encodeStateVector(doc), chapterId = proposal.chapterId ?? createId();
            let original: Row | undefined;
            if (proposal.action === 'remove' || proposal.action === 'restore') {
                original = await prior(tx, auth.user_id, proposal.sourceOperationId!);
                if (!original || (original.action !== 'create' && original.action !== 'delete') || original.contentId !== id || original.generation !== proposal.generation || original.chapterId !== chapterId || !isDeepStrictEqual(original.placement, proposal.placement) || !original.initialChapter || !original.causalAnchor)
                    throw conflict();
                const value = original.initialChapter;
                if (value.id !== chapterId || original.action === 'create' && (value.screens.length || extensionDigest(canonicalInitialDemoChapter(chapterId, { title: value.title })) !== original.chapterDigest))
                    throw conflict();
                const latest = (await tx `SELECT actor_id::text,operation_id::text,action,placement,source_operation_id::text FROM demo_chapter_operations WHERE content_id=${id} AND generation=${proposal.generation} AND chapter_id=${chapterId} ORDER BY revision DESC LIMIT 1`)[0];
                const target = demoChapterRecords(doc).find(r => r.id === chapterId);
                // A restore consumes the matching hide root; hides may follow another
                // own restored root so insertion/deletion chronology can interleave.
                const matchingHide = latest?.action === 'remove' && latest.source_operation_id === proposal.sourceOperationId
                    || original.action === 'delete' && latest?.action === 'delete' && latest.operation_id === proposal.sourceOperationId;
                if (!target || !target.managed || target.deleted !== (proposal.action === 'restore') || !isDeepStrictEqual(target.chapter, value)
                    || original.action === 'delete' && extensionDigest(JSON.stringify(target.chapter)) !== original.chapterDigest
                    || latest?.actor_id !== auth.user_id || latest.operation_id !== proposal.expectedOperationId
                    || proposal.action === 'restore' && (!matchingHide || !isDeepStrictEqual(latest.placement, proposal.placement)))
                    throw conflict();
                if ((await tx `SELECT actor_id FROM demo_chapter_watermarks WHERE content_id=${id} AND generation=${proposal.generation} AND chapter_id=${chapterId} AND actor_id<>${auth.user_id} AND sequence>${original.causalAnchor}::bigint LIMIT 1`)[0])
                    throw conflict();
                if ((await tx `SELECT id FROM demo_chapter_operations WHERE content_id=${id} AND generation=${proposal.generation} AND chapter_id=${chapterId} AND actor_id<>${auth.user_id} AND revision>${original.revision} UNION ALL SELECT id FROM demo_chapter_move_operations WHERE content_id=${id} AND generation=${proposal.generation} AND chapter_id=${chapterId} AND actor_id<>${auth.user_id} AND revision>${original.revision} LIMIT 1`)[0])
                    throw conflict();
            }
            const input = proposal.action === 'create' ? proposal.chapter! : { title: original?.initialChapter?.title ?? '' };
            if (proposal.action === 'restore' && original!.action === 'delete') {
                // Destination verification only; hiding the retained unit never reads originals.
                const geometry = new Map<string, {
                    width: number;
                    height: number;
                }>();
                for (const screen of original!.initialChapter!.screens) {
                    if ('cardKind' in screen) continue;
                    let asset = geometry.get(screen.assetId);
                    if (!asset) {
                        asset = await verifiedLibraryScreenshot(tx, storage, row.project_id, screen.assetId);
                        geometry.set(screen.assetId, asset);
                    }
                    if (asset.width !== screen.width || asset.height !== screen.height)
                        throw conflict();
                }
            }
            let changed: ReturnType<typeof createDemoChapter>;
            try {
                if (proposal.action === 'create')
                    changed = createDemoChapter(doc, chapterId, input, proposal.placement, {});
                else if (proposal.action === 'delete')
                    changed = deleteDemoChapter(doc, chapterId, proposal.placement, {});
                else if (original!.action === 'delete')
                    changed = proposal.action === 'restore'
                        ? restoreDeletedDemoChapter(doc, chapterId, proposal.placement, {}) : deleteDemoChapter(doc, chapterId, proposal.placement, {});
                else
                    changed = proposal.action === 'restore' ? restoreDemoChapter(doc, chapterId, proposal.placement, {}) : removeDemoChapter(doc, chapterId, proposal.placement, {});
            }
            catch (error) {
                if (error instanceof DocumentMoveConflict)
                    throw conflict();
                throw new ApiError(422, 'This Chapter change is invalid.');
            }
            const next = collaborationScratch(Y.encodeStateAsUpdate(doc)), update = Y.encodeStateAsUpdate(doc, vector), chapterDigest = original?.chapterDigest ?? extensionDigest(JSON.stringify(changed.chapter));
            const operation = original?.action === 'delete' ? proposal.action === 'restore' ? 'content.draft.demo_chapter_delete_undone' : 'content.draft.demo_chapter_delete_redone' : `content.draft.demo_chapter_${proposal.action}d`;
            const committed = await persistCollaborationDraft(tx, auth, id, proposal.generation, row, previous, next, operation, { chapterId, chapterTitle: changed.chapter.title, action: proposal.action, placement: changed.placement });
            if (!committed.changed)
                throw conflict();
            const anchor = (proposal.action === 'create' || proposal.action === 'delete') ? (await tx `SELECT sequence::text FROM demo_chapter_watermarks WHERE content_id=${id} AND generation=${proposal.generation} AND chapter_id=${chapterId} AND actor_id=${auth.user_id}`)[0]?.sequence : null;
            if ((proposal.action === 'create' || proposal.action === 'delete') && !anchor)
                throw conflict();
            await tx `INSERT INTO demo_chapter_operations(actor_id,operation_id,project_id,content_id,generation,chapter_id,action,placement,chapter_digest,proposal_digest,revision,source_operation_id,initial_chapter,causal_anchor) VALUES(${auth.user_id},${operationId}::uuid,${row.project_id},${id},${proposal.generation},${chapterId},${proposal.action},${JSON.stringify(changed.placement)}::text::jsonb,${chapterDigest},${digest},${committed.revision},${proposal.sourceOperationId}::uuid,${(proposal.action === 'create' || proposal.action === 'delete') ? JSON.stringify(changed.chapter) : null}::text::jsonb,${anchor}::bigint)`;
            await finish(tx, auth, assertOwner);
            return { operation: receipt((await prior(tx, auth.user_id, operationId))!), ...current({ ...row, revision: committed.revision, encoded_state: committed.state }, id), recovered: false, update };
        }
        finally {
            doc.destroy();
        }
    });
}
