import { expect, test } from 'bun:test';
import * as Y from 'yjs';
import { buildBlankDraft, decodeDraft } from '@ossie/shared';
import { supportedCollaborationChange } from './collaboration-differences';

test('saved locale/tag support does not admit live raw metadata edits before reviewed causality integration', () => {
  const initial = buildBlankDraft('document', 'Guide', '');
  const doc = new Y.Doc();
  try {
    Y.applyUpdate(doc, initial.state);
    doc.getMap('draft').set('locale', 'hi-IN');
    expect(supportedCollaborationChange(initial.canonical, decodeDraft(Y.encodeStateAsUpdate(doc)))).toBe(false);
    doc.getMap('draft').set('locale', 'en');
    (doc.getMap('draft').get('tags') as Y.Array<string>).push(['Onboarding']);
    expect(supportedCollaborationChange(initial.canonical, decodeDraft(Y.encodeStateAsUpdate(doc)))).toBe(false);
    expect(supportedCollaborationChange(initial.canonical, {...initial.canonical, title:'Updated'})).toBe(true);
  } finally { doc.destroy(); }
});

import { collaborationScratch } from './collaboration-store';
import { assertRawDraftRecords } from './collaboration-records';

test('raw metadata ownership and temporary round trips remain frozen even when canonical values match', () => {
  for (const operation of ['locale-round-trip', 'tags-round-trip', 'tag-container-replacement']) {
    const initial = buildBlankDraft('document', 'Guide', '');
    const doc = new Y.Doc();
    try {
      Y.applyUpdate(doc, initial.state);
      const before = collaborationScratch(Y.encodeStateAsUpdate(doc));
      const root = doc.getMap('draft'), tags = root.get('tags') as Y.Array<string>;
      if (operation === 'locale-round-trip') { root.set('locale', 'hi-IN'); root.set('locale', 'en'); }
      else if (operation === 'tags-round-trip') { tags.push(['temporary']); tags.delete(0, 1); }
      else root.set('tags', new Y.Array());
      const after = collaborationScratch(Y.encodeStateAsUpdate(doc));
      expect(after.draft).toEqual(before.draft);
      expect(() => assertRawDraftRecords(before, after)).toThrow('unsupported structure');
    } finally { doc.destroy(); }
  }
});
