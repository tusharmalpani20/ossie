import { useLayoutEffect, useRef } from "react";
import { Button } from "@ossie/ui/components/button";
import { Input } from "@ossie/ui/components/input";
import type { DemoGuide } from "@ossie/shared";
import type { useDemoGuidePosition } from "./useDemoGuidePosition";
import { formatGuidePercent } from "./demo-guide-position";

export function DemoGuidePositionFields({ guide, position, disabled }: {
  guide: DemoGuide;
  position: ReturnType<typeof useDemoGuidePosition>;
  disabled: boolean;
}) {
  const xInput = useRef<HTMLInputElement>(null), yInput = useRef<HTMLInputElement>(null);
  const invalidFocus = useRef<{ guideId: string; field: "x" | "y" } | null>(null);
  useLayoutEffect(() => {
    const request = invalidFocus.current;
    invalidFocus.current = null;
    if (!request || request.guideId !== guide.id || !position.invalid[request.field]) return;
    const input = request.field === "x" ? xInput.current : yInput.current;
    if (!input?.isConnected || input.disabled) return;
    // The error changes field height. Reveal its label/input/error after commit,
    // once per rejected Apply; retained invalid state must not steal later focus.
    input.focus({ preventScroll: true });
    input.closest(".draft-label-field")?.scrollIntoView({ block: "center", inline: "nearest" });
  });
  const displayedPoint = position.preview ?? guide.point;
  const values = position.fields ?? { x: formatGuidePercent(displayedPoint.x), y: formatGuidePercent(displayedPoint.y) };
  return <section className="demo-guide-position-fields" aria-labelledby="demo-guide-position-title">
    <h3 id="demo-guide-position-title">Guide position</h3>
    <p>Move the point on the screenshot or enter precise percentages below.</p>
    <div className="demo-guide-coordinate-fields">
      {(["x", "y"] as const).map(field => <div className="draft-label-field" key={field}>
        <label htmlFor={`demo-guide-${field}`}>{field.toUpperCase()} position (%)</label>
        <Input ref={field === "x" ? xInput : yInput} id={`demo-guide-${field}`} type="text" inputMode="decimal"
          value={values[field]} disabled={disabled} aria-invalid={position.invalid[field]}
          aria-describedby={`demo-guide-percent-help${position.invalid[field] ? ` demo-guide-${field}-error` : ""}`}
          onChange={event => position.edit(field, event.target.value)} />
        {position.invalid[field] && <p className="form-error" id={`demo-guide-${field}-error`}>Use a number from 0 to 100.</p>}
      </div>)}
    </div>
    <small id="demo-guide-percent-help">0–100% of the screenshot. Apply commits both coordinates together; changes save automatically.</small>
    {position.stale && <p>Current position: X {formatGuidePercent(guide.point.x)}%, Y {formatGuidePercent(guide.point.y)}%. Your proposal is retained above.</p>}
    {position.error && <p className="form-error" role="alert">{position.error}</p>}
    {position.stale && <Button variant="neutral" disabled={disabled} onClick={position.reviewCurrent}>Review current position</Button>}
    <Button disabled={disabled || !position.fields || position.stale || position.invalid.x || position.invalid.y} onClick={() => {
      if (!position.applyFields()) {
        const x = Number(values.x), y = Number(values.y);
        if (!values.x.trim() || !Number.isFinite(x) || x < 0 || x > 100) invalidFocus.current = { guideId: guide.id, field: "x" };
        else if (!values.y.trim() || !Number.isFinite(y) || y < 0 || y > 100) invalidFocus.current = { guideId: guide.id, field: "y" };
      }
    }}>Apply position</Button>
    {position.fields && <Button variant="neutral" onClick={position.cancelFields}>Cancel position proposal</Button>}
  </section>;
}
