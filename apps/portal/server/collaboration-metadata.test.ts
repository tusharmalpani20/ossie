import { expect, test } from 'bun:test';
import * as Y from 'yjs';
import { ActorDraftUndo, buildBlankDraft, decodeDraft, editDocumentMetadata, historyOperationInfo } from '@ossie/shared';
import { collaborationChanges, supportedCollaborationChange } from './collaboration-differences';
import { collaborationScratch } from './collaboration-store';
import { assertRawDraftRecords } from './collaboration-records';

function fixture() {
  const initial = buildBlankDraft('document', 'Guide', '');
  const doc = new Y.Doc(); Y.applyUpdate(doc, initial.state);
  return {initial, doc};
}

test('ordinary Document language/tag Save and native inverses pass existing collaborative admission', () => {
  const {initial, doc} = fixture();
  try {
    const before = collaborationScratch(initial.state);
    editDocumentMetadata(doc, {locale:'en', tags:[]}, {locale:'hi-IN', tags:['प्रक्रिया', 'Literal & <tag>']}, {});
    const after = collaborationScratch(Y.encodeStateAsUpdate(doc));
    expect(supportedCollaborationChange(before.draft, after.draft)).toBe(true);
    expect(() => assertRawDraftRecords(before, after)).not.toThrow();
    const changes = collaborationChanges(before.draft, after.draft);
    expect(changes).toMatchObject({documentLocale:true, documentTags:true});
    expect(historyOperationInfo('content.draft.edited', {changes}).summary).toBe('Document language edited; Document tags edited.');
    expect(JSON.stringify(changes)).not.toContain('hi-IN');
    expect(JSON.stringify(changes)).not.toContain('Literal');
    editDocumentMetadata(doc, {locale:'hi-IN', tags:['प्रक्रिया', 'Literal & <tag>']}, {locale:'en', tags:[]}, {});
    const restored = collaborationScratch(Y.encodeStateAsUpdate(doc));
    expect(supportedCollaborationChange(after.draft, restored.draft)).toBe(true);
    expect(() => assertRawDraftRecords(after, restored)).not.toThrow();
  } finally {doc.destroy();}
});

test('actual actor native Undo and Redo retain metadata admission and original tags container', () => {
  const {initial, doc} = fixture(), actor = new ActorDraftUndo(doc);
  try {
    const before = collaborationScratch(initial.state);
    actor.editDocumentMetadata({locale:'en', tags:[]}, {locale:'fr', tags:['Guide']});
    const saved = collaborationScratch(Y.encodeStateAsUpdate(doc));
    actor.undo();
    const undone = collaborationScratch(Y.encodeStateAsUpdate(doc));
    expect(undone.draft).toEqual(before.draft);
    expect(supportedCollaborationChange(saved.draft, undone.draft)).toBe(true);
    expect(() => assertRawDraftRecords(saved, undone)).not.toThrow();
    actor.redo();
    const redone = collaborationScratch(Y.encodeStateAsUpdate(doc));
    expect(redone.draft).toEqual(saved.draft);
    expect(supportedCollaborationChange(undone.draft, redone.draft)).toBe(true);
    expect(() => assertRawDraftRecords(undone, redone)).not.toThrow();
  } finally {actor.destroy(); doc.destroy();}
});

for (const reason of ['duplicate', 'limit']) test(`authoritative merged ${reason} tags reject without changing source bytes`, () => {
  const {doc} = fixture(), peer = new Y.Doc();
  try {
    const base = {locale:'en', tags:reason === 'limit' ? Array.from({length:19}, (_, i) => `Tag ${i}`) : []};
    editDocumentMetadata(doc, {locale:'en', tags:[]}, base, {});
    Y.applyUpdate(peer, Y.encodeStateAsUpdate(doc));
    editDocumentMetadata(doc, base, {locale:'en', tags:[...base.tags, 'Own']}, {});
    editDocumentMetadata(peer, base, {locale:'en', tags:[...base.tags, reason === 'duplicate' ? 'Own' : 'Peer']}, {});
    const before = Y.encodeStateAsUpdate(doc);
    expect(() => collaborationScratch(before, Y.encodeStateAsUpdate(peer, Y.encodeStateVector(doc)))).toThrow();
    expect(Y.encodeStateAsUpdate(doc)).toEqual(before);
  } finally {peer.destroy(); doc.destroy();}
});

test('mutable metadata accepts native round trips but never tags container replacement', () => {
  for (const operation of ['locale-round-trip', 'tags-round-trip', 'tag-container-replacement']) {
    const {initial, doc} = fixture();
    try {
      const before = collaborationScratch(initial.state);
      const root = doc.getMap('draft'), tags = root.get('tags') as Y.Array<string>;
      if (operation === 'locale-round-trip') {root.set('locale', 'hi-IN'); root.set('locale', 'en');}
      else if (operation === 'tags-round-trip') {tags.push(['temporary']); tags.delete(0, 1);}
      else root.set('tags', new Y.Array());
      const after = collaborationScratch(Y.encodeStateAsUpdate(doc));
      expect(after.draft).toEqual(before.draft);
      if (operation === 'tag-container-replacement') expect(() => assertRawDraftRecords(before, after)).toThrow('unsupported structure');
      else expect(() => assertRawDraftRecords(before, after)).not.toThrow();
      expect(collaborationChanges(before.draft, after.draft)).not.toHaveProperty('documentTags');
      expect(collaborationChanges(before.draft, after.draft)).not.toHaveProperty('documentLocale');
    } finally {doc.destroy();}
  }
});

test('metadata permission does not admit cover/icon/Section structure or unsupported merged tags', () => {
  const {initial, doc} = fixture();
  try {
    const before = decodeDraft(initial.state);
    for (const mutate of [(draft: any) => draft.cover = 'asset', (draft: any) => draft.icon = 'icon', (draft: any) => draft.sections[0].id = 'different']) {
      const after = structuredClone(before); mutate(after);
      expect(supportedCollaborationChange(before, after)).toBe(false);
    }
    const tags = doc.getMap('draft').get('tags') as Y.Array<string>;
    tags.push(['same', 'same']);
    expect(() => collaborationScratch(Y.encodeStateAsUpdate(doc))).toThrow();
  } finally {doc.destroy();}
});
