import { expect, test } from "bun:test";
import * as Y from "yjs";
import { ActorDraftUndo, buildCaptureDraft, createId, editDraftLabel, getDraftLabel } from "@ossie/shared";
import { editActionTitle } from "./demo-action-name";

function fixture() {
  const doc = new Y.Doc();
  const capture = buildCaptureDraft("demo", "Order", "", [{assetId: createId(), width: 640, height: 400, instruction: "Choose", altText: "Menu", sourceUrl: null, click: {x: .5, y: .5}}]);
  Y.applyUpdate(doc, capture.state);
  if (capture.canonical.kind !== "demo") throw Error();
  const id = capture.canonical.chapters[0]!.screens[0]!.overlays[0]!.id;
  const title = { type: "guide", id, field: "title" } as const;
  const name = { ...title, field: "accessibleText" } as const;
  const custom = { current: null };
  const undo = new ActorDraftUndo(doc);
  return { doc, undo, rename: (value: string) => editActionTitle(undo, title, value, custom),
    values: () => [title, name].map(path => getDraftLabel(doc,path).toString()),
    override: (value: string) => editDraftLabel(doc, name, value, {}) };
}

test("Renaming an instruction updates its default name atomically with undo and redo", () => {
  const { doc, undo, rename, values } = fixture();
  let writes = 0;
  doc.on("update", () => writes++);
  expect(rename("Click here")).toBe(true);
  expect(writes).toBe(1);
  expect(values()).toEqual(["Click here", "Click here"]);
  undo.undo();
  expect(values()).toEqual(["Choose", "Choose"]);
  undo.redo();
  expect(values()).toEqual(["Click here", "Click here"]);
  expect(() => rename("")).toThrow();
  expect(values()).toEqual(["Click here", "Click here"]);
});

test("A peer's custom name stays independent across intermediate equal values", () => {
  const { rename, values, override } = fixture();
  rename("Select");
  override("Choose a report");
  rename("Choose a report");
  rename("Choose a report here");
  expect(values()).toEqual(["Choose a report here", "Choose a report"]);
});
