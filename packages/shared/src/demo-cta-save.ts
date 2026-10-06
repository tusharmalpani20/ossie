import * as Y from 'yjs';
import type { DemoCtaRect, DemoGuideDestination } from './draft-types';
import { DRAFT_MAX_STATE_BYTES, draftId, invalidDraft, materializeDraft, validateDemoCtaRect } from './draft-validation';
import { validateDemoGuideDestination } from './demo-guide-destination';
export type DemoCtaSave = {
    rect: DemoCtaRect;
    style: 'primary' | 'neutral';
    destination: DemoGuideDestination;
};
function exact(value: unknown, keys: readonly string[]): Record<string, unknown> {
    if (!value || typeof value !== 'object' || Array.isArray(value) || Reflect.ownKeys(value).length !== keys.length || Reflect.ownKeys(value).some(key => typeof key !== 'string' || !keys.includes(key)))
        return invalidDraft();
    return value as Record<string, unknown>;
}
/** Coupled fields only; retained orphaned routes and literal safe URLs remain valid. */
export function validateDemoCtaSave(value: unknown): DemoCtaSave {
    const bundle = exact(value, ['rect', 'style', 'destination']);
    const rect = validateDemoCtaRect(exact(bundle.rect, ['x', 'y', 'width', 'height']));
    if (bundle.style !== 'primary' && bundle.style !== 'neutral')
        return invalidDraft();
    const destination = bundle.destination;
    if (!destination || typeof destination !== 'object' || Array.isArray(destination))
        return invalidDraft();
    const type = (destination as Record<string, unknown>).type;
    const target = type === 'screen' ? 'screenId' : type === 'chapter' ? 'chapterId' : type === 'url' ? 'url' : null;
    return { rect, style: bundle.style, destination: validateDemoGuideDestination(exact(destination, target ? ['type', target] : ['type'])) };
}
function visible(doc: Y.Doc, id: string) {
    draftId(id);
    const draft = materializeDraft(doc);
    if (draft.kind !== 'demo')
        return invalidDraft();
    const screen = draft.chapters.flatMap(chapter => chapter.screens).find(screen => screen.overlays.some(overlay => overlay.type === 'cta' && overlay.id === id));
    if (!screen)
        return invalidDraft();
    const map = (doc.getMap('draft').get('overlays') as Y.Map<Y.Map<unknown>>).get(id)!;
    if (map.get('type') !== 'cta' || map.get('deleted') !== false || map.get('screenId') !== screen.id)
        return invalidDraft();
    const cta = screen.overlays.find(overlay => overlay.type === 'cta' && overlay.id === id)!;
    if (cta.type !== 'cta')
        return invalidDraft();
    return { map, bundle: validateDemoCtaSave({ rect: cta.rect, style: cta.style, destination: cta.destination }) };
}
/** A copied review bundle, never mutable aliases to retained native containers. */
export function getDraftCtaSave(doc: Y.Doc, id: string): DemoCtaSave { return visible(doc, id).bundle; }
function apply(map: Y.Map<unknown>, bundle: DemoCtaSave) {
    const rect = map.get('rect') as Y.Map<number>, destination = map.get('destination') as Y.Map<unknown>;
    for (const [key, value] of Object.entries(bundle.rect))
        if (rect.get(key) !== value)
            rect.set(key, value);
    if (map.get('style') !== bundle.style)
        map.set('style', bundle.style);
    // Delete only visible obsolete destination keys; old tombstoned Items remain.
    for (const key of destination.keys())
        if (!Object.hasOwn(bundle.destination, key))
            destination.delete(key);
    for (const [key, value] of Object.entries(bundle.destination))
        if (destination.get(key) !== value)
            destination.set(key, value);
}
/** Preflight the exact next native clock before touching the caller or actor history. */
export function editDraftCtaSave(doc: Y.Doc, id: string, value: DemoCtaSave, origin: object): boolean {
    if (!origin || typeof origin !== 'object')
        return invalidDraft();
    const bundle = validateDemoCtaSave(value), current = visible(doc, id);
    if (JSON.stringify(current.bundle) === JSON.stringify(bundle))
        return false;
    const candidate = new Y.Doc({ gc: doc.gc, gcFilter: doc.gcFilter });
    try {
        Y.applyUpdate(candidate, Y.encodeStateAsUpdate(doc));
        candidate.clientID = doc.clientID;
        const native = visible(candidate, id).map;
        candidate.transact(() => apply(native, bundle), origin);
        if (Y.encodeStateAsUpdate(candidate).byteLength > DRAFT_MAX_STATE_BYTES)
            return invalidDraft();
        materializeDraft(candidate);
    }
    finally {
        candidate.destroy();
    }
    doc.transact(() => apply(current.map, bundle), origin);
    return true;
}
