import { test, expect } from "bun:test";
import { createId } from "./index";
import { canonicalAttachmentHistoryProposal, canonicalAttachmentHistoryState, attachmentHistoryState } from "./document-attachment-history";
test('attachment inverse binds action-oriented nullable current image without client destinations/snapshots', () => {
    const value = { contentId: createId(), generation: 1, stepId: createId(), assetId: createId(), sourceOperationId: crypto.randomUUID(), expectedOperationId: crypto.randomUUID(), action: 'undo' as const };
    expect(JSON.parse(canonicalAttachmentHistoryProposal(value))).toEqual(value);
    const redo = { ...value, action: 'redo' as const, assetId: null };
    expect(JSON.parse(canonicalAttachmentHistoryProposal(redo))).toEqual(redo);
    for (const patch of [{ assetId: null }, { assetId: undefined }, { action: 'redo' }, { destinationAssetId: createId() }, { before: {} }, { anchor: 1 }, { sourceOperationId: 'bad' }, { generation: 0 }])
        expect(() => canonicalAttachmentHistoryProposal({ ...value, ...patch } as never)).toThrow();
});
test('nullable snapshot preserves hidden bounded alt but rejects absent image key, marks, Crop or Decorative', () => {
    const value = { assetId: null, annotations: [] as [
        ], altText: '', decorative: false as const };
    expect(attachmentHistoryState(value)).toEqual(value);
    expect(canonicalAttachmentHistoryState(value)).toBe('{"assetId":null,"annotations":[],"altText":"","decorative":false}');
    for (const patch of [{ assetId: undefined }, { annotations: [{}] }, { crop: null }, { decorative: true }, { altText: '\ud800' }, { altText: 'x'.repeat(1001) }])
        expect(() => attachmentHistoryState({ ...value, ...patch })).toThrow();
    const full = { assetId: createId(), annotations: [], altText: 'Informative', decorative: false };
    expect(attachmentHistoryState(full)).toEqual(full);
});
