import { RefreshCw } from 'lucide-react';
import { useRef, useState } from "react";
import { documentSectionPlacement, type DocumentDraft, type DocumentSection, type DocumentSectionPlacement } from "@ossie/shared";
import { IconButton } from "@ossie/ui/components/icon-button";
import { CancelChangesActionIcon, DeleteActionIcon } from "@ossie/ui/components/ossie-action-icons";
import { Dialog, DialogContent, DialogTitle, DialogDescription } from "@ossie/ui/components/dialog";
import { DocumentSectionSnapshot } from "./DocumentSectionSnapshot";
import type { StructureView } from "./draft-structure-controller";
import "./document-step-delete.css";
import "./document-section-delete.css";
import "./document-delete-dialog.css";
import "./document-option-dialog.css";


export type SectionDeletionReview = { sectionId: string; section: DocumentSection; draft: DocumentDraft; revision: number; placement: DocumentSectionPlacement };
export function DocumentSectionDeleteDialog({ projectId, draft, reviewed, state, trigger, onDelete, onRefresh, onCheck, onClose }: {
  projectId: string;
  draft: DocumentDraft;
  reviewed: SectionDeletionReview;
  state: StructureView;
  trigger: HTMLElement | null;
  onDelete: (review: SectionDeletionReview) => Promise<void>;
  onRefresh: () => Promise<void>;
  onCheck: () => void;
  onClose: () => void;
}) {
  const [error, setError] = useState(""), [submitting, setSubmitting] = useState(false);
  const confirmed = useRef(false), title = useRef<HTMLHeadingElement>(null);
  const previous = reviewed.draft.sections.find(section => section.id === reviewed.placement.previousSectionId);
  const next = reviewed.draft.sections.find(section => section.id === reviewed.placement.nextSectionId);
  const current = draft.sections.find(section => section.id === reviewed.sectionId);
  const missing = !current, lastSection = draft.sections.length === 1;
  const changed = !!current && (JSON.stringify(current) !== JSON.stringify(reviewed.section) || JSON.stringify(documentSectionPlacement(draft, reviewed.sectionId)) !== JSON.stringify(reviewed.placement));
  const locked = state.pending || state.unknown, needsReview = changed || state.conflict;
  function submit() {
    if (locked || missing || lastSection || needsReview) return;
    setError(""); setSubmitting(true);
    void onDelete(reviewed).then(() => { confirmed.current = true; onClose(); })
      .catch(reason => setError(reason instanceof Error ? reason.message : "The Section could not be deleted."))
      .finally(() => setSubmitting(false));
  }
  function refresh() {
    if (locked || missing || lastSection) return;
    setError("");
    void onRefresh().catch(reason => setError(reason instanceof Error ? reason.message : "The current Section could not be reviewed."));
  }
  return <Dialog open onOpenChange={open => { if (!open && !locked) onClose(); }}>
    <DialogContent className={`document-option-dialog document-delete-compact document-section-create-dialog document-section-delete-dialog${needsReview ? " document-section-delete-comparing" : ""}`}
      initialFocus={title} showCloseButton={!locked}
      finalFocus={() => confirmed.current ? false : trigger?.isConnected ? trigger : document.getElementById("draft-selected-heading")}>
      <header className="document-option-header">
      <DialogTitle ref={title} tabIndex={-1}>{state.unknown ? "Section deletion awaiting confirmation" : needsReview || missing || lastSection ? "Section not deleted" : `Delete “${reviewed.section.title}”${reviewed.section.blocks.length ? ` and its ${reviewed.section.blocks.length} ${reviewed.section.blocks.length === 1 ? "block" : "blocks"}` : ""}?`}</DialogTitle>
      <DialogDescription>{state.unknown ? "The saved result is not confirmed. Check this attempt before making another change."
        : "Remove this Section from the Document."}</DialogDescription>
      </header>
      <div className="document-option-body">
      <details open={needsReview || undefined}><summary>Review contents</summary>
      <p className="content-note">Reviewed “{reviewed.section.title}”, {previous ? `after “${previous.title}”` : "at the start"}{next ? ` and before “${next.title}”` : ", at the end"}.<br />
        {reviewed.draft.sections.length} Sections in this Draft · At least one must remain.</p>
      <div className="document-section-delete-snapshots">
        <div>{needsReview && <p className="content-meta"><strong>Reviewed Section · Ordered contents</strong></p>}
          <DocumentSectionSnapshot key={`review:${reviewed.revision}`} section={reviewed.section} projectId={projectId} label="Reviewed Section" /></div>
        {!locked && needsReview && current && <div><p className="content-meta"><strong>Current Section · Ordered contents</strong></p>
          <DocumentSectionSnapshot key={JSON.stringify(current)} section={current} projectId={projectId} label="Current Section" /></div>}
      </div>
      </details>
      {state.unknown && <p className="content-meta">Your reviewed selection is retained until the result is confirmed.</p>}
      {!locked && missing && <p className="form-error" role="alert">This Section is no longer available. Cancel and choose another item.</p>}
      {!locked && current && lastSection && <p className="form-error" role="alert">At least one Section must remain. Add another Section before deleting this one.</p>}
      {!locked && changed && <p className="form-error" role="alert">This Section’s title, contained blocks or position changed. Review the current Section and all its blocks before confirming again.</p>}
      {(error || state.error) && <p className="form-error" role="alert">{state.conflict ? "The Draft changed after your review. Review the current Section before confirming again." : error || state.error}</p>}
      {state.pending && <p className="document-delete-progress" role="status" aria-live="polite">{state.pending ? state.unknown ? "Checking deletion…" : submitting ? "Deleting Section…" : "Reviewing Section…" : "Delete Section"}</p>}
      </div>
      <div className="document-dialog-actions document-option-footer">
        {!locked && needsReview && <IconButton disabled={missing || lastSection} onClick={refresh} label={"Review current Section"}><RefreshCw aria-hidden="true" /></IconButton>}
        {state.unknown && <IconButton disabled={state.pending} onClick={onCheck} label={"Check deletion status"}><RefreshCw aria-hidden="true" /></IconButton>}
        <IconButton label="Cancel" variant="neutral" disabled={locked} onClick={onClose}><CancelChangesActionIcon /></IconButton>
        <IconButton label="Delete Section" variant="danger" disabled={locked || missing || lastSection || needsReview} onClick={submit}><DeleteActionIcon /></IconButton>
      </div>
    </DialogContent>
  </Dialog>;
}
