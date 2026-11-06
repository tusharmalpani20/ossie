import type { DemoOverlayDragHandlers } from "./useDemoOverlayDrag";
import { useId } from "react";
import { Button } from "@ossie/ui/components/button";
import type { DemoHighlight } from "@ossie/shared";
import "./demo-highlight-target.css";

/** Fit only the hit area: saved visual geometry remains exact, even at corners.
 * CSS percentages adapt to stage zoom without measuring or storing rendered pixels.
 * A stage smaller than 44px uses its available size rather than overflowing it. */
function hitAxis(start: number, size: number) {
  const extent = `min(100%, max(44px, ${size * 100}%))`;
  const half = `min(50%, max(22px, ${size * 50}%))`;
  return { extent, start: `clamp(0px, calc(${(start + size / 2) * 100}% - ${half}), calc(100% - ${extent}))` };
}

/** Playback stays passive; editor selection never activates a destination. */
export function DemoHighlightTarget({ highlight, onSelect, onInspect, onEditPosition, selected, disabled, drag }: { drag?: DemoOverlayDragHandlers; highlight: DemoHighlight; onSelect?: () => void; onInspect?: () => void; onEditPosition?: () => void; selected?: boolean; disabled?: boolean }) {
  const descriptionId = useId();
  const horizontal = hitAxis(highlight.rect.x, highlight.rect.width), vertical = hitAxis(highlight.rect.y, highlight.rect.height);
  return <div className={`demo-highlight-target demo-highlight-${highlight.style} demo-highlight-${highlight.intensity} demo-highlight-color-${highlight.color}`}>
    {onSelect ? <Button variant="noShadow" size="icon" type="button"
      className="demo-highlight-hit" aria-label={`Select Highlight: ${highlight.title}`} aria-pressed={!!selected}
      disabled={disabled} aria-describedby={highlight.tooltip ? descriptionId : undefined}
      data-demo-overlay-id={highlight.id} {...drag}
      onFocus={() => { if (!disabled) onSelect(); }} onClick={onEditPosition ? onSelect : onInspect ?? onSelect}
      onDoubleClick={() => { if (!disabled) (onInspect ?? onEditPosition)?.(); }}
      onKeyDown={event => {
        drag?.onKeyDown?.(event); if (event.defaultPrevented) return;
        if (event.key === "F2" && !event.altKey && !event.ctrlKey && !event.metaKey && !event.shiftKey && !disabled && onEditPosition) {
          event.preventDefault(); (onInspect ?? onEditPosition)();
        }
      }}
      style={{ left: horizontal.start, top: vertical.start, width: horizontal.extent, height: vertical.extent, background: "transparent", border: 0, padding: 0, boxShadow: "none" }} />
      : <div className="demo-highlight-hit" role="img" aria-label={highlight.title}
        tabIndex={0} aria-describedby={highlight.tooltip ? descriptionId : undefined}
        style={{ left: horizontal.start, top: vertical.start, width: horizontal.extent, height: vertical.extent }} />}
    <div className="demo-highlight-rectangle" aria-hidden="true"
      style={{ left: `${highlight.rect.x * 100}%`, top: `${highlight.rect.y * 100}%`, width: `${highlight.rect.width * 100}%`, height: `${highlight.rect.height * 100}%`, ...(onSelect && selected ? { outline: "3px solid var(--focus-ring)", outlineOffset: "2px" } : {}) }} />
    {/* Retain authored context for assistive technology without a hover popup. */}
    {highlight.tooltip && <span id={descriptionId} className="sr-only">{highlight.tooltip}</span>}
  </div>;
}
