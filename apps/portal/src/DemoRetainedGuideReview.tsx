import type { DemoDraft, DemoGuide } from "@ossie/shared";
import { DemoGuideBody } from "./DemoGuideBody";
import { describeDemoGuideDestination } from "./demo-guide-destination-description";
import { describeGuideAppearance } from "./demo-guide-appearance-description";

/** Complete saved payload, shared by Guide and whole-parent destructive reviews. */
export function DemoRetainedGuideReview({ draft, guide }: { draft: DemoDraft; guide: DemoGuide }) {
  const destination = describeDemoGuideDestination(draft, guide.id);
  return <div className="demo-retained-guide-review">
    <p><strong>Title:</strong> <span className="demo-guide-body">{guide.title}</span></p>
    <p><strong>Accessible text:</strong> <span className="demo-guide-body">{guide.accessibleText}</span></p>
    <p><strong>Point:</strong> X {(guide.point.x * 100).toFixed(1)}% · Y {(guide.point.y * 100).toFixed(1)}%</p>
    <p><strong>Action:</strong> Click · {guide.enabled ? "Enabled" : "Disabled"}</p>
    <p><strong>Destination:</strong> {destination.choice} → {destination.target}</p>
    {guide.appearance && <p><strong>Appearance:</strong> {describeGuideAppearance(guide.appearance)}</p>}
    {destination.error && <p className="form-error">{destination.error}</p>}
    <div><strong>Body (optional):</strong><DemoGuideBody body={guide.body} /></div>
  </div>;
}
