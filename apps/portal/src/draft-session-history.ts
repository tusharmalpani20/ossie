import * as Y from "yjs";
import {
  ActorDraftUndo,
  decodeDraft,
  type DocumentBlockPlacement,
} from "@ossie/shared";

type StackItem = Y.UndoManager["undoStack"][number];
export type MoveHistory = {
  operationId: string;
  blockId: string;
  before: DocumentBlockPlacement;
  after: DocumentBlockPlacement;
  revision: number;
  generation: number;
};
type Entry =
  { type: "native"; item: StackItem } | { type: "move"; move: MoveHistory };
export type HistoryDirection = "undo" | "redo";

/** One chronology; a native action never crosses an intervening server move. */
export class DraftSessionHistory {
  readonly undo: Entry[] = [];
  readonly redo: Entry[] = [];
  unavailable = "";
  busy = false;
  private replaying = false;
  private readonly added = ({ stackItem }: { stackItem: StackItem }) => {
    if (this.replaying) return;
    this.drop(this.redo.splice(0));
    this.undo.push({ type: "native", item: stackItem });
    this.trim();
    this.unavailable = "";
    this.changed();
  };
  constructor(
    readonly actor: ActorDraftUndo,
    private readonly changed: () => void,
  ) {
    actor.manager.on("stack-item-added", this.added);
  }
  private drop(entries: Entry[]) {
    const items = entries.flatMap((entry) =>
      entry.type === "native" ? [entry.item] : [],
    );
    const manager = this.actor.manager;
    manager.undoStack = manager.undoStack.filter(
      (item) => !items.includes(item),
    );
    manager.redoStack = manager.redoStack.filter(
      (item) => !items.includes(item),
    );
    this.actor.releaseDiscardedEntries(items);
  }
  private trim() {
    this.drop(
      this.undo.splice(
        0,
        Math.max(0, this.undo.length + this.redo.length - 100),
      ),
    );
  }
  confirmMove(move: MoveHistory) {
    this.actor.stopCapturing();
    this.drop(this.redo.splice(0));
    this.undo.push({ type: "move", move });
    this.trim();
    this.unavailable = "";
    this.changed();
  }
  /** Scratch state retains original IDs/deleted payloads; preflight never edits the live room. */
  private preflight(item: StackItem, direction: HistoryDirection) {
    const scratch = new Y.Doc({ gc: false });
    let manager: Y.UndoManager | null = null;
    try {
      Y.applyUpdate(scratch, Y.encodeStateAsUpdate(this.actor.doc));
      // Yjs 13.6.33 doesn't encode transient resurrection pointers. Preserve them
      // by public struct IDs so nested body histories preflight like the live doc.
      scratch.transact((transaction) => {
        for (const structs of this.actor.doc.store.clients.values())
          for (const struct of structs) {
            if (!(struct instanceof Y.Item) || !struct.redone) continue;
            const copy = Y.getItemCleanStart(transaction, struct.id);
            Y.getItemCleanEnd(
              transaction,
              scratch.store,
              Y.createID(struct.id.client, struct.id.clock + struct.length - 1),
            );
            if (copy instanceof Y.Item)
              copy.redone = Y.createID(
                struct.redone.client,
                struct.redone.clock,
              );
          }
      });
      manager = new Y.UndoManager(scratch.getMap("draft"));
      const copy = { ...item, meta: new Map() };
      if (direction === "undo") manager.undoStack = [copy];
      else manager.redoStack = [copy];
      const result = direction === "undo" ? manager.undo() : manager.redo();
      if (!result) return false;
      decodeDraft(Y.encodeStateAsUpdate(scratch));
      return true;
    } catch {
      return false;
    } finally {
      manager?.destroy();
      scratch.destroy();
    }
  }
  async run(
    direction: HistoryDirection,
    move: (
      entry: MoveHistory,
      direction: HistoryDirection,
    ) => Promise<MoveHistory>,
  ) {
    if (this.busy) return;
    const from = this[direction],
      to = direction === "undo" ? this.redo : this.undo;
    const entry = from.at(-1);
    if (!entry) return;
    this.busy = true;
    this.unavailable = "";
    this.changed();
    try {
      if (entry.type === "move") {
        const receipt = await move(entry.move, direction);
        // Keep the original semantic orientation while advancing its inverse guard.
        entry.move = {
          ...entry.move,
          operationId: receipt.operationId,
          revision: receipt.revision,
        };
      } else {
        if (!this.preflight(entry.item, direction)) {
          this.unavailable =
            "This action cannot be applied to the current Draft. It remains in your history. You can explicitly skip it.";
          return;
        }
        const manager = this.actor.manager;
        const oldUndo = manager.undoStack.filter((item) => item !== entry.item);
        const oldRedo = manager.redoStack.filter((item) => item !== entry.item);
        this.replaying = true;
        try {
          manager.undoStack = direction === "undo" ? [entry.item] : [];
          manager.redoStack = direction === "redo" ? [entry.item] : [];
          this.actor.stopCapturing();
          const popped = direction === "undo" ? manager.undo() : manager.redo();
          const inverse = (
            direction === "undo" ? manager.redoStack : manager.undoStack
          ).at(-1);
          if (!popped || !inverse)
            throw new Error("This action is no longer available.");
          entry.item = inverse;
        } finally {
          const generatedUndo = manager.undoStack,
            generatedRedo = manager.redoStack;
          manager.undoStack = [...oldUndo, ...generatedUndo];
          manager.redoStack = [...oldRedo, ...generatedRedo];
          this.replaying = false;
        }
      }
      from.pop();
      to.push(entry);
    } catch (reason) {
      if (entry.type === "move")
        this.unavailable = `${reason instanceof Error ? reason.message : "The move cannot be reversed."} The action remains in history; you can explicitly skip it.`;
      throw reason;
    } finally {
      this.busy = false;
      this.changed();
    }
  }
  skip(direction: HistoryDirection) {
    if (this.busy || !this.unavailable) return;
    const entry = this[direction].pop();
    if (entry) this.drop([entry]);
    this.unavailable = "";
    this.changed();
  }
  destroy() {
    this.actor.manager.off("stack-item-added", this.added);
  }
}
