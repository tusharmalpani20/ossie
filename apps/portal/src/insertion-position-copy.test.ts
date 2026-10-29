import { expect, test } from "bun:test";
import { demoCardPositionLabels, demoCapturePosition, documentStepProposal } from "./insertion-position-copy";

const items = [{ id: "a", title: "Open settings" }, { id: "b", title: "保存 🐙" }];
const section = { title: "Workflow", blocks: items };
const chapter = { title: "Workflow", screens: items };
const blockGap = (previousBlockId: string | null, nextBlockId: string | null) => ({ sectionId: "section", previousBlockId, nextBlockId });
const screenGap = (previousScreenId: string | null, nextScreenId: string | null) => ({ chapterId: "chapter", previousScreenId, nextScreenId });

test("an empty reviewed Section proposes the named first Step once", () => {
  expect(documentStepProposal("", { title: "Workflow", blocks: [] }, blockGap(null, null)))
    .toBe("Proposed Step “New Step” in “Workflow”, as the first Step.");
  expect(documentStepProposal("  保存 🐙  ", { title: "設定", blocks: [] }, blockGap(null, null)))
    .toBe("Proposed Step “保存 🐙” in “設定”, as the first Step.");
});

test("populated Document start, middle and end keep the reviewed neighbor names", () => {
  expect(documentStepProposal("New", section, blockGap(null, "a")))
    .toBe("Proposed Step “New” in “Workflow”, at the start and before “Open settings”.");
  expect(documentStepProposal("New", section, blockGap("a", "b")))
    .toBe("Proposed Step “New” in “Workflow”, after “Open settings” and before “保存 🐙”.");
  expect(documentStepProposal("New", section, blockGap("b", null)))
    .toBe("Proposed Step “New” in “Workflow”, after “保存 🐙”, at the end.");
});

test("empty Demo capture position names one first Screen; recording copy remains a separate owner", () => {
  expect(demoCapturePosition({ title: "設定 🐙", screens: [] }, screenGap(null, null)))
    .toBe("設定 🐙 · as the first Screen.");
});

test("populated Demo capture start, middle and end retain exact neighboring Screens", () => {
  expect(demoCapturePosition(chapter, screenGap(null, "a"))).toBe("Workflow · at the start, before Open settings.");
  expect(demoCapturePosition(chapter, screenGap("a", "b"))).toBe("Workflow · after Open settings, before 保存 🐙.");
  expect(demoCapturePosition(chapter, screenGap("b", null))).toBe("Workflow · after 保存 🐙, at the end.");
});

test("empty card review replaces two boundary labels with exactly one first-Screen label", () => {
  expect(demoCardPositionLabels({ title: "Workflow", screens: [] }, screenGap(null, null)))
    .toEqual(["First Screen in this Chapter"]);
});

test("populated card review retains start, middle and end distinctions", () => {
  expect(demoCardPositionLabels(chapter, screenGap(null, "a"))).toEqual(["At the start of the Chapter", "Before “Open settings”"]);
  expect(demoCardPositionLabels(chapter, screenGap("a", "b"))).toEqual(["After “Open settings”", "Before “保存 🐙”"]);
  expect(demoCardPositionLabels(chapter, screenGap("b", null))).toEqual(["After “保存 🐙”", "At the end of the Chapter"]);
});

test("missing snapshots or nonempty/stale gaps never claim an empty first position", () => {
  expect(documentStepProposal("New", null, blockGap(null, null))).not.toContain("as the first Step");
  expect(documentStepProposal("New", section, blockGap(null, null))).not.toContain("as the first Step");
  expect(documentStepProposal("New", { title: "Workflow", blocks: [] }, blockGap("a", null))).not.toContain("as the first Step");
  expect(demoCapturePosition(chapter, screenGap(null, null))).not.toContain("as the first Screen");
  expect(demoCardPositionLabels(undefined, screenGap(null, null))).not.toContain("First Screen in this Chapter");
  expect(demoCardPositionLabels({ title: "Workflow", screens: [] }, null)).not.toContain("First Screen in this Chapter");
});
