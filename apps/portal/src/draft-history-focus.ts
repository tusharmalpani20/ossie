import type { HistoryDirection } from "./draft-session-history";

/** A replay temporarily disables its toolbar trigger. Repair only that focus
 * loss; any later user input or focus destination takes precedence. */
export function preserveDraftHistoryFocus(direction: HistoryDirection): () => void {
  const invoker = document.activeElement;
  const scope = invoker?.closest<HTMLElement>(".draft-editor");
  if (!(invoker instanceof HTMLButtonElement) || invoker.dataset.historyDirection !== direction || !scope)
    return () => {};
  let lost = false, moved = false;
  const blur = () => { if (invoker.disabled) lost = true; };
  const focus = (event: FocusEvent) => {
    if (event.target !== document.body && event.target !== invoker) moved = true;
  };
  const pointer = (event: PointerEvent) => { if (event.target !== invoker) moved = true; };
  const key = () => { moved = true; };
  invoker.addEventListener("blur", blur);
  document.addEventListener("focusin", focus);
  document.addEventListener("pointerdown", pointer, true);
  document.addEventListener("keydown", key, true);
  return () => {
    invoker.removeEventListener("blur", blur);
    // Keep user-input listeners through the deferred render, so a user moving
    // focus while React reenables controls also cancels the repair.
    requestAnimationFrame(() => {
      document.removeEventListener("focusin", focus);
      document.removeEventListener("pointerdown", pointer, true);
      document.removeEventListener("keydown", key, true);
      if (!lost || moved || document.activeElement !== document.body || !scope.isConnected) return;
      const other = direction === "undo" ? "redo" : "undo";
      const candidates = [invoker, scope.querySelector<HTMLButtonElement>(`[data-history-direction="${other}"]`)];
      const target = candidates.find(button => button?.isConnected && !button.disabled && button.getClientRects().length)
        ?? scope.querySelector<HTMLHeadingElement>(".draft-editor-header h1");
      target?.focus({ preventScroll: true });
    });
  };
}
