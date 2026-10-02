import { expect, test } from "bun:test";
import { createId } from "./index";
import { canonicalRedactionProposal, canonicalRedactionState, type DocumentRedactionProposal } from "./document-redactions";
const body: DocumentRedactionProposal & {
    contentId: string;
} = {
    contentId: createId(), generation: 1, stepId: createId(), assetId: createId(), baselineDigest: "0".repeat(64),
    region: { x: .1, y: .2, width: .3, height: .4 }, altText: "Pixel-removed screenshot", decorative: false, confirmation: true,
};
test("redaction canonical proposal binds exact reviewed geometry, source and explicit confirmation", () => {
    expect(JSON.parse(canonicalRedactionProposal(body))).toEqual(body);
    expect(canonicalRedactionProposal(body)).not.toBe(canonicalRedactionProposal({ ...body, region: { ...body.region, width: .4 } }));
    expect(canonicalRedactionState({ assetId: body.assetId, annotations: [], altText: body.altText, decorative: false })).not.toBe(canonicalRedactionState({ assetId: createId(), annotations: [], altText: body.altText, decorative: false }));
});
test("untrusted replacements, hidden metadata, unsafe text and out-of-source redaction regions reject", () => {
    for (const change of [{ confirmation: false }, { crop: null }, { annotations: [] }, { region: { ...body.region, assetId: body.assetId } },
        { region: { x: 1, y: 0, width: Number.MIN_VALUE, height: .1 } }, { altText: "\ud800" }, { altText: " " }, { generation: 0 }])
        expect(() => canonicalRedactionProposal({ ...body, ...change } as typeof body)).toThrow();
    expect(JSON.parse(canonicalRedactionProposal({ ...body, decorative: true, altText: "" })).altText).toBe("");
});
