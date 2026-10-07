import type { DemoScreen, DemoScreenshotScreen } from '@ossie/shared';
function requireScreenshot(screen: DemoScreen): DemoScreenshotScreen {
  if ('cardKind' in screen) throw Error('Expected captured Screenshot fixture');
  return screen;
}
import { expect, test } from "bun:test";
import type { DemoDraft, DemoGuide, DemoGuideDestination } from "@ossie/shared";
import { beginDemoPlayback, transitionDemoPlayback } from "./demo-playback";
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
