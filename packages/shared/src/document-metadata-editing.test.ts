import { expect, test } from 'bun:test';
import * as Y from 'yjs';
import { buildBlankDraft, decodeDraft, DRAFT_MAX_STATE_BYTES } from './draft';
import { ActorDraftUndo } from './draft-editing';
import { editDocumentMetadata } from './document-metadata-editing';

function fixture(kind: 'document' | 'demo' = 'document') {
  const doc = new Y.Doc();
  Y.applyUpdate(doc, buildBlankDraft(kind, 'Guide', '').state);
  return doc;
}
const empty = { locale: 'en', tags: [] as string[] };

test('metadata Save is atomic, preserves native containers, and unchanged proposals write nothing', () => {
  const doc = fixture(), root = doc.getMap('draft'), tags = root.get('tags');
  try {
    const sections = root.get('sections'), title = root.get('title');
    let events = 0; doc.on('update', () => events++);
    const next = {locale:'hi-IN', tags:['प्रक्रिया', 'Literal & <tag>']};
    expect(editDocumentMetadata(doc, empty, next, {})).toBe(true);
    expect(decodeDraft(Y.encodeStateAsUpdate(doc))).toMatchObject(next);
    expect(root.get('tags')).toBe(tags); expect(root.get('sections')).toBe(sections); expect(root.get('title')).toBe(title);
    expect(events).toBe(1);
    const before = Y.encodeStateAsUpdate(doc);
    expect(editDocumentMetadata(doc, next, next, {})).toBe(false);
    expect(Y.encodeStateAsUpdate(doc)).toEqual(before); expect(events).toBe(1);
  } finally { doc.destroy(); }
});

test('invalid, stale or wrong-kind proposals leave the entire native state unchanged', () => {
  const doc = fixture(), demo = fixture('demo');
  try {
    for (const value of [{locale:'EN-us', tags:[]}, {locale:'en', tags:['same', 'same']}, {locale:'en', tags:['\ud800']}, {locale:'en', tags:Array(1)}, {locale:'en', tags:[], extra:true}]) {
      const before = Y.encodeStateAsUpdate(doc);
      expect(() => editDocumentMetadata(doc, empty, value as never, {})).toThrow();
      expect(Y.encodeStateAsUpdate(doc)).toEqual(before);
    }
    const before = Y.encodeStateAsUpdate(doc);
    expect(() => editDocumentMetadata(doc, {locale:'fr', tags:[]}, empty, {})).toThrow();
    expect(() => editDocumentMetadata(doc, empty, {locale:'fr', tags:[]}, null as never)).toThrow();
    expect(Y.encodeStateAsUpdate(doc)).toEqual(before);
    const demoBefore = Y.encodeStateAsUpdate(demo);
    expect(() => editDocumentMetadata(demo, empty, {locale:'fr', tags:[]}, {})).toThrow();
    expect(Y.encodeStateAsUpdate(demo)).toEqual(demoBefore);
  } finally { doc.destroy(); demo.destroy(); }
});

test('tag Save retains unchanged tag Items rather than replacing their native ownership', () => {
  const doc = fixture();
  try {
    const before = {locale:'en', tags:['First', 'Middle', 'Last']};
    editDocumentMetadata(doc, empty, before, {});
    const tags = doc.getMap('draft').get('tags') as Y.Array<string>;
    const first = Y.createRelativePositionFromTypeIndex(tags, 0), last = Y.createRelativePositionFromTypeIndex(tags, 2);
    editDocumentMetadata(doc, before, {locale:'fr', tags:['First', 'Changed', 'Last']}, {});
    expect(Y.createRelativePositionFromTypeIndex(tags, 0).item).toEqual(first.item);
    expect(Y.createRelativePositionFromTypeIndex(tags, 2).item).toEqual(last.item);
  } finally { doc.destroy(); }
});

test('actor metadata Undo groups Save and preserves later peer tags and locale', () => {
  const doc = fixture(), peer = new Y.Doc(), actor = new ActorDraftUndo(doc);
  try {
    actor.editDocumentMetadata(empty, {locale:'hi-IN', tags:['Own']});
    expect(actor.manager.undoStack).toHaveLength(1);
    actor.undo(); expect(decodeDraft(Y.encodeStateAsUpdate(doc))).toMatchObject(empty);
    actor.redo(); expect(decodeDraft(Y.encodeStateAsUpdate(doc))).toMatchObject({locale:'hi-IN', tags:['Own']});
    Y.applyUpdate(peer, Y.encodeStateAsUpdate(doc));
    editDocumentMetadata(peer, {locale:'hi-IN', tags:['Own']}, {locale:'fr', tags:['Own', 'Peer']}, {});
    Y.applyUpdate(doc, Y.encodeStateAsUpdate(peer), {});
    const before = Y.encodeStateAsUpdate(doc);
    expect(() => actor.editDocumentMetadata({locale:'hi-IN', tags:['Own']}, {locale:'en', tags:[]})).toThrow();
    expect(Y.encodeStateAsUpdate(doc)).toEqual(before);
    actor.undo(); expect(decodeDraft(Y.encodeStateAsUpdate(doc))).toMatchObject({locale:'fr', tags:['Peer']});
    actor.redo(); expect(decodeDraft(Y.encodeStateAsUpdate(doc))).toMatchObject({locale:'fr', tags:['Own', 'Peer']});
  } finally { actor.destroy(); doc.destroy(); peer.destroy(); }
});

test('metadata preflight retains tombstones and rejects aggregate byte overflow without mutation', () => {
  const doc = fixture(); doc.gc = false;
  try {
    const title = doc.getMap('draft').get('title') as Y.Text;
    const retained = 'x'.repeat(DRAFT_MAX_STATE_BYTES - Y.encodeStateAsUpdate(doc).byteLength - 128);
    title.insert(0, retained); title.delete(0, retained.length);
    const before = Y.encodeStateAsUpdate(doc);
    expect(before.byteLength).toBeLessThan(DRAFT_MAX_STATE_BYTES);
    expect(decodeDraft(before)).toMatchObject(empty);
    const value = {locale:'hi-IN', tags:Array.from({length:20}, (_, index) => `${index}:${'a'.repeat(77)}`)};
    expect(() => editDocumentMetadata(doc, empty, value, {})).toThrow();
    expect(Y.encodeStateAsUpdate(doc)).toEqual(before);
  } finally { doc.destroy(); }
});
