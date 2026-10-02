import Collaboration from "@tiptap/extension-collaboration";
import { Plugin } from "@tiptap/pm/state";
import { ySyncPluginKey, yUndoPlugin, yUndoPluginKey } from "@tiptap/y-tiptap";
import type * as Y from "yjs";

/** Editor views borrow the room's manager; only room disposal destroys it. */
export function borrowedBodyUndo(manager: Y.UndoManager) {
  const original = yUndoPlugin({ undoManager: manager });
  return new Plugin({
    key: yUndoPluginKey,
    state: original.spec.state,
    view(view) {
      const binding = ySyncPluginKey.getState(view.state).binding;
      const added = ({
        stackItem,
      }: {
        stackItem: (typeof manager.undoStack)[number];
      }) => {
        if (binding)
          stackItem.meta.set(
            binding,
            yUndoPluginKey.getState(view.state).prevSel,
          );
      };
      const popped = ({
        stackItem,
      }: {
        stackItem: (typeof manager.undoStack)[number];
      }) => {
        if (binding)
          binding.beforeTransactionSelection =
            stackItem.meta.get(binding) || binding.beforeTransactionSelection;
      };
      manager.on("stack-item-added", added);
      manager.on("stack-item-popped", popped);
      return {
        destroy() {
          manager.off("stack-item-added", added);
          manager.off("stack-item-popped", popped);
          for (const item of [...manager.undoStack, ...manager.redoStack])
            item.meta.delete(binding);
        },
      };
    },
  });
}
export function bodyCollaboration(
  fragment: Y.XmlFragment,
  manager: Y.UndoManager,
  boundary: () => void = () => manager.stopCapturing(),
  history: { undo: () => void; redo: () => void } = {
    undo: () => {
      manager.undo();
    },
    redo: () => {
      manager.redo();
    },
  },
) {
  return Collaboration.extend({
    addProseMirrorPlugins() {
      return (this.parent?.() ?? []).map((plugin) =>
        plugin.spec.key === yUndoPluginKey ? borrowedBodyUndo(manager) : plugin,
      );
    },
    addKeyboardShortcuts() {
      const format = (action: () => void) => {
        boundary();
        action();
        boundary();
        return true;
      };
      return {
        "Mod-b": () =>
          format(() => {
            this.editor.commands.toggleBold();
          }),
        "Mod-i": () =>
          format(() => {
            this.editor.commands.toggleItalic();
          }),
        "Mod-Alt-0": () =>
          format(() => {
            this.editor.commands.setParagraph();
          }),
        "Mod-Alt-2": () =>
          format(() => {
            this.editor.commands.toggleHeading({ level: 2 });
          }),
        "Mod-Alt-3": () =>
          format(() => {
            this.editor.commands.toggleHeading({ level: 3 });
          }),
        "Mod-Shift-7": () =>
          format(() => {
            this.editor.commands.toggleOrderedList();
          }),
        "Mod-Shift-8": () =>
          format(() => {
            this.editor.commands.toggleBulletList();
          }),
        "Mod-z": () => {
          boundary();
          history.undo();
          boundary();
          return true;
        },
        "Mod-Shift-z": () => {
          boundary();
          history.redo();
          boundary();
          return true;
        },
        "Mod-y": () => {
          boundary();
          history.redo();
          boundary();
          return true;
        },
      };
    },
  }).configure({ fragment, yUndoOptions: { undoManager: manager } });
}
