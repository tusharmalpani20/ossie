import type { DemoScreen, DemoScreenshotScreen } from '@ossie/shared';
function requireScreenshot(screen: DemoScreen): DemoScreenshotScreen {
  if ('cardKind' in screen) throw Error('Expected captured Screenshot fixture');
  return screen;
}
import { expect, test } from "bun:test";
import type { DemoDraft, DemoGuide, DemoGuideDestination } from "@ossie/shared";
import { beginDemoPlayback, reconcileSavedDemoPlayback, transitionDemoPlayback } from "./demo-playback";
function guide(id: string, destination: DemoGuideDestination): DemoGuide {
  return { id, type: "guide", title: id, body: "", accessibleText: id, point: { x: .5, y: .5 }, trigger: "click", enabled: true, destination };
}
function fixture(): DemoDraft {
  return { schemaVersion: 1, kind: "demo", title: "Demo", summary: "", cover: null, chapters: [
    { id: "one", title: "First", screens: [
      { id: "a", title: "A", altText: "A", assetId: "asset", width: 800, height: 600, fit: "contain", overlays: [guide("jump", { type: "screen", screenId: "c" }), guide("next", { type: "next" }), guide("url", { type: "url", url: "https://example.com/path" })] },
      { id: "b", title: "B", altText: "B", assetId: "asset", width: 800, height: 600, fit: "contain", overlays: [guide("chapter", { type: "chapter", chapterId: "two" })] },
    ] },
    { id: "two", title: "Second", screens: [
      { id: "c", title: "C", altText: "C", assetId: "asset", width: 800, height: 600, fit: "contain", overlays: [guide("cycle", { type: "screen", screenId: "a" }), guide("finish", { type: "finish" }), guide("terminal", { type: "next" })] },
    ] },
  ] };
}
test("Preview begins only at the first Chapter's first Screen; empty leading Chapter never substitutes a later start", () => {
  const draft = fixture();
  expect(beginDemoPlayback(draft)).toEqual({ state: { screenId: "a", visited: ["a"], complete: false } });
  draft.chapters.unshift({ id: "empty", title: "Empty", screens: [] });
  expect(beginDemoPlayback(draft).state).toEqual({ screenId: null, visited: [], complete: false });
  expect(beginDemoPlayback(draft).error).toBeTruthy();
  draft.chapters = [];
  expect(beginDemoPlayback(draft).error).toBeTruthy();
});
test("saved refresh preserves the journey across reorders and prunes removed visits without losing repeats", () => {
  const draft = fixture();
  const previous = { state: { screenId: "c", visited: ["a", "b", "c", "a", "c"], complete: true } };
  draft.chapters[0]!.screens.reverse();
  expect(reconcileSavedDemoPlayback(draft, previous)).toBe(previous);
  draft.chapters[0]!.screens.shift();
  const refreshed = reconcileSavedDemoPlayback(draft, previous);
  expect(refreshed.state).toEqual({ screenId: "c", visited: ["a", "c", "a", "c"], complete: true });
  draft.chapters.pop();
  const removed = reconcileSavedDemoPlayback(draft, refreshed);
  expect(removed.state).toEqual({ screenId: "a", visited: ["a", "a"], complete: false });
  expect(removed.notice).toContain("previous screen");
});
test("saved refresh restarts only at an authored start when no visited screen survives", () => {
  const draft = fixture(), start = beginDemoPlayback(draft);
  const removed = draft.chapters[0]!.screens.shift()!;
  const restarted = reconcileSavedDemoPlayback(draft, start);
  expect(restarted.state).toEqual({ screenId: "b", visited: ["b"], complete: false });
  expect(restarted.notice).toContain("back at the start");
  draft.chapters[0]!.screens.pop();
  const empty = reconcileSavedDemoPlayback(draft, restarted);
  expect(empty).toEqual(beginDemoPlayback(draft));
  draft.chapters[0]!.screens.push(removed);
  expect(reconcileSavedDemoPlayback(draft, empty)).toEqual(start);
});
test("Nonadjacent and cyclic Guide jumps keep actual journey duplicates; Previous retraces that path", () => {
  const draft = fixture(), start = beginDemoPlayback(draft).state;
  const jump = transitionDemoPlayback(draft, start, { type: "guide", guideId: "jump" }).state;
  expect(jump).toEqual({ screenId: "c", visited: ["a", "c"], complete: false });
  const cycle = transitionDemoPlayback(draft, jump, { type: "guide", guideId: "cycle" }).state;
  expect(cycle.visited).toEqual(["a", "c", "a"]);
  const repeated = transitionDemoPlayback(draft, cycle, { type: "guide", guideId: "jump" }).state;
  expect(repeated.visited).toEqual(["a", "c", "a", "c"]);
  const back = transitionDemoPlayback(draft, repeated, { type: "previous" }).state;
  expect(back).toEqual(cycle);
  expect(transitionDemoPlayback(draft, back, { type: "previous" }).state).toEqual(jump);
  expect(transitionDemoPlayback(draft, jump, { type: "previous" }).state).toEqual(start);
  expect(transitionDemoPlayback(draft, start, { type: "previous" }).state).toEqual(start);
  expect(start.visited).toEqual(["a"]);
});
test("Next, Chapter and sequential Skip navigate explicitly; terminal Next and last Skip do not fabricate completion", () => {
  const draft = fixture(), start = beginDemoPlayback(draft).state;
  const next = transitionDemoPlayback(draft, start, { type: "guide", guideId: "next" }).state;
  expect(next.screenId).toBe("b");
  const chapter = transitionDemoPlayback(draft, next, { type: "guide", guideId: "chapter" }).state;
  expect(chapter.visited).toEqual(["a", "b", "c"]);
  const terminal = transitionDemoPlayback(draft, chapter, { type: "guide", guideId: "terminal" });
  expect(terminal.state).toEqual(chapter); expect(terminal.error).toBeTruthy();
  const skipped = transitionDemoPlayback(draft, start, { type: "skip" }).state;
  expect(skipped).toEqual(next);
  const last = transitionDemoPlayback(draft, skipped, { type: "skip" }).state;
  expect(last).toEqual(chapter);
  expect(transitionDemoPlayback(draft, last, { type: "skip" })).toMatchObject({ state: last, error: expect.any(String) });
  expect(last.complete).toBe(false);
});
test("Only explicit Finish completes; Previous can return to the finishing Screen and restart clears the journey", () => {
  const draft = fixture(), start = beginDemoPlayback(draft).state;
  const last = transitionDemoPlayback(draft, start, { type: "chapter", chapterId: "two" }).state;
  const finished = transitionDemoPlayback(draft, last, { type: "guide", guideId: "finish" }).state;
  expect(finished).toEqual({ screenId: "c", visited: ["a", "c"], complete: true });
  expect(transitionDemoPlayback(draft, finished, { type: "previous" }).state).toEqual(last);
  expect(transitionDemoPlayback(draft, finished, { type: "restart" }).state).toEqual(start);
});
test("Outbound Guide yields an explicit URL without advancing; a Guide from another Screen cannot activate", () => {
  const draft = fixture(), start = beginDemoPlayback(draft).state;
  expect(transitionDemoPlayback(draft, start, { type: "guide", guideId: "url" })).toEqual({ state: start, externalUrl: "https://example.com/path" });
  expect(transitionDemoPlayback(draft, start, { type: "guide", guideId: "finish" })).toMatchObject({ state: start, error: expect.any(String) });
});
test("Missing Screen/Chapter, empty Chapter and missing current Screen report errors without repairing the snapshot", () => {
  const draft = fixture(), original = structuredClone(draft), start = beginDemoPlayback(draft).state;
  requireScreenshot(draft.chapters[0]!.screens[0]!).overlays.push(guide("missing", { type: "screen", screenId: "deleted" }), guide("missing-chapter", { type: "chapter", chapterId: "deleted" }), guide("empty", { type: "chapter", chapterId: "empty" }));
  draft.chapters.push({ id: "empty", title: "Empty", screens: [] });
  const before = structuredClone(draft);
  for (const guideId of ["missing", "missing-chapter", "empty", "absent"])
    expect(transitionDemoPlayback(draft, start, { type: "guide", guideId })).toMatchObject({ state: start, error: expect.any(String) });
  for (const chapterId of ["empty", "deleted"])
    expect(transitionDemoPlayback(draft, start, { type: "chapter", chapterId })).toMatchObject({ state: start, error: expect.any(String) });
  expect(transitionDemoPlayback(original, { screenId: "deleted", visited: ["deleted"], complete: false }, { type: "skip" }).error).toBeTruthy();
  expect(draft).toEqual(before);
});

test("Explicit Chapter browsing can enter a later populated Chapter after missing start; restart retains the missing start", () => {
  const draft = fixture();
  draft.chapters.unshift({ id: "empty", title: "Empty", screens: [] });
  const start = beginDemoPlayback(draft).state;
  expect(transitionDemoPlayback(draft, start, { type: "chapter", chapterId: "two" }).state)
    .toEqual({ screenId: "c", visited: ["c"], complete: false });
  expect(transitionDemoPlayback(draft, start, { type: "restart" })).toMatchObject({ state: start, error: expect.any(String) });
});
test("Self-jumps record a repeated visit; completed journeys cannot silently resume Guide, Skip or Chapter navigation", () => {
  const draft = fixture();
  requireScreenshot(draft.chapters[0]!.screens[0]!).overlays.push(guide("self", { type: "screen", screenId: "a" }));
  const start = beginDemoPlayback(draft).state;
  const self = transitionDemoPlayback(draft, start, { type: "guide", guideId: "self" }).state;
  expect(self.visited).toEqual(["a", "a"]);
  expect(transitionDemoPlayback(draft, self, { type: "previous" }).state).toEqual(start);
  const last = transitionDemoPlayback(draft, start, { type: "chapter", chapterId: "two" }).state;
  const complete = transitionDemoPlayback(draft, last, { type: "guide", guideId: "finish" }).state;
  for (const action of [{ type: "skip" }, { type: "chapter", chapterId: "one" }, { type: "guide", guideId: "cycle" }] as const)
    expect(transitionDemoPlayback(draft, complete, action)).toMatchObject({ state: complete, error: expect.any(String) });
});

test("CTA follows the same explicit Screen, Finish and safe outbound playback paths", () => {
  const draft = fixture();
  requireScreenshot(draft.chapters[0]!.screens[0]!).overlays.push({ id: "cta", type: "cta", title: "Visit final Screen", accessibleText: "Visit final Screen", rect: { x: .2, y: .5, width: .4, height: .1 }, trigger: "click", enabled: true, destination: { type: "screen", screenId: "c" }, style: "primary" });
  requireScreenshot(draft.chapters[1]!.screens[0]!).overlays.push({ id: "cta-finish", type: "cta", title: "Done", accessibleText: "Complete Demo", rect: { x: .2, y: .5, width: .4, height: .1 }, trigger: "click", enabled: true, destination: { type: "finish" }, style: "neutral" });
  const start = beginDemoPlayback(draft).state;
  const jumped = transitionDemoPlayback(draft, start, { type: "guide", guideId: "cta" }).state;
  expect(jumped).toEqual({ screenId: "c", visited: ["a", "c"], complete: false });
  expect(transitionDemoPlayback(draft, jumped, { type: "guide", guideId: "cta-finish" }).state.complete).toBe(true);
  expect(transitionDemoPlayback(draft, jumped, { type: "previous" }).state).toEqual(start);
  const cta = requireScreenshot(draft.chapters[0]!.screens[0]!).overlays.at(-1)!;
  if (cta.type !== "cta") throw new Error("Expected the created CTA");
  cta.destination = { type: "url", url: "https://example.com/cta" };
  expect(transitionDemoPlayback(draft, start, { type: "guide", guideId: "cta" })).toEqual({ state: start, externalUrl: "https://example.com/cta" });
});

test("Highlight targets cannot activate navigation; Highlight-only Screens remain browsable", () => {
  const draft = fixture(), screen = requireScreenshot(draft.chapters[0]!.screens[0]!);
  screen.overlays = [{ id: "highlight", type: "highlight", title: "Navigation area", tooltip: "Read this area", rect: { x: .1, y: .2, width: .3, height: .4 }, style: "outline", intensity: "medium", color: "primary", enabled: true }];
  const start = beginDemoPlayback(draft).state;
  const activation = transitionDemoPlayback(draft, start, { type: "guide", guideId: "highlight" });
  expect(activation.state).toBe(start);
  expect(activation.error).toBeTruthy();
  expect(activation.externalUrl).toBeUndefined();
  expect(transitionDemoPlayback(draft, start, { type: "skip" }).state.screenId).toBe("b");
  expect(transitionDemoPlayback(draft, start, { type: "chapter", chapterId: "two" }).state.screenId).toBe("c");
});

for (const destination of [
  { type: "screen", screenId: "c" },
  { type: "url", url: "https://example.com/cropped-cta" },
  { type: "finish" },
] as const) {
  test(`Cropped CTA ${destination.type} rejects excluded and edge-only targets; Clear restores activation without repairing the snapshot`, () => {
    const draft = fixture(), screen = requireScreenshot(draft.chapters[0]!.screens[0]!);
    screen.crop = { x: .25, y: .25, width: .5, height: .5 };
    for (const rect of [
      { x: 0, y: 0, width: .1, height: .1 },
      { x: 0, y: .4, width: .25, height: .1 },
      { x: .75, y: .4, width: .1, height: .1 },
      { x: .4, y: 0, width: .1, height: .25 },
      { x: .4, y: .75, width: .1, height: .1 },
    ]) {
      screen.overlays = [{ id: "cropped-cta", type: "cta", title: "Retained action", accessibleText: "Retained action", rect, trigger: "click", enabled: true, destination, style: "primary" }];
      const before = structuredClone(draft), start = beginDemoPlayback(draft).state;
      const result = transitionDemoPlayback(draft, start, { type: "guide", guideId: "cropped-cta" });
      expect(result.state).toBe(start); expect(result.error).toBeTruthy(); expect(result.externalUrl).toBeUndefined();
      expect(draft).toEqual(before);
      const cleared = structuredClone(draft); delete requireScreenshot(cleared.chapters[0]!.screens[0]!).crop;
      const restored = transitionDemoPlayback(cleared, start, { type: "guide", guideId: "cropped-cta" });
      expect(restored.error).toBeUndefined();
      if (destination.type === "screen") expect(restored.state.screenId).toBe("c");
      else if (destination.type === "url") expect(restored.externalUrl).toBe(destination.url);
      else expect(restored.state.complete).toBe(true);
      expect(draft).toEqual(before);
    }
  });
  test(`Cropped CTA ${destination.type} with positive partial visibility retains its original action and rectangle`, () => {
    const draft = fixture(), screen = requireScreenshot(draft.chapters[0]!.screens[0]!);
    screen.crop = { x: .25, y: .25, width: .5, height: .5 };
    screen.overlays = [{ id: "partial-cta", type: "cta", title: "Partial action", accessibleText: "Partial action", rect: { x: .2, y: .2, width: .1, height: .1 }, trigger: "click", enabled: true, destination, style: "primary" }];
    const before = structuredClone(draft), start = beginDemoPlayback(draft).state;
    const result = transitionDemoPlayback(draft, start, { type: "guide", guideId: "partial-cta" });
    expect(result.error).toBeUndefined();
    if (destination.type === "screen") expect(result.state).toEqual({ screenId: "c", visited: ["a", "c"], complete: false });
    else if (destination.type === "url") expect(result).toEqual({ state: start, externalUrl: destination.url });
    else expect(result.state).toEqual({ ...start, complete: true });
    expect(draft).toEqual(before);
  });
}

test('informational Guide activation stays on the current Screen without adding a visit or completing', () => {
  const draft = fixture(), screen = requireScreenshot(draft.chapters[0]!.screens[0]!);
  screen.overlays.push(guide('information', { type: 'none' }));
  const start = beginDemoPlayback(draft).state, before = structuredClone(start);
  const result = transitionDemoPlayback(draft, start, { type: 'guide', guideId: 'information' });
  expect(result).toEqual({ state: before });
  expect(result.state).toBe(start);
  expect(start).toEqual(before);
  expect(transitionDemoPlayback(draft, result.state, { type: 'skip' }).state.screenId).toBe('b');
});
