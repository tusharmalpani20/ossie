import { useLayoutEffect, useState } from "react";

type Point = { x: number; y: number };
type Size = { width: number; height: number };

// Park focus inside the dialog before its focused button or field unmounts.
// Otherwise the dialog's own focus recovery can override the next field.
export function switchComposerView(discard: boolean, change: (value: boolean) => void, initialFocus: () => HTMLElement | null) {
  const dialog = document.activeElement?.closest<HTMLElement>('[role="dialog"]');
  dialog?.focus({ preventScroll: true });
  change(discard);
  requestAnimationFrame(() => {
    if (dialog && !dialog.isConnected) return;
    if (discard) dialog?.querySelector<HTMLElement>('[data-keep-editing]')?.focus();
    else initialFocus()?.focus();
  });
}

/** The composer can use the space around the screenshot as well as the image. */
export function guideComposerPosition(view: Size, target: Point, composer: Size, bounds?: Size) {
  const inset = 12;
  const gapX = 26 + (bounds?.width ?? 0) / 2, gapY = 26 + (bounds?.height ?? 0) / 2;
  const clamp = (value: number, max: number) => Math.max(inset, Math.min(value, max - inset));
  const left = clamp(target.x - composer.width / 2, view.width - composer.width);
  const top = clamp(target.y - composer.height / 2, view.height - composer.height);
  if (target.y >= 0 && target.y + gapY + composer.height + inset <= view.height) return { left, top: target.y + gapY };
  if (target.y <= view.height && target.y - gapY - composer.height >= inset) return { left, top: target.y - gapY - composer.height };
  if (target.x >= 0 && target.x + gapX + composer.width + inset <= view.width) return { left: target.x + gapX, top };
  if (target.x <= view.width && target.x - gapX - composer.width >= inset) return { left: target.x - gapX - composer.width, top };
  return { left, top: target.y < view.height / 2 ? view.height - composer.height - inset : inset };
}

export function useGuideComposerPosition(rectangleSelector?: string) {
  const [root, setElement] = useState<HTMLDivElement | null>(null);
  useLayoutEffect(() => {
    const element = root?.closest<HTMLElement>('[role="dialog"]');
    if (!element) return;
    const stage = document.querySelector(".demo-draft-editor .demo-screen-stage");
    const anchor = () => rectangleSelector ? stage?.querySelector(rectangleSelector) : document.getElementById("demo-new-guide-marker");
    const place = () => {
      const rect = anchor()?.getBoundingClientRect();
      const view = { width: document.documentElement.clientWidth, height: window.innerHeight };
      const target = rect && rect.width ? { x: rect.left + rect.width / 2, y: rect.top + rect.height / 2 } : { x: view.width / 2, y: view.height / 2 };
      const position = guideComposerPosition(view, target, { width: element.offsetWidth, height: element.offsetHeight }, rectangleSelector ? rect : undefined);
      element.style.setProperty("--guide-x", position.left + "px");
      element.style.setProperty("--guide-y", position.top + "px");
      // Move a phone sheet above the target only when it would otherwise hide it.
      element.toggleAttribute("data-sheet-above", !!rect && rect.bottom + 12 > view.height - element.offsetHeight &&
        rect.top >= element.offsetHeight + 12);
    };
    const observer = new ResizeObserver(place);
    observer.observe(element);
    if (stage) observer.observe(stage);
    const marker = anchor();
    if (marker?.parentElement) observer.observe(marker.parentElement);
    window.addEventListener("resize", place);
    window.addEventListener("scroll", place, true);
    place();
    return () => {
      window.removeEventListener("resize", place);
      window.removeEventListener("scroll", place, true);
      observer.disconnect();
    };
  }, [root, rectangleSelector]);
  return setElement;
}
