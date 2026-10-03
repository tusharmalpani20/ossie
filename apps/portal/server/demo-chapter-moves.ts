import { isDeepStrictEqual as equal } from 'node:util';
import type { SQL, TransactionSQL } from 'bun';
import * as Y from 'yjs';
import { canonicalDemoChapterMoveProposal, demoChapterRecords, moveDemoChapter, DocumentMoveConflict, type DemoChapter, type DemoChapterMoveProposal, type DemoChapterMoveOperation, type DemoChapterMoveStatus } from '@ossie/shared';
import { ApiError, authenticatedMutation, assertCurrentSession, type Session } from './core';
import { contentAccess } from './content-store';
import { unavailableContent } from './content-validation';
import { collaborationScratch, persistCollaborationDraft, lockedDraft, type LockedCollaborationDraft } from './collaboration-store';
import { extensionDigest } from './extension-protocol';
export function demoChapterMoveProposal(contentId: string, body: Record<string, unknown>): DemoChapterMoveProposal {
    try {
        if (Object.hasOwn(body, 'contentId'))
            throw Error();
        const { contentId: _id, ...proposal } = JSON.parse(canonicalDemoChapterMoveProposal({ contentId, ...body } as DemoChapterMoveProposal & {
            contentId: string;
        }));
        return proposal;
    }
    catch {
        throw new ApiError(422, 'Submit the exact Chapter move fields.');
    }
}
async function authority(tx: TransactionSQL, auth: Session, id: string) {
    await contentAccess(tx, auth, id);
    const current = (await tx `SELECT generation FROM contents WHERE id=${id}`)[0], row = await lockedDraft(tx, auth, id, current.generation);
    if (row.kind !== 'demo')
        throw unavailableContent();
    return row;
}
function current(row: LockedCollaborationDraft, id: string): Omit<DemoChapterMoveStatus, 'operation'> {
    const draft = collaborationScratch(new Uint8Array(row.encoded_state)).draft;
    if (draft.kind !== 'demo')
        throw unavailableContent();
    return { content: { id, projectId: row.project_id, kind: 'demo', title: draft.title, revision: row.revision, generation: row.generation }, draft, stateBase64: Buffer.from(row.encoded_state).toString('base64') };
}
type Row = DemoChapterMoveOperation & {
    contentId: string | null;
    proposalDigest: string | null;
    initialChapter: DemoChapter | null;
};
async function prior(tx: TransactionSQL, actor: string, operationId: string): Promise<Row | undefined> {
    return (await tx `SELECT operation_id::text AS "operationId",content_id::text AS "contentId",chapter_id::text AS "chapterId",action,from_placement AS "from",to_placement AS "to",chapter_digest AS "chapterDigest",source_operation_id::text AS "sourceOperationId",generation,revision,proposal_digest AS "proposalDigest",initial_chapter AS "initialChapter" FROM demo_chapter_move_operations WHERE actor_id=${actor} AND operation_id=${operationId}::uuid`)[0] as Row | undefined;
}
function receipt(row: Row): DemoChapterMoveOperation { return { operationId: row.operationId, action: row.action, chapterId: row.chapterId, from: row.from, to: row.to, chapterDigest: row.chapterDigest, sourceOperationId: row.sourceOperationId, generation: row.generation, revision: row.revision }; }
function match(saved: Row | undefined, id: string, generation: number, digest?: string) {
    if (saved && !saved.contentId)
        throw new ApiError(410, 'This Chapter move is no longer available.');
    if (saved && (saved.contentId !== id || saved.generation !== generation || digest !== undefined && saved.proposalDigest !== digest))
        throw new ApiError(409, 'This operation has another Chapter move proposal. Check its exact outcome.');
}
const conflict = () => new ApiError(409, 'This Chapter or its position changed. Review it or explicitly Skip this history action.');
async function finish(tx: TransactionSQL, auth: Session, assertOwner: () => Promise<void>) { await assertOwner(); await assertCurrentSession(tx, auth); }
export async function readDemoChapterMoveOperation(db: SQL, auth: Session, id: string, generation: number, operationId: string, assertOwner: () => Promise<void>) {
    return authenticatedMutation(db, auth, async (tx) => {
        const row = await authority(tx, auth, id), saved = await prior(tx, auth.user_id, operationId);
        match(saved, id, generation);
        if (!saved && row.generation !== generation)
            throw conflict();
        await finish(tx, auth, assertOwner);
        return { operation: saved ? receipt(saved) : null, ...current(row, id) };
    });
}
export async function commitDemoChapterMoveOperation(db: SQL, auth: Session, id: string, operationId: string, proposal: DemoChapterMoveProposal, roomRevision: number | null, assertOwner: () => Promise<void>) {
    return authenticatedMutation(db, auth, async (tx) => {
        await tx `SELECT pg_advisory_xact_lock(hashtextextended(${`${auth.user_id}:demo-chapter-move:${operationId}`},0))`;
        const row = await authority(tx, auth, id), saved = await prior(tx, auth.user_id, operationId), digest = extensionDigest(canonicalDemoChapterMoveProposal({ contentId: id, ...proposal }));
        match(saved, id, proposal.generation, digest);
        // Current authority precedes exact replay; replay precedes generation and loaded-room fences.
        if (saved) {
            await finish(tx, auth, assertOwner);
            return { operation: receipt(saved), ...current(row, id), recovered: true, update: null };
        }
        if (row.generation !== proposal.generation)
            throw conflict();
        if (roomRevision === null || roomRevision !== row.revision)
            throw new ApiError(503, 'Reconnect before moving Chapters in this Draft.');
        if (proposal.expectedRevision !== null && proposal.expectedRevision !== row.revision)
            throw conflict();
        const previous = collaborationScratch(new Uint8Array(row.encoded_state)), doc = new Y.Doc();
        try {
            Y.applyUpdate(doc, previous.state);
            const vector = Y.encodeStateVector(doc), target = demoChapterRecords(doc).find(r => r.id === proposal.chapterId);
            if (!target || target.deleted || proposal.action === 'move' && extensionDigest(JSON.stringify(target.chapter)) !== proposal.chapterDigest)
                throw conflict();
            let original: Row | undefined;
            if (proposal.action !== 'move') {
                original = await prior(tx, auth.user_id, proposal.sourceOperationId!);
                if (!original || original.action !== 'move' || original.contentId !== id || original.generation !== proposal.generation || original.chapterId !== proposal.chapterId || !original.initialChapter || original.chapterDigest !== proposal.chapterDigest || !equal(original.from, proposal.from) || !equal(original.to, proposal.to) || original.initialChapter.id !== proposal.chapterId)
                    throw conflict();
                const latest = (await tx `SELECT actor_id::text,operation_id::text,action FROM demo_chapter_move_operations WHERE content_id=${id} AND generation=${proposal.generation} AND chapter_id=${proposal.chapterId} ORDER BY revision DESC LIMIT 1`)[0];
                if (latest?.actor_id !== auth.user_id || latest.operation_id !== proposal.expectedOperationId)
                    throw conflict();
                // The original committed revision is immutable. Later own moves cannot
                // erase a foreign target move/lifecycle round trip. Child edits are preserved.
                if ((await tx `SELECT actor_id FROM demo_chapter_move_operations WHERE content_id=${id} AND generation=${proposal.generation} AND chapter_id=${proposal.chapterId} AND actor_id<>${auth.user_id} AND revision>${original.revision} UNION ALL SELECT actor_id FROM demo_chapter_operations WHERE content_id=${id} AND generation=${proposal.generation} AND chapter_id=${proposal.chapterId} AND actor_id<>${auth.user_id} AND revision>${original.revision} LIMIT 1`)[0])
                    throw conflict();
            }
            let changed: ReturnType<typeof moveDemoChapter>;
            try {
                changed = moveDemoChapter(doc, { chapterId: proposal.chapterId, from: proposal.action === 'undo' ? proposal.to : proposal.from, to: proposal.action === 'undo' ? proposal.from : proposal.to }, {});
            }
            catch (error) {
                if (error instanceof DocumentMoveConflict)
                    throw conflict();
                throw new ApiError(422, 'This Chapter move is invalid.');
            }
            const next = collaborationScratch(Y.encodeStateAsUpdate(doc)), update = Y.encodeStateAsUpdate(doc, vector);
            const operation = proposal.action === 'move' ? 'content.draft.demo_chapter_moved' : proposal.action === 'undo' ? 'content.draft.demo_chapter_move_undone' : 'content.draft.demo_chapter_move_redone';
            if (previous.draft.kind !== 'demo' || next.draft.kind !== 'demo')
                throw unavailableContent();
            const committed = await persistCollaborationDraft(tx, auth, id, proposal.generation, row, previous, next, operation, { chapterId: proposal.chapterId, chapterTitle: target.chapter.title, screenCount: target.chapter.screens.length, action: proposal.action, from: changed.from, to: changed.to, fromPosition: previous.draft.chapters.findIndex(c => c.id === proposal.chapterId) + 1, toPosition: next.draft.chapters.findIndex(c => c.id === proposal.chapterId) + 1 });
            if (!committed.changed)
                throw conflict();
            await tx `INSERT INTO demo_chapter_move_operations(actor_id,operation_id,project_id,content_id,generation,chapter_id,action,from_placement,to_placement,chapter_digest,proposal_digest,revision,source_operation_id,initial_chapter) VALUES(${auth.user_id},${operationId}::uuid,${row.project_id},${id},${proposal.generation},${proposal.chapterId},${proposal.action},${JSON.stringify(proposal.from)}::text::jsonb,${JSON.stringify(proposal.to)}::text::jsonb,${proposal.chapterDigest},${digest},${committed.revision},${proposal.sourceOperationId}::uuid,${proposal.action === 'move' ? JSON.stringify(target.chapter) : null}::text::jsonb)`;
            await finish(tx, auth, assertOwner);
            return { operation: receipt((await prior(tx, auth.user_id, operationId))!), ...current({ ...row, revision: committed.revision, encoded_state: committed.state }, id), recovered: false, update };
        }
        finally {
            doc.destroy();
        }
    });
}
