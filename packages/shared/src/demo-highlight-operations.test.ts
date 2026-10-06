import { expect, test } from 'bun:test';
import { createId, type DemoHighlightInput } from './index';
import { canonicalDemoHighlightProposal, validateDemoHighlightOperation, DEMO_HIGHLIGHT_MAX_REVIEWED_REVISION, type DemoHighlightProposal } from './demo-highlight-operations';
const input: DemoHighlightInput = { title: '  Settings target  ', tooltip: 'Literal <script> tooltip', rect: { x: .1, y: .2, width: .4, height: .3 }, style: 'outline', intensity: 'medium', color: 'primary' };
const placement = { screenId: createId(), previousOverlayId: createId(), nextOverlayId: null };
const proposal: DemoHighlightProposal & {
    contentId: string;
} = { contentId: createId(), generation: 1, action: 'create', highlightId: null, highlight: input, placement, expectedRevision: 3, sourceOperationId: null, expectedOperationId: null };
const source = 'ABCDEF01-2345-6789-ABCD-0123456789AB', latest = '12345678-2345-6789-ABCD-0123456789AB';
const receipt = { operationId: source, action: 'create' as const, highlightId: createId(), placement, highlightDigest: 'a'.repeat(64), sourceOperationId: null, generation: 1, revision: 4 };
test('Highlight Create/Delete/inverse wire uses exact canonical fields and independent original/latest UUID guards', () => {
    expect(canonicalDemoHighlightProposal(proposal)).toBe(`{"contentId":"${proposal.contentId}","generation":1,"action":"create","highlightId":null,"highlight":{"title":"Settings target","tooltip":"Literal <script> tooltip","rect":{"x":0.1,"y":0.2,"width":0.4,"height":0.3},"style":"outline","intensity":"medium","color":"primary"},"placement":{"screenId":"${placement.screenId}","previousOverlayId":"${placement.previousOverlayId}","nextOverlayId":null},"expectedRevision":3,"sourceOperationId":null,"expectedOperationId":null}`);
    const highlightId = createId();
    expect(JSON.parse(canonicalDemoHighlightProposal({ ...proposal, action: 'delete', highlightId, highlight: null }))).toEqual({ ...proposal, action: 'delete', highlightId, highlight: null });
    for (const action of ['remove', 'restore'] as const)
        expect(JSON.parse(canonicalDemoHighlightProposal({ ...proposal, action, highlightId, highlight: null, expectedRevision: null, sourceOperationId: source, expectedOperationId: latest }))).toEqual({ ...proposal, action, highlightId, highlight: null, expectedRevision: null, sourceOperationId: source.toLowerCase(), expectedOperationId: latest.toLowerCase() });
    const max = { ...proposal, generation: 999999999, expectedRevision: DEMO_HIGHLIGHT_MAX_REVIEWED_REVISION };
    expect(JSON.parse(canonicalDemoHighlightProposal(max)).expectedRevision).toBe(2147483646);
    const frozen = canonicalDemoHighlightProposal(proposal);
    expect(input.title).toBe('  Settings target  ');
    expect(canonicalDemoHighlightProposal(proposal)).toBe(frozen);
});
test('Highlight lifecycle rejects ambiguous schemas and incorrect action/revision/source fences', () => {
    const id = createId(), inverse = { ...proposal, action: 'restore', highlightId: id, highlight: null, expectedRevision: null, sourceOperationId: source, expectedOperationId: latest };
    for (const value of [
        { ...proposal, extra: true }, { ...proposal, [Symbol('extra')]: true }, { ...proposal, highlightId: id }, { ...proposal, highlight: null },
        { ...proposal, action: 'delete', highlightId: id }, { ...proposal, action: 'save' }, { ...proposal, generation: 0 }, { ...proposal, generation: 1e9 },
        { ...proposal, expectedRevision: 0 }, { ...proposal, expectedRevision: 1.5 }, { ...proposal, expectedRevision: 2147483647 },
        { ...proposal, sourceOperationId: source }, { ...proposal, expectedOperationId: latest }, { ...proposal, placement: { ...placement, nextOverlayId: placement.previousOverlayId } },
        { ...proposal, placement: { ...placement, [Symbol('extra')]: true } }, { ...proposal, highlight: { ...input, destination: { type: 'finish' } } },
        { ...proposal, highlight: { ...input, trigger: 'click' } }, { ...proposal, highlight: { ...input, tooltip: null } },
        { ...inverse, expectedRevision: 3 }, { ...inverse, highlightId: null }, { ...inverse, highlight: input }, { ...inverse, sourceOperationId: null }, { ...inverse, expectedOperationId: 'bad' },
    ])
        expect(() => canonicalDemoHighlightProposal(value as never)).toThrow();
});
test('Highlight immutable receipt has eight exact copied fields and validates full source digest/identity boundaries', () => {
    const parsed = validateDemoHighlightOperation(receipt);
    expect(parsed).toEqual({ ...receipt, operationId: source.toLowerCase() });
    expect(Object.keys(parsed)).toEqual(['operationId', 'action', 'highlightId', 'placement', 'highlightDigest', 'sourceOperationId', 'generation', 'revision']);
    expect(parsed.placement).not.toBe(receipt.placement);
    parsed.placement.screenId = createId();
    expect(receipt.placement.screenId).toBe(placement.screenId);
    for (const action of ['remove', 'restore'] as const)
        expect(validateDemoHighlightOperation({ ...receipt, action, sourceOperationId: source })).toMatchObject({ action, sourceOperationId: source.toLowerCase() });
    expect(validateDemoHighlightOperation({ ...receipt, action: 'delete' }).action).toBe('delete');
    expect(validateDemoHighlightOperation({ ...receipt, generation: 999999999, revision: 2147483647 }).revision).toBe(2147483647);
    for (const value of [
        { ...receipt, extra: true }, { ...receipt, [Symbol('alias')]: true }, { ...receipt, action: 'save' }, { ...receipt, operationId: 'bad' }, { ...receipt, highlightId: 'bad' },
        { ...receipt, highlightDigest: 'a'.repeat(63) }, { ...receipt, highlightDigest: 'A'.repeat(64) }, { ...receipt, highlightDigest: 'x'.repeat(64) },
        { ...receipt, sourceOperationId: source }, { ...receipt, action: 'restore', sourceOperationId: null }, { ...receipt, action: 'remove', sourceOperationId: 'bad' },
        { ...receipt, generation: 1e9 }, { ...receipt, revision: 2147483648 }, { ...receipt, revision: 1.5 }, { ...receipt, placement: { ...placement, nextGuideId: null } },
    ])
        expect(() => validateDemoHighlightOperation(value)).toThrow();
});
