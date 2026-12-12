import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { IconButton } from "@ossie/ui/components/icon-button";
import { GripVertical, Settings2, Trash2, X } from "lucide-react";
import type { DemoGuide, DemoGuideAppearance } from "@ossie/shared";
import type { GuidePoint } from "./demo-guide-position";
import { layoutGuideBubble, type GuideBubbleSide } from "./demo-guide-bubble-layout";
import { DemoGuideBody } from "./DemoGuideBody";
import "./demo-guide-bubble-editor.css";

const actionLabels = {
  next: "Next screen", finish: "Finish", none: "Stay here", url: "Open link",
  screen: "Jump to screen", chapter: "Jump to chapter",
};

type Props = {
  guide: DemoGuide;
  point: GuidePoint;
  appearance: DemoGuideAppearance;
  proposed: boolean;
  onFit: (adjusted: boolean, overlapsTarget: boolean, clipped: boolean) => void;
  editor?: ReactNode;
  onSettings?: () => void;
  onDismiss?: () => void;
  onDelete?: () => void;
  onPlaceBubble?: (side: DemoGuideAppearance["placement"]) => void;
  disabled?: boolean;
  settingsDisabled?: boolean;
  actionSummary?: string;
};

/** The author can use the margins around the image. Playback stays in image coordinates. */
export function DemoGuideBubble({ guide, point, appearance, proposed, onFit, editor, onSettings,
  onDismiss, onDelete, onPlaceBubble, disabled, settingsDisabled, actionSummary }: Props) {
  const bubble = useRef<HTMLDivElement>(null);
  const drag = useRef<Props["onPlaceBubble"]>(undefined);
  const [dragging, setDragging] = useState(false);
  const [side, setSide] = useState<GuideBubbleSide | null>(null);
  const [size, setSize] = useState({ width: 0, height: 0, bubbleWidth: 0, bubbleHeight: 0,
    imageWidth: 0, imageHeight: 0, x: 0, y: 0 });
  useLayoutEffect(() => {
    const element = bubble.current, stage = element?.parentElement;
    if (!element || !stage) return;
    const image = editor ? stage.querySelector<HTMLElement>(".demo-screen-image") : null;
    const measure = () => {
      const next = {
        width: image ? Math.max(stage.clientWidth, image.offsetWidth + 16) : stage.clientWidth,
        height: image ? image.offsetHeight + 16 : stage.clientHeight,
        imageWidth: image?.offsetWidth ?? stage.clientWidth,
        imageHeight: image?.offsetHeight ?? stage.clientHeight,
        x: image?.offsetLeft ?? 0, y: image?.offsetTop ?? 0,
        bubbleWidth: element.offsetWidth,
        bubbleHeight: element.scrollHeight + element.offsetHeight - element.clientHeight,
      };
      setSize(previous => Object.keys(next).every(key => previous[key as keyof typeof next] === next[key as keyof typeof next]) ? previous : next);
    };
    const observer = new ResizeObserver(measure);
    observer.observe(stage);
    observer.observe(element);
    if (image) observer.observe(image);
    measure();
    return () => observer.disconnect();
  }, [guide.id, guide.title, guide.body, !!editor]);

  const ready = size.width > 16 && size.height > 16 && size.bubbleWidth > 0 && size.bubbleHeight > 0;
  const anchor = { x: (size.x + point.x * size.imageWidth) / size.width, y: (size.y + point.y * size.imageHeight) / size.height };
  const layout = ready ? layoutGuideBubble(size, anchor, { width: size.bubbleWidth, height: size.bubbleHeight }, side ?? appearance.placement) : null;
  const docked = !!editor && !!layout && (layout.clipped || layout.overlapsTarget);
  const edge = layout ? { x: Math.min(layout.left + layout.width, Math.max(layout.left, layout.target.x)),
    y: Math.min(layout.top + layout.height, Math.max(layout.top, layout.target.y)) } : null;
  useEffect(() => {
    onFit(layout?.adjusted ?? false, !docked && !!layout?.overlapsTarget, !docked && !!layout?.clipped);
  }, [layout?.adjusted, layout?.overlapsTarget, layout?.clipped, docked, onFit]);

  const movable = !disabled && !settingsDisabled && !proposed && !!onPlaceBubble;
  function cancelDrag() {
    drag.current = undefined;
    setDragging(false);
    setSide(null);
  }
  useEffect(() => {
    if (!dragging) return;
    if (!movable || docked) { cancelDrag(); return; }
    const escape = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      event.preventDefault(); event.stopPropagation(); cancelDrag();
    };
    window.addEventListener("keydown", escape, true);
    window.addEventListener("blur", cancelDrag);
    return () => {
      window.removeEventListener("keydown", escape, true);
      window.removeEventListener("blur", cancelDrag);
    };
  }, [dragging, movable, docked]);
  return <>
    {layout && edge && !docked && appearance.pointerVisible && !layout.overlapsTarget &&
      <svg className="demo-guide-bubble-pointer" viewBox={`0 0 ${size.width} ${size.height}`}
        style={editor ? { width: size.width, height: size.height } : undefined} aria-hidden="true">
        <line x1={edge.x} y1={edge.y} x2={layout.target.x} y2={layout.target.y} />
      </svg>}
    <div ref={bubble} className={`demo-guide-bubble${editor ? " demo-guide-bubble-editor" : ""}`}
      data-docked={docked || undefined} role="region" tabIndex={editor ? undefined : 0}
      aria-label={`Guide instruction: ${guide.title}${proposed ? " · Unsaved local appearance" : ""}`}
      style={docked ? undefined : { left: layout?.left ?? 8, top: layout?.top ?? 8, maxHeight: editor ? undefined : layout?.height, visibility: ready ? "visible" : "hidden" }}
      onKeyDown={event => {
        if (event.key !== "Escape" || event.nativeEvent.isComposing) return;
        if (drag.current) cancelDrag();
        else if (!disabled) onDismiss?.();
      }}>
      {editor ? <>
        {editor}
        <div className="demo-guide-bubble-editor-actions"
          onPointerDownCapture={event => {
            // Blurring Markdown can reflow the bubble before the action fires.
            if (event.button === 0) event.preventDefault();
          }}>
          {movable && !docked ? <span aria-hidden="true" className="demo-guide-grip" title="Drag to reposition"
            onPointerDown={event => {
              if (!event.isPrimary || event.button !== 0) return;
              event.preventDefault();
              event.currentTarget.setPointerCapture(event.pointerId);
              drag.current = onPlaceBubble; setDragging(true);
            }}
            onPointerMove={event => {
              const stage = bubble.current?.parentElement;
              if (!event.isPrimary || !stage || !drag.current || !layout) return;
              const rect = stage.getBoundingClientRect();
              const dx = event.clientX - rect.left + stage.scrollLeft - layout.target.x;
              const dy = event.clientY - rect.top + stage.scrollTop - layout.target.y;
              setSide(Math.abs(dx) > Math.abs(dy) ? dx > 0 ? "right" : "left" : dy > 0 ? "bottom" : "top");
            }}
            onPointerUp={event => {
              if (!event.isPrimary) return;
              if (side && movable) drag.current?.(side);
              cancelDrag();
            }}
            onPointerCancel={cancelDrag} onLostPointerCapture={cancelDrag}>
            <GripVertical />
          </span> : <span />}
          <span className="demo-guide-action-summary" title={actionSummary}>
            {side ?? actionLabels[guide.destination.type]}<span className="sr-only"> {actionSummary}</span>
          </span>
          {onSettings && <IconButton density="compact" variant="neutral" label="Guide settings" disabled={settingsDisabled ?? disabled} onClick={onSettings}><Settings2 /></IconButton>}
          {onDelete && <IconButton density="compact" variant="neutral" label="Delete Guide" disabled={disabled} onClick={onDelete}><Trash2 /></IconButton>}
          {onDismiss && <IconButton density="compact" label="Close Guide" variant="neutral" disabled={disabled} onClick={onDismiss}><X /></IconButton>}
        </div>
      </> : <><strong>{guide.title}</strong>{guide.body && <DemoGuideBody body={guide.body} />}</>}
    </div>
  </>;
}
