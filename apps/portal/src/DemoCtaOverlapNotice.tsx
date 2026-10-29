import type { DemoCta } from "@ossie/shared";

export function DemoCtaOverlapNotice({ overlaps }: { overlaps: readonly DemoCta[] }) {
  if (!overlaps.length) return null;
  return <div className="content-note demo-cta-overlap-notice" role="status">
    <strong>Overlapping CTA buttons</strong>
    <p>This source rectangle overlaps {overlaps.map(cta => `“${cta.title}”`).join(", ")}. Buttons may hide one another.</p>
    <p>Move or resize this rectangle to separate them, or keep the overlap intentionally. Keyboard focus brings its button to the front.</p>
  </div>;
}
