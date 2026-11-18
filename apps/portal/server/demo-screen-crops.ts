import { isDeepStrictEqual as equal } from 'node:util';
import type { SQL, TransactionSQL } from 'bun';
import * as Y from 'yjs';
import {
    canonicalDemoScreenCropProposal, setDemoScreenCrop, restoreDemoScreenCrop, demoCropTransitionValid,
    DocumentMoveConflict, documentCropProjection, validateDemoScreenCropOperation,
    type DemoScreenshotScreen, type DemoScreenCropProposal,
    type DemoScreenCropOperation, type DemoScreenCropStatus,
} from '@ossie/shared';
import { ApiError, authenticatedMutation, assertCurrentSession, type Session } from './core';
import { contentAccess } from './content-store';
import { unavailableContent } from './content-validation';
import { collaborationScratch, persistCollaborationDraft, lockedDraft, type LockedCollaborationDraft } from './collaboration-store';
import { verifiedLibraryScreenshot } from './document-screenshot';
import { extensionDigest } from './extension-protocol';
import type { MediaStorage } from './media-storage';
import { readDemoScreenSnapshot } from './demo-screen-replacements';
import { hasLaterUnrecordedDemoScreenshotEdit } from './demo-screenshot-history';

export function demoScreenCropProposal(contentId: string, body: Record<string, unknown>): DemoScreenCropProposal {
    try {
        if (Object.hasOwn(body, 'contentId')) throw Error('Untrusted scope');
        const { contentId: _id, ...proposal } = JSON.parse(canonicalDemoScreenCropProposal({ contentId, ...body } as DemoScreenCropProposal & { contentId: string }));
        return proposal;
    } catch {
        throw new ApiError(422, 'Submit the exact reviewed Screen crop fields.');
    }
}
const conflict = () => new ApiError(409, 'This Screen or its overlays changed. Review it or explicitly Skip this history action.');
async function authority(tx: TransactionSQL, auth: Session, id: string) {
    await contentAccess(tx, auth, id);
    const saved = (await tx`SELECT generation FROM contents WHERE id=${id}`)[0];
    const row = await lockedDraft(tx, auth, id, saved.generation);
    if (row.kind !== 'demo') throw unavailableContent();
    return row;
}
function current(row: LockedCollaborationDraft, id: string): Omit<DemoScreenCropStatus, 'operation'> {
    const draft = collaborationScratch(new Uint8Array(row.encoded_state)).draft;
    if (draft.kind !== 'demo') throw unavailableContent();
    return { content: { id, projectId: row.project_id, kind: 'demo', title: draft.title, revision: row.revision, generation: row.generation }, draft, stateBase64: Buffer.from(row.encoded_state).toString('base64') };
}
type Row = Omit<DemoScreenCropOperation, 'history'> & {
    contentId: string | null;
    proposalDigest: string | null;
    beforeScreen: unknown;
    afterScreen: unknown;
    causalAnchor: string | null;
};
async function prior(tx: TransactionSQL, actorId: string, operationId: string): Promise<Row | undefined> {
    return (await tx`SELECT operation_id::text AS "operationId",content_id::text AS "contentId",screen_id::text AS "screenId",
      action,before_digest AS "beforeDigest",after_digest AS "afterDigest",source_operation_id::text AS "sourceOperationId",
      generation,revision,proposal_digest AS "proposalDigest",before_screen AS "beforeScreen",after_screen AS "afterScreen",
      causal_anchor::text AS "causalAnchor" FROM demo_screen_crop_operations
      WHERE actor_id=${actorId} AND operation_id=${operationId}::uuid`)[0] as Row | undefined;
}

function originalHistory(row: Row) {
    const before = readDemoScreenSnapshot(row.beforeScreen), after = readDemoScreenSnapshot(row.afterScreen);
    if ('cardKind' in before || 'cardKind' in after) throw conflict();
    if (row.action !== 'save' || row.sourceOperationId !== null || !row.causalAnchor || !/^[1-9][0-9]*$/.test(row.causalAnchor)
        || before.id !== row.screenId || after.id !== row.screenId || !demoCropTransitionValid(before, after)
        || equal(before, after) || extensionDigest(JSON.stringify(before)) !== row.beforeDigest
        || extensionDigest(JSON.stringify(after)) !== row.afterDigest) throw conflict();
    return { before, after };
}
function receipt(row: Row): DemoScreenCropOperation {
    return validateDemoScreenCropOperation({ operationId: row.operationId, action: row.action, screenId: row.screenId,
        beforeDigest: row.beforeDigest, afterDigest: row.afterDigest, sourceOperationId: row.sourceOperationId,
        generation: row.generation, revision: row.revision, history: row.action === 'save' ? originalHistory(row) : null });
}
function match(saved: Row | undefined, id: string, generation: number, digest?: string) {
    if (saved && !saved.contentId) throw new ApiError(410, 'This Screen crop is no longer available.');
    if (saved && (saved.contentId !== id || saved.generation !== generation || digest !== undefined && saved.proposalDigest !== digest))
        throw new ApiError(409, 'This operation has another Screen crop proposal. Check its exact outcome.');
}
async function finish(tx: TransactionSQL, auth: Session, assertOwner: () => Promise<void>) {
    await assertOwner();
    await assertCurrentSession(tx, auth);
}
export async function readDemoScreenCropOperation(db: SQL, auth: Session, id: string, generation: number, operationId: string, assertOwner: () => Promise<void>) {
    return authenticatedMutation(db, auth, async tx => {
        const row = await authority(tx, auth, id), saved = await prior(tx, auth.user_id, operationId);
        match(saved, id, generation);
        // Exact authorized absence permits recovery even after Draft retirement.
        const operation = saved ? receipt(saved) : null;
        await finish(tx, auth, assertOwner);
        return { operation, ...current(row, id) };
    });
}
export async function commitDemoScreenCropOperation(db: SQL, storage: MediaStorage, auth: Session, id: string, operationId: string, proposal: DemoScreenCropProposal, roomRevision: number | null, assertOwner: () => Promise<void>) {
    return authenticatedMutation(db, auth, async tx => {
        await tx`SELECT pg_advisory_xact_lock(hashtextextended(${`${auth.user_id}:demo-screen-crop:${operationId}`},0))`;
        const row = await authority(tx, auth, id), saved = await prior(tx, auth.user_id, operationId);
        const digest = extensionDigest(canonicalDemoScreenCropProposal({ contentId: id, ...proposal }));
        match(saved, id, proposal.generation, digest);
        // Exact recovery is authorized before current room, generation and file fences.
        if (saved) {
            const operation = receipt(saved);
            await finish(tx, auth, assertOwner);
            return { operation, ...current(row, id), recovered: true, update: null };
        }
        if (row.generation !== proposal.generation) throw conflict();
        if (roomRevision === null || roomRevision !== row.revision)
            throw new ApiError(503, 'Reconnect before saving Screen crops in this Draft.');
        if (proposal.expectedRevision !== null && proposal.expectedRevision !== row.revision) throw conflict();
        const previous = collaborationScratch(new Uint8Array(row.encoded_state));
        if (previous.draft.kind !== 'demo') throw unavailableContent();
        const target = previous.draft.chapters.flatMap(chapter => chapter.screens).find(screen => screen.id === proposal.screenId);
        if (!target || 'cardKind' in target || extensionDigest(JSON.stringify(target)) !== proposal.expectedScreenDigest) throw conflict();
        let original: Row | undefined, history: { before: DemoScreenshotScreen; after: DemoScreenshotScreen } | undefined;
        if (proposal.action !== 'save') {
            original = await prior(tx, auth.user_id, proposal.sourceOperationId!);
            if (!original || original.contentId !== id || original.generation !== proposal.generation || original.screenId !== target.id) throw conflict();
            history = originalHistory(original);
            const expected = proposal.action === 'undo' ? history.after : history.before;
            if (!equal(target, expected)) throw conflict();
            const latest = (await tx`SELECT actor_id::text,operation_id::text,revision FROM demo_screen_crop_operations
              WHERE content_id=${id} AND generation=${proposal.generation} AND screen_id=${target.id} ORDER BY revision DESC LIMIT 1`)[0];
            if (latest?.actor_id !== auth.user_id || latest.operation_id !== proposal.expectedOperationId) throw conflict();
            if (await hasLaterUnrecordedDemoScreenshotEdit(tx, id, proposal.generation, target.id, latest.revision)) throw conflict();
            if ((await tx`SELECT actor_id FROM demo_screen_watermarks WHERE content_id=${id} AND generation=${proposal.generation}
              AND screen_id=${target.id} AND actor_id<>${auth.user_id} AND sequence>${original.causalAnchor}::bigint LIMIT 1`)[0]) throw conflict();
            // Lifecycle/movement receipts remain a barrier even after values/order return,
            // independently of newer own crop operations masking their latest UUID.
            if ((await tx`SELECT id FROM demo_screen_operations WHERE content_id=${id} AND generation=${proposal.generation} AND screen_id=${target.id} AND actor_id<>${auth.user_id} AND revision>${original.revision}
              UNION ALL SELECT id FROM demo_screen_move_operations WHERE content_id=${id} AND generation=${proposal.generation} AND screen_id=${target.id} AND actor_id<>${auth.user_id} AND revision>${original.revision}
              UNION ALL SELECT id FROM demo_screen_replacement_operations WHERE content_id=${id} AND generation=${proposal.generation} AND screen_id=${target.id} AND actor_id<>${auth.user_id} AND revision>${original.revision}
              UNION ALL SELECT id FROM demo_screen_crop_operations WHERE content_id=${id} AND generation=${proposal.generation} AND screen_id=${target.id} AND actor_id<>${auth.user_id} AND revision>${original.revision} LIMIT 1`)[0]) throw conflict();
        }
        // Crop always presents the same immutable original. Verify its current
        // bytes and authoritative dimensions before certifying new geometry.
        const asset = await verifiedLibraryScreenshot(tx, storage, row.project_id, target.assetId);
        if (asset.width !== target.width || asset.height !== target.height) throw conflict();
        const targetSnapshot = proposal.action === 'save' ? null : proposal.action === 'undo' ? history!.before : history!.after;
        const crop = proposal.action === 'save' ? proposal.crop : targetSnapshot!.crop;
        if (crop && !documentCropProjection(asset, crop))
            throw new ApiError(422, 'This crop is too small to preview. Review its bounds.');
        const doc = new Y.Doc();
        try {
            Y.applyUpdate(doc, previous.state);
            const vector = Y.encodeStateVector(doc);
            let changed: { before: DemoScreenshotScreen; after: DemoScreenshotScreen };
            try {
                changed = proposal.action === 'save'
                    ? setDemoScreenCrop(doc, target.id, target, proposal.crop, {}, proposal.removeOverlayIds)
                    : restoreDemoScreenCrop(doc, target.id, target, targetSnapshot!, {});
            } catch (error) {
                if (error instanceof DocumentMoveConflict) throw conflict();
                throw new ApiError(422, 'This Screen crop is invalid.');
            }
            const next = collaborationScratch(Y.encodeStateAsUpdate(doc)), update = Y.encodeStateAsUpdate(doc, vector);
            // Each inverse reports its actual direction while the source snapshots
            // and original foreign watermark remain immutable.
            const beforeDigest = extensionDigest(JSON.stringify(changed.before));
            const afterDigest = extensionDigest(JSON.stringify(changed.after));
            if (original && afterDigest !== (proposal.action === 'undo' ? original.beforeDigest : original.afterDigest)) throw conflict();
            const event = proposal.action === 'save' ? 'content.draft.demo_screen_crop_saved'
                : proposal.action === 'undo' ? 'content.draft.demo_screen_crop_undone' : 'content.draft.demo_screen_crop_redone';
            const result = await persistCollaborationDraft(tx, auth, id, proposal.generation, row, previous, next, event, {
                screenId: target.id, assetId: target.assetId,
                beforeCrop: changed.before.crop ?? null, afterCrop: changed.after.crop ?? null,
                removedOverlayIds: changed.before.overlays.filter(overlay=>!changed.after.overlays.some(item=>item.id===overlay.id)).map(overlay=>overlay.id),
            });
            if (!result.changed) throw conflict();
            const anchor = proposal.action === 'save' ? (await tx`SELECT sequence::text FROM demo_screen_watermarks
              WHERE content_id=${id} AND generation=${proposal.generation} AND screen_id=${target.id} AND actor_id=${auth.user_id}`)[0]?.sequence : null;
            if (proposal.action === 'save' && !anchor) throw conflict();
            await tx`INSERT INTO demo_screen_crop_operations(actor_id,operation_id,project_id,content_id,generation,screen_id,action,before_digest,after_digest,proposal_digest,revision,source_operation_id,before_screen,after_screen,causal_anchor)
              VALUES(${auth.user_id},${operationId}::uuid,${row.project_id},${id},${proposal.generation},${target.id},${proposal.action},${beforeDigest},${afterDigest},${digest},${result.revision},${proposal.sourceOperationId}::uuid,
              ${proposal.action === 'save' ? JSON.stringify(changed.before) : null}::text::jsonb,${proposal.action === 'save' ? JSON.stringify(changed.after) : null}::text::jsonb,${anchor}::bigint)`;
            const operation = receipt((await prior(tx, auth.user_id, operationId))!);
            await finish(tx, auth, assertOwner);
            return { operation, ...current({ ...row, revision: result.revision, encoded_state: result.state }, id), recovered: false, update };
        } finally { doc.destroy(); }
    });
}
