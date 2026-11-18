import { isDeepStrictEqual as equal } from 'node:util';
import type { SQL, TransactionSQL } from 'bun';
import * as Y from 'yjs';
import {
    buildBlankDraft, decodeDraft, draftBodyToNative, createDemoCardNative, canonicalDemoScreenReplacementProposal,
    replaceDemoScreenImage, restoreDemoScreenImage, DocumentMoveConflict, DRAFT_MAX_CANONICAL_BYTES, DRAFT_MAX_ACTIONS,
    type DemoScreen, type DemoScreenshotScreen, type DemoScreenReplacementProposal,
    type DemoScreenReplacementOperation, type DemoScreenReplacementStatus,
} from '@ossie/shared';
import { ApiError, authenticatedMutation, assertCurrentSession, type Session } from './core';
import { contentAccess } from './content-store';
import { unavailableContent } from './content-validation';
import { collaborationScratch, persistCollaborationDraft, lockedDraft, type LockedCollaborationDraft } from './collaboration-store';
import { verifiedLibraryScreenshot } from './document-screenshot';
import { hasLaterUnrecordedDemoScreenshotEdit } from './demo-screenshot-history';
import { extensionDigest } from './extension-protocol';
import type { MediaStorage } from './media-storage';

export function demoScreenReplacementProposal(contentId: string, body: Record<string, unknown>): DemoScreenReplacementProposal {
    try {
        if (Object.hasOwn(body, 'contentId')) throw Error('Untrusted scope');
        const { contentId: _id, ...proposal } = JSON.parse(canonicalDemoScreenReplacementProposal({ contentId, ...body } as DemoScreenReplacementProposal & { contentId: string }));
        return proposal;
    } catch {
        throw new ApiError(422, 'Submit the exact reviewed Screen replacement fields.');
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
function current(row: LockedCollaborationDraft, id: string): Omit<DemoScreenReplacementStatus, 'operation'> {
    const draft = collaborationScratch(new Uint8Array(row.encoded_state)).draft;
    if (draft.kind !== 'demo') throw unavailableContent();
    return { content: { id, projectId: row.project_id, kind: 'demo', title: draft.title, revision: row.revision, generation: row.generation }, draft, stateBase64: Buffer.from(row.encoded_state).toString('base64') };
}
type Row = Omit<DemoScreenReplacementOperation, 'history'> & {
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
      causal_anchor::text AS "causalAnchor" FROM demo_screen_replacement_operations
      WHERE actor_id=${actorId} AND operation_id=${operationId}::uuid`)[0] as Row | undefined;
}

/** JSONB key order is not canonical. Reuse the native schema to validate and
 * re-materialize literal snapshots, rather than an initial-input normalizer. */
export function readDemoScreenSnapshot(value: unknown): DemoScreen {
    const doc = new Y.Doc();
    try {
        if (!value || typeof value !== 'object' || Array.isArray(value)) throw conflict();
        const screen = value as DemoScreen;
        if (!Array.isArray(screen.overlays) || screen.overlays.length > DRAFT_MAX_ACTIONS
            || Buffer.byteLength(JSON.stringify(value)) > DRAFT_MAX_CANONICAL_BYTES) throw conflict();
        Y.applyUpdate(doc, buildBlankDraft('demo', 'x', '').state);
        const root = doc.getMap('draft');
        const screens = root.get('screens') as Y.Map<Y.Map<unknown>>;
        const guides = root.get('overlays') as Y.Map<Y.Map<unknown>>;
        const chapter = [...(root.get('chapters') as Y.Map<Y.Map<unknown>>).values()][0]!;
        chapter.set('title', new Y.Text('x'));
        if ('cardKind' in screen) {
            const native = createDemoCardNative(screen);
            screens.set(screen.id, native.screen);
            guides.set(screen.overlays[0].id, native.action);
            (chapter.get('screenOrder') as Y.Array<string>).push([screen.id]);
            const draft = decodeDraft(Y.encodeStateAsUpdate(doc));
            if (draft.kind !== 'demo' || !equal(draft.chapters[0]!.screens[0], value)) throw conflict();
            return draft.chapters[0]!.screens[0]!;
        }
        const order = new Y.Array<string>();
        const record = new Y.Map<unknown>([
            ['id', screen.id], ['title', new Y.Text(screen.title)], ['assetId', screen.assetId],
            ['altText', new Y.Text(screen.altText)], ['width', screen.width], ['height', screen.height],
            ['fit', screen.fit], ['overlayOrder', order],
        ]);
        // Crop is an optional literal presentation value. Preserve its absence
        // and let the native schema validate it without input normalization.
        if (Object.hasOwn(screen, 'crop')) record.set('crop', structuredClone(screen.crop));
        screens.set(screen.id, record);
        for (const overlay of screen.overlays) {
            if (!overlay || typeof overlay !== 'object' || typeof overlay.title !== 'string') throw conflict();
            if (overlay.type === 'text') {
                // Receipt bodies are immutable canonical snapshots. Validate the
                // original grammar without borrowing current peer-modified prose.
                guides.set(overlay.id, new Y.Map<unknown>([
                    ['id', overlay.id], ['type', 'text'], ['title', new Y.Text(overlay.title)],
                    ['body', draftBodyToNative(overlay.body)], ['rect', new Y.Map(Object.entries(overlay.rect))],
                    ['enabled', overlay.enabled], ['screenId', screen.id], ['deleted', false],
                ]));
                order.push([overlay.id]);
                continue;
            }
            if (overlay.type === 'highlight') {
                if (typeof overlay.tooltip !== 'string') throw conflict();
                guides.set(overlay.id, new Y.Map<unknown>([
                    ['id', overlay.id], ['type', 'highlight'], ['title', new Y.Text(overlay.title)],
                    ['tooltip', new Y.Text(overlay.tooltip)], ['rect', new Y.Map(Object.entries(overlay.rect))],
                    ['style', overlay.style], ['intensity', overlay.intensity], ['color', overlay.color],
                    ['enabled', overlay.enabled], ['screenId', screen.id], ['deleted', false],
                ]));
                order.push([overlay.id]);
                continue;
            }
            if (typeof overlay.accessibleText !== 'string') throw conflict();
            const map = new Y.Map<unknown>([
                ['id', overlay.id], ['type', overlay.type], ['title', new Y.Text(overlay.title)],
                ['accessibleText', new Y.Text(overlay.accessibleText)], ['trigger', overlay.trigger], ['enabled', overlay.enabled],
                ['destination', new Y.Map(Object.entries(overlay.destination))],
            ]);
            if (overlay.type === 'cta') {
                map.set('rect', new Y.Map(Object.entries(overlay.rect)));
                map.set('style', overlay.style);
                map.set('screenId', screen.id);
                map.set('deleted', false);
            } else {
                if (typeof overlay.body !== 'string') throw conflict();
                map.set('body', new Y.Text(overlay.body));
                map.set('point', new Y.Map(Object.entries(overlay.point)));
                if (overlay.appearance) {
                    if (overlay.appearance.placement !== 'auto') map.set('bubblePlacement', overlay.appearance.placement);
                    if (!overlay.appearance.pointerVisible) map.set('pointerVisible', false);
                }
            }
            guides.set(overlay.id, map);
            order.push([overlay.id]);
        }
        (chapter.get('screenOrder') as Y.Array<string>).push([screen.id]);
        const draft = decodeDraft(Y.encodeStateAsUpdate(doc));
        if (draft.kind !== 'demo') throw conflict();
        const materialized = draft.chapters[0]!.screens[0]!;
        if (!equal(materialized, value)) throw conflict();
        return materialized;
    } catch {
        throw conflict();
    } finally { doc.destroy(); }
}
/** Optional visual counts keep existing Guide/CTA Audit summary bytes unchanged. */
export function demoReplacementOverlaySummary(before: DemoScreen, after: DemoScreen) {
    const count = (screen: DemoScreen, type: 'guide' | 'cta' | 'highlight') => screen.overlays.filter(overlay => overlay.type === type).length;
    const ctasRemoved = Math.max(0, count(before, 'cta') - count(after, 'cta'));
    const ctasRestored = Math.max(0, count(after, 'cta') - count(before, 'cta'));
    const highlightsRemoved = Math.max(0, count(before, 'highlight') - count(after, 'highlight'));
    const highlightsRestored = Math.max(0, count(after, 'highlight') - count(before, 'highlight'));
    return {
        guidesRemoved: Math.max(0, count(before, 'guide') - count(after, 'guide')),
        guidesRestored: Math.max(0, count(after, 'guide') - count(before, 'guide')),
        keepGuides: equal(before.overlays, after.overlays),
        ...(ctasRemoved ? {ctasRemoved} : {}), ...(ctasRestored ? {ctasRestored} : {}),
        ...(highlightsRemoved ? {highlightsRemoved} : {}), ...(highlightsRestored ? {highlightsRestored} : {}),
    };
}
function originalHistory(row: Row) {
    const before = readDemoScreenSnapshot(row.beforeScreen), after = readDemoScreenSnapshot(row.afterScreen);
    if ('cardKind' in before || 'cardKind' in after) throw conflict();
    if (row.action !== 'replace' || row.sourceOperationId !== null || !row.causalAnchor || !/^[1-9][0-9]*$/.test(row.causalAnchor)
        || before.id !== row.screenId || after.id !== row.screenId || before.assetId === after.assetId
        || before.title !== after.title || extensionDigest(JSON.stringify(before)) !== row.beforeDigest
        || extensionDigest(JSON.stringify(after)) !== row.afterDigest
        || Object.hasOwn(before, 'crop') !== Object.hasOwn(after, 'crop') || !equal(before.crop, after.crop)
        || after.overlays.length !== 0 && !equal(before.overlays, after.overlays)) throw conflict();
    return { before, after };
}
function receipt(row: Row): DemoScreenReplacementOperation {
    return { operationId: row.operationId, action: row.action, screenId: row.screenId,
        beforeDigest: row.beforeDigest, afterDigest: row.afterDigest, sourceOperationId: row.sourceOperationId,
        generation: row.generation, revision: row.revision, history: row.action === 'replace' ? originalHistory(row) : null };
}
function match(saved: Row | undefined, id: string, generation: number, digest?: string) {
    if (saved && !saved.contentId) throw new ApiError(410, 'This Screen replacement is no longer available.');
    if (saved && (saved.contentId !== id || saved.generation !== generation || digest !== undefined && saved.proposalDigest !== digest))
        throw new ApiError(409, 'This operation has another Screen replacement proposal. Check its exact outcome.');
}
async function finish(tx: TransactionSQL, auth: Session, assertOwner: () => Promise<void>) {
    await assertOwner();
    await assertCurrentSession(tx, auth);
}
export async function readDemoScreenReplacementOperation(db: SQL, auth: Session, id: string, generation: number, operationId: string, assertOwner: () => Promise<void>) {
    return authenticatedMutation(db, auth, async tx => {
        const row = await authority(tx, auth, id), saved = await prior(tx, auth.user_id, operationId);
        match(saved, id, generation);
        // Exact authorized absence permits recovery even after Draft retirement.
        const operation = saved ? receipt(saved) : null;
        await finish(tx, auth, assertOwner);
        return { operation, ...current(row, id) };
    });
}
export async function commitDemoScreenReplacementOperation(db: SQL, storage: MediaStorage, auth: Session, id: string, operationId: string, proposal: DemoScreenReplacementProposal, roomRevision: number | null, assertOwner: () => Promise<void>) {
    return authenticatedMutation(db, auth, async tx => {
        await tx`SELECT pg_advisory_xact_lock(hashtextextended(${`${auth.user_id}:demo-screen-replacement:${operationId}`},0))`;
        const row = await authority(tx, auth, id), saved = await prior(tx, auth.user_id, operationId);
        const digest = extensionDigest(canonicalDemoScreenReplacementProposal({ contentId: id, ...proposal }));
        match(saved, id, proposal.generation, digest);
        // Exact recovery is authorized before current room, generation and file fences.
        if (saved) {
            const operation = receipt(saved);
            await finish(tx, auth, assertOwner);
            return { operation, ...current(row, id), recovered: true, update: null };
        }
        if (row.generation !== proposal.generation) throw conflict();
        if (roomRevision === null || roomRevision !== row.revision)
            throw new ApiError(503, 'Reconnect before replacing Screens in this Draft.');
        if (proposal.expectedRevision !== null && proposal.expectedRevision !== row.revision) throw conflict();
        const previous = collaborationScratch(new Uint8Array(row.encoded_state));
        if (previous.draft.kind !== 'demo') throw unavailableContent();
        const target = previous.draft.chapters.flatMap(chapter => chapter.screens).find(screen => screen.id === proposal.screenId);
        if (!target || 'cardKind' in target || extensionDigest(JSON.stringify(target)) !== proposal.expectedScreenDigest) throw conflict();
        let original: Row | undefined, history: { before: DemoScreenshotScreen; after: DemoScreenshotScreen } | undefined;
        if (proposal.action !== 'replace') {
            original = await prior(tx, auth.user_id, proposal.sourceOperationId!);
            if (!original || original.contentId !== id || original.generation !== proposal.generation || original.screenId !== target.id) throw conflict();
            history = originalHistory(original);
            const expected = proposal.action === 'undo' ? history.after : history.before;
            if (!equal(target, expected)) throw conflict();
            const latest = (await tx`SELECT actor_id::text,operation_id::text,revision FROM demo_screen_replacement_operations
              WHERE content_id=${id} AND generation=${proposal.generation} AND screen_id=${target.id} ORDER BY revision DESC LIMIT 1`)[0];
            if (latest?.actor_id !== auth.user_id || latest.operation_id !== proposal.expectedOperationId) throw conflict();
            if (await hasLaterUnrecordedDemoScreenshotEdit(tx, id, proposal.generation, target.id, latest.revision)) throw conflict();
            if ((await tx`SELECT actor_id FROM demo_screen_watermarks WHERE content_id=${id} AND generation=${proposal.generation}
              AND screen_id=${target.id} AND actor_id<>${auth.user_id} AND sequence>${original.causalAnchor}::bigint LIMIT 1`)[0]) throw conflict();
            // Lifecycle/movement receipts remain a barrier even after values/order return,
            // independently of newer own replacement operations masking their latest UUID.
            if ((await tx`SELECT id FROM demo_screen_operations WHERE content_id=${id} AND generation=${proposal.generation} AND screen_id=${target.id} AND actor_id<>${auth.user_id} AND revision>${original.revision}
              UNION ALL SELECT id FROM demo_screen_move_operations WHERE content_id=${id} AND generation=${proposal.generation} AND screen_id=${target.id} AND actor_id<>${auth.user_id} AND revision>${original.revision}
              UNION ALL SELECT id FROM demo_screen_replacement_operations WHERE content_id=${id} AND generation=${proposal.generation} AND screen_id=${target.id} AND actor_id<>${auth.user_id} AND revision>${original.revision} LIMIT 1`)[0]) throw conflict();
        }
        const destination = proposal.action === 'replace' ? proposal.replacement!.assetId
            : proposal.action === 'undo' ? history!.before.assetId : history!.after.assetId;
        if (proposal.action === 'replace' && destination === target.assetId)
            throw new ApiError(422, 'Choose a different screenshot.');
        // Moving away from an unavailable current original is a supported repair path.
        const asset = await verifiedLibraryScreenshot(tx, storage, row.project_id, destination);
        const targetSnapshot = proposal.action === 'replace' ? null : proposal.action === 'undo' ? history!.before : history!.after;
        if (targetSnapshot && (asset.width !== targetSnapshot.width || asset.height !== targetSnapshot.height)) throw conflict();
        const doc = new Y.Doc();
        try {
            Y.applyUpdate(doc, previous.state);
            const vector = Y.encodeStateVector(doc);
            let changed: { before: DemoScreen; after: DemoScreen };
            try {
                changed = proposal.action === 'replace'
                    ? replaceDemoScreenImage(doc, target.id, target, { assetId: destination, altText: proposal.replacement!.altText, width: asset.width, height: asset.height, fit: 'contain', keepGuides: proposal.replacement!.keepGuides }, {})
                    : restoreDemoScreenImage(doc, target.id, target, targetSnapshot!, {});
            } catch (error) {
                if (error instanceof DocumentMoveConflict) throw conflict();
                throw new ApiError(422, 'This Screen replacement is invalid.');
            }
            const next = collaborationScratch(Y.encodeStateAsUpdate(doc)), update = Y.encodeStateAsUpdate(doc, vector);
            // Each receipt describes its actual transition; immutable source
            // orientation remains in the original replacement's snapshots.
            const beforeDigest = extensionDigest(JSON.stringify(changed.before));
            const afterDigest = extensionDigest(JSON.stringify(changed.after));
            if (original && afterDigest !== (proposal.action === 'undo' ? original.beforeDigest : original.afterDigest)) throw conflict();
            const event = proposal.action === 'replace' ? 'content.draft.demo_screen_replaced'
                : proposal.action === 'undo' ? 'content.draft.demo_screen_replacement_undone' : 'content.draft.demo_screen_replacement_redone';
            const result = await persistCollaborationDraft(tx, auth, id, proposal.generation, row, previous, next, event, {
                screenId: target.id, sourceAssetId: target.assetId, replacementAssetId: destination,
                ...demoReplacementOverlaySummary(changed.before, changed.after),
            });
            if (!result.changed) throw conflict();
            const anchor = proposal.action === 'replace' ? (await tx`SELECT sequence::text FROM demo_screen_watermarks
              WHERE content_id=${id} AND generation=${proposal.generation} AND screen_id=${target.id} AND actor_id=${auth.user_id}`)[0]?.sequence : null;
            if (proposal.action === 'replace' && !anchor) throw conflict();
            await tx`INSERT INTO demo_screen_replacement_operations(actor_id,operation_id,project_id,content_id,generation,screen_id,action,before_digest,after_digest,proposal_digest,revision,source_operation_id,before_screen,after_screen,causal_anchor)
              VALUES(${auth.user_id},${operationId}::uuid,${row.project_id},${id},${proposal.generation},${target.id},${proposal.action},${beforeDigest},${afterDigest},${digest},${result.revision},${proposal.sourceOperationId}::uuid,
              ${proposal.action === 'replace' ? JSON.stringify(changed.before) : null}::text::jsonb,${proposal.action === 'replace' ? JSON.stringify(changed.after) : null}::text::jsonb,${anchor}::bigint)`;
            const operation = receipt((await prior(tx, auth.user_id, operationId))!);
            await finish(tx, auth, assertOwner);
            return { operation, ...current({ ...row, revision: result.revision, encoded_state: result.state }, id), recovered: false, update };
        } finally { doc.destroy(); }
    });
}
