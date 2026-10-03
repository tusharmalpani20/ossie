import { isDeepStrictEqual } from 'node:util';
import type { SQL, TransactionSQL } from 'bun';
import * as Y from 'yjs';
import { createId, canonicalDemoGuideProposal, canonicalInitialDemoGuide, demoGuideRecords, createDemoGuide, removeDemoGuide, restoreDemoGuide, deleteDemoGuide, DocumentMoveConflict, type DemoGuideProposal, type DemoGuideOperation, type DemoGuideStatus } from '@ossie/shared';
import { ApiError, authenticatedMutation, assertCurrentSession, type Session } from './core';
import { contentAccess } from './content-store';
import { unavailableContent } from './content-validation';
import { collaborationScratch, persistCollaborationDraft, lockedDraft, type LockedCollaborationDraft } from './collaboration-store';
import { extensionDigest } from './extension-protocol';
export function demoGuideProposal(contentId: string, body: Record<string, unknown>): DemoGuideProposal {
    try {
        if (Object.hasOwn(body, 'contentId'))
            throw new Error();
        const { contentId: _id, ...proposal } = JSON.parse(canonicalDemoGuideProposal({ contentId, ...body } as DemoGuideProposal & {
            contentId: string;
        }));
        return proposal;
    }
    catch {
        throw new ApiError(422, 'Submit the exact Guide change fields.');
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
function current(row: LockedCollaborationDraft, id: string): Omit<DemoGuideStatus, 'operation'> {
    const draft = collaborationScratch(new Uint8Array(row.encoded_state)).draft;
    if (draft.kind !== 'demo')
        throw unavailableContent();
    return { content: { id, projectId: row.project_id, kind: 'demo', title: draft.title, revision: row.revision, generation: row.generation }, draft, stateBase64: Buffer.from(row.encoded_state).toString('base64') };
}
type Row = DemoGuideOperation & {
    contentId: string | null;
    proposalDigest: string | null;
    initialGuide: import('@ossie/shared').DemoGuide | null;
    causalAnchor: string | null;
};
async function prior(tx: TransactionSQL, actor: string, operationId: string): Promise<Row | undefined> {
    return (await tx `SELECT operation_id::text AS "operationId",content_id::text AS "contentId",guide_id::text AS "guideId",action,placement,guide_digest AS "guideDigest",source_operation_id::text AS "sourceOperationId",generation,revision,proposal_digest AS "proposalDigest",initial_guide AS "initialGuide",causal_anchor::text AS "causalAnchor" FROM demo_guide_operations WHERE actor_id=${actor} AND operation_id=${operationId}::uuid`)[0] as Row | undefined;
}
function receipt(row: Row): DemoGuideOperation { return { operationId: row.operationId, action: row.action, guideId: row.guideId, placement: row.placement, guideDigest: row.guideDigest, sourceOperationId: row.sourceOperationId, generation: row.generation, revision: row.revision }; }
function match(row: Row | undefined, id: string, generation: number, digest?: string) {
    if (row && !row.contentId)
        throw new ApiError(410, 'This Guide change is no longer available.');
    if (row && (row.contentId !== id || row.generation !== generation || digest !== undefined && row.proposalDigest !== digest))
        throw new ApiError(409, 'This operation has another Guide proposal. Check its exact outcome.');
}
const conflict = () => new ApiError(409, 'This Guide or its position changed. Review it or explicitly Skip this history action.');
async function finish(tx: TransactionSQL, auth: Session, assertOwner: () => Promise<void>) { await assertOwner(); await assertCurrentSession(tx, auth); }
export async function readDemoGuideOperation(db: SQL, auth: Session, id: string, generation: number, operationId: string, assertOwner: () => Promise<void>) {
    return authenticatedMutation(db, auth, async (tx) => {
        const row = await authority(tx, auth, id), saved = await prior(tx, auth.user_id, operationId);
        match(saved, id, generation);
        if (!saved && row.generation !== generation)
            throw conflict();
        await finish(tx, auth, assertOwner);
        return { operation: saved ? receipt(saved) : null, ...current(row, id) };
    });
}
export async function commitDemoGuideOperation(db: SQL, auth: Session, id: string, operationId: string, proposal: DemoGuideProposal, roomRevision: number | null, assertOwner: () => Promise<void>) {
    return authenticatedMutation(db, auth, async (tx) => {
        await tx `SELECT pg_advisory_xact_lock(hashtextextended(${`${auth.user_id}:demo-guide:${operationId}`},0))`;
        const row = await authority(tx, auth, id), saved = await prior(tx, auth.user_id, operationId), digest = extensionDigest(canonicalDemoGuideProposal({ contentId: id, ...proposal }));
        match(saved, id, proposal.generation, digest);
        // Fresh authority precedes exact replay; replay precedes generation/room/media fences.
        if (saved) {
            await finish(tx, auth, assertOwner);
            return { operation: receipt(saved), ...current(row, id), recovered: true, update: null };
        }
        if (row.generation !== proposal.generation)
            throw conflict();
        if (roomRevision === null || roomRevision !== row.revision)
            throw new ApiError(503, 'Reconnect before changing Guides in this Draft.');
        if (proposal.expectedRevision !== null && proposal.expectedRevision !== row.revision)
            throw conflict();
        const previous = collaborationScratch(new Uint8Array(row.encoded_state)), doc = new Y.Doc();
        try {
            Y.applyUpdate(doc, previous.state);
            const vector = Y.encodeStateVector(doc), guideId = proposal.guideId ?? createId();
            let original: Row | undefined;
            if (proposal.action === 'remove' || proposal.action === 'restore') {
                original = await prior(tx, auth.user_id, proposal.sourceOperationId!);
                if (!original || (original.action !== 'create' && original.action !== 'delete') || original.contentId !== id || original.generation !== proposal.generation || original.guideId !== guideId || !isDeepStrictEqual(original.placement, proposal.placement) || !original.initialGuide || !original.causalAnchor)
                    throw conflict();
                const value = original.initialGuide;
                if (value.id !== guideId || original.action === 'create' && (value.body !== '' || extensionDigest(canonicalInitialDemoGuide(guideId, { title: value.title, accessibleText: value.accessibleText, point: value.point, destination: value.destination })) !== original.guideDigest))
                    throw conflict();
                const latest = (await tx `SELECT actor_id::text,operation_id::text,action,placement,source_operation_id::text FROM demo_guide_operations WHERE content_id=${id} AND generation=${proposal.generation} AND guide_id=${guideId} ORDER BY revision DESC LIMIT 1`)[0];
                const target = demoGuideRecords(doc).find(r => r.id === guideId);
                // A restore consumes the matching hide root; hides may follow another
                // own restored root while retaining the immutable creation source.
                const matchingHide = latest?.action === 'remove' && latest.source_operation_id === proposal.sourceOperationId
                    || original.action === 'delete' && latest?.action === 'delete' && latest.operation_id === proposal.sourceOperationId;
                if (!target || !target.managed || target.screenId !== proposal.placement.screenId || target.deleted !== (proposal.action === 'restore') || !isDeepStrictEqual(target.guide, value)
                    || original.action === 'delete' && extensionDigest(JSON.stringify(target.guide)) !== original.guideDigest
                    || latest?.actor_id !== auth.user_id || latest.operation_id !== proposal.expectedOperationId
                    || proposal.action === 'restore' && (!matchingHide || !isDeepStrictEqual(latest.placement, proposal.placement)))
                    throw conflict();
                if ((await tx `SELECT actor_id FROM demo_guide_watermarks WHERE content_id=${id} AND generation=${proposal.generation} AND guide_id=${guideId} AND actor_id<>${auth.user_id} AND sequence>${original.causalAnchor}::bigint LIMIT 1`)[0])
                    throw conflict();
                if ((await tx `SELECT id FROM demo_guide_operations WHERE content_id=${id} AND generation=${proposal.generation} AND guide_id=${guideId} AND actor_id<>${auth.user_id} AND revision>${original.revision} LIMIT 1`)[0])
                    throw conflict();
            }
            const input = proposal.guide!;
            if (proposal.action === 'create' && previous.draft.kind === 'demo') {
                if (input.destination.type === 'screen' && !previous.draft.chapters.some(c => c.screens.some(s => s.id === (input.destination as {
                    screenId: string;
                }).screenId)))
                    throw conflict();
                if (input.destination.type === 'chapter' && !previous.draft.chapters.find(c => c.id === (input.destination as {
                    chapterId: string;
                }).chapterId)?.screens.length)
                    throw conflict();
            }
            let changed: ReturnType<typeof createDemoGuide>;
            try {
                if (proposal.action === 'create')
                    changed = createDemoGuide(doc, guideId, input, proposal.placement, {});
                else if (proposal.action === 'delete' || original?.action === 'delete' && proposal.action === 'remove')
                    changed = deleteDemoGuide(doc, guideId, proposal.placement, {});
                else
                    changed = proposal.action === 'restore' ? restoreDemoGuide(doc, guideId, proposal.placement, {}) : removeDemoGuide(doc, guideId, proposal.placement, {});
            }
            catch (error) {
                if (error instanceof DocumentMoveConflict)
                    throw conflict();
                throw new ApiError(422, 'This Guide change is invalid.');
            }
            const next = collaborationScratch(Y.encodeStateAsUpdate(doc)), update = Y.encodeStateAsUpdate(doc, vector), guideDigest = original?.guideDigest ?? extensionDigest(JSON.stringify(changed.guide));
            const operation = original?.action === 'delete' ? proposal.action === 'restore' ? 'content.draft.demo_guide_delete_undone' : 'content.draft.demo_guide_delete_redone' : `content.draft.demo_guide_${proposal.action}d`;
            const committed = await persistCollaborationDraft(tx, auth, id, proposal.generation, row, previous, next, operation, { guideId, guideTitle: changed.guide.title, action: proposal.action, placement: changed.placement });
            if (!committed.changed)
                throw conflict();
            const anchor = (proposal.action === 'create' || proposal.action === 'delete') ? (await tx `SELECT sequence::text FROM demo_guide_watermarks WHERE content_id=${id} AND generation=${proposal.generation} AND guide_id=${guideId} AND actor_id=${auth.user_id}`)[0]?.sequence : null;
            if ((proposal.action === 'create' || proposal.action === 'delete') && !anchor)
                throw conflict();
            await tx `INSERT INTO demo_guide_operations(actor_id,operation_id,project_id,content_id,generation,guide_id,action,placement,guide_digest,proposal_digest,revision,source_operation_id,initial_guide,causal_anchor) VALUES(${auth.user_id},${operationId}::uuid,${row.project_id},${id},${proposal.generation},${guideId},${proposal.action},${JSON.stringify(changed.placement)}::text::jsonb,${guideDigest},${digest},${committed.revision},${proposal.sourceOperationId}::uuid,${(proposal.action === 'create' || proposal.action === 'delete') ? JSON.stringify(changed.guide) : null}::text::jsonb,${anchor}::bigint)`;
            await finish(tx, auth, assertOwner);
            return { operation: receipt((await prior(tx, auth.user_id, operationId))!), ...current({ ...row, revision: committed.revision, encoded_state: committed.state }, id), recovered: false, update };
        }
        finally {
            doc.destroy();
        }
    });
}
