import { expect, test } from 'bun:test';
import { canonicalDemoScreenCropProposal, validateDemoScreenCropOperation, type DemoScreenCropProposal } from './demo-screen-crop-operations';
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

const guideId = '01M421QBQCFZC0PDHZQWDZHSK7';
function receipt() {
  const before = { id: screenId, title: '  Native label  ', assetId: contentId, altText: 'Original', width: 800, height: 600, fit: 'contain' as const,
    overlays: [{ id: guideId, type: 'guide' as const, title: 'Guide', body: 'Retained', accessibleText: 'Guide action', point: { x: .9, y: .9 },
      trigger: 'click' as const, enabled: true as const, destination: { type: 'finish' as const } }] };
  return { operationId: uuid, action: 'save' as const, screenId, beforeDigest: digest, afterDigest: 'b'.repeat(64), sourceOperationId: null,
    generation: 2, revision: 19, history: { before, after: { ...structuredClone(before), crop: { ...crop } } } };
}
test('Crop receipt retains literal snapshot field order, absent crop, whitespace and excluded Guide geometry', () => {
  const input = receipt(), result = validateDemoScreenCropOperation(input);
  expect(result).toEqual({ ...input, operationId: uuid.toLowerCase() });
  expect(JSON.stringify(result.history)).toBe(JSON.stringify(input.history));
  expect(result.history!.before).not.toBe(input.history.before);
  input.history.after.crop.x = .25; expect(result.history!.after.crop).toEqual(crop);
  const clear = receipt(); const before = clear.history.after; const after = clear.history.before;
  expect(validateDemoScreenCropOperation({ ...clear, history: { before, after } }).history!.after).not.toHaveProperty('crop');
  const full = { ...receipt().history.after, crop: { x: 0, y: 0, width: 1, height: 1 } };
  expect(validateDemoScreenCropOperation({ ...receipt(), history: { before: receipt().history.before, after: full } }).history!.after.crop).toEqual(full.crop);
});
test('inverse receipts require source identity and no new history snapshots', () => {
  for (const action of ['undo', 'redo'] as const) {
    expect(validateDemoScreenCropOperation({ ...receipt(), action, sourceOperationId: uuid, history: null })).toEqual({ ...receipt(), action,
      operationId: uuid.toLowerCase(), sourceOperationId: uuid.toLowerCase(), history: null });
    expect(() => validateDemoScreenCropOperation({ ...receipt(), action, sourceOperationId: uuid })).toThrow();
    expect(() => validateDemoScreenCropOperation({ ...receipt(), action, history: null })).toThrow();
  }
});
test('Save receipt cannot carry unrelated edits, no-op crops, invalid screenshot or malformed envelope', () => {
  const base = receipt();
  for (const value of [null, [], { ...base, extra: true }, { ...base, history: null }, { ...base, sourceOperationId: uuid },
    { ...base, operationId: 'bad' }, { ...base, screenId: contentId }, { ...base, action: 'clear' },
    ...[0, 1.5, 1e9 + 1, Infinity].map(generation => ({ ...base, generation })),
    ...[0, 1.5, Number.MAX_SAFE_INTEGER + 1, Infinity].map(revision => ({ ...base, revision })),
    { ...base, beforeDigest: 'A'.repeat(64) }, { ...base, afterDigest: digest },
    { ...base, history: { ...base.history, after: base.history.before } },
    ...[{ title: 'Changed' }, { assetId: guideId }, { width: 900 }, { fit: 'cover' }, { overlays: [ {...base.history.before.overlays[0]!,title:'Changed retained Guide'} ] }, { crop: null }, { extra: true }]
      .map(change => ({ ...base, history: { ...base.history, after: { ...base.history.after, ...change } } })),
    { ...base, history: { ...base.history, extra: true } },
    { ...base, history: { ...base.history, before: { ...base.history.before, cardKind: 'welcome' } } },
    { ...base, history: { ...base.history, after: { ...base.history.after, crop: { ...crop, width: 2 } } } }])
    expect(() => validateDemoScreenCropOperation(value)).toThrow();
});
test('receipt rejects accessors, hidden/symbol fields, custom prototypes and cycles before invoking getters', () => {
  let reads = 0; const base = receipt();
  const getter = Object.defineProperty({ ...base.history.after }, 'title', { enumerable: true, get() { reads++; return 'Original'; } });
  const hidden = Object.defineProperty({ ...base.history.after }, 'hidden', { value: true });
  const cycle = { ...base.history.after, loop: {} }; cycle.loop = cycle;
  const bad = [getter, hidden, { ...base.history.after, [Symbol('x')]: true }, Object.assign(Object.create({}), base.history.after), cycle];
  for (const after of bad) expect(() => validateDemoScreenCropOperation({ ...base, history: { ...base.history, after } })).toThrow();
  expect(reads).toBe(0);
});

test('mixed retained Overlay order, CTA destination, Highlight appearance and rich Text grammar remain literal', () => {
  const base = receipt(), screen = structuredClone(base.history.before);
  const overlays = [screen.overlays[0]!,
    { id: '01M421QBQCFZC0PDHZQWDZHSK8', type: 'cta', title: 'CTA', accessibleText: 'Finish', rect: { x: .8, y: .8, width: .1, height: .1 },
      trigger: 'click', enabled: true, destination: { type: 'finish' }, style: 'primary' },
    { id: '01M421QBQCFZC0PDHZQWDZHSK9', type: 'highlight', title: 'Highlight', tooltip: 'Retained hint', rect: { x: .1, y: .1, width: .1, height: .1 },
      enabled: true, style: 'scrim', intensity: 'medium', color: 'highlight' },
    { id: '01M421QBQCFZC0PDHZQWDZHSKA', type: 'text', title: 'Text note', enabled: true, rect: { x: .1, y: .1, width: .2, height: .1 },
      body: { type: 'doc', content: [{ type: 'paragraph', content: [{ type: 'text', text: 'Retained rich note', marks: [{ type: 'bold' }] }] }] } }];
  const before = { ...screen, overlays }, after = { ...structuredClone(before), crop: { ...crop } };
  const result = validateDemoScreenCropOperation({ ...base, history: { before, after } });
  expect(JSON.stringify(result.history)).toBe(JSON.stringify({ before, after }));
  for (const invalid of [
    { ...after, overlays: [...overlays, overlays[0]] },
    { ...after, overlays: overlays.map((overlay, index) => index === 3 ? { ...overlay, body: { type: 'doc', content: [{ type: 'script' }] } } : overlay) },
    { ...after, overlays: overlays.map((overlay, index) => index === 1 ? { ...overlay, destination: { type: 'url', url: 'https://example.com' } } : overlay) },
    { ...after, overlays: [...overlays].reverse() },
  ]) expect(() => validateDemoScreenCropOperation({ ...base, history: { before, after: invalid } })).toThrow();
});
test('receipt envelope own-data admission and canonical snapshot limits reject before use', () => {
  const base = receipt(); let reads = 0;
  const getter = Object.defineProperty({ ...base }, 'history', { enumerable: true, get() { reads++; return base.history; } });
  const invalid = [getter, Object.defineProperty({ ...base }, 'hidden', { value: true }), { ...base, [Symbol('hidden')]: true },
    { ...base, history: { ...base.history, after: { ...base.history.after, overlays: Array(201).fill(base.history.after.overlays[0]) } } },
    { ...base, history: { ...base.history, after: { ...base.history.after, title: 'x'.repeat(1024 * 1024 + 1) } } }];
  for (const value of invalid) expect(() => validateDemoScreenCropOperation(value)).toThrow();
  expect(reads).toBe(0);
  expect(validateDemoScreenCropOperation({ ...base, generation: 1e9, revision: Number.MAX_SAFE_INTEGER }).revision).toBe(Number.MAX_SAFE_INTEGER);
});


test('confirmed removal IDs are explicit, canonical and bounded; inverses cannot invent a removal list', () => {
  const ids=[guideId,contentId];
  expect(JSON.parse(canonical({...save(),removeOverlayIds:ids})).removeOverlayIds).toEqual([...ids].sort());
  for(const removeOverlayIds of [undefined,null,'all',[guideId,guideId],['bad'],new Array(201).fill(guideId)])expect(()=>canonical({...save(),removeOverlayIds})).toThrow();
  expect(()=>canonical({...save(),action:'undo',crop:null,expectedRevision:null,sourceOperationId:uuid,expectedOperationId:uuid,removeOverlayIds:[]})).toThrow();
  const base=receipt();
  expect(validateDemoScreenCropOperation({...base,history:{before:base.history.before,after:{...base.history.after,overlays:[]}}}).history!.after.overlays).toEqual([]);
  const inside={...base.history.before,overlays:base.history.before.overlays.map(overlay=>({...overlay,point:{x:.5,y:.5}}))};
  expect(()=>validateDemoScreenCropOperation({...base,history:{before:inside,after:{...base.history.after,overlays:[]}}})).toThrow();
});
