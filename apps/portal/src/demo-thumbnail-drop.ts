import type { DemoDraft, DemoScreenPlacement } from '@ossie/shared';

/** Source-excluded gaps keep forward and backward moves symmetric. */
export function demoThumbnailDrop(chapterId: string, ids: readonly string[], movingId: string, beforeId: string | null): DemoScreenPlacement | null {
  if (!ids.includes(movingId) || (beforeId !== null && !ids.includes(beforeId))) return null;
  const others = ids.filter(id => id !== movingId);
  const at = beforeId === null ? others.length : others.indexOf(beforeId);
  if (at < 0) return null;
  const to = { chapterId, previousScreenId: others[at - 1] ?? null, nextScreenId: others[at] ?? null };
  const source = ids.indexOf(movingId);
  return to.previousScreenId === (ids[source - 1] ?? null) && to.nextScreenId === (ids[source + 1] ?? null) ? null : to;
}

export function demoThumbnailStep(chapterId: string, ids: readonly string[], index: number, direction: -1 | 1) {
  const source = ids[index];
  if (!source || !ids[index + direction]) return null;
  return demoThumbnailDrop(chapterId, ids, source, ids[direction === -1 ? index - 1 : index + 2] ?? null);
}

/** A chapter drop targets its end, before a trailing Finish card if present. */
export function demoChapterDrop(draft: DemoDraft, from: string, id: string, target: string): DemoScreenPlacement | null {
  const screen = draft.chapters.find(item => item.id === from)?.screens.find(item => item.id === id);
  const chapter = draft.chapters.find(item => item.id === target);
  if (!screen || !chapter || from === target) return null;
  const last = chapter.screens.at(-1);
  const beforeFinish = last && 'cardKind' in last && last.cardKind === 'finish';
  return { chapterId: chapter.id, previousScreenId: chapter.screens.at(beforeFinish ? -2 : -1)?.id ?? null,
    nextScreenId: beforeFinish ? last.id : null };
}
