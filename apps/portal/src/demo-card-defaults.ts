import type { DemoCardKind, DemoDraft, DemoScreenPlacement } from "@ossie/shared";

/** Only the general Add command chooses a default. A gap selected on the rail is explicit. */
export function defaultDemoCardPlacement(
  draft: DemoDraft,
  kind: DemoCardKind,
  fallback: DemoScreenPlacement,
): DemoScreenPlacement {
  const welcome = kind === "welcome";
  const chapter = welcome ? draft.chapters[0] : draft.chapters.at(-1);
  if (!chapter) return fallback;
  return {
    chapterId: chapter.id,
    previousScreenId: welcome ? null : chapter.screens.at(-1)?.id ?? null,
    nextScreenId: welcome ? chapter.screens[0]?.id ?? null : null,
  };
}
