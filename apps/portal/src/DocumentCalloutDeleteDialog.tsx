import { draftBodyIsEmpty } from "@ossie/shared";
import { useRef, useState } from "react";
import { documentBlockPlacement, type DocumentBlockPlacement, type DocumentDraft, type DocumentCallout as SavedCallout } from "@ossie/shared";
import { Button } from "@ossie/ui/components/button";
import { IconButton } from "@ossie/ui/components/icon-button";
import { CancelChangesActionIcon, DeleteActionIcon } from "@ossie/ui/components/ossie-action-icons";
import { Dialog, DialogContent, DialogTitle, DialogDescription } from "@ossie/ui/components/dialog";
import { DocumentCallout } from "./DocumentCallout";
import { DocumentBodyRenderer } from "./DocumentBodyRenderer";
import { documentBlockName } from "./document-block-name";
import type { StructureView } from "./draft-structure-controller";
import "./document-callout-delete.css";
import "./document-delete-dialog.css";
import "./document-option-dialog.css";

function CalloutSnapshot({ block }: { block: SavedCallout }) {
  const empty = draftBodyIsEmpty(block.body);
  return <DocumentCallout type={block.type}>{empty
    ? <p className="content-meta">Empty body</p>
    : <DocumentBodyRenderer body={block.body} />}</DocumentCallout>;
}


export type CalloutDeletionReview = { blockId: string; block: SavedCallout; draft: DocumentDraft; revision: number; placement: DocumentBlockPlacement };
export function DocumentCalloutDeleteDialog({ draft, reviewed, state, trigger, onDelete, onRefresh, onCheck, onClose }: {
  draft: DocumentDraft;
  reviewed: CalloutDeletionReview;
  state: StructureView;
  trigger: HTMLElement | null;
  onDelete: (review: CalloutDeletionReview) => Promise<void>;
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
  const currentSection = draft.sections.find(section => section.blocks.some(block => block.id === reviewed.blockId));
  const currentBlock = currentSection?.blocks.find(block => block.id === reviewed.blockId);
  const label = reviewed.block.type === "tip" ? "Tip" : "Alert";
  const missing = currentBlock?.type !== reviewed.block.type;
  const changed = !missing && (((currentBlock?.type === "tip" || currentBlock?.type === "alert") && JSON.stringify(currentBlock.body) !== JSON.stringify(reviewed.block.body)) || JSON.stringify(documentBlockPlacement(draft, reviewed.blockId)) !== JSON.stringify(reviewed.placement));
  const locked = state.pending || state.unknown;
  const needsReview = changed || state.conflict;
  function submit() {
    if (locked || missing || needsReview) return;
    setError("");
    setSubmitting(true);
    void onDelete(reviewed).then(() => {
      confirmed.current = true;
      onClose();
    }).catch(reason => setError(reason instanceof Error ? reason.message : `The ${label} could not be deleted.`))
      .finally(() => setSubmitting(false));
  }
  function refresh() {
    if (locked || missing) return;
    setError("");
    void onRefresh().catch(reason => setError(reason instanceof Error ? reason.message : "The current position could not be reviewed."));
  }
  return <Dialog open onOpenChange={open => { if (!open && !locked) onClose(); }}>
    <DialogContent className="document-option-dialog document-delete-compact document-section-create-dialog document-callout-delete-dialog"
      initialFocus={title} showCloseButton={!locked}
      finalFocus={() => confirmed.current ? false : trigger?.isConnected ? trigger : document.getElementById("draft-selected-heading")}>
      <header className="document-option-header">
      <DialogTitle ref={title} tabIndex={-1}>
        {state.unknown ? `${label} deletion awaiting confirmation` : needsReview || missing ? `${label} not deleted` : `Delete this ${label}?`}
      </DialogTitle>
      <DialogDescription>
        {state.unknown ? "The saved result is not confirmed. Check this attempt before making another change."
          : `Remove this ${label} from “${section?.title || "this Section"}”.`}
      </DialogDescription>
      </header>
      <div className="document-option-body">
      <details open={needsReview || undefined}><summary>Review contents</summary>
      <CalloutSnapshot block={reviewed.block} />
      <p className="content-note">
        Reviewed {label} in “{section?.title || "the reviewed Section"}”,{" "}
        {previous ? `after “${documentBlockName(previous)}”` : "at the start"}
        {next ? ` and before “${documentBlockName(next)}”` : ", at the end"}.
      </p>
      </details>
      {state.unknown && <p className="content-meta">Your reviewed selection is retained until the result is confirmed.</p>}
      {!locked && missing && <p className="form-error" role="alert">This {label} is no longer available. Cancel and choose another block.</p>}
      {!locked && changed && <p className="form-error" role="alert">The {label}’s body or position changed. Review the current {label} before confirming again.</p>}
      {!locked && currentSection && needsReview && (currentBlock?.type === "tip" || currentBlock?.type === "alert") && <div>
        <p className="content-meta">Current {label} in “{currentSection.title}”</p>
        <CalloutSnapshot block={currentBlock} />
      </div>}
      {(error || state.error) && <p className="form-error" role="alert">
        {state.conflict ? `The Draft changed after your review. Review the current ${label} before confirming again.` : error || state.error}
      </p>}
      {!locked && needsReview && <Button variant="neutral" disabled={missing} onClick={refresh}>Review current {label}</Button>}
      {state.unknown && <Button disabled={state.pending} onClick={onCheck}>Check deletion status</Button>}
      {state.pending && <p className="document-delete-progress" role="status" aria-live="polite">{state.pending ? state.unknown ? "Checking deletion…" : submitting ? `Deleting ${label}…` : "Reviewing position…" : `Delete ${label}`}</p>}
      </div>
      <div className="document-dialog-actions document-option-footer">
        <IconButton label="Cancel" variant="neutral" disabled={locked} onClick={onClose}><CancelChangesActionIcon /></IconButton>
        <IconButton label={`Delete ${label}`} variant="danger" disabled={locked || missing || needsReview} onClick={submit}><DeleteActionIcon /></IconButton>
      </div>
    </DialogContent>
  </Dialog>;
}
