import { useEffect, useLayoutEffect, useRef, useState } from "react";
import type {
  DocumentCrop,
  DocumentRedactionStatus,
  DocumentRedactionReview,
} from "@ossie/shared";
import { Button } from "@ossie/ui/components/button";
import {
  Dialog,
  DialogContent,
  DialogTitle,
  DialogDescription,
} from "@ossie/ui/components/dialog";
import { Textarea } from "@ossie/ui/components/textarea";
import {
  Select,
  SelectTrigger,
  SelectValue,
  SelectContent,
  SelectItem,
} from "@ossie/ui/components/select";
import { Field, fieldDescription } from "@ossie/ui/components/field";
import { CropStage } from "./CropStage";
import { RedactionPreview } from "./RedactionPreview";
import { DocumentAnnotatedImage } from "./DocumentAnnotatedImage";
import { AnnotationHistory } from "./annotation-history";
import { adjustRectangle } from "./annotation-geometry";
import { cropProjection } from "./document-crop";
import { RedactionSaveController } from "./redaction-save-controller";
import { beforeNavigateEvent } from "./navigation";
import "./document-crop.css";
import "./document-redaction.css";
type Candidate = {
  region: DocumentCrop | null;
  altText: string;
  decorative: boolean;
};
export function DocumentRedactionDialog({
  contentId,
  projectId,
  generation,
  stepId,
  connected,
  stale,
  authority,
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
  connected: boolean;
  stale: boolean;
  authority: () => Promise<"allowed" | "stale" | "denied">;
  onDenied: () => void;
  onAccepted: (value: DocumentRedactionStatus) => Promise<void>;
  onClose: () => void;
  onDone: () => void;
  onReconnect: () => void;
  finalFocus: () => HTMLElement | null;
}) {
  const [, render] = useState(0);
  const [conflict, setConflict] = useState(false),
    [imageLoaded, setImageLoaded] = useState(false),
    [imageFailed, setImageFailed] = useState(false),
    [imageVersion, setImageVersion] = useState(0),
    [fieldError, setFieldError] = useState(""),
    [authorityError, setAuthorityError] = useState("");
  const alive = useRef(false),
    controller = useRef<RedactionSaveController | null>(null),
    history = useRef<AnnotationHistory<Candidate> | null>(null),
    baselineDigest = useRef<string | null>(null),
    reviewedAsset = useRef<string | null>(null),
    candidateReview = useRef<DocumentRedactionReview | null>(null),
    refreshAuthority = useRef<() => Promise<void>>(async () => {}),
    heading = useRef<HTMLHeadingElement>(null),
    popup = useRef<HTMLDivElement>(null),
    alt = useRef<HTMLTextAreaElement>(null);
  const callbacks = useRef({
    authority,
    onDenied,
    onAccepted,
    onClose,
    onDone,
    onReconnect,
  });
  callbacks.current = {
    authority,
    onDenied,
    onAccepted,
    onClose,
    onDone,
    onReconnect,
  };
  const view = controller.current?.view,
    review = candidateReview.current,
    value = history.current?.value;
  const locked = !!controller.current?.blocked;
  const disabled =
    locked ||
    !connected ||
    stale ||
    conflict ||
    !imageLoaded ||
    imageFailed ||
    !!authorityError ||
    view?.phase !== "ready";
  function paint() {
    if (alive.current) render((count) => count + 1);
  }
  function clear() {
    controller.current?.clear();
    history.current = null;
    baselineDigest.current = null;
    candidateReview.current = null;
    reviewedAsset.current = null;
    setFieldError("");
    setAuthorityError("");
    setConflict(false);
    setImageLoaded(false);
    callbacks.current.onDenied();
  }
  useEffect(() => {
    alive.current = true;
    const instance = new RedactionSaveController(
      contentId,
      generation,
      stepId,
      () => {
        if (!alive.current) return;
        const review = controller.current?.view.review;
        if (review) {
          if (
            history.current &&
            (baselineDigest.current !== review.baselineDigest ||
              reviewedAsset.current !== review.step.assetId)
          )
            setConflict(true);
          if (!history.current) {
            history.current = new AnnotationHistory({
              region: null,
              altText: review.step.altText,
              decorative: review.step.decorative,
            });
            baselineDigest.current = review.baselineDigest;
            reviewedAsset.current = review.step.assetId;
            candidateReview.current = review;
          }
        }
        if (controller.current?.view.phase === "ready") setAuthorityError("");
        paint();
      },
      () => callbacks.current.authority(),
      (value) => callbacks.current.onAccepted(value),
      undefined,
      clear,
    );
    controller.current = instance;
    void instance.review();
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
    let authorityRead = 0;
    const check = async () => {
      const sequence = ++authorityRead;
      try {
        const result = await callbacks.current.authority();
        if (!alive.current || sequence !== authorityRead) return;
        if (result === "denied") {
          clear();
          return;
        }
        setAuthorityError(
          result === "stale"
            ? "The Draft was replaced. Resolve any unconfirmed copy before returning to the current Draft."
            : "",
        );
      } catch (failure) {
        if (alive.current && sequence === authorityRead)
          setAuthorityError(
            failure instanceof Error
              ? failure.message
              : "Access refresh failed.",
          );
      }
    };
    refreshAuthority.current = check;
    const focus = () => {
      void check();
    };
    window.addEventListener("focus", focus);
    const timer = window.setInterval(focus, 30000);
    return () => {
      alive.current = false;
      authorityRead++;
      refreshAuthority.current = async () => {};
      instance.destroy();
      history.current = null;
      candidateReview.current = null;
      window.removeEventListener(beforeNavigateEvent, guard);
      window.removeEventListener("beforeunload", unload);
      window.removeEventListener("focus", focus);
      window.clearInterval(timer);
    };
  }, [contentId, generation, stepId]);
  useLayoutEffect(() => {
    const focused = document.activeElement;
    if (
      popup.current &&
      (!popup.current.contains(focused) ||
        (focused instanceof HTMLButtonElement && focused.disabled))
    )
      heading.current?.focus({ preventScroll: true });
  }, [view?.phase, view?.checking]);
  function change(value: Candidate) {
    if (disabled) return;
    history.current?.change(value);
    if (value.decorative || value.altText.trim()) setFieldError("");
    paint();
  }
  function commit() {
    history.current?.commit();
    paint();
  }
  function adjust(dx: number, dy: number, resize = false) {
    if (disabled || !value?.region || !review) return;
    change({
      ...value,
      region: adjustRectangle(
        value.region,
        dx / review.source.width,
        dy / review.source.height,
        resize,
        { width: 1 / review.source.width, height: 1 / review.source.height },
      ),
    });
    commit();
  }
  function undo(direction: "undo" | "redo") {
    if (disabled) return;
    history.current?.[direction]();
    if (
      history.current?.value.decorative ||
      history.current?.value.altText.trim()
    )
      setFieldError("");
    paint();
  }
  async function create() {
    const candidate = history.current?.value;
    if (disabled || !candidate?.region) return;
    const latest = controller.current?.view.review;
    if (
      !latest ||
      latest.step.assetId !== reviewedAsset.current ||
      latest.baselineDigest !== baselineDigest.current
    ) {
      setConflict(true);
      return;
    }
    commit();
    if (
      (!candidate.decorative && !candidate.altText.trim()) ||
      candidate.altText.length > 1000
    ) {
      setFieldError(
        "Describe the resulting screenshot before creating its redacted copy.",
      );
      alt.current?.focus();
      return;
    }
    await controller.current?.save({ ...candidate, region: candidate.region });
  }
  function close() {
    const current = controller.current;
    if (current?.blocked) return;
    if (current?.view.phase === "saved") {
      if (current.view.outcome?.content.generation !== generation)
        callbacks.current.onReconnect();
      callbacks.current.onDone();
    } else callbacks.current.onClose();
  }
  const choices = [
    { value: "informative", label: "Informative screenshot" },
    { value: "decorative", label: "Decorative screenshot" },
  ];
  const source = review
    ? `/api/projects/${encodeURIComponent(projectId)}/media/${encodeURIComponent(review.step.assetId)}/original?v=${imageVersion}`
    : "";
  const currentStep = view?.outcome?.draft.sections
    ?.flatMap((section) => section.blocks)
    .find((block) => block.id === stepId);
  const saved = view?.phase === "saved";
  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open) close();
      }}
    >
      <DialogContent
        className="document-crop-dialog document-redaction-dialog"
        ref={popup}
        initialFocus={heading}
        finalFocus={() =>
          controller.current?.view.phase === "saved" ? false : finalFocus()
        }
        showCloseButton={!locked}
        onKeyDown={(event) => {
          if (
            (event.ctrlKey || event.metaKey) &&
            event.key.toLowerCase() === "z"
          ) {
            event.preventDefault();
            event.stopPropagation();
            undo(event.shiftKey ? "redo" : "undo");
          }
        }}
      >
        <DialogTitle ref={heading} tabIndex={-1}>
          {saved
            ? "Redacted copy created"
            : view?.phase === "pending"
              ? "Creating redacted copy…"
              : view?.phase === "unknown"
                ? "Redacted copy awaiting confirmation"
                : view?.phase === "failed"
                  ? "Could not create redacted copy"
                  : "Create a redacted copy"}
        </DialogTitle>
        <DialogDescription>
          {saved
            ? "The confirmed operation created a separate Project Media Asset."
            : "Choose one area to remove from every frame of a new image. This Step will use the redacted copy."}
        </DialogDescription>
        {!saved && (
          <p className="content-note">
            Replacing this screenshot clears its saved annotations. Its saved
            crop is retained. The original image, other Steps, history and
            existing Publications keep their images.
          </p>
        )}
        {(view?.error || authorityError) && (
          <p className="ossie-alert" role="alert">
            {view?.error || `Access refresh failed: ${authorityError}`}
          </p>
        )}
        {authorityError && (
          <Button
            variant="neutral"
            onClick={() => void refreshAuthority.current()}
          >
            Refresh access
          </Button>
        )}
        {conflict && (
          <p className="ossie-alert" role="alert">
            The saved Step changed after your review. Your candidate remains
            here. Cancel and reopen True Redaction to review the new screenshot
            and saved state.
          </p>
        )}
        {saved ? (
          <>
            <p role="status">
              {view.currentMatches
                ? "The Step currently uses this redacted copy."
                : "This operation was confirmed earlier. The current Step or Draft has newer changes; the earlier redaction is not a statement about the current image."}
            </p>
            {view.outcome?.content.generation === generation &&
              currentStep?.type === "step" &&
              currentStep.assetId && (
                <DocumentAnnotatedImage
                  className="redaction-saved-image"
                  src={`/api/projects/${encodeURIComponent(projectId)}/media/${encodeURIComponent(currentStep.assetId)}/original`}
                  altText={currentStep.altText}
                  decorative={currentStep.decorative}
                  crop={currentStep.crop}
                  annotations={currentStep.annotations}
                  onError={() => {
                    setImageFailed(true);
                    void refreshAuthority.current();
                  }}
                />
              )}
            {imageFailed && (
              <p role="alert">
                The saved image could not load. Reopen the Step to refresh its
                protected image.
              </p>
            )}
            <div className="crop-dialog-actions">
              <Button onClick={close}>Done · Return to Step editor</Button>
            </div>
          </>
        ) : review && value ? (
          <>
            <div className="crop-comparison">
              <section>
                <h3>Original source</h3>
                <CropStage
                  regionName="redaction region"
                  src={source}
                  altText={review.step.decorative ? "" : review.step.altText}
                  annotations={review.step.annotations}
                  crop={value.region}
                  source={review.source}
                  disabled={disabled}
                  onBegin={() => history.current?.begin()}
                  onChange={(region) =>
                    change({ ...history.current!.value, region })
                  }
                  onCommit={commit}
                  onCancel={() => {
                    history.current?.cancel();
                    paint();
                  }}
                  onLoaded={() => setImageLoaded(true)}
                  onFailed={() => {
                    setImageFailed(true);
                    setImageLoaded(false);
                    void refreshAuthority.current();
                  }}
                />
              </section>
              <section>
                <h3>Redacted copy preview</h3>
                <div
                  className="crop-result-slot"
                  style={{
                    aspectRatio: review.source.width / review.source.height,
                  }}
                >
                  <div
                    className="crop-result-fit"
                    style={{
                      width:
                        review.step.crop &&
                        cropProjection(review.source, review.step.crop)
                          ? `${Math.min(1, review.step.crop.width / review.step.crop.height) * 100}%`
                          : "100%",
                    }}
                  >
                    <RedactionPreview
                      src={source}
                      altText={value.decorative ? "" : value.altText}
                      region={value.region}
                      source={review.source}
                      crop={review.step.crop}
                      onError={() => {
                        setImageFailed(true);
                        setImageLoaded(false);
                        void refreshAuthority.current();
                      }}
                    />
                  </div>
                </div>
                <p>
                  {review.step.crop ? "Saved crop retained" : "Full screenshot"}
                </p>
              </section>
            </div>
            <p>
              Preview only. The selected area becomes opaque black in every
              source frame
              {review.source.pages > 1
                ? ` (${review.source.pages} source frames)`
                : ""}
              , covering outward source-pixel edges. Draw a region, move it, or
              resize its handle. Arrows move one pixel; Shift moves ten; Alt and
              arrows resize.
            </p>
            {!imageLoaded && !imageFailed && (
              <p role="status">Loading verified source screenshot…</p>
            )}
            {imageFailed && (
              <p className="ossie-alert" role="alert">
                The original screenshot could not be verified.{" "}
                <Button
                  variant="neutral"
                  disabled={locked}
                  onClick={() => {
                    setImageFailed(false);
                    setImageLoaded(false);
                    setImageVersion((version) => version + 1);
                    void controller.current?.review();
                  }}
                >
                  Retry screenshot
                </Button>
              </p>
            )}
            <div className="crop-controls">
              <Button
                variant="neutral"
                disabled={disabled}
                onClick={() => {
                  change({
                    ...value,
                    region: { x: 0.1, y: 0.1, width: 0.8, height: 0.8 },
                  });
                  commit();
                }}
              >
                Choose central region
              </Button>
              <Button
                variant="neutral"
                disabled={disabled || !history.current?.undoCount}
                onClick={() => undo("undo")}
              >
                Undo ({history.current?.undoCount ?? 0})
              </Button>
              <Button
                variant="neutral"
                disabled={disabled || !history.current?.redoCount}
                onClick={() => undo("redo")}
              >
                Redo ({history.current?.redoCount ?? 0})
              </Button>
            </div>
            <div
              className="crop-controls"
              role="group"
              aria-label="Adjust redaction region"
            >
              {[
                { label: "Move left", dx: -1, dy: 0 },
                { label: "Move right", dx: 1, dy: 0 },
                { label: "Move up", dx: 0, dy: -1 },
                { label: "Move down", dx: 0, dy: 1 },
                { label: "Narrower", dx: -1, dy: 0, resize: true },
                { label: "Wider", dx: 1, dy: 0, resize: true },
                { label: "Shorter", dx: 0, dy: -1, resize: true },
                { label: "Taller", dx: 0, dy: 1, resize: true },
              ].map((action) => (
                <Button
                  key={action.label}
                  variant="neutral"
                  disabled={disabled || !value.region}
                  onClick={() => adjust(action.dx, action.dy, action.resize)}
                >
                  {action.label}
                </Button>
              ))}
            </div>
            <Field id="redaction-purpose" label="Screenshot purpose">
              <Select
                items={choices}
                value={value.decorative ? "decorative" : "informative"}
                disabled={disabled}
                onValueChange={(purpose) => {
                  change({ ...value, decorative: purpose === "decorative" });
                  commit();
                }}
              >
                <SelectTrigger id="redaction-purpose">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {choices.map((choice) => (
                    <SelectItem key={choice.value} value={choice.value}>
                      {choice.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <small>
                Choose Decorative only when the image conveys no instruction or
                information.
              </small>
            </Field>
            <Field
              id="redaction-alt"
              label={`Resulting screenshot alt text${value.decorative ? " (optional)" : " (required)"}`}
              error={fieldError}
            >
              <Textarea
                id="redaction-alt"
                ref={alt}
                value={value.altText}
                disabled={disabled}
                maxLength={1000}
                required={!value.decorative}
                aria-invalid={!!fieldError}
                aria-describedby={fieldDescription(
                  "redaction-alt",
                  undefined,
                  fieldError,
                )}
                onFocus={() => history.current?.begin()}
                onBlur={commit}
                onChange={(event) =>
                  change({ ...value, altText: event.target.value })
                }
              />
            </Field>
            <div className="crop-dialog-actions">
              <Button variant="neutral" disabled={locked} onClick={onClose}>
                Cancel
              </Button>
              {view?.phase === "unknown" ? (
                <Button
                  disabled={view.checking}
                  onClick={() => void controller.current?.check()}
                >
                  {view.checking ? "Checking…" : "Check redaction status"}
                </Button>
              ) : view?.phase === "failed" ? (
                <Button
                  disabled={conflict}
                  onClick={() => void controller.current?.review()}
                >
                  Review before retry
                </Button>
              ) : (
                <Button
                  disabled={disabled || !value.region || !!fieldError}
                  onClick={() => void create()}
                >
                  {view?.phase === "pending"
                    ? "Creating…"
                    : "Create redacted copy"}
                </Button>
              )}
            </div>
          </>
        ) : (
          <>
            {view?.phase === "loading" ? (
              <div className="content-skeleton" aria-hidden="true">
                <div />
                <div />
              </div>
            ) : (
              <p>
                Screenshot review is unavailable. Your Step has not been changed
                by this review.
              </p>
            )}
            <div className="crop-dialog-actions">
              <Button variant="neutral" onClick={onClose}>
                Cancel
              </Button>
              {view?.phase === "failed" && (
                <Button onClick={() => void controller.current?.review()}>
                  Retry review
                </Button>
              )}
            </div>
          </>
        )}
        {!saved && !connected && (
          <p>
            Reconnect and synchronize the Draft before creating a redacted copy.{" "}
            <Button variant="neutral" onClick={onReconnect}>
              Reconnect &amp; check
            </Button>
          </p>
        )}
      </DialogContent>
    </Dialog>
  );
}
