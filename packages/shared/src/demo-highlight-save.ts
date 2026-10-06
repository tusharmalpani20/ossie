import * as Y from 'yjs';
import type { DemoHighlightInput } from './draft-types';
import { DRAFT_MAX_STATE_BYTES, draftId, invalidDraft, materializeDraft, validateDemoHighlightRect, validateDemoHighlightText } from './draft-validation';
export type DemoHighlightSave = DemoHighlightInput;
/** Save/inverses preserve literal retained labels; only Create normalizes initial title. */
export function validateDemoHighlightSave(value: unknown): DemoHighlightSave {
    const keys = ['title', 'tooltip', 'rect', 'style', 'intensity', 'color'];
    if (!value || typeof value !== 'object' || Array.isArray(value) || Reflect.ownKeys(value).length !== 6 || Reflect.ownKeys(value).some(key => typeof key !== 'string' || !keys.includes(key)))
        return invalidDraft();
    const b = value as Record<string, unknown>;
    if (b.style !== 'outline' && b.style !== 'scrim' || b.intensity !== 'low' && b.intensity !== 'medium' && b.intensity !== 'high' || b.color !== 'primary' && b.color !== 'highlight')
        return invalidDraft();
    return { title: validateDemoHighlightText(b.title, false), tooltip: validateDemoHighlightText(b.tooltip, true), rect: validateDemoHighlightRect(b.rect), style: b.style, intensity: b.intensity, color: b.color };
}
/** Full settings in stable key order supply the server's source/current digest input. */
export function canonicalDemoHighlightSave(value: DemoHighlightSave) { return JSON.stringify(validateDemoHighlightSave(value)); }
function visible(doc: Y.Doc, id: string) {
    draftId(id);
    const draft = materializeDraft(doc);
    if (draft.kind !== 'demo')
        return invalidDraft();
    const screen = draft.chapters.flatMap(c => c.screens).find(s => s.overlays.some(o => o.type === 'highlight' && o.id === id));
    if (!screen)
        return invalidDraft();
    const map = (doc.getMap('draft').get('overlays') as Y.Map<Y.Map<unknown>>).get(id)!;
    if (map.get('type') !== 'highlight' || map.get('deleted') !== false || map.get('screenId') !== screen.id)
        return invalidDraft();
    const highlight = screen.overlays.find(o => o.id === id)!;
    if (highlight.type !== 'highlight')
        return invalidDraft();
    return { map, bundle: validateDemoHighlightSave({ title: highlight.title, tooltip: highlight.tooltip, rect: highlight.rect, style: highlight.style, intensity: highlight.intensity, color: highlight.color }) };
}
export function getDraftHighlightSave(doc: Y.Doc, id: string): DemoHighlightSave { return visible(doc, id).bundle; }
function apply(map: Y.Map<unknown>, bundle: DemoHighlightSave) {
    for (const key of ['title', 'tooltip'] as const) {
        const text = map.get(key) as Y.Text;
        if (text.toString() !== bundle[key]) {
            text.delete(0, text.length);
            text.insert(0, bundle[key]);
        }
    }
    const rect = map.get('rect') as Y.Map<number>;
    for (const [key, value] of Object.entries(bundle.rect))
        if (rect.get(key) !== value)
            rect.set(key, value);
    for (const key of ['style', 'intensity', 'color'] as const)
        if (map.get(key) !== bundle[key])
            map.set(key, bundle[key]);
}
/** Trusted semantic caller owns review/receipt/causal guards; raw labels stay frozen. */
export function editDraftHighlightSave(doc: Y.Doc, id: string, value: DemoHighlightSave, origin: object): boolean {
    if (!origin || typeof origin !== 'object')
        return invalidDraft();
    const bundle = validateDemoHighlightSave(value), current = visible(doc, id);
    if (canonicalDemoHighlightSave(current.bundle) === canonicalDemoHighlightSave(bundle))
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
