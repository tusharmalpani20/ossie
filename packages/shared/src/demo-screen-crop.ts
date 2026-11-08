import * as Y from 'yjs';
import type { DemoOverlay, DemoScreen, DemoScreenshotScreen, DocumentCrop } from './draft-types';
import { DRAFT_MAX_STATE_BYTES, draftId, invalidDraft, materializeDraft } from './draft-validation';
import { validateDocumentCrop } from './document-annotations';
import { DocumentMoveConflict } from './document-ordering';

function same(a: unknown, b: unknown): boolean {
  if (a === b) return true;
  if (!a || !b || typeof a !== 'object' || typeof b !== 'object' || Array.isArray(a) !== Array.isArray(b)) return false;
  const left = Object.keys(a), right = Object.keys(b);
  return left.length === right.length && left.every(key => Object.hasOwn(b, key) && same((a as Record<string, unknown>)[key], (b as Record<string, unknown>)[key]));
}
function source(doc: Y.Doc, id: string, expected: DemoScreen, origin: object): DemoScreenshotScreen {
  if (!origin || typeof origin !== 'object') return invalidDraft();
  const draft = materializeDraft(doc);
  if (draft.kind !== 'demo') return invalidDraft();
  const current = draft.chapters.flatMap(chapter => chapter.screens).find(screen => screen.id === draftId(id));
  if (!current || 'cardKind' in current || !same(current, expected)) throw new DocumentMoveConflict();
  return current;
}
function withoutCrop(screen: DemoScreenshotScreen) {
  const { crop: _crop, ...rest } = screen;
  return rest;
}
/** All source geometry must fit; a boundary-touching point/rectangle remains inside. */
export function demoCropAffectedOverlays(screen: DemoScreenshotScreen, crop: DocumentCrop | null): DemoOverlay[] {
  if (!crop) return [];
  return screen.overlays.filter(overlay => overlay.type === 'guide'
    ? overlay.point.x < crop.x || overlay.point.y < crop.y || overlay.point.x > crop.x + crop.width || overlay.point.y > crop.y + crop.height
    : overlay.rect.x < crop.x || overlay.rect.y < crop.y || overlay.rect.x + overlay.rect.width > crop.x + crop.width || overlay.rect.y + overlay.rect.height > crop.y + crop.height);
}
/** Receipts may contain crop-only edits or exactly the confirmed affected removals. */
export function demoCropTransitionValid(before: DemoScreenshotScreen, after: DemoScreenshotScreen): boolean {
  const { overlays: beforeOverlays, ...left } = withoutCrop(before), { overlays: afterOverlays, ...right } = withoutCrop(after);
  if (!same(left, right) || same(before.crop, after.crop)) return false;
  if (same(beforeOverlays, afterOverlays)) return true;
  const affected = new Set(demoCropAffectedOverlays(before, after.crop ?? null).map(overlay => overlay.id));
  return affected.size > 0 && same(beforeOverlays.filter(overlay => !affected.has(overlay.id)), afterOverlays);
}
function patch(doc: Y.Doc, before: DemoScreenshotScreen, target: DemoScreenshotScreen, origin: object) {
  const root=doc.getMap('draft'), screen=(root.get('screens') as Y.Map<Y.Map<unknown>>).get(target.id)!;
  const overlays=root.get('overlays') as Y.Map<Y.Map<unknown>>, order=screen.get('overlayOrder') as Y.Array<string>;
  const beforeIds=new Set(before.overlays.map(overlay=>overlay.id)), targetIds=new Set(target.overlays.map(overlay=>overlay.id));
  doc.transact(() => {
    if (Object.hasOwn(target, 'crop')) screen.set('crop', { ...target.crop! });
    else screen.delete('crop');
    for (const id of beforeIds) if (!targetIds.has(id)) {
      const map=overlays.get(id)!;
      // Captured Guides acquire explicit lifecycle ownership on their first deletion.
      if (!map.has('screenId')) map.set('screenId',target.id);
      map.set('deleted',true); order.delete(order.toArray().indexOf(id),1);
    }
    for (const [index, overlay] of target.overlays.entries()) if (!beforeIds.has(overlay.id)) {
      const map=overlays.get(overlay.id);
      if (!map || map.get('deleted')!==true || map.get('screenId')!==target.id) throw new DocumentMoveConflict();
      map.set('deleted',false); order.insert(index,[overlay.id]);
    }
  }, origin);
}
function apply(doc: Y.Doc, before: DemoScreenshotScreen, after: DemoScreenshotScreen, origin: object) {
  if (same(before, after)) throw new DocumentMoveConflict();
  const candidate = new Y.Doc({ gc: doc.gc });
  try {
    Y.applyUpdate(candidate, Y.encodeStateAsUpdate(doc));
    // Match the caller's next allocation, including its retained editing history.
    candidate.clientID = doc.clientID;
    patch(candidate, before, after, origin);
    if (Y.encodeStateAsUpdate(candidate).byteLength > DRAFT_MAX_STATE_BYTES) return invalidDraft();
    const next=materializeDraft(candidate);
    if(next.kind!=='demo'||!same(next.chapters.flatMap(chapter=>chapter.screens).find(screen=>screen.id===after.id),after))throw new DocumentMoveConflict();
  } finally { candidate.destroy(); }
  patch(doc, before, after, origin);
  return { before, after };
}
/** Crop and explicitly confirmed affected removals share one guarded semantic mutation. */
export function setDemoScreenCrop(doc: Y.Doc, screenId: string, expectedScreen: DemoScreen, cropOrNull: DocumentCrop | null, origin: object, removeOverlayIds?: readonly string[]): { before: DemoScreenshotScreen; after: DemoScreenshotScreen } {
  const before = source(doc, screenId, expectedScreen, origin);
  const after = structuredClone(before);
  if (cropOrNull === null) delete after.crop;
  else after.crop = validateDocumentCrop(cropOrNull);
  if (removeOverlayIds !== undefined) {
    const affected=demoCropAffectedOverlays(before,after.crop??null).map(overlay=>overlay.id);
    if (!Array.isArray(removeOverlayIds)||new Set(removeOverlayIds).size!==removeOverlayIds.length||!same([...removeOverlayIds].sort(),affected.sort()))throw new DocumentMoveConflict();
    const removed=new Set(removeOverlayIds);after.overlays=after.overlays.filter(overlay=>!removed.has(overlay.id));
  }
  if (!demoCropTransitionValid(before,after))throw new DocumentMoveConflict();
  return apply(doc, before, after, origin);
}
/** An inverse restores visibility through retained containers, never replacing their payloads. */
export function restoreDemoScreenCrop(doc: Y.Doc, screenId: string, expectedCurrent: DemoScreen, targetOriginal: DemoScreen, origin: object): { before: DemoScreenshotScreen; after: DemoScreenshotScreen } {
  const before = source(doc, screenId, expectedCurrent, origin);
  if (!targetOriginal || typeof targetOriginal !== 'object' || Array.isArray(targetOriginal) || 'cardKind' in targetOriginal) return invalidDraft();
  if (!demoCropTransitionValid(before,targetOriginal) && !demoCropTransitionValid(targetOriginal,before)) throw new DocumentMoveConflict();
  const after = structuredClone(targetOriginal);
  if (Object.hasOwn(after, 'crop')) after.crop = validateDocumentCrop(after.crop);
  return apply(doc, before, after, origin);
}
