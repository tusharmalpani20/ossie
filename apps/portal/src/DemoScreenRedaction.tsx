import { useEffect, useRef } from "react";
import type { DemoScreenshotScreen } from "@ossie/shared";
import { beforeNavigateEvent } from "./navigation";
import { MediaRedactionDialog } from "./MediaRedactionDialog";
import type { MediaAsset } from "./media-types";
import { matchesDemoRedaction } from "./demo-redaction";
import "./media-detail.css";

/** Creating the copy and applying it to the draft are distinct, independently recoverable operations. */
export function DemoScreenRedaction({ projectId, source, unavailable, onClose, onReview, onFailure, finalFocus }: {
  projectId: string;
  source: DemoScreenshotScreen;
  unavailable: string;
  onClose: () => void;
  onReview: (copy: MediaAsset) => void;
  onFailure: (error: unknown) => Promise<boolean>;
  finalFocus: () => HTMLElement | null;
}) {
  const asset = { ...source, id: source.assetId, projectId };
  const busy = useRef(false);
  const handingOff = useRef(false);
  useEffect(() => {
    const guard = (event: Event) => { if (busy.current) event.preventDefault(); };
    const unload = (event: BeforeUnloadEvent) => {
      if (busy.current) { event.preventDefault(); event.returnValue = ""; }
    };
    window.addEventListener(beforeNavigateEvent, guard);
    window.addEventListener("beforeunload", unload);
    return () => {
      window.removeEventListener(beforeNavigateEvent, guard);
      window.removeEventListener("beforeunload", unload);
    };
  }, []);
  return <MediaRedactionDialog asset={asset} demo={{ unavailable, validCopy: copy => matchesDemoRedaction(asset, copy) }}
    authorityError="" checkAuthority={async () => !(await onFailure(new Error("Couldn’t load the original screenshot.")).catch(() => true))}
    onBusy={value => { busy.current = value; }} onClose={onClose}
    onOpenCopy={(_id, copy) => { handingOff.current = true; onReview(copy); }}
    finalFocus={() => handingOff.current ? false : finalFocus()} />;
}
