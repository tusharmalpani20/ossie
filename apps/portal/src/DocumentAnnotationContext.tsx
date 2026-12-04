import { useLayoutEffect, useRef, useState, type ReactNode, type RefObject } from "react";
import type { DocumentAnnotation, DocumentCrop } from "@ossie/shared";

type Anchor = { left: number; top: number | null };

export function DocumentAnnotationContext({ mark, stageRef, crop, children }: {
  mark: DocumentAnnotation;
  stageRef: RefObject<HTMLDivElement | null>;
  crop?: DocumentCrop;
  children: ReactNode;
}) {
  const card = useRef<HTMLDivElement>(null);
  const [anchor, setAnchor] = useState<Anchor>({ left: 0, top: null });
  const x = mark.type === "arrow" ? Math.max(mark.x, mark.endX) : mark.x + mark.width;
  const y = mark.type === "arrow" ? Math.max(mark.y, mark.endY) : mark.y + mark.height;
  useLayoutEffect(() => {
    const panel = card.current, stage = stageRef.current;
    const viewport = stage?.parentElement, area = viewport?.parentElement;
    if (!panel || !stage || !viewport || !area) return;
    const gap = 14;
    const place = () => {
      const source = stage.getBoundingClientRect();
      const visible = viewport.getBoundingClientRect();
      const bounds = area.getBoundingClientRect();
      const panelSize = panel.getBoundingClientRect();
      const markRight = Math.max(visible.left, Math.min(visible.right, source.left + source.width * x));
      const markBottom = Math.max(visible.top, Math.min(visible.bottom, source.top + source.height * y));
      const left = Math.max(0, Math.min(bounds.width - panelSize.width, markRight - bounds.left + gap));
      const beside = markRight + gap + panelSize.width <= bounds.right && panelSize.height <= visible.height;
      const below = markBottom + gap + panelSize.height <= visible.bottom;
      const top = beside
        ? Math.max(visible.top, Math.min(markBottom + gap, visible.bottom - panelSize.height)) - bounds.top
        : below ? markBottom - bounds.top + gap : null;
      setAnchor(previous => previous.left === left && previous.top === top ? previous : { left, top });
    };
    const observer = new ResizeObserver(place);
    observer.observe(stage);
    observer.observe(viewport);
    observer.observe(area);
    observer.observe(panel);
    place();
    return () => observer.disconnect();
  }, [stageRef, x, y, crop]);
  return <div
    ref={card}
    className="document-annotation-context"
    data-positioned={anchor.top !== null}
    style={anchor.top === null ? { marginLeft: anchor.left } : { left: anchor.left, top: anchor.top }}
    onKeyDown={event => {
      // Keep label editing shortcuts local to the input.
      if (event.target instanceof HTMLInputElement) event.stopPropagation();
    }}
  >{children}</div>;
}
