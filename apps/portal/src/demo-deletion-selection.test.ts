import { expect, test } from "bun:test";
import type { DemoDraft, DemoScreen, DemoScreenshotScreen } from "@ossie/shared";
import { demoDeletionSelection } from "./demo-deletion-selection";

const screen = (id: string): DemoScreenshotScreen => ({ id, title: id, assetId: "asset", altText: id, width: 640, height: 360, fit: "contain", overlays: [] });
const removed: DemoScreen = { ...screen("workspace"), overlays: [{ id: "guide", type: "guide", title: "Open", body: "", accessibleText: "Open workspace", point: { x: .2, y: .4 }, trigger: "click", enabled: true, destination: { type: "next" } }] };
const draft = (first: string[], second: string[] = []): DemoDraft => ({ schemaVersion: 1, kind: "demo", title: "Demo", summary: "", cover: null, chapters: [{ id: "create", title: "Create", screens: first.map(screen) }, { id: "explore", title: "Explore", screens: second.map(screen) }] });
const gap = { chapterId: "create", previousScreenId: "welcome", nextScreenId: "choose" };

test("confirmed deletion selects the next current Screen for a selected Screen or its Guide", () => {
  expect(demoDeletionSelection(draft(["welcome", "choose"]), removed, gap, "workspace")).toBe("choose");
  expect(demoDeletionSelection(draft(["welcome", "peer-added", "choose"]), removed, gap, "guide")).toBe("peer-added");
});
test("a changed Chapter, sibling or Draft selection survives delayed confirmation", () => {
  for (const selected of ["explore", "welcome", "draft"])
    expect(demoDeletionSelection(draft(["welcome", "choose"]), removed, gap, selected)).toBe(selected);
});
test("a last-in-Chapter deletion follows current Chapter order across its boundary", () => {
  expect(demoDeletionSelection(draft(["welcome"], ["review"]), removed, { ...gap, nextScreenId: null }, "guide")).toBe("review");
  expect(demoDeletionSelection(draft(["welcome"]), removed, { ...gap, nextScreenId: null }, "workspace")).toBe("welcome");
});
test("deleting the only Screen selects its retained empty Chapter", () => {
  expect(demoDeletionSelection(draft([]), removed, { ...gap, previousScreenId: null, nextScreenId: null }, "guide")).toBe("create");
});
test("a newer peer restoration preserves the selected retained Screen", () => {
  expect(demoDeletionSelection(draft(["welcome", "workspace", "choose"]), removed, gap, "guide")).toBe("guide");
});
