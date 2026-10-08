import { expect, test } from 'bun:test';
import { parseCaptureEditorHint, validateCaptureEditorHint, type CaptureEditorHint } from './capture-editor-hint';
const projectId = '01K6M000000000000000000001', contentId = '01K6M000000000000000000002';
const sectionId = '01K6M000000000000000000003', previous = '01K6M000000000000000000004', next = '01K6M000000000000000000005';
const origin = 'https://ossie.example';
const scope = { origin, projectId, contentId };
const hint = (): CaptureEditorHint => ({ version: 1, origin, projectId, destination: { type: 'existing', kind: 'document', contentId,
  expectedGeneration: 2, expectedRevision: 9, placement: { sectionId, previousBlockId: previous, nextBlockId: next } } });

test('checked hints own literal saved fences and exact neighbors independently of caller mutations', () => {
  const input = hint(), before = JSON.stringify(input);
  const result = validateCaptureEditorHint(input, scope);
  expect(result).toEqual(input); expect(JSON.stringify(input)).toBe(before);
  expect(result).not.toBe(input); expect(result?.destination).not.toBe(input.destination);
  expect(result?.destination.placement).not.toBe(input.destination.placement);
  input.destination.expectedRevision = 10; input.destination.placement.previousBlockId = next;
  expect(result?.destination.expectedRevision).toBe(9); expect(result?.destination.placement.previousBlockId).toBe(previous);
  result!.destination.placement.nextBlockId = null;
  expect(input.destination.placement.nextBlockId).toBe(next);
});
test('empty, first and final gaps stay exact; content scope is optional but never inferred', () => {
  for (const placement of [{ sectionId, previousBlockId: null, nextBlockId: null },
    { sectionId, previousBlockId: null, nextBlockId: next }, { sectionId, previousBlockId: previous, nextBlockId: null }]) {
    const input = { ...hint(), destination: { ...hint().destination, placement } };
    expect(validateCaptureEditorHint(input, { origin, projectId })?.destination.placement).toEqual(placement);
  }
});
test('foreign origin, Project or Content and new/Demo destinations never prepare Document capture', () => {
  for (const expected of [{ ...scope, origin: 'https://other.example' }, { ...scope, projectId: next }, { ...scope, contentId: next }]) {
    expect(validateCaptureEditorHint(hint(), expected)).toBeNull();
  }
  for (const value of [{ ...hint(), version: 2 }, { ...hint(), projectId: '../foreign' },
    { ...hint(), destination: { type: 'new', kind: 'document' } },
    { ...hint(), destination: { ...hint().destination, kind: 'demo', placement: { chapterId: sectionId, previousScreenId: previous, nextScreenId: next } } }]) {
    expect(validateCaptureEditorHint(value, scope)).toBeNull();
  }
});
test('canonical secure origins match the existing instance policy without normalization or path removal', () => {
  for (const allowed of ['https://ossie.example', 'https://localhost:4300', 'http://localhost:4300', 'http://127.0.0.1:4300', 'http://[::1]:4300']) {
    expect(validateCaptureEditorHint({ ...hint(), origin: allowed }, { ...scope, origin: allowed })?.origin).toBe(allowed);
  }
  for (const invalid of ['http://ossie.example', 'https://ossie', origin + '/', origin + '/editor', origin + '?x=1', origin + '#x',
    'https://user:pass@ossie.example', 'HTTPS://ossie.example', 'https://ossie.example:443', ' ' + origin, 'javascript:alert(1)']) {
    expect(validateCaptureEditorHint({ ...hint(), origin: invalid }, { ...scope, origin: invalid })).toBeNull();
  }
});
test('malformed fences, neighbors and IDs cannot become another placement or revision', () => {
  for (const patch of [{ expectedGeneration: 0 }, { expectedRevision: 1.5 }, { expectedRevision: '9' }, { contentId: '../x' },
    { placement: { sectionId, previousBlockId: previous, nextBlockId: previous } },
    { placement: { sectionId: 'invalid', previousBlockId: null, nextBlockId: null } }]) {
    expect(validateCaptureEditorHint({ ...hint(), destination: { ...hint().destination, ...patch } }, scope)).toBeNull();
  }
});
test('exact plain data grammar rejects extra strings, symbols, prototypes and accessors at every object boundary', () => {
  for (const part of ['root', 'destination', 'placement'] as const) {
    for (const corrupt of [(value: object) => Object.assign(value, { prose: 'private text' }),
      (value: object) => Object.assign(value, { [Symbol('extra')]: true }),
      (value: object) => Object.setPrototypeOf(value, { inherited: true }),
      (value: object) => Object.defineProperty(value, 'hidden', { value: true })]) {
      const input = hint(); corrupt(part === 'root' ? input : part === 'destination' ? input.destination : input.destination.placement);
      expect(validateCaptureEditorHint(input, scope)).toBeNull();
    }
  }
  let invoked = false;
  const input = hint(); Object.defineProperty(input, 'origin', { enumerable: true, get() { invoked = true; return origin; } });
  expect(validateCaptureEditorHint(input, scope)).toBeNull(); expect(invoked).toBe(false);
  for (const value of [null, [], 'text', {}, Object.create(hint())]) expect(validateCaptureEditorHint(value, scope)).toBeNull();
});
test('bounded parser accepts only complete valid JSON hints and conserves exact source data', () => {
  const text = JSON.stringify(hint()); expect(parseCaptureEditorHint(text, scope)).toEqual(hint());
  for (const input of [null, hint(), '{', text + ' trailing', ' '.repeat(4097), JSON.stringify({ ...hint(), secret: 'x'.repeat(4096) })]) {
    expect(parseCaptureEditorHint(input, scope)).toBeNull();
  }
  expect(parseCaptureEditorHint(text, { ...scope, contentId: next })).toBeNull();
});
