import type { DocumentBlockPlacement } from "@ossie/shared";
import { Button } from "@ossie/ui/components/button";

/** Only supported insertion choices are exposed at this exact reviewed gap. */
export function DocumentInsertionActions({ anchor, first = false, disabled, onText, onStep, onHeader, onDivider, onGif, onCallout, onCapture, captureDisabled }: {
  anchor: DocumentBlockPlacement;
  first?: boolean;
  disabled: boolean;
  captureDisabled?: boolean;
  onCapture: (anchor: DocumentBlockPlacement) => void;
  onText: (anchor: DocumentBlockPlacement) => void;
  onStep: (anchor: DocumentBlockPlacement) => void;
  onGif: (anchor: DocumentBlockPlacement) => void;
  onDivider: (anchor: DocumentBlockPlacement) => void;
  onHeader: (anchor: DocumentBlockPlacement) => void;
  onCallout: (type: "tip" | "alert", anchor: DocumentBlockPlacement) => void;
}) {
  const suffix = first ? "" : anchor.previousBlockId ? " after this block" : " at start of Section";
  return <div className="document-insertion-actions">
    <Button variant="neutral" disabled={disabled || captureDisabled} onClick={() => onCapture(anchor)}>Capture{suffix}</Button>
    <Button variant="neutral" disabled={disabled} onClick={() => onStep(anchor)}>{first ? "Add first Step" : `Add Step${suffix}`}</Button>
    <Button data-first-document-text={first ? "" : undefined} variant="neutral" disabled={disabled} onClick={() => onText(anchor)}>{first ? "Add first Text block" : `Add Text${suffix}`}</Button>
    <Button variant="neutral" disabled={disabled} onClick={() => onGif(anchor)}>Add GIF{suffix}</Button>
    <Button variant="neutral" disabled={disabled} onClick={() => onDivider(anchor)}>Add Divider{suffix}</Button>
    <Button variant="neutral" disabled={disabled} onClick={() => onHeader(anchor)}>Add Header{suffix}</Button>
    <Button variant="neutral" disabled={disabled} onClick={() => onCallout("tip", anchor)}>Add Tip{suffix}</Button>
    <Button variant="neutral" disabled={disabled} onClick={() => onCallout("alert", anchor)}>Add Alert{suffix}</Button>
  </div>;
}
