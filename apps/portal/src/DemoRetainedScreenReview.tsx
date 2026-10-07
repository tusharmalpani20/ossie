import type { DemoDraft, DemoScreen } from "@ossie/shared";
import { DemoScreenStage } from "./DemoScreenStage";
import { DemoRetainedGuideReview } from "./DemoRetainedGuideReview";

/** The same complete retained screenshot/Guide details appear in Screen and Chapter reviews. */
export function DemoRetainedScreenReview({ projectId, draft, screen, onFailure }: {
  projectId: string; draft: DemoDraft; screen: DemoScreen;
  onFailure: (reason: unknown) => Promise<boolean>;
}) {
  return <>
    <div className="demo-deletion-media"><DemoScreenStage projectId={projectId} screen={screen} resetKey={JSON.stringify(screen)} onFailure={onFailure} />
      {!("cardKind" in screen) && <div><p>Screenshot {screen.width} × {screen.height}</p><p><strong>Screenshot description:</strong> {screen.altText}</p></div>}</div>
    {screen.overlays.length ? <><strong>{screen.overlays.length} {screen.overlays.some(overlay=>overlay.type!=="guide") ? screen.overlays.length === 1 ? "Overlay" : "Overlays" : screen.overlays.length === 1 ? "Guide" : "Guides"} retained with this Screen</strong>
      <ol>{screen.overlays.map(guide => <li key={guide.id}><DemoRetainedGuideReview draft={draft} guide={guide} cardAction={"cardKind" in screen} /></li>)}</ol></>
      : <p>No Overlays on this Screen.</p>}
  </>;
}
