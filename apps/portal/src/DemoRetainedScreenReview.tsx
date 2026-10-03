import type { DemoDraft, DemoScreen } from "@ossie/shared";
import { DemoScreenStage } from "./DemoScreenStage";
import { describeDemoGuideDestination } from "./demo-guide-destination-description";
import { DemoGuideBody } from "./DemoGuideBody";

/** The same complete retained screenshot/Guide details appear in Screen and Chapter reviews. */
export function DemoRetainedScreenReview({ projectId, draft, screen, onFailure }: {
  projectId: string; draft: DemoDraft; screen: DemoScreen;
  onFailure: (reason: unknown) => Promise<boolean>;
}) {
  return <>
    <div className="demo-deletion-media"><DemoScreenStage projectId={projectId} screen={screen} resetKey={JSON.stringify(screen)} onFailure={onFailure} />
      <div><p>Screenshot {screen.width} × {screen.height}</p><p><strong>Screenshot description:</strong> {screen.altText}</p></div></div>
    {screen.overlays.length ? <><strong>{screen.overlays.length} captured {screen.overlays.length === 1 ? "Guide" : "Guides"} retained with this Screen</strong>
      <ol>{screen.overlays.map(guide => <li key={guide.id}><strong>{guide.title}</strong><p>Accessible text: {guide.accessibleText}</p>
        <DemoGuideBody body={guide.body} />
        <p>{describeDemoGuideDestination(draft, guide.id).choice} · {describeDemoGuideDestination(draft, guide.id).target} · Click · Enabled</p>
        <p>Position {guide.point.x * 100}% across, {guide.point.y * 100}% down</p></li>)}</ol></>
      : <p>No Overlays on this Screen.</p>}
  </>;
}
