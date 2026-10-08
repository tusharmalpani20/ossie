import { useEffect, useId, useRef, useState } from "react";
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
export function DemoHighlightTarget({ highlight, onSelect, onInspect, onEditPosition, selected, disabled }: { highlight: DemoHighlight; onSelect?: () => void; onInspect?: () => void; onEditPosition?: () => void; selected?: boolean; disabled?: boolean }) {
  const tooltipId = useId(), target = useRef<HTMLElement | null>(null), stage = useRef<HTMLDivElement>(null);
  const [dismissed, setDismissed] = useState(false), [hoverOpen, setHoverOpen] = useState(false);
  useEffect(() => {
    if (!highlight.tooltip) { setHoverOpen(false); return; }
    if (!hoverOpen) return;
    // Actionable siblings remain above the transparent travel area. Observe
    // coordinates rather than DOM leave events, which also fire over those siblings.
    const moved = (event: PointerEvent) => {
      const bounds = stage.current?.getBoundingClientRect();
      if (!bounds || event.clientX < bounds.left || event.clientX >= bounds.right || event.clientY < bounds.top || event.clientY >= bounds.bottom) setHoverOpen(false);
    };
    const leftWindow = (event: PointerEvent) => { if (event.relatedTarget === null) setHoverOpen(false); };
    const blurred = () => setHoverOpen(false);
    const escaped = (event: KeyboardEvent) => {
      if (event.key !== "Escape" || event.defaultPrevented || dismissed || stage.current?.contains(document.activeElement) || document.activeElement?.closest('[role="tooltip"]')) return;
      // Pointer disclosure does not steal focus from a control elsewhere.
      setDismissed(true);
    };
    window.addEventListener("pointermove", moved, { passive: true });
    window.addEventListener("pointerout", leftWindow, { passive: true });
    window.addEventListener("blur", blurred);
    window.addEventListener("keydown", escaped);
    return () => { window.removeEventListener("pointermove", moved); window.removeEventListener("pointerout", leftWindow); window.removeEventListener("blur", blurred); window.removeEventListener("keydown", escaped); };
  }, [hoverOpen, dismissed, highlight.tooltip]);
  const horizontal = hitAxis(highlight.rect.x, highlight.rect.width), vertical = hitAxis(highlight.rect.y, highlight.rect.height);
  return <div ref={stage} className={`demo-highlight-target demo-highlight-${highlight.style} demo-highlight-${highlight.intensity} demo-highlight-color-${highlight.color}${hoverOpen ? " demo-highlight-hover-open" : ""}${dismissed ? " demo-highlight-dismissed" : ""}`}
    onFocus={event => { if (!event.currentTarget.contains(event.relatedTarget)) setDismissed(false); }}
    onKeyDown={event => {
      if (event.key !== "Escape" || !highlight.tooltip || dismissed) return;
      event.preventDefault(); event.stopPropagation(); setDismissed(true);
      // Moving within this target does not reopen the tooltip. It needs actual
      // focus/pointer departure and re-entry; focus never remains hidden inside it.
      if (event.target !== target.current) target.current?.focus();
    }}>
    {onSelect ? <Button ref={element => { target.current = element; }} variant="noShadow" size="icon" type="button"
      className="demo-highlight-hit" aria-label={`Select Highlight: ${highlight.title}`} aria-pressed={!!selected}
      disabled={disabled} aria-describedby={highlight.tooltip ? tooltipId : undefined}
      data-demo-overlay-id={highlight.id}
      onFocus={() => { if (!disabled) onSelect(); }} onClick={onEditPosition ? onSelect : onInspect ?? onSelect}
      onDoubleClick={() => { if (!disabled) onEditPosition?.(); }}
      onKeyDown={event => {
        if (event.key === "F2" && !event.altKey && !event.ctrlKey && !event.metaKey && !event.shiftKey && !disabled && onEditPosition) {
          event.preventDefault(); onEditPosition();
        }
      }}
      onPointerEnter={() => { if (!highlight.tooltip || disabled) return; if (!hoverOpen) setDismissed(false); setHoverOpen(true); }}
      style={{ left: horizontal.start, top: vertical.start, width: horizontal.extent, height: vertical.extent, background: "transparent", border: 0, padding: 0, boxShadow: "none" }} />
      : <div ref={element => { target.current = element; }} className="demo-highlight-hit" role="img"
        onPointerEnter={() => { if (!highlight.tooltip) return; if (!hoverOpen) setDismissed(false); setHoverOpen(true); }} aria-label={highlight.title}
        tabIndex={0} aria-describedby={highlight.tooltip ? tooltipId : undefined}
        style={{ left: horizontal.start, top: vertical.start, width: horizontal.extent, height: vertical.extent }} />}
    <div className="demo-highlight-rectangle" aria-hidden="true"
      style={{ left: `${highlight.rect.x * 100}%`, top: `${highlight.rect.y * 100}%`, width: `${highlight.rect.width * 100}%`, height: `${highlight.rect.height * 100}%`, ...(onSelect && selected ? { outline: "3px solid var(--focus-ring)", outlineOffset: "2px" } : {}) }} />
    {highlight.tooltip && <div id={tooltipId} role="tooltip" tabIndex={onSelect && disabled ? -1 : 0} className="demo-highlight-tooltip">{highlight.tooltip}</div>}
  </div>;
}
