import * as Y from 'yjs';
import type { DemoScreen, DemoScreenshotScreen } from './draft-types';
import { DRAFT_MAX_STATE_BYTES, draftDimension, draftId, draftString, invalidDraft, materializeDemoOverlay, materializeDraft } from './draft-validation';
import { DocumentMoveConflict } from './document-ordering';
import { validateDocumentCrop } from './document-annotations';

export type DemoScreenReplacementImage = { assetId: string; altText: string; width: number; height: number; fit: 'contain'; keepGuides: boolean };
function same(a: unknown, b: unknown): boolean {
    if (a === b) return true;
    if (!a || !b || typeof a !== 'object' || typeof b !== 'object' || Array.isArray(a) !== Array.isArray(b)) return false;
    const left = Object.keys(a), right = Object.keys(b);
    return left.length === right.length && left.every(key => Object.prototype.hasOwnProperty.call(b, key) && same((a as Record<string, unknown>)[key], (b as Record<string, unknown>)[key]));
}
function altText(value: unknown) {
    const text = draftString(value, 1, 1000);
    if (!text.trim() || /[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/u.test(text)) return invalidDraft();
    return text;
}
function source(doc: Y.Doc, id: string, expected: DemoScreen, origin: object) {
    if (!origin || typeof origin !== 'object') return invalidDraft();
    const draft = materializeDraft(doc);
    if (draft.kind !== 'demo') return invalidDraft();
    const current = draft.chapters.flatMap(chapter => chapter.screens).find(screen => screen.id === draftId(id));
    if (!current || 'cardKind' in current || 'cardKind' in expected || !same(current, expected)) throw new DocumentMoveConflict();
    return current;
}
function image(value: DemoScreenReplacementImage): DemoScreenReplacementImage {
    if (!value || typeof value !== 'object' || Array.isArray(value) || Object.keys(value).length !== 6 || Object.keys(value).some(key => !['assetId', 'altText', 'width', 'height', 'fit', 'keepGuides'].includes(key)) || value.fit !== 'contain' || typeof value.keepGuides !== 'boolean') return invalidDraft();
    return { assetId: draftId(value.assetId), altText: altText(value.altText), width: draftDimension(value.width), height: draftDimension(value.height), fit: 'contain', keepGuides: value.keepGuides };
}
function validateTarget(doc: Y.Doc, before: DemoScreenshotScreen, target: DemoScreenshotScreen) {
    const keys = ['id', 'title', 'assetId', 'altText', 'width', 'height', 'fit', 'overlays', ...(target && Object.hasOwn(target, 'crop') ? ['crop'] : [])];
    if (!target || typeof target !== 'object' || Array.isArray(target) || Object.keys(target).length !== keys.length || Object.keys(target).some(key => !keys.includes(key)) || target.id !== before.id || target.title !== before.title || target.fit !== 'contain' || !Array.isArray(target.overlays)) return invalidDraft();
    if (Object.hasOwn(target, 'crop')) validateDocumentCrop(target.crop);
    // Image operations do not own the crop; inverses cannot overwrite a later presentation edit.
    if (!same(before.crop, target.crop)) throw new DocumentMoveConflict();
    draftId(target.assetId); draftDimension(target.width); draftDimension(target.height);
    // Retained native descriptions preserve literal text, including legacy whitespace.
    draftString(target.altText, 1, 1000);
    if (same(before, target)) throw new DocumentMoveConflict();
    const guides = doc.getMap('draft').get('overlays') as Y.Map<Y.Map<unknown>>;
    const beforeIds = before.overlays.map(guide => guide.id), targetIds = target.overlays.map(guide => draftId(guide.id));
    if (new Set(targetIds).size !== targetIds.length) return invalidDraft();
    const oldSet = new Set(beforeIds), nextSet = new Set(targetIds);
    // A replacement inverse may add or remove its retained membership, never exchange children.
    if (!beforeIds.every(id => nextSet.has(id)) && !targetIds.every(id => oldSet.has(id))) throw new DocumentMoveConflict();
    if (!same(beforeIds.filter(id => nextSet.has(id)), targetIds.filter(id => oldSet.has(id)))) throw new DocumentMoveConflict();
    for (const guide of target.overlays) {
        const map = guides.get(guide.id);
        if (!map || !same(materializeDemoOverlay(guide.id, map), guide)) throw new DocumentMoveConflict();
        if (!oldSet.has(guide.id) && (map.get('deleted') !== true || map.get('screenId') !== before.id)) throw new DocumentMoveConflict();
    }
}
function patch(doc: Y.Doc, before: DemoScreenshotScreen, target: DemoScreenshotScreen, origin: object) {
    const root = doc.getMap('draft'), screen = (root.get('screens') as Y.Map<Y.Map<unknown>>).get(before.id)!, guides = root.get('overlays') as Y.Map<Y.Map<unknown>>;
    const order = screen.get('overlayOrder') as Y.Array<string>, oldIds = before.overlays.map(guide => guide.id), ids = target.overlays.map(guide => guide.id);
    doc.transact(() => {
        for (const key of ['assetId', 'width', 'height', 'fit'] as const) if (before[key] !== target[key]) screen.set(key, target[key]);
        if (before.altText !== target.altText) { const text = screen.get('altText') as Y.Text; text.delete(0, text.length); text.insert(0, target.altText); }
        // Preserve surviving membership Items; only removed/restored entries need new allocation.
        for (let i = oldIds.length - 1; i >= 0; i--) if (!ids.includes(oldIds[i]!)) {
            const guide = guides.get(oldIds[i]!)!;
            if (!guide.has('screenId')) guide.set('screenId', before.id);
            guide.set('deleted', true); order.delete(i, 1);
        }
        for (let i = 0; i < ids.length; i++) if (!oldIds.includes(ids[i]!)) { guides.get(ids[i]!)!.set('deleted', false); order.insert(i, [ids[i]!]); }
    }, origin);
}
function apply(doc: Y.Doc, before: DemoScreenshotScreen, target: DemoScreenshotScreen, origin: object) {
    validateTarget(doc, before, target);
    const candidate = new Y.Doc({ gc: doc.gc });
    try {
        Y.applyUpdate(candidate, Y.encodeStateAsUpdate(doc));
        // Match the caller's next clock allocation so the preflight byte budget is exact.
        candidate.clientID = doc.clientID;
        patch(candidate, before, target, origin);
        if (Y.encodeStateAsUpdate(candidate).byteLength > DRAFT_MAX_STATE_BYTES) return invalidDraft();
        materializeDraft(candidate);
    } finally { candidate.destroy(); }
    patch(doc, before, target, origin);
    return { before, after: target };
}
/** Semantic caller supplies authorization and causal guards; this helper never replaces native containers. */
export function replaceDemoScreenImage(doc: Y.Doc, screenId: string, expected: DemoScreen, next: DemoScreenReplacementImage, origin: object): { before: DemoScreenshotScreen; after: DemoScreenshotScreen } {
    const before = source(doc, screenId, expected, origin), replacement = image(next);
    if (replacement.assetId === before.assetId) return invalidDraft();
    const after = { ...before, assetId: replacement.assetId, altText: replacement.altText, width: replacement.width, height: replacement.height, fit: replacement.fit, overlays: replacement.keepGuides ? before.overlays : [] };
    return apply(doc, before, after, origin);
}
/** Restore operation-owned image/alt/membership only; never overwrite retained Guide payloads.
 * The caller's causal receipt must authorize every restored ID: ownership alone cannot
 * distinguish this operation's removed children from independently hidden Guides.
 */
export function restoreDemoScreenImage(doc: Y.Doc, screenId: string, expectedCurrent: DemoScreen, targetOriginal: DemoScreen, origin: object): { before: DemoScreenshotScreen; after: DemoScreenshotScreen } {
    const before = source(doc, screenId, expectedCurrent, origin);
    if ('cardKind' in targetOriginal) return invalidDraft();
    return apply(doc, before, structuredClone(targetOriginal), origin);
}
