import * as Y from 'yjs';
import type {DemoCtaRect} from './draft-types';
import {DRAFT_MAX_STATE_BYTES, draftId, invalidDraft, materializeDraft, validateDemoHighlightRect} from './draft-validation';

export type DemoTextNoteSave = {rect: DemoCtaRect};
/** Position owns geometry only; native Name and rich body are independent. */
export function validateDemoTextNoteSave(value: unknown): DemoTextNoteSave {
  if (!value || typeof value !== 'object' || Array.isArray(value) || Reflect.ownKeys(value).length !== 1 || !Object.hasOwn(value, 'rect')) return invalidDraft();
  return {rect: validateDemoHighlightRect((value as Record<string, unknown>).rect)};
}
export function canonicalDemoTextNoteSave(value: DemoTextNoteSave) {return JSON.stringify(validateDemoTextNoteSave(value));}
function visible(doc: Y.Doc, id: string) {
  draftId(id);
  const draft = materializeDraft(doc);
  if (draft.kind !== 'demo') return invalidDraft();
  const screen = draft.chapters.flatMap(chapter => chapter.screens).find(screen => screen.overlays.some(overlay => overlay.type === 'text' && overlay.id === id));
  if (!screen) return invalidDraft();
  const note = screen.overlays.find(overlay => overlay.id === id)!;
  const map = (doc.getMap('draft').get('overlays') as Y.Map<Y.Map<unknown>>).get(id)!;
  if (note.type !== 'text' || map.get('type') !== 'text' || map.get('deleted') !== false || map.get('screenId') !== screen.id) return invalidDraft();
  return {map, bundle: validateDemoTextNoteSave({rect: note.rect})};
}
export function getDraftTextNoteSave(doc: Y.Doc, id: string): DemoTextNoteSave {return visible(doc, id).bundle;}
function apply(map: Y.Map<unknown>, bundle: DemoTextNoteSave) {
  const rect = map.get('rect') as Y.Map<number>;
  for (const [key, value] of Object.entries(bundle.rect)) if (rect.get(key) !== value) rect.set(key, value);
}
/** Trusted commands own authorization, review and causal guards; raw geometry stays frozen. */
export function editDraftTextNoteSave(doc: Y.Doc, id: string, value: DemoTextNoteSave, origin: object): boolean {
  if (!origin || typeof origin !== 'object') return invalidDraft();
  const bundle = validateDemoTextNoteSave(value), current = visible(doc, id);
  if (canonicalDemoTextNoteSave(current.bundle) === canonicalDemoTextNoteSave(bundle)) return false;
  // Use the same GC policy and client clock so preflight allocation matches live bytes.
  const candidate = new Y.Doc({gc: doc.gc, gcFilter: doc.gcFilter});
  try {
    Y.applyUpdate(candidate, Y.encodeStateAsUpdate(doc)); candidate.clientID = doc.clientID;
    const native = visible(candidate, id).map;
    candidate.transact(() => apply(native, bundle), origin);
    if (Y.encodeStateAsUpdate(candidate).byteLength > DRAFT_MAX_STATE_BYTES) return invalidDraft();
    materializeDraft(candidate);
  } finally {candidate.destroy();}
  doc.transact(() => apply(current.map, bundle), origin);
  return true;
}
