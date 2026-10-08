import { expect, test } from "bun:test";
import { createId } from "./index";
import { createHash } from "node:crypto";
import { canonicalAttachmentBaseline, canonicalAttachmentProposal, canonicalAttachmentState, type DocumentAttachmentProposal } from "./document-attachments";
const proposal: DocumentAttachmentProposal & {
    contentId: string;
} = { contentId: createId(), generation: 1, stepId: createId(), assetId: null, attachmentAssetId: createId(), baselineDigest: "0".repeat(64), altText: "New informative screenshot", decorative: false, confirmation: true };
test("empty-source baseline retains blank hidden alt but an attached informative image requires a description", () => {
    expect(canonicalAttachmentBaseline({ assetId: null, annotations: [], altText: "", decorative: false })).toBe('{"assetId":null,"annotations":[],"altText":"","decorative":false}');
    expect(() => canonicalAttachmentProposal({ ...proposal, altText: " " })).toThrow();
    expect(JSON.parse(canonicalAttachmentProposal({ ...proposal, altText: "", decorative: true })).altText).toBe("");
});
const legacyProposal = { contentId: "01ARZ3NDEKTSV4RRFFQ69G5FAV", generation: 7,
    stepId: "01ARZ3NDEKTSV4RRFFQ69G5FAW", assetId: null, attachmentAssetId: "01ARZ3NDEKTSV4RRFFQ69G5FAX",
    baselineDigest: "a".repeat(64), altText: "Article heading and reference list", decorative: false, confirmation: true } satisfies DocumentAttachmentProposal & { contentId: string };
const legacyBytes = '{"contentId":"01ARZ3NDEKTSV4RRFFQ69G5FAV","generation":7,"stepId":"01ARZ3NDEKTSV4RRFFQ69G5FAW","assetId":null,"attachmentAssetId":"01ARZ3NDEKTSV4RRFFQ69G5FAX","baselineDigest":"aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa","altText":"Article heading and reference list","decorative":false,"confirmation":true}';
const digest = (value: string) => createHash("sha256").update(value).digest("hex");
test("ordinary Library attachment keeps pre-capture canonical bytes and recoverable receipt digest", () => {
    const bytes = canonicalAttachmentProposal(legacyProposal);
    expect(bytes).toBe(legacyBytes);
    expect(digest(bytes)).toBe("324764cac057b265342bdb744af45a6450b058f9ada2b99c68dcbbedab4e50a6");
});
test("capture attachment appends the exact operation UUID and binds it into receipt identity", () => {
    const captureOperationId = "ABCD1234-5678-90ab-cdef-1234567890AB";
    const input = { captureOperationId, ...legacyProposal };
    const bytes = canonicalAttachmentProposal(input);
    expect(bytes).toBe(legacyBytes.slice(0, -1) + ',"captureOperationId":"' + captureOperationId + '"}');
    expect(JSON.parse(bytes).captureOperationId).toBe(captureOperationId);
    expect(digest(bytes)).not.toBe(digest(legacyBytes));
    expect(canonicalAttachmentProposal({ ...input, captureOperationId: "abcd1234-5678-90ab-cdef-1234567890ac" })).not.toBe(bytes);
    expect(input).toEqual({ captureOperationId, ...legacyProposal });
});
test("present capture reference rejects undefined, null, malformed UUIDs and unrelated fields", () => {
    for (const captureOperationId of [undefined, null, "", " abcd1234-5678-90ab-cdef-1234567890ab", "abcd1234-5678-90ab-cdef-1234567890ab ",
        "abcd1234-5678-90ab-cdef-1234567890ag", legacyProposal.stepId, ["abcd1234-5678-90ab-cdef-1234567890ab"]])
        expect(() => canonicalAttachmentProposal({ ...legacyProposal, captureOperationId } as never)).toThrow();
    expect(() => canonicalAttachmentProposal({ ...legacyProposal, captureOperationId: "abcd1234-5678-90ab-cdef-1234567890ab", captureSessionId: createId() } as never)).toThrow();
    let reads = 0;
    const accessor = { ...legacyProposal, get captureOperationId() { reads++; return "abcd1234-5678-90ab-cdef-1234567890ab"; } };
    expect(() => canonicalAttachmentProposal(accessor)).toThrow();
    expect(reads).toBe(0);
    expect(() => canonicalAttachmentProposal(Object.assign(Object.create({ captureOperationId: "abcd1234-5678-90ab-cdef-1234567890ab" }), legacyProposal))).toThrow();
    expect(() => canonicalAttachmentProposal({ ...legacyProposal, [Symbol("extra")]: true })).toThrow();
});
test("attachment proposal explicitly binds empty source and selected asset with strict scoped fields", () => {
    expect(JSON.parse(canonicalAttachmentProposal(proposal))).toEqual(proposal);
    for (const patch of [{ assetId: createId() }, { attachmentAssetId: null }, { attachmentAssetId: [proposal.attachmentAssetId] }, { confirmation: false }, { crop: null }, { altText: "\ud800" }, { decorative: "true" }])
        expect(() => canonicalAttachmentProposal({ ...proposal, ...patch } as never)).toThrow();
    expect(canonicalAttachmentState({ assetId: proposal.attachmentAssetId, annotations: [], altText: proposal.altText, decorative: false })).toContain(proposal.attachmentAssetId);
});
