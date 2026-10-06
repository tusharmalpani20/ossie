import { expect, test } from 'bun:test';
import { createId, type DemoTextNoteInput } from './index';
import { canonicalDemoTextNoteProposal, validateDemoTextNoteOperation, DEMO_TEXT_NOTE_MAX_REVIEWED_REVISION, type DemoTextNoteProposal } from './demo-text-note-operations';
const input: DemoTextNoteInput = { title: '  Caption  ', rect: { x: .1, y: .2, width: .4, height: .3 } };
const placement = { screenId: createId(), previousOverlayId: createId(), nextOverlayId: null };
const proposal: DemoTextNoteProposal & {contentId:string} = { contentId: createId(), generation: 1, action: 'create', noteId: null, note: input, placement, expectedRevision: 3, sourceOperationId: null, expectedOperationId: null };
const source = 'ABCDEF01-2345-6789-ABCD-0123456789AB', latest = '12345678-2345-6789-ABCD-0123456789AB';
const receipt = { operationId: source, action: 'create' as const, noteId: createId(), placement, noteDigest: 'a'.repeat(64), sourceOperationId: null, generation: 1, revision: 4 };
test('Text note Create/Delete/inverse wire uses exact canonical fields and independent original/latest UUID guards', () => {
    expect(canonicalDemoTextNoteProposal(proposal)).toBe(`{"contentId":"${proposal.contentId}","generation":1,"action":"create","noteId":null,"note":{"title":"Caption","rect":{"x":0.1,"y":0.2,"width":0.4,"height":0.3}},"placement":{"screenId":"${placement.screenId}","previousOverlayId":"${placement.previousOverlayId}","nextOverlayId":null},"expectedRevision":3,"sourceOperationId":null,"expectedOperationId":null}`);
    const noteId = createId();
    expect(JSON.parse(canonicalDemoTextNoteProposal({ ...proposal, action: 'delete', noteId, note: null }))).toEqual({ ...proposal, action: 'delete', noteId, note: null });
    for (const action of ['remove', 'restore'] as const)
        expect(JSON.parse(canonicalDemoTextNoteProposal({ ...proposal, action, noteId, note: null, expectedRevision: null, sourceOperationId: source, expectedOperationId: latest }))).toEqual({ ...proposal, action, noteId, note: null, expectedRevision: null, sourceOperationId: source.toLowerCase(), expectedOperationId: latest.toLowerCase() });
    const max = { ...proposal, generation: 999999999, expectedRevision: DEMO_TEXT_NOTE_MAX_REVIEWED_REVISION };
    expect(JSON.parse(canonicalDemoTextNoteProposal(max)).expectedRevision).toBe(2147483646);
    const frozen = canonicalDemoTextNoteProposal(proposal);
    expect(input.title).toBe('  Caption  ');
    expect(canonicalDemoTextNoteProposal(proposal)).toBe(frozen);
});
test('Text note lifecycle rejects ambiguous schemas and incorrect action/revision/source fences', () => {
    const id = createId(), inverse = { ...proposal, action: 'restore', noteId: id, note: null, expectedRevision: null, sourceOperationId: source, expectedOperationId: latest };
    for (const value of [
        { ...proposal, extra: true }, { ...proposal, [Symbol('extra')]: true }, { ...proposal, noteId: id }, { ...proposal, note: null },
        { ...proposal, action: 'delete', noteId: id }, { ...proposal, action: 'save' }, { ...proposal, generation: 0 }, { ...proposal, generation: 1e9 },
        { ...proposal, expectedRevision: 0 }, { ...proposal, expectedRevision: 1.5 }, { ...proposal, expectedRevision: 2147483647 },
        { ...proposal, sourceOperationId: source }, { ...proposal, expectedOperationId: latest }, { ...proposal, placement: { ...placement, nextOverlayId: placement.previousOverlayId } },
        { ...proposal, placement: { ...placement, [Symbol('extra')]: true } }, { ...proposal, note: { ...input, destination: { type: 'finish' } } },
        { ...proposal, note: { ...input, trigger: 'click' } }, { ...proposal, note: { ...input, body: {type:'doc',content:[]} } },
        { ...inverse, expectedRevision: 3 }, { ...inverse, noteId: null }, { ...inverse, note: input }, { ...inverse, sourceOperationId: null }, { ...inverse, expectedOperationId: 'bad' },
    ])
        expect(() => canonicalDemoTextNoteProposal(value as never)).toThrow();
});
test('Text note immutable receipt has eight exact copied fields and validates full source digest/identity boundaries', () => {
    const parsed = validateDemoTextNoteOperation(receipt);
    expect(parsed).toEqual({ ...receipt, operationId: source.toLowerCase() });
    expect(Object.keys(parsed)).toEqual(['operationId', 'action', 'noteId', 'placement', 'noteDigest', 'sourceOperationId', 'generation', 'revision']);
    expect(parsed.placement).not.toBe(receipt.placement);
    parsed.placement.screenId = createId();
    expect(receipt.placement.screenId).toBe(placement.screenId);
    for (const action of ['remove', 'restore'] as const)
        expect(validateDemoTextNoteOperation({ ...receipt, action, sourceOperationId: source })).toMatchObject({ action, sourceOperationId: source.toLowerCase() });
    expect(validateDemoTextNoteOperation({ ...receipt, action: 'delete' }).action).toBe('delete');
    expect(validateDemoTextNoteOperation({ ...receipt, generation: 999999999, revision: 2147483647 }).revision).toBe(2147483647);
    for (const value of [
        { ...receipt, extra: true }, { ...receipt, [Symbol('alias')]: true }, { ...receipt, action: 'save' }, { ...receipt, operationId: 'bad' }, { ...receipt, noteId: 'bad' },
        { ...receipt, noteDigest: 'a'.repeat(63) }, { ...receipt, noteDigest: 'A'.repeat(64) }, { ...receipt, noteDigest: 'x'.repeat(64) },
        { ...receipt, sourceOperationId: source }, { ...receipt, action: 'restore', sourceOperationId: null }, { ...receipt, action: 'remove', sourceOperationId: 'bad' },
        { ...receipt, generation: 1e9 }, { ...receipt, revision: 2147483648 }, { ...receipt, revision: 1.5 }, { ...receipt, placement: { ...placement, nextGuideId: null } },
    ])
        expect(() => validateDemoTextNoteOperation(value)).toThrow();
});
