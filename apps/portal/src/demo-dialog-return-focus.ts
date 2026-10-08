/** A menu invoker can disappear while its reviewed operation is open. */
export function demoDialogReturnFocus(invoker: HTMLElement | null): HTMLElement | null {
  if (invoker?.isConnected && invoker.getClientRects().length) return invoker;
  const heading = document.getElementById("demo-selected-heading");
  // Dialog restores focus without scrolling. Expose the fallback selection
  // after a tall review has moved it outside the viewport.
  heading?.scrollIntoView({ block: "center" });
  return heading;
}
