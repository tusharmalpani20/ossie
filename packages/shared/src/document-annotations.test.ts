import { expect, test } from "bun:test";
import { createId, canonicalAnnotationBaseline, canonicalAnnotationProposal, buildCaptureDraft, decodeDraft, DraftValidationError, type DocumentHighlight } from "./index";
import * as Y from "yjs";
const mark: DocumentHighlight = { id: createId(), type: "highlight", x: 0.125, y: 0.25, width: 0.5, height: 0.5, label: "Button" };
test("strict Highlight geometry and canonical input preserve exact coordinates/order", () => {
    const baseline = { annotations: [mark], altText: "  screenshot  ", decorative: false };
    expect(JSON.parse(canonicalAnnotationBaseline(baseline))).toEqual(baseline);
    const proposal = { contentId: createId(), generation: 1, stepId: createId(), assetId: createId(), baselineDigest: "a".repeat(64), ...baseline };
    expect(JSON.parse(canonicalAnnotationProposal(proposal))).toEqual(proposal);
    for (const bad of [{ width: 0 }, { x: -1 }, { y: NaN }, { height: Infinity }, { x: 0.9 }, { label: " " }, { label: "a".repeat(1001) }, { unknown: true }, { id: "bad" }, { type: "box" }])
        expect(() => canonicalAnnotationBaseline({ ...baseline, annotations: [{ ...mark, ...bad }] as DocumentHighlight[] })).toThrow(DraftValidationError);
    expect(() => canonicalAnnotationBaseline({ ...baseline, annotations: [mark, mark] })).toThrow(DraftValidationError);
    expect(() => canonicalAnnotationBaseline({ ...baseline, annotations: Array.from({ length: 201 }, () => ({ ...mark, id: createId() })) })).toThrow(DraftValidationError);
    expect(() => canonicalAnnotationBaseline({ ...baseline, altText: "" })).toThrow(DraftValidationError);
});
test("Decorative saved Step permits blank alt and retained Highlights round trip", () => {
    const boot = buildCaptureDraft("document", "Guide", "", [{ assetId: createId(), width: 800, height: 600, instruction: "Click", altText: "Screenshot", sourceUrl: null, click: { x: 0.2, y: 0.2 } }]);
    const doc = new Y.Doc();
    Y.applyUpdate(doc, boot.state);
    const blocks = doc.getMap("draft").get("blocks") as Y.Map<Y.Map<unknown>>;
    const step = [...blocks.values()][0]!;
    step.set("decorative", true);
    (step.get("altText") as Y.Text).delete(0, 10);
    (step.get("annotations") as Y.Array<DocumentHighlight>).insert(0, [mark]);
    const result = decodeDraft(Y.encodeStateAsUpdate(doc));
    expect(result.kind).toBe("document");
    if (result.kind === "document")
        expect(result.sections[0]!.blocks[0]).toMatchObject({ decorative: true, altText: "", annotations: [mark] });
    doc.destroy();
});
test("native alt edits obey the saved Decorative role and Unicode guards", async () => {
    const { editDraftLabel, draftLabelAllowsEmpty } = await import("./index");
    const boot = buildCaptureDraft("document", "Guide", "", [{ assetId: createId(), width: 800, height: 600, instruction: "Click", altText: "Screenshot", sourceUrl: null, click: { x: 0.2, y: 0.2 } }]);
    const doc = new Y.Doc();
    Y.applyUpdate(doc, boot.state);
    const blocks = doc.getMap("draft").get("blocks") as Y.Map<Y.Map<unknown>>, step = [...blocks.values()][0]!;
    const path = { type: "step", id: step.get("id") as string, field: "altText" } as const;
    expect(draftLabelAllowsEmpty(doc, path)).toBe(false);
    expect(() => editDraftLabel(doc, path, "", {})).toThrow(DraftValidationError);
    step.set("decorative", true);
    expect(draftLabelAllowsEmpty(doc, path)).toBe(true);
    expect(editDraftLabel(doc, path, "", {})).toBe(true);
    for (const value of ["\uD800", "\uDC00"]) {
        expect(() => canonicalAnnotationBaseline({ annotations: [], altText: value, decorative: false })).toThrow(DraftValidationError);
        expect(() => canonicalAnnotationBaseline({ annotations: [{ ...mark, label: value }], altText: "Screenshot", decorative: false })).toThrow(DraftValidationError);
    }
    step.set("decorative", false);
    expect(() => decodeDraft(Y.encodeStateAsUpdate(doc))).toThrow(DraftValidationError);
    doc.destroy();
});
