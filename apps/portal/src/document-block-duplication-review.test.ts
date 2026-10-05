import { expect, test } from 'bun:test';
import { buildCaptureDraft, createId, type DocumentDraft } from '@ossie/shared';
import { documentBlockDuplicationGap, currentDocumentBlockDuplicationGap, documentBlockDuplicationReviewKey } from './document-block-duplication-review';
function draft() {
  const value = buildCaptureDraft('document', 'Research', '', [{ assetId: createId(), instruction: 'Open article', altText: 'Contents', sourceUrl: 'https://example.test/article', width: 1280, height: 800, click: { x: .1, y: .2 } }]).canonical;
  if (value.kind !== 'document') throw new Error();
  const source = value.sections[0]!.blocks[0]!;
  value.sections[0]!.blocks.push({ id: createId(), type: 'header', title: 'References' });
  value.sections.push({ id: createId(), title: 'Review', blocks: [] });
  return { value, source };
}
test('copy gaps retain the source as an ordinary neighbor, including empty Sections', () => {
  const { value, source } = draft(), section = value.sections[0]!;
  expect(documentBlockDuplicationGap(value, section.id, 1)).toEqual({ sectionId: section.id, previousBlockId: source.id, nextBlockId: section.blocks[1]!.id });
  expect(documentBlockDuplicationGap(value, value.sections[1]!.id, 0)).toEqual({ sectionId: value.sections[1]!.id, previousBlockId: null, nextBlockId: null });
  for (const index of [-1, .5, 3]) expect(() => documentBlockDuplicationGap(value, section.id, index)).toThrow();
  expect(() => documentBlockDuplicationGap(value, createId(), 0)).toThrow();
});
test('a fresh-review suggestion follows its surviving previous anchor without rewriting the frozen gap', () => {
  const { value, source } = draft(), placement = documentBlockDuplicationGap(value, value.sections[0]!.id, 1), frozen = structuredClone(placement);
  const current: DocumentDraft = structuredClone(value), inserted = { id: createId(), type: 'divider' as const };
  current.sections[0]!.blocks.splice(1, 0, inserted);
  expect(currentDocumentBlockDuplicationGap(current, placement)).toEqual({ sectionId: placement.sectionId, previousBlockId: source.id, nextBlockId: inserted.id });
  expect(placement).toEqual(frozen);
  current.sections[0]!.blocks.shift();
  expect(currentDocumentBlockDuplicationGap(current, placement)).toBeNull();
});
test('review identity includes full copied payload and displayed order/names', () => {
  const { value, source } = draft(), key = documentBlockDuplicationReviewKey(value, source.id);
  const current = structuredClone(value);
  current.summary = 'Unrelated summary'; expect(documentBlockDuplicationReviewKey(current, source.id)).toBe(key);
  if (current.sections[0]!.blocks[0]!.type !== 'step') throw new Error();
  current.sections[0]!.blocks[0]!.altText = 'Different exact source';
  expect(documentBlockDuplicationReviewKey(current, source.id)).not.toBe(key);
  expect(documentBlockDuplicationReviewKey({ ...value, sections: value.sections.slice().reverse() }, source.id)).not.toBe(key);
});
