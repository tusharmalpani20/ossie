import { RefreshCw } from 'lucide-react';
import { useRef, useState } from "react";
import { documentBlockPlacement, type DocumentBlockPlacement, type DocumentDraft, type DocumentStep } from "@ossie/shared";
import { IconButton } from "@ossie/ui/components/icon-button";
import { CancelChangesActionIcon, DeleteActionIcon } from "@ossie/ui/components/ossie-action-icons";
import { Dialog, DialogContent, DialogTitle, DialogDescription } from "@ossie/ui/components/dialog";
import { DocumentStepSnapshot } from "./DocumentStepSnapshot";
import { documentBlockName } from "./document-block-name";
import type { StructureView } from "./draft-structure-controller";
import "./document-step-delete.css";
import "./document-delete-dialog.css";
import "./document-option-dialog.css";



export type StepDeletionReview = { stepId: string; step: DocumentStep; draft: DocumentDraft; revision: number; placement: DocumentBlockPlacement };
export function DocumentStepDeleteDialog({ projectId, draft, reviewed, state, trigger, onDelete, onRefresh, onCheck, onClose }: {
  projectId: string;
  draft: DocumentDraft;
  reviewed: StepDeletionReview;
  state: StructureView;
  trigger: HTMLElement | null;
  onDelete: (review: StepDeletionReview) => Promise<void>;
  onRefresh: () => Promise<void>;
  onCheck: () => void;
  onClose: () => void;
}) {
  const [error, setError] = useState(""), [submitting, setSubmitting] = useState(false);
  const confirmed = useRef(false), title = useRef<HTMLHeadingElement>(null);
  const section = reviewed.draft.sections.find(section => section.id === reviewed.placement.sectionId);
  const previous = section?.blocks.find(block => block.id === reviewed.placement.previousBlockId);
  const next = section?.blocks.find(block => block.id === reviewed.placement.nextBlockId);
  const currentSection = draft.sections.find(section => section.blocks.some(block => block.id === reviewed.stepId));
  const current = currentSection?.blocks.find(block => block.id === reviewed.stepId);
  const missing = current?.type !== "step";
  const changed = !missing && (JSON.stringify(current) !== JSON.stringify(reviewed.step) || JSON.stringify(documentBlockPlacement(draft, reviewed.stepId)) !== JSON.stringify(reviewed.placement));
  const locked = state.pending || state.unknown, needsReview = changed || state.conflict;
  function submit() {
    if (locked || missing || needsReview) return;
    setError(""); setSubmitting(true);
    void onDelete(reviewed).then(() => { confirmed.current = true; onClose(); })
      .catch(reason => setError(reason instanceof Error ? reason.message : "The Step could not be deleted."))
      .finally(() => setSubmitting(false));
  }
  function refresh() {
    if (locked || missing) return;
    setError("");
    void onRefresh().catch(reason => setError(reason instanceof Error ? reason.message : "The current Step could not be reviewed."));
  }
  return <Dialog open onOpenChange={open => { if (!open && !locked) onClose(); }}>
    <DialogContent className={`document-option-dialog document-delete-compact document-section-create-dialog document-step-delete-dialog${needsReview ? " document-step-delete-comparing" : ""}`}
      initialFocus={title} showCloseButton={!locked}
      finalFocus={() => confirmed.current ? false : trigger?.isConnected ? trigger : document.getElementById("draft-selected-heading")}>
      <header className="document-option-header">
      <DialogTitle ref={title} tabIndex={-1}>{state.unknown ? "Step deletion awaiting confirmation" : needsReview || missing ? "Step not deleted" : `Delete Step “${reviewed.step.title}”?`}</DialogTitle>
      <DialogDescription>{state.unknown ? "The saved result is not confirmed. Check this attempt before making another change."
        : "Remove this Step from the Document."}</DialogDescription>
      </header>
      <div className="document-option-body">
      <details open={needsReview || undefined}><summary>Review contents</summary>
      <p className="content-note">Reviewed Step in “{section?.title || "the reviewed Section"}", {previous ? `after “${documentBlockName(previous)}”` : "at the start"}{next ? ` and before “${documentBlockName(next)}”` : ", at the end"}.</p>
      <div className="document-step-delete-snapshots">
        <div>{needsReview && <p className="content-meta"><strong>Reviewed Step</strong></p>}
          <DocumentStepSnapshot key={`review:${reviewed.revision}`} step={reviewed.step} projectId={projectId} /></div>
        {!locked && needsReview && current?.type === "step" && <div>
          <p className="content-meta"><strong>Current Step in “{currentSection?.title}”</strong></p>
          <DocumentStepSnapshot key={JSON.stringify(current)} step={current} projectId={projectId} />
        </div>}
      </div>
      </details>
      {state.unknown && <p className="content-meta">Your reviewed selection is retained until the result is confirmed.</p>}
      {!locked && missing && <p className="form-error" role="alert">This Step is no longer available. Cancel and choose another block.</p>}
      {!locked && changed && <p className="form-error" role="alert">This Step’s content or position changed. Review the current whole Step before confirming again.</p>}
      {(error || state.error) && <p className="form-error" role="alert">{state.conflict ? "The Draft changed after your review. Review the current Step before confirming again." : error || state.error}</p>}
      {state.pending && <p className="document-delete-progress" role="status" aria-live="polite">{state.pending ? state.unknown ? "Checking deletion…" : submitting ? "Deleting Step…" : "Reviewing Step…" : "Delete Step"}</p>}
      </div>
      <div className="document-dialog-actions document-option-footer">
        {!locked && needsReview && <IconButton disabled={missing} onClick={refresh} label={"Review current Step"}><RefreshCw aria-hidden="true" /></IconButton>}
        {state.unknown && <IconButton disabled={state.pending} onClick={onCheck} label={"Check deletion status"}><RefreshCw aria-hidden="true" /></IconButton>}
        <IconButton label="Cancel" variant="neutral" disabled={locked} onClick={onClose}><CancelChangesActionIcon /></IconButton>
        <IconButton label="Delete Step" variant="danger" disabled={locked || missing || needsReview} onClick={submit}><DeleteActionIcon /></IconButton>
      </div>
    </DialogContent>
  </Dialog>;
}
