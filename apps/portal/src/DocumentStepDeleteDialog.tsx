import { useRef, useState } from "react";
import { documentBlockPlacement, type DocumentBlockPlacement, type DocumentDraft, type DocumentStep } from "@ossie/shared";
import { Button } from "@ossie/ui/components/button";
import { Dialog, DialogContent, DialogTitle, DialogDescription } from "@ossie/ui/components/dialog";
import { DocumentBodyRenderer } from "./DocumentBodyRenderer";
import { DocumentAnnotatedImage } from "./DocumentAnnotatedImage";
import { documentBlockName } from "./document-block-name";
import type { StructureView } from "./draft-structure-controller";
import "./document-step-delete.css";

function StepSnapshot({ step, projectId }: { step: DocumentStep; projectId: string }) {
  const [imageFailed, setImageFailed] = useState(false);
  const empty = step.body.content.every(node => node.type === "paragraph" && node.content.length === 0);
  return <div className="document-step-delete-preview">
    <h3>{step.title}</h3>
    {empty ? <p className="content-meta">Empty body</p> : <DocumentBodyRenderer body={step.body} />}
    {step.assetId === null ? <p className="content-meta">No screenshot</p> : <>
      {!imageFailed ? <DocumentAnnotatedImage
        src={`/api/projects/${encodeURIComponent(projectId)}/media/${encodeURIComponent(step.assetId)}/original`}
        altText={step.altText} decorative={step.decorative} annotations={step.annotations} crop={step.crop}
        onError={() => setImageFailed(true)} />
        : <p className="content-meta">Screenshot preview unavailable. The reviewed Step remains deletable; Undo needs its retained image.</p>}
      <p className="content-meta"><strong>{step.decorative ? "Decorative image" : "Informative image"}</strong>{!step.decorative && <>: {step.altText}</>}</p>
      {step.crop && <p className="content-meta">Saved Crop</p>}
    </>}
    {step.sourceUrl && <p className="content-meta">Source: <a href={step.sourceUrl} target="_blank" rel="noopener noreferrer nofollow">{step.sourceUrl}</a></p>}
  </div>;
}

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
    <DialogContent className={`document-section-create-dialog document-step-delete-dialog${needsReview ? " document-step-delete-comparing" : ""}`}
      initialFocus={title} showCloseButton={!locked}
      finalFocus={() => confirmed.current ? false : trigger?.isConnected ? trigger : document.getElementById("draft-selected-heading")}>
      <DialogTitle ref={title} tabIndex={-1}>{state.unknown ? "Step deletion awaiting confirmation" : needsReview || missing ? "Step not deleted" : "Delete this Step?"}</DialogTitle>
      <DialogDescription>{state.unknown ? "The saved result is not confirmed. Check this attempt before making another change."
        : `Remove “${reviewed.step.title}” from “${reviewed.draft.title}”.`}</DialogDescription>
      <p className="content-note">Reviewed Step in “{section?.title || "the reviewed Section"}", {previous ? `after “${documentBlockName(previous)}”` : "at the start"}{next ? ` and before “${documentBlockName(next)}”` : ", at the end"}.</p>
      <div className="document-step-delete-snapshots">
        <div>{needsReview && <p className="content-meta"><strong>Reviewed Step</strong></p>}
          <StepSnapshot key={`review:${reviewed.revision}`} step={reviewed.step} projectId={projectId} /></div>
        {!locked && needsReview && current?.type === "step" && <div>
          <p className="content-meta"><strong>Current Step in “{currentSection?.title}”</strong></p>
          <StepSnapshot key={JSON.stringify(current)} step={current} projectId={projectId} />
        </div>}
      </div>
      {state.unknown ? <p className="content-meta">Your reviewed whole Step and position are retained. Editing and dismissal wait for the confirmed result.</p>
        : <p>This removes the whole Step from the Draft. Retained history keeps it. Project Media Assets and existing Publications stay unchanged.</p>}
      {!locked && missing && <p className="form-error" role="alert">This Step is no longer available. Cancel and choose another block.</p>}
      {!locked && changed && <p className="form-error" role="alert">This Step’s content or position changed. Review the current whole Step before confirming again.</p>}
      {(error || state.error) && <p className="form-error" role="alert">{state.conflict ? "The Draft changed after your review. Review the current Step before confirming again." : error || state.error}</p>}
      <div className="document-dialog-actions">
        {!locked && needsReview && <Button disabled={missing} onClick={refresh}>Review current Step</Button>}
        {state.unknown && <Button disabled={state.pending} onClick={onCheck}>Check deletion status</Button>}
        <Button variant="neutral" disabled={locked} onClick={onClose}>Cancel</Button>
        <Button variant="danger" disabled={locked || missing || needsReview} onClick={submit}>{state.pending ? state.unknown ? "Checking deletion…" : submitting ? "Deleting Step…" : "Reviewing Step…" : "Delete Step"}</Button>
      </div>
    </DialogContent>
  </Dialog>;
}
