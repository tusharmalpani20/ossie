import { expect, test } from "bun:test";
import { createId, canonicalAnnotationBaseline, canonicalAnnotationProposal, buildCaptureDraft, decodeDraft, DraftValidationError, type DocumentHighlight } from "./index";
import * as Y from "yjs";
const mark: DocumentHighlight = { id: createId(), type: "highlight", x: 0.125, y: 0.25, width: 0.5, height: 0.5, label: "Button" };
test("strict Highlight geometry and canonical input preserve exact coordinates/order", () => {
    const baseline = { annotations: [mark], altText: "  screenshot  ", decorative: false };
    expect(JSON.parse(canonicalAnnotationBaseline(baseline))).toEqual(baseline);
    const proposal = { contentId: createId(), generation: 1, stepId: createId(), assetId: createId(), baselineDigest: "a".repeat(64), ...baseline };
    expect(JSON.parse(canonicalAnnotationProposal(proposal))).toEqual(proposal);
    for (const bad of [{ width: 0 }, { x: -1 }, { y: NaN }, { height: Infinity }, { x: 0.9 }, { label: " " }, { label: "a".repeat(1001) }, { unknown: true }, { id: "bad" }, { type: "arrow" }])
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
test("mixed Highlights and Boxes retain kind and exact legacy Highlight canonical bytes", () => {
    const legacy = { id: "01ARZ3NDEKTSV4RRFFQ69G5FAV", type: "highlight", x: 0.125, y: 0.25, width: 0.5, height: 0.5, label: "Button" } as const;
    const expected = '{"annotations":[{"id":"01ARZ3NDEKTSV4RRFFQ69G5FAV","type":"highlight","x":0.125,"y":0.25,"width":0.5,"height":0.5,"label":"Button"}],"altText":"Screenshot","decorative":false}';
    expect(canonicalAnnotationBaseline({ annotations: [legacy], altText: "Screenshot", decorative: false })).toBe(expected);
    const box = { ...legacy, id: createId(), type: "box" as const };
    const mixed = { annotations: [legacy, box], altText: "Screenshot", decorative: false };
    expect(JSON.parse(canonicalAnnotationBaseline(mixed))).toEqual(mixed);
});
test("Box geometry/schema and mixed limits reject unsupported fields, duplicate identities and invalid labels", () => {
    const box = { ...mark, type: "box" as const };
    const baseline = { annotations: [mark, { ...box, id: createId() }], altText: "Screenshot", decorative: false };
    for (const bad of [{ width: 0 }, { height: -1 }, { x: Infinity }, { y: NaN }, { x: 0.9 }, { id: "invalid" }, { label: " " }, { label: "\uD800" }, { stroke: "private" }, { type: "arrow" }])
        expect(() => canonicalAnnotationBaseline({ ...baseline, annotations: [{ ...box, ...bad }] } as unknown as Parameters<typeof canonicalAnnotationBaseline>[0])).toThrow(DraftValidationError);
    expect(() => canonicalAnnotationBaseline({ ...baseline, annotations: [mark, box] })).toThrow(DraftValidationError);
    const marks = Array.from({ length: 200 }, (_, index) => ({ ...mark, id: createId(), type: index % 2 ? "box" as const : "highlight" as const }));
    expect(JSON.parse(canonicalAnnotationBaseline({ ...baseline, annotations: marks })).annotations.length).toBe(200);
    expect(() => canonicalAnnotationBaseline({ ...baseline, annotations: [...marks, { ...box, id: createId() }] })).toThrow(DraftValidationError);
    const boot = buildCaptureDraft("document", "Guide", "", [{ assetId: createId(), width: 800, height: 600, instruction: "Click", altText: "Screenshot", sourceUrl: null, click: { x: 0.2, y: 0.2 } }]);
    const doc = new Y.Doc();
    try {
        Y.applyUpdate(doc, boot.state);
        const step = [...(doc.getMap("draft").get("blocks") as Y.Map<Y.Map<unknown>>).values()][0]!;
        (step.get("annotations") as Y.Array<unknown>).insert(0, baseline.annotations);
        const draft = decodeDraft(Y.encodeStateAsUpdate(doc));
        if (draft.kind !== "document")
            throw new Error("Wrong Draft kind");
        expect((draft.sections[0]!.blocks[0] as {
            annotations: unknown;
        }).annotations).toEqual(baseline.annotations);
    }
    finally {
        doc.destroy();
    }
});
