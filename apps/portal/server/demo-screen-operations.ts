import { isDeepStrictEqual } from 'node:util';
import type { SQL, TransactionSQL } from 'bun';
import * as Y from 'yjs';
import { createId, canonicalDemoScreenProposal, createDemoCardScreen, demoScreenRecords, duplicateDemoScreen, createDemoScreen, removeDemoScreen, restoreDemoScreen, deleteDemoScreen, restoreDeletedDemoScreen, DocumentMoveConflict, type DemoScreenProposal, type DemoScreenOperation, type DemoScreenStatus, type DemoScreenDuplicateSource, type DemoScreen, type DemoScreenPlacement } from '@ossie/shared';
import { ApiError, authenticatedMutation, assertCurrentSession, type Session } from './core';
import { contentAccess } from './content-store';
import { unavailableContent } from './content-validation';
import { verifiedLibraryScreenshot } from './document-screenshot';
import type { MediaStorage } from './media-storage';
import { collaborationScratch, persistCollaborationDraft, lockedDraft, type LockedCollaborationDraft } from './collaboration-store';
import { extensionDigest } from './extension-protocol';
import {demoCreatedScreenDigest,demoCreatedCardSource} from './demo-created-screen';
export function demoScreenProposal(contentId: string, body: Record<string, unknown>): DemoScreenProposal {
    try {
        if (Object.hasOwn(body, 'contentId'))
            throw new Error();
        const { contentId: _id, ...proposal } = JSON.parse(canonicalDemoScreenProposal({ contentId, ...body } as DemoScreenProposal & {
            contentId: string;
        }));
        return proposal;
    }
    catch {
        throw new ApiError(422, 'Submit the exact Screen change fields.');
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
function current(row: LockedCollaborationDraft, id: string): Omit<DemoScreenStatus, 'operation'> {
    const draft = collaborationScratch(new Uint8Array(row.encoded_state)).draft;
    if (draft.kind !== 'demo')
        throw unavailableContent();
    return { content: { id, projectId: row.project_id, kind: 'demo', title: draft.title, revision: row.revision, generation: row.generation }, draft, stateBase64: Buffer.from(row.encoded_state).toString('base64') };
}
type Row = DemoScreenOperation & {
    contentId: string | null;
    proposalDigest: string | null;
    initialScreen: import('@ossie/shared').DemoScreen | null;
    causalAnchor: string | null;
    duplicateSource: DemoScreenDuplicateSource | null;
};
async function prior(tx: TransactionSQL, actor: string, operationId: string): Promise<Row | undefined> {
    return (await tx `SELECT operation_id::text AS "operationId",content_id::text AS "contentId",screen_id::text AS "screenId",action,placement,screen_digest AS "screenDigest",source_operation_id::text AS "sourceOperationId",generation,revision,proposal_digest AS "proposalDigest",initial_screen AS "initialScreen",causal_anchor::text AS "causalAnchor",duplicate_source AS "duplicateSource" FROM demo_screen_operations WHERE actor_id=${actor} AND operation_id=${operationId}::uuid`)[0] as Row | undefined;
}
function receipt(row: Row): DemoScreenOperation {
    const cardSource = row.action === 'create' && row.initialScreen && 'cardKind' in row.initialScreen
        ? demoCreatedCardSource(row.initialScreen, row.screenId, row.screenDigest) : undefined;
    return { operationId: row.operationId, action: row.action, screenId: row.screenId, placement: row.placement, screenDigest: row.screenDigest, sourceOperationId: row.sourceOperationId, generation: row.generation, revision: row.revision,
        ...(row.action === 'duplicate' && row.duplicateSource ? { duplicateSource: row.duplicateSource } : {}),
        ...(cardSource ? { cardSource } : {}) };
}
function match(row: Row | undefined, id: string, generation: number, digest?: string) {
    if (row && !row.contentId)
        throw new ApiError(410, 'This Screen change is no longer available.');
    if (row && (row.contentId !== id || row.generation !== generation || digest !== undefined && row.proposalDigest !== digest))
        throw new ApiError(409, 'This operation has another Screen proposal. Check its exact outcome.');
}
const conflict = () => new ApiError(409, 'This Screen or its position changed. Review it or explicitly Skip this history action.');
async function finish(tx: TransactionSQL, auth: Session, assertOwner: () => Promise<void>) { await assertOwner(); await assertCurrentSession(tx, auth); }
export async function readDemoScreenOperation(db: SQL, auth: Session, id: string, generation: number, operationId: string, assertOwner: () => Promise<void>) {
    return authenticatedMutation(db, auth, async (tx) => {
        const row = await authority(tx, auth, id), saved = await prior(tx, auth.user_id, operationId);
        match(saved, id, generation);
        if (!saved && row.generation !== generation)
            throw conflict();
        await finish(tx, auth, assertOwner);
        return { operation: saved ? receipt(saved) : null, ...current(row, id) };
    });
}
export async function commitDemoScreenOperation(db: SQL, storage: MediaStorage, auth: Session, id: string, operationId: string, proposal: DemoScreenProposal, roomRevision: number | null, assertOwner: () => Promise<void>) {
    return authenticatedMutation(db, auth, async (tx) => {
        await tx `SELECT pg_advisory_xact_lock(hashtextextended(${`${auth.user_id}:demo-screen:${operationId}`},0))`;
        const row = await authority(tx, auth, id), saved = await prior(tx, auth.user_id, operationId), digest = extensionDigest(canonicalDemoScreenProposal({ contentId: id, ...proposal }));
        match(saved, id, proposal.generation, digest);
        // Fresh authority precedes exact replay; replay precedes generation/room/media fences.
        if (saved) {
            await finish(tx, auth, assertOwner);
            return { operation: receipt(saved), ...current(row, id), recovered: true, update: null };
        }
        if (row.generation !== proposal.generation)
            throw conflict();
        if (roomRevision === null || roomRevision !== row.revision)
            throw new ApiError(503, 'Reconnect before changing Screens to this Draft.');
        if (proposal.expectedRevision !== null && proposal.expectedRevision !== row.revision)
            throw conflict();
        const previous = collaborationScratch(new Uint8Array(row.encoded_state)), doc = new Y.Doc();
        try {
            Y.applyUpdate(doc, previous.state);
            const vector = Y.encodeStateVector(doc), screenId = proposal.action === 'duplicate' ? createId() : proposal.screenId ?? createId();
            const isOriginal = ['create', 'delete', 'duplicate'].includes(proposal.action);
            const source = proposal.action === 'duplicate' && previous.draft.kind === 'demo'
                ? previous.draft.chapters.flatMap(chapter => chapter.screens).find(screen => screen.id === proposal.screenId) : undefined;
            if (proposal.action === 'duplicate' && !source) throw conflict();
            const duplicateSource = source ? { screenId: source.id, screenDigest: extensionDigest(JSON.stringify(source)), guideIds: source.overlays.map(() => createId()) } : null;
            let original: Row | undefined;
            if (proposal.action === 'remove' || proposal.action === 'restore') {
                original = await prior(tx, auth.user_id, proposal.sourceOperationId!);
                if (!original || !['create', 'delete', 'duplicate'].includes(original.action) || original.contentId !== id || original.generation !== proposal.generation || original.screenId !== screenId || !isDeepStrictEqual(original.placement, proposal.placement) || !original.initialScreen || !original.causalAnchor)
                    throw conflict();
                const value = original.initialScreen;
                if (value.id !== screenId || original.action === 'create' && demoCreatedScreenDigest(value) !== original.screenDigest)
                    throw conflict();
                const latest = (await tx `SELECT actor_id::text,operation_id::text,action,placement,source_operation_id::text FROM demo_screen_operations WHERE content_id=${id} AND generation=${proposal.generation} AND screen_id=${screenId} ORDER BY revision DESC LIMIT 1`)[0];
                const target = demoScreenRecords(doc).find(r => r.id === screenId);
                if (!target || !target.managed || target.deleted !== (proposal.action === 'restore') || !isDeepStrictEqual(target.screen, value) || original.action !== 'create' && extensionDigest(JSON.stringify(target.screen)) !== original.screenDigest || latest?.actor_id !== auth.user_id || latest.operation_id !== proposal.expectedOperationId || (proposal.action === 'restore' && (!isDeepStrictEqual(latest.placement, proposal.placement) || !((latest.action === 'remove' && latest.source_operation_id === proposal.sourceOperationId) || (original.action === 'delete' && latest.action === 'delete' && latest.operation_id === proposal.sourceOperationId)))))
                    throw conflict();
                if ((await tx `SELECT actor_id FROM demo_screen_watermarks WHERE content_id=${id} AND generation=${proposal.generation} AND screen_id=${screenId} AND actor_id<>${auth.user_id} AND sequence>${original.causalAnchor}::bigint LIMIT 1`)[0])
                    throw conflict();
                if ((await tx `SELECT id FROM demo_screen_operations WHERE content_id=${id} AND generation=${proposal.generation} AND screen_id=${screenId} AND actor_id<>${auth.user_id} AND revision>${original.revision} UNION ALL SELECT id FROM demo_screen_move_operations WHERE content_id=${id} AND generation=${proposal.generation} AND screen_id=${screenId} AND actor_id<>${auth.user_id} AND revision>${original.revision} LIMIT 1`)[0])
                    throw conflict();
            }
            const target = demoScreenRecords(doc).find(r => r.id === screenId);
            if (proposal.action === 'delete' && (!target || target.deleted))
                throw conflict();
            const input = proposal.action === 'create' ? proposal.screen! : source ?? original?.initialScreen ?? target!.screen;
            let width = original && !('cardKind' in original.initialScreen!) ? original.initialScreen!.width : 0, height = original && !('cardKind' in original.initialScreen!) ? original.initialScreen!.height : 0;
            // Hide reads no media; creation and restoration fully verify the destination.
            if ((proposal.action === 'create' || proposal.action === 'duplicate' || proposal.action === 'restore') && !('cardKind' in input)) {
                const asset = await verifiedLibraryScreenshot(tx, storage, row.project_id, input.assetId);
                width = asset.width;
                height = asset.height;
                if (original && !('cardKind' in original.initialScreen!) && (width !== original.initialScreen!.width || height !== original.initialScreen!.height))
                    throw conflict();
                if (source && !('cardKind' in source) && (width !== source.width || height !== source.height)) throw conflict();
            }
            let changed: {placement: DemoScreenPlacement; screen: DemoScreen};
            try {
                changed = proposal.action === 'create' ? 'cardKind' in proposal.screen!
                    ? createDemoCardScreen(doc, screenId, createId(), proposal.screen!, proposal.placement, {})
                    : createDemoScreen(doc, screenId, proposal.screen!, width, height, proposal.placement, {})
                    : proposal.action === 'duplicate' ? duplicateDemoScreen(doc, screenId, source!.id, duplicateSource!.guideIds, proposal.placement, {})
                    : proposal.action === 'delete' ? deleteDemoScreen(doc, screenId, proposal.placement, {})
                        : original!.action !== 'create' ? proposal.action === 'restore' ? restoreDeletedDemoScreen(doc, screenId, proposal.placement, {}) : deleteDemoScreen(doc, screenId, proposal.placement, {})
                            : proposal.action === 'restore' ? restoreDemoScreen(doc, screenId, proposal.placement, {}) : removeDemoScreen(doc, screenId, proposal.placement, {});
            }
            catch (error) {
                if (error instanceof DocumentMoveConflict)
                    throw conflict();
                throw new ApiError(422, 'This Screen change is invalid.');
            }
            const next = collaborationScratch(Y.encodeStateAsUpdate(doc)), update = Y.encodeStateAsUpdate(doc, vector), screenDigest = original?.screenDigest ?? extensionDigest(JSON.stringify(changed.screen));
            const operation = original?.action === 'duplicate' ? proposal.action === 'remove' ? 'content.draft.demo_screen_duplicate_undone' : 'content.draft.demo_screen_duplicate_redone' : original?.action === 'delete' ? proposal.action === 'restore' ? 'content.draft.demo_screen_delete_undone' : 'content.draft.demo_screen_delete_redone' : `content.draft.demo_screen_${proposal.action}d`;
            const committed = await persistCollaborationDraft(tx, auth, id, proposal.generation, row, previous, next, operation, { screenId, screenTitle: changed.screen.title, action: proposal.action, placement: changed.placement, ...(source ? { sourceScreenId: source.id, sourceScreenTitle: source.title } : {}) });
            if (!committed.changed)
                throw conflict();
            const anchor = isOriginal ? (await tx `SELECT sequence::text FROM demo_screen_watermarks WHERE content_id=${id} AND generation=${proposal.generation} AND screen_id=${screenId} AND actor_id=${auth.user_id}`)[0]?.sequence : null;
            if (isOriginal && !anchor)
                throw conflict();
            await tx `INSERT INTO demo_screen_operations(actor_id,operation_id,project_id,content_id,generation,screen_id,action,placement,screen_digest,proposal_digest,revision,source_operation_id,initial_screen,causal_anchor,duplicate_source) VALUES(${auth.user_id},${operationId}::uuid,${row.project_id},${id},${proposal.generation},${screenId},${proposal.action},${JSON.stringify(changed.placement)}::text::jsonb,${screenDigest},${digest},${committed.revision},${proposal.sourceOperationId}::uuid,${isOriginal ? JSON.stringify(changed.screen) : null}::text::jsonb,${anchor}::bigint,${duplicateSource ? JSON.stringify(duplicateSource) : null}::text::jsonb)`;
            await finish(tx, auth, assertOwner);
            return { operation: receipt((await prior(tx, auth.user_id, operationId))!), ...current({ ...row, revision: committed.revision, encoded_state: committed.state }, id), recovered: false, update };
        }
        finally {
            doc.destroy();
        }
    });
}
