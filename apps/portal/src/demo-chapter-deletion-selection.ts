import type { DemoChapter, DemoChapterPlacement, DemoDraft } from "@ossie/shared";

/** Use confirmed current order, preserving any independent selection or newer restoration. */
export function demoChapterDeletionSelection(draft: DemoDraft, chapter: DemoChapter, placement: DemoChapterPlacement, selected: string) {
  const belongs = selected === chapter.id || chapter.screens.some(screen => screen.id === selected || screen.overlays.some(guide => guide.id === selected));
  if (!belongs || draft.chapters.some(item => item.id === chapter.id)) return selected;
  const previous = draft.chapters.findIndex(item => item.id === placement.previousChapterId);
  const next = draft.chapters.findIndex(item => item.id === placement.nextChapterId);
  const index = placement.previousChapterId === null ? 0 : previous >= 0 ? previous + 1 : next >= 0 ? next : draft.chapters.length;
  return draft.chapters[index]?.id ?? draft.chapters[index - 1]?.id ?? "draft";
}
