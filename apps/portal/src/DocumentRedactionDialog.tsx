import { useEffect, useLayoutEffect, useRef, useState } from "react";
import type {
  DocumentCrop,
  DocumentRedactionStatus,
  DocumentRedactionReview,
} from "@ossie/shared";
import { IconButton } from "@ossie/ui/components/icon-button";
import { ArrowDown, ArrowLeft, ArrowRight, ArrowUp, Check, ChevronsDown, ChevronsLeft, ChevronsRight, ChevronsUp, Plus, Redo2, RefreshCw, Undo2, X } from "lucide-react";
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
import { RadioGroup, RadioGroupItem } from "@ossie/ui/components/radio-group";
import { CropStage } from "./CropStage";
import { RedactionPreview } from "./RedactionPreview";
import { DocumentAnnotatedImage } from "./DocumentAnnotatedImage";
import { AnnotationHistory } from "./annotation-history";
import { adjustRectangle } from "./annotation-geometry";
import { cropProjection } from "./document-crop";
import { RedactionSaveController } from "./redaction-save-controller";
import { ProjectMediaRedactionController } from "./project-media-redaction-controller";
import { beforeNavigateEvent } from "./navigation";
import "./document-crop.css";
import "./document-redaction.css";
type Candidate = {
  region: DocumentCrop | null;
  altText: string;
  decorative: boolean;
};
const adjustmentActions = [
  { label: "Move left", dx: -1, dy: 0, icon: ArrowLeft },
  { label: "Move right", dx: 1, dy: 0, icon: ArrowRight },
  { label: "Move up", dx: 0, dy: -1, icon: ArrowUp },
  { label: "Move down", dx: 0, dy: 1, icon: ArrowDown },
  { label: "Narrower", dx: -1, dy: 0, resize: true, icon: ChevronsLeft },
  { label: "Wider", dx: 1, dy: 0, resize: true, icon: ChevronsRight },
  { label: "Shorter", dx: 0, dy: -1, resize: true, icon: ChevronsUp },
  { label: "Taller", dx: 0, dy: 1, resize: true, icon: ChevronsDown },
];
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
  const [useCopy, setUseCopy] = useState<"step" | "library">("step");
  const [conflict, setConflict] = useState(false),
    [imageLoaded, setImageLoaded] = useState(false),
    [imageFailed, setImageFailed] = useState(false),
    [imageVersion, setImageVersion] = useState(0),
    [fieldError, setFieldError] = useState(""),
    [authorityError, setAuthorityError] = useState("");
  const alive = useRef(false),
    controller = useRef<RedactionSaveController | null>(null),
    library = useRef<ProjectMediaRedactionController | null>(null),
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
    libraryView = library.current?.view,
    review = candidateReview.current,
    value = history.current?.value;
  const locked = !!controller.current?.blocked || !!library.current?.blocked;
  const checkingLibrary = libraryView?.phase === "checking";
  const unknownLibrary = libraryView?.phase === "unknown" || checkingLibrary;
  const unknown = view?.phase === "unknown" || unknownLibrary;
  const pending = view?.phase === "pending" || libraryView?.phase === "pending";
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
    library.current?.destroy();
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
    const media = new ProjectMediaRedactionController(projectId, paint);
    library.current = media;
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
      if (instance.blocked || media.blocked) event.preventDefault();
    };
    const unload = (event: BeforeUnloadEvent) => {
      if (instance.blocked || media.blocked) {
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
      media.destroy();
      history.current = null;
      candidateReview.current = null;
      window.removeEventListener(beforeNavigateEvent, guard);
      window.removeEventListener("beforeunload", unload);
      window.removeEventListener("focus", focus);
      window.clearInterval(timer);
    };
  }, [contentId, generation, projectId, stepId]);
  useLayoutEffect(() => {
    const focused = document.activeElement;
    if (
      popup.current &&
      (!popup.current.contains(focused) ||
        (focused instanceof HTMLButtonElement && focused.disabled))
    )
      heading.current?.focus({ preventScroll: true });
  }, [view?.phase, view?.checking, libraryView?.phase]);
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
    if (useCopy === "library") {
      await library.current?.create(latest.step.assetId, candidate.region);
      return;
    }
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
    if (current?.blocked || library.current?.blocked) return;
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
  const stepSaved = view?.phase === "saved";
  const librarySaved = libraryView?.phase === "saved";
  const saved = stepSaved || librarySaved;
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
            : pending
              ? "Creating redacted copy…"
              : unknown
                ? "Check if redaction was saved"
                : view?.phase === "failed"
                  ? "Could not create redacted copy"
                  : "Redact screenshot"}
        </DialogTitle>
        <DialogDescription>
          {saved
            ? librarySaved ? "Your redacted copy is in the Project Media Library." : "Your redacted copy is saved."
            : unknown
              ? "We couldn’t tell if the copy was saved. Check before trying again."
              : "Drag over what you want to hide. Move the box or drag a corner to adjust it."}
        </DialogDescription>
        <div className="redaction-dialog-body">
          {(view?.error && view.phase !== "unknown" || authorityError) && !conflict && (
            <p className="ossie-alert" role="alert">
              {authorityError ? "Access couldn’t be checked. Refresh access to continue."
                : view?.phase === "stale" ? "The Draft changed. Reopen the screenshot to start again."
                : review ? "The copy wasn’t saved. Review the screenshot before trying again."
                : "Couldn’t open the screenshot. Try again."}
            </p>
          )}
          {authorityError && (
            <IconButton
              label="Refresh access"
              variant="neutral"
              onClick={() => void refreshAuthority.current()}
            >
              <RefreshCw aria-hidden="true" />
            </IconButton>
          )}
          {conflict && (
            <p className="ossie-alert" role="alert">
              The Step’s screenshot changed. Cancel and reopen redaction to work on the latest version.
            </p>
          )}
          {useCopy === "library" && (libraryView?.phase === "absent" || libraryView?.phase === "failed") && (
            <p className="ossie-alert" role="alert">The copy wasn’t saved. Check the selected area and try again.</p>
          )}
          {useCopy === "library" && libraryView?.phase === "removed" && (
            <p className="ossie-alert" role="alert">The saved copy is no longer in the Media Library.</p>
          )}
          {librarySaved ? null : stepSaved ? (
            <>
              <p role="status">
                {view.currentMatches
                  ? "The Step currently uses this redacted copy."
                  : "The Draft changed after the redaction was saved. Check the Step’s current screenshot."}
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
            </>
          ) : review && value ? (
            <>
              <div className="redaction-edit-grid">
                <section className="redaction-area" aria-label="Select an area">
                  <CropStage
                    regionName="redaction region"
                    opaqueRedaction
                    src={source}
                    altText={review.step.decorative ? "" : review.step.altText}
                    annotations={[]}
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
                  {review.step.crop && value.region && <details>
                    <summary>Preview with saved crop</summary>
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
                  </details>}
                </section>
                <div className="redaction-fields">
                  <fieldset className="redaction-destination" disabled={disabled}>
                    <legend>How to use this copy</legend>
                    <RadioGroup value={useCopy} onValueChange={value => {
                      if (disabled || (value !== "step" && value !== "library")) return;
                      setUseCopy(value);
                      setFieldError("");
                    }}>
                      <label><RadioGroupItem value="step" disabled={disabled} />Use only on this Step</label>
                      <label><RadioGroupItem value="library" disabled={disabled} />Save to Media Library</label>
                    </RadioGroup>
                  </fieldset>
                  {!imageLoaded && !imageFailed && (
                    <p role="status">Loading screenshot…</p>
                  )}
                  {imageFailed && (
                    <div className="ossie-alert redaction-recovery">
                      <span role="alert">The original screenshot could not be verified.</span>
                      <IconButton
                        label="Retry screenshot"
                        variant="neutral"
                        disabled={locked}
                        onClick={() => {
                          setImageFailed(false);
                          setImageLoaded(false);
                          setImageVersion((version) => version + 1);
                          void controller.current?.review();
                        }}
                      >
                        <RefreshCw aria-hidden="true" />
                      </IconButton>
                    </div>
                  )}
                  <div className="crop-controls redaction-edit-actions">
                    <IconButton
                      label={value.region ? "Clear area" : "Add area"}
                      variant="neutral"
                      disabled={disabled}
                      onClick={() => {
                        change({
                          ...value,
                        region: value.region ? null : { x: 0.1, y: 0.1, width: 0.8, height: 0.8 },
                        });
                        commit();
                      }}
                    >
                      {value.region ? <X aria-hidden="true" /> : <Plus aria-hidden="true" />}
                    </IconButton>
                    <IconButton
                      label="Undo"
                      variant="neutral"
                      disabled={disabled || !history.current?.undoCount}
                      onClick={() => undo("undo")}
                    >
                      <Undo2 aria-hidden="true" />
                    </IconButton>
                    <IconButton
                      label="Redo"
                      variant="neutral"
                      disabled={disabled || !history.current?.redoCount}
                      onClick={() => undo("redo")}
                    >
                      <Redo2 aria-hidden="true" />
                    </IconButton>
                  </div>
                  <details>
                    <summary>Precise adjustments</summary>
                    <p>Use the arrow keys to move the box. Hold Shift to move farther, or Alt to resize.</p>
                    <div className="crop-controls redaction-edit-actions" role="group" aria-label="Adjust redaction region">
                      {adjustmentActions.map(({ label, dx, dy, resize, icon: Icon }) => (
                        <IconButton
                          key={label}
                          label={label}
                          variant="neutral"
                          disabled={disabled || !value.region}
                          onClick={() => adjust(dx, dy, resize)}
                        >
                          <Icon aria-hidden="true" />
                        </IconButton>
                      ))}
                    </div>
                  </details>
                  {useCopy === "step" && <><Field id="redaction-purpose" label="Screenshot purpose">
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
                    label={`Screenshot description${value.decorative ? " (optional)" : " (required)"}`}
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
                  </Field></>}
                </div>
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
                  The screenshot is unavailable.
                </p>
              )}
            </>
          )}
          {!saved && !connected && (
            <div className="redaction-recovery">
              <span>Reconnect to save a redacted copy.</span>
              <IconButton label="Reconnect" variant="neutral" onClick={onReconnect}>
                <RefreshCw aria-hidden="true" />
              </IconButton>
            </div>
          )}
        </div>
        <footer className="redaction-dialog-footer">
          {!saved && review && <p className="redaction-retention" role="note">
            {useCopy === "step" ? "This Step will use the new copy." : "Save a copy for future use. Existing Steps and Screens keep their images."}{" "}
            The original stays in the Project Media Library and may remain in history.
            {useCopy === "step" && review.step.annotations.length > 0 && " This Step’s existing marks will be removed."}
          </p>}
          <div className="redaction-dialog-actions" data-saved={saved || undefined}>
            {saved ? <IconButton label="Done" onClick={close}><Check aria-hidden="true" /></IconButton> : <>
              <IconButton label="Cancel" variant="neutral" disabled={locked} onClick={close}>
                <ArrowLeft aria-hidden="true" />
              </IconButton>
              {unknown ? (
                <IconButton label={view?.checking || checkingLibrary ? "Checking…" : "Check if saved"} disabled={view?.checking || checkingLibrary}
                  onClick={() => void (unknownLibrary ? library.current?.check() : controller.current?.check())}>
                  <RefreshCw aria-hidden="true" />
                </IconButton>
              ) : view?.phase === "failed" ? (
                <IconButton label={review ? "Review and try again" : "Try again"} disabled={conflict} onClick={() => void controller.current?.review()}>
                  <RefreshCw aria-hidden="true" />
                </IconButton>
              ) : review && value && (
                <IconButton label={pending ? "Creating…" : useCopy === "step" ? "Use redacted copy" : "Save to Media Library"}
                  disabled={disabled || !value.region || !!fieldError} onClick={() => void create()}>
                  <Check aria-hidden="true" />
                </IconButton>
              )}
            </>}
          </div>
        </footer>
      </DialogContent>
    </Dialog>
  );
}
