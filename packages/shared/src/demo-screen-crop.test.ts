import { requireGuide } from './test-demo-guide';
import { expect, test } from "bun:test";
import { createHash } from "node:crypto";
import * as Y from "yjs";
import {
  decodeDraft,
  deleteDemoScreen,
  restoreDeletedDemoScreen,
  demoScreenRecords,
  demoScreenPlacement,
  createId,
  type DemoDraft,
  type DemoScreen,
} from "./index";
import {
  copiedDemoScreen,
  duplicateDemoScreen,
} from "./demo-screen-duplication";
const chapterId = "00000000000000000000000002",
  screenId = "00000000000000000000000004",
  assetId = "00000000000000000000000005",
  guideId = "00000000000000000000000006";
const crop = { x: 0.25, y: 0.25, width: 0.5, height: 0.5 };
function fixture() {
  const doc = new Y.Doc({ gc: false });
  doc.clientID = 17;
  const root = doc.getMap("draft"),
    screens = new Y.Map<Y.Map<unknown>>(),
    guides = new Y.Map<Y.Map<unknown>>(),
    chapters = new Y.Map<Y.Map<unknown>>();
  const order = new Y.Array<string>();
  order.push([guideId]);
  const screen = new Y.Map<unknown>([
    ["id", screenId],
    ["title", new Y.Text(" Screen ")],
    ["assetId", assetId],
    ["altText", new Y.Text(" Image ")],
    ["width", 800],
    ["height", 600],
    ["fit", "contain"],
    ["overlayOrder", order],
  ]);
  screens.set(screenId, screen);
  guides.set(
    guideId,
    new Y.Map<unknown>([
      ["id", guideId],
      ["type", "guide"],
      ["title", new Y.Text(" Guide ")],
      ["body", new Y.Text(" body ")],
      ["accessibleText", new Y.Text(" Continue ")],
      [
        "point",
        new Y.Map([
          ["x", 0.1],
          ["y", 0.9],
        ]),
      ],
      ["trigger", "click"],
      ["enabled", true],
      ["destination", new Y.Map([["type", "finish"]])],
    ]),
  );
  const screenOrder = new Y.Array<string>();
  screenOrder.push([screenId]);
  chapters.set(
    chapterId,
    new Y.Map<unknown>([
      ["id", chapterId],
      ["title", new Y.Text("Workflow")],
      ["screenOrder", screenOrder],
    ]),
  );
  const chapterOrder = new Y.Array<string>();
  chapterOrder.push([chapterId]);
  doc.transact(() => {
    for (const [key, value] of Object.entries({
      schemaVersion: 1,
      kind: "demo",
      title: new Y.Text("Demo"),
      summary: new Y.Text(""),
      cover: null,
      chapterOrder,
      chapters,
      screens,
      overlays: guides,
    }))
      root.set(key, value);
  });
  const draft = () => decodeDraft(Y.encodeStateAsUpdate(doc)) as DemoDraft;
  return {
    doc,
    screen,
    screens,
    guides,
    draft,
    source: () => {const value=draft().chapters[0]!.screens[0]!;if('cardKind' in value)throw Error('Expected screenshot');return value;},
  };
}
const legacyScreen: DemoScreen = {
  id: screenId,
  title: " Screen ",
  assetId,
  altText: " Image ",
  width: 800,
  height: 600,
  fit: "contain",
  overlays: [
    {
      id: guideId,
      type: "guide",
      title: " Guide ",
      body: " body ",
      accessibleText: " Continue ",
      point: { x: 0.1, y: 0.9 },
      trigger: "click",
      enabled: true,
      destination: { type: "finish" },
    },
  ],
};
const sha = (value: string | Uint8Array) =>
  createHash("sha256").update(value).digest("hex");

test("legacy Screen materialization omits crop and preserves its exact canonical hash and encoded bytes", () => {
  const f = fixture();
  try {
    const before = Y.encodeStateAsUpdate(f.doc),
      screen = f.source();
    expect(screen).toEqual(legacyScreen);
    expect(Object.keys(screen)).toEqual([
      "id",
      "title",
      "assetId",
      "altText",
      "width",
      "height",
      "fit",
      "overlays",
    ]);
    expect(sha(JSON.stringify(screen))).toBe(sha(JSON.stringify(legacyScreen)));
    expect(Y.encodeStateAsUpdate(f.doc)).toEqual(before);
    expect(Object.hasOwn(screen, "crop")).toBe(false);
    const copied = copiedDemoScreen(screen, createId(), [createId()]);
    expect(Object.hasOwn(copied, "crop")).toBe(false);
  } finally {
    f.doc.destroy();
  }
});
test("visible crop materialization keeps literal intrinsic dimensions and original Guide coordinates", () => {
  const f = fixture();
  try {
    f.screen.set("crop", { ...crop });
    const before = Y.encodeStateAsUpdate(f.doc),
      screen = f.source();
    expect(screen).toEqual({ ...legacyScreen, crop });
    expect(Object.keys(screen)).toEqual([...Object.keys(legacyScreen), "crop"]);
    expect(requireGuide(screen.overlays[0]!).point).toEqual({ x: 0.1, y: 0.9 });
    expect(f.screen.get("width")).toBe(800);
    expect(f.screen.get("height")).toBe(600);
    expect(Y.encodeStateAsUpdate(f.doc)).toEqual(before);
    screen.crop!.x = 0.5;
    expect(f.screen.get("crop")).toEqual(crop);
  } finally {
    f.doc.destroy();
  }
});
test("hidden cropped Screen validates, retains geometry and restores the same native Screen and Guide", () => {
  const f = fixture();
  try {
    f.screen.set("crop", { ...crop });
    const source = f.source(),
      guide = f.guides.get(guideId),
      gap = demoScreenPlacement(f.draft(), screenId);
    deleteDemoScreen(f.doc, screenId, gap, {});
    const hiddenBytes = Y.encodeStateAsUpdate(f.doc);
    expect(f.draft().chapters[0]!.screens).toHaveLength(0);
    expect(demoScreenRecords(f.doc)[0]!.screen).toEqual(source);
    expect(Y.encodeStateAsUpdate(f.doc)).toEqual(hiddenBytes);
    restoreDeletedDemoScreen(f.doc, screenId, gap, {});
    expect(f.source()).toEqual(source);
    expect(f.screens.get(screenId)).toBe(f.screen);
    expect(f.guides.get(guideId)).toBe(guide);
  } finally {
    f.doc.destroy();
  }
});
test("optional crop removal restores legacy canonical omission without read-time byte changes", () => {
  const f = fixture();
  try {
    const canonical = JSON.stringify(f.source());
    f.screen.set("crop", { ...crop });
    expect(f.source().crop).toEqual(crop);
    f.screen.delete("crop");
    const cleared = Y.encodeStateAsUpdate(f.doc);
    expect(JSON.stringify(f.source())).toBe(canonical);
    expect(Object.hasOwn(f.source(), "crop")).toBe(false);
    expect(Y.encodeStateAsUpdate(f.doc)).toEqual(cleared);
  } finally {
    f.doc.destroy();
  }
});
test("strict crop shape and normalized geometry reject equally in visible and hidden Screens without mutation", () => {
  for (const hidden of [false, true])
    for (const invalid of [
      null,
      [],
      {},
      { x: 0, y: 0, width: 1 },
      { ...crop, extra: true },
      new Y.Map(Object.entries(crop)),
      { ...crop, x: NaN },
      { ...crop, y: Infinity },
      { ...crop, width: Infinity },
      { ...crop, height: NaN },
      { ...crop, x: -0.01 },
      { ...crop, y: -0.01 },
      { ...crop, width: 0 },
      { ...crop, height: 0 },
      { ...crop, width: -0.01 },
      { ...crop, height: -0.01 },
      { ...crop, x: 0.75 },
      { ...crop, y: 0.75 },
      { x: 1, y: 0, width: Number.MIN_VALUE, height: 1 },
      { x: 0, y: 1, width: 1, height: Number.MIN_VALUE },
    ]) {
      const f = fixture();
      try {
        if (hidden)
          deleteDemoScreen(
            f.doc,
            screenId,
            demoScreenPlacement(f.draft(), screenId),
            {},
          );
        f.screen.set("crop", invalid);
        const bytes = Y.encodeStateAsUpdate(f.doc);
        expect(() => f.draft()).toThrow();
        expect(() => demoScreenRecords(f.doc)).toThrow();
        expect(Y.encodeStateAsUpdate(f.doc)).toEqual(bytes);
      } finally {
        f.doc.destroy();
      }
    }
});
test("strict existing geometry accepts boundary and tiny positive extents without adding a new minimum", () => {
  for (const valid of [
    { x: 0, y: 0, width: 1, height: 1 },
    { x: 0.5, y: 0.5, width: 0.5, height: 0.5 },
    { x: 0, y: 0, width: Number.MIN_VALUE, height: Number.MIN_VALUE },
  ]) {
    const f = fixture();
    try {
      f.screen.set("crop", valid);
      expect(f.source().crop).toEqual(valid);
    } finally {
      f.doc.destroy();
    }
  }
});
test("cropped copy owns its crop value and allocates independent native ownership without changing the source", () => {
  const f = fixture();
  try {
    f.screen.set("crop", { ...crop });
    const before = f.source(),
      sourceBytes = Y.encodeStateAsUpdate(f.doc),
      sourceItem = f.screen._map.get("crop")!.id,
      copyId = createId(),
      copyGuideId = createId();
    const pure = copiedDemoScreen(before, copyId, [copyGuideId]);
    if ('cardKind' in pure) throw Error('Expected screenshot copy');
    expect(pure.crop).toEqual(crop);
    expect(pure.crop).not.toBe(before.crop);
    pure.crop!.x = 0.125;
    expect(before.crop).toEqual(crop);
    expect(Y.encodeStateAsUpdate(f.doc)).toEqual(sourceBytes);
    const result = duplicateDemoScreen(
      f.doc,
      copyId,
      screenId,
      [copyGuideId],
      { chapterId, previousScreenId: screenId, nextScreenId: null },
      {},
    );
    if ('cardKind' in result.screen) throw Error('Expected screenshot copy');
    expect(result.screen.crop).toEqual(crop);
    expect(requireGuide(result.screen.overlays[0]!).point).toEqual({ x: 0.1, y: 0.9 });
    const copied = f.screens.get(copyId)!;
    expect(copied.get("crop")).toEqual(crop);
    expect(copied.get("crop")).not.toBe(f.screen.get("crop"));
    expect(copied._map.get("crop")!.id).not.toEqual(sourceItem);
    expect(f.screen._map.get("crop")!.id).toEqual(sourceItem);
    expect(f.source()).toEqual(before);
    expect(f.draft().chapters[0]!.screens[1]).toEqual(result.screen);
  } finally {
    f.doc.destroy();
  }
});
