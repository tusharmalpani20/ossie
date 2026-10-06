import * as Y from 'yjs';
import type { DocumentMetadata } from './draft-types';
import { decodeDraft } from './draft';
import { invalidDraft, materializeDraft, validateDocumentMetadata } from './draft-validation';

function apply(root: Y.Map<unknown>, value: DocumentMetadata) {
  if (root.get('locale') !== value.locale) root.set('locale', value.locale);
  const tags = root.get('tags') as Y.Array<string>, before = tags.toArray();
  let start = 0, endBefore = before.length, endAfter = value.tags.length;
  while (start < before.length && start < value.tags.length && before[start] === value.tags[start]) start++;
  while (endBefore > start && endAfter > start && before[endBefore - 1] === value.tags[endAfter - 1]) { endBefore--; endAfter--; }
  if (endBefore > start) tags.delete(start, endBefore - start);
  if (endAfter > start) tags.insert(start, value.tags.slice(start, endAfter));
}

/** Reviewed values only. Live callers also fence room/generation/native ownership.
 * Undo must use the existing native-history preflight before touching the live doc.
 */
export function editDocumentMetadata(doc: Y.Doc, expected: DocumentMetadata, value: DocumentMetadata, origin: object): boolean {
  const source = validateDocumentMetadata(expected), next = validateDocumentMetadata(value);
  if (!origin || typeof origin !== 'object') return invalidDraft();
  const draft = materializeDraft(doc);
  if (draft.kind !== 'document' || draft.locale !== source.locale || JSON.stringify(draft.tags) !== JSON.stringify(source.tags)) return invalidDraft();
  if (draft.locale === next.locale && JSON.stringify(draft.tags) === JSON.stringify(next.tags)) return false;
  // Include retained tombstones and the caller's native allocation identity in
  // aggregate-byte preflight, before emitting a single live transaction.
  const candidate = new Y.Doc({gc:false});
  try {
    Y.applyUpdate(candidate, Y.encodeStateAsUpdate(doc));
    candidate.clientID = doc.clientID;
    candidate.transact(() => apply(candidate.getMap('draft'), next));
    decodeDraft(Y.encodeStateAsUpdate(candidate));
  } finally { candidate.destroy(); }
  doc.transact(() => apply(doc.getMap('draft'), next), origin);
  return true;
}
