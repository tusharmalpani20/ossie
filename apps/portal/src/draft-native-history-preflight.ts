import * as Y from "yjs";
import {
  ActorDraftUndo,
  decodeDraft,
  createDraftUndoDeleteFilter,
  documentDividerRecords,
  documentGifRecords,
  documentHeaderRecords,
  documentCalloutRecords,
  documentStepRecords,
  documentSectionRecords,
} from "@ossie/shared";
import { nativeDemoBoundary } from "./draft-demo-native-boundary";
import {
  nativeTextBoundary,
  nativeStepBoundary,
  nativeCalloutBoundary,
  nativeHeaderBoundary,
  nativeDividerBoundary,
  nativeGifBoundary,
  nativeSectionBoundary,
} from "./draft-native-structure-boundary";

/** Scratch state retains original IDs/deleted payloads; preflight never edits the live room. */
export function preflightDraftNativeHistory(
  actor: ActorDraftUndo,
  item: Y.UndoManager["undoStack"][number],
  direction: "undo" | "redo",
) {
  const scratch = new Y.Doc({ gc: false });
  let manager: Y.UndoManager | null = null;
  try {
    Y.applyUpdate(scratch, Y.encodeStateAsUpdate(actor.doc));
    // Yjs 13.6.33 doesn't encode transient resurrection pointers. Preserve them
    // by public struct IDs so nested body histories preflight like the live doc.
    scratch.transact((transaction) => {
      for (const structs of actor.doc.store.clients.values())
        for (const struct of structs) {
          if (!(struct instanceof Y.Item) || !struct.redone) continue;
          const copy = Y.getItemCleanStart(transaction, struct.id);
          Y.getItemCleanEnd(
            transaction,
            scratch.store,
            Y.createID(struct.id.client, struct.id.clock + struct.length - 1),
          );
          if (copy instanceof Y.Item)
            copy.redone = Y.createID(struct.redone.client, struct.redone.clock);
        }
    });
    manager = new Y.UndoManager(scratch.getMap("draft"), {
      // Cloned Items keep the actor's original IDs; scratch Redo allocates its own.
      deleteFilter: createDraftUndoDeleteFilter(
        new Set([actor.doc.clientID, scratch.clientID]),
      ),
    });
    const beforeDemo = nativeDemoBoundary(scratch);
    const before = nativeTextBoundary(scratch);
    const beforeSections = nativeSectionBoundary(scratch);
    const beforeSteps = nativeStepBoundary(scratch);
    const beforeCallouts = nativeCalloutBoundary(scratch);
    const beforeHeaders = nativeHeaderBoundary(scratch);
    const beforeDividers = nativeDividerBoundary(scratch);
    const beforeGifs = nativeGifBoundary(scratch);
    const copy = { ...item, meta: new Map() };
    if (direction === "undo") manager.undoStack = [copy];
    else manager.redoStack = [copy];
    const result = direction === "undo" ? manager.undo() : manager.redo();
    if (!result) return false;
    decodeDraft(Y.encodeStateAsUpdate(scratch));
    if (
      JSON.stringify(beforeDemo) !== JSON.stringify(nativeDemoBoundary(scratch))
    )
      return false;
    const after = nativeTextBoundary(scratch);
    // Native history cannot alter server-managed lifecycle flags or hidden bodies.
    for (const record of before) {
      const next = after.find((candidate) => candidate.id === record.id);
      if (
        (!next && (record.managed || record.deleted)) ||
        (next &&
          (next.managed !== record.managed ||
            next.deleted !== record.deleted ||
            (record.managed &&
              (JSON.stringify(next.mapIdentity) !==
                JSON.stringify(record.mapIdentity) ||
                JSON.stringify(next.bodyIdentity) !==
                  JSON.stringify(record.bodyIdentity)))))
      )
        return false;
      if (record.deleted && JSON.stringify(next) !== JSON.stringify(record))
        return false;
    }
    if (
      after.some(
        (record) =>
          record.managed &&
          !before.some((previous) => previous.id === record.id),
      )
    )
      return false;
    documentDividerRecords(scratch);
    // Legacy native Text insertions may change adjacent neighbors without moving
    // a Divider. Only disappearing/appearing unmanaged Text IDs may be ignored;
    // every surviving block and the Divider's Section/identity stay fixed.
    const ignoredText = new Set<string>();
    for (const records of [before, after])
      for (const record of records) {
        const other = records === before ? after : before;
        if (
          !record.managed &&
          !record.deleted &&
          !other.some((next) => next.id === record.id)
        )
          ignoredText.add(record.id);
      }
    const projectDividers = (
      records: ReturnType<typeof nativeDividerBoundary>,
    ) =>
      records.map((record) => ({
        ...record,
        membership: record.membership.map((member) => ({
          ...member,
          order: member.order.filter((id) => !ignoredText.has(id)),
        })),
      }));
    if (
      JSON.stringify(projectDividers(beforeDividers)) !==
      JSON.stringify(projectDividers(nativeDividerBoundary(scratch)))
    )
      return false;
    documentGifRecords(scratch);
    if (
      JSON.stringify(projectDividers(beforeGifs)) !==
      JSON.stringify(projectDividers(nativeGifBoundary(scratch)))
    )
      return false;
    documentHeaderRecords(scratch);
    if (
      JSON.stringify(beforeHeaders) !==
      JSON.stringify(nativeHeaderBoundary(scratch))
    )
      return false;
    documentCalloutRecords(scratch);
    if (
      JSON.stringify(beforeCallouts) !==
      JSON.stringify(nativeCalloutBoundary(scratch))
    )
      return false;
    documentStepRecords(scratch);
    if (
      JSON.stringify(beforeSteps) !==
      JSON.stringify(nativeStepBoundary(scratch))
    )
      return false;
    documentSectionRecords(scratch);
    const afterSections = nativeSectionBoundary(scratch);
    if (JSON.stringify(beforeSections) !== JSON.stringify(afterSections))
      return false;
    return true;
  } catch {
    return false;
  } finally {
    manager?.destroy();
    scratch.destroy();
  }
}
