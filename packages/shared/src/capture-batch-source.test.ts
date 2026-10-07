import { expect, test } from 'bun:test';
import { ulid } from 'ulid';
import { buildCaptureDraft, validateCaptureBatchSource, type CaptureBatchSource } from './index';
import type { DraftKind } from './draft-types';

function fixture(kind: DraftKind, count = 2): CaptureBatchSource {
  const canonical = buildCaptureDraft(kind, 'Captured workflow', '', Array.from({ length: count }, (_, index) => ({
    assetId: ulid(), width: 800, height: 600, instruction: `Open captured panel ${index + 1}`,
    altText: `Panel ${index + 1} with its selected control`, sourceUrl: kind === 'document' ? 'https://example.test/settings' : null,
    click: { x: .25, y: .75 },
  }))).canonical;
  const common = { actorId: ulid(), contentId: ulid(), captureSessionId: ulid(),
    operationId: '7b49e898-5a11-4ea6-9a04-04d96d309ff9', generation: 1, revision: 2 };
  if (canonical.kind === 'document') {
    const units = canonical.sections[0]!.blocks;
    if (units.some(unit => unit.type !== 'step')) throw Error('Expected capture Steps');
    return { ...common, kind: 'document', placement: { sectionId: ulid(), previousBlockId: ulid(), nextBlockId: ulid() },
      insertedIds: units.map(unit => unit.id), insertedGuideIds: [], units: units as Extract<typeof units[number], { type: 'step' }>[],
      anchors: units.map((unit, index) => ({ id: unit.id, sequence: String(index + 1), screenshotSequence: String(index + 3) })) };
  }
  const units = canonical.chapters[0]!.screens;
  if (units.some(unit => !('assetId' in unit))) throw Error('Expected captured screenshots');
  return { ...common, kind: 'demo', placement: { chapterId: ulid(), previousScreenId: ulid(), nextScreenId: null },
    insertedIds: units.map(unit => unit.id), insertedGuideIds: units.map(unit => unit.overlays[0]!.id),
    units: units as Extract<typeof units[number], { assetId: string }>[],
    anchors: units.map((unit, index) => ({ id: unit.id, sequence: String(index + 1) })) };
}
// Corruption starts from a canonical production capture, so rejection protects
// retained receipt admission rather than relying on unrelated invalid fixtures.
type MutableReceipt = Record<string, any>;
function rejected(kind: DraftKind, change: (value: MutableReceipt) => void) {
  const value = structuredClone(fixture(kind)) as MutableReceipt;
  change(value);
  expect(() => validateCaptureBatchSource(value)).toThrow();
}

for (const kind of ['document', 'demo'] as const) {
  test(`${kind}: canonical retained capture batch validates without sharing mutable receipt data`, () => {
    const value = fixture(kind), snapshot = structuredClone(value), result = validateCaptureBatchSource(value);
    expect(result).toEqual(snapshot); expect(result).not.toBe(value);
    value.insertedIds.reverse(); value.anchors[0]!.sequence = '99'; value.units[0]!.title = 'Caller changed after validation';
    expect(result).toEqual(snapshot);
    result.units[0]!.title = 'Consumer changed its copy';
    expect(value.units[0]!.title).toBe('Caller changed after validation');
  });

  test(`${kind}: refused receipt scopes, fences and extra fields cannot enter Undo`, () => {
    for (const field of ['actorId', 'contentId', 'captureSessionId']) {
      rejected(kind, value => { value[field] = 'foreign-content'; });
      rejected(kind, value => { delete value[field]; });
    }
    for (const operationId of ['invalid', '7b49e8985a114ea69a0404d96d309ff9', '', null])
      rejected(kind, value => { value.operationId = operationId; });
    for (const field of ['generation', 'revision']) for (const number of [0, -1, 1.5, 1000000001, '1', NaN])
      rejected(kind, value => { value[field] = number; });
    rejected(kind, value => { value.kind = 'video'; });
    rejected(kind, value => { value.projectId = ulid(); });
    rejected(kind, value => { value.placement.unknown = true; });
    for (const value of [null, [], 'receipt', 1, {}]) expect(() => validateCaptureBatchSource(value)).toThrow();
  });

  test(`${kind}: ordered unique units and causal anchors are required for whole-batch identity`, () => {
    rejected(kind, value => { value.insertedIds = []; value.units = []; value.anchors = []; value.insertedGuideIds = []; });
    rejected(kind, value => { value.insertedIds[1] = value.insertedIds[0]; });
    rejected(kind, value => { value.insertedIds.reverse(); });
    rejected(kind, value => { value.units.reverse(); });
    rejected(kind, value => { value.units.pop(); });
    rejected(kind, value => { value.units[0].id = ulid(); });
    rejected(kind, value => { value.units[0].privatePayload = 'unexpected'; });
    rejected(kind, value => { value.anchors.reverse(); });
    rejected(kind, value => { value.anchors.pop(); });
    rejected(kind, value => { value.anchors[1].id = value.anchors[0].id; });
    rejected(kind, value => { value.anchors[0].actorId = ulid(); });
    for (const sequence of ['0', '-1', '01', '1.5', '1e3', '9223372036854775808', 1, null])
      rejected(kind, value => { value.anchors[0].sequence = sequence; });
    const parent = kind === 'document' ? 'sectionId' : 'chapterId';
    const previous = kind === 'document' ? 'previousBlockId' : 'previousScreenId';
    const next = kind === 'document' ? 'nextBlockId' : 'nextScreenId';
    rejected(kind, value => { value.placement[parent] = value.insertedIds[0]; });
    rejected(kind, value => { value.placement[previous] = value.insertedIds[0]; });
    rejected(kind, value => { value.placement[next] = value.placement[previous]; });
    rejected(kind, value => { value.placement[previous] = value.placement[parent]; });
    rejected(kind, value => { delete value.placement[next]; });
    for (const scope of ['actorId', 'contentId', 'captureSessionId'])
      rejected(kind, value => { value.insertedIds[0] = value[scope]; value.units[0].id = value[scope]; value.anchors[0].id = value[scope]; });
    rejected(kind, value => { value.units[0].assetId = null; });
    rejected(kind, value => { value.units[0].assetId = 'missing-image'; });
    rejected(kind, value => { value.units[0].title = ' '; });
    rejected(kind, value => { value.units[0].altText = ''; });
  });
}

test('retained JSON key order and shared immutable media do not change batch admission', () => {
  for (const kind of ['document', 'demo'] as const) {
    const value = fixture(kind);
    value.generation = 1000000000; value.revision = 1000000000;
    value.units[1]!.assetId = value.units[0]!.assetId;
    value.anchors[0]!.sequence = '9223372036854775807';
    if (value.kind === 'document') value.anchors[0]!.screenshotSequence = '9223372036854775807';
    const reordered = Object.fromEntries(Object.entries(value).reverse());
    expect(validateCaptureBatchSource(reordered)).toEqual(value);
  }
});

test('Document batch retains reviewed marks and rejects authored or impossible screenshot sources', () => {
  const value = fixture('document');
  if (value.kind !== 'document') throw Error('Expected Document');
  value.units[0]!.annotations = [{ id: ulid(), type: 'highlight', x: .1, y: .2, width: .3, height: .4, label: 'Selected account' }];
  value.units[1]!.sourceUrl = null;
  expect(validateCaptureBatchSource(value)).toEqual(value);
  rejected('document', value => { value.insertedGuideIds = [ulid()]; });
  rejected('document', value => { delete value.anchors[0].screenshotSequence; });
  rejected('document', value => { value.anchors[0].screenshotSequence = '0'; });
  rejected('document', value => { value.units[0].body.content[0].content = [{ type: 'text', text: 'Later authored text' }]; });
  rejected('document', value => { value.units[0].crop = { x: 0, y: 0, width: 1, height: 1 }; });
  rejected('document', value => { value.units[0].decorative = true; });
  rejected('document', value => { value.units[0].sourceUrl = 'https://user:secret@example.test/'; });
  rejected('document', value => { value.units[0].annotations = [{ id: ulid(), type: 'highlight', x: .9, y: .2, width: .3, height: .4, label: 'Outside image' }]; });
});

test('Demo batch validates captured Guides and permits global continuation after the last new Screen', () => {
  const value = fixture('demo');
  if (value.kind !== 'demo') throw Error('Expected Demo');
  const lastGuide = value.units.at(-1)!.overlays[0]!;
  if (lastGuide.type !== 'guide') throw Error('Expected Guide');
  lastGuide.destination = { type: 'next' };
  expect(validateCaptureBatchSource(value)).toEqual(value);
  value.placement.nextScreenId = ulid();
  expect(validateCaptureBatchSource(value)).toEqual(value);
  rejected('demo', v => { v.placement.nextScreenId = ulid(); });
  for (const change of [
    (v: MutableReceipt) => { v.insertedGuideIds.reverse(); },
    (v: MutableReceipt) => { v.insertedGuideIds[1] = v.insertedGuideIds[0]; },
    (v: MutableReceipt) => { v.insertedGuideIds[0] = v.insertedIds[0]; },
    (v: MutableReceipt) => { v.anchors[0].screenshotSequence = '1'; },
    (v: MutableReceipt) => { v.units[0].overlays = []; },
    (v: MutableReceipt) => { v.units[0].overlays.push(structuredClone(v.units[1].overlays[0])); },
    (v: MutableReceipt) => { v.units[0].overlays[0].body = 'Later authored Guide prose'; },
    (v: MutableReceipt) => { v.units[0].overlays[0].accessibleText = 'Different instruction'; },
    (v: MutableReceipt) => { v.units[0].overlays[0].destination = { type: 'finish' }; },
    (v: MutableReceipt) => { v.units[1].overlays[0].destination = { type: 'url', url: 'https://example.test/' }; },
    (v: MutableReceipt) => { v.units[0].overlays[0].point.x = 1.1; },
    (v: MutableReceipt) => { v.units[0].overlays[0].appearance = { placement: 'top', pointerVisible: false }; },
    (v: MutableReceipt) => { v.units[0].width = 0; },
    (v: MutableReceipt) => { v.units[0].height = 1.5; },
    (v: MutableReceipt) => { v.units[0].fit = 'cover'; },
  ]) rejected('demo', change);
});

test('oversized retained batch fails before admission even with locally valid individual Step fields', () => {
  const value = structuredClone(fixture('document')) as MutableReceipt;
  const template = value.units[0];
  value.units = Array.from({ length: 201 }, () => ({ ...structuredClone(template), id: ulid() }));
  value.insertedIds = value.units.map((unit: MutableReceipt) => unit.id);
  value.anchors = value.insertedIds.map((id: string) => ({ id, sequence: '1', screenshotSequence: '1' }));
  expect(() => validateCaptureBatchSource(value)).toThrow();
  value.units.pop(); value.insertedIds.pop(); value.anchors.pop();
  for (const unit of value.units) unit.annotations = Array.from({ length: 200 }, () => ({ id: ulid(), type: 'highlight', x: .1, y: .2, width: .3, height: .4, label: 'x'.repeat(1000) }));
  expect(new TextEncoder().encode(JSON.stringify(value)).byteLength).toBeGreaterThan(2 * 1024 * 1024);
  expect(() => validateCaptureBatchSource(value)).toThrow();
});

test('accepted operation UUID spelling is preserved on retained receipts', () => {
  for (const kind of ['document', 'demo'] as const) {
    const value = fixture(kind); value.operationId = value.operationId.toUpperCase();
    expect(validateCaptureBatchSource(value).operationId).toBe(value.operationId);
  }
});

test('retained receipt copy rejects accessors and cyclic data without executing caller code', () => {
  const accessor = fixture('document'); let calls = 0;
  Object.defineProperty(accessor, 'actorId', { enumerable: true, get() { calls++; return ulid(); } });
  expect(() => validateCaptureBatchSource(accessor)).toThrow(); expect(calls).toBe(0);
  const cyclic = fixture('document') as MutableReceipt;
  cyclic.units[0].body.content[0].content.push(cyclic);
  expect(() => validateCaptureBatchSource(cyclic)).toThrow();
});

test('valid reviewed annotation batch below saved Draft and receipt size bounds remains admissible', () => {
  const canonical = buildCaptureDraft('document', 'Capture batch', '', Array.from({ length: 40 }, () => ({
    assetId: ulid(), width: 800, height: 600, instruction: 'Click', altText: 'Image', sourceUrl: null, click: { x: .5, y: .5 },
    annotations: Array.from({ length: 100 }, () => ({ id: ulid(), type: 'highlight' as const, x: .1, y: .2, width: .3, height: .4, label: 'Target' })),
  }))).canonical;
  if (canonical.kind !== 'document') throw Error('Expected Document');
  const value = fixture('document');
  if (value.kind !== 'document') throw Error('Expected Document');
  value.units = canonical.sections[0]!.blocks as typeof value.units;
  value.insertedIds = value.units.map(unit => unit.id);
  value.anchors = value.units.map(unit => ({ id: unit.id, sequence: '1', screenshotSequence: '1' }));
  expect(new TextEncoder().encode(JSON.stringify(canonical)).byteLength).toBeLessThan(1024 * 1024);
  expect(new TextEncoder().encode(JSON.stringify(value)).byteLength).toBeLessThan(2 * 1024 * 1024);
  expect(validateCaptureBatchSource(value)).toEqual(value);
});
