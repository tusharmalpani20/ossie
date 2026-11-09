import { ArrowLeft, RefreshCw, Trash2, Check } from 'lucide-react';
import { IconButton } from '@ossie/ui/components/icon-button';
import './document-option-dialog.css';
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import type {
  DocumentRemovalReview,
  DocumentRemovalStatus,
} from "@ossie/shared";
import { Button } from "@ossie/ui/components/button";
import {
  Dialog,
  DialogContent,
  DialogTitle,
  DialogDescription,
} from "@ossie/ui/components/dialog";
import { RemovalSaveController } from "./removal-save-controller";
import { api, ApiError } from "./api";
import type { ContentReceipt } from "./content-types";
import { beforeNavigateEvent } from "./navigation";
import "./screenshot-removal.css";

export function DocumentScreenshotRemovalDialog({
  contentId,
  projectId,
  generation,
  stepId,
  stepTitle,
  connected,
  onDenied,
  onAccepted,
  onClose,
  onDone,
  onReconnect,
  finalFocus,
}: {
  contentId: string;
  projectId: string;
  generation: number;
  stepId: string;
  stepTitle: string;
  connected: boolean;
  onDenied: () => void;
  onAccepted: (value: DocumentRemovalStatus) => Promise<void>;
  onClose: () => void;
  onDone: () => void;
  onReconnect: () => void;
  finalFocus: () => HTMLElement | null;
}) {
  const [, render] = useState(0),
    [error, setError] = useState(""),
    [reviewNotice, setReviewNotice] = useState("");
  const alive = useRef(false),
    scope = useRef(0),
    controller = useRef<RemovalSaveController | null>(null),
    reviewed = useRef<DocumentRemovalReview | null>(null),
    heading = useRef<HTMLHeadingElement>(null),
    popup = useRef<HTMLDivElement>(null),
    refresh = useRef<() => Promise<void>>(async () => {});
  const callbacks = useRef({
    onDenied,
    onAccepted,
    onClose,
    onDone,
    onReconnect,
  });
  callbacks.current = { onDenied, onAccepted, onClose, onDone, onReconnect };
  function paint() {
    if (alive.current) render((value) => value + 1);
  }
  function clear() {
    controller.current?.clear();
    reviewed.current = null;
    setError("");
    setReviewNotice("");
    callbacks.current.onDenied();
  }
  async function authority(
    epoch: number,
  ): Promise<"allowed" | "stale" | "denied"> {
    try {
      const value = await api<ContentReceipt>(
        `/api/contents/${encodeURIComponent(contentId)}`,
      );
      if (!alive.current || scope.current !== epoch) return "denied";
      if (
        value.content.projectId !== projectId ||
        value.content.kind !== "document"
      ) {
        clear();
        return "denied";
      }
      if (value.content.generation !== generation) {
        callbacks.current.onReconnect();
        return "stale";
      }
      return "allowed";
    } catch (reason) {
      if (!alive.current || scope.current !== epoch) return "denied";
      if (
        reason instanceof ApiError &&
        [401, 403, 404, 410].includes(reason.status)
      ) {
        clear();
        return "denied";
      }
      throw reason;
    }
  }
  useEffect(() => {
    alive.current = true;
    const epoch = ++scope.current;
    const instance = new RemovalSaveController(
      contentId,
      generation,
      stepId,
      () => {
        if (!alive.current || epoch !== scope.current) return;
        const next = instance.view.review;
        if (next && next.content.projectId !== projectId) {
          clear();
          return;
        }
        if (next && instance.view.phase === "ready") {
          if (
            reviewed.current &&
            (reviewed.current.baselineDigest !== next.baselineDigest ||
              reviewed.current.step.assetId !== next.step.assetId)
          )
            setReviewNotice(
              "This Step changed. Review its current screenshot, marks and Crop before confirming removal.",
            );
          reviewed.current = next;
        }
        paint();
      },
      () => authority(epoch),
      (value) => callbacks.current.onAccepted(value),
      undefined,
      clear,
    );
    controller.current = instance;
    void instance.review();
    let reads = 0;
    const check = async () => {
      const sequence = ++reads;
      try {
        const result = await authority(epoch);
        if (!alive.current || sequence !== reads || epoch !== scope.current)
          return;
        setError(
          result === "stale"
            ? "The Draft was replaced. Resolve any unconfirmed removal before reopening it."
            : "",
        );
      } catch (reason) {
        if (alive.current && sequence === reads && epoch === scope.current)
          setError(
            reason instanceof Error ? reason.message : "Access refresh failed.",
          );
      }
    };
    refresh.current = check;
    const focus = () => {
      void check();
    };
    const timer = window.setInterval(focus, 30000);
    window.addEventListener("focus", focus);
    const guard = (event: Event) => {
      if (instance.blocked) event.preventDefault();
    };
    const unload = (event: BeforeUnloadEvent) => {
      if (instance.blocked) {
        event.preventDefault();
        event.returnValue = "";
      }
    };
    window.addEventListener(beforeNavigateEvent, guard);
    window.addEventListener("beforeunload", unload);
    return () => {
      alive.current = false;
      scope.current++;
      reads++;
      instance.destroy();
      reviewed.current = null;
      refresh.current = async () => {};
      window.clearInterval(timer);
      window.removeEventListener("focus", focus);
      window.removeEventListener(beforeNavigateEvent, guard);
      window.removeEventListener("beforeunload", unload);
    };
  }, [contentId, projectId, generation, stepId]);
  const view = controller.current?.view,
    review = reviewed.current,
    locked = !!controller.current?.blocked,
    saved = view?.phase === "saved";
  useLayoutEffect(() => {
    const focused = document.activeElement;
    if (
      popup.current &&
      (!popup.current.contains(focused) ||
        (focused instanceof HTMLButtonElement && focused.disabled))
    )
      heading.current?.focus({ preventScroll: true });
  }, [view?.phase, view?.checking]);
  function close() {
    const current = controller.current;
    if (current?.blocked) return;
    if (current?.view.phase === "saved") {
      if (current.view.outcome?.content.generation !== generation)
        callbacks.current.onReconnect();
      callbacks.current.onDone();
    } else callbacks.current.onClose();
  }
  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open) close();
      }}
    >
      <DialogContent
        ref={popup}
        className="screenshot-removal-dialog document-option-dialog"
        initialFocus={heading}
        finalFocus={() =>
          controller.current?.view.phase === "saved" ? false : finalFocus()
        }
        showCloseButton={!locked}
      >
        <header className="document-option-header"><DialogTitle ref={heading} tabIndex={-1}>
          {saved
            ? "Screenshot removal confirmed"
            : "Remove this Step’s screenshot?"}
        </DialogTitle>
        <DialogDescription>
          {stepTitle} keeps its instruction and position in the
          Document.
        </DialogDescription></header>
      <div className="document-option-body">
        {error && (
          <div role="alert">
            <p>{error}</p>
            <Button
              variant="neutral"
              onClick={() => {
                void refresh.current();
              }}
            >
              Refresh access
            </Button>
          </div>
        )}
        {view?.error && (
          <p className="form-error" role="alert">
            {view.error}
          </p>
        )}
        {saved ? (
          <>
            <p role="status">
              {view.currentMatches
                ? "This Step has no screenshot. Its old marks and Crop were removed."
                : "The removal was confirmed earlier. The current Draft has newer changes; this receipt does not claim its screenshot remains absent."}
            </p>

          </>
        ) : (
          <>
            {view?.phase === "loading" ? (
              <div
                className="collection-skeleton"
                role="status"
                aria-label="Reviewing screenshot removal"
              >
                <div />
                <div />
              </div>
            ) : review ? (
              <>
                <div className="screenshot-removal-review">
                  <h2>{review.step.title}</h2>
                  <p>
                    {view?.phase === "ready"
                      ? "Current screenshot"
                      : "Last reviewed screenshot"}{" "}
                    · {review.step.annotations.length} saved mark
                    {review.step.annotations.length === 1 ? "" : "s"}
                    {review.step.crop ? " · Crop applied" : ""}
                  </p>
                  <p>
                    Removing the screenshot also removes its saved marks
                    {review.step.crop ? " and Crop" : ""} from this Step.
                  </p>
                </div>
                {reviewNotice && <p role="status">{reviewNotice}</p>}
                <p className="screenshot-removal-policy">
                  Removing this screenshot does not delete its original file.
                  Other Steps, retained history and existing Publications stay
                  unchanged.
                </p>
              </>
            ) : (
              <p>
                The screenshot could not be reviewed. Your Step has not changed.
              </p>
            )}
            {view?.phase === "pending" && (
              <p role="status">
                Removing screenshot… Keep this review open until its result is
                confirmed.
              </p>
            )}

          </>
        )}
      </div>
      {saved ? <div className="screenshot-removal-actions document-option-footer"><IconButton label="Done · Return to Step editor" onClick={close}><Check aria-hidden="true" /></IconButton></div> : (<div className="screenshot-removal-actions document-option-footer">
              <IconButton variant="neutral" disabled={locked} onClick={close} label={"Cancel"}><ArrowLeft aria-hidden="true" /></IconButton>
              {view?.phase === "unknown" ? (
                <IconButton disabled={view.checking}
                  onClick={() => {
                    void controller.current?.check();
                  }} label={view.checking ? "Checking removal…" : "Check removal status"}><RefreshCw aria-hidden="true" /></IconButton>
              ) : view?.phase === "failed" ? (
                <IconButton disabled={!connected || !!error}
                  onClick={() => {
                    void controller.current?.review();
                  }} label={"Refresh comparison"}><RefreshCw aria-hidden="true" /></IconButton>
              ) : (
                <IconButton variant="danger"
                  disabled={
                    locked || !connected || !!error || view?.phase !== "ready"
                  }
                  onClick={() => {
                    void controller.current?.save();
                  }} label={"Remove screenshot"}><Trash2 aria-hidden="true" /></IconButton>
              )}
            </div>)}
      </DialogContent>
    </Dialog>
  );
}
