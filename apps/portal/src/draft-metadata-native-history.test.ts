import { expect, test } from 'bun:test';
import * as Y from 'yjs';
import { ActorDraftUndo, buildBlankDraft, editDocumentMetadata } from '@ossie/shared';
import { preflightDraftNativeHistory } from './draft-native-history-preflight';

for (const reason of ['duplicate', 'limit']) test(`metadata Undo refuses ${reason} caused by peer edits without changing live bytes or history`, () => {
  const doc = new Y.Doc(), peer = new Y.Doc();
  Y.applyUpdate(doc, buildBlankDraft('document', 'Guide', '').state);
  const initial = {locale:'en', tags:reason === 'duplicate' ? ['Original'] : Array.from({length:20}, (_, index) => `Tag ${index}`)};
  editDocumentMetadata(doc, {locale:'en', tags:[]}, initial, {});
  const actor = new ActorDraftUndo(doc);
  try {
    const own = {locale:'en', tags:['Own']};
    actor.editDocumentMetadata(initial, own);
    Y.applyUpdate(peer, Y.encodeStateAsUpdate(doc));
    const peerValue = {locale:'en', tags:['Own', reason === 'duplicate' ? 'Original' : 'Peer']};
    editDocumentMetadata(peer, own, peerValue, {});
    Y.applyUpdate(doc, Y.encodeStateAsUpdate(peer), {});
    const before = Y.encodeStateAsUpdate(doc), item = actor.manager.undoStack.at(-1)!;
    expect(preflightDraftNativeHistory(actor, item, 'undo')).toBe(false);
    expect(Y.encodeStateAsUpdate(doc)).toEqual(before);
    expect(actor.manager.undoStack.at(-1)).toBe(item);
    expect(actor.manager.redoStack).toHaveLength(0);
  } finally { actor.destroy(); peer.destroy(); doc.destroy(); }
});

test('metadata inverse preflight permits a peer tag and locale which remain valid', () => {
  const doc = new Y.Doc(), peer = new Y.Doc();
  Y.applyUpdate(doc, buildBlankDraft('document', 'Guide', '').state);
  const actor = new ActorDraftUndo(doc);
  try {
    actor.editDocumentMetadata({locale:'en', tags:[]}, {locale:'hi-IN', tags:['Own']});
    Y.applyUpdate(peer, Y.encodeStateAsUpdate(doc));
    editDocumentMetadata(peer, {locale:'hi-IN', tags:['Own']}, {locale:'fr', tags:['Own', 'Peer']}, {});
    Y.applyUpdate(doc, Y.encodeStateAsUpdate(peer), {});
    const before = Y.encodeStateAsUpdate(doc);
    expect(preflightDraftNativeHistory(actor, actor.manager.undoStack.at(-1)!, 'undo')).toBe(true);
    expect(Y.encodeStateAsUpdate(doc)).toEqual(before);
  } finally { actor.destroy(); peer.destroy(); doc.destroy(); }
});
