import { expect, test } from 'bun:test';
import { canonicalCaptureBatchProposal, createId } from './index';

const contentId = createId();
const sourceOperationId = 'ABCDEF12-3456-7890-ABCD-EF1234567890';
const expectedOperationId = '12345678-ABCD-1234-5678-ABCDEF123456';
const proposal = { contentId, generation: 1, action: 'remove', sourceOperationId, expectedOperationId: sourceOperationId };

test('capture batch inverses bind the original Finish and expected causal operation with stable canonical ordering', () => {
    expect(canonicalCaptureBatchProposal(proposal)).toBe(JSON.stringify(proposal));
    const restore = { ...proposal, generation: 1e9, action: 'restore', expectedOperationId };
    expect(canonicalCaptureBatchProposal({
        expectedOperationId: restore.expectedOperationId,
        sourceOperationId: restore.sourceOperationId,
        action: restore.action,
        generation: restore.generation,
        contentId: restore.contentId,
    })).toBe(JSON.stringify(restore));
    // Finish receipts retain textual UUID spelling; canonicalization must not lose that source binding.
    expect(JSON.parse(canonicalCaptureBatchProposal(restore))).toEqual(restore);
    expect(canonicalCaptureBatchProposal(restore)).not.toBe(canonicalCaptureBatchProposal({ ...restore, sourceOperationId: sourceOperationId.toLowerCase() }));
    // The protocol accepts a later causal operation without interpreting it as actor authority.
    expect(JSON.parse(canonicalCaptureBatchProposal({ ...proposal, expectedOperationId }))).toEqual({ ...proposal, expectedOperationId });
});

test('capture batch inverse proposals refuse missing, extended, malformed and unsafe scope or fences', () => {
    const malformed: unknown[] = [null, undefined, [], 'remove', 1,
        { ...proposal, actorId: createId() }, { ...proposal, revision: 1 }, { ...proposal, units: [] },
        ...['contentId', 'generation', 'action', 'sourceOperationId', 'expectedOperationId'].map(key =>
            Object.fromEntries(Object.entries(proposal).filter(([field]) => field !== key))),
        ...[0, -1, 1e9 + 1, 1.5, Number.NaN, Infinity, Number.MAX_SAFE_INTEGER + 1, '1', null].map(generation => ({ ...proposal, generation })),
        ...['create', 'delete', 'REMOVE', '', null, true].map(action => ({ ...proposal, action })),
        ...[null, '', 'not-a-content-id', contentId.slice(1), `${contentId}0`, [contentId]].map(id => ({ ...proposal, contentId: id })),
        ...[null, '', 'not-a-uuid', sourceOperationId.replaceAll('-', ''), ` ${sourceOperationId}`, `${sourceOperationId} `, [sourceOperationId]].flatMap(id => [
            { ...proposal, sourceOperationId: id }, { ...proposal, expectedOperationId: id },
        ]),
    ];
    for (const value of malformed) expect(() => canonicalCaptureBatchProposal(value)).toThrow();
});
