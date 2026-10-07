import { Button } from "@ossie/ui/components/button";
import type { StructureView } from "./draft-structure-controller";

/** Read recovery does not freeze editing; an uncertain inverse does. */
export function DraftCaptureBatchHistoryStatus({ source, inverse, checkSource, checkInverse,
  dismissInverse, unavailable, direction, busy, skip }: {
  source: StructureView;
  inverse: StructureView;
  checkSource: () => Promise<void> | undefined;
  checkInverse: () => Promise<void> | undefined;
  dismissInverse: () => void;
  unavailable: string;
  direction: "undo" | "redo";
  busy: boolean;
  skip: () => void;
}) {
  return <>
    {source.pending && <p className="draft-editor-status" role="status">Preparing captured steps for your Undo history…</p>}
    {source.error && <div className="ossie-alert" role="alert">
      <p>{source.error}</p>
      <p>Check whether this capture is available for Undo. Checking does not change the Draft.</p>
      <Button variant="neutral" disabled={source.pending} onClick={() => void checkSource()}>Check capture Undo availability</Button>
    </div>}
    {inverse.pending && !inverse.unknown && <p className="draft-editor-status" role="status">Confirming captured-step {direction === "undo" ? "Undo" : "Redo"}…</p>}
    {inverse.unknown && <div className="ossie-alert" role="alert">
      <p>{inverse.error || "The captured-step history change is not yet confirmed."}</p>
      <p>Check the same change before editing again. Checking does not submit another Undo or Redo.</p>
      <Button variant="neutral" disabled={inverse.pending} onClick={() => void checkInverse()}>Check capture history status</Button>
    </div>}
    {inverse.error && !inverse.unknown && !unavailable && <div className="ossie-alert" role="alert">
      <p>{inverse.error}</p>
      <Button variant="neutral" disabled={busy} onClick={dismissInverse}>Dismiss capture history error</Button>
    </div>}
    {unavailable && <div className="ossie-alert" role="alert">
      <p>{unavailable}</p>
      <Button variant="neutral" disabled={busy} onClick={skip}>Skip unavailable {direction === "undo" ? "Undo" : "Redo"} action</Button>
    </div>}
  </>;
}
