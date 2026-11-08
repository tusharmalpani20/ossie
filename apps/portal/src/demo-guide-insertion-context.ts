import { initialDemoGuide, type DemoDraft, type DemoGuideDestination } from "@ossie/shared";
import { describeDemoGuideDestination } from "./demo-guide-destination-description";

/** Resolve the proposed route without adding an Overlay to the shared Draft. */
export function describeNewDemoGuide(draft: DemoDraft, screenId: string, id: string, destination: DemoGuideDestination) {
  if (!draft.chapters.some(chapter => chapter.screens.some(screen => screen.id === screenId && !("cardKind" in screen)))) throw Error("Choose a screenshot Screen for a new Guide.");
  const guide = initialDemoGuide(id, { title: "Proposed instruction", accessibleText: "Proposed instruction", point: { x: .5, y: .5 }, destination });
  const proposed = { ...draft, chapters: draft.chapters.map(chapter => ({ ...chapter,
    screens: chapter.screens.map(screen => screen.id === screenId && !("cardKind" in screen)
      ? { ...screen, overlays: [...screen.overlays, guide] } : screen) })) };
  return describeDemoGuideDestination(proposed, id);
}
