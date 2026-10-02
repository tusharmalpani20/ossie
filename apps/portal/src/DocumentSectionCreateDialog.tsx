import { useRef, useState } from "react";
import type { DocumentDraft, DocumentSectionPlacement } from "@ossie/shared";
import { Button } from "@ossie/ui/components/button";
import { Input } from "@ossie/ui/components/input";
import {
  Dialog,
  DialogContent,
  DialogTitle,
  DialogDescription,
} from "@ossie/ui/components/dialog";
import type { StructureView } from "./draft-structure-controller";

export function DocumentSectionCreateDialog({
  draft,
  afterSectionId,
  state,
  onCreate,
  onCheck,
  onReview,
  onClose,
  onCreatedFocus,
}: {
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
  onCreatedFocus: () => HTMLElement | null;
}) {
  const [snapshot, setSnapshot] = useState(() =>
    draft.sections.map((section) => ({ id: section.id, title: section.title })),
  );
  const [title, setTitle] = useState("");
  const [error, setError] = useState("");
  const [fieldError, setFieldError] = useState("");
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
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open && !locked) onClose();
      }}
    >
      <DialogContent
        className="document-section-create-dialog"
        initialFocus={input}
        finalFocus={() =>
          confirmed.current
            ? onCreatedFocus()
            : trigger.current?.isConnected
              ? trigger.current
              : null
        }
        showCloseButton={!locked}
      >
        <DialogTitle>Add a Section</DialogTitle>
        <DialogDescription>
          Add a named empty Section to this Document at the reviewed position.
        </DialogDescription>
        <form
          noValidate
          onSubmit={(event) => {
            event.preventDefault();
            if (locked || changed || state.conflict || anchorMissing) return;
            if (invalidTitle) {
              setFieldError(
                "Section title requires 1–255 characters and cannot be blank.",
              );
              input.current?.focus();
              return;
            }
            setError("");
            void onCreate(title.trim(), placement)
              .then(() => {
                confirmed.current = true;
                onClose();
              })
              .catch((reason) =>
                setError(
                  reason instanceof Error
                    ? reason.message
                    : "The Section could not be added.",
                ),
              );
          }}
        >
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
              setTitle(event.target.value);
              setError("");
              setFieldError("");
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
          {(error || state.error) && (
            <p id="new-section-error" className="form-error" role="alert">
              {error || state.error}
            </p>
          )}
          {(changed || state.conflict) && (
            <Button
              type="button"
              variant="neutral"
              disabled={locked || anchorMissing}
              onClick={() => {
                setSnapshot(
                  draft.sections.map((section) => ({
                    id: section.id,
                    title: section.title,
                  })),
                );
                setError("");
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
          <div className="document-move-buttons">
            <Button
              type="button"
              variant="neutral"
              disabled={locked}
              onClick={onClose}
            >
              Cancel
            </Button>
            <Button
              type="submit"
              disabled={locked || changed || state.conflict || anchorMissing}
            >
              {state.pending ? "Adding Section…" : "Add Section"}
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}
