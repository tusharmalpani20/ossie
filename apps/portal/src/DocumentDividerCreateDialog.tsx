import './document-option-dialog.css';
import { ArrowLeft, Plus } from 'lucide-react';
import { IconButton } from '@ossie/ui/components/icon-button';
import { DocumentDivider } from "./DocumentDivider";
import { useRef, useState } from "react";
import type { DocumentDraft, DocumentBlockPlacement } from "@ossie/shared";
import { Button } from "@ossie/ui/components/button";
import {
  Dialog, DialogContent, DialogTitle, DialogDescription,
} from "@ossie/ui/components/dialog";
import { documentBlockName } from "./document-block-name";
import type { StructureView } from "./draft-structure-controller";

function sectionSnapshot(draft: DocumentDraft, sectionId: string) {
  const section = draft.sections.find(section => section.id === sectionId);
  return section ? {
    id: section.id,
    title: section.title,
    blocks: section.blocks.map(block => ({
      id: block.id, title: documentBlockName(block),
    })),
  } : null;
}
export function DocumentDividerCreateDialog({
  draft, placement, state, onCreate, onCheck, onReview, onClose,
}: {
  draft: DocumentDraft;
  placement: DocumentBlockPlacement;
  state: StructureView;
  onCreate: (placement: DocumentBlockPlacement) => Promise<void>;
  onCheck: () => void;
  onReview: () => void;
  onClose: () => void;
}) {
  const [snapshot, setSnapshot] = useState(() => sectionSnapshot(draft, placement.sectionId));
  const [reviewed, setReviewed] = useState(() => ({ ...placement }));
  const [error, setError] = useState("");
  const confirmed = useRef(false);
  const trigger = useRef(document.activeElement as HTMLElement | null);
  const title = useRef<HTMLHeadingElement>(null);
  const current = sectionSnapshot(draft, placement.sectionId);
  const changed = JSON.stringify(snapshot?.blocks.map(block => block.id)) !==
    JSON.stringify(current?.blocks.map(block => block.id));
  const anchorMissing = !current || (placement.previousBlockId !== null &&
    !current.blocks.some(block => block.id === placement.previousBlockId));
  const locked = state.pending || state.unknown;
  const previous = snapshot?.blocks.find(block => block.id === reviewed.previousBlockId);
  const next = snapshot?.blocks.find(block => block.id === reviewed.nextBlockId);
  const label = "Divider";
  function reviewPosition() {
    if (!current || locked || anchorMissing) return;
    const position = placement.previousBlockId === null ? 0 :
      current.blocks.findIndex(block => block.id === placement.previousBlockId) + 1;
    setSnapshot(current);
    setReviewed({
      sectionId: current.id,
      previousBlockId: current.blocks[position - 1]?.id ?? null,
      nextBlockId: current.blocks[position]?.id ?? null,
    });
    setError("");
    onReview();
  }
  function submit() {
    if (locked || changed || state.conflict || anchorMissing) return;
    setError("");
    void onCreate(reviewed).then(() => {
      confirmed.current = true;
      onClose();
    }).catch(reason => setError(
      reason instanceof Error ? reason.message : `The ${label} could not be added.`,
    ));
  }
  return (
    <Dialog open onOpenChange={open => { if (!open && !locked) onClose(); }}>
      <DialogContent
        className="document-section-create-dialog document-option-dialog"
        initialFocus={title}
        finalFocus={() => confirmed.current ? false : trigger.current?.isConnected ? trigger.current : null}
        showCloseButton={!locked}
      >
        <header className="document-option-header"><DialogTitle ref={title} tabIndex={-1}>
          Add a Divider
        </DialogTitle>
        <DialogDescription>
          {state.unknown
            ? "The result is not confirmed. Check this exact attempt before adding another block."
            : "The Divider will appear at this position. You can move it afterward."}
        </DialogDescription>
      </header>
      <div className="document-option-body">
        <DocumentDivider />
        <p className="content-note" role="status">
          Proposed {label} in “{snapshot?.title || "the reviewed Section"}”,{" "}
          {previous ? `after “${previous.title}”` : "at the start"}
          {next ? ` and before “${next.title}”` : ", at the end"}.
        </p>
        {changed && (
          <p className="form-error" role="alert">
            The block order changed. Your reviewed position is retained. Review before submitting.
          </p>
        )}
        {anchorMissing && (
          <p className="form-error" role="alert">
            The selected position is no longer available. Cancel and choose another position.
          </p>
        )}
        {(error || state.error) && <p className="form-error" role="alert">{error || state.error}</p>}
        {(changed || state.conflict) && (
          <Button variant="neutral" disabled={locked || anchorMissing} onClick={reviewPosition}>
            Review current position
          </Button>
        )}
        {state.unknown && (
          <Button variant="neutral" disabled={state.pending} onClick={onCheck}>
            Check {label} status
          </Button>
        )}
        </div>
      <div className="document-dialog-actions document-option-footer">
          <IconButton variant="neutral" disabled={locked} onClick={onClose} label={"Cancel"}><ArrowLeft aria-hidden="true" /></IconButton>
          <IconButton disabled={locked || changed || state.conflict || anchorMissing} onClick={submit} label={state.pending ? `Adding ${label}…` : `Add ${label}`}><Plus aria-hidden="true" /></IconButton>
        </div>
      </DialogContent>
    </Dialog>
  );
}
