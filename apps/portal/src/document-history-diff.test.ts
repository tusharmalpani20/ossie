import { expect, test } from "bun:test";
import {
  buildBlankDraft,
  decodeDraft,
  type DocumentDraft,
  type DraftBody,
} from "@ossie/shared";
import { documentHistoryChanges } from "./document-history-diff";
function fixture(): DocumentDraft {
  const value = decodeDraft(
    buildBlankDraft("document", "Guide", "Summary").state,
  );
  if (value.kind !== "document") throw new Error();
  return value;
}
test("creation and metadata changes show independently known readable before/after values", () => {
  const original = fixture();
  expect(documentHistoryChanges(null, original)).toContainEqual({
    label: "Document title",
    kind: "text",
    before: null,
    after: "Guide",
  });
  const after = structuredClone(original);
  after.summary = "New summary";
  expect(documentHistoryChanges(original, after)).toEqual([
    {
      label: "Document summary",
      kind: "text",
      before: "Summary",
      after: "New summary",
    },
  ]);
});
test("Section and block positions use saved names while unchanged peer prose is excluded", () => {
  const before = fixture();
  const first = before.sections[0]!;
  first.blocks = [
    {
      id: "text-a",
      type: "text",
      body: {
        type: "doc",
        content: [
          {
            type: "paragraph",
            content: [{ type: "text", text: "Unchanged peer prose" }],
          },
        ],
      },
    },
    {
      id: "text-b",
      type: "text",
      body: { type: "doc", content: [{ type: "paragraph", content: [] }] },
    },
  ];
  before.sections.push({ id: "review", title: "Review", blocks: [] });
  const after = structuredClone(before);
  after.sections.reverse();
  after.sections[1]!.blocks.reverse();
  const changes = documentHistoryChanges(before, after);
  expect(changes.find((change) => change.label === "Section order")).toEqual({
    label: "Section order",
    kind: "text",
    before: "1. Workflow\n2. Review",
    after: "1. Review\n2. Workflow",
  });
  expect(changes.some((change) => change.kind === "body")).toBe(false);
  expect(
    changes.some(
      (change) =>
        change.kind === "text" &&
        String(change.after).includes("Workflow · position 2"),
    ),
  ).toBe(true);
  expect(
    changes.every((change) => !String(change.after).includes("text-a")),
  ).toBe(true);
});
test("formatting-only bodies remain rich before/after values rather than identical plain text", () => {
  const before = fixture();
  before.sections[0]!.blocks = [
    {
      id: "text",
      type: "text",
      body: {
        type: "doc",
        content: [
          { type: "paragraph", content: [{ type: "text", text: "Important" }] },
        ],
      },
    },
  ];
  const after = structuredClone(before);
  const block = after.sections[0]!.blocks[0]!;
  const oldBlock = before.sections[0]!.blocks[0]!;
  if (block.type !== "text" || oldBlock.type !== "text") throw new Error("Expected Text body fixtures");
  block.body = {
    type: "doc",
    content: [
      {
        type: "paragraph",
        content: [
          { type: "text", text: "Important", marks: [{ type: "bold" }] },
        ],
      },
    ],
  };
  const changes = documentHistoryChanges(before, after);
  expect(changes.length).toBe(1);
  expect(changes[0]!.kind).toBe("body");
  expect(changes[0]!.before).toEqual(oldBlock.body);
  expect(changes[0]!.after).toEqual(block.body);
});
test("saved Highlights and explicit Decorative role produce readable changes without private IDs", () => {
  const before = fixture();
  before.sections[0]!.blocks = [
    {
      id: "private-step-id",
      type: "step",
      title: "Find References",
      body: { type: "doc", content: [{ type: "paragraph", content: [] }] },
      sourceUrl: null,
      assetId: "private-asset-id",
      altText: "References entry",
      annotations: [],
    },
  ];
  const after = structuredClone(before);
  const step = after.sections[0]!.blocks[0]!;
  if (step.type !== "step") throw new Error();
  step.annotations = [
    {
      id: "private-mark-id",
      type: "highlight",
      label: "References entry",
      x: 0.1,
      y: 0.2,
      width: 0.25,
      height: 0.1,
    },
  ];
  step.decorative = true;
  expect(documentHistoryChanges(before, after)).toEqual([
    {
      label: "Step 1: Find References · screenshot role",
      kind: "text",
      before: "Informative",
      after: "Decorative",
    },
    {
      label: "Step 1: Find References · annotations",
      kind: "text",
      before: "No annotations",
      after:
        "1. Highlight “References entry” · left 10%, top 20%, width 25%, height 10%",
    },
  ]);
  const moved = structuredClone(after);
  const movedStep = moved.sections[0]!.blocks[0]!;
  if (movedStep.type !== "step") throw new Error();
  movedStep.annotations[0]!.x = 0.15;
  const changes = documentHistoryChanges(after, moved);
  expect(changes).toHaveLength(1);
  expect(changes[0]!.before).toContain("left 10%");
  expect(changes[0]!.after).toContain("left 15%");
  expect(JSON.stringify(changes)).not.toContain("private-");
  movedStep.annotations = [];
  expect(documentHistoryChanges(moved, after)[0]!.before).toBe("No annotations");
});
test("a Box in mixed saved marks is named by its actual type and kind-only edits are visible", () => {
  const before = fixture();
  before.sections[0]!.blocks = [{
    id: "private-step", type: "step", title: "Review controls",
    body: { type: "doc", content: [{ type: "paragraph", content: [] }] },
    sourceUrl: null, assetId: "private-asset", altText: "Controls",
    annotations: [{ id: "private-mark", type: "highlight", label: "Search control", x: .1, y: .2, width: .25, height: .1 }],
  }];
  const after = structuredClone(before);
  const step = after.sections[0]!.blocks[0]!;
  if (step.type !== "step") throw new Error();
  const mark = step.annotations[0]!;
  if (mark.type !== "highlight") throw new Error();
  step.annotations[0] = { ...mark, type: "box" };
  const changes = documentHistoryChanges(before, after);
  expect(changes).toEqual([{
    label: "Step 1: Review controls · annotations", kind: "text",
    before: "1. Highlight “Search control” · left 10%, top 20%, width 25%, height 10%",
    after: "1. Box “Search control” · left 10%, top 20%, width 25%, height 10%",
  }]);
  expect(JSON.stringify(changes)).not.toContain("private-");
});
test("a saved reverse Arrow comparison names its start and end without a fabricated rectangle", () => {
  const before = fixture();
  before.sections[0]!.blocks = [{
    id: "private-step", type: "step", title: "Point to controls",
    body: { type: "doc", content: [{ type: "paragraph", content: [] }] },
    sourceUrl: null, assetId: "private-asset", altText: "Controls", annotations: [],
  }];
  const after = structuredClone(before);
  const step = after.sections[0]!.blocks[0]!;
  if (step.type !== "step") throw new Error();
  step.annotations = [{
    id: "private-arrow", type: "arrow", x: .75, y: .8, endX: .25, endY: .2,
    label: "Point to control",
  }];
  expect(documentHistoryChanges(before, after)).toEqual([{
    label: "Step 1: Point to controls · annotations", kind: "text",
    before: "No annotations",
    after: "1. Arrow “Point to control” · start left 75%, top 80%; end left 25%, top 20%",
  }]);
});
test("visual Blur history names the presentation mark rather than a Box", () => {
  const before = fixture();
  before.sections[0]!.blocks = [{
    id: "private-step", type: "step", title: "Review screenshot",
    body: { type: "doc", content: [{ type: "paragraph", content: [] }] },
    sourceUrl: null, assetId: "private-asset", altText: "Controls", annotations: [],
  }];
  const after = structuredClone(before);
  const step = after.sections[0]!.blocks[0]!;
  if (step.type !== "step") throw new Error();
  step.annotations = [{
    id: "private-blur", type: "blur", x: .1, y: .2, width: .3, height: .4,
    label: "Visually obscure the disposable entry",
  }];
  expect(documentHistoryChanges(before, after)).toEqual([{
    label: "Step 1: Review screenshot · annotations", kind: "text",
    before: "No annotations",
    after: "1. Blur “Visually obscure the disposable entry” · left 10%, top 20%, width 30%, height 40%",
  }]);
});
test("Crop-only history shows the visible viewport and removal without changing mark coordinates", () => {
  const before = fixture();
  before.sections[0]!.blocks = [{
    id: "private-step", type: "step", title: "Review screenshot",
    body: { type: "doc", content: [{ type: "paragraph", content: [] }] },
    sourceUrl: null, assetId: "private-asset", altText: "Controls",
    annotations: [{ id: "private-mark", type: "highlight", x: .2, y: .3, width: .1, height: .1, label: "Control" }],
  }];
  const after = structuredClone(before);
  const step = after.sections[0]!.blocks[0]!;
  if (step.type !== "step") throw new Error();
  step.crop = { x: .1, y: .2, width: .5, height: .25 };
  expect(documentHistoryChanges(before, after)).toEqual([{
    label: "Step 1: Review screenshot · screenshot crop", kind: "text",
    before: "Full screenshot",
    after: "left 10%, top 20%, width 50%, height 25%",
  }]);
  expect(documentHistoryChanges(after, before)[0]).toMatchObject({
    before: "left 10%, top 20%, width 50%, height 25%", after: "Full screenshot",
  });
});

test("removed screenshot comparison names absence rather than an informative full image", () => {
  const before = fixture();
  before.sections[0]!.blocks = [{
    id: "private-step", type: "step", title: "Keep instructions",
    body: { type: "doc", content: [{ type: "paragraph", content: [] }] },
    sourceUrl: null, assetId: "private-asset", altText: "Retained description",
    annotations: [], crop: { x: .1, y: .2, width: .5, height: .5 },
  }];
  const after = structuredClone(before);
  const step = after.sections[0]!.blocks[0]!;
  if (step.type !== "step") throw new Error("Expected Step fixture");
  step.assetId = null;
  step.annotations = [];
  delete step.crop;
  delete step.decorative;
  const changes = documentHistoryChanges(before, after);
  expect(changes.find(change => change.label.endsWith("screenshot role"))?.after).toBe("No screenshot");
  expect(changes.find(change => change.label.endsWith("screenshot"))?.after).toBe("No screenshot");
  expect(changes.find(change => change.label.endsWith("screenshot crop"))?.after).toBe("No screenshot");
});


test("saved callout positions and rich body changes name their fixed kinds without renumbering Steps", () => {
  const before = fixture();
  const empty: DraftBody = { type: "doc", content: [{ type: "paragraph", content: [] }] };
  before.sections[0]!.blocks = [
    { id: "private-step", type: "step", title: "Check sources", body: empty, sourceUrl: null, assetId: null, altText: "", annotations: [] },
    { id: "private-tip", type: "tip", body: empty },
    { id: "private-alert", type: "alert", body: empty },
  ];
  const after = structuredClone(before);
  const tip = after.sections[0]!.blocks[1]!;
  if (tip.type !== "tip") throw new Error("Expected Tip fixture");
  tip.body = { type: "doc", content: [{ type: "paragraph", content: [{ type: "text", text: "Compare original sources", marks: [{ type: "bold" }] }] }] };
  after.sections[0]!.blocks.reverse();
  const changes = documentHistoryChanges(before, after);
  expect(changes).toContainEqual({ label: "Tip block 2 · body", kind: "body", before: empty, after: tip.body });
  expect(changes).toContainEqual({ label: "Alert block 3 · position", kind: "text", before: "Workflow · position 3", after: "Workflow · position 1" });
  expect(changes).toContainEqual({ label: "Step 1: Check sources · position", kind: "text", before: "Workflow · position 1", after: "Workflow · position 3" });
  expect(changes.every(change => !change.label.includes("Text block") && !JSON.stringify(change).includes("private-"))).toBe(true);
});

test("Header text and position comparisons remain title-only and do not renumber Steps", () => {
  const before = fixture();
  const empty: DraftBody = { type: "doc", content: [{ type: "paragraph", content: [] }] };
  before.sections[0]!.blocks = [
    { id: "private-step", type: "step", title: "Check sources", body: empty, sourceUrl: null, assetId: null, altText: "", annotations: [] },
    { id: "private-header", type: "header", title: "Original references" },
    { id: "private-tip", type: "tip", body: empty },
  ];
  const after = structuredClone(before);
  const editedHeader = after.sections[0]!.blocks[1]!;
  if (editedHeader.type !== "header") throw new Error("Expected Header fixture");
  editedHeader.title = "Reviewed references";
  const [step, header, tip] = after.sections[0]!.blocks;
  after.sections[0]!.blocks = [header!, tip!, step!];
  const changes = documentHistoryChanges(before, after);
  expect(changes).toContainEqual({ label: "Header: Original references · text", kind: "text", before: "Original references", after: "Reviewed references" });
  expect(changes).toContainEqual({ label: "Header: Original references · position", kind: "text", before: "Workflow · position 2", after: "Workflow · position 1" });
  expect(changes).toContainEqual({ label: "Step 1: Check sources · position", kind: "text", before: "Workflow · position 1", after: "Workflow · position 3" });
  expect(changes.every(change => !change.label.includes("Text block") && !JSON.stringify(change).includes("private-"))).toBe(true);
  expect(changes.filter(change => change.kind === "body")).toEqual([]);
  const without = structuredClone(after);without.sections[0]!.blocks = without.sections[0]!.blocks.filter(block => block.id !== "private-header");
  const removed = documentHistoryChanges(after, without);
  expect(removed).toContainEqual({ label: "Block removed", kind: "text", before: "Header: Reviewed references · Workflow", after: null });
  expect(removed.filter(change => change.kind === "body")).toEqual([]);
 });

test("Divider comparison names insertion and moves without invented title or body", () => {
  const before = fixture(), after = structuredClone(before);
  after.sections[0]!.blocks.push({ id: "divider-a", type: "divider" });
  expect(documentHistoryChanges(before, after)).toEqual([
    { label: "Block added", kind: "text", before: null, after: "Divider block 1 · Workflow" },
  ]);
  const moved = structuredClone(after);
  moved.sections.push({ id: "review", title: "Review", blocks: [moved.sections[0]!.blocks.pop()!] });
  const changes = documentHistoryChanges(after, moved);
  expect(changes).toContainEqual({ label: "Divider block 1 · position", kind: "text", before: "Workflow · position 1", after: "Review · position 1" });
  expect(changes.some(change => change.kind === "body" || change.label.endsWith(" · text") || change.label.endsWith(" · title"))).toBe(false);
  expect(documentHistoryChanges(after, before)).toEqual([
    { label: "Block removed", kind: "text", before: "Divider block 1 · Workflow", after: null },
  ]);
});

test("GIF comparison describes protected image, description and role without a title or body", () => {
  const before = fixture(), after = structuredClone(before);
  // This future-kind fixture exercises the comparison boundary before schema support lands.
  after.sections[0]!.blocks = [{ id: "private-gif", type: "gif", assetId: "private-asset", altText: "References panel opens" }] as unknown as DocumentDraft["sections"][number]["blocks"];
  expect(documentHistoryChanges(before, after)).toEqual([
    { label: "Block added", kind: "text", before: null, after: "GIF block 1 · Workflow" },
    { label: "GIF block 1 · image description", kind: "text", before: null, after: "References panel opens" },
    { label: "GIF block 1 · image role", kind: "text", before: null, after: "Informative" },
    { label: "GIF block 1 · image", kind: "text", before: null, after: "Saved GIF at this point" },
  ]);
  const moved = structuredClone(after);
  moved.sections.push({ id: "review", title: "Review", blocks: [moved.sections[0]!.blocks.pop()!] });
  expect(documentHistoryChanges(after, moved)).toContainEqual({ label: "GIF block 1 · position", kind: "text", before: "Workflow · position 1", after: "Review · position 1" });
  const removed = documentHistoryChanges(after, before);
  expect(removed).toContainEqual({ label: "Block removed", kind: "text", before: "GIF block 1 · Workflow", after: null });
  expect(removed.some(change => change.kind === "body" || change.label.endsWith(" · title") || JSON.stringify(change).includes("private-"))).toBe(false);
});
