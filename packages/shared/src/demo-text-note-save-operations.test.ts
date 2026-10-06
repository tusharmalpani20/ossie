import {expect, test} from 'bun:test';
import {canonicalDemoTextNoteSaveProposal, validateDemoTextNoteSaveOperation} from './demo-text-note-save-operations';
const contentId = '01K00000000000000000000000', noteId = '01K00000000000000000000001';
const before = {rect: {x: .1, y: .2, width: .3, height: .4}}, after = {rect: {x: .4, y: .2, width: .3, height: .4}};
const proposal = {contentId, generation: 1, action: 'change' as const, noteId, before, after, expectedRevision: 3, sourceOperationId: null, expectedOperationId: null};
test('Note position wire canonically binds only rectangles and reviewed revision', () => {
  expect(canonicalDemoTextNoteSaveProposal(proposal)).toBe('{"contentId":"01K00000000000000000000000","generation":1,"action":"change","noteId":"01K00000000000000000000001","before":{"rect":{"x":0.1,"y":0.2,"width":0.3,"height":0.4}},"after":{"rect":{"x":0.4,"y":0.2,"width":0.3,"height":0.4}},"expectedRevision":3,"sourceOperationId":null,"expectedOperationId":null}');
});


const source = 'ABCDEF01-2345-6789-ABCD-0123456789AB', latest = '12345678-2345-6789-ABCD-0123456789AB';
test('position inverses bind independent original/latest UUIDs and copy rectangle orientation exactly', () => {
  for (const action of ['undo', 'redo'] as const) {
    const inverse = {...proposal, action, expectedRevision: null, sourceOperationId: source, expectedOperationId: latest};
    expect(JSON.parse(canonicalDemoTextNoteSaveProposal(inverse))).toEqual({...inverse, sourceOperationId: source.toLowerCase(), expectedOperationId: latest.toLowerCase()});
  }
  expect(JSON.parse(canonicalDemoTextNoteSaveProposal({...proposal, generation: 999999999, expectedRevision: 2147483646})).expectedRevision).toBe(2147483646);
  const encoded = canonicalDemoTextNoteSaveProposal(proposal); const copy = JSON.parse(encoded); copy.before.rect.x = .5;
  expect(before.rect.x).toBe(.1); expect(after.rect.x).toBe(.4);
});

test('strict position proposals reject no-op, prose coupling, malformed geometry and mismatched scope/fences', () => {
  const reordered = {rect: {height: .4, width: .3, y: .2, x: .1}};
  for (const value of [
    {...proposal, extra: true}, {...proposal, [Symbol('extra')]: true}, {...proposal, highlightId: noteId}, {...proposal, action: 'save'}, {...proposal, noteId: 'bad'}, {...proposal, contentId: 'bad'},
    {...proposal, generation: 0}, {...proposal, generation: 1e9}, {...proposal, generation: 1.5}, {...proposal, expectedRevision: 0}, {...proposal, expectedRevision: 2147483647}, {...proposal, expectedRevision: 1.5},
    {...proposal, sourceOperationId: source}, {...proposal, expectedOperationId: latest}, {...proposal, after: reordered},
    {...proposal, before: {...before, title: 'Peer label'}}, {...proposal, after: {...after, body: {type: 'doc', content: []}}}, {...proposal, after: {...after, rect: {...after.rect, x: .9}}}, {...proposal, after: {...after, rect: {...after.rect, width: 0}}}, {...proposal, after: {...after, rect: {...after.rect, x: NaN}}},
    {...proposal, action: 'undo', expectedRevision: 3, sourceOperationId: source, expectedOperationId: latest}, {...proposal, action: 'undo', expectedRevision: null, sourceOperationId: null, expectedOperationId: latest}, {...proposal, action: 'redo', expectedRevision: null, sourceOperationId: source, expectedOperationId: null}, {...proposal, action: 'undo', expectedRevision: null, sourceOperationId: 'bad', expectedOperationId: latest},
  ]) expect(() => canonicalDemoTextNoteSaveProposal(value as never)).toThrow();
});

test('immutable rectangle receipts contain eight fields, copy their bundles, and reject invalid/no-op sources', () => {
  const receipt = {operationId: source, action: 'change', noteId, before, after, sourceOperationId: null, generation: 1, revision: 4}, parsed = validateDemoTextNoteSaveOperation(receipt);
  expect(Object.keys(parsed)).toEqual(['operationId', 'action', 'noteId', 'before', 'after', 'sourceOperationId', 'generation', 'revision']);
  expect(parsed.operationId).toBe(source.toLowerCase()); expect(parsed.before).toEqual(before); expect(parsed.after).toEqual(after);
  parsed.before.rect.x = .5; parsed.after.rect.x = .6; expect(before.rect.x).toBe(.1); expect(after.rect.x).toBe(.4);
  expect(validateDemoTextNoteSaveOperation({...receipt, action: 'undo', sourceOperationId: source}).sourceOperationId).toBe(source.toLowerCase());
  expect(validateDemoTextNoteSaveOperation({...receipt, generation: 999999999, revision: 2147483647}).revision).toBe(2147483647);
  for (const value of [{...receipt, extra: true}, {...receipt, [Symbol('extra')]: true}, {...receipt, operationId: 'bad'}, {...receipt, noteId: 'bad'}, {...receipt, generation: 1e9}, {...receipt, revision: 0}, {...receipt, revision: 2147483648}, {...receipt, revision: 1.5}, {...receipt, action: 'change', sourceOperationId: source}, {...receipt, action: 'undo', sourceOperationId: null}, {...receipt, action: 'redo', sourceOperationId: 'bad'}, {...receipt, action: 'save'}, {...receipt, after: before}, {...receipt, before: {...before, title: 'Substitute'}}, {...receipt, after: {rect: {...after.rect, extra: true}}}]) expect(() => validateDemoTextNoteSaveOperation(value)).toThrow();
});
