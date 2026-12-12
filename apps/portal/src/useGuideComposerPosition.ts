import { useLayoutEffect, useState } from "react";

type Point = { x: number; y: number };
type Size = { width: number; height: number };

/** The composer can use the space around the screenshot as well as the image. */
export function guideComposerPosition(view: Size, target: Point, composer: Size) {
  const inset = 12, gap = 26;
  const clamp = (value: number, max: number) => Math.max(inset, Math.min(value, max - inset));
  const left = clamp(target.x - composer.width / 2, view.width - composer.width);
  const top = clamp(target.y - composer.height / 2, view.height - composer.height);
  if (target.y >= 0 && target.y + gap + composer.height + inset <= view.height) return { left, top: target.y + gap };
  if (target.y <= view.height && target.y - gap - composer.height >= inset) return { left, top: target.y - gap - composer.height };
  if (target.x >= 0 && target.x + gap + composer.width + inset <= view.width) return { left: target.x + gap, top };
  if (target.x <= view.width && target.x - gap - composer.width >= inset) return { left: target.x - gap - composer.width, top };
  return { left, top: target.y < view.height / 2 ? view.height - composer.height - inset : inset };
}

export function useGuideComposerPosition() {
  const [element, setElement] = useState<HTMLDivElement | null>(null);
  useLayoutEffect(() => {
    if (!element) return;
    const stage = document.querySelector(".demo-draft-editor .demo-screen-stage");
    const marker = document.getElementById("demo-new-guide-marker");
    const place = () => {
      const rect = document.getElementById("demo-new-guide-marker")?.getBoundingClientRect();
      const view = { width: document.documentElement.clientWidth, height: window.innerHeight };
      const target = rect && rect.width ? { x: rect.left + rect.width / 2, y: rect.top + rect.height / 2 } : { x: view.width / 2, y: view.height / 2 };
      const position = guideComposerPosition(view, target, { width: element.offsetWidth, height: element.offsetHeight });
      element.style.setProperty("--guide-x", position.left + "px");
      element.style.setProperty("--guide-y", position.top + "px");
    };
    const observer = new ResizeObserver(place);
    observer.observe(element);
    if (stage) observer.observe(stage);
    if (marker?.parentElement) observer.observe(marker.parentElement);
    window.addEventListener("resize", place);
    window.addEventListener("scroll", place, true);
    place();
    return () => {
      window.removeEventListener("resize", place);
      window.removeEventListener("scroll", place, true);
      observer.disconnect();
    };
  }, [element]);
  return setElement;
}
