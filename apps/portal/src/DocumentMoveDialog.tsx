import { documentBlockName } from "./document-block-name";
import { useState } from "react";
import {
  documentBlockPlacement,
  type DocumentDraft,
  type DocumentBlockMove,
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
import type { MoveView } from "./draft-move-controller";

export function DocumentMoveDialog({
  draft,
  blockId,
  name,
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
  blockId: string;
  name: string;
  state: MoveView;
  onMove: (move: DocumentBlockMove) => Promise<void>;
  onCheck: () => void;
  onReview: () => void;
  onClose: () => void;
  disabled?: boolean;
  onGestureStart?: () => boolean;
  scopeKey?: string;
}) {
  const [snapshot, setSnapshot] = useState(draft);
  const source = documentBlockPlacement(snapshot, blockId);
  const orderKey = (value: DocumentDraft) =>
    JSON.stringify(
      value.sections.map((section) => [
        section.id,
        section.blocks.map((block) => block.id),
      ]),
    );
  const orderChanged = orderKey(snapshot) !== orderKey(draft);
  const [sectionId, setSectionId] = useState(source.sectionId);
  const [position, setPosition] = useState(() => {
    const section = draft.sections.find(
      (section) => section.id === source.sectionId,
    )!;
    return section.blocks.findIndex((block) => block.id === blockId);
  });
  const [reviewed, setReviewed] = useState(source);
  const [error, setError] = useState("");
  const section = snapshot.sections.find((section) => section.id === sectionId);
  const blocks = section?.blocks.filter((block) => block.id !== blockId) ?? [];
  const index = position;
  const positions = Array.from({ length: blocks.length + 1 }, (_, i) => ({
    value: String(i),
    label:
      i === 0
        ? "At the start"
        : i === blocks.length
          ? "At the end"
          : `Before ${documentBlockName(blocks[i]!)}`,
  }));
  const destination = {
    sectionId,
    previousBlockId: blocks[index - 1]?.id ?? null,
    nextBlockId: blocks[index]?.id ?? null,
  };
  const unchanged = JSON.stringify(destination) === JSON.stringify(reviewed);
  const locked = state.pending || state.unknown;
  const unavailable = disabled || locked;
  const change = () => {
    onReview();
    setError("");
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
        <DialogTitle>Move {name}</DialogTitle>
        <DialogDescription>
          Move this block; its content and screenshot stay attached.
        </DialogDescription>
        </div>
        <div className="document-move-review">
        <p className="content-note document-move-origin">
          Current position{" "}
          {snapshot.sections
            .find((section) => section.id === reviewed.sectionId)!
            .blocks.findIndex((block) => block.id === blockId) + 1}{" "}
          in{" "}
          {
            snapshot.sections.find(
              (section) => section.id === reviewed.sectionId,
            )!.title
          }
          .
        </p>
        <label>
          Destination Section
          <Select
            items={snapshot.sections.map((section) => ({
              value: section.id,
              label: section.title,
            }))}
            value={sectionId}
            disabled={unavailable || orderChanged || state.conflict}
            onValueChange={(id) => {
              if (!id) return;
              change();
              setSectionId(id);
              setPosition(0);
            }}
          >
            <SelectTrigger>
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {snapshot.sections.map((section) => (
                <SelectItem key={section.id} value={section.id}>
                  {section.title}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </label>
        <label>
          Position
          <Select
            items={positions}
            value={String(index)}
            disabled={unavailable || orderChanged || state.conflict}
            onValueChange={(value) => {
              change();
              setPosition(Number(value));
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
            disabled={unavailable || orderChanged || state.conflict || index === 0}
            onClick={() => {
              change();
              setPosition(index - 1);
            }}
          >
            Move up
          </Button>
          <Button
            variant="neutral"
            disabled={
              unavailable ||
              orderChanged ||
              state.conflict ||
              index === blocks.length
            }
            onClick={() => {
              change();
              setPosition(index + 1);
            }}
          >
            Move down
          </Button>
        </div>
        {(index === 0 || index === blocks.length) && (
          <small>
            {blocks.length === 0
              ? "This Section is empty; the block will be its first item."
              : index === 0
                ? "First position: Move up is unavailable."
                : "Last position: Move down is unavailable."}
          </small>
        )}
        <p className="content-note" role="status">
          Proposed position {index + 1} of {blocks.length + 1} in{" "}
          {section?.title ?? "unavailable Section"}.
        </p>
        <DocumentOrderList
          rows={[...blocks.slice(0, index), { id: blockId, label: name }, ...blocks.slice(index)]
            .map(block => ({ id: block.id, label: "label" in block ? block.label : documentBlockName(block) }))}
          movingId={blockId}
          disabled={unavailable || orderChanged || state.conflict}
          contextKey={`${scopeKey}:${sectionId}:${orderKey(draft)}`}
          onGestureStart={onGestureStart}
          onChoose={(next) => { change(); setPosition(next); }}
        />
        {orderChanged && (
          <p className="form-error" role="alert">
            The block order changed. Your reviewed destination is retained.
            Review the current positions before submitting.
          </p>
        )}
        {(error || state.error) && (
          <p className="form-error" role="alert">
            {error || state.error}
          </p>
        )}
        {(state.conflict || orderChanged) && (
          <Button
            disabled={locked}
            variant="neutral"
            onClick={() => {
              const current = documentBlockPlacement(draft, blockId);
              setSnapshot(draft);
              setReviewed(current);
              setSectionId(current.sectionId);
              setPosition(
                draft.sections
                  .find((section) => section.id === current.sectionId)!
                  .blocks.findIndex((block) => block.id === blockId),
              );
              onReview();
              setError("");
            }}
          >
            Review current position and choose again
          </Button>
        )}
        {state.unknown && (
          <Button onClick={onCheck} disabled={state.pending}>
            Check move status
          </Button>
        )}
        </div>
        <div className="document-move-buttons document-move-actions">
          <Button variant="neutral" disabled={locked} onClick={onClose}>
            Cancel
          </Button>
          <Button
            disabled={
              unavailable || orderChanged || state.conflict || unchanged || !section
            }
            onClick={() => {
              setError("");
              void onMove({ blockId, source: reviewed, destination })
                .then(onClose)
                .catch((reason) =>
                  setError(
                    reason instanceof Error
                      ? reason.message
                      : "The move failed.",
                  ),
                );
            }}
          >
            {state.pending ? "Saving move…" : `Move to ${index + 1}`}
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
