import { test, expect } from "bun:test";
import { createId } from "./index";
import { canonicalAnnotationHistoryProposal } from "./document-annotation-history";
test("annotation inverse binds immutable source and latest operation without accepting replacement snapshots", () => {
    const value = { contentId: createId(), generation: 1, stepId: createId(), assetId: createId(), sourceOperationId: crypto.randomUUID(), action: "undo" as const, expectedOperationId: crypto.randomUUID() };
    expect(JSON.parse(canonicalAnnotationHistoryProposal(value))).toEqual(value);
    expect(JSON.parse(canonicalAnnotationHistoryProposal({ ...value, action: "redo", sourceOperationId: value.sourceOperationId.toUpperCase() })).sourceOperationId).toBe(value.sourceOperationId);
    for (const patch of [{ before: {} }, { after: {} }, { anchor: 1 }, { expectedOperationId: "bad" }, { sourceOperationId: [value.sourceOperationId] }, { action: "save" }, { assetId: null }, { generation: 0 }])
        expect(() => canonicalAnnotationHistoryProposal({ ...value, ...patch } as never)).toThrow();
});
