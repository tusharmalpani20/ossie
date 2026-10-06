import { expect, test } from 'bun:test';
import * as Y from 'yjs';
import { buildBlankDraft, decodeDraft, DraftValidationError } from './draft';
import { buildDuplicateDraft } from './draft-duplication';
import { materializeDraft } from './draft-validation';

function source(locale: unknown, tags: unknown[]) {
  const doc = new Y.Doc();
  Y.applyUpdate(doc, buildBlankDraft('document', 'Guide', '').state);
  const root = doc.getMap('draft');
  root.set('locale', locale);
  (root.get('tags') as Y.Array<unknown>).insert(0, tags);
  return doc;
}
function decode(locale: unknown, tags: unknown[]) {
  const doc = source(locale, tags);
  try { return decodeDraft(Y.encodeStateAsUpdate(doc)); }
  finally { doc.destroy(); }
}

test('saved Document metadata preserves canonical content language and literal ordered Unicode tags', () => {
  for (const locale of ['en', 'hi-IN', 'zh-Hant-TW', 'fr', 'sr-Latn']) {
    expect(decode(locale, ['Onboarding', 'हिन्दी', '<guide>', 'A&B']).kind).toBe('document');
    expect(decode(locale, ['Onboarding', 'हिन्दी', '<guide>', 'A&B'])).toMatchObject({ locale, tags: ['Onboarding', 'हिन्दी', '<guide>', 'A&B'] });
  }
  expect(decode('en', Array.from({length: 20}, (_, index) => `${index}:${'a'.repeat(77)}`))).toMatchObject({locale:'en'});
});

test('saved Document metadata rejects malformed or unbounded locales and tags', () => {
  for (const locale of ['', 'EN-us', 'en_US', ' en', 'en\0', 'not a language', null, 3, 'en-' + 'a'.repeat(81)])
    expect(() => decode(locale, [])).toThrow(DraftValidationError);
  for (const tags of [[''], ['  '], [' padded'], ['padded '], ['x\0y'], ['x\ny'], ['a'.repeat(81)], ['same', 'same'], [null], [new Y.Text('nested')], Array.from({length:21}, (_, index) => `${index}`)])
    expect(() => decode('en', tags)).toThrow(DraftValidationError);
  expect(decode('en', ['Guide', 'guide'])).toMatchObject({tags:['Guide', 'guide']});
});

test('local tag preflight rejects malformed Unicode before Yjs UTF8 encoding replaces it', () => {
  const doc = source('en', ['\ud800']);
  try { expect(() => materializeDraft(doc)).toThrow(DraftValidationError); }
  finally { doc.destroy(); }
});

test('whole Document duplication preserves metadata with an independent native tag container', () => {
  const original = source('hi-IN', ['प्रक्रिया', 'Literal & <tag>']);
  const copy = new Y.Doc();
  try {
    const result = buildDuplicateDraft(Y.encodeStateAsUpdate(original), 'Copy');
    expect(result.canonical).toMatchObject({title:'Copy', locale:'hi-IN', tags:['प्रक्रिया', 'Literal & <tag>']});
    Y.applyUpdate(copy, result.state);
    (copy.getMap('draft').get('tags') as Y.Array<string>).delete(0, 1);
    expect(decodeDraft(Y.encodeStateAsUpdate(original))).toMatchObject({tags:['प्रक्रिया', 'Literal & <tag>']});
    expect(decodeDraft(Y.encodeStateAsUpdate(copy))).toMatchObject({tags:['Literal & <tag>']});
  } finally { original.destroy(); copy.destroy(); }
});
