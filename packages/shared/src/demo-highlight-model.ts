import * as Y from 'yjs';
import type { DemoHighlight, DemoHighlightInput } from './draft-types';
import { DRAFT_MAX_ACTIONS, DRAFT_MAX_STATE_BYTES, draftId, invalidDraft, materializeDraft, materializeDemoHighlight, validateDemoHighlightRect, validateDemoHighlightText } from './draft-validation';
import { DocumentMoveConflict } from './document-ordering';
export type DemoHighlightPlacement = {
    screenId: string;
    previousOverlayId: string | null;
    nextOverlayId: string | null;
};
function exact(value: unknown, keys: string[]) {
    if (!value || typeof value !== 'object' || Array.isArray(value) || Reflect.ownKeys(value).length !== keys.length || Reflect.ownKeys(value).some(key => typeof key !== 'string' || !keys.includes(key)))
        return invalidDraft();
    return value as Record<string, unknown>;
}
export function validateDemoHighlightInput(value: unknown): DemoHighlightInput {
    const input = exact(value, ['title', 'tooltip', 'rect', 'style', 'intensity', 'color']);
    const title = validateDemoHighlightText(input.title, false).trim(), tooltip = validateDemoHighlightText(input.tooltip, true);
    if (input.style !== 'outline' && input.style !== 'scrim' || input.intensity !== 'low' && input.intensity !== 'medium' && input.intensity !== 'high' || input.color !== 'primary' && input.color !== 'highlight')
        return invalidDraft();
    return { title, tooltip, rect: validateDemoHighlightRect(input.rect), style: input.style, intensity: input.intensity, color: input.color };
}
export function initialDemoHighlight(id: string, input: DemoHighlightInput): DemoHighlight {
    const p = validateDemoHighlightInput(input);
    return { id: draftId(id), type: 'highlight', title: p.title, tooltip: p.tooltip, rect: p.rect, style: p.style, intensity: p.intensity, color: p.color, enabled: true };
}
export function canonicalInitialDemoHighlight(id: string, input: DemoHighlightInput) { return JSON.stringify(initialDemoHighlight(id, input)); }
export function validateDemoHighlightPlacement(value: unknown): DemoHighlightPlacement {
    const p = exact(value, ['screenId', 'previousOverlayId', 'nextOverlayId']), previousOverlayId = p.previousOverlayId === null ? null : draftId(p.previousOverlayId), nextOverlayId = p.nextOverlayId === null ? null : draftId(p.nextOverlayId);
    if (previousOverlayId !== null && previousOverlayId === nextOverlayId)
        return invalidDraft();
    return { screenId: draftId(p.screenId), previousOverlayId, nextOverlayId };
}
function insert(doc: Y.Doc, highlight: DemoHighlight, placement: DemoHighlightPlacement, index: number, origin: object) {
    const root = doc.getMap('draft'), overlays = root.get('overlays') as Y.Map<Y.Map<unknown>>, screens = root.get('screens') as Y.Map<Y.Map<unknown>>;
    doc.transact(() => {
        overlays.set(highlight.id, new Y.Map<unknown>([['id', highlight.id], ['type', 'highlight'], ['title', new Y.Text(highlight.title)], ['tooltip', new Y.Text(highlight.tooltip)], ['rect', new Y.Map(Object.entries(highlight.rect))], ['style', highlight.style], ['intensity', highlight.intensity], ['color', highlight.color], ['enabled', true], ['screenId', placement.screenId], ['deleted', false]]));
        (screens.get(placement.screenId)!.get('overlayOrder') as Y.Array<string>).insert(index, [highlight.id]);
    }, origin);
}
/** Trusted semantic caller owns authority and persistence; raw/native admission stays frozen. */
export function createDemoHighlight(doc: Y.Doc, id: string, input: DemoHighlightInput, raw: DemoHighlightPlacement, origin: object) {
    if (!origin || typeof origin !== 'object')
        return invalidDraft();
    const highlight = initialDemoHighlight(id, input), placement = validateDemoHighlightPlacement(raw), draft = materializeDraft(doc);
    if (draft.kind !== 'demo')
        return invalidDraft();
    const root = doc.getMap('draft'), overlays = root.get('overlays') as Y.Map<unknown>;
    if (['overlays', 'screens', 'chapters'].some(key => (root.get(key) as Y.Map<unknown>).has(id)) || overlays.size >= DRAFT_MAX_ACTIONS)
        return invalidDraft();
    const screen = draft.chapters.flatMap(chapter => chapter.screens).find(screen => screen.id === placement.screenId);
    if (!screen)
        throw new DocumentMoveConflict();
    const ids = screen.overlays.map(overlay => overlay.id), index = placement.nextOverlayId === null ? ids.length : ids.indexOf(placement.nextOverlayId);
    if (index < 0 || (ids[index - 1] ?? null) !== placement.previousOverlayId || (ids[index] ?? null) !== placement.nextOverlayId)
        throw new DocumentMoveConflict();
    // Same GC policy and native client clock make the candidate's byte budget exact.
    const candidate = new Y.Doc({ gc: doc.gc, gcFilter: doc.gcFilter });
    try {
        Y.applyUpdate(candidate, Y.encodeStateAsUpdate(doc));
        candidate.clientID = doc.clientID;
        insert(candidate, highlight, placement, index, origin);
        if (Y.encodeStateAsUpdate(candidate).byteLength > DRAFT_MAX_STATE_BYTES)
            return invalidDraft();
        materializeDraft(candidate);
    }
    finally {
        candidate.destroy();
    }
    insert(doc, highlight, placement, index, origin);
    return { highlight, placement };
}
export function demoHighlightRecords(doc: Y.Doc) {
    if (materializeDraft(doc).kind !== 'demo')
        return [];
    const overlays = doc.getMap('draft').get('overlays') as Y.Map<Y.Map<unknown>>;
    return [...overlays].filter(([, map]) => map.get('type') === 'highlight').map(([id, map]) => ({ id, screenId: map.get('screenId') as string, deleted: map.get('deleted') === true, highlight: materializeDemoHighlight(id, map) })).sort((a, b) => a.id.localeCompare(b.id));
}
