import type { DemoDraft, DemoScreen, DemoScreenPlacement } from "@ossie/shared";

/** Resolve focus from the confirmed current order; never replace a different selection. */
export function demoDeletionSelection(draft: DemoDraft, screen: DemoScreen, placement: DemoScreenPlacement, selected: string) {
  if (selected !== screen.id && !screen.overlays.some(guide => guide.id === selected)) return selected;
  if (draft.chapters.some(chapter => chapter.screens.some(item => item.id === screen.id))) return selected;
  const chapterIndex = draft.chapters.findIndex(chapter => chapter.id === placement.chapterId);
  const chapter = draft.chapters[chapterIndex];
  if (!chapter) return "draft";
  const previousIndex = chapter.screens.findIndex(item => item.id === placement.previousScreenId);
  const nextIndex = chapter.screens.findIndex(item => item.id === placement.nextScreenId);
  const index = placement.previousScreenId === null ? 0 : previousIndex >= 0 ? previousIndex + 1 : nextIndex >= 0 ? nextIndex : chapter.screens.length;
  const next = chapter.screens[index] ?? draft.chapters.slice(chapterIndex + 1).flatMap(item => item.screens)[0];
  const previous = chapter.screens[index - 1] ?? draft.chapters.slice(0, chapterIndex).flatMap(item => item.screens).at(-1);
  return next?.id ?? previous?.id ?? chapter.id;
}
