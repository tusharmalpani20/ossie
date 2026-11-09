import { Undo2, RefreshCw, History, FilePenLine, ArrowLeft } from 'lucide-react';
import { IconButton } from '@ossie/ui/components/icon-button';
import { useLayoutEffect, useMemo, useRef } from "react";
import { Button } from "@ossie/ui/components/button";
import {
  Dialog,
  DialogContent,
  DialogTitle,
  DialogDescription,
} from "@ossie/ui/components/dialog";
import { VirtualList } from "@ossie/ui/components/virtual-list";
import { DocumentBodyRenderer } from "./DocumentBodyRenderer";
import {
  documentHistoryChanges,
  type HistoryChange,
} from "./document-history-diff";
import { historyTime } from "./document-history-types";
import type { RestoreView } from "./useDocumentRestore";
import "./document-restore.css";
function comparisonValue(change: HistoryChange, side: "before" | "after") {
  const value = change[side];
  if (value === null) return <p>Not present</p>;
  if (typeof value === "string")
    return <p className="document-history-text">{value || "Empty"}</p>;
  if (
    value.content.every(
      (block) => block.type === "paragraph" && !block.content.length,
    )
  )
    return <p>Empty body</p>;
  return <DocumentBodyRenderer body={value} />;
}
export function DocumentRestoreDialog({
  view,
  onClose,
  onReview,
  onSubmit,
  onCheck,
  onEditor,
  onEvent,
  onLibrary,
  finalFocus,
}: {
  view: RestoreView;
  onClose: () => void;
  onReview: () => void;
  onSubmit: () => void;
  onCheck: () => void;
  onEditor: () => void;
  onEvent: (id: string) => void;
  onLibrary: () => void;
  finalFocus: () => HTMLElement | null;
}) {
  const popup = useRef<HTMLDivElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  useLayoutEffect(() => {
    if (view.phase === "idle" || !popup.current?.isConnected) return;
    const focused = document.activeElement;
    // A result can remove or disable the submitted action. Retain other
    // focused controls, but keep the transition inside this open dialog.
    if (!popup.current.contains(focused) || focused?.matches(":disabled"))
      heading.current?.focus();
  }, [view.phase, view.checking]);
  const locked = view.phase === "pending" || view.phase === "unknown";
  const changes = useMemo(
    () =>
      view.review
        ? documentHistoryChanges(
            view.review.current,
            view.review.requested,
          ).map((value, index) => ({ ...value, key: String(index) }))
        : [],
    [view.review],
  );
  const missing = view.review?.media.missing ?? [];
  const outcome = view.outcome,
    operation = outcome?.operation;
  const currentIsRestore =
    !!operation &&
    outcome?.content.generation === operation.generation &&
    outcome.content.revision === operation.revision;
  const title =
    view.phase === "pending"
      ? "Restoring the Working Draft"
      : view.phase === "unknown"
        ? "Restore status not confirmed"
        : view.phase === "success"
          ? "Working Draft restore confirmed"
          : view.phase === "failed"
            ? "Restore needs review"
            : view.phase === "reviewing"
              ? "Reviewing the Working Draft"
              : "Restore the Working Draft?";
  return (
    <Dialog
      open={view.phase !== "idle"}
      onOpenChange={(open) => {
        if (!open && !locked) onClose();
      }}
    >
      <DialogContent
        ref={popup}
        className="document-restore-dialog"
        showCloseButton={!locked}
        initialFocus={heading}
        finalFocus={finalFocus}
      >
        <header className="document-restore-header">
        <DialogTitle ref={heading} tabIndex={-1}>
          {title}
        </DialogTitle>
        <DialogDescription>
          {view.phase === "pending"
            ? "Waiting for the server to confirm the restored Draft and its saved history record."
            : view.phase === "unknown"
              ? "The response was not confirmed. The Working Draft may already have changed. Check the exact restore outcome before editing or restoring again."
              : view.phase === "success"
                ? "A new saved history record confirms the whole-Document restore."
                : view.phase === "reviewing"
                  ? "Loading the current saved Draft, selected history point and protected media checks."
                  : "Restore the whole Document Working Draft, including its titles, summary, Sections, block order, content and media references."}
        </DialogDescription>
        </header>
        <div className="document-restore-body">
        {view.error && (
          <p className="form-error" role="alert">
            {view.error}
          </p>
        )}
        {view.review && view.phase !== "success" && (
          <>
            <p>
              <strong>{view.review.content.title}</strong>
              <br />
              Selected point: {view.review.event.actor.name} ·{" "}
              {historyTime(view.review.event.createdAt)}
            </p>
            <div className="document-restore-states">
              <section>
                <strong>
                  {locked
                    ? "Last known Draft"
                    : view.phase === "failed"
                      ? "Last reviewed Draft"
                      : "Current Draft at review"}
                </strong>
                <p>{view.review.current.title}</p>
                <p>
                  Revision {view.review.content.revision} ·{" "}
                  {view.review.current.sections.length} Sections
                </p>
              </section>
              <section>
                <strong>Requested historical Draft</strong>
                <p>{view.review.requested.title}</p>
                <p>
                  {view.review.requested.sections.length} Sections ·{" "}
                  {view.review.requested.sections.reduce(
                    (sum, section) => sum + section.blocks.length,
                    0,
                  )}{" "}
                  blocks
                </p>
              </section>
            </div>
            {!locked && (
              <>
                <p>
                  {changes.length} affected field or order comparison
                  {changes.length === 1 ? "" : "s"}.{" "}
                  {changes.length === 0
                    ? "This explicit restore still records a new saved change."
                    : ""}
                </p>
                {!!changes.length && (
                  <VirtualList
                    items={changes}
                    getKey={(change) => change.key}
                    resetKey={`${view.review.event.id}:${view.review.content.generation}:${view.review.content.revision}`}
                    label="Current and requested Draft comparisons"
                    total={changes.length}
                    renderItem={(change) => (
                      <section className="document-history-change">
                        <h3>{change.label}</h3>
                        <div className="document-history-values">
                          <div>
                            <strong>
                              {view.phase === "failed"
                                ? "Last reviewed"
                                : "Current"}
                            </strong>
                            {comparisonValue(change, "before")}
                          </div>
                          <div>
                            <strong>Requested</strong>
                            {comparisonValue(change, "after")}
                          </div>
                        </div>
                      </section>
                    )}
                  />
                )}
                <p>
                  {view.review.media.available} of {view.review.media.required}{" "}
                  protected images verified.
                </p>
                {!!missing.length && (
                  <div className="form-error" role="alert">
                    <p>
                      Restore is unavailable until these historical images can
                      be verified:
                    </p>
                    <ul>
                      {missing.map((item) => (
                        <li key={item.assetId}>
                          {item.stepTitles.join(", ") || "Saved image"}
                        </li>
                      ))}
                    </ul>
                    <Button variant="neutral" onClick={onLibrary}>
                      Open Project Media Library
                    </Button>
                  </div>
                )}
              </>
            )}
          </>
        )}
        {operation && outcome && (
          <>
            <p>
              <strong>{outcome.content.title}</strong>
            </p>
            <p>
              Restore recorded at {historyTime(operation.createdAt)} · revision{" "}
              {operation.revision}.
            </p>
            <p className="content-note">
              {currentIsRestore
                ? "The saved Draft returned with this confirmation matches the restore. Opening the editor loads the latest current state."
                : "The restore is confirmed. The saved Draft returned with this confirmation already has newer changes; opening the editor loads the latest current state."}
            </p>
          </>
        )}
        {(view.phase === "ready" || view.phase === "failed") && (
          <p className="content-note">
            Your edits must be saved before entering history. Other open editors
            may retain local proposals and will need to reopen the restored
            Draft explicitly.
          </p>
        )}
        <p className="document-restore-policy">
          Earlier history and immutable original images remain retained. Restore
          changes the Working Draft. Existing Publications and shared Links are
          unchanged.
        </p>
        </div>
        <div className="document-restore-actions">
          {view.phase === "pending" ? (
            <IconButton disabled label={"Restore in progress…"}><Undo2 aria-hidden="true" /></IconButton>
          ) : view.phase === "unknown" ? (
            <IconButton disabled={view.checking} onClick={onCheck} label={view.checking
                ? "Checking restore status…"
                : "Check restore status"}><RefreshCw aria-hidden="true" /></IconButton>
          ) : view.phase === "success" ? (
            <>
              <IconButton variant="neutral"
                onClick={() => operation && onEvent(operation.historyId)} label={"View recorded restore"}><History aria-hidden="true" /></IconButton>
              <IconButton onClick={onEditor} label={"Open current editor"}><FilePenLine aria-hidden="true" /></IconButton>
            </>
          ) : (
            <>
              <IconButton variant="neutral" onClick={onClose} label={"Cancel"}><ArrowLeft aria-hidden="true" /></IconButton>
              {view.phase === "reviewing" ? (
                <IconButton disabled label={"Reviewing…"}><RefreshCw aria-hidden="true" /></IconButton>
              ) : view.phase === "failed" ? (
                view.historyId && (
                  <IconButton onClick={onReview} label={"Review current Draft"}><RefreshCw aria-hidden="true" /></IconButton>
                )
              ) : (
                <>
                  <IconButton variant="neutral" onClick={onReview} label={"Refresh comparison"}><RefreshCw aria-hidden="true" /></IconButton>
                  <IconButton disabled={
                      !!missing.length ||
                      !view.review ||
                      view.review.media.available !== view.review.media.required
                    }
                    onClick={onSubmit} label={"Restore Working Draft"}><Undo2 aria-hidden="true" /></IconButton>
                </>
              )}
            </>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}
