import { expect, test } from "bun:test";
import { createId, canonicalAnnotationBaseline, canonicalAnnotationProposal, buildCaptureDraft, decodeDraft, DraftValidationError, type DocumentHighlight } from "./index";
import * as Y from "yjs";
const mark: DocumentHighlight = { id: createId(), type: "highlight", x: 0.125, y: 0.25, width: 0.5, height: 0.5, label: "Button" };
test("strict Highlight geometry and canonical input preserve exact coordinates/order", () => {
    const baseline = { annotations: [mark], altText: "  screenshot  ", decorative: false };
    expect(JSON.parse(canonicalAnnotationBaseline(baseline))).toEqual(baseline);
    const proposal = { contentId: createId(), generation: 1, stepId: createId(), assetId: createId(), baselineDigest: "a".repeat(64), ...baseline };
    expect(JSON.parse(canonicalAnnotationProposal(proposal))).toEqual(proposal);
    for (const bad of [{ width: 0 }, { x: -1 }, { y: NaN }, { height: Infinity }, { x: 0.9 }, { label: " " }, { label: "a".repeat(1001) }, { unknown: true }, { id: "bad" }, { type: "redaction" }])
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
test("annotation appearance survives canonical saves while rejecting unsupported values", () => {
    const box = { ...mark, type: "box" as const, color: "primary" as const, placement: "left" as const };
    const arrow = { id: createId(), type: "arrow" as const, x: 0.1, y: 0.2, endX: 0.9, endY: 0.8, label: "Target", color: "highlight" as const, placement: "top" as const };
    const baseline = { annotations: [box, arrow], altText: "Screenshot", decorative: false };
    expect(JSON.parse(canonicalAnnotationBaseline(baseline))).toEqual(baseline);
    for (const invalid of [{ ...box, color: "red" }, { ...box, placement: "auto" }, { ...box, type: "blur" }, { ...box, color: undefined }]) {
        expect(() => canonicalAnnotationBaseline({ ...baseline, annotations: [invalid] } as unknown as Parameters<typeof canonicalAnnotationBaseline>[0])).toThrow(DraftValidationError);
    }
});
test("Box geometry/schema and mixed limits reject unsupported fields, duplicate identities and invalid labels", () => {
    const box = { ...mark, type: "box" as const };
    const baseline = { annotations: [mark, { ...box, id: createId() }], altText: "Screenshot", decorative: false };
    for (const bad of [{ width: 0 }, { height: -1 }, { x: Infinity }, { y: NaN }, { x: 0.9 }, { id: "invalid" }, { label: " " }, { label: "\uD800" }, { stroke: "private" }, { type: "redaction" }])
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
test("directed Arrow endpoints preserve reverse, horizontal and vertical lines in mixed state", () => {
    const arrows = [{ id: createId(), type: "arrow" as const, x: 0.9, y: 0.8, endX: 0.1, endY: 0.2, label: "Reverse" }, { id: createId(), type: "arrow" as const, x: 0, y: 0.5, endX: 1, endY: 0.5, label: "Horizontal" }, { id: createId(), type: "arrow" as const, x: 0.5, y: 1, endX: 0.5, endY: 0, label: "Vertical" }];
    const baseline = { annotations: [mark, { ...mark, id: createId(), type: "box" as const }, ...arrows], altText: "Screenshot", decorative: false };
    expect(JSON.parse(canonicalAnnotationBaseline(baseline))).toEqual(baseline);
});
test("strict Arrow endpoints, exact keys and total mixed cap reject invalid state", () => {
    const arrow = { id: createId(), type: "arrow" as const, x: 0.1, y: 0.2, endX: 0.9, endY: 0.8, label: "Destination" };
    const baseline = { annotations: [arrow], altText: "Screenshot", decorative: false };
    for (const invalid of [{ endX: 0.1, endY: 0.2 }, { x: -0.1 }, { y: NaN }, { endX: 1.1 }, { endY: Infinity }, { endX: "0.9" }, { endY: null }, { width: 0.5 }, { height: 0.5 }, { end: null }, { type: "highlight" }, { type: "box" }, { type: "blur" }, { id: "invalid" }, { label: " " }, { label: "\uD800" }, { label: "a".repeat(1001) }, { type: "redaction" }])
        expect(() => canonicalAnnotationBaseline({ ...baseline, annotations: [{ ...arrow, ...invalid }] } as unknown as Parameters<typeof canonicalAnnotationBaseline>[0])).toThrow(DraftValidationError);
    expect(() => canonicalAnnotationBaseline({ ...baseline, annotations: [mark, { ...arrow, id: mark.id }] })).toThrow(DraftValidationError);
    const mixed = Array.from({ length: 200 }, (_, index) => index % 3 === 0 ? { ...arrow, id: createId() } : { ...mark, id: createId(), type: index % 3 === 1 ? "box" as const : "highlight" as const });
    expect(JSON.parse(canonicalAnnotationBaseline({ ...baseline, annotations: mixed })).annotations.length).toBe(200);
    expect(() => canonicalAnnotationBaseline({ ...baseline, annotations: [...mixed, { ...arrow, id: createId() }] })).toThrow(DraftValidationError);
    const doc = new Y.Doc();
    try {
        Y.applyUpdate(doc, buildCaptureDraft("document", "Guide", "", [{ assetId: createId(), width: 800, height: 600, instruction: "Click", altText: "Screenshot", sourceUrl: null, click: { x: 0.2, y: 0.2 } }]).state);
        const step = [...(doc.getMap("draft").get("blocks") as Y.Map<Y.Map<unknown>>).values()][0]!;
        (step.get("annotations") as Y.Array<unknown>).insert(0, [arrow]);
        const draft = decodeDraft(Y.encodeStateAsUpdate(doc));
        if (draft.kind !== "document")
            throw new Error("Wrong Draft kind");
        expect((draft.sections[0]!.blocks[0] as {
            annotations: unknown;
        }).annotations).toEqual([arrow]);
    }
    finally {
        doc.destroy();
    }
});
test("legacy Box baseline and rectangle proposal bytes remain exact with Arrow support", () => {
    const box = { id: "01ARZ3NDEKTSV4RRFFQ69G5FAV", type: "box" as const, x: 0.125, y: 0.25, width: 0.5, height: 0.5, label: "Button" };
    const baseline = { annotations: [box], altText: "Screenshot", decorative: false };
    const expected = '{"annotations":[{"id":"01ARZ3NDEKTSV4RRFFQ69G5FAV","type":"box","x":0.125,"y":0.25,"width":0.5,"height":0.5,"label":"Button"}],"altText":"Screenshot","decorative":false}';
    expect(canonicalAnnotationBaseline(baseline)).toBe(expected);
    const proposal = { contentId: "01ARZ3NDEKTSV4RRFFQ69G5FAW", generation: 1, stepId: "01ARZ3NDEKTSV4RRFFQ69G5FAX", assetId: "01ARZ3NDEKTSV4RRFFQ69G5FAY", baselineDigest: "a".repeat(64), ...baseline };
    expect(canonicalAnnotationProposal(proposal)).toBe('{"contentId":"01ARZ3NDEKTSV4RRFFQ69G5FAW","generation":1,"stepId":"01ARZ3NDEKTSV4RRFFQ69G5FAX","assetId":"01ARZ3NDEKTSV4RRFFQ69G5FAY","baselineDigest":"' + "a".repeat(64) + '",' + expected.slice(1));
});
test("visual Blur joins mixed annotations without altering rectangle values", () => {
    const blur = { ...mark, id: createId(), type: "blur" as const };
    const baseline = { annotations: [mark, { ...mark, id: createId(), type: "box" as const }, { id: createId(), type: "arrow" as const, x: 1, y: 0, endX: 0, endY: 1, label: "Direction" }, blur], altText: "Screenshot", decorative: false };
    expect(JSON.parse(canonicalAnnotationBaseline(baseline))).toEqual(baseline);
});
test("visual Blur rejects unsupported strength/privacy fields and obeys strict mixed rectangle limits", () => {
    const blur = { ...mark, type: "blur" as const };
    const baseline = { annotations: [blur], altText: "Screenshot", decorative: false };
    for (const invalid of [{ width: 0 }, { height: -1 }, { x: NaN }, { y: Infinity }, { x: 0.9 }, { label: " " }, { label: "\uD800" }, { id: "bad" }, { strength: 4 }, { assetId: createId() }, { original_key: "private" }, { endX: 0.1, endY: 0.2 }, { secure: true }, { redacted: true }, { source: "private" }, { type: "redaction" }])
        expect(() => canonicalAnnotationBaseline({ ...baseline, annotations: [{ ...blur, ...invalid }] } as unknown as Parameters<typeof canonicalAnnotationBaseline>[0])).toThrow(DraftValidationError);
    expect(() => canonicalAnnotationBaseline({ ...baseline, annotations: [mark, blur] })).toThrow(DraftValidationError);
    const mixed = Array.from({ length: 200 }, (_, index) => index % 4 === 0 ? { id: createId(), type: "arrow" as const, x: 0, y: 0, endX: 1, endY: 1, label: "Arrow" } : { ...mark, id: createId(), type: index % 4 === 1 ? "blur" as const : index % 4 === 2 ? "box" as const : "highlight" as const });
    expect(JSON.parse(canonicalAnnotationBaseline({ ...baseline, annotations: mixed })).annotations.length).toBe(200);
    expect(() => canonicalAnnotationBaseline({ ...baseline, annotations: [...mixed, { ...blur, id: createId() }] })).toThrow(DraftValidationError);
    expect(JSON.parse(canonicalAnnotationBaseline({ ...baseline, annotations: [{ ...blur, x: 0, y: 0, width: 1, height: 1 }] })).annotations[0]).toEqual({ ...blur, x: 0, y: 0, width: 1, height: 1 });
});
test("optional Crop baseline and explicit proposal geometry retain source coordinates", () => {
    const crop = { x: 0.2, y: 0.1, width: 0.6, height: 0.8 }, baseline = { annotations: [mark], altText: "Screenshot", decorative: false, crop };
    expect(JSON.parse(canonicalAnnotationBaseline(baseline))).toEqual(baseline);
});
test("strict Crop presence and proposal omission/null/object have distinct canonical meanings", () => {
    const baseline = { annotations: [mark], altText: "Screenshot", decorative: false }, crop = { x: 0.2, y: 0.1, width: 0.6, height: 0.8 }, proposal = { contentId: createId(), generation: 1, stepId: createId(), assetId: createId(), baselineDigest: "a".repeat(64), ...baseline };
    const omitted = canonicalAnnotationProposal(proposal), removed = canonicalAnnotationProposal({ ...proposal, crop: null }), applied = canonicalAnnotationProposal({ ...proposal, crop });
    expect(new Set([omitted, removed, applied]).size).toBe(3);
    expect(JSON.parse(omitted)).not.toHaveProperty("crop");
    expect(JSON.parse(removed).crop).toBeNull();
    expect(JSON.parse(applied).crop).toEqual(crop);
    for (const invalid of [null, undefined, { ...crop, width: 0 }, { ...crop, height: -1 }, { ...crop, x: NaN }, { ...crop, y: Infinity }, { ...crop, x: 0.9 }, { ...crop, unknown: true }, { ...crop, x: 1, width: Number.MIN_VALUE }, { ...crop, y: 1, height: Number.MIN_VALUE }, { ...crop, width: "0.6" }])
        expect(() => canonicalAnnotationBaseline({ ...baseline, crop: invalid } as unknown as Parameters<typeof canonicalAnnotationBaseline>[0])).toThrow(DraftValidationError);
    expect(() => canonicalAnnotationProposal({ ...proposal, crop: undefined })).toThrow(DraftValidationError);
    const full = { x: 0, y: 0, width: 1, height: 1 };
    expect(JSON.parse(canonicalAnnotationBaseline({ ...baseline, crop: full })).crop).toEqual(full);
    const tiny = { x: 0, y: 0, width: Number.MIN_VALUE, height: Number.MIN_VALUE };
    expect(JSON.parse(canonicalAnnotationBaseline({ ...baseline, crop: tiny })).crop).toEqual(tiny);
    const doc = new Y.Doc();
    try {
        Y.applyUpdate(doc, buildCaptureDraft("document", "Guide", "", [{ assetId: createId(), width: 800, height: 600, instruction: "Click", altText: "Screenshot", sourceUrl: null, click: { x: 0.2, y: 0.2 } }]).state);
        const step = [...(doc.getMap("draft").get("blocks") as Y.Map<Y.Map<unknown>>).values()][0]!;
        step.set("crop", crop);
        const draft = decodeDraft(Y.encodeStateAsUpdate(doc));
        if (draft.kind !== "document")
            throw new Error("Wrong Draft kind");
        expect(draft.sections[0]!.blocks[0]).toMatchObject({ crop });
        step.set("crop", null);
        expect(() => decodeDraft(Y.encodeStateAsUpdate(doc))).toThrow(DraftValidationError);
    }
    finally {
        doc.destroy();
    }
});
