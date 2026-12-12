import type { KeyboardEvent } from "react";

/** Reuse the same disabled and operation guards as the visible toolbar.
 * Leave native input, crop and dialog shortcuts to their own editors. */
export function demoEditorShortcut(event: KeyboardEvent<HTMLElement>) {
  if (event.defaultPrevented || event.repeat || event.altKey || !(event.metaKey || event.ctrlKey)) return;
  const target = event.target;
  if (!(target instanceof HTMLElement) || !event.currentTarget.contains(target) ||
      target.closest("input,textarea,select,[contenteditable],[role=dialog],[role=combobox],[role=menu],.demo-crop-editor")) return;
  const key = event.key.toLowerCase();
  const selector = key === "z" ? `[data-history-direction="${event.shiftKey ? "redo" : "undo"}"]`
    : key === "y" && !event.shiftKey ? '[data-history-direction="redo"]'
    : null;
  const action = selector && event.currentTarget.querySelector<HTMLButtonElement>(selector);
  if (!action || action.disabled || !action.getClientRects().length) return;
  event.preventDefault();
  action.click();
}
