import { ArrowLeft, Plus } from 'lucide-react';
import { IconButton } from '@ossie/ui/components/icon-button';
import { useRef } from "react";
import type { DocumentDraft, DocumentSectionPlacement } from "@ossie/shared";
import { Button } from "@ossie/ui/components/button";
import { Input } from "@ossie/ui/components/input";
import { DocumentCreationSurface } from "./DocumentCreationSurface";
import { useRetainedCreationState, type RetainedCreationState } from "./useRetainedCreationState";
import type { StructureView } from "./draft-structure-controller";

export type DocumentSectionCreationDraft = {
  snapshot: Array<{ id: string; title: string }>;
  title: string;
  error: string;
  fieldError: string;
};
export function DocumentSectionCreateDialog({
  inline = false,
  retained,
  externalError = "",
  draft,
  afterSectionId,
  state,
  onCreate,
  onCheck,
  onReview,
  onClose,
}: {
  inline?: boolean;
  retained?: RetainedCreationState<DocumentSectionCreationDraft>;
  externalError?: string;
  draft: DocumentDraft;
  afterSectionId: string | null;
  state: StructureView;
  onCreate: (
    title: string,
    placement: DocumentSectionPlacement,
  ) => Promise<void>;
  onCheck: () => void;
  onReview: () => void;
  onClose: () => void;
}) {
  const [{ snapshot, title, error, fieldError }, update] = useRetainedCreationState(retained, () => ({
    snapshot: draft.sections.map(section => ({ id: section.id, title: section.title })), title: "", error: "", fieldError: "",
  }));
  const confirmed = useRef(false);
  const trigger = useRef(document.activeElement as HTMLElement | null);
  const input = useRef<HTMLInputElement>(null);
  const position =
    afterSectionId === null
      ? snapshot.length
      : snapshot.findIndex((section) => section.id === afterSectionId) + 1;
  const placement = {
    previousSectionId: snapshot[position - 1]?.id ?? null,
    nextSectionId: snapshot[position]?.id ?? null,
  };
  const changed =
    JSON.stringify(snapshot.map((section) => section.id)) !==
    JSON.stringify(draft.sections.map((section) => section.id));
  const anchorMissing =
    afterSectionId !== null &&
    !draft.sections.some((section) => section.id === afterSectionId);
  const locked = state.pending || state.unknown;
  const previous = snapshot[position - 1],
    next = snapshot[position];
  const invalidTitle = !title.trim() || title.trim().length > 255;
  return (
    <DocumentCreationSurface inline={inline} locked={locked} title="Add a Section"
      description={state.unknown ? "The result is not confirmed. Check this exact attempt before adding another Section." : "Add a named empty Section to this Document at the reviewed position."}
      importantDescription={state.unknown}
      initialFocus={input} trigger={trigger} confirmed={confirmed} onClose={onClose}>
        <form
          noValidate
          onSubmit={(event) => {
            event.preventDefault();
            if (locked || changed || state.conflict || anchorMissing) return;
            if (invalidTitle) {
              update({ fieldError: "Section title requires 1–255 characters and cannot be blank." });
              input.current?.focus();
              return;
            }
            update({ error: "" });
            void onCreate(title.trim(), placement)
              .then(() => {
                confirmed.current = true;
                onClose();
              })
              .catch(reason => update({ error: reason instanceof Error ? reason.message : "The Section could not be added." }));
          }}
        >
          <div className="document-creation-fields">
          <label htmlFor="new-section-title">
            Section title <span aria-hidden="true">*</span>
          </label>
          <Input
            ref={input}
            id="new-section-title"
            value={title}
            maxLength={255}
            required
            disabled={locked}
            aria-invalid={!!fieldError}
            aria-describedby={`new-section-help${fieldError ? " new-section-title-error" : ""}`}
            onChange={(event) => {
              update({ title: event.target.value, error: "", fieldError: "" });
            }}
          />
          {fieldError && (
            <p
              id="new-section-title-error"
              className="field-error"
              role="alert"
            >
              {fieldError}
            </p>
          )}
          <small id="new-section-help">Required · Up to 255 characters.</small>
          <p className="content-note" role="status">
            Proposed Section “{title.trim() || "New Section"}” at position{" "}
            {position + 1}:{" "}
            {previous ? `after “${previous.title}”` : "at the start"}
            {next ? `, before “${next.title}”` : ", at the end"}.
          </p>
          {changed && (
            <p className="form-error" role="alert">
              The Section order changed. Your title and reviewed position are
              retained. Review before submitting.
            </p>
          )}
          {anchorMissing && (
            <p className="form-error" role="alert">
              The selected Section is no longer available. Cancel and choose
              another position.
            </p>
          )}
          {(error || externalError || state.error) && (
            <p id="new-section-error" className="form-error" role="alert">
              {error || externalError || state.error}
            </p>
          )}
          {(changed || state.conflict) && (
            <Button
              type="button"
              variant="neutral"
              disabled={locked || anchorMissing}
              onClick={() => {
                update({ snapshot: draft.sections.map(section => ({ id: section.id, title: section.title })), error: "" });
                onReview();
              }}
            >
              Review current position
            </Button>
          )}
          {state.unknown && (
            <Button type="button" disabled={state.pending} onClick={onCheck}>
              Check Section insertion status
            </Button>
          )}
          </div>
          <div className="document-move-buttons">
            <IconButton type="button"
              variant="neutral"
              disabled={locked}
              onClick={onClose} label={"Cancel"}><ArrowLeft aria-hidden="true" /></IconButton>
            <IconButton type="submit"
              disabled={locked || changed || state.conflict || anchorMissing} label={state.pending ? "Adding Section…" : "Add Section"}><Plus aria-hidden="true" /></IconButton>
          </div>
        </form>
    </DocumentCreationSurface>
  );
}
