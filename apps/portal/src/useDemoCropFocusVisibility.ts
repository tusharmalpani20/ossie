import { useLayoutEffect, type RefObject } from "react";

const intersects = (a: DOMRect, b: DOMRect) => Math.min(a.right, b.right) > Math.max(a.left, b.left)
  && Math.min(a.bottom, b.bottom) > Math.max(a.top, b.top);
const contained = (a: DOMRect, b: DOMRect) => a.left >= b.left && a.right <= b.right && a.top >= b.top && a.bottom <= b.bottom;

/** Cropped pixels cannot scroll into view: exclude only wholly clipped tab stops.
 * A contained Note body keeps its ordinary internal focus-scrolling behavior. */
export function useDemoCropFocusVisibility({ active, scopeKey, plane, clip, viewport }: {
  active: boolean; scopeKey: string;
  plane: RefObject<HTMLDivElement | null>; clip: RefObject<HTMLDivElement | null>; viewport: RefObject<HTMLDivElement | null>;
}) {
  useLayoutEffect(() => {
    const source = plane.current, boundary = clip.current, fallback = viewport.current;
    if (!active || !source || !boundary || !fallback) return;
    const originals = new Map<HTMLElement, string | null>();
    let alive = true, frame = 0;
    const restore = (element: HTMLElement) => {
      const value = originals.get(element);
      if (value === undefined) return;
      if (value === null) element.removeAttribute("tabindex"); else element.setAttribute("tabindex", value);
      originals.delete(element);
    };
    const measure = () => {
      frame = 0;
      if (!alive || !source.isConnected || !boundary.isConnected || !fallback.isConnected) return;
      const crop = boundary.getBoundingClientRect();
      for (const element of originals.keys()) if (!source.contains(element)) restore(element);
      for (const element of source.querySelectorAll<HTMLElement>('a[href],button,input,select,textarea,[tabindex]')) {
        if (!originals.has(element) && element.tabIndex < 0) continue;
        const body = element.closest<HTMLElement>(".demo-text-note-body");
        const ordinaryBodyScroll = !!body && contained(body.getBoundingClientRect(), crop);
        const visible = ordinaryBodyScroll || [...element.getClientRects()].some(rect => intersects(rect, crop));
        if (visible) restore(element);
        else {
          if (!originals.has(element)) originals.set(element, element.getAttribute("tabindex"));
          element.setAttribute("tabindex", "-1");
          if (document.activeElement === element && source.contains(element)) fallback.focus({ preventScroll: true });
        }
      }
    };
    const queue = () => { if (alive && !frame) frame = requestAnimationFrame(measure); };
    const resize = new ResizeObserver(queue);
    resize.observe(source); resize.observe(boundary);
    const children = new MutationObserver(queue);
    children.observe(source, { childList: true, characterData: true, subtree: true, attributes: true,
      attributeFilter: ["style", "class", "hidden", "href", "disabled"] });
    // Appearance is owned by existing ancestor scopes, rather than the source plane.
    const appearance = new MutationObserver(queue);
    for (let ancestor: HTMLElement | null = source.parentElement; ancestor; ancestor = ancestor.parentElement)
      appearance.observe(ancestor, { attributes: true, attributeFilter: ["data-ossie-theme", "data-ossie-font-pair"] });
    source.addEventListener("scroll", queue, true);
    source.addEventListener("focusin", queue);
    document.fonts.addEventListener("loadingdone", queue);
    void document.fonts.ready.then(queue);
    measure();
    return () => {
      alive = false; cancelAnimationFrame(frame); resize.disconnect(); children.disconnect(); appearance.disconnect();
      source.removeEventListener("scroll", queue, true); source.removeEventListener("focusin", queue);
      document.fonts.removeEventListener("loadingdone", queue);
      for (const element of [...originals.keys()]) restore(element);
    };
  }, [active, scopeKey, plane, clip, viewport]);
}
