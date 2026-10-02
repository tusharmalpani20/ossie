import { expect, test } from "bun:test";
import {
  buildBlankDraft,
  decodeDraft,
  type DocumentDraft,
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
  expect(changes[0]!.before).toEqual(before.sections[0]!.blocks[0]!.body);
  expect(changes[0]!.after).toEqual(block.body);
});
