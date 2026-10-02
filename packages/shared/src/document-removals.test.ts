import { expect, test } from "bun:test";
import { createId } from "./index";
import { canonicalRemovalProposal, canonicalRemovalState } from "./document-removals";
test("removal proposal binds exact source and explicit confirmation without hidden edits", () => {
    const proposal = { contentId: createId(), generation: 1, stepId: createId(), assetId: createId(), baselineDigest: "0".repeat(64), confirmation: true as const };
    expect(JSON.parse(canonicalRemovalProposal(proposal))).toEqual(proposal);
    for (const patch of [{ assetId: null }, { assetId: [proposal.assetId] }, { confirmation: false }, { altText: "Overwrite" }, { generation: 0 }, { baselineDigest: "invalid" }])
        expect(() => canonicalRemovalProposal({ ...proposal, ...patch } as never)).toThrow();
});
test("result digest input binds absence, cleared presentation and retained valid alt", () => {
    expect(canonicalRemovalState({ assetId: null, annotations: [], altText: "Old image", decorative: false })).toBe('{"assetId":null,"annotations":[],"altText":"Old image","decorative":false}');
    expect(canonicalRemovalState({ assetId: null, annotations: [], altText: "", decorative: false })).toContain('"altText":""');
    for (const patch of [{ assetId: createId() }, { crop: null }, { decorative: true }, { annotations: [{}] }, { altText: "\ud800" }])
        expect(() => canonicalRemovalState({ assetId: null, annotations: [], altText: "", decorative: false, ...patch } as never)).toThrow();
});
