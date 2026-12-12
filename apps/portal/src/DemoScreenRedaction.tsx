import { useRef } from "react";
import type { DemoScreenshotScreen } from "@ossie/shared";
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
  const handingOff = useRef(false);
  return <MediaRedactionDialog asset={asset} demo={{ unavailable, validCopy: copy => matchesDemoRedaction(asset, copy) }}
    authorityError="" checkAuthority={async () => !(await onFailure(new Error("Couldn’t load the original screenshot.")).catch(() => true))}
    onClose={onClose}
    onOpenCopy={(_id, copy) => { handingOff.current = true; onReview(copy); }}
    finalFocus={() => handingOff.current ? false : finalFocus()} />;
}
