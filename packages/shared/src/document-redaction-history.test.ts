import { expect, test } from "bun:test";
import { createId } from "./index";
import { canonicalRedactionHistoryProposal } from "./document-redaction-history";
test('redaction inverse names current asset and immutable source without accepting a chosen destination', () => {
    const value = { contentId: createId(), generation: 1, stepId: createId(), assetId: createId(), sourceOperationId: crypto.randomUUID(), expectedOperationId: crypto.randomUUID(), action: 'undo' as const };
    expect(JSON.parse(canonicalRedactionHistoryProposal(value))).toEqual(value);
    for (const patch of [{ destinationAssetId: createId() }, { before: {} }, { after: {} }, { anchor: '9' }, { assetId: null }, { sourceOperationId: 'bad' }, { action: 'replace' }])
        expect(() => canonicalRedactionHistoryProposal({ ...value, ...patch } as never)).toThrow();
});
