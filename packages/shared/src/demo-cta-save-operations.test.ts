import { expect, test } from 'bun:test';
import { canonicalDemoCtaSaveProposal, validateDemoCtaSaveOperation, type DemoCtaSaveProposal } from './demo-cta-save-operations';
const contentId = '01K00000000000000000000000', ctaId = '01K00000000000000000000001', source = 'ABCDEF01-2345-6789-ABCD-0123456789AB';
const before = { rect: { x: .1, y: .2, width: .3, height: .1 }, style: 'primary' as const, destination: { type: 'finish' as const } };
const after = { rect: { x: .4, y: .2, width: .3, height: .1 }, style: 'neutral' as const, destination: { type: 'url' as const, url: 'https://EXAMPLE.test:443/a?q=%2F#Target' } };
const proposal: DemoCtaSaveProposal & {
    contentId: string;
} = { contentId, generation: 1, action: 'change', ctaId, before, after, expectedRevision: 3, sourceOperationId: null, expectedOperationId: null };
test('Save has exact literal canonical coupled fields and reserves the next PostgreSQL revision', () => {
    expect(canonicalDemoCtaSaveProposal(proposal)).toBe('{"contentId":"01K00000000000000000000000","generation":1,"action":"change","ctaId":"01K00000000000000000000001","before":{"rect":{"x":0.1,"y":0.2,"width":0.3,"height":0.1},"style":"primary","destination":{"type":"finish"}},"after":{"rect":{"x":0.4,"y":0.2,"width":0.3,"height":0.1},"style":"neutral","destination":{"type":"url","url":"https://EXAMPLE.test:443/a?q=%2F#Target"}},"expectedRevision":3,"sourceOperationId":null,"expectedOperationId":null}');
    expect(JSON.parse(canonicalDemoCtaSaveProposal({ ...proposal, generation: 999999999, expectedRevision: 2147483646 })).expectedRevision).toBe(2147483646);
    for (const action of ['undo', 'redo'] as const) {
        const parsed = JSON.parse(canonicalDemoCtaSaveProposal({ ...proposal, action, expectedRevision: null, sourceOperationId: source, expectedOperationId: source }));
        expect(parsed.sourceOperationId).toBe(source.toLowerCase());
        expect(parsed.expectedOperationId).toBe(source.toLowerCase());
    }
});
test('Save rejects ambiguous shapes, no-op bundles and mismatched change/inverse fences', () => {
    for (const value of [{ ...proposal, extra: true }, { ...proposal, [Symbol('alias')]: true }, { ...proposal, guideId: ctaId }, { ...proposal, action: 'save' }, { ...proposal, ctaId: 'bad' }, { ...proposal, generation: 0 }, { ...proposal, generation: 1000000000 }, { ...proposal, expectedRevision: 2147483647 }, { ...proposal, expectedRevision: 0 }, { ...proposal, expectedRevision: 1.5 }, { ...proposal, expectedRevision: Number.MAX_SAFE_INTEGER }, { ...proposal, sourceOperationId: source }, { ...proposal, expectedOperationId: source }, { ...proposal, after: before }, { ...proposal, before: { ...before, extra: true } }, { ...proposal, after: { ...after, rect: { ...after.rect, [Symbol('alias')]: true } } }, { ...proposal, after: { ...after, destination: { type: 'finish', [Symbol('alias')]: true } } }, { ...proposal, action: 'undo', expectedRevision: 3, sourceOperationId: source, expectedOperationId: source }, { ...proposal, action: 'redo', expectedRevision: null, sourceOperationId: null, expectedOperationId: source }])
        expect(() => canonicalDemoCtaSaveProposal(value as never)).toThrow();
});
test('receipt decoder enforces all eight fields, immutable roots, supported action and copied bundles', () => {
    const receipt = { operationId: source, action: 'change', ctaId, before, after, sourceOperationId: null, generation: 1, revision: 4 }, parsed = validateDemoCtaSaveOperation(receipt);
    expect(Object.keys(parsed)).toEqual(['operationId', 'action', 'ctaId', 'before', 'after', 'sourceOperationId', 'generation', 'revision']);
    expect(parsed.operationId).toBe(source.toLowerCase());
    parsed.after.rect.x = .5;
    expect(after.rect.x).toBe(.4);
    expect(validateDemoCtaSaveOperation({ ...receipt, action: 'undo', sourceOperationId: source }).sourceOperationId).toBe(source.toLowerCase());
    for (const value of [{ ...receipt, extra: true }, { ...receipt, [Symbol('alias')]: true }, { ...receipt, revision: 2147483648 }, { ...receipt, revision: 0 }, { ...receipt, action: 'change', sourceOperationId: source }, { ...receipt, action: 'undo', sourceOperationId: null }, { ...receipt, after: before }, { ...receipt, operationId: 'bad' }, { ...receipt, generation: 1000000000 }])
        expect(() => validateDemoCtaSaveOperation(value)).toThrow();
});
test('retained orphaned destinations are structural values; forward visible targets are checked by the server', () => {
    for (const destination of [{ type: 'screen' as const, screenId: '01K00000000000000000000002' }, { type: 'chapter' as const, chapterId: '01K00000000000000000000003' }])
        expect(JSON.parse(canonicalDemoCtaSaveProposal({ ...proposal, after: { ...after, destination } })).after.destination).toEqual(destination);
    for (const url of ['javascript:alert(1)', 'http://example.test/', 'https://user:password@example.test/', 'https://example.test/\n'])
        expect(() => canonicalDemoCtaSaveProposal({ ...proposal, after: { ...after, destination: { type: 'url', url } } })).toThrow();
});
