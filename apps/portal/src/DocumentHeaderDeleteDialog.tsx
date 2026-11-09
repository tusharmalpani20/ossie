import { useRef, useState } from "react";
import { documentBlockPlacement, type DocumentBlockPlacement, type DocumentDraft, type DocumentHeader as SavedHeader } from "@ossie/shared";
import { Button } from "@ossie/ui/components/button";
import { IconButton } from "@ossie/ui/components/icon-button";
import { CancelChangesActionIcon, DeleteActionIcon } from "@ossie/ui/components/ossie-action-icons";
import { Dialog, DialogContent, DialogTitle, DialogDescription } from "@ossie/ui/components/dialog";
import { DocumentHeader } from "./DocumentHeader";
import { documentBlockName } from "./document-block-name";
import type { StructureView } from "./draft-structure-controller";
import "./document-header-delete.css";
import "./document-delete-dialog.css";
import "./document-option-dialog.css";


export type HeaderDeletionReview = { headerId: string; header: SavedHeader; draft: DocumentDraft; revision: number; placement: DocumentBlockPlacement };
export function DocumentHeaderDeleteDialog({ draft, reviewed, state, trigger, onDelete, onRefresh, onCheck, onClose }: {
  draft: DocumentDraft;
  reviewed: HeaderDeletionReview;
  state: StructureView;
  trigger: HTMLElement | null;
  onDelete: (review: HeaderDeletionReview) => Promise<void>;
  onRefresh: () => Promise<void>;
  onCheck: () => void;
  onClose: () => void;
}) {
  const [error, setError] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const confirmed = useRef(false), title = useRef<HTMLHeadingElement>(null);
  const section = reviewed.draft.sections.find(section => section.id === reviewed.placement.sectionId);
  const previous = section?.blocks.find(block => block.id === reviewed.placement.previousBlockId);
  const next = section?.blocks.find(block => block.id === reviewed.placement.nextBlockId);
  const currentSection = draft.sections.find(section => section.blocks.some(block => block.id === reviewed.headerId));
  const currentHeader = currentSection?.blocks.find(block => block.id === reviewed.headerId);
  const missing = currentHeader?.type !== "header";
  const changed = !missing && (currentHeader.title !== reviewed.header.title || JSON.stringify(documentBlockPlacement(draft, reviewed.headerId)) !== JSON.stringify(reviewed.placement));
  const locked = state.pending || state.unknown;
  const needsReview = changed || state.conflict;
  function submit() {
    if (locked || missing || needsReview) return;
    setError("");
    setSubmitting(true);
    void onDelete(reviewed).then(() => {
      confirmed.current = true;
      onClose();
    }).catch(reason => setError(reason instanceof Error ? reason.message : "The Header could not be deleted."))
      .finally(() => setSubmitting(false));
  }
  function refresh() {
    if (locked || missing) return;
    setError("");
    void onRefresh().catch(reason => setError(reason instanceof Error ? reason.message : "The current position could not be reviewed."));
  }
  return <Dialog open onOpenChange={open => { if (!open && !locked) onClose(); }}>
    <DialogContent className="document-option-dialog document-delete-compact document-section-create-dialog document-header-delete-dialog"
      initialFocus={title} showCloseButton={!locked}
      finalFocus={() => confirmed.current ? false : trigger?.isConnected ? trigger : document.getElementById("draft-selected-heading")}>
      <header className="document-option-header">
      <DialogTitle ref={title} tabIndex={-1}>
        {state.unknown ? "Header deletion awaiting confirmation" : needsReview || missing ? "Header not deleted" : `Delete Header “${reviewed.header.title}”?`}
      </DialogTitle>
      <DialogDescription>
        {state.unknown ? "The saved result is not confirmed. Check this attempt before making another change."
          : "Remove this Header from the Document."}
      </DialogDescription>
      </header>
      <div className="document-option-body">
      <details open={needsReview || undefined}><summary>Review contents</summary>
      <DocumentHeader title={reviewed.header.title} />
      <p className="content-note">
        Reviewed Header in “{section?.title || "the reviewed Section"}”,{" "}
        {previous ? `after “${documentBlockName(previous)}”` : "at the start"}
        {next ? ` and before “${documentBlockName(next)}”` : ", at the end"}.
      </p>
      </details>
      {state.unknown && <p className="content-meta">Your reviewed selection is retained until the result is confirmed.</p>}
      {!locked && missing && <p className="form-error" role="alert">This Header is no longer available. Cancel and choose another block.</p>}
      {!locked && changed && <p className="form-error" role="alert">The Header’s title or position changed. Review the current Header before confirming again.</p>}
      {!locked && currentSection && needsReview && <p className="content-meta">Current Header: “{currentHeader?.type === "header" ? currentHeader.title : ""}” in “{currentSection.title}”.</p>}
      {(error || state.error) && <p className="form-error" role="alert">
        {state.conflict ? "The Draft changed after your review. Review the current Header before confirming again." : error || state.error}
      </p>}
      {!locked && needsReview && <Button variant="neutral" disabled={missing} onClick={refresh}>Review current Header</Button>}
      {state.unknown && <Button disabled={state.pending} onClick={onCheck}>Check deletion status</Button>}
      {state.pending && <p className="document-delete-progress" role="status" aria-live="polite">{state.pending ? state.unknown ? "Checking deletion…" : submitting ? "Deleting Header…" : "Reviewing position…" : "Delete Header"}</p>}
      </div>
      <div className="document-dialog-actions document-option-footer">
        <IconButton label="Cancel" variant="neutral" disabled={locked} onClick={onClose}><CancelChangesActionIcon /></IconButton>
        <IconButton label="Delete Header" variant="danger" disabled={locked || missing || needsReview} onClick={submit}><DeleteActionIcon /></IconButton>
      </div>
    </DialogContent>
  </Dialog>;
}
