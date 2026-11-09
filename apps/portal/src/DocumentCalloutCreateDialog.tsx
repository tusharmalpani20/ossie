import { ArrowLeft, Plus } from 'lucide-react';
import { IconButton } from '@ossie/ui/components/icon-button';
import { useRef } from "react";
import type { DocumentDraft, DocumentBlockPlacement } from "@ossie/shared";
import { Button } from "@ossie/ui/components/button";
import { DocumentCreationSurface } from "./DocumentCreationSurface";
import { useRetainedCreationState, type RetainedCreationState } from "./useRetainedCreationState";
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
export type DocumentCalloutCreationDraft = {
  snapshot: ReturnType<typeof sectionSnapshot>;
  reviewed: DocumentBlockPlacement;
  error: string;
};
export function initialCalloutCreationDraft(draft: DocumentDraft, placement: DocumentBlockPlacement): DocumentCalloutCreationDraft {
  return { snapshot: sectionSnapshot(draft, placement.sectionId), reviewed: { ...placement }, error: "" };
}
export function DocumentCalloutCreateDialog({
  inline = false, retained, externalError = "", draft, type, placement, state, onCreate, onCheck, onReview, onClose,
}: {
  inline?: boolean;
  retained?: RetainedCreationState<DocumentCalloutCreationDraft>;
  externalError?: string;
  draft: DocumentDraft;
  type: "tip" | "alert";
  placement: DocumentBlockPlacement;
  state: StructureView;
  onCreate: (placement: DocumentBlockPlacement) => Promise<void>;
  onCheck: () => void;
  onReview: () => void;
  onClose: () => void;
}) {
  const [{ snapshot, reviewed, error }, update] = useRetainedCreationState(retained, () => initialCalloutCreationDraft(draft, placement));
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
  const label = type === "tip" ? "Tip" : "Alert";
  function reviewPosition() {
    if (!current || locked || anchorMissing) return;
    const position = placement.previousBlockId === null ? 0 :
      current.blocks.findIndex(block => block.id === placement.previousBlockId) + 1;
    update({ snapshot: current, reviewed: {
      sectionId: current.id,
      previousBlockId: current.blocks[position - 1]?.id ?? null,
      nextBlockId: current.blocks[position]?.id ?? null,
    }, error: "" });
    onReview();
  }
  function submit() {
    if (locked || changed || state.conflict || anchorMissing) return;
    update({ error: "" });
    void onCreate(reviewed).then(() => {
      confirmed.current = true;
      onClose();
    }).catch(reason => update({ error: reason instanceof Error ? reason.message : `The ${label} could not be added.` }));
  }
  return (
    <DocumentCreationSurface inline={inline} locked={locked} title={`Add ${type === "alert" ? "an" : "a"} ${label}`}
      description={state.unknown
        ? "The result is not confirmed. Check this exact attempt before adding another block."
        : type === "tip"
          ? "Offer a helpful detail alongside the instructions. Write its body after it is saved."
          : "Explain a caution readers should see before continuing. Write its body after it is saved."}
      importantDescription={state.unknown} initialFocus={title} headingRef={title} trigger={trigger} confirmed={confirmed} onClose={onClose}>
      <div className="document-creation-fields">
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
        {(error || state.error || externalError) && <p className="form-error" role="alert">{error || state.error || externalError}</p>}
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
          <div className="document-dialog-actions">
          <IconButton variant="neutral" disabled={locked} onClick={onClose} label={"Cancel"}><ArrowLeft aria-hidden="true" /></IconButton>
          <IconButton disabled={locked || changed || state.conflict || anchorMissing} onClick={submit} label={state.pending ? `Adding ${label}…` : `Add ${label}`}><Plus aria-hidden="true" /></IconButton>
        </div>
    </DocumentCreationSurface>
  );
}
