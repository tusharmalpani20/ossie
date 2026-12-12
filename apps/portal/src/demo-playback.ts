import { resolveDemoGuideDestination, type DemoDraft } from "@ossie/shared";
import { intersectDemoCropRectangle } from "./demo-crop-presentation";
export type DemoPlaybackState = {
  screenId: string | null;
  /** Actual journey, including the current Screen and repeated visits. */
  visited: string[];
  complete: boolean;
};
export type DemoPlaybackAction =
  | { type: "guide"; guideId: string }
  | { type: "chapter"; chapterId: string }
  | { type: "previous" }
  | { type: "skip" }
  | { type: "restart" };
export type DemoPlaybackResult = {
  state: DemoPlaybackState;
  error?: string;
  notice?: string;
  externalUrl?: string;
};
export function beginDemoPlayback(draft: DemoDraft): DemoPlaybackResult {
  const screenId = draft.chapters[0]?.screens[0]?.id ?? null;
  const state = { screenId, visited: screenId ? [screenId] : [], complete: false };
  return screenId ? { state } : { state, error: "The first Chapter has no start Screen." };
}
/** Only saved review receives newer revisions during a journey. Keep visits by ID, even after a reorder. */
export function reconcileSavedDemoPlayback(draft: DemoDraft, previous: DemoPlaybackResult): DemoPlaybackResult {
  const { state } = previous;
  if (!state.screenId) return beginDemoPlayback(draft);
  const available = new Set(draft.chapters.flatMap(chapter => chapter.screens.map(screen => screen.id)));
  const visited = state.visited.filter(id => available.has(id));
  if (available.has(state.screenId)) {
    return visited.length === state.visited.length ? previous : { ...previous, state: { ...state, visited } };
  }
  const last = visited.at(-1);
  if (last) return {
    state: { screenId: last, visited, complete: false },
    notice: "That screen was removed. You’re back on the previous screen.",
  };
  const start = beginDemoPlayback(draft);
  return start.error ? start : { ...start, notice: "That screen was removed. You’re back at the start." };
}
/** Viewer navigation reads a fixed snapshot and never repairs authored routes. */
export function transitionDemoPlayback(
  draft: DemoDraft,
  state: DemoPlaybackState,
  action: DemoPlaybackAction,
): DemoPlaybackResult {
  if (action.type === "restart") return beginDemoPlayback(draft);
  const screens = draft.chapters.flatMap(chapter => chapter.screens);
  const fail = (error: string): DemoPlaybackResult => ({ state, error });
  const advance = (screenId: string): DemoPlaybackResult => ({
    state: { screenId, visited: [...state.visited, screenId], complete: false },
  });
  if (action.type === "previous") {
    if (state.complete) return { state: { ...state, visited: [...state.visited], complete: false } };
    if (state.visited.length < 2) return { state };
    const previous = state.visited[state.visited.length - 2]!;
    if (!screens.some(screen => screen.id === previous)) return fail("The previous Screen is unavailable.");
    return { state: { screenId: previous, visited: state.visited.slice(0, -1), complete: false } };
  }
  if (state.complete) return fail("This Preview is complete. Restart to test it again.");
  if (action.type === "chapter") {
    const chapter = draft.chapters.find(chapter => chapter.id === action.chapterId);
    if (!chapter) return fail("This Chapter is unavailable.");
    const first = chapter.screens[0];
    return first ? advance(first.id) : fail("This Chapter has no Screen to visit.");
  }
  const index = screens.findIndex(screen => screen.id === state.screenId);
  if (index < 0) return fail("The current Screen is unavailable.");
  const current = screens[index]!;
  if (action.type === "skip") {
    const next = screens[index + 1];
    return next ? advance(next.id) : fail("This is the last Screen. Skip does not complete the Demo.");
  }
  const target = current.overlays.find(overlay => overlay.id === action.guideId && (overlay.type === "guide" || overlay.type === "cta"));
  if (!target) return fail("This Guide is unavailable on the current Screen.");
  if (target.type === "cta" && !("cardKind" in current) && !intersectDemoCropRectangle(target.rect, current.crop))
    return fail("This CTA is outside the current crop.");
  const route = resolveDemoGuideDestination(draft, action.guideId);
  if (route.status === "stay") return { state };
  if (route.status === "external") return { state, externalUrl: route.url! };
  if (route.status === "finish")
    return { state: { ...state, visited: [...state.visited], complete: true } };
  if (route.status === "broken") {
    const errors = {
      "terminal-next": "This Guide has no next Screen.",
      "missing-screen": "This Guide points to an unavailable Screen.",
      "missing-chapter": "This Guide points to an unavailable Chapter.",
      "empty-chapter": "This Guide points to a Chapter with no Screen.",
      "missing-start": "The first Chapter has no start Screen.",
      "no-reachable-finish": "This Demo has no reachable Finish.",
    };
    return fail(route.issue ? errors[route.issue] : "This Guide destination is unavailable.");
  }
  return route.targetScreenId ? advance(route.targetScreenId) : fail("This Guide destination is unavailable.");
}
