import { editDraftLabel, getDraftLabel, type ActorDraftUndo, type DraftLabelPath } from "@ossie/shared";

type Action = Extract<DraftLabelPath, { type: "guide" | "cta" }>;

/** A matching name follows the visible label. Keep custom names independent even
 * when a partial edit temporarily matches them. Re-evaluate on the next focus. */
export function editActionTitle(undo: ActorDraftUndo, path: Action, value: string, custom: { current: string | null }) {
  const { doc } = undo;
  const name = { ...path, field: "accessibleText" as const };
  const before = getDraftLabel(doc, path).toString();
  if (custom.current === path.id || getDraftLabel(doc, name).toString() !== before) {
    custom.current = path.id;
    return undo.edit(path, value);
  }
  if (value === before) return false;
  // Both labels share one native update and one Undo group.
  return doc.transact(() => {
    const changed = undo.edit(path, value);
    if (changed) editDraftLabel(doc, name, value, undo.origin);
    return changed;
  }, undo.origin);
}
