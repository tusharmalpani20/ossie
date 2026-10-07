import { test, expect } from "bun:test";
import type { DemoDraft, DemoScreenshotScreen } from "@ossie/shared";
import { createDraftDemoScreenReplacementActions } from "./draft-demo-screen-replacement-actions";
function fixture() {
  const calls: string[] = [],
    screen: DemoScreenshotScreen = { id: "source", title: "Source", assetId: "asset", altText: "Source image", width: 800, height: 600, fit: "contain", overlays: [] },
    draft = { kind: "demo", chapters: [] } as unknown as DemoDraft,
    operation = { screenId: "source" };
  const room = {
    denied: false,
    stale: false,
    undo: {
      stopCapturing: () => {
        calls.push("stop");
      },
    },
    history: {
      busy: false,
      confirmDemoScreenReplacement: () => {
        calls.push("history");
      },
    },
    demoScreenReplacements: {
      view: { pending: false, unknown: false, conflict: false, error: "" },
      review: async () => {
        calls.push("review");
        return { draft, screen, revision: 3 };
      },
      replace: async () => {
        calls.push("replace");
        return operation;
      },
      check: () => {
        calls.push("check");
      },
      dismissError: () => {
        calls.push("dismiss");
      },
    },
  };
  let current: typeof room | null = room;
  const actions = createDraftDemoScreenReplacementActions(
    () => current as never,
  );
  return {
    room,
    calls,
    screen,
    draft,
    actions,
    setRoom: (next: typeof room | null) => {
      current = next;
    },
  };
}
test("replacement actions confirm history only in the same live room and return the retained Screen ID", async () => {
  const f = fixture();
  expect(await f.actions.reviewDemoScreenReplacement("source")).toEqual({
    screen: f.screen,
    draft: f.draft,
    revision: 3,
  });
  expect(
    await f.actions.replaceDemoScreenImage(
      "source",
      f.screen,
      { assetId: "target", altText: "Portrait", keepGuides: false },
      3,
      { width: 360, height: 640 },
    ),
  ).toBe("source");
  expect(f.calls).toEqual(["stop", "review", "stop", "replace", "history"]);
});
test("unresolved replacement, cross-family action, history, denied and stale rooms block submission", async () => {
  for (const blocked of [
    "pending",
    "unknown",
    "history",
    "denied",
    "stale",
    "other",
  ]) {
    const f = fixture();
    if (blocked === "pending" || blocked === "unknown")
      f.room.demoScreenReplacements.view[blocked] = true;
    else if (blocked === "history") f.room.history.busy = true;
    else if (blocked === "other")
      Object.assign(f.room, { demoScreens: { view: { pending: true } } });
    else f.room[blocked as "denied" | "stale"] = true;
    await expect(
      f.actions.reviewDemoScreenReplacement("source"),
    ).rejects.toThrow("Resolve");
    expect(f.calls).toEqual([]);
  }
});
test("late completion after room replacement registers no history", async () => {
  const f = fixture();
  f.room.demoScreenReplacements.replace = async () => {
    f.setRoom(null);
    return { screenId: "source" };
  };
  await expect(
    f.actions.replaceDemoScreenImage(
      "source",
      f.screen,
      { assetId: "target", altText: "Portrait", keepGuides: true },
      3,
      { width: 360, height: 640 },
    ),
  ).rejects.toThrow("Draft changed");
  expect(f.calls).toEqual(["stop"]);
});
test("Check and dismiss address the current controller without registering history themselves", () => {
  const f = fixture();
  f.actions.checkDemoScreenReplacement();
  f.actions.dismissDemoScreenReplacement();
  expect(f.calls).toEqual(["check", "dismiss"]);
  f.setRoom(null);
  f.actions.checkDemoScreenReplacement();
  expect(f.calls).toHaveLength(2);
});
