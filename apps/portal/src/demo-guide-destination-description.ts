import { resolveDemoGuideDestination, type DemoDraft, type DemoGuideDestination } from "@ossie/shared";

export const demoDestinationLabels = {
  none: "Stay on this screen", next: "Next Screen", screen: "Specific Screen", chapter: "Chapter", url: "External URL", finish: "Finish",
} as const;
export const demoCtaDestinationLabels = { next: demoDestinationLabels.next, screen: demoDestinationLabels.screen, chapter: demoDestinationLabels.chapter, url: demoDestinationLabels.url, finish: demoDestinationLabels.finish } as const;

/** Saved and proposed choices use the same resolver as navigation validation. */
export function describeDemoGuideDestination(draft: DemoDraft, guideId: string, proposal?: DemoGuideDestination) {
  const value: DemoDraft = proposal ? { ...draft, chapters: draft.chapters.map(chapter => ({ ...chapter,
    screens: chapter.screens.map(screen => {
      if ("cardKind" in screen) {
        const action = screen.overlays[0];
        return action.id === guideId ? { ...screen, overlays: [{ ...action, destination: proposal }] } : screen;
      }
      return { ...screen, overlays: screen.overlays.map(guide =>
        guide.id === guideId && (guide.type === "guide" || guide.type === "cta") ? { ...guide, destination: proposal } : guide) };
    }) })) } : draft;
  const route = resolveDemoGuideDestination(value, guideId);
  const chapter = value.chapters.find(item => item.id === route.targetChapterId);
  const screen = value.chapters.flatMap(item => item.screens).find(item => item.id === route.targetScreenId);
  const error = route.issue === "terminal-next" ? "There is no next Screen."
    : route.issue === "missing-screen" ? "The target Screen is unavailable."
    : route.issue === "missing-chapter" ? "The target Chapter is unavailable."
    : route.issue === "empty-chapter" ? "The target Chapter has no Screen." : "";
  const target = route.status === "stay" ? "Shows this instruction without navigating"
    : route.status === "finish" ? "Completes the Demo"
    : route.status === "external" ? route.url!
    : screen ? `“${screen.title}”${chapter ? ` · “${chapter.title}”` : ""}`
    : chapter ? `“${chapter.title}” · No Screens` : "Unavailable target";
  return { choice: demoDestinationLabels[route.destination.type], target, error, route };
}
