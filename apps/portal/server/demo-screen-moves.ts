import { isDeepStrictEqual as equal } from 'node:util';
import type { SQL, TransactionSQL } from 'bun';
import * as Y from 'yjs';
import { canonicalDemoScreenMoveProposal, demoScreenRecords, moveDemoScreen, DocumentMoveConflict, type DemoScreen, type DemoScreenMoveProposal, type DemoScreenMoveOperation, type DemoScreenMoveStatus } from '@ossie/shared';
import { ApiError, authenticatedMutation, assertCurrentSession, type Session } from './core';
import { contentAccess } from './content-store';
import { unavailableContent } from './content-validation';
import { collaborationScratch, persistCollaborationDraft, lockedDraft, type LockedCollaborationDraft } from './collaboration-store';
import { extensionDigest } from './extension-protocol';
export function demoScreenMoveProposal(contentId: string, body: Record<string, unknown>): DemoScreenMoveProposal {
    try {
        if (Object.hasOwn(body, 'contentId'))
            throw Error();
        const { contentId: _id, ...proposal } = JSON.parse(canonicalDemoScreenMoveProposal({ contentId, ...body } as DemoScreenMoveProposal & {
            contentId: string;
        }));
        return proposal;
    }
    catch {
        throw new ApiError(422, 'Submit the exact Screen move fields.');
    }
}
async function authority(tx: TransactionSQL, auth: Session, id: string) {
    await contentAccess(tx, auth, id);
    const current = (await tx `SELECT generation FROM contents WHERE id=${id}`)[0], row = await lockedDraft(tx, auth, id, current.generation);
    if (row.kind !== 'demo')
        throw unavailableContent();
    return row;
}
function current(row: LockedCollaborationDraft, id: string): Omit<DemoScreenMoveStatus, 'operation'> {
    const draft = collaborationScratch(new Uint8Array(row.encoded_state)).draft;
    if (draft.kind !== 'demo')
        throw unavailableContent();
    return { content: { id, projectId: row.project_id, kind: 'demo', title: draft.title, revision: row.revision, generation: row.generation }, draft, stateBase64: Buffer.from(row.encoded_state).toString('base64') };
}
type Row = DemoScreenMoveOperation & {
    contentId: string | null;
    proposalDigest: string | null;
    initialScreen: DemoScreen | null;
    causalAnchor: string | null;
};
async function prior(tx: TransactionSQL, actor: string, operationId: string): Promise<Row | undefined> {
    return (await tx `SELECT operation_id::text AS "operationId",content_id::text AS "contentId",screen_id::text AS "screenId",action,from_placement AS "from",to_placement AS "to",screen_digest AS "screenDigest",source_operation_id::text AS "sourceOperationId",generation,revision,proposal_digest AS "proposalDigest",initial_screen AS "initialScreen",causal_anchor::text AS "causalAnchor" FROM demo_screen_move_operations WHERE actor_id=${actor} AND operation_id=${operationId}::uuid`)[0] as Row | undefined;
}
function receipt(row: Row): DemoScreenMoveOperation { return { operationId: row.operationId, action: row.action, screenId: row.screenId, from: row.from, to: row.to, screenDigest: row.screenDigest, sourceOperationId: row.sourceOperationId, generation: row.generation, revision: row.revision }; }
function match(saved: Row | undefined, id: string, generation: number, digest?: string) {
    if (saved && !saved.contentId)
        throw new ApiError(410, 'This Screen move is no longer available.');
    if (saved && (saved.contentId !== id || saved.generation !== generation || digest !== undefined && saved.proposalDigest !== digest))
        throw new ApiError(409, 'This operation has another Screen move proposal. Check its exact outcome.');
}
const conflict = () => new ApiError(409, 'This Screen or its position changed. Review it or explicitly Skip this history action.');
async function finish(tx: TransactionSQL, auth: Session, assertOwner: () => Promise<void>) { await assertOwner(); await assertCurrentSession(tx, auth); }
export async function readDemoScreenMoveOperation(db: SQL, auth: Session, id: string, generation: number, operationId: string, assertOwner: () => Promise<void>) {
    return authenticatedMutation(db, auth, async (tx) => {
        const row = await authority(tx, auth, id), saved = await prior(tx, auth.user_id, operationId);
        match(saved, id, generation);
        if (!saved && row.generation !== generation)
            throw conflict();
        await finish(tx, auth, assertOwner);
        return { operation: saved ? receipt(saved) : null, ...current(row, id) };
    });
}
export async function commitDemoScreenMoveOperation(db: SQL, auth: Session, id: string, operationId: string, proposal: DemoScreenMoveProposal, roomRevision: number | null, assertOwner: () => Promise<void>) {
    return authenticatedMutation(db, auth, async (tx) => {
        await tx `SELECT pg_advisory_xact_lock(hashtextextended(${`${auth.user_id}:demo-screen-move:${operationId}`},0))`;
        const row = await authority(tx, auth, id), saved = await prior(tx, auth.user_id, operationId), digest = extensionDigest(canonicalDemoScreenMoveProposal({ contentId: id, ...proposal }));
        match(saved, id, proposal.generation, digest);
        // Current authority precedes exact replay; replay precedes generation and loaded-room fences.
        if (saved) {
            await finish(tx, auth, assertOwner);
            return { operation: receipt(saved), ...current(row, id), recovered: true, update: null };
        }
        if (row.generation !== proposal.generation)
            throw conflict();
        if (roomRevision === null || roomRevision !== row.revision)
            throw new ApiError(503, 'Reconnect before moving Screens in this Draft.');
        if (proposal.expectedRevision !== null && proposal.expectedRevision !== row.revision)
            throw conflict();
        const previous = collaborationScratch(new Uint8Array(row.encoded_state)), doc = new Y.Doc();
        try {
            Y.applyUpdate(doc, previous.state);
            const vector = Y.encodeStateVector(doc), target = demoScreenRecords(doc).find(r => r.id === proposal.screenId);
            if (!target || target.deleted || extensionDigest(JSON.stringify(target.screen)) !== proposal.screenDigest)
                throw conflict();
            let original: Row | undefined;
            if (proposal.action !== 'move') {
                original = await prior(tx, auth.user_id, proposal.sourceOperationId!);
                if (!original || original.action !== 'move' || original.contentId !== id || original.generation !== proposal.generation || original.screenId !== proposal.screenId || !original.initialScreen || !original.causalAnchor || original.screenDigest !== proposal.screenDigest || !equal(original.from, proposal.from) || !equal(original.to, proposal.to) || !equal(original.initialScreen, target.screen))
                    throw conflict();
                const latest = (await tx `SELECT actor_id::text,operation_id::text,action FROM demo_screen_move_operations WHERE content_id=${id} AND generation=${proposal.generation} AND screen_id=${proposal.screenId} ORDER BY revision DESC LIMIT 1`)[0];
                if (latest?.actor_id !== auth.user_id || latest.operation_id !== proposal.expectedOperationId)
                    throw conflict();
                if ((await tx `SELECT actor_id FROM demo_screen_watermarks WHERE content_id=${id} AND generation=${proposal.generation} AND screen_id=${proposal.screenId} AND actor_id<>${auth.user_id} AND sequence>${original.causalAnchor}::bigint LIMIT 1`)[0])
                    throw conflict();
            }
            let changed: ReturnType<typeof moveDemoScreen>;
            try {
                changed = moveDemoScreen(doc, { screenId: proposal.screenId, from: proposal.action === 'undo' ? proposal.to : proposal.from, to: proposal.action === 'undo' ? proposal.from : proposal.to }, {});
            }
            catch (error) {
                if (error instanceof DocumentMoveConflict)
                    throw conflict();
                throw new ApiError(422, 'This Screen move is invalid.');
            }
            const next = collaborationScratch(Y.encodeStateAsUpdate(doc)), update = Y.encodeStateAsUpdate(doc, vector);
            const operation = proposal.action === 'move' ? 'content.draft.demo_screen_moved' : proposal.action === 'undo' ? 'content.draft.demo_screen_move_undone' : 'content.draft.demo_screen_move_redone';
            if (previous.draft.kind !== 'demo' || next.draft.kind !== 'demo')
                throw unavailableContent();
            const fromChapter = previous.draft.chapters.find(c => c.id === changed.from.chapterId)!, toChapter = next.draft.chapters.find(c => c.id === changed.to.chapterId)!;
            const committed = await persistCollaborationDraft(tx, auth, id, proposal.generation, row, previous, next, operation, { screenId: proposal.screenId, screenTitle: target.screen.title, action: proposal.action, from: changed.from, to: changed.to, fromChapterTitle: fromChapter.title, toChapterTitle: toChapter.title, fromPosition: fromChapter.screens.findIndex(s => s.id === proposal.screenId) + 1, toPosition: toChapter.screens.findIndex(s => s.id === proposal.screenId) + 1 });
            if (!committed.changed)
                throw conflict();
            const anchor = proposal.action === 'move' ? (await tx `SELECT sequence::text FROM demo_screen_watermarks WHERE content_id=${id} AND generation=${proposal.generation} AND screen_id=${proposal.screenId} AND actor_id=${auth.user_id}`)[0]?.sequence : null;
            if (proposal.action === 'move' && !anchor)
                throw conflict();
            await tx `INSERT INTO demo_screen_move_operations(actor_id,operation_id,project_id,content_id,generation,screen_id,action,from_placement,to_placement,screen_digest,proposal_digest,revision,source_operation_id,initial_screen,causal_anchor) VALUES(${auth.user_id},${operationId}::uuid,${row.project_id},${id},${proposal.generation},${proposal.screenId},${proposal.action},${JSON.stringify(proposal.from)}::text::jsonb,${JSON.stringify(proposal.to)}::text::jsonb,${proposal.screenDigest},${digest},${committed.revision},${proposal.sourceOperationId}::uuid,${proposal.action === 'move' ? JSON.stringify(target.screen) : null}::text::jsonb,${anchor}::bigint)`;
            await finish(tx, auth, assertOwner);
            return { operation: receipt((await prior(tx, auth.user_id, operationId))!), ...current({ ...row, revision: committed.revision, encoded_state: committed.state }, id), recovered: false, update };
        }
        finally {
            doc.destroy();
        }
    });
}
