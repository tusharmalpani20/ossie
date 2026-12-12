/** Keep a content identity across layouts. Pixel offsets change as the cards reflow. */
export function visibleDocumentNode(root: HTMLElement | null, selected?: string) {
  if (!root) return;
  const toolbar = root.querySelector<HTMLElement>('.draft-editor-header, .saved-document-bar, .document-draft-preview-actions');
  const top = Math.max(0, toolbar?.getBoundingClientRect().bottom ?? 0);
  const title = root.querySelector<HTMLElement>('.document-editor-canvas-title, .saved-document-intro, .document-draft-preview-heading h1');
  // At the end a short card can never reach the top, so prefer an explicit
  // Contents destination over a taller preceding card while both are in view.
  const preferred = selected ?? root.querySelector<HTMLElement>('[data-reader-current]')?.dataset.readerCurrent
    ?? root.querySelector<HTMLElement>('[data-canvas-selected="true"]')?.dataset.documentBlockId;
  const atTitle = title && title.getBoundingClientRect().bottom > (root.matches('.document-reader') ? 0 : top);
  if (atTitle && !preferred) return;
  let best: string | undefined;
  let mostVisible = 0;
  for (const element of root.querySelectorAll<HTMLElement>('[data-document-block-id], [data-reader-node], .document-editor-section-topline')) {
    const rect = element.getBoundingClientRect();
    const height = Math.min(rect.bottom, innerHeight) - Math.max(rect.top, top);
    const id = element.dataset.documentBlockId ?? element.dataset.readerNode ?? element.parentElement?.dataset.canvasSection;
    if (height > 0 && preferred === id) return id;
    if (height > mostVisible) { mostVisible = height; best = id; }
  }
  return atTitle ? undefined : best;
}

export function canvasNode(id: string) {
  const key = CSS.escape(id);
  return document.querySelector<HTMLElement>(id === 'draft' ? '.document-editor-canvas-header'
    : `[data-document-block-id="${key}"], [data-canvas-section="${key}"] .document-editor-section-topline`);
}

/** Images before the destination may still be decoding on entry. Let the user's
 * first gesture take over immediately, even if another image then finishes. */
export function revealDocumentNode(node: HTMLElement) {
  const root = node.closest<HTMLElement>('.saved-document-reading, .document-editor-canvas');
  const align = () => node.scrollIntoView({ block: 'start', behavior: 'instant' });
  align();
  if (!root || !root.querySelector('img')) return;
  const controller = new AbortController();
  const observer = new ResizeObserver(() => {
    if (node.isConnected) align();
    else done();
  });
  function done() {
    observer.disconnect();
    controller.abort();
    clearTimeout(timeout);
  }
  const timeout = window.setTimeout(done, 2000);
  observer.observe(root);
  for (const name of ['keydown', 'pointerdown', 'wheel', 'touchstart']) {
    window.addEventListener(name, done, { capture: true, passive: true, signal: controller.signal });
  }
}
