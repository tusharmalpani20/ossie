/** A returned action can move after an image finishes laying out. Keep only
 * that existing focus visible; never reclaim it after the user moves on. */
export function keepScreenshotReturnVisible(target: HTMLButtonElement): () => void {
  let stopped = false;
  const current = () => target.isConnected && document.activeElement === target
    && document.hasFocus() && document.visibilityState === "visible";
  const reveal = () => {
    if (!stopped && current()) target.scrollIntoView({ block: "nearest", inline: "nearest", behavior: "instant" });
  };
  const intersection = new IntersectionObserver(entries => {
    if (entries.some(entry => entry.intersectionRatio < 1)) reveal();
  }, { threshold: 1 });
  // Intrinsic image reflow can move a focused control out of view before the
  // browser delivers its intersection update. Check the owning layout before paint.
  const resize = new ResizeObserver(() => {
    const { top, right, bottom, left } = target.getBoundingClientRect();
    if (top < -1 || left < -1 || right > innerWidth + 1 || bottom > innerHeight + 1) reveal();
  });
  const stop = () => {
    if (stopped) return;
    stopped = true;
    intersection.disconnect();
    resize.disconnect();
    target.removeEventListener("blur", stop);
    window.removeEventListener("blur", stop);
    for (const event of ["keydown", "pointerdown", "wheel", "touchstart"])
      document.removeEventListener(event, stop, true);
  };
  if (!current()) return stop;
  intersection.observe(target);
  const layout = target.closest("[data-document-block-id], .draft-screenshot-panel");
  if (layout) resize.observe(layout);
  target.addEventListener("blur", stop);
  window.addEventListener("blur", stop);
  for (const event of ["keydown", "pointerdown", "wheel", "touchstart"])
    document.addEventListener(event, stop, { capture: true, passive: true });
  return stop;
}
