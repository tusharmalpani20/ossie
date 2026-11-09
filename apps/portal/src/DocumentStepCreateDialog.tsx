import { ArrowLeft, Plus } from 'lucide-react';
import { IconButton } from '@ossie/ui/components/icon-button';
import { documentBlockName } from "./document-block-name";
import { documentStepProposal } from "./insertion-position-copy";
import { useRef } from "react";
import {
  normalizeDocumentStepTitle,
  type DocumentDraft,
  type DocumentBlockPlacement,
} from "@ossie/shared";
import { Button } from "@ossie/ui/components/button";
import { Input } from "@ossie/ui/components/input";
import { DocumentCreationSurface } from "./DocumentCreationSurface";
import { useRetainedCreationState, type RetainedCreationState } from "./useRetainedCreationState";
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
export type DocumentStepCreationDraft = {
  snapshot: ReturnType<typeof sectionSnapshot>;
  reviewed: DocumentBlockPlacement;
  title: string;
  error: string;
  fieldError: string;
};
export function DocumentStepCreateDialog({
  inline = false, retained, draft, placement, state, onCreate, onCheck, onReview, onClose,
}: {
  inline?: boolean;
  retained?: RetainedCreationState<DocumentStepCreationDraft>;
  draft: DocumentDraft;
  placement: DocumentBlockPlacement;
  state: StructureView;
  onCreate: (title: string, placement: DocumentBlockPlacement) => Promise<void>;
  onCheck: () => void;
  onReview: () => void;
  onClose: () => void;
}) {
  const [{ snapshot, reviewed, title, error, fieldError }, update] = useRetainedCreationState(retained, () => ({
    snapshot: sectionSnapshot(draft, placement.sectionId), reviewed: { ...placement }, title: "", error: "", fieldError: "",
  }));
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
  let invalidTitle = false;
  try { normalizeDocumentStepTitle(title); } catch { invalidTitle = true; }
  return (
    <DocumentCreationSurface inline={inline} locked={locked} title="Add a Step"
      description={state.unknown ? "The result is not confirmed. Check this exact attempt before adding another Step." : "Name the instruction at this position. You can write its body and attach a screenshot after it is saved."}
      importantDescription={state.unknown}
      initialFocus={input} trigger={trigger} confirmed={confirmed} onClose={onClose}>
        <form
          noValidate
          onSubmit={event => {
            event.preventDefault();
            if (locked || changed || state.conflict || anchorMissing) return;
            if (invalidTitle) {
              update({ fieldError: "Step title requires 1–1,000 characters and cannot be blank." });
              input.current?.focus();
              return;
            }
            update({ error: "" });
            void onCreate(title.trim(), reviewed).then(() => {
              confirmed.current = true;
              onClose();
            }).catch(reason => update({ error: reason instanceof Error ? reason.message : "The Step could not be added." }));
          }}
        >
          <div className="document-creation-fields">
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
              update({ title: event.target.value, error: "", fieldError: "" });
            }}
          />
          {fieldError && (
            <p id="new-step-title-error" className="field-error" role="alert">{fieldError}</p>
          )}
          <small id="new-step-help">Required · Up to 1,000 characters.</small>
          <p className="content-note" role="status">
            {documentStepProposal(title, snapshot, reviewed)}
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
                update({ snapshot: current, reviewed: {
                  sectionId: current.id,
                  previousBlockId: current.blocks[position - 1]?.id ?? null,
                  nextBlockId: current.blocks[position]?.id ?? null,
                }, error: "" });
                onReview();
              }}
            >Review current position</Button>
          )}
          {state.unknown && (
            <Button type="button" variant="neutral" disabled={state.pending} onClick={onCheck}>
              Check Step insertion status
            </Button>
          )}
          </div>
          <div className="document-dialog-actions">
            <IconButton type="button" variant="neutral" disabled={locked} onClick={onClose} label={"Cancel"}><ArrowLeft aria-hidden="true" /></IconButton>
            <IconButton type="submit"
              disabled={locked || changed || state.conflict || anchorMissing || (!!fieldError && invalidTitle)} label={state.pending ? "Adding Step…" : "Add Step"}><Plus aria-hidden="true" /></IconButton>
          </div>
        </form>
    </DocumentCreationSurface>
  );
}
