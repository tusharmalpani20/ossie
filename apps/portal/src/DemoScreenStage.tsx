import { useEffect, useRef, useState } from "react";
import type { DemoScreen } from "@ossie/shared";
import { Button } from "@ossie/ui/components/button";
import { api } from "./api";
import { mediaError, type MediaAsset } from "./media-types";

type Props = {
  projectId: string;
  screen: DemoScreen;
  resetKey: string;
  onFailure: (reason: unknown) => Promise<boolean>;
};

/** Selection and generation changes remove the previous protected image immediately. */
export function DemoScreenStage(props: Props) {
  return <ScreenImage key={`${props.projectId}:${props.screen.id}:${props.screen.assetId}:${props.resetKey}`} {...props} />;
}

function ScreenImage({ projectId, screen, onFailure }: Props) {
  const [asset, setAsset] = useState<MediaAsset | null>(null);
  const [error, setError] = useState("");
  const [attempt, setAttempt] = useState(0);
  const [loaded, setLoaded] = useState(false);
  const failure = useRef(onFailure);
  failure.current = onFailure;
  const base = `/api/projects/${encodeURIComponent(projectId)}/media/${encodeURIComponent(screen.assetId)}`;
  useEffect(() => {
    let active = true;
    setAsset(null);
    setError("");
    setLoaded(false);
    void api<{ asset: MediaAsset }>(base).then(value => {
      if (!active) return;
      if (value.asset.id !== screen.assetId || value.asset.projectId !== projectId ||
        value.asset.width !== screen.width || value.asset.height !== screen.height)
        throw new Error("The screenshot dimensions could not be confirmed.");
      setAsset(value.asset);
    }).catch(async reason => {
      if (!active) return;
      try { if (await failure.current(reason)) return; }
      catch (authority) { reason = authority; }
      if (active) setError(mediaError(reason));
    });
    return () => { active = false; };
  }, [base, attempt, projectId, screen.assetId, screen.width, screen.height]);
  return <figure className="demo-screen-stage">
    {error ? <div className="content-image-error" role="status">
      <strong>Screenshot unavailable</strong>
      <p>{error} Screen labels and captured Guide positions are retained.</p>
      <Button variant="neutral" onClick={() => setAttempt(value => value + 1)}>Retry screenshot</Button>
    </div> : !asset ? <div className="content-skeleton" role="status" aria-label="Loading Screen screenshot"><div /><div /><div /></div> : <>
      <div className="demo-screen-image" style={{ aspectRatio: `${screen.width} / ${screen.height}`, maxWidth: `${480 * screen.width / screen.height}px` }}>
        <img src={`${base}/${asset.mimeType === "image/gif" ? "thumbnail" : "original"}?v=${attempt}`} alt={screen.altText}
          onLoad={() => setLoaded(true)} onError={() => {
            setLoaded(false);
            setError("The protected image could not be loaded.");
            // Image failures have no HTTP status; refresh content authority before retaining the fallback.
            void failure.current(new Error("The protected image could not be loaded.")).catch(() => {});
          }} />
        {loaded && screen.overlays.map((guide, index) => <span key={guide.id} className="demo-guide-point"
          style={{ left: `${guide.point.x * 100}%`, top: `${guide.point.y * 100}%` }}
          role="img" aria-label={`Captured Guide ${index + 1}: ${guide.accessibleText}`}>{index + 1}</span>)}
      </div>
      <figcaption>{loaded ? "Screenshot fits the stage without cropping." : "Loading screenshot…"}
        {asset.mimeType === "image/gif" && " GIF shown as a still."}</figcaption>
    </>}
  </figure>;
}
