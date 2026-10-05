import { expect, test } from 'bun:test';
import { validateCaptureDestinationReview } from './capture-destination-review';
import type { CaptureDestination } from './capture-destination';
const id = (n: number) => `01K6M000000000000000000${String(n).padStart(3, '0')}`;
function fixture(kind: 'document' | 'demo' = 'document') {
  const destination: Extract<CaptureDestination, { type: 'existing' }> = kind === 'document'
    ? { type: 'existing', kind, contentId: id(1), expectedGeneration: 2, expectedRevision: 8,
      placement: { sectionId: id(3), previousBlockId: id(4), nextBlockId: id(5) } }
    : { type: 'existing', kind, contentId: id(1), expectedGeneration: 2, expectedRevision: 8,
      placement: { chapterId: id(3), previousScreenId: id(4), nextScreenId: id(5) } };
  const expected = { projectId: id(2), destination };
  const value = { content: { id: id(1), projectId: id(2), kind, title: '  Current Content  ', generation: 2, revision: 8 },
    gap: { kind, parent: { id: id(3), title: '  Parent label  ', position: 2 }, position: 3,
      previous: { id: id(4), type: kind === 'document' ? 'step' as const : 'screen' as const, title: '  Before  ', position: 2, ordinal: 3 },
      next: { id: id(5), type: kind === 'document' ? 'step' as const : 'screen' as const, title: 'After', position: 3, ordinal: 4 } } };
  return { expected, value };
}
test('both kind reviews bind exact target fences and copy full native padded labels', () => {
  for (const kind of ['document', 'demo'] as const) {
    const { expected, value } = fixture(kind); value.gap.previous.title = ' '.repeat(2) + 'x'.repeat(996) + '  ';
    const result = validateCaptureDestinationReview(value, expected);
    expect(result).toEqual(value); expect(result).not.toBe(value);
    expect(result?.content).not.toBe(value.content); expect(result?.gap.parent).not.toBe(value.gap.parent);
    value.gap.previous.title = 'Changed'; expect(result?.gap.previous?.title).toHaveLength(1000);
  }
});
test('wrong Content, Project, kind, authoring fence or exact neighbor cannot install a review', () => {
  const { expected, value } = fixture();
  for (const patch of [{ id: id(9) }, { projectId: id(9) }, { kind: 'demo' }, { generation: 3 }, { revision: 9 }])
    expect(validateCaptureDestinationReview({ ...value, content: { ...value.content, ...patch } }, expected)).toBeNull();
  for (const patch of [{ kind: 'demo' }, { parent: { ...value.gap.parent, id: id(9) } }, { previous: null },
    { next: { ...value.gap.next, id: id(9) } }])
    expect(validateCaptureDestinationReview({ ...value, gap: { ...value.gap, ...patch } }, expected)).toBeNull();
});
test('empty, beginning and full-cap end geometry remain valid without granting insertion capacity', () => {
  for (const kind of ['document', 'demo'] as const) {
    for (const mode of ['empty', 'start', 'end'] as const) {
      const { expected, value } = fixture(kind);
      const previous = mode === 'end' ? { ...value.gap.previous, position: 200, ordinal: 200 } : null;
      const next = mode === 'start' ? { ...value.gap.next, position: 1, ordinal: 1 } : null;
      expected.destination.placement = kind === 'document'
        ? { sectionId: id(3), previousBlockId: previous?.id ?? null, nextBlockId: next?.id ?? null }
        : { chapterId: id(3), previousScreenId: previous?.id ?? null, nextScreenId: next?.id ?? null };
      const gap = { ...value.gap, position: mode === 'end' ? 201 : 1, previous, next };
      expect(validateCaptureDestinationReview({ ...value, gap }, expected)?.gap).toEqual(gap);
    }
  }
});
test('structural Document neighbors keep null ordinals and only Headers carry native titles', () => {
  const { expected, value } = fixture();
  for (const type of ['text', 'tip', 'alert', 'divider', 'gif', 'header']) {
    const previous = { ...value.gap.previous, type, title: type === 'header' ? 'x'.repeat(1000) : null, ordinal: null };
    expect(validateCaptureDestinationReview({ ...value, gap: { ...value.gap, previous } }, expected)).not.toBeNull();
    expect(validateCaptureDestinationReview({ ...value, gap: { ...value.gap, previous: { ...previous, ordinal: 2 } } }, expected)).toBeNull();
  }
});
test('private extras, malformed geometry, counts, label bounds and wrong-kind types reject', () => {
  for (const kind of ['document', 'demo'] as const) {
    const { expected, value } = fixture(kind);
    for (const bad of [{ ...value, draft: {} }, { ...value, content: { ...value.content, summary: 'Private' } },
      { ...value, gap: { ...value.gap, guideDestination: 'finish' } },
      { ...value, gap: { ...value.gap, parent: { ...value.gap.parent, title: 'x'.repeat(256) } } }])
      expect(validateCaptureDestinationReview(bad, expected)).toBeNull();
    for (const patch of [{ type: kind === 'demo' ? 'step' : 'screen' }, { title: null }, { title: 'x'.repeat(1001) },
      { title: ' ' }, { title: 'bad\0label' }, { position: 1 }, { ordinal: null }, { ordinal: 201 }, { id: 'invalid' }, { sourceUrl: 'Private' }])
      expect(validateCaptureDestinationReview({ ...value, gap: { ...value.gap, previous: { ...value.gap.previous, ...patch } } }, expected)).toBeNull();
    expect(validateCaptureDestinationReview({ ...value, gap: { ...value.gap, position: 202 } }, expected)).toBeNull();
    expect(validateCaptureDestinationReview({ ...value, [Symbol('extra')]: true }, expected)).toBeNull();
  }
});
