import { expect, test } from 'bun:test';
import { canonicalDemoHighlightSaveProposal, validateDemoHighlightSaveOperation, type DemoHighlightSaveProposal } from './demo-highlight-save-operations';
const contentId = '01K00000000000000000000000', highlightId = '01K00000000000000000000001', source = 'ABCDEF01-2345-6789-ABCD-0123456789AB', latest = '12345678-2345-6789-ABCD-0123456789AB';
const before = { title: '  Target  ', tooltip: '<b>literal</b>', rect: { x: .1, y: .2, width: .3, height: .4 }, style: 'outline' as const, intensity: 'medium' as const, color: 'primary' as const };
const after = { title: 'New target', tooltip: '', rect: { x: .4, y: .2, width: .3, height: .4 }, style: 'scrim' as const, intensity: 'high' as const, color: 'highlight' as const };
const proposal: DemoHighlightSaveProposal & {
    contentId: string;
} = { contentId, generation: 1, action: 'change', highlightId, before, after, expectedRevision: 3, sourceOperationId: null, expectedOperationId: null };
test('Save canonically binds all six literal fields and independent immutable root/latest own fences', () => {
    expect(canonicalDemoHighlightSaveProposal(proposal)).toBe('{"contentId":"01K00000000000000000000000","generation":1,"action":"change","highlightId":"01K00000000000000000000001","before":{"title":"  Target  ","tooltip":"<b>literal</b>","rect":{"x":0.1,"y":0.2,"width":0.3,"height":0.4},"style":"outline","intensity":"medium","color":"primary"},"after":{"title":"New target","tooltip":"","rect":{"x":0.4,"y":0.2,"width":0.3,"height":0.4},"style":"scrim","intensity":"high","color":"highlight"},"expectedRevision":3,"sourceOperationId":null,"expectedOperationId":null}');
    expect(JSON.parse(canonicalDemoHighlightSaveProposal({ ...proposal, generation: 999999999, expectedRevision: 2147483646 })).expectedRevision).toBe(2147483646);
    for (const action of ['undo', 'redo'] as const)
        expect(JSON.parse(canonicalDemoHighlightSaveProposal({ ...proposal, action, expectedRevision: null, sourceOperationId: source, expectedOperationId: latest }))).toEqual({ ...proposal, action, expectedRevision: null, sourceOperationId: source.toLowerCase(), expectedOperationId: latest.toLowerCase() });
    expect(before.title).toBe('  Target  ');
});
test('wire rejects effective no-op regardless of object ordering, extra fields, invalid scopes and mismatched action fences', () => {
    const noOp = { color: before.color, intensity: before.intensity, style: before.style, rect: { height: before.rect.height, width: before.rect.width, y: before.rect.y, x: before.rect.x }, tooltip: before.tooltip, title: before.title };
    for (const value of [
        { ...proposal, extra: true }, { ...proposal, [Symbol('alias')]: true }, { ...proposal, ctaId: highlightId }, { ...proposal, action: 'save' },
        { ...proposal, highlightId: 'bad' }, { ...proposal, generation: 0 }, { ...proposal, generation: 1e9 }, { ...proposal, expectedRevision: 2147483647 }, { ...proposal, expectedRevision: 0 }, { ...proposal, expectedRevision: 1.5 },
        { ...proposal, sourceOperationId: source }, { ...proposal, expectedOperationId: latest }, { ...proposal, after: noOp },
        { ...proposal, before: { ...before, [Symbol('extra')]: true } }, { ...proposal, after: { ...after, rect: { ...after.rect, [Symbol('extra')]: true } } },
        { ...proposal, after: { ...after, title: ' ' } }, { ...proposal, after: { ...after, tooltip: '\ud800' } }, { ...proposal, after: { ...after, destination: { type: 'finish' } } },
        { ...proposal, action: 'undo', expectedRevision: 3, sourceOperationId: source, expectedOperationId: latest }, { ...proposal, action: 'redo', expectedRevision: null, sourceOperationId: null, expectedOperationId: latest },
        { ...proposal, action: 'undo', expectedRevision: null, sourceOperationId: source, expectedOperationId: null },
    ])
        expect(() => canonicalDemoHighlightSaveProposal(value as never)).toThrow();
});
test('immutable Save receipt is exactly eight copied fields with full original before/after payload', () => {
    const receipt = { operationId: source, action: 'change', highlightId, before, after, sourceOperationId: null, generation: 1, revision: 4 }, parsed = validateDemoHighlightSaveOperation(receipt);
    expect(Object.keys(parsed)).toEqual(['operationId', 'action', 'highlightId', 'before', 'after', 'sourceOperationId', 'generation', 'revision']);
    expect(parsed.operationId).toBe(source.toLowerCase());
    expect(parsed.before.title).toBe('  Target  ');
    parsed.after.rect.x = .5;
    parsed.before.title = 'Caller';
    expect(after.rect.x).toBe(.4);
    expect(before.title).toBe('  Target  ');
    expect(validateDemoHighlightSaveOperation({ ...receipt, action: 'undo', sourceOperationId: source }).sourceOperationId).toBe(source.toLowerCase());
    expect(validateDemoHighlightSaveOperation({ ...receipt, generation: 999999999, revision: 2147483647 }).revision).toBe(2147483647);
    for (const value of [{ ...receipt, extra: true }, { ...receipt, [Symbol('alias')]: true }, { ...receipt, revision: 0 }, { ...receipt, revision: 2147483648 }, { ...receipt, revision: 1.5 }, { ...receipt, operationId: 'bad' }, { ...receipt, highlightId: 'bad' }, { ...receipt, generation: 1e9 }, { ...receipt, action: 'change', sourceOperationId: source }, { ...receipt, action: 'undo', sourceOperationId: null }, { ...receipt, action: 'save' }, { ...receipt, after: before }, { ...receipt, after: { ...after, tooltip: null } }])
        expect(() => validateDemoHighlightSaveOperation(value)).toThrow();
});
