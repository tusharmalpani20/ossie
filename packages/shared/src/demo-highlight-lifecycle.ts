import * as Y from 'yjs';
import { DRAFT_MAX_STATE_BYTES, draftId, invalidDraft, materializeDraft, materializeDemoHighlight } from './draft-validation';
import { validateDemoHighlightPlacement, type DemoHighlightPlacement } from './demo-highlight-model';
import { DocumentMoveConflict } from './document-ordering';
function state(doc: Y.Doc, origin: object) {
    if (!origin || typeof origin !== 'object')
        return invalidDraft();
    const draft = materializeDraft(doc);
    if (draft.kind !== 'demo')
        return invalidDraft();
    const root = doc.getMap('draft');
    return { draft, overlays: root.get('overlays') as Y.Map<Y.Map<unknown>> };
}
/** Validate the same next client clock and retained budgets before changing live state. */
function preflight(doc: Y.Doc, change: (candidate: Y.Doc) => void) {
    const candidate = new Y.Doc({ gc: doc.gc, gcFilter: doc.gcFilter });
    try {
        Y.applyUpdate(candidate, Y.encodeStateAsUpdate(doc));
        candidate.clientID = doc.clientID;
        change(candidate);
        if (Y.encodeStateAsUpdate(candidate).byteLength > DRAFT_MAX_STATE_BYTES)
            return invalidDraft();
        materializeDraft(candidate);
    }
    finally {
        candidate.destroy();
    }
}
function patch(doc: Y.Doc, id: string, placement: DemoHighlightPlacement, index: number, hidden: boolean, origin: object) {
    const root = doc.getMap('draft'), map = (root.get('overlays') as Y.Map<Y.Map<unknown>>).get(id)!;
    const order = (root.get('screens') as Y.Map<Y.Map<unknown>>).get(placement.screenId)!.get('overlayOrder') as Y.Array<string>;
    doc.transact(() => { if (hidden)
        order.delete(index, 1);
    else
        order.insert(index, [id]); map.set('deleted', hidden); }, origin);
}
/** Semantic caller owns the immutable source receipt, causal fences and authorization. */
export function removeDemoHighlight(doc: Y.Doc, id: string, raw: DemoHighlightPlacement, origin: object) {
    const { draft, overlays } = state(doc, origin), placement = validateDemoHighlightPlacement(raw), map = overlays.get(draftId(id));
    const screen = draft.chapters.flatMap(c => c.screens).find(s => s.id === placement.screenId), ids = screen?.overlays.map(o => o.id) ?? [], index = ids.indexOf(id);
    if (!map || map.get('type') !== 'highlight' || map.get('deleted') !== false || map.get('screenId') !== placement.screenId || index < 0 || (ids[index - 1] ?? null) !== placement.previousOverlayId || (ids[index + 1] ?? null) !== placement.nextOverlayId)
        throw new DocumentMoveConflict();
    const highlight = materializeDemoHighlight(id, map);
    preflight(doc, candidate => patch(candidate, id, placement, index, true, origin));
    patch(doc, id, placement, index, true, origin);
    return { highlight, placement };
}
export function restoreDemoHighlight(doc: Y.Doc, id: string, raw: DemoHighlightPlacement, origin: object) {
    const { draft, overlays } = state(doc, origin), placement = validateDemoHighlightPlacement(raw), map = overlays.get(draftId(id));
    const screen = draft.chapters.flatMap(c => c.screens).find(s => s.id === placement.screenId);
    if (!screen || !map || map.get('type') !== 'highlight' || map.get('deleted') !== true || map.get('screenId') !== placement.screenId)
        throw new DocumentMoveConflict();
    const ids = screen.overlays.map(o => o.id), index = placement.nextOverlayId === null ? ids.length : ids.indexOf(placement.nextOverlayId);
    if (index < 0 || (ids[index - 1] ?? null) !== placement.previousOverlayId || (ids[index] ?? null) !== placement.nextOverlayId)
        throw new DocumentMoveConflict();
    const highlight = materializeDemoHighlight(id, map);
    preflight(doc, candidate => patch(candidate, id, placement, index, false, origin));
    patch(doc, id, placement, index, false, origin);
    return { highlight, placement };
}
/** Ordinary deletion shares native retention; the server receipt distinguishes its history family. */
export const deleteDemoHighlight = removeDemoHighlight;
export const restoreDeletedDemoHighlight = restoreDemoHighlight;
