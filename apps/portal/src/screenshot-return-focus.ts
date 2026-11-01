/** A returned action can move after an image finishes laying out. Keep only
 * that existing focus visible; never reclaim it after the user moves on. */
export function keepScreenshotReturnVisible(target: HTMLButtonElement): () => void {
  let frame = 0, stopped = false;
  const current = () => target.isConnected && document.activeElement === target
    && document.hasFocus() && document.visibilityState === "visible";
  const observer = new IntersectionObserver(entries => {
    if (stopped || frame || !entries.some(entry => entry.intersectionRatio < 1)) return;
    frame = requestAnimationFrame(() => {
      frame = 0;
      if (!stopped && current()) target.scrollIntoView({ block: "nearest", inline: "nearest", behavior: "instant" });
    });
  }, { threshold: 1 });
  const stop = () => {
    if (stopped) return;
    stopped = true;
    cancelAnimationFrame(frame); observer.disconnect();
    target.removeEventListener("blur", stop);
    window.removeEventListener("blur", stop);
    for (const event of ["keydown", "pointerdown", "wheel", "touchstart"])
      document.removeEventListener(event, stop, true);
  };
  if (!current()) return stop;
  observer.observe(target);
  target.addEventListener("blur", stop);
  window.addEventListener("blur", stop);
  for (const event of ["keydown", "pointerdown", "wheel", "touchstart"])
    document.addEventListener(event, stop, { capture: true, passive: true });
  return stop;
}
