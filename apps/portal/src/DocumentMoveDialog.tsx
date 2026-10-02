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
import { VirtualList } from "@ossie/ui/components/virtual-list";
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
}: {
  draft: DocumentDraft;
  blockId: string;
  name: string;
  state: MoveView;
  onMove: (move: DocumentBlockMove) => Promise<void>;
  onCheck: () => void;
  onReview: () => void;
  onClose: () => void;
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
          : `Before ${blocks[i]!.type === "step" ? blocks[i]!.title : `Text block ${i + 1}`}`,
  }));
  const destination = {
    sectionId,
    previousBlockId: blocks[index - 1]?.id ?? null,
    nextBlockId: blocks[index]?.id ?? null,
  };
  const unchanged = JSON.stringify(destination) === JSON.stringify(reviewed);
  const locked = state.pending || state.unknown;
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
        <DialogTitle>Move {name}</DialogTitle>
        <DialogDescription>
          Choose an exact position in an existing Section. The block's content
          and screenshot stay attached.
        </DialogDescription>
        <p className="content-note">
          Reviewed current position{" "}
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
            disabled={locked || orderChanged || state.conflict}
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
            disabled={locked || orderChanged || state.conflict}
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
            disabled={locked || orderChanged || state.conflict || index === 0}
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
              locked ||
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
        <VirtualList
          items={Array.from({ length: blocks.length + 1 }, (_, i) => i)}
          resetKey={`${sectionId}:${index}`}
          label="Proposed block order"
          total={blocks.length + 1}
          getKey={(i) => String(i)}
          renderItem={(i) => (
            <div
              className={
                i === index ? "document-move-position" : "document-move-row"
              }
            >
              {i === index
                ? `${i + 1}. ${name} · proposed`
                : (() => {
                    const block = blocks[i < index ? i : i - 1]!;
                    return `${i + 1}. ${block.type === "step" ? block.title : "Text block"}`;
                  })()}
            </div>
          )}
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
        <div className="document-move-buttons">
          <Button variant="neutral" disabled={locked} onClick={onClose}>
            Cancel
          </Button>
          <Button
            disabled={
              locked || orderChanged || state.conflict || unchanged || !section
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
            {state.pending ? "Saving move…" : `Move to position ${index + 1}`}
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
