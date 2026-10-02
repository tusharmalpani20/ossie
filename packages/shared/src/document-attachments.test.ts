import { expect, test } from "bun:test";
import { createId } from "./index";
import { canonicalAttachmentBaseline, canonicalAttachmentProposal, canonicalAttachmentState, type DocumentAttachmentProposal } from "./document-attachments";
const proposal: DocumentAttachmentProposal & {
    contentId: string;
} = { contentId: createId(), generation: 1, stepId: createId(), assetId: null, attachmentAssetId: createId(), baselineDigest: "0".repeat(64), altText: "New informative screenshot", decorative: false, confirmation: true };
test("empty-source baseline retains blank hidden alt but an attached informative image requires a description", () => {
    expect(canonicalAttachmentBaseline({ assetId: null, annotations: [], altText: "", decorative: false })).toBe('{"assetId":null,"annotations":[],"altText":"","decorative":false}');
    expect(() => canonicalAttachmentProposal({ ...proposal, altText: " " })).toThrow();
    expect(JSON.parse(canonicalAttachmentProposal({ ...proposal, altText: "", decorative: true })).altText).toBe("");
});
test("attachment proposal explicitly binds empty source and selected asset with strict scoped fields", () => {
    expect(JSON.parse(canonicalAttachmentProposal(proposal))).toEqual(proposal);
    for (const patch of [{ assetId: createId() }, { attachmentAssetId: null }, { attachmentAssetId: [proposal.attachmentAssetId] }, { confirmation: false }, { crop: null }, { altText: "\ud800" }, { decorative: "true" }])
        expect(() => canonicalAttachmentProposal({ ...proposal, ...patch } as never)).toThrow();
    expect(canonicalAttachmentState({ assetId: proposal.attachmentAssetId, annotations: [], altText: proposal.altText, decorative: false })).toContain(proposal.attachmentAssetId);
});
