import { documentBlockName } from "./document-block-name";
import { useRef, useState } from "react";
import {
  normalizeDocumentStepTitle,
  type DocumentDraft,
  type DocumentBlockPlacement,
} from "@ossie/shared";
import { Button } from "@ossie/ui/components/button";
import { Input } from "@ossie/ui/components/input";
import {
  Dialog, DialogContent, DialogTitle, DialogDescription,
} from "@ossie/ui/components/dialog";
import type { StructureView } from "./draft-structure-controller";

function sectionSnapshot(draft: DocumentDraft, sectionId: string) {
  const section = draft.sections.find(section => section.id === sectionId);
  return section ? {
    id: section.id,
    title: section.title,
    blocks: section.blocks.map((block) => ({
      id: block.id,
      title: documentBlockName(block),
    })),
  } : null;
}
export function DocumentStepCreateDialog({
  draft, placement, state, onCreate, onCheck, onReview, onClose,
}: {
  draft: DocumentDraft;
  placement: DocumentBlockPlacement;
  state: StructureView;
  onCreate: (title: string, placement: DocumentBlockPlacement) => Promise<void>;
  onCheck: () => void;
  onReview: () => void;
  onClose: () => void;
}) {
  const [snapshot, setSnapshot] = useState(() => sectionSnapshot(draft, placement.sectionId));
  const [reviewed, setReviewed] = useState(() => ({ ...placement }));
  const [title, setTitle] = useState("");
  const [error, setError] = useState("");
  const [fieldError, setFieldError] = useState("");
  const confirmed = useRef(false);
  const trigger = useRef(document.activeElement as HTMLElement | null);
  const input = useRef<HTMLInputElement>(null);
  const current = sectionSnapshot(draft, placement.sectionId);
  const changed = JSON.stringify(snapshot?.blocks.map(block => block.id)) !==
    JSON.stringify(current?.blocks.map(block => block.id));
  const anchorMissing = !current ||
    (placement.previousBlockId !== null &&
      !current.blocks.some(block => block.id === placement.previousBlockId));
  const locked = state.pending || state.unknown;
  const previous = snapshot?.blocks.find(block => block.id === reviewed.previousBlockId);
  const next = snapshot?.blocks.find(block => block.id === reviewed.nextBlockId);
  let invalidTitle = false;
  try { normalizeDocumentStepTitle(title); } catch { invalidTitle = true; }
  return (
    <Dialog open onOpenChange={open => { if (!open && !locked) onClose(); }}>
      <DialogContent
        className="document-section-create-dialog"
        initialFocus={input}
        finalFocus={() => confirmed.current ? false : trigger.current?.isConnected ? trigger.current : null}
        showCloseButton={!locked}
      >
        <DialogTitle>Add a Step</DialogTitle>
        <DialogDescription>
          Name the instruction at this position. You can write its body and attach
          a screenshot after it is saved.
        </DialogDescription>
        <form
          noValidate
          onSubmit={event => {
            event.preventDefault();
            if (locked || changed || state.conflict || anchorMissing) return;
            if (invalidTitle) {
              setFieldError("Step title requires 1–1,000 characters and cannot be blank.");
              input.current?.focus();
              return;
            }
            setError("");
            void onCreate(title.trim(), reviewed).then(() => {
              confirmed.current = true;
              onClose();
            }).catch(reason => setError(
              reason instanceof Error ? reason.message : "The Step could not be added.",
            ));
          }}
        >
          <label htmlFor="new-step-title">
            Step title <span aria-hidden="true">*</span>
          </label>
          <Input
            ref={input}
            id="new-step-title"
            value={title}
            maxLength={1000}
            required
            disabled={locked}
            aria-invalid={!!fieldError}
            aria-describedby={`new-step-help${fieldError ? " new-step-title-error" : ""}`}
            onChange={event => {
              setTitle(event.target.value);
              setError("");
              setFieldError("");
            }}
          />
          {fieldError && (
            <p id="new-step-title-error" className="field-error" role="alert">{fieldError}</p>
          )}
          <small id="new-step-help">Required · Up to 1,000 characters.</small>
          <p className="content-note" role="status">
            Proposed Step “{title.trim() || "New Step"}” in “{snapshot?.title || "the reviewed Section"}”,{" "}
            {previous ? `after “${previous.title}”` : "at the start"}
            {next ? ` and before “${next.title}”` : ", at the end"}.
          </p>
          {changed && (
            <p className="form-error" role="alert">
              The block order changed. Your title and reviewed position are retained.
              Review before submitting.
            </p>
          )}
          {anchorMissing && (
            <p className="form-error" role="alert">
              The selected position is no longer available. Cancel and choose another position.
            </p>
          )}
          {(error || state.error) && (
            <p className="form-error" role="alert">{error || state.error}</p>
          )}
          {(changed || state.conflict) && (
            <Button
              type="button"
              variant="neutral"
              disabled={locked || anchorMissing}
              onClick={() => {
                if (!current) return;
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
              }}
            >Review current position</Button>
          )}
          {state.unknown && (
            <Button type="button" variant="neutral" disabled={state.pending} onClick={onCheck}>
              Check Step insertion status
            </Button>
          )}
          <div className="document-dialog-actions">
            <Button type="button" variant="neutral" disabled={locked} onClick={onClose}>Cancel</Button>
            <Button
              type="submit"
              disabled={locked || changed || state.conflict || anchorMissing || (!!fieldError && invalidTitle)}
            >{state.pending ? "Adding Step…" : "Add Step"}</Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}
