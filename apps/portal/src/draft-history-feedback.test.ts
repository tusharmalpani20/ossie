import { expect, test } from "bun:test";
import { buildBlankDraft, decodeDraft, initialDocumentStep, createId } from "@ossie/shared";
import type { SessionHistoryEntry } from "./draft-session-history-types";
import { confirmedDeletionFeedback } from "./draft-history-feedback";

const id = createId();
const document = decodeDraft(buildBlankDraft("document", "Guide", "").state);
const demo = decodeDraft(buildBlankDraft("demo", "Tour", "").state);
// These cases select only lifecycle identity and original action. Receipt
// admission is exercised through DraftSessionHistory/controller tests.
const cases = [
  ["step", "step", "stepId", "Step", "document"],
  ["text", "text", "blockId", "Text", "document"],
  ["header", "header", "headerId", "Header", "document"],
  ["divider", "divider", "dividerId", "Divider", "document"],
  ["gif", "gif", "gifId", "GIF", "document"],
  ["callout", "callout", "blockId", "Tip", "document"],
  ["sectionLifecycle", "section", "sectionId", "Section", "document"],
  ["demoChapter", "chapter", "chapterId", "Chapter", "demo"],
  ["demoScreen", "screen", "screenId", "Screen", "demo"],
  ["demoGuide", "guide", "guideId", "Guide", "demo"],
  ["demoCta", "cta", "ctaId", "CTA", "demo"],
  ["demoHighlight", "highlight", "highlightId", "Highlight", "demo"],
  ["demoTextNote", "note", "noteId", "Text note", "demo"],
] as const;

for (const [type, key, idKey, label, kind] of cases) {
  test(`${label} deletion feedback requires a completed deletion and matching current visibility`, () => {
    const entry = { type, [key]: { [idKey]: id, action: "delete", calloutType: "tip" } } as unknown as SessionHistoryEntry;
    const absent = structuredClone(kind === "document" ? document : demo);
    const present = structuredClone(absent);
    if (present.kind === "document") {
      if (type === "sectionLifecycle") present.sections[0]!.id = id;
      else present.sections[0]!.blocks.push(initialDocumentStep(id, "Restored Step"));
    } else if (type === "demoChapter") present.chapters[0]!.id = id;
    else {
      const screen = { id, title: "Screen", assetId: createId(), altText: "Screen", overlays: [{ id, type: "guide", title: "Guide", body: {type: "doc", content: []}, point: {x: 0.5, y: 0.5}, destination: {type: "next"}}] };
      present.chapters[0]!.screens.push(screen as unknown as typeof present.chapters[0]["screens"][number]);
    }
    expect(confirmedDeletionFeedback(entry, "undo", present)).toBe(`${label} restored.`);
    expect(confirmedDeletionFeedback(entry, "redo", absent)).toBe(`${label} deleted. Your Undo can restore it.`);
    expect(confirmedDeletionFeedback(entry, "undo", absent)).toBeUndefined();
    expect(confirmedDeletionFeedback(entry, "redo", present)).toBeUndefined();
    expect(confirmedDeletionFeedback(entry, "undo", kind === "document" ? demo : document)).toBeUndefined();
    for (const action of ["create", "duplicate", "remove", "restore"]) {
      const otherAction = { type, [key]: { [idKey]: id, action } } as unknown as SessionHistoryEntry;
      expect(confirmedDeletionFeedback(otherAction, "undo", present)).toBeUndefined();
    }
  });
}

test("no-op, pending, failed and native history cannot claim a confirmed restoration", () => {
  expect(confirmedDeletionFeedback(undefined, "undo", document)).toBeUndefined();
  expect(confirmedDeletionFeedback({ type: "native" } as unknown as SessionHistoryEntry, "undo", document)).toBeUndefined();
});
