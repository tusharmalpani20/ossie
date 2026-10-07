import type { StructureView } from "./draft-structure-controller";
const controllers = [
  "captureBatches",
  "texts",
  "steps",
  "headers",
  "dividers",
  "gifs",
  "callouts",
  "sectionCreations",
  "moves",
  "sectionMoves",
  "annotations",
  "replacements",
  "removals",
  "attachments",
  "redactions",
  "demoScreens",
  "demoScreenReplacements",
  "demoScreenCrops",
  "demoChapters",
  "demoScreenMoves",
  "demoChapterMoves",
  "demoGuideDestinations",
  "demoGuides",
  "demoCtas",
  "demoCtaSaves",
  "demoHighlights",
  "demoTextNotes",
  "demoTextNoteSaves",
  "demoHighlightSaves",
] as const;
type ControllerKey = (typeof controllers)[number];
export type DraftActionControllers = Partial<
  Record<ControllerKey, { view: StructureView }>
>;
/** One overlap boundary for guarded server actions; callers keep their own room/history checks. */
export function draftActionsUnresolved(
  room: DraftActionControllers,
  exclude: readonly ControllerKey[] = [],
) {
  return controllers.some(
    (key) =>
      !exclude.includes(key) &&
      (room[key]?.view.pending || room[key]?.view.unknown),
  );
}
