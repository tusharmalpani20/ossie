import { expect, test } from "bun:test";
import type { DemoChapter, DemoDraft } from "@ossie/shared";
import { demoChapterDeletionSelection } from "./demo-chapter-deletion-selection";

const removed: DemoChapter = { id: "create", title: "Create", screens: [{ id: "workspace", title: "Workspace", assetId: "asset", altText: "Workspace", width: 640, height: 360, fit: "contain", overlays: [{ id: "guide", type: "guide", title: "Open", body: "", accessibleText: "Open workspace", point: { x: .2, y: .4 }, trigger: "click", enabled: true, destination: { type: "next" } }] }] };
const draft = (...ids: string[]): DemoDraft => ({ schemaVersion: 1, kind: "demo", title: "Demo", summary: "", cover: null, chapters: ids.map(id => ({ id, title: id, screens: [] })) });
const gap = { previousChapterId: "welcome", nextChapterId: "explore" };

test("deletion selects the next current Chapter for its Chapter, Screen or Guide selection", () => {
  for (const selected of ["create", "workspace", "guide"])
    expect(demoChapterDeletionSelection(draft("welcome", "explore"), removed, gap, selected)).toBe("explore");
  expect(demoChapterDeletionSelection(draft("welcome", "peer-added", "explore"), removed, gap, "guide")).toBe("peer-added");
});
test("delayed confirmation preserves independently changed selection", () => {
  for (const selected of ["welcome", "unrelated-guide", "draft"])
    expect(demoChapterDeletionSelection(draft("welcome", "explore"), removed, gap, selected)).toBe(selected);
});
test("last Chapter deletion selects the surviving previous Chapter", () => {
  expect(demoChapterDeletionSelection(draft("welcome"), removed, { ...gap, nextChapterId: null }, "workspace")).toBe("welcome");
});
test("a newer restoration preserves the selected retained unit", () => {
  expect(demoChapterDeletionSelection({ ...draft("welcome", "explore"), chapters: [removed] }, removed, gap, "guide")).toBe("guide");
});
test("missing original neighbors resolve from the current order", () => {
  expect(demoChapterDeletionSelection(draft("peer"), removed, gap, "create")).toBe("peer");
  expect(demoChapterDeletionSelection(draft("explore"), removed, { previousChapterId: null, nextChapterId: "explore" }, "create")).toBe("explore");
});
