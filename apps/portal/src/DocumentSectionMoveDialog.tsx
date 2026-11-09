import { ArrowLeft, ArrowRightLeft } from 'lucide-react';
import { IconButton } from '@ossie/ui/components/icon-button';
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
import "./document-move-dialog.css";
import "./document-option-dialog.css";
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
        ? "1 · At the start"
        : index === others.length
          ? `${index + 1} · At the end`
          : `${index + 1} · Before ${others[index]!.title}`,
  }));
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
      <DialogContent className="document-move-dialog document-move-dialog-compact document-option-dialog" showCloseButton={!locked}>
        <div className="document-move-heading document-option-header">
        <DialogTitle>Move Section “{reviewed.title}”</DialogTitle>
        <DialogDescription className="sr-only">
          Move this Section with all its blocks attached.
        </DialogDescription>
        </div>
        <div className="document-move-review document-option-body">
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
        {orderChanged && (
          <p className="form-error" role="alert">
            The Section order changed. Review the current order.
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
        <div className="document-move-buttons document-move-actions document-option-footer">
          <IconButton variant="neutral" disabled={locked} onClick={onClose} label={"Cancel"}><ArrowLeft aria-hidden="true" /></IconButton>
          <IconButton disabled={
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
            }} label={state.pending ? "Moving…" : "Move"}><ArrowRightLeft aria-hidden="true" /></IconButton>
        </div>
      </DialogContent>
    </Dialog>
  );
}
