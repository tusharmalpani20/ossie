import { expect, test } from "bun:test";
import { createId } from "./index";
import { canonicalReplacementHistoryProposal } from "./document-replacement-history";
import { canonicalReplacementState, replacementState } from "./document-replacements";
test('replacement inverse names current asset and immutable source without accepting a chosen destination', () => {
    const value = { contentId: createId(), generation: 1, stepId: createId(), assetId: createId(), sourceOperationId: crypto.randomUUID(), expectedOperationId: crypto.randomUUID(), action: 'undo' as const };
    expect(JSON.parse(canonicalReplacementHistoryProposal(value))).toEqual(value);
    for (const patch of [{ destinationAssetId: createId() }, { before: {} }, { after: {} }, { anchor: '9' }, { assetId: null }, { sourceOperationId: 'bad' }, { action: 'replace' }])
        expect(() => canonicalReplacementHistoryProposal({ ...value, ...patch } as never)).toThrow();
});
test('replacement snapshots bind full validated image presentation, preserving canonical bytes', () => {
    const value = { assetId: createId(), annotations: [{ id: createId(), type: 'box' as const, x: .1, y: .2, width: .3, height: .4, label: 'Target' }], altText: 'Screenshot', decorative: false, crop: { x: .1, y: .1, width: .8, height: .8 } };
    expect(replacementState(value)).toEqual(value);
    expect(JSON.stringify(replacementState(value))).toBe(canonicalReplacementState(value));
    for (const patch of [{ assetId: null }, { altText: '\ud800' }, { extra: 1 }, { crop: null }, { annotations: [{ ...value.annotations[0], width: 2 }] }])
        expect(() => replacementState({ ...value, ...patch })).toThrow();
});
