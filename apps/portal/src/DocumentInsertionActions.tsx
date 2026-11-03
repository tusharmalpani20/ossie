import type { DocumentBlockPlacement } from "@ossie/shared";
import { Button } from "@ossie/ui/components/button";
import { DocumentInsertionIcon, DocumentInsertionMenu } from "./DocumentInsertionMenu";

/** Only supported insertion choices are exposed at this exact reviewed gap. */
export function DocumentInsertionActions({ anchor, first = false, disabled, onText, onStep, onHeader, onDivider, onGif, onCallout, onCapture, captureDisabled, onSection }: {
  anchor: DocumentBlockPlacement;
  first?: boolean;
  disabled: boolean;
  captureDisabled?: boolean;
  onSection?: (anchor: DocumentBlockPlacement) => void;
  onCapture: (anchor: DocumentBlockPlacement) => void;
  onText: (anchor: DocumentBlockPlacement) => void;
  onStep: (anchor: DocumentBlockPlacement) => void;
  onGif: (anchor: DocumentBlockPlacement) => void;
  onDivider: (anchor: DocumentBlockPlacement) => void;
  onHeader: (anchor: DocumentBlockPlacement) => void;
  onCallout: (type: "tip" | "alert", anchor: DocumentBlockPlacement) => void;
}) {
  if (first) return <div className="document-insertion-actions">
    <DocumentInsertionMenu anchor={anchor} first disabled={disabled} name="to this Document"
      captureDisabled={captureDisabled} onCapture={onCapture} onStep={onStep} onText={onText} onGif={onGif}
      onDivider={onDivider} onHeader={onHeader} onCallout={onCallout} onSection={onSection} />
  </div>;
  const suffix = first ? "" : anchor.previousBlockId ? " after this block" : " at start of Section";
  return <div className="document-insertion-actions">
    <Button disabled={disabled} onClick={() => onStep(anchor)}><DocumentInsertionIcon kind="step" />{first ? "Add first Step" : `Add Step${suffix}`}</Button>
    <Button variant="neutral" disabled={disabled || captureDisabled} onClick={() => onCapture(anchor)}><DocumentInsertionIcon kind="capture" />Capture{suffix}</Button>
    <DocumentInsertionMenu anchor={anchor} first={first} supportingOnly disabled={disabled}
      name={first ? "to this Document" : anchor.previousBlockId ? "after this block" : "at start of Section"}
      captureDisabled={captureDisabled} onCapture={onCapture} onStep={onStep} onText={onText} onGif={onGif}
      onDivider={onDivider} onHeader={onHeader} onCallout={onCallout} onSection={onSection} />
  </div>;
}
