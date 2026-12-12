import { useEffect, useRef, useState } from "react";
import {
  createId,
  type DocumentAnnotationBaseline,
  type DocumentAnnotationStatus,
  type DocumentRedactionStatus,
  type DocumentReplacementStatus,
  type DocumentAnnotation,
} from "@ossie/shared";
import { Button } from "@ossie/ui/components/button";
import { IconButton } from "@ossie/ui/components/icon-button";
import { ArrowLeft, ArrowUpRight, Blend, Crop, EyeOff, Highlighter, ImagePlus, MousePointer2, Plus, Redo2, Square, Trash2, Save, Undo2, X } from "lucide-react";
import "./document-option-dialog.css";
import {
  Dialog,
  DialogContent,
  DialogTitle,
  DialogDescription,
} from "@ossie/ui/components/dialog";
import { EmptyStateIllustration } from "@ossie/ui/components/empty-state-illustration";
import { api } from "./api";
import { beforeNavigateEvent, type NavigationRequest } from "./navigation";
import { checkDocumentScreenshotScope } from "./document-screenshot-scope";
import { annotationOutcomeMatches } from "./annotation-outcome";
import { DocumentScreenshotReplacementDialog } from "./DocumentScreenshotReplacementDialog";
import { DocumentRedactionDialog } from "./DocumentRedactionDialog";
import { DocumentCropEditor } from "./DocumentCropEditor";
import { AnnotationHistory } from "./annotation-history";
import { AnnotationSaveController } from "./annotation-save-controller";
import { AnnotationStage } from "./annotation-stage";
import { AnnotationInspector, AnnotationDescription } from "./AnnotationInspector";
import { DocumentEditingCallouts } from "./DocumentImageCallouts";
import { crowdedDocumentRows } from "./document-callout-layout";
import { annotationKind } from "./AnnotationOverlay";
import { adjustAnnotation, annotationIntersectsCrop, type MarkAdjustment } from "./annotation-geometry";
import "./document-annotations.css";
const empty: DocumentAnnotationBaseline = {
  annotations: [],
  altText: "",
  decorative: false,
};
const missingLabel = (mark: DocumentAnnotation) => !mark.label.trim() || mark.label.length > 1000;
const inlineTools = [
  ["select", "Select annotation", MousePointer2],
  ["highlight", "Highlight", Highlighter],
  ["arrow", "Arrow", ArrowUpRight],
  ["box", "Box", Square],
  ["blur", "Blur", Blend],
] as const;
type InlineTool = typeof inlineTools[number][0];
export function DocumentAnnotationWorkbench({
  contentId,
  projectId,
  generation,
  stepId,
  connected,
  stale,
  onClose,
  onUnavailable,
  onAccepted,
  onRedactionAccepted,
  onReplacementAccepted,
  onSaved,
  onReconnect,
  presence,
  stepTitle,
  inlineTool,
  inlineSelectedId,
  onInlineToolChange,
  onInlineRedact,
  inlineInitialCrop,
}: {
  presence: readonly { id: string; name: string; field: string | null }[];
  stepTitle: string;
  contentId: string;
  projectId: string;
  generation: number;
  stepId: string;
  connected: boolean;
  stale: boolean;
  onClose: () => void;
  onUnavailable: () => void;
  onAccepted: (value: DocumentAnnotationStatus) => Promise<void>;
  onRedactionAccepted: (value: DocumentRedactionStatus) => Promise<void>;
  onReplacementAccepted: (value: DocumentReplacementStatus) => Promise<void>;
  onSaved: (value: DocumentAnnotationStatus) => void;
  onReconnect: () => void;
  inlineTool?: InlineTool;
  inlineSelectedId?: string;
  onInlineToolChange?: (tool: InlineTool) => void;
  onInlineRedact?: () => void;
  inlineInitialCrop?: boolean;
}) {
  const [tool, setTool] = useState<DocumentAnnotation["type"]>("highlight");
  const inline = inlineTool !== undefined;
  const [, render] = useState(0),
    [selected, setSelected] = useState<string | null>(inlineSelectedId ?? null),
    [imageLoaded, setImageLoaded] = useState(false),
    [imageFailed, setImageFailed] = useState(false),
    [imageRetry, setImageRetry] = useState(0),
    [showErrors, setShowErrors] = useState(false),
    [leave, setLeave] = useState(false),
    [cropMode, setCropMode] = useState<"direct" | "staged" | null>(inlineInitialCrop ? "direct" : null),
    [replacementOpen, setReplacementOpen] = useState(false),
    [redactionOpen, setRedactionOpen] = useState(false),
    [denied, setDenied] = useState(false),
    [conflict, setConflict] = useState(false);
  const alive = useRef(false),
    focusedInlineStage = useRef(false),
    controller = useRef<AnnotationSaveController | null>(null),
    history = useRef<AnnotationHistory<DocumentAnnotationBaseline> | null>(
      null,
    ),
    baseline = useRef<DocumentAnnotationBaseline | null>(null),
    reviewDigest = useRef<string | null>(null),
    heading = useRef<HTMLHeadingElement>(null),
    replacementTrigger = useRef<HTMLButtonElement>(null),
    redactionTrigger = useRef<HTMLButtonElement>(null),
    label = useRef<HTMLTextAreaElement>(null),
    alt = useRef<HTMLTextAreaElement>(null),
    stage = useRef<HTMLDivElement>(null),
    inlineLeavePrompt = useRef<HTMLDivElement>(null),
    pendingLeave = useRef<(() => void) | null>(null),
    fieldFocus = useRef<"label" | "alt" | null>(inlineSelectedId ? "label" : null),
    authorityRef = useRef<() => Promise<"allowed" | "stale" | "denied">>(
      async () => "denied",
    ),
    unavailableRef = useRef<() => void>(() => { }),
    authorityScope = useRef(0);
  const callbacks = useRef({
    onClose,
    onUnavailable,
    onAccepted,
    onRedactionAccepted,
    onReplacementAccepted,
    onSaved,
    onReconnect,
  });
  callbacks.current = {
    onClose,
    onUnavailable,
    onAccepted,
    onRedactionAccepted,
    onReplacementAccepted,
    onSaved,
    onReconnect,
  };
  const current = controller.current,
    view = current?.view,
    review = view?.review,
    value = history.current?.value ?? empty;
  const locked = !!current?.blocked,
    dirty =
      !!baseline.current &&
      JSON.stringify(value) !== JSON.stringify(baseline.current);
  const disabled =
    locked ||
    !imageLoaded ||
    imageFailed ||
    stale ||
    conflict ||
    ["loading", "stale", "saved"].includes(view?.phase ?? "loading");
  // A repeated Save can take the author to the next incomplete mark.
  const saveDisabled = disabled || !connected || view?.phase !== "ready";
  const selectedMark =
    value.annotations.find((mark) => mark.id === selected) ?? null;
  const missingAlt = !value.decorative && !value.altText.trim();
  const errors: Record<string, string> = {};
  if (showErrors && selectedMark && missingLabel(selectedMark))
    errors.label = `Describe this ${annotationKind(selectedMark.type)} before saving.`;
  if (showErrors && missingAlt)
    errors.alt = "Describe the screenshot and marked information before saving.";
  const currentTool = inlineTool && inlineTool !== "select" ? inlineTool : tool;
  function refresh() {
    if (alive.current) render((value) => value + 1);
  }
  function begin() {
    history.current?.begin();
  }
  function change(value: DocumentAnnotationBaseline) {
    if (!alive.current || controller.current?.blocked) return;
    history.current?.change(value);
    refresh();
  }
  function commit() {
    history.current?.commit();
    refresh();
  }
  function gestureCancel() {
    if (!alive.current) return;
    history.current?.cancel();
    refresh();
  }
  function discard() {
    pendingLeave.current = null;
    controller.current?.destroy();
    history.current = null;
    baseline.current = null;
    callbacks.current.onClose();
  }
  useEffect(() => {
    alive.current = true;
    const scope = ++authorityScope.current;
    const unavailable = () => {
      if (!alive.current || authorityScope.current !== scope) return;
      controller.current?.clear();
      history.current = null;
      baseline.current = null;
      pendingLeave.current = null;
      setSelected(null);
      setShowErrors(false);
      setLeave(false);
      setDenied(true);
      callbacks.current.onUnavailable();
    };
    unavailableRef.current = unavailable;
    authorityRef.current = async () => {
      try {
        const result = await checkDocumentScreenshotScope(contentId, projectId, generation);
        if (!alive.current || authorityScope.current !== scope) return "denied";
        if (result === "denied") unavailable();
        if (result === "stale") callbacks.current.onReconnect();
        return result;
      } catch (failure) {
        if (!alive.current || authorityScope.current !== scope) return "denied";
        throw failure;
      }
    };
    const instance = new AnnotationSaveController(
      contentId,
      generation,
      stepId,
      () => {
        if (!alive.current) return;
        const reviewed = controller.current?.view.review;
        if (
          reviewed &&
          history.current &&
          reviewDigest.current !== reviewed.baselineDigest
        )
          setConflict(true);
        if (reviewed && !history.current) {
          reviewDigest.current = reviewed.baselineDigest;
          const value = {
            annotations: reviewed.step.annotations,
            ...(reviewed.step.crop ? { crop: reviewed.step.crop } : {}),
            altText: reviewed.step.altText,
            decorative: reviewed.step.decorative,
          };
          baseline.current = structuredClone(value);
          history.current = new AnnotationHistory(value);
        }
        refresh();
      },
      () => authorityRef.current(),
      (value) => callbacks.current.onAccepted(value),
      api,
      unavailable,
    );
    controller.current = instance;
    void instance.review();
    heading.current?.focus();
    const guard = (event: Event) => {
      const instance = controller.current;
      if (!alive.current || !instance) return;
      if (instance.blocked) {
        event.preventDefault();
        refresh();
        return;
      }
      const changes =
        !!baseline.current &&
        JSON.stringify(history.current?.value) !==
        JSON.stringify(baseline.current);
      if (changes) {
        event.preventDefault();
        pendingLeave.current =
          (event as NavigationRequest).detail?.proceed ??
          callbacks.current.onClose;
        setLeave(true);
      }
    };
    const unload = (event: BeforeUnloadEvent) => {
      if (
        controller.current?.blocked ||
        (baseline.current &&
          JSON.stringify(history.current?.value) !==
          JSON.stringify(baseline.current))
      ) {
        event.preventDefault();
        event.returnValue = "";
      }
    };
    window.addEventListener(beforeNavigateEvent, guard);
    window.addEventListener("beforeunload", unload);
    return () => {
      alive.current = false;
      authorityScope.current++;
      instance.destroy();
      history.current = null;
      baseline.current = null;
      pendingLeave.current = null;
      window.removeEventListener(beforeNavigateEvent, guard);
      window.removeEventListener("beforeunload", unload);
    };
  }, [contentId, projectId, generation, stepId]);
  useEffect(() => {
    const field = fieldFocus.current === "label" ? label.current : fieldFocus.current === "alt" ? alt.current : null;
    if (field && !field.disabled) {
      fieldFocus.current = null;
      focusedInlineStage.current = true;
      field.focus({ preventScroll: inline });
      if (inline) field.scrollIntoView({ block: "nearest", inline: "nearest" });
    }
  });
  useEffect(() => {
    if (inline && !disabled && !cropMode && !focusedInlineStage.current) {
      focusedInlineStage.current = true;
      stage.current?.focus({ preventScroll: true });
    }
  }, [inline, disabled, cropMode]);
  useEffect(() => {
    if (inline && leave) inlineLeavePrompt.current?.focus();
  }, [inline, leave]);
  function validate() {
    const invalid = value.annotations.find(missingLabel);
    if (!invalid && !missingAlt) return true;
    setShowErrors(true);
    if (invalid) setSelected(invalid.id);
    fieldFocus.current = invalid ? "label" : "alt";
    return false;
  }
  async function save() {
    commit();
    setCropMode(null);
    if (disabled || !connected || view?.phase !== "ready" || !validate())
      return;
    await controller.current?.save(history.current!.value);
    complete();
  }
  function complete() {
    const instance = controller.current;
    if (
      !alive.current ||
      instance?.view.phase !== "saved" ||
      !instance.view.outcome
    )
      return;
    const outcome = instance.view.outcome;
    baseline.current = structuredClone(history.current!.value);
    const proceed = pendingLeave.current;
    pendingLeave.current = null;
    setLeave(false);
    refresh();
    if (outcome.content.generation !== generation)
      callbacks.current.onReconnect();
    if (
      !annotationOutcomeMatches(
        history.current!.value,
        outcome,
        stepId,
        generation,
      )
    )
      return;
    callbacks.current.onSaved(outcome);
    if (proceed) proceed();
  }
  async function check() {
    await controller.current?.check();
    complete();
  }
  function leaveNow() {
    if (locked) return;
    if (dirty) {
      pendingLeave.current = callbacks.current.onClose;
      setLeave(true);
    } else callbacks.current.onClose();
  }
  function grouped(
    changeValue: (
      value: DocumentAnnotationBaseline,
    ) => DocumentAnnotationBaseline,
  ) {
    if (disabled) return;
    begin();
    change(changeValue(history.current!.value));
    commit();
  }
  function add() {
    if (disabled || value.annotations.length >= 200) return;
    const id = createId();
    const viewport = inline && value.crop ? value.crop : { x: 0, y: 0, width: 1, height: 1 };
    grouped((value) => ({
      ...value,
      annotations: [
        ...value.annotations,
        currentTool === "arrow"
          ? {
            id,
            type: "arrow",
            x: viewport.x + viewport.width * 0.25,
            y: viewport.y + viewport.height * 0.3,
            endX: viewport.x + viewport.width * 0.7,
            endY: viewport.y + viewport.height * 0.65,
            label: "",
          }
          : {
            id,
            type: currentTool,
            x: viewport.x + viewport.width * 0.25,
            y: viewport.y + viewport.height * 0.25,
            width: viewport.width * 0.25,
            height: viewport.height * 0.15,
            label: "",
          },
      ],
    }));
    setSelected(id);
    fieldFocus.current = "label";
    if (inline) onInlineToolChange?.("select");
  }
  function nudge(dx: number, dy: number, adjustment: MarkAdjustment) {
    if (!selectedMark || !review) return;
    grouped((value) => ({
      ...value,
      annotations: value.annotations.map((mark) =>
        mark.id === selectedMark.id
          ? adjustAnnotation(
            mark,
            dx / review.source.width,
            dy / review.source.height,
            adjustment,
            review.source,
          )
          : mark,
      ),
    }));
    stage.current?.focus({ preventScroll: true });
  }
  function remove() {
    if (!selectedMark) return;
    const remaining = value.annotations.filter(
      (mark) => mark.id !== selectedMark.id,
    );
    grouped((value) => ({ ...value, annotations: remaining }));
    setSelected(inline ? null : remaining[0]?.id ?? null);
    stage.current?.focus({ preventScroll: true });
  }
  function undo(direction: "undo" | "redo") {
    if (disabled) return;
    history.current?.[direction]();
    if (
      !history.current?.value.annotations.some((mark) => mark.id === selected)
    )
      setSelected(inline ? null : history.current?.value.annotations[0]?.id ?? null);
    setShowErrors(false);
    refresh();
  }
  function select(id: string | null) {
    setSelected(id);
    if (inline && id && history.current?.value.annotations.some(mark => mark.id === id))
      onInlineToolChange?.("select");
  }
  function chooseInlineTool(next: InlineTool) {
    commit();
    setSelected(null);
    onInlineToolChange?.(next);
    stage.current?.focus({ preventScroll: true });
  }
  function focusNewInlineLabel() {
    fieldFocus.current = "label";
    onInlineToolChange?.("select");
  }
  function openCrop() {
    commit();
    focusedInlineStage.current = false;
    setSelected(null);
    onInlineToolChange?.("select");
    setCropMode("staged");
  }
  const cropping = !!cropMode && !!review && !imageFailed;
  const outsideCrop = inline && !!selectedMark && !annotationIntersectsCrop(selectedMark, value.crop);
  const rowNotes = inline && crowdedDocumentRows(value.annotations, value.crop).length > 0;
  const inspector = review && <AnnotationInspector
    value={value} selected={selectedMark} onChange={change} onBegin={begin} onCommit={commit}
    onNudge={nudge} onRemove={remove} disabled={disabled} errors={errors} labelRef={label} altRef={alt}
    compact={inline} outsideCrop={outsideCrop} rowNotes={rowNotes}
  />;
  const leaveActions = <>
    <IconButton label="Stay here" variant="neutral" onClick={() => {
      pendingLeave.current = null;
      setLeave(false);
      if (cropping) inlineLeavePrompt.current?.parentElement?.querySelector<HTMLElement>(".crop-stage")?.focus({ preventScroll: true });
      else if (inline) stage.current?.focus({ preventScroll: true });
    }}><ArrowLeft aria-hidden="true" /></IconButton>
    <IconButton label="Discard annotations" variant="danger" disabled={locked} onClick={() => {
      const proceed = pendingLeave.current;
      pendingLeave.current = null;
      controller.current?.destroy();
      history.current = null;
      baseline.current = null;
      setLeave(false);
      if (proceed) proceed();
      else discard();
    }}><Trash2 aria-hidden="true" /></IconButton>
    <IconButton label="Save and leave" disabled={saveDisabled} onClick={() => {
      setLeave(false);
      void save();
    }}><Save aria-hidden="true" /></IconButton>
  </>;
  if (denied)
    return (
      <section className="collection-state">
        <EmptyStateIllustration kind="permission" />
        <h1>This editor is unavailable</h1>
        <p>Private screenshots and annotations have been cleared.</p>
      </section>
    );
  return (
    <section
      className={`annotation-workbench${inline ? " document-inline-annotations" : ""}`}
      onKeyDown={(event) => {
        if (
          !leave &&
          !cropping &&
          !redactionOpen &&
          !replacementOpen &&
          (event.ctrlKey || event.metaKey) &&
          event.key.toLowerCase() === "z"
        ) {
          event.preventDefault();
          event.stopPropagation();
          undo(event.shiftKey ? "redo" : "undo");
        }
      }}
    >
      {cropping ? null : inline ? <div className="document-inline-annotation-toolbar" role="group" aria-label="Screenshot tools">
        <div className="document-inline-annotation-tools">
          {inlineTools.map(([kind, name, Icon]) => <IconButton key={kind} label={name}
            disabled={disabled} variant={inlineTool === kind ? "default" : "neutral"}
            aria-pressed={inlineTool === kind} onClick={() => chooseInlineTool(kind)}><Icon aria-hidden="true" /></IconButton>)}
          {onInlineRedact && <IconButton label="Redact screenshot" variant="neutral"
            disabled={disabled || dirty || !connected} onClick={onInlineRedact}><EyeOff aria-hidden="true" /></IconButton>}
          <IconButton label={value.crop ? "Edit crop" : "Crop screenshot"} variant="neutral"
            disabled={disabled} onClick={openCrop}><Crop aria-hidden="true" /></IconButton>
        </div>
        <div className="document-inline-annotation-tools">
          <IconButton label="Undo annotation edit" variant="neutral" disabled={disabled || !history.current?.undoCount}
            onClick={() => undo("undo")}><Undo2 aria-hidden="true" /></IconButton>
          <IconButton label="Redo annotation edit" variant="neutral" disabled={disabled || !history.current?.redoCount}
            onClick={() => undo("redo")}><Redo2 aria-hidden="true" /></IconButton>
          <IconButton label="Close annotation tools" variant="neutral" disabled={locked}
            onClick={leaveNow}><X aria-hidden="true" /></IconButton>
          <IconButton label={view?.phase === "pending" ? "Saving annotations…" : "Save annotations"}
            disabled={saveDisabled || !dirty} onClick={() => void save()}><Save aria-hidden="true" /></IconButton>
        </div>
      </div> : <>
      <div className="collection-heading">
        <div>
          <h1 ref={heading} tabIndex={-1}>
            Annotate screenshot
          </h1>
          <p>{review?.step.title ?? stepTitle}</p>
          <p className="content-meta">
            Annotations affect this Step. The original Project Media Asset stays
            unchanged.
          </p>
        </div>
        <div className="annotation-actions">
          <IconButton label="Back to Step editor" variant="neutral" disabled={locked} onClick={leaveNow}>
            <ArrowLeft aria-hidden="true" />
          </IconButton>
          <IconButton label={view?.phase === "pending" ? "Saving annotations…" : "Save annotations"}
            disabled={saveDisabled || !dirty} onClick={() => void save()}>
            <Save aria-hidden="true" />
          </IconButton>
        </div>
      </div>
      <p className="draft-editor-presence">
        {presence.length
          ? presence.map((person) => person.name).join(", ") + " also here"
          : "You are the only collaborator here"}
      </p>
      </>}
      {conflict && (
        <div className="form-error" role="alert">
          <p>
            The saved annotations, screenshot description or crop changed. Your
            staged work remains visible, but Save is blocked to protect the
            newer Step.
          </p>
          <Button variant="neutral" onClick={discard}>
            Discard staged work and reopen Step
          </Button>
        </div>
      )}
      {view?.phase === "saved" &&
        view.outcome &&
        !annotationOutcomeMatches(value, view.outcome, stepId, generation) && (
          <div className="content-note" role="status">
            <p>
              {view.outcome.content.generation !== generation
                ? "Your Save was confirmed in the earlier Draft. The current Draft has since been replaced; these staged values have not been applied to it."
                : "Your Save was confirmed. The current Step now has newer saved annotations, screenshot description or crop changes. The staged values shown here are no longer current."}
            </p>
            <Button
              onClick={() => {
                pendingLeave.current = null;
                baseline.current = null;
                callbacks.current.onReconnect();
                callbacks.current.onClose();
              }}
            >
              {view.outcome.content.generation !== generation
                ? "Return and reopen current Draft"
                : "Return to current Step"}
            </Button>
          </div>
        )}
      {view?.error && (
        <div className="form-error" role="alert">
          <p>{view.error}</p>
          {view.phase === "unknown" ? (
            <Button disabled={view.checking} onClick={() => void check()}>
              {view.checking ? "Checking save status…" : "Check save status"}
            </Button>
          ) : view.phase === "failed" ? (
            <Button variant="neutral" onClick={() => void current?.review()}>
              Review current Step
            </Button>
          ) : null}
        </div>
      )}
      {view?.phase === "pending" && (
        <p role="status" className="content-note">
          Saving staged annotations. Wait for the confirmed result before
          editing or leaving.
        </p>
      )}
      {inline && leave && <div ref={inlineLeavePrompt} tabIndex={-1} className="document-inline-annotation-toolbar"
        role="group" aria-label="Leave with unsaved annotations?">
        <span>Leave with unsaved annotations?</span>
        <div className="document-inline-annotation-tools">{leaveActions}</div>
      </div>}
      {(stale || view?.phase === "stale") && (
        <p role="alert" className="content-note">
          This Draft was replaced. Your staged annotations remain here, but
          cannot be applied to the new Draft. Discard them to return to the
          editor and reopen the current Draft.
        </p>
      )}
      {(!inline && tool === "blur" || inlineTool === "blur") && (
        <p className="content-note" role="note">
          Blur changes appearance only. The original image still contains these pixels.
        </p>
      )}
      {!inline && !cropping && <div className="annotation-toolbar">
        <IconButton
          label={`Add ${annotationKind(tool)}`}
          variant="neutral"
          disabled={disabled || value.annotations.length >= 200}
          onClick={add}
        >
          <Plus aria-hidden="true" />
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
        <IconButton
          label={value.crop ? "Edit crop" : "Crop screenshot"}
          variant="neutral"
          disabled={disabled}
          onClick={openCrop}
        >
          <Crop aria-hidden="true" />
        </IconButton>
        <IconButton
          label="Replace screenshot"
          ref={replacementTrigger}
          variant="neutral"
          disabled={locked || dirty || !connected || !review || stale}
          onClick={() => {
            commit();
            setReplacementOpen(true);
          }}
        >
          <ImagePlus aria-hidden="true" />
        </IconButton>
        <IconButton
          label="Redact screenshot"
          variant="neutral"
          ref={redactionTrigger}
          disabled={disabled || dirty || !connected}
          onClick={() => {
            commit();
            setRedactionOpen(true);
          }}
        >
          <EyeOff aria-hidden="true" />
        </IconButton>
        <span role="status">
          {review
            ? `${value.annotations.length} mark${value.annotations.length === 1 ? "" : "s"}${dirty ? " · Unsaved annotations" : ""}`
            : "Loading saved mark state…"}
        </span>
      </div>}
      {!inline && !cropping && dirty && (
        <p className="content-note">
          Save or discard your staged annotation and crop edits before opening
          redaction or replacing this screenshot.
        </p>
      )}
      {!connected && !stale && (
        <p className="content-note">
          Reconnect to save annotations.
          <Button variant="neutral" onClick={onReconnect}>
            Reconnect &amp; check
          </Button>
        </p>
      )}
      {!inline && !cropping && imageLoaded && !value.annotations.length && (
        <p className="content-note">
          No annotations yet. Choose Highlight, Arrow, Box or Blur, draw on the
          screenshot or use Add, then describe the marked area.
        </p>
      )}
      {cropping ? (
        <DocumentCropEditor
          crop={value.crop}
          src={`/api/projects/${encodeURIComponent(projectId)}/media/${encodeURIComponent(review.step.assetId)}/original?v=${imageRetry}`}
          altText={value.decorative ? "" : value.altText.trim() || review.step.title}
          annotations={value.annotations}
          source={review.source}
          disabled={disabled}
          paused={leave}
          direct={cropMode === "direct"}
          canSave={!saveDisabled}
          onLoaded={() => setImageLoaded(true)}
          onFailed={() => {
            commit();
            setImageFailed(true);
            setImageLoaded(false);
            setCropMode(null);
            onReconnect();
          }}
          onChange={crop => {
            const { annotations, altText, decorative } = value;
            change({ annotations, ...(crop ? { crop } : {}), altText, decorative });
          }}
          onCancel={() => {
            gestureCancel();
            if (cropMode === "direct") callbacks.current.onClose();
            else setCropMode(null);
          }}
          onApply={() => {
            if (cropMode === "direct") void save();
            else {
              commit();
              setCropMode(null);
            }
          }}
        />
      ) : (
      <div className={inline ? "document-inline-annotation-layout" : "annotation-layout"}>
        <div className={inline ? "document-inline-annotation-image" : "workspace-card annotation-stage-card"}>
          {review && !imageFailed ? (
            <>
              <AnnotationStage
                compactControls
                tool={currentTool}
                onTool={setTool}
                stageRef={stage}
                key={imageRetry}
                src={`/api/projects/${encodeURIComponent(projectId)}/media/${encodeURIComponent(review.step.assetId)}/original?v=${imageRetry}`}
                altText={value.decorative ? "" : value.altText.trim() || review.step.title}
                annotations={value.annotations}
                selected={selected}
                onSelect={select}
                onChange={(annotations) =>
                  change({ ...history.current!.value, annotations })
                }
                onBegin={begin}
                onCommit={commit}
                onCancel={gestureCancel}
                disabled={disabled}
                source={review.source}
                inline={inline ? {
                  drawing: inlineTool !== "select",
                  singlePointer: true,
                  crop: value.crop,
                  callouts: !rowNotes && <DocumentEditingCallouts annotations={value.annotations} crop={value.crop} />,
                  onDrawEnd: focusNewInlineLabel,
                  onKeyboardDraw: add,
                  selection: selectedMark && inspector,
                } : undefined}
                onLoaded={() => setImageLoaded(true)}
                onFailed={() => {
                  setImageFailed(true);
                  setImageLoaded(false);
                  onReconnect();
                }}
              />
              {!imageLoaded && (
                <div className="annotation-loading" aria-hidden="true">
                  <div />
                  <div />
                  <div />
                </div>
              )}
            </>
          ) : imageFailed ? (
            <div className="collection-state">
              <EmptyStateIllustration kind="media" />
              <h2>Screenshot unavailable</h2>
              <p>
                The Step and staged annotations remain here. Editing needs the
                verified original image.
              </p>
              <Button
                onClick={() => {
                  setImageFailed(false);
                  setImageLoaded(false);
                  setImageRetry((value) => value + 1);
                  void current?.review();
                }}
              >
                Retry screenshot
              </Button>
            </div>
          ) : view?.phase === "failed" ? (
            <div className="collection-state">
              <EmptyStateIllustration kind="media" />
              <h2>Screenshot review unavailable</h2>
              <p>{view.error}</p>
              <Button onClick={() => void current?.review()}>
                Retry review
              </Button>
            </div>
          ) : (
            <div className="annotation-loading" aria-hidden="true">
              <div />
              <div />
              <div />
            </div>
          )}
        </div>
        {/* Cropped-out marks have no stage handles. Keep their label editable
            without exposing destructive controls for an invisible target. */}
        {(!inline || outsideCrop) && inspector}
        {inline && review && !value.decorative && !baseline.current?.altText.trim() &&
          <AnnotationDescription value={value} disabled={disabled} error={errors.alt} altRef={alt}
            onBegin={begin} onCommit={commit} onChange={change} />}
      </div>
      )}
      {!inline && !cropping && review && view?.phase === "ready" && dirty && (
        <p className="content-note">
          Reviewed saved Step: {review.step.annotations.length} marks;
          screenshot purpose{" "}
          {review.step.decorative ? "Decorative" : "Informative"}. Your staged
          values remain above. Save updates this Step's annotations, screenshot
          description and crop.
        </p>
      )}
      {replacementOpen && review && (
        <DocumentScreenshotReplacementDialog
          contentId={contentId}
          projectId={projectId}
          generation={generation}
          stepId={stepId}
          stepTitle={stepTitle}
          currentAssetId={review.step.assetId}
          connected={connected}
          onDenied={() => unavailableRef.current()}
          onAccepted={(value) =>
            callbacks.current.onReplacementAccepted(value)
          }
          onClose={() => setReplacementOpen(false)}
          onDone={() => {
            setReplacementOpen(false);
            callbacks.current.onClose();
          }}
          onReconnect={onReconnect}
          finalFocus={() =>
            replacementTrigger.current?.isConnected &&
              !replacementTrigger.current.disabled
              ? replacementTrigger.current
              : heading.current
          }
        />
      )}
      {redactionOpen && (
        <DocumentRedactionDialog
          contentId={contentId}
          projectId={projectId}
          generation={generation}
          stepId={stepId}
          connected={connected}
          stale={stale}
          authority={() => authorityRef.current()}
          onDenied={() => unavailableRef.current()}
          onAccepted={(value) =>
            callbacks.current.onRedactionAccepted(value)
          }
          onClose={() => setRedactionOpen(false)}
          onDone={() => {
            setRedactionOpen(false);
            callbacks.current.onClose();
          }}
          onReconnect={onReconnect}
          finalFocus={() => {
            const trigger = redactionTrigger.current;
            return trigger?.isConnected && !trigger.disabled
              ? trigger
              : heading.current;
          }}
        />
      )}
      {!inline && <Dialog
        open={leave}
        onOpenChange={(open) => {
          setLeave(open);
          if (!open) pendingLeave.current = null;
        }}
      >
        <DialogContent className="document-option-dialog">
          <header className="document-option-header"><DialogTitle>Leave with unsaved annotations?</DialogTitle></header>
          <div className="document-option-body">
          <DialogDescription>
            {review?.step.title ?? "This Step"} has staged annotation or
            screenshot-description changes. They are only in this page. Save and
            leave continues only after confirmed success.
          </DialogDescription>
          </div>
          <div className="document-option-footer">{leaveActions}</div>
        </DialogContent>
      </Dialog>}
    </section>
  );
}
