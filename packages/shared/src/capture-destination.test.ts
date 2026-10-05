import { expect, test } from 'bun:test';
import { DraftValidationError } from './draft-validation';
import { validateCaptureDestination, type CaptureDestination } from './capture-destination';
const contentId = '01K6M000000000000000000001', parentId = '01K6M000000000000000000002';
const previous = '01K6M000000000000000000003', next = '01K6M000000000000000000004';
const target = (kind: 'document' | 'demo'): Extract<CaptureDestination, { type: 'existing' }> => {
  const common = { type: 'existing' as const, contentId, expectedGeneration: 2, expectedRevision: 9 };
  return kind === 'document' ? { ...common, kind, placement: { sectionId: parentId, previousBlockId: previous, nextBlockId: next } }
    : { ...common, kind, placement: { chapterId: parentId, previousScreenId: previous, nextScreenId: next } };
};
const rejects = (value: unknown) => expect(() => validateCaptureDestination(value)).toThrow(DraftValidationError);

test('legacy new destinations keep their exact two-field grammar and independent kind', () => {
  for (const kind of ['document', 'demo'] as const) expect(validateCaptureDestination({ type: 'new', kind })).toEqual({ type: 'new', kind });
  for (const value of [{ type: 'new', kind: 'document', contentId }, { type: 'new', kind: 'document', placement: {} }, { type: 'new', kind: 'pdf' }, { type: 'new' }]) rejects(value);
});

test('existing targets copy fixed kind, Content, current authoring fences and exact adjacent gap', () => {
  for (const kind of ['document', 'demo'] as const) {
    const input = target(kind), before = JSON.stringify(input), result = validateCaptureDestination(input);
    expect(result).toEqual(input); expect(result).not.toBe(input);
    expect(result.type === 'existing' && result.placement).not.toBe(input.placement); expect(JSON.stringify(input)).toBe(before);
    const empty = kind === 'document' ? { sectionId: parentId, previousBlockId: null, nextBlockId: null } : { chapterId: parentId, previousScreenId: null, nextScreenId: null };
    expect(validateCaptureDestination({ ...input, placement: empty })).toMatchObject({ placement: empty });
    const end = kind === 'document' ? { sectionId: parentId, previousBlockId: previous, nextBlockId: null } : { chapterId: parentId, previousScreenId: previous, nextScreenId: null };
    expect(validateCaptureDestination({ ...input, placement: end })).toMatchObject({ placement: end });
  }
});

test('wrong-kind gaps, identical neighbors, invalid IDs and ambiguous metadata never become another destination', () => {
  for (const kind of ['document', 'demo'] as const) {
    const input = target(kind);
    for (const value of [null, [], {}, { ...input, type: 'append' }, { ...input, kind: 'pdf' }, { ...input, contentId: '../foreign' }, { ...input, title: 'Rename destination' }, { ...input, summary: 'Overwrite prose' }, { ...input, organizationId: parentId }, { ...input, projectId: parentId }, { ...input, placement: target(kind === 'document' ? 'demo' : 'document').placement }]) rejects(value);
    for (const field of ['expectedGeneration', 'expectedRevision'] as const) {
      for (const bad of [null, '2', 0, -1, 1.5, NaN, Infinity, 1000000001]) rejects({ ...input, [field]: bad });
      expect(validateCaptureDestination({ ...input, [field]: 1000000000 })).toMatchObject({ [field]: 1000000000 });
      const missing: Record<string, unknown> = { ...input }; delete missing[field]; rejects(missing);
    }
    const identical = kind === 'document' ? { sectionId: parentId, previousBlockId: previous, nextBlockId: previous } : { chapterId: parentId, previousScreenId: previous, nextScreenId: previous };
    rejects({ ...input, placement: identical });
    rejects({ ...input, placement: { ...input.placement, fallback: 'append' } });
  }
});

test('equivalent JSON key orders produce one stable copied destination for operation binding', () => {
  for (const kind of ['document', 'demo'] as const) {
    const input = target(kind);
    const reordered = Object.fromEntries(Object.entries(input).reverse());
    reordered.placement = Object.fromEntries(Object.entries(input.placement).reverse());
    const parsed = validateCaptureDestination(input), copied = validateCaptureDestination(JSON.parse(JSON.stringify(reordered)));
    expect(JSON.stringify(copied)).toBe(JSON.stringify(parsed));
    if (parsed.type !== 'existing') throw Error('Expected existing destination');
    input.contentId = '01K6M000000000000000000009';
    if (input.kind === 'document') input.placement.sectionId = input.contentId;
    else input.placement.chapterId = input.contentId;
    expect(parsed.contentId).toBe(contentId);
    expect(parsed.kind === 'document' ? parsed.placement.sectionId : parsed.placement.chapterId).toBe(parentId);
  }
});
