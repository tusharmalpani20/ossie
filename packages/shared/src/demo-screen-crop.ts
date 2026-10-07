import * as Y from 'yjs';
import type { DemoScreen, DemoScreenshotScreen, DocumentCrop } from './draft-types';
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
function patch(doc: Y.Doc, target: DemoScreenshotScreen, origin: object) {
  const screen = (doc.getMap('draft').get('screens') as Y.Map<Y.Map<unknown>>).get(target.id)!;
  doc.transact(() => {
    if (Object.hasOwn(target, 'crop')) screen.set('crop', { ...target.crop! });
    else screen.delete('crop');
  }, origin);
}
function apply(doc: Y.Doc, before: DemoScreenshotScreen, after: DemoScreenshotScreen, origin: object) {
  if (same(before, after)) throw new DocumentMoveConflict();
  const candidate = new Y.Doc({ gc: doc.gc });
  try {
    Y.applyUpdate(candidate, Y.encodeStateAsUpdate(doc));
    // Match the caller's next allocation, including its retained editing history.
    candidate.clientID = doc.clientID;
    patch(candidate, after, origin);
    if (Y.encodeStateAsUpdate(candidate).byteLength > DRAFT_MAX_STATE_BYTES) return invalidDraft();
    materializeDraft(candidate);
  } finally { candidate.destroy(); }
  patch(doc, after, origin);
  return { before, after };
}
/** Only crop belongs to this mutation. Semantic callers supply authority and causal ownership. */
export function setDemoScreenCrop(doc: Y.Doc, screenId: string, expectedScreen: DemoScreen, cropOrNull: DocumentCrop | null, origin: object): { before: DemoScreenshotScreen; after: DemoScreenshotScreen } {
  const before = source(doc, screenId, expectedScreen, origin);
  const after = structuredClone(before);
  if (cropOrNull === null) delete after.crop;
  else after.crop = validateDocumentCrop(cropOrNull);
  return apply(doc, before, after, origin);
}
/** An inverse cannot replace image, labels, membership or any retained Overlay payload. */
export function restoreDemoScreenCrop(doc: Y.Doc, screenId: string, expectedCurrent: DemoScreen, targetOriginal: DemoScreen, origin: object): { before: DemoScreenshotScreen; after: DemoScreenshotScreen } {
  const before = source(doc, screenId, expectedCurrent, origin);
  if (!targetOriginal || typeof targetOriginal !== 'object' || Array.isArray(targetOriginal) || 'cardKind' in targetOriginal) return invalidDraft();
  if (!same(withoutCrop(before), withoutCrop(targetOriginal))) throw new DocumentMoveConflict();
  const after = structuredClone(targetOriginal);
  if (Object.hasOwn(after, 'crop')) after.crop = validateDocumentCrop(after.crop);
  return apply(doc, before, after, origin);
}
