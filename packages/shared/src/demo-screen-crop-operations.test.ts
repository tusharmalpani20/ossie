import { expect, test } from 'bun:test';
import { canonicalDemoScreenCropProposal, type DemoScreenCropProposal } from './demo-screen-crop-operations';
const contentId = '01M421QBQQSW8TNHJK51TNNJA2', screenId = '01M421QBQCFZC0PDHZQWDZHSK6';
const digest = 'a'.repeat(64), uuid = 'A2124441-2C2D-4354-84B4-D3D072D7C438';
const crop = { x: .125, y: .25, width: .625, height: .5 };
function save(): DemoScreenCropProposal & { contentId: string } {
  return { contentId, generation: 2, action: 'save', screenId, expectedScreenDigest: digest, crop: { ...crop },
    expectedRevision: 18, sourceOperationId: null, expectedOperationId: null };
}
function canonical(value: unknown) { return canonicalDemoScreenCropProposal(value as ReturnType<typeof save>); }
test('Save canonicalizes exact reviewed keys and copies literal geometry without changing caller state', () => {
  const proposal = save(), expected = `{"contentId":"${contentId}","generation":2,"action":"save","screenId":"${screenId}","expectedScreenDigest":"${digest}","crop":{"x":0.125,"y":0.25,"width":0.625,"height":0.5},"expectedRevision":18,"sourceOperationId":null,"expectedOperationId":null}`;
  expect(canonical(proposal)).toBe(expected);
  const reordered = Object.fromEntries(Object.entries(proposal).reverse()); reordered.crop = { height: .5, width: .625, y: .25, x: .125 };
  expect(canonical(reordered)).toBe(expected);
  expect(proposal).toEqual(save()); const frozen = Object.freeze({ ...proposal, crop: Object.freeze({ ...crop }) }); expect(canonical(frozen)).toBe(expected);
  proposal.crop!.x = .25; expect(JSON.parse(expected).crop).toEqual(crop); expect(JSON.parse(canonical(proposal)).crop.x).toBe(.25);
});
test('explicit null clears while a reviewed full-image rectangle stays a literal rectangle', () => {
  expect(JSON.parse(canonical({ ...save(), crop: null })).crop).toBeNull();
  const full = { x: 0, y: 0, width: 1, height: 1 }; expect(JSON.parse(canonical({ ...save(), crop: full })).crop).toEqual(full);
  const edge = { x: .5, y: .75, width: .5, height: .25 }; expect(JSON.parse(canonical({ ...save(), crop: edge })).crop).toEqual(edge);
  const tiny = { x: 0, y: 0, width: Number.MIN_VALUE, height: .25 }; expect(JSON.parse(canonical({ ...save(), crop: tiny })).crop).toEqual(tiny);
});
test('Undo/Redo carry no new rectangle or revision and normalize exact source UUIDs', () => {
  for (const action of ['undo', 'redo'] as const) {
    const value = { ...save(), action, crop: null, expectedRevision: null, sourceOperationId: uuid, expectedOperationId: uuid };
    expect(canonical(value)).toBe(`{"contentId":"${contentId}","generation":2,"action":"${action}","screenId":"${screenId}","expectedScreenDigest":"${digest}","crop":null,"expectedRevision":null,"sourceOperationId":"${uuid.toLowerCase()}","expectedOperationId":"${uuid.toLowerCase()}"}`);
  }
});
test('wrong fields, identities, bounds and mixed action shapes reject before canonicalization', () => {
  const base = save(), missing = { ...base } as Record<string, unknown>; delete missing.crop;
  for (const value of [null, [], { ...base, assetId: contentId }, missing, { ...base, contentId: 'bad' }, { ...base, screenId: null },
    ...[0, -1, 1.5, Infinity, NaN, 1e9 + 1, '2'].map(generation => ({ ...base, generation })),
    ...[null, 0, -1, 1.5, Infinity, NaN, Number.MAX_SAFE_INTEGER + 1, '18'].map(expectedRevision => ({ ...base, expectedRevision })),
    ...['A'.repeat(64), 'a'.repeat(63), null, 1].map(expectedScreenDigest => ({ ...base, expectedScreenDigest })),
    ...['clear', 'replace', 'create', null, 1].map(action => ({ ...base, action })),
    { ...base, sourceOperationId: uuid }, { ...base, expectedOperationId: uuid },
    { ...base, action: 'undo', sourceOperationId: uuid, expectedOperationId: uuid },
    { ...base, action: 'redo', crop: null, expectedRevision: null, sourceOperationId: null, expectedOperationId: uuid },
    { ...base, action: 'undo', crop: null, expectedRevision: null, sourceOperationId: uuid, expectedOperationId: 'bad' }]) expect(() => canonical(value)).toThrow();
});
test('malformed, nonfinite and out-of-source geometry rejects without implicit correction', () => {
  for (const value of [undefined, [], {}, { ...crop, extra: true }, { x: 0, y: 0, width: 1 },
    ...[NaN, Infinity, -Infinity, -.1, 1].flatMap(x => [{ ...crop, x }, { ...crop, y: x }]),
    ...[NaN, Infinity, -Infinity, 0, -.1, 2, '1'].flatMap(width => [{ ...crop, width }, { ...crop, height: width }]),
    { x: .75, y: 0, width: .5, height: 1 }, { x: 0, y: .75, width: 1, height: .5 },
    { x: 1, y: 0, width: Number.MIN_VALUE, height: 1 }]) expect(() => canonical({ ...save(), crop: value })).toThrow();
});
test('extra hidden/symbol fields, accessors and custom prototypes cannot smuggle proposal data', () => {
  let getters = 0;
  const top = Object.defineProperty(save(), 'crop', { enumerable: true, get() { getters++; return crop; } });
  const geometry = Object.defineProperty({ ...crop }, 'x', { enumerable: true, get() { getters++; return 0; } });
  const hidden = Object.defineProperty(save(), 'private', { value: true });
  const nestedHidden = Object.defineProperty({ ...crop }, 'private', { value: true });
  for (const value of [top, hidden, { ...save(), [Symbol('private')]: true }, Object.assign(Object.create({ inherited: true }), save()),
    { ...save(), crop: geometry }, { ...save(), crop: nestedHidden }, { ...save(), crop: { ...crop, [Symbol('private')]: true } },
    { ...save(), crop: Object.assign(Object.create({ inherited: true }), crop) }]) expect(() => canonical(value)).toThrow();
  expect(getters).toBe(0);
});
