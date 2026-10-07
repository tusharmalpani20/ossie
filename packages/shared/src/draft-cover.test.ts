import { expect, test } from 'bun:test';
import * as Y from 'yjs';
import { buildBlankDraft, decodeDraft } from './draft';
import { buildDuplicateDraft } from './draft-duplication';
import { createId } from './index';
import * as validation from './draft-validation';
const validateDraftCover = (value:unknown) => validation.validateDraftCover(value);

const assetId = '01ARZ3NDEKTSV4RRFFQ69G5FAV';
test('cover grammar copies literal accessible image references and rejects extra or inherited fields', () => {
  const cover = {assetId, altText:'  Product screenshot 🐙  '};
  const copied = validateDraftCover(cover);
  expect(copied).toEqual(cover); expect(copied).not.toBe(cover);
  expect(validateDraftCover(null)).toBeNull();
  expect(validateDraftCover({assetId, altText:'', decorative:true})).toEqual({assetId, altText:'', decorative:true});
  for (const bad of [{assetId,altText:''},{assetId,altText:' '},{assetId:'wrong',altText:'Image'},
    {assetId,altText:'Image',decorative:false},{assetId,altText:'Image',url:'https://example.org'},
    {assetId,altText:'x'.repeat(1001)},{assetId,altText:'\ud800'},{assetId,altText:'\0'},
    Object.defineProperty({altText:'Image'},'assetId',{get(){throw Error('Getter must not run');}}),
    {...cover,[Symbol('hidden')]:true},Object.assign(Object.create({extra:true}),cover),new Y.Map(Object.entries(cover))])
    expect(() => validateDraftCover(bad)).toThrow(validation.DraftValidationError);
});
test('Document and Demo cover native roundtrip and independent duplication preserve literal payload', () => {
  for (const kind of ['document','demo'] as const) {
    const doc = new Y.Doc(), copyDoc = new Y.Doc();
    try {
      Y.applyUpdate(doc, buildBlankDraft(kind,'Original','Summary').state);
      const baseline = JSON.stringify(decodeDraft(Y.encodeStateAsUpdate(doc)));
      expect(decodeDraft(Y.encodeStateAsUpdate(doc)).cover).toBeNull();
      const cover = {assetId,altText:'  Original image  '}; doc.getMap('draft').set('cover',cover);
      const decoded = decodeDraft(Y.encodeStateAsUpdate(doc)); expect(decoded.cover).toEqual(cover);
      const copy = buildDuplicateDraft(Y.encodeStateAsUpdate(doc),'Copy');
      Y.applyUpdate(copyDoc,copy.state); expect(copy.canonical.cover).toEqual(cover);
      expect(copyDoc.getMap('draft').get('cover')).not.toBe(doc.getMap('draft').get('cover'));
      copyDoc.getMap('draft').set('cover',{assetId:createId(),altText:'Different image'});
      expect(decodeDraft(Y.encodeStateAsUpdate(doc)).cover).toEqual(cover);
      doc.getMap('draft').set('cover',null); expect(JSON.stringify(decodeDraft(Y.encodeStateAsUpdate(doc)))).toBe(baseline);
    } finally {doc.destroy();copyDoc.destroy();}
  }
});
