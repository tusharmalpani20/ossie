import { useLayoutEffect, useMemo, useRef } from "react";
import { Button } from "@ossie/ui/components/button";
import {
  Dialog,
  DialogContent,
  DialogTitle,
  DialogDescription,
} from "@ossie/ui/components/dialog";
import { VirtualList } from "@ossie/ui/components/virtual-list";
import {
  demoHistoryChanges,
  type HistoryChange,
} from "./demo-history-diff";
import { historyTime } from "./document-history-types";
import type { DemoRestoreView } from "./useDemoRestore";
import "./document-restore.css";
function counts(draft: import("@ossie/shared").DemoDraft) {
  const screens = draft.chapters.flatMap(chapter => chapter.screens);
  return `${draft.chapters.length} Chapters · ${screens.length} Screens · ${screens.reduce((sum, screen) => sum + screen.overlays.length, 0)} Guides`;
}
function comparisonValue(change: HistoryChange, side: "before" | "after") {
  const value = change[side];
  if (value === null) return <p>Not present</p>;
  return <p className="document-history-text">{value || "Empty"}</p>;
}
export function DemoRestoreDialog({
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
  view: DemoRestoreView;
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
        ? demoHistoryChanges(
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
        <div className="document-restore-body">
        <DialogTitle ref={heading} tabIndex={-1}>
          {title}
        </DialogTitle>
        <DialogDescription>
          {view.phase === "pending"
            ? "Waiting for the server to confirm the restored Draft and its saved history record."
            : view.phase === "unknown"
              ? "The response was not confirmed. The Working Draft may already have changed. Check the exact restore outcome before editing or restoring again."
              : view.phase === "success"
                ? "A new saved history record confirms the whole-Demo restore."
                : view.phase === "reviewing"
                  ? "Loading the current saved Draft, selected history point and protected media checks."
                  : "Restore the whole Demo Working Draft, including its title, summary, Chapters, Screens, Guides, destinations, appearance and media references."}
        </DialogDescription>
        {view.error && (
          <p className="ossie-alert" role="alert">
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
                <p className="document-history-text">{view.review.current.title}</p>
                <p>
                  Generation {view.review.content.generation} · Revision {view.review.content.revision} ·{" "}
                  {counts(view.review.current)}
                </p>
              </section>
              <section>
                <strong>Requested historical Draft</strong>
                <p className="document-history-text">{view.review.requested.title}</p>
                <p>
                  Saved generation {view.review.event.generation} · Revision {view.review.event.revision} · {counts(view.review.requested)}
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
                <p className="content-note">This comparison identifies recorded media without loading screenshots. Source-relative Guide points and destinations come from the requested saved Draft.</p>
                <p>
                  {view.review.media.available} of {view.review.media.required}{" "}
                  protected images verified, including retained hidden Screens.
                </p>
                {!!missing.length && (
                  <div className="ossie-alert" role="alert">
                    <p>
                      Restore is unavailable until these historical images can
                      be verified:
                    </p>
                    <ul>
                      {missing.map((item) => (
                        <li key={item.assetId}>
                          <span className="document-history-text">{item.screenTitles.join("; ") || "Saved Screen image"}</span>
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
            <div className="document-restore-states">
              <section>
                <strong>Confirmed Restore receipt</strong>
                <p>Generation {operation.generation} · Revision {operation.revision}</p>
                <p>Recorded at {historyTime(operation.createdAt)}</p>
              </section>
              <section>
                <strong>Current saved Draft</strong>
                <p className="document-history-text">{outcome.content.title}</p>
                <p>Generation {outcome.content.generation} · Revision {outcome.content.revision} · {counts(outcome.draft)}</p>
              </section>
            </div>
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
            <Button disabled>Restore in progress…</Button>
          ) : view.phase === "unknown" ? (
            <Button disabled={view.checking} onClick={onCheck}>
              {view.checking
                ? "Checking restore status…"
                : "Check restore status"}
            </Button>
          ) : view.phase === "success" ? (
            <>
              <Button
                variant="neutral"
                onClick={() => operation && onEvent(operation.historyId)}
              >
                View recorded restore
              </Button>
              <Button onClick={onEditor}>Open current editor</Button>
            </>
          ) : (
            <>
              <Button variant="neutral" onClick={onClose}>
                Cancel
              </Button>
              {view.phase === "reviewing" ? (
                <Button disabled>Reviewing…</Button>
              ) : view.phase === "failed" ? (
                view.historyId && (
                  <Button onClick={onReview}>Review current Draft</Button>
                )
              ) : (
                <>
                  <Button variant="neutral" onClick={onReview}>
                    Refresh comparison
                  </Button>
                  <Button
                    disabled={
                      !!missing.length ||
                      !view.review ||
                      view.review.media.available !== view.review.media.required
                    }
                    onClick={onSubmit}
                  >
                    Restore Working Draft
                  </Button>
                </>
              )}
            </>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}
