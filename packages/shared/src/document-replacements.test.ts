import { expect, test } from "bun:test";
import { createId } from "./index";
import { canonicalReplacementProposal, canonicalReplacementState, type DocumentReplacementProposal } from "./document-replacements";
const proposal: DocumentReplacementProposal & {
    contentId: string;
} = { contentId: createId(), generation: 1,
    stepId: createId(), assetId: createId(), replacementAssetId: createId(), baselineDigest: "0".repeat(64),
    altText: "A new screenshot", decorative: false, confirmation: true };
test("same screenshot cannot become a destructive replacement command", () => {
    expect(() => canonicalReplacementProposal({ ...proposal, replacementAssetId: proposal.assetId })).toThrow();
});
test("replacement canonical proposal binds destination and explicit reviewed alt/role", () => {
    expect(JSON.parse(canonicalReplacementProposal(proposal))).toEqual(proposal);
    expect(canonicalReplacementProposal(proposal)).not.toBe(canonicalReplacementProposal({ ...proposal, replacementAssetId: createId() }));
    expect(canonicalReplacementState({ assetId: proposal.replacementAssetId, annotations: [], altText: proposal.altText, decorative: false })).not.toBe(canonicalReplacementState({ assetId: proposal.assetId, annotations: [], altText: proposal.altText, decorative: false }));
});
test("hidden presentation changes, invalid scope, unsafe alt and missing confirmation reject", () => {
    for (const patch of [{ confirmation: false }, { crop: null }, { annotations: [] }, { generation: 0 }, { assetId: [proposal.assetId] },
        { altText: "\ud800" }, { altText: " " }, { decorative: "true" }])
        expect(() => canonicalReplacementProposal({ ...proposal, ...patch } as typeof proposal)).toThrow();
    expect(JSON.parse(canonicalReplacementProposal({ ...proposal, decorative: true, altText: "" })).altText).toBe("");
});
