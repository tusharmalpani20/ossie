import { ArrowLeft, RefreshCw, ImagePlus, Eye, FolderOpen } from 'lucide-react';
import { IconButton } from '@ossie/ui/components/icon-button';
import './document-option-dialog.css';
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import type {
  DocumentAttachmentReview,
  DocumentAttachmentStatus,
  StepScreenshotCaptureAttachmentDestination,
} from "@ossie/shared";
import { Button } from "@ossie/ui/components/button";
import {
  Dialog,
  DialogContent,
  DialogTitle,
  DialogDescription,
} from "@ossie/ui/components/dialog";
import { Field, fieldDescription } from "@ossie/ui/components/field";
import { Textarea } from "@ossie/ui/components/textarea";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@ossie/ui/components/select";
import { ProjectImageSourcePicker } from "./ProjectImageSourcePicker";
import { AttachmentSaveController } from "./attachment-save-controller";
import { api, ApiError } from "./api";
import type { ContentReceipt } from "./content-types";
import type { MediaAsset } from "./media-types";
import { navigate, beforeNavigateEvent } from "./navigation";
import { DocumentAnnotatedImage } from "./DocumentAnnotatedImage";
import "./screenshot-replacement.css";
import "./screenshot-attachment.css";

export function DocumentScreenshotAttachmentDialog({
  contentId,
  projectId,
  generation,
  stepId,
  stepTitle,
  currentAssetId,
  connected,
  onDenied,
  onAccepted,
  onClose,
  onDone,
  onReconnect,
  finalFocus,
  initialCapture,
  pastedImage,
}: {
  contentId: string;
  projectId: string;
  generation: number;
  stepId: string;
  stepTitle: string;
  currentAssetId: null;
  initialCapture?: StepScreenshotCaptureAttachmentDestination;
  pastedImage?: File;
  connected: boolean;
  onDenied: () => void;
  onAccepted: (value: DocumentAttachmentStatus) => Promise<void>;
  onClose: () => void;
  onDone: () => void;
  onReconnect: () => void;
  finalFocus: () => HTMLElement | null;
}) {
  const [, render] = useState(0),
    [candidate, setCandidate] = useState<MediaAsset | null>(null),
    [confirmation, setConfirmation] = useState(!!initialCapture),
    [conflict, setConflict] = useState(false),
    [imageLoaded, setImageLoaded] = useState(false),
    [imageFailed, setImageFailed] = useState(false),
    [imageRetry, setImageRetry] = useState(0),
    [fieldError, setFieldError] = useState(""),
    [authorityError, setAuthorityError] = useState("");
  const scope = useRef(0);
  const uploadOpen = useRef(false);
  const [uploading, setUploading] = useState(false);
  const [incoming, setIncoming] = useState(pastedImage);
  const alive = useRef(false),
    controller = useRef<AttachmentSaveController | null>(null),
    frozen = useRef<DocumentAttachmentReview | null>(null),
    proposal = useRef({ altText: "", decorative: false }),
    popup = useRef<HTMLDivElement>(null),
    heading = useRef<HTMLHeadingElement>(null),
    alt = useRef<HTMLTextAreaElement>(null),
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
    frozen.current = null;
    proposal.current = { altText: "", decorative: false };
    setCandidate(null);
    setImageLoaded(false);
    setFieldError("");
    callbacks.current.onDenied();
  }
  async function authority(
    epoch = scope.current,
  ): Promise<"allowed" | "stale" | "denied"> {
    try {
      const value = await api<ContentReceipt>(
        `/api/contents/${encodeURIComponent(contentId)}`,
      );
      if (!alive.current || epoch !== scope.current) return "denied";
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
      if (!alive.current || epoch !== scope.current) return "denied";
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
    const instance = new AttachmentSaveController(
      contentId,
      generation,
      stepId,
      () => {
        if (!alive.current) return;
        const review = instance.view.review;
        if (review && review.content.projectId !== projectId) {
          clear();
          return;
        }
        if (review && instance.view.phase === "ready") {
          if (!frozen.current) {
            frozen.current = review;
            proposal.current = {
              altText: review.step.altText,
              decorative: review.step.decorative,
            };
          } else if (
            frozen.current.baselineDigest !== review.baselineDigest ||
            frozen.current.step.assetId !== review.step.assetId ||
            frozen.current.attachment.id !== review.attachment.id
          )
            setConflict(true);
        }
        paint();
      },
      () => authority(epoch),
      (value) => callbacks.current.onAccepted(value),
      undefined,
      clear,
    );
    controller.current = instance;
    if (initialCapture) void instance.review(initialCapture.attachmentAssetId, initialCapture.captureOperationId);
    let authorityRead = 0;
    const check = async () => {
      const sequence = ++authorityRead;
      try {
        const result = await authority(epoch);
        if (!alive.current || sequence !== authorityRead) return;
        setAuthorityError(
          result === "stale"
            ? "The Draft was replaced. Resolve any unconfirmed attachment before reopening it."
            : "",
        );
      } catch (reason) {
        if (alive.current && sequence === authorityRead)
          setAuthorityError(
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
      if (instance.blocked || uploadOpen.current) event.preventDefault();
    };
    const unload = (event: BeforeUnloadEvent) => {
      if (instance.blocked || uploadOpen.current) {
        event.preventDefault();
        event.returnValue = "";
      }
    };
    window.addEventListener(beforeNavigateEvent, guard);
    window.addEventListener("beforeunload", unload);
    return () => {
      alive.current = false;
      scope.current++;
      authorityRead++;
      refresh.current = async () => {};
      instance.destroy();
      frozen.current = null;
      proposal.current = { altText: "", decorative: false };
      window.clearInterval(timer);
      window.removeEventListener("focus", focus);
      window.removeEventListener(beforeNavigateEvent, guard);
      window.removeEventListener("beforeunload", unload);
    };
  }, [contentId, generation, stepId, initialCapture?.attachmentAssetId, initialCapture?.captureOperationId]);
  const view = controller.current?.view,
    review = frozen.current,
    locked = !!controller.current?.blocked || uploading,
    saved = view?.phase === "saved";
  const disabled =
    locked ||
    !connected ||
    !!authorityError ||
    conflict ||
    !imageLoaded ||
    imageFailed ||
    view?.phase !== "ready";
  useLayoutEffect(() => {
    if (uploadOpen.current) return;
    const focused = document.activeElement;
    if (
      popup.current &&
      (!popup.current.contains(focused) ||
        (focused instanceof HTMLButtonElement && focused.disabled))
    )
      heading.current?.focus({ preventScroll: true });
  }, [confirmation, view?.phase, view?.checking]);
  function close() {
    if (controller.current?.blocked || uploadOpen.current) return;
    if (controller.current?.view.phase === "saved") {
      if (controller.current.view.outcome?.content.generation !== generation)
        callbacks.current.onReconnect();
      callbacks.current.onDone();
    } else callbacks.current.onClose();
  }
  function choose(value: MediaAsset) {
    if (locked || uploadOpen.current) return;
    setCandidate(value);
    frozen.current = null;
    setConflict(false);
    setImageLoaded(false);
    setImageFailed(false);
    setFieldError("");
  }
  function reviewChoice() {
    const assetId = initialCapture?.attachmentAssetId ?? candidate?.id;
    if (!assetId || locked || uploadOpen.current) return;
    setConfirmation(true);
    void controller.current?.review(assetId, initialCapture?.captureOperationId);
  }
  async function attach() {
    const value = { ...proposal.current },
      latest = controller.current?.view.review;
    if (disabled || uploadOpen.current || !latest || !review) return;
    if (
      latest.baselineDigest !== review.baselineDigest ||
      latest.step.assetId !== review.step.assetId ||
      latest.attachment.id !== review.attachment.id
    ) {
      setConflict(true);
      return;
    }
    if (
      (!value.decorative && !value.altText.trim()) ||
      value.altText.length > 1000
    ) {
      setFieldError(
        "Describe the chosen screenshot, or explicitly choose Decorative.",
      );
      alt.current?.focus();
      return;
    }
    await controller.current?.save(value);
  }
  const choices = [
    { value: "informative", label: "Informative screenshot" },
    { value: "decorative", label: "Decorative screenshot" },
  ];
  const currentStep = view?.outcome?.draft.sections
    .flatMap((section) => section.blocks)
    .find((block) => block.id === stepId);
  const attachedStepTitle = view?.currentMatches && currentStep?.type === "step"
    ? currentStep.title
    : frozen.current?.step.title ?? stepTitle;
  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open) close();
      }}
    >
      <DialogContent
        className="screenshot-attachment-dialog document-option-dialog"
        ref={popup}
        initialFocus={heading}
        finalFocus={() =>
          controller.current?.view.phase === "saved" ? false : finalFocus()
        }
        showCloseButton={!locked}
      >
        <header className="document-option-header"><DialogTitle ref={heading} tabIndex={-1}>
          {saved
            ? "Screenshot attachment confirmed"
            : confirmation
              ? "Attach a screenshot to this Step?"
              : "Choose or upload a Project screenshot"}
        </DialogTitle>
        <DialogDescription>
          {saved ? `Screenshot attached to ${attachedStepTitle}.`
            : <>{stepTitle} · {initialCapture ? "Review the captured screenshot for this original Step, then explicitly attach it." : "Choose or upload a Project image, then review it for this screenshot-less Step."}</>}
        </DialogDescription></header>
      <div className="document-option-body">
        {authorityError && (
          <div role="alert">
            <p>{authorityError}</p>
            <Button
              variant="neutral"
              disabled={locked}
              onClick={() => {
                void refresh.current();
              }}
            >
              Refresh access
            </Button>
          </div>
        )}
        {view?.phase === "pending" && (
          <p role="status">
            Attaching screenshot… Keep this review open until its result is
            confirmed.
          </p>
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
                ? "Screenshot attached. The Step’s instruction is unchanged."
                : "The attachment was confirmed earlier. The current Draft has newer changes; the receipt does not claim this image remains current."}
            </p>
            {view.outcome?.content.generation === generation &&
              currentStep?.type === "step" &&
              currentStep.assetId && (
                <div
                  className="attachment-saved-image"
                  role="region"
                  aria-label="Current saved screenshot"
                  tabIndex={0}
                >
                  <DocumentAnnotatedImage
                    src={`/api/projects/${encodeURIComponent(projectId)}/media/${encodeURIComponent(currentStep.assetId)}/original`}
                    altText={currentStep.altText}
                    decorative={currentStep.decorative}
                    annotations={currentStep.annotations}
                    crop={currentStep.crop}
                    onError={() => {
                      setImageFailed(true);
                      void refresh.current();
                    }}
                  />
                </div>
              )}
            {imageFailed && (
              <p role="alert">
                The saved screenshot could not load. The attachment receipt
                remains confirmed. Return to the Step editor to retry its
                protected image.
              </p>
            )}

          </>
        ) : !confirmation ? (
          <>
            <ProjectImageSourcePicker
              key={`${projectId}:${contentId}:${generation}:${stepId}`}
              projectId={projectId}
              currentAssetId={currentAssetId}
              selected={candidate}
              onChoose={choose}
              pastedImage={incoming}
              onUploadedImage={asset => {
                if (!alive.current || !connected || authorityError || uploadOpen.current) return;
                setCandidate(asset);
                setConfirmation(true);
                void controller.current?.review(asset.id);
              }}
              targetName="Step"
              disabled={!connected || !!authorityError || uploading}
              onUploadOpenChange={open => {
                uploadOpen.current = open;
                setUploading(open);
                if (!open) setIncoming(undefined);
              }}
              onFailure={async (reason) => {
                if (reason instanceof ApiError && reason.status === 401) {
                  clear();
                  return true;
                }
                if (
                  reason instanceof ApiError &&
                  [403, 404, 410].includes(reason.status)
                )
                  return (await authority()) !== "allowed";
                return false;
              }}
            />

            {candidate && <p role="status">Selected: {candidate.title}</p>}

          </>
        ) : (
          <>
            {!review ? (
              view?.phase === "failed" ? (
                <div>
                  <p>
                    The attachment could not be reviewed. Your Step has not
                    changed.
                  </p>
                  <Button onClick={reviewChoice}>Retry review</Button>
                </div>
              ) : (
                <div
                  className="collection-skeleton"
                  role="status"
                  aria-label="Reviewing attachment screenshot"
                >
                  <div />
                  <div />
                </div>
              )
            ) : (
              <>
                <h2>{review.attachment.title}</h2>
                <p>
                  {review.attachment.width} × {review.attachment.height} ·{" "}
                  {review.attachment.mimeType}
                </p>
                <div
                  className="attachment-image"
                  style={{
                    aspectRatio: `${review.attachment.width} / ${review.attachment.height}`,
                  }}
                >
                  <img
                    key={`${review.attachment.id}:${imageRetry}`}
                    src={`/api/projects/${encodeURIComponent(projectId)}/media/${encodeURIComponent(review.attachment.id)}/original?v=${imageRetry}`}
                    alt={
                      proposal.current.decorative
                        ? ""
                        : proposal.current.altText
                    }
                    onLoad={(event) => {
                      const image = event.currentTarget;
                      const valid =
                        image.naturalWidth === review.attachment.width &&
                        image.naturalHeight === review.attachment.height;
                      setImageLoaded(valid);
                      setImageFailed(!valid);
                    }}
                    onError={() => {
                      setImageLoaded(false);
                      setImageFailed(true);
                      void refresh.current();
                    }}
                  />
                </div>
                {imageFailed && (
                  <div role="alert">
                    <p>
                      The chosen image could not load. It cannot be attached to this
                      Step yet.
                    </p>
                    <Button
                      disabled={locked}
                      onClick={() => {
                        setImageFailed(false);
                        setImageRetry((value) => value + 1);
                      }}
                    >
                      Retry chosen image
                    </Button>
                  </div>
                )}
                <p className="attachment-policy">
                  Attach adds this image to this Step. Its instruction and position
                  remain. Original files, other Steps, retained
                  history and existing Publications stay unchanged.
                </p>
                {conflict && (
                  <p role="alert">
                    The Step changed since this review. Cancel and reopen to
                    review its current screenshot state before
                    attaching a screenshot.
                  </p>
                )}
                <Field
                  id="attachment-alt"
                  label={
                    proposal.current.decorative
                      ? "Resulting screenshot alt text"
                      : "Resulting screenshot alt text (required)"
                  }
                  error={fieldError}
                  help="Describe what the chosen screenshot communicates."
                >
                  <Textarea
                    ref={alt}
                    id="attachment-alt"
                    value={proposal.current.altText}
                    disabled={locked || conflict}
                    aria-invalid={!!fieldError}
                    aria-describedby={fieldDescription(
                      "attachment-alt",
                      "Describe what the chosen screenshot communicates.",
                      fieldError,
                    )}
                    onChange={(event) => {
                      proposal.current = {
                        ...proposal.current,
                        altText: event.target.value,
                      };
                      if (
                        proposal.current.altText.trim() &&
                        proposal.current.altText.length <= 1000
                      )
                        setFieldError("");
                      paint();
                    }}
                  />
                </Field>
                {review.attachment.altText && (
                  <div>
                    <p>Library suggestion: {review.attachment.altText}</p>
                    <Button
                      variant="neutral"
                      disabled={locked || conflict}
                      onClick={() => {
                        proposal.current = {
                          ...proposal.current,
                          altText: review.attachment.altText,
                        };
                        setFieldError("");
                        paint();
                      }}
                    >
                      Use Library description
                    </Button>
                  </div>
                )}
                <Field
                  id="attachment-purpose"
                  label="Screenshot purpose"
                  help="Choose Decorative only when the image conveys no instruction or information."
                >
                  <Select
                    items={choices}
                    value={
                      proposal.current.decorative ? "decorative" : "informative"
                    }
                    disabled={locked || conflict}
                    onValueChange={(value) => {
                      proposal.current = {
                        ...proposal.current,
                        decorative: value === "decorative",
                      };
                      if (value === "decorative") setFieldError("");
                      paint();
                    }}
                  >
                    <SelectTrigger id="attachment-purpose">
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
                </Field>
              </>
            )}

          </>
        )}
      </div>
      {saved ? (<div className="attachment-actions document-option-footer">
              <IconButton onClick={close} label={"Done · Return to Step editor"}><ArrowLeft aria-hidden="true" /></IconButton>
            </div>) : !confirmation ? (<div className="attachment-actions document-option-footer">
              <IconButton variant="neutral" disabled={locked} onClick={close} label={"Cancel"}><ArrowLeft aria-hidden="true" /></IconButton>
              <IconButton variant="neutral"
              disabled={locked}
              onClick={() => {
                const query = new URLSearchParams(window.location.search);
                query.set("view", "media");
                query.delete("contentId");
                query.delete("contentEdit");
                for (const key of [...query.keys()])
                  if (key.startsWith("history")) query.delete(key);
                navigate(`/projects/${encodeURIComponent(projectId)}?${query}`);
              }} label="Open Project Media Library"><FolderOpen aria-hidden="true" /></IconButton>
              <IconButton disabled={locked || !candidate || !!authorityError || !connected}
                onClick={reviewChoice} label={"Review selected image"}><Eye aria-hidden="true" /></IconButton>
            </div>) : (<div className="attachment-actions document-option-footer">
              <IconButton variant="neutral" disabled={locked} onClick={close} label={"Cancel"}><ArrowLeft aria-hidden="true" /></IconButton>
              {!initialCapture && <>
              <IconButton variant="neutral"
                disabled={locked}
                onClick={() => {
                  setConfirmation(false);
                  frozen.current = null;
                  setImageLoaded(false);
                  setConflict(false);
                }} label={"Choose another image"}><ImagePlus aria-hidden="true" /></IconButton>
              </>}
              {view?.phase === "unknown" ? (
                <IconButton disabled={view.checking}
                  onClick={() => {
                    void controller.current?.check();
                  }} label={view.checking
                    ? "Checking attachment…"
                    : "Check attachment status"}><RefreshCw aria-hidden="true" /></IconButton>
              ) : view?.phase === "failed" ? (
                <IconButton disabled={!connected || conflict}
                  onClick={reviewChoice} label={"Refresh comparison"}><RefreshCw aria-hidden="true" /></IconButton>
              ) : (
                <IconButton disabled={disabled || !!fieldError}
                  onClick={() => {
                    void attach();
                  }} label={view?.phase === "pending"
                    ? "Attaching screenshot…"
                    : "Attach screenshot"}><ImagePlus aria-hidden="true" /></IconButton>
              )}
            </div>)}
      </DialogContent>
    </Dialog>
  );
}
