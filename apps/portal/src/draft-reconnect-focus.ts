import { useEffect, useRef } from "react";

/** Restore only focus lost when a focused Retry disappears. Later user input
 * takes precedence, including focus deliberately moved elsewhere while waiting. */
export function preserveDraftReconnectFocus(invoker: HTMLButtonElement): (restore?: boolean) => void {
  const scope = invoker.closest<HTMLElement>(".draft-editor");
  if (document.activeElement !== invoker || !scope) return () => {};
  let moved = false, finished = false;
  const focus = (event: FocusEvent) => {
    if (event.target !== document.body && event.target !== invoker) moved = true;
  };
  const pointer = (event: PointerEvent) => {
    if (!(event.target instanceof Node) || !invoker.contains(event.target)) moved = true;
  };
  const key = () => { moved = true; };
  document.addEventListener("focusin", focus);
  document.addEventListener("pointerdown", pointer, true);
  document.addEventListener("keydown", key, true);
  return (restore = true) => {
    if (finished) return;
    finished = true;
    requestAnimationFrame(() => {
      document.removeEventListener("focusin", focus);
      document.removeEventListener("pointerdown", pointer, true);
      document.removeEventListener("keydown", key, true);
      if (!restore || moved || document.activeElement !== document.body || !scope.isConnected) return;
      scope.querySelector<HTMLHeadingElement>(".draft-editor-header h1")?.focus({ preventScroll: true });
    });
  };
}
/** Both editors cancel pending focus restoration when their room is retired. */
export function useDraftReconnectFocus(scope: string, visible: boolean, available: boolean) {
  const pending = useRef<{ scope: string; finish: (restore?: boolean) => void } | null>(null);
  useEffect(() => {
    const attempt = pending.current;
    if (!attempt || (attempt.scope === scope && available && visible)) return;
    attempt.finish(attempt.scope === scope && available);
    pending.current = null;
  }, [scope, visible, available]);
  useEffect(() => () => { pending.current?.finish(false); }, []);
  return (invoker: HTMLButtonElement) => {
    pending.current?.finish(false);
    pending.current = { scope, finish: preserveDraftReconnectFocus(invoker) };
  };
}
