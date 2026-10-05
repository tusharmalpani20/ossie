import { useState } from "react";
import {
  documentSectionPlacement,
  type DocumentDraft,
  type DocumentSectionMove,
} from "@ossie/shared";
import { Button } from "@ossie/ui/components/button";
import {
  Dialog,
  DialogContent,
  DialogTitle,
  DialogDescription,
} from "@ossie/ui/components/dialog";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@ossie/ui/components/select";
import { DocumentOrderList } from "./DocumentOrderList";
import type { StructureView } from "./draft-structure-controller";

export function DocumentSectionMoveDialog({
  draft,
  sectionId,
  state,
  onMove,
  onCheck,
  onReview,
  onClose,
  disabled = false,
  onGestureStart,
  scopeKey = "",
}: {
  draft: DocumentDraft;
  sectionId: string;
  state: StructureView;
  onMove: (move: DocumentSectionMove) => Promise<void>;
  onCheck: () => void;
  onReview: () => void;
  onClose: () => void;
  disabled?: boolean;
  onGestureStart?: () => boolean;
  scopeKey?: string;
}) {
  const [snapshot, setSnapshot] = useState(() =>
    draft.sections.map((section) => ({ id: section.id, title: section.title })),
  );
  const [source, setSource] = useState(() =>
    documentSectionPlacement(draft, sectionId),
  );
  const [position, setPosition] = useState(() =>
    draft.sections.findIndex((section) => section.id === sectionId),
  );
  const [error, setError] = useState("");
  const current = draft.sections.find((section) => section.id === sectionId);
  const reviewed = snapshot.find((section) => section.id === sectionId)!;
  const others = snapshot.filter((section) => section.id !== sectionId);
  const orderChanged =
    JSON.stringify(snapshot.map((section) => section.id)) !==
    JSON.stringify(draft.sections.map((section) => section.id));
  const destination = {
    previousSectionId: others[position - 1]?.id ?? null,
    nextSectionId: others[position]?.id ?? null,
  };
  const unchanged = JSON.stringify(source) === JSON.stringify(destination);
  const locked = state.pending || state.unknown;
  const unavailable = disabled || locked;
  const positions = Array.from({ length: snapshot.length }, (_, index) => ({
    value: String(index),
    label:
      index === 0
        ? "At the start"
        : index === others.length
          ? "At the end"
          : `Before ${others[index]!.title}`,
  }));
  const proposed = [
    ...others.slice(0, position),
    reviewed,
    ...others.slice(position),
  ];
  const change = (index: number) => {
    onReview();
    setError("");
    setPosition(index);
  };
  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open && !locked) onClose();
      }}
    >
      <DialogContent className="document-move-dialog">
        <div className="document-move-heading">
        <DialogTitle>Move Section “{reviewed.title}”</DialogTitle>
        <DialogDescription>
          Move this Section with all its blocks attached.
        </DialogDescription>
        </div>
        <div className="document-move-review">
        <p className="content-note document-move-origin">
          Current position{" "}
          {snapshot.findIndex((section) => section.id === sectionId) + 1} of{" "}
          {snapshot.length} Sections. {current?.blocks.length ?? 0} attached
          block{current?.blocks.length === 1 ? "" : "s"} in the latest Draft.
        </p>
        <label>
          Destination position
          <Select
            items={positions}
            value={String(position)}
            disabled={unavailable || orderChanged || state.conflict}
            onValueChange={(value) => {
              if (value !== null) change(Number(value));
            }}
          >
            <SelectTrigger>
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {positions.map((option) => (
                <SelectItem key={option.value} value={option.value}>
                  {option.label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </label>
        <div className="document-move-buttons">
          <Button
            variant="neutral"
            disabled={
              unavailable || orderChanged || state.conflict || position === 0
            }
            onClick={() => change(position - 1)}
          >
            Move up
          </Button>
          <Button
            variant="neutral"
            disabled={
              unavailable ||
              orderChanged ||
              state.conflict ||
              position === others.length
            }
            onClick={() => change(position + 1)}
          >
            Move down
          </Button>
        </div>
        {(position === 0 || position === others.length) && (
          <small>
            {snapshot.length === 1
              ? "This Document has one Section; there is no other position."
              : position === 0
                ? "First position: Move up is unavailable."
                : "Last position: Move down is unavailable."}
          </small>
        )}
        <p className="content-note" role="status">
          Proposed Section position {position + 1} of {snapshot.length}:{" "}
          {position === 0
            ? "at the start"
            : `after “${others[position - 1]!.title}”`}
          {position < others.length
            ? `, before “${others[position]!.title}”`
            : ", at the end"}
          .
        </p>
        <DocumentOrderList
          rows={proposed.map(section => ({ id: section.id, label: section.title }))}
          movingId={sectionId}
          disabled={unavailable || orderChanged || state.conflict}
          contextKey={`${scopeKey}:${JSON.stringify(draft.sections.map(section => section.id))}`}
          onGestureStart={onGestureStart}
          onChoose={change}
        />
        {orderChanged && (
          <p className="form-error" role="alert">
            The Section order changed. Your reviewed destination is retained.
            Review the current positions before submitting.
          </p>
        )}
        {(error || state.error) && (
          <p className="form-error" role="alert">
            {error || state.error}
          </p>
        )}
        {(orderChanged || state.conflict) && (
          <Button
            variant="neutral"
            disabled={locked}
            onClick={() => {
              setSnapshot(
                draft.sections.map((section) => ({
                  id: section.id,
                  title: section.title,
                })),
              );
              setSource(documentSectionPlacement(draft, sectionId));
              setPosition(
                draft.sections.findIndex((section) => section.id === sectionId),
              );
              onReview();
              setError("");
            }}
          >
            Review current Section order
          </Button>
        )}
        {state.unknown && (
          <Button disabled={state.pending} onClick={onCheck}>
            Check Section move status
          </Button>
        )}
        </div>
        <div className="document-move-buttons document-move-actions">
          <Button variant="neutral" disabled={locked} onClick={onClose}>
            Cancel
          </Button>
          <Button
            disabled={
              unavailable || orderChanged || state.conflict || unchanged || !current
            }
            onClick={() => {
              setError("");
              void onMove({ sectionId, source, destination })
                .then(onClose)
                .catch((reason) =>
                  setError(
                    reason instanceof Error
                      ? reason.message
                      : "The Section move failed.",
                  ),
                );
            }}
          >
            {state.pending
              ? "Saving Section move…"
              : `Move to ${position + 1}`}
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
