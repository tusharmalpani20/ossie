import { useId, useState } from "react";
import type { DemoHighlight } from "@ossie/shared";
import "./demo-highlight-target.css";

/** A readable visual target has no activation or navigation behavior. */
export function DemoHighlightTarget({ highlight }: { highlight: DemoHighlight }) {
  const tooltipId = useId();
  const [dismissed, setDismissed] = useState(false);
  return <div className={`demo-highlight-target demo-highlight-${highlight.style} demo-highlight-${highlight.intensity} demo-highlight-color-${highlight.color}${dismissed ? " demo-highlight-dismissed" : ""}`}
    onPointerEnter={() => setDismissed(false)}
    onFocus={event => { if (!event.currentTarget.contains(event.relatedTarget)) setDismissed(false); }}
    onKeyDown={event => { if (event.key === "Escape") { event.preventDefault(); setDismissed(true); } }}>
    <div className="demo-highlight-rectangle" role="img" aria-label={highlight.title}
      tabIndex={0} aria-describedby={highlight.tooltip ? tooltipId : undefined}
      style={{ left: `${highlight.rect.x * 100}%`, top: `${highlight.rect.y * 100}%`, width: `${highlight.rect.width * 100}%`, height: `${highlight.rect.height * 100}%` }} />
    {highlight.tooltip && <div id={tooltipId} role="tooltip" tabIndex={0} className="demo-highlight-tooltip">{highlight.tooltip}</div>}
  </div>;
}
