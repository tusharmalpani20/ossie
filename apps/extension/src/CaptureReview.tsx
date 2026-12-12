import { IconButton } from "@ossie/ui/components/icon-button";
import { Trash2, ChevronLeft, ChevronRight, GripVertical, Undo2, ArrowLeft as CaptureArrowLeftIcon, ArrowUp as CaptureArrowUpIcon, ArrowDown as CaptureArrowDownIcon, Camera as CaptureCameraIcon, Check as CaptureCheckIcon, Eye as CaptureEyeIcon, RefreshCw as CaptureRefreshCwIcon, Pencil as CapturePencilIcon, Image as CaptureImageIcon, MinusCircle as CaptureMinusCircleIcon } from "lucide-react";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import type { CaptureFinishDestinationReview, CaptureRedactionOperation } from "@ossie/shared";
import { checkedCaptureFinishReview } from "./capture-review-guards";
import { Button } from "@ossie/ui/components/button";
import { Textarea } from "@ossie/ui/components/textarea";
import { Field, fieldDescription } from "@ossie/ui/components/field";
import { VirtualList } from "@ossie/ui/components/virtual-list";
import {
  Dialog,
  DialogContent,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from "@ossie/ui/components/dialog";
import { request } from "./runtime-client";
import { CaptureFinishDestination } from "./CaptureFinishDestination";
import { CaptureAnnotations } from "./CaptureAnnotations";
import { CaptureRetake } from "./CaptureRetake";
import { captureRetakeReview, type CaptureRetakeReviewView } from "./capture-retake-review";
import { CaptureRedaction } from "./CaptureRedaction";
import { AnnotationOverlay } from "@ossie/ui/components/annotation-overlay";
import { annotationImageMatchesSource } from "@ossie/ui/lib/annotation-geometry";
import { connectionError, type ConnectionState } from "./extension-types";
import type {
  CaptureAction,
  CaptureActionPage,
  CaptureFinishProposal,
  CaptureKind,
  CaptureSelection,
  CaptureSnapshot,
} from "./capture-ui-types";

import { clearReviewEdits, rememberReview, restoreReview, reviewIdentity } from "./review-session";
import "./review.css";

type Reviewed = CaptureSelection & { source: CaptureAction };
type PreviewResult =
  | { key: string; dataUrl: string; source?: { width: number; height: number }; request: number }
  | { key: string; error: string };

function captureUnits(kind: CaptureKind, count: number) {
  const unit = kind === "document" ? "Step" : "Screen";
  return count === 1 ? unit : `${unit}s`;
}

function validPreview(src: string) {
  return /^data:image\/(webp|png|jpeg);base64,/.test(src) && src.length <= 2_000_000;
}

// Only visible outline rows need images. Discard them when the outline or capture closes.
function ReviewThumbnail({ row, sessionId }: { row: Reviewed; sessionId?: string }) {
  const frame = useRef<HTMLSpanElement>(null);
  const [src, setSrc] = useState("");
  const { actionId, redactionOperationId } = row;
  useEffect(() => {
    const node = frame.current;
    if (!node || !sessionId) return;
    let current = true;
    const observer = new IntersectionObserver(([entry]) => {
      if (!current || !entry?.isIntersecting) return;
      observer.disconnect();
      void request<{ dataUrl: string }>("capturePreview", {
        actionId, ...(redactionOperationId ? { captureSessionId: sessionId, redactionOperationId } : {}),
      }).then(result => {
        if (current && validPreview(result.dataUrl)) setSrc(result.dataUrl);
      }).catch(() => { /* The instruction is still usable without the thumbnail. */ });
    });
    observer.observe(node);
    return () => { current = false; observer.disconnect(); };
  }, [actionId, sessionId, redactionOperationId]);
  return <span ref={frame} className="review-thumbnail">{src && <img src={src} alt="" draggable={false} />}</span>;
}

export function CaptureReview({
  capture,
  connection,
  disabled,
  retakeDisabled = disabled,
  onFinish,
  onDirtyChange,
  onBack,
  onDiscard,
  onCheckRedaction,
  onError,
  onState,
}: {
  capture: CaptureSnapshot;
  connection: ConnectionState | null;
  disabled: boolean;
  retakeDisabled?: boolean;
  onDirtyChange?: (dirty: boolean) => void;
  onFinish: (proposal: CaptureFinishProposal) => void;
  onBack: () => void;
  onDiscard?: (trigger: HTMLButtonElement) => void;
  onCheckRedaction: () => void;
  onError: (message: string) => void;
  onState: (value: CaptureSnapshot) => void;
}) {
  const [items, setItems] = useState<Reviewed[]>([]),
    [removed, setRemoved] = useState<Reviewed[]>([]),
    [selected, setSelected] = useState<string | null>(null),
    // A recovered retake may already contain a title and summary from an older extension.
    [title, setTitle] = useState(""),
    [summary, setSummary] = useState(""),
    [loading, setLoading] = useState(true),
    [error, setError] = useState(""),
    [fields, setFields] = useState<Record<string, string>>({}),
    [preview, setPreview] = useState<PreviewResult | null>(null),
    [retry, setRetry] = useState(0),
    [previewRetry, setPreviewRetry] = useState(0);
  const outline = useRef<HTMLDetailsElement>(null);
  const backButton = useRef<HTMLButtonElement>(null);
  const undoButton = useRef<HTMLButtonElement>(null);
  const [confirmExit, setConfirmExit] = useState(false);
  const [clearFailed, setClearFailed] = useState(false);
  const baseline = useRef<Reviewed[]>([]);
  const modified = !loading && !error && (items.length !== baseline.current.length ||
    items.some((row, i) => row !== baseline.current[i] && JSON.stringify(row) !== JSON.stringify(baseline.current[i])));
  const dragging = useRef<string | null>(null);
  const [outlineOpen, setOutlineOpen] = useState(false);
  const [excluded, setExcluded] = useState<{ id: string; index: number } | null>(null);
  const [proposal, setProposal] = useState<CaptureFinishProposal | null>(null);
  const [destinationReview, setDestinationReview] = useState<{ context: string; review: CaptureFinishDestinationReview } | null>(null);
  const [destinationEpoch, setDestinationEpoch] = useState(0);
  const checkedDestination = useRef<{ context: string; review: CaptureFinishDestinationReview } | null>(null);
  const [proposalContext, setProposalContext] = useState<string | null>(null);
  const [loadedPreview, setLoadedPreview] = useState<number | null>(null);
  const [previewDimensions, setPreviewDimensions] = useState<{ width: number; height: number } | null>(null);
  const [annotationEdit, setAnnotationEdit] = useState<{ actionId: string; context: string } | null>(null);
  const [redactionEdit, setRedactionEdit] = useState<{ actionId: string; context: string; receipt?: CaptureRedactionOperation } | null>(null);
  const [retakeOpen, setRetakeOpen] = useState(false);
  const [retakeComparison, setRetakeComparison] = useState<CaptureRetakeReviewView["unresolved"]>(null);
  const editing = modified || annotationEdit !== null || redactionEdit !== null;
  useLayoutEffect(() => {
    if (!editing) return;
    // Share only an ownership flag with other live extension views. Never
    // persist draft text, annotations or screenshots for this guard.
    document.documentElement.dataset.editingCapture = capture.session?.id;
    onDirtyChange?.(true);
    return () => {
      delete document.documentElement.dataset.editingCapture;
      onDirtyChange?.(false);
    };
  }, [editing, onDirtyChange, capture.session?.id]);
  const retakeWaiting = !!capture.retake?.pending || !!capture.retake?.results.some(row => row.choice === null);
  const reviewLocked = retakeOpen || retakeWaiting || disabled || annotationEdit !== null || redactionEdit !== null || !!capture.redaction?.pending;
  const redactionDisabled = disabled || !connection?.sessionExpiresAt || !(Date.parse(connection.sessionExpiresAt) > Date.now())
    || connection.pendingSignIn || connection.exchangeUnknown || connection.signoutUnknown;
  const alive = useRef(false),
    epoch = useRef(0),
    previewReads = useRef(0),
    heading = useRef<HTMLHeadingElement>(null),
    finishButton = useRef<HTMLButtonElement>(null),
    annotationButton = useRef<HTMLButtonElement>(null),
    redactionButton = useRef<HTMLButtonElement>(null),
    originalButton = useRef<HTMLButtonElement>(null);
  const onErrorRef = useRef(onError);
  onErrorRef.current = onError;
  const sessionId = capture.session?.id;
  const identity = reviewIdentity(capture);
  const wroteEdits = useRef(false);
  const [recoveryUnavailable, setRecoveryUnavailable] = useState(false);
  useLayoutEffect(() => {
    if (loading || error || retakeWaiting || !sessionId) return;
    if (!modified && !wroteEdits.current) return;
    wroteEdits.current = modified;
    let current = true;
    const write = modified ? rememberReview(identity, capture.scope.kind, items, removed, selected) : clearReviewEdits();
    void write.then(() => { if (current) setRecoveryUnavailable(false); })
      .catch(() => {
        if (!current) return;
        setRecoveryUnavailable(true);
        if (modified) void clearReviewEdits().catch(() => {});
      });
    return () => { current = false; };
  }, [modified, identity, sessionId, capture.scope.kind, loading, error, retakeWaiting, items, removed, selected]);
  const retakeContext = JSON.stringify(capture.retake);
  const existing = capture.scope.destination?.type === "existing";
  const finishContext = JSON.stringify([capture.scope, capture.session,
    connection?.instance?.id, connection?.instance?.origin, connection?.user?.id,
    connection?.sessionExpiresAt, connection?.pendingSignIn, connection?.exchangeUnknown, connection?.signoutUnknown]);
  const currentContext = useRef(finishContext); currentContext.current = finishContext;
  const currentInputs = useRef({ capture, connection }); currentInputs.current = { capture, connection };
  const reviewedDestination = destinationReview?.context === finishContext ? checkedCaptureFinishReview(destinationReview.review, connection, capture) : null;
  function acceptDestination(review: CaptureFinishDestinationReview | null) {
    if (currentContext.current !== finishContext) return;
    const checked = review && checkedCaptureFinishReview(review, currentInputs.current.connection, currentInputs.current.capture);
    const value = checked ? { context: finishContext, review: checked } : null;
    checkedDestination.current = value; setDestinationReview(value);
    if (!value) setProposal(null);
  }
  useEffect(() => { setProposal(null); setProposalContext(null); setAnnotationEdit(null); setRedactionEdit(null); }, [finishContext]);
  useEffect(() => {
    alive.current = true;
    const version = ++epoch.current;
    setConfirmExit(false);
    setExcluded(null);
    setFields({});
    setLoading(true);
    setError("");
    async function load() {
      try {
        let page = 1,
          total: number | null = null;
        const rows: CaptureAction[] = [];
        do {
          const result = await request<CaptureActionPage>("captureActions", {
            page,
          });
          if (!alive.current || version !== epoch.current) return;
          if (result.total > 200)
            throw new Error(
              "This capture exceeds the 200-action review limit. No partial Draft will be created.",
            );
          if (total !== null && total !== result.total)
            throw new Error(
              "The confirmed action count changed during review. Reload the review after capture is paused.",
            );
          total = result.total;
          rows.push(...result.items);
          if (!result.items.length && rows.length < total)
            throw new Error(
              "The complete captured action list could not be confirmed. Retry loading.",
            );
          page++;
        } while (rows.length < (total ?? 0) && page <= 8);
        if (
          rows.length !== total ||
          new Set(rows.map((row) => row.id)).size !== rows.length
        )
          throw new Error(
            "The captured action list is incomplete. Retry loading before finishing.",
          );
        const view = captureRetakeReview(rows, { kind: capture.scope.kind, confirmedCount: total ?? 0, retake: currentInputs.current.capture.retake });
        const restored = await restoreReview(currentInputs.current.capture, view).catch(() => {
          if (alive.current && version === epoch.current) setRecoveryUnavailable(true);
          return view;
        });
        if (!alive.current || version !== epoch.current) return;
        baseline.current = view.items;
        setItems(restored.items); setRemoved(restored.removed); setTitle(view.title); setSummary(view.summary);
        setRetakeComparison(view.unresolved);
        const pendingAction = currentInputs.current.capture.redaction?.pending?.proposal.actionId;
        setSelected(view.items.find(row => row.actionId === pendingAction)?.actionId ?? restored.selected);
        window.requestAnimationFrame(() => heading.current?.focus());
      } catch (failure) {
        if (!alive.current || version !== epoch.current) return;
        setError(connectionError(failure));
        onErrorRef.current(connectionError(failure));
      } finally {
        if (alive.current && version === epoch.current) setLoading(false);
      }
    }
    void load();
    return () => {
      alive.current = false;
      epoch.current++;
      previewReads.current++;
      setPreview(null);
    };
  }, [sessionId, retry, retakeContext]);
  const active = items.find((item) => item.actionId === selected) ?? items[0],
    index = active ? items.indexOf(active) : -1;
  const currentAction = useRef(active?.actionId); currentAction.current = active?.actionId;
  const confirmedRedaction = capture.redaction?.results.find(value => value.captureSessionId === sessionId && value.actionId === active?.actionId && value.sourceAssetId === active?.source.assetId);
  const pendingRedaction = !!capture.redaction?.pending && !!active && capture.redaction.pending.proposal.actionId === active.actionId && capture.redaction.pending.proposal.sourceAssetId === active.source.assetId;
  const redactionOpen = !!active && (pendingRedaction || redactionEdit?.actionId === active.actionId && redactionEdit.context === finishContext);
  const unit = captureUnits(capture.scope.kind, 1);
  const draftKind = capture.scope.kind === "document" ? "Document" : "Demo";
  const retaking = !!(retakeOpen || retakeWaiting || retakeComparison);
  const previewKey = JSON.stringify([active?.actionId, active?.redactionOperationId, previewRetry, finishContext, retry, retakeContext]);
  useEffect(() => {
    const sequence = ++previewReads.current;
    setPreview(null);
    setLoadedPreview(null);
    setPreviewDimensions(null);
    if (!active) return;
    void request<{ dataUrl: string; source?: { width: number; height: number } }>("capturePreview", {
      actionId: active.actionId,
      ...(active.redactionOperationId ? { captureSessionId: sessionId, redactionOperationId: active.redactionOperationId } : {}),
    })
      .then((result) => {
        if (!alive.current || sequence !== previewReads.current) return;
        if (!validPreview(result.dataUrl))
          throw new Error(
            "This screenshot preview could not be safely displayed.",
          );
        setPreview({ key: previewKey, dataUrl: result.dataUrl, source: result.source, request: sequence });
      })
      .catch((failure) => {
        if (alive.current && sequence === previewReads.current)
          setPreview({ key: previewKey, error: connectionError(failure) });
      });
  }, [previewKey]);
  // A new selection renders before its effect starts. Use only that selection's
  // settled result so neither an old screenshot nor an old error can flash.
  const activePreview = preview?.key === previewKey ? preview : null;
  const currentPreview = activePreview && "dataUrl" in activePreview ? activePreview : null;
  const previewError = activePreview && "error" in activePreview ? activePreview.error : null;
  function previewImageFailed(request: number) {
    if (request !== previewReads.current) return;
    setPreview({ key: previewKey, error: "This screenshot preview could not be displayed." });
  }
  function closeRedaction(useCopy = false) {
    if (disabled || capture.redaction?.pending || currentContext.current !== finishContext) return;
    const actionId = active?.actionId;
    setRedactionEdit(null);
    requestAnimationFrame(() => {
      if (alive.current && currentContext.current === finishContext && currentInputs.current.capture.session?.id === sessionId && actionId === currentAction.current)
        ((useCopy ? originalButton.current : redactionButton.current) ?? heading.current)?.focus();
    });
  }
  function selectRedaction(value: CaptureRedactionOperation) {
    if (redactionDisabled || !active || currentContext.current !== finishContext || capture.redaction?.pending
      || value.captureSessionId !== sessionId || value.actionId !== active.actionId || value.sourceAssetId !== active.source.assetId
      || !capture.redaction?.results.some(row => JSON.stringify(row) === JSON.stringify(value))) return;
    invalidateImageChoice();
    setItems(rows => rows.map(row => row.actionId === active.actionId ? { ...row, redactionOperationId: value.operationId } : row));
    closeRedaction(true);
  }
  function invalidateImageChoice() {
    setProposal(null); setProposalContext(null);
    if (existing) {
      checkedDestination.current = null; setDestinationReview(null);
      setDestinationEpoch(value => value + 1);
    }
  }
  function closeAnnotations() {
    setAnnotationEdit(null);
    const actionId = active?.actionId;
    requestAnimationFrame(() => {
      if (alive.current && currentContext.current === finishContext && currentAction.current === actionId)
        annotationButton.current?.focus();
    });
  }
  function redactionAccessLost() {
    if (!alive.current || currentContext.current !== finishContext) return;
    previewReads.current++;
    setPreview(null); setPreviewDimensions(null); setLoadedPreview(null);
    void clearReviewEdits().catch(() => {});
    baseline.current = [];
    setConfirmExit(false);
    setItems([]); setRemoved([]); setSelected(null); setTitle(''); setSummary('');
    setRetakeOpen(false); setRetakeComparison(null);
    setProposal(null); setProposalContext(null); setRedactionEdit(null); setAnnotationEdit(null);
    checkedDestination.current = null; setDestinationReview(null);
    setError('Access to the original capture could not be confirmed. Check recovery, then reload review after access is restored.');
    onErrorRef.current('Check access to the original capture.');
  }
  function edit(field: "instruction" | "altText", value: string) {
    if (reviewLocked || !active) return;
    setItems((rows) =>
      rows.map((row) =>
        row.actionId === active.actionId ? { ...row, [field]: value } : row,
      ),
    );
    setFields((current) => ({ ...current, [field]: "" }));
  }
  function selectItem(row?: Reviewed) {
    if (reviewLocked || !row) return;
    setFields({});
    setSelected(row.actionId);
    if (outline.current?.open) {
      outline.current.open = false;
      outline.current.querySelector("summary")?.focus();
    }
  }
  function focusOutline() {
    requestAnimationFrame(() => outline.current?.querySelector("summary")?.focus());
  }
  function navigate(to: number) {
    selectItem(items[to]);
    // A disabled boundary control cannot keep keyboard focus.
    if (to === 0 || to === items.length - 1) focusOutline();
  }
  function move(from: number, to: number) {
    if (reviewLocked || !items[from] || !items[to] || from === to) return;
    const next = [...items];
    next.splice(from, 1);
    next.splice(to, 0, items[from]);
    setItems(next);
    if (!outline.current?.open && (to === 0 || to === items.length - 1)) focusOutline();
  }
  function undoExclude() {
    const row = removed.find(item => item.actionId === excluded?.id);
    if (reviewLocked || !excluded || !row) return;
    const next = [...items];
    next.splice(excluded.index, 0, row);
    setItems(next);
    setRemoved(removed.filter(item => item !== row));
    setExcluded(null);
    selectItem(row);
    focusOutline();
  }
  function remove() {
    if (reviewLocked || !active) return;
    setFields({});
    setExcluded({ id: active.actionId, index });
    setRemoved((rows) => [...rows, active]);
    const next = items.filter((row) => row.actionId !== active.actionId);
    setItems(next);
    setSelected(next[Math.min(index, next.length - 1)]?.actionId ?? null);
    if (!next.length) requestAnimationFrame(() => undoButton.current?.focus());
  }
  function finish() {
    if (currentContext.current !== finishContext || reviewLocked || loading || error || (existing && !reviewedDestination)) return;
    const invalid: Record<string, string> = {};
    const bad = items.find(
      (row) =>
        !row.instruction.trim() ||
        row.instruction.trim().length > 1000 ||
        row.altText.trim().length > 1000,
    );
    if (bad) {
      selectItem(bad);
      if (!bad.instruction.trim() || bad.instruction.trim().length > 1000)
        invalid.instruction =
          "Enter an instruction from 1 to 1,000 characters.";
      if (bad.altText.trim().length > 1000)
        invalid.altText = "Use no more than 1,000 characters.";
    }
    if (!items.length)
      invalid.actions = "Include at least one confirmed action.";
    setFields(invalid);
    if (Object.keys(invalid).length) {
      requestAnimationFrame(() => {
        const field = document.getElementById(`capture-review-${Object.keys(invalid)[0]}`);
        const details = field?.closest("details");
        if (details) details.open = true;
        field?.focus();
      });
      return;
    }
    setProposalContext(finishContext);
    setProposal({
      ...(existing && reviewedDestination ? { destination: structuredClone(reviewedDestination.destination) } : {
        title: title.trim() || (capture.scope.kind === "document" ? "Untitled Document" : "Untitled Demo"),
        summary: summary.trim(),
      }),
      actions: items.map(({ actionId, instruction, altText, annotations, redactionOperationId }) => ({
        actionId,
        instruction: instruction.trim(),
        altText: altText.trim() || instruction.trim(),
        ...(redactionOperationId ? { redactionOperationId } : {}),
        ...(capture.scope.kind === "document" ? { includeSourceLink: false } : {}),
        ...(capture.scope.kind === "document" && annotations !== undefined ? { annotations: structuredClone(annotations) } : {}),
      })),
    });
  }
  if (!loading && !error && (retakeOpen || retakeWaiting || retakeComparison)) {
    const selection = ({ source, ...row }: Reviewed) => row;
    return <CaptureRetake key={`${sessionId}:${retakeComparison?.result.operationId ?? capture.retake?.pending?.operationId ?? 'preflight'}`}
      capture={capture} connection={connection} disabled={retakeDisabled} onDiscard={onDiscard}
      active={retakeComparison ? items.find(row => row.actionId === retakeComparison.result.sourceActionId) : active}
      comparison={retakeComparison} review={{ title, summary, actions: items.map(selection), excluded: removed.map(selection), selectedActionId: selected }}
      onBack={() => setRetakeOpen(false)} onError={() => onErrorRef.current("Check the original capture connection.")} onAccessLost={redactionAccessLost}
      onState={value => {
        if (!alive.current || currentContext.current !== finishContext || value.session?.id !== sessionId || JSON.stringify(value.scope) !== JSON.stringify(capture.scope)) return;
        invalidateImageChoice(); setRetakeOpen(false); onState(value);
      }} />;
  }
  return (
    <section className="capture-review" aria-busy={loading}>
      <h2 ref={heading} tabIndex={-1} className={active ? "sr-only" : undefined}>
        Review captured{" "}
        {capture.scope.kind === "document" ? "Steps" : "Screens"}
      </h2>
      {capture.redaction?.pending && !redactionOpen && (
        <div className="extension-status">
          <p>Check whether your redacted copy was saved.</p>
          <IconButton disabled={disabled} onClick={onCheckRedaction} label="Check redaction status">
            <CaptureRefreshCwIcon aria-hidden="true" />
          </IconButton>
        </div>
      )}
      {existing && <CaptureFinishDestination key={destinationEpoch} connection={connection} capture={capture} disabled={reviewLocked || proposal !== null} onChecked={acceptDestination}
        onAccessLost={() => onErrorRef.current("Check access to the original capture destination.")} />}
      {loading ? (
        <p role="status">Loading captured screenshots…</p>
      ) : error ? (
        <div className="extension-status" data-state="error" role="alert">
          {error}
          {retakeWaiting && onDiscard && <IconButton variant="neutral" disabled={disabled}
            onClick={event => onDiscard(event.currentTarget)} label="Discard capture"><Trash2 aria-hidden="true" /></IconButton>}
          <IconButton variant="neutral"
            disabled={disabled || !!capture.redaction?.pending}
            onClick={() => setRetry((value) => value + 1)} label="Reload review"><CaptureRefreshCwIcon aria-hidden="true" /></IconButton>
        </div>
      ) : (
        <>
          <div className="review-navigation">
            <IconButton label={`Previous ${unit}`} variant="ghost" disabled={reviewLocked || index <= 0}
              onClick={() => navigate(index - 1)}><ChevronLeft aria-hidden="true" /></IconButton>
            <details className="capture-review-outline" ref={outline} onToggle={e => setOutlineOpen(e.currentTarget.open)}>
              <summary>
                <span aria-live="polite">{active ? `${unit} ${index + 1} of ${items.length}` : "All excluded"}</span>
              </summary>
              <VirtualList
                items={items}
                getKey={(row) => row.actionId}
                total={items.length}
                resetKey={`${sessionId}:${items.map((row) => row.actionId).join(",")}`}
                hideKeyboardHelp
                rowGap={4}
                label="Selected capture order"
                renderItem={(row, position) => (
                  <Button
                    variant={row.actionId === active?.actionId ? "noShadow" : "ghost"}
                    draggable={!reviewLocked}
                    onDragStart={event => {
                      if (reviewLocked) return;
                      dragging.current = row.actionId;
                      event.dataTransfer.effectAllowed = "move";
                      event.dataTransfer.setData("text/plain", String(position + 1));
                    }}
                    onDragOver={event => { if (dragging.current && !reviewLocked) event.preventDefault(); }}
                    onDrop={event => {
                      event.preventDefault();
                      move(items.findIndex(item => item.actionId === dragging.current), position);
                      dragging.current = null;
                    }}
                    onDragEnd={() => { dragging.current = null; }}
                    className="capture-order-choice"
                    disabled={reviewLocked}
                    aria-current={
                      row.actionId === active?.actionId ? "step" : undefined
                    }
                    onClick={() => selectItem(row)}
                  >
                    <GripVertical aria-hidden="true" />
                    <span>{position + 1}</span>
                    {outlineOpen && !reviewLocked && <ReviewThumbnail
                      key={JSON.stringify([finishContext,row.actionId,row.redactionOperationId])}
                      row={row} sessionId={sessionId} />}
                    <span>{row.instruction || "Missing instruction"}</span>
                  </Button>
                )}
              />
            </details>
            <IconButton label={`Next ${unit}`} variant="ghost" disabled={reviewLocked || index >= items.length - 1}
              onClick={() => navigate(index + 1)}><ChevronRight aria-hidden="true" /></IconButton>
          </div>
          {active && (
            <div className="capture-reviewed-action">
              {redactionOpen ? (
                <CaptureRedaction key={`${finishContext}:${active.actionId}`} binding={`${finishContext}:${active.actionId}:${active.source.assetId}`}
                  capture={capture} action={{ actionId: active.actionId, sourceAssetId: active.source.assetId, altText: active.altText }}
                  original={!active.redactionOperationId && currentPreview?.source && previewDimensions && loadedPreview === currentPreview.request
                    ? { dataUrl: currentPreview.dataUrl, source: currentPreview.source, previewDimensions } : null}
                  initialReceipt={redactionEdit?.receipt} disabled={redactionDisabled} onState={value => {
                    if (!alive.current || currentContext.current !== finishContext || value.session?.id !== sessionId || JSON.stringify(value.scope) !== JSON.stringify(capture.scope)) return;
                    const recovering = capture.redaction?.pending;
                    const recovered = recovering && !value.redaction?.pending && value.redaction?.results.find(row => row.operationId === recovering.operationId
                      && row.captureSessionId === sessionId && row.actionId === active.actionId && row.sourceAssetId === active.source.assetId);
                    if (recovering && !value.redaction?.pending) setRedactionEdit({ actionId: active.actionId, context: finishContext,
                      ...(recovered ? { receipt: structuredClone(recovered) } : {}) });
                    onState(value);
                  }} onSelect={selectRedaction} onCancel={closeRedaction} onAccessLost={redactionAccessLost} />
              ) : annotationEdit?.actionId === active.actionId && annotationEdit.context === finishContext && currentPreview?.source && previewDimensions ? (
                <CaptureAnnotations key={`${finishContext}:${active.actionId}`} src={currentPreview.dataUrl}
                  source={currentPreview.source} previewDimensions={previewDimensions} altText={active.altText}
                  annotations={active.annotations ?? []} disabled={disabled}
                  onCancel={closeAnnotations} onApply={marks => {
                    if (disabled || !alive.current || currentContext.current !== finishContext || annotationEdit.context !== finishContext) return;
                    setItems(rows => rows.map(row => row.actionId === active.actionId ? { ...row, annotations: structuredClone(marks) } : row));
                    closeAnnotations();
                  }} />
              ) : currentPreview ? (
                <div className="capture-preview-frame">
                  <img
                    key={currentPreview.request}
                    src={currentPreview.dataUrl}
                    alt={
                      active.altText ||
                      "Captured screenshot awaiting a description"
                    }
                    className="capture-preview"
                    onLoad={(event) => {
                      if (currentPreview.request !== previewReads.current) return;
                      setLoadedPreview(currentPreview.request);
                      const dimensions = { width: event.currentTarget.naturalWidth, height: event.currentTarget.naturalHeight };
                      setPreviewDimensions(currentPreview.source && annotationImageMatchesSource(currentPreview.source, dimensions, dimensions) ? dimensions : null);
                    }}
                    onError={() => previewImageFailed(currentPreview.request)}
                  />
                  {loadedPreview === currentPreview.request && active.annotations && <AnnotationOverlay
                    annotations={active.annotations} src={currentPreview.dataUrl} onImageError={() => previewImageFailed(currentPreview.request)} />}
                  {loadedPreview === currentPreview.request && (
                    <div className="capture-click-layer" aria-hidden="true">
                      <span className="capture-click-marker" style={{
                        left: `${active.source.click.x * 100}%`,
                        top: `${active.source.click.y * 100}%`,
                      }} />
                    </div>
                  )}
                </div>
              ) : previewError === null ? (
                <p role="status">Loading screenshot preview…</p>
              ) : (
                <div className="extension-status" data-state="error">
                  <p>
                    {previewError}
                  </p>
                  <IconButton variant="neutral"
                    disabled={reviewLocked}
                    onClick={() => setPreviewRetry((value) => value + 1)} label="Retry preview"><CaptureRefreshCwIcon aria-hidden="true" /></IconButton>
                </div>
              )}
              {!annotationEdit && !redactionOpen && <>
              <Field
                id="capture-review-instruction"
                label="Instruction"
                error={fields.instruction}
              >
                <Textarea
                  id="capture-review-instruction"
                  value={active.instruction}
                  disabled={reviewLocked}
                  maxLength={1000}
                  aria-invalid={!!fields.instruction}
                  aria-describedby={fieldDescription(
                    "capture-review-instruction",
                    undefined,
                    fields.instruction,
                  )}
                  onChange={(event) => edit("instruction", event.target.value)}
                />
              </Field>
              <div className="capture-reorder" role="group" aria-label={`${unit} tools`}>
                <IconButton variant="ghost" disabled={reviewLocked || redactionDisabled || (capture.session?.confirmedCount ?? 200) >= 200}
                  onClick={() => { if (!reviewLocked && !redactionDisabled) { setProposal(null); setRetakeOpen(true); } }} label={`Retake ${capture.scope.kind === "document" ? "Step" : "Screen"}`}><CaptureCameraIcon aria-hidden="true" /></IconButton>
                {confirmedRedaction && !active.redactionOperationId && <IconButton ref={redactionButton} variant="ghost" disabled={redactionDisabled || reviewLocked}
                  onClick={() => { if (!redactionDisabled && !reviewLocked) setRedactionEdit({ actionId: active.actionId, context: finishContext, receipt: structuredClone(confirmedRedaction) }); }} label="Review redacted copy"><CaptureEyeIcon aria-hidden="true" /></IconButton>}
                {active.redactionOperationId && <IconButton ref={originalButton} variant="ghost" disabled={reviewLocked} onClick={() => {
                  if (reviewLocked) return;
                  invalidateImageChoice();
                  setItems(rows => rows.map(row => { if (row.actionId !== active.actionId) return row; const next = { ...row }; delete next.redactionOperationId; return next; }));
                }} label="Use original screenshot"><CaptureImageIcon aria-hidden="true" /></IconButton>}
                {capture.scope.kind === "document" && <IconButton ref={annotationButton} variant="ghost" disabled={reviewLocked || !currentPreview?.source || !previewDimensions || loadedPreview !== currentPreview?.request}
                  onClick={() => {
                    if (reviewLocked || !currentPreview?.source || !previewDimensions || loadedPreview !== currentPreview.request) return;
                    setAnnotationEdit({ actionId: active.actionId, context: finishContext });
                  }} label="Annotate screenshot"><CapturePencilIcon aria-hidden="true" /></IconButton>}

                <IconButton variant="ghost"
                  disabled={reviewLocked || index === 0}

                  onClick={() => move(index, index - 1)} label="Move selected action earlier"><CaptureArrowUpIcon aria-hidden="true" /></IconButton>
                <IconButton variant="ghost"
                  disabled={reviewLocked || index === items.length - 1}

                  onClick={() => move(index, index + 1)} label="Move selected action later"><CaptureArrowDownIcon aria-hidden="true" /></IconButton>
                <IconButton variant="ghost" disabled={reviewLocked} onClick={remove} label="Exclude"><CaptureMinusCircleIcon aria-hidden="true" /></IconButton>
              </div>
              {active.redactionOperationId && <p>Using redacted copy.</p>}
              {!!active.annotations?.length && <p>{active.annotations.length} {active.annotations.length === 1 ? "mark" : "marks"} applied.</p>}
              <details key={active.actionId} className="capture-event-metadata"><summary>Capture details</summary>
                <p>To redact sensitive areas, save the draft and open it in Ossie. The original stays in the Media Library.</p>
                <p>Captured <time dateTime={active.source.capturedAt}>
                  {new Date(active.source.capturedAt).toLocaleString()}
                </time></p>
                <p className="capture-source">
                  Captured page: {active.source.pageTitle}
                  {active.source.sourceUrl && <> · {active.source.sourceUrl}</>}
                </p>
                <Field
                  id="capture-review-altText"
                  label="Screenshot description"
                  help="The instruction is used if you leave this blank. You can update it in the portal."
                  error={fields.altText}
                >
                  <Textarea
                    id="capture-review-altText"
                    value={active.altText}
                    disabled={reviewLocked}
                    maxLength={1000}
                    aria-invalid={!!fields.altText}
                    aria-describedby={fieldDescription(
                      "capture-review-altText",
                      "The instruction is used if you leave this blank. You can update it in the portal.",
                      fields.altText,
                    )}
                    onChange={(event) => edit("altText", event.target.value)}
                  />
                </Field>
              </details>
              </>}
            </div>
          )}
          {removed.length > 0 && (
            <div className="review-excluded">
              <p role="status">{removed.length} excluded. Images stay in the Media Library.</p>
              {excluded && <IconButton ref={undoButton} variant="ghost" label="Undo last exclusion" disabled={reviewLocked}
                onClick={undoExclude}><Undo2 aria-hidden="true" /></IconButton>}
              <IconButton variant="neutral"
                disabled={reviewLocked}
                onClick={() => {
                  if (reviewLocked) return;
                  setItems((rows) => [...rows, ...removed]);
                  if (!items.length) selectItem(removed[0]);
                  setExcluded(null);
                  setRemoved([]);
                  focusOutline();
                }} label="Include excluded actions at end"><CaptureCheckIcon aria-hidden="true" /></IconButton>
            </div>
          )}
          {fields.actions && (
            <p
              id="capture-review-actions"
              tabIndex={-1}
              role="alert"
              className="field-error"
            >
              {fields.actions}
            </p>
          )}

        </>
      )}
      {modified && !annotationEdit && !redactionOpen && <p className="review-unsaved">{recoveryUnavailable
        ? "Keep this view open until you save. Temporary recovery is unavailable."
        : "Unsaved edits. Save to keep them after closing the browser."}</p>}
      {!annotationEdit && !redactionOpen && <div className="capture-review-footer">
        <IconButton variant="neutral" ref={backButton} disabled={reviewLocked}
          onClick={() => modified ? setConfirmExit(true) : onBack()} label="Back to capture">
          <CaptureArrowLeftIcon aria-hidden="true" />
        </IconButton>
        <Button ref={finishButton}
          disabled={reviewLocked || loading || !!error || !items.length || (existing && !reviewedDestination)}
          onClick={finish}>
          <CaptureCheckIcon aria-hidden="true" />
          {existing ? `Add ${items.length} ${captureUnits(capture.scope.kind, items.length)}` : `Save ${draftKind}`}
        </Button>
      </div>}
      {confirmExit && modified && <Dialog open onOpenChange={open => { if (!open) { setClearFailed(false); setConfirmExit(false); } }}>
        <DialogContent className="extension-dialog" finalFocus={() => backButton.current ?? heading.current}>
          <DialogTitle>Leave review?</DialogTitle>
          <DialogDescription>{clearFailed ? "Chrome couldn’t clear the temporary copy. Your edits may reappear if you leave." : "Your capture stays available, but you’ll lose your unsaved edits."}</DialogDescription>
          <DialogFooter>
            <Button variant="neutral" onClick={() => { setClearFailed(false); setConfirmExit(false); }}>Keep editing</Button>
            <Button variant="danger" disabled={reviewLocked} onClick={async () => {
              try { if (!clearFailed) await clearReviewEdits(); }
              catch { setRecoveryUnavailable(true); setClearFailed(true); return; }
              onBack();
            }}>{clearFailed ? "Leave anyway" : "Leave review"}</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>}
      {proposal && proposalContext === finishContext && (!("destination" in proposal) || (reviewedDestination && JSON.stringify(reviewedDestination.destination) === JSON.stringify(proposal.destination))) && (
        <Dialog
          open
          onOpenChange={(open) => {
            if (!open && !disabled) setProposal(null);
          }}
        >
          <DialogContent
            className="extension-dialog capture-confirm-dialog"
            showCloseButton={!disabled}
            finalFocus={() =>
              finishButton.current?.isConnected
                ? finishButton.current
                : heading.current
            }
          >
            <DialogTitle>{"destination" in proposal ? "Add to this original Draft?" : "Create this new Draft?"}</DialogTitle>
            <DialogDescription>
              {"destination" in proposal ? "Add" : "Save"} {proposal.actions.length}{" "}
              {captureUnits(capture.scope.kind, proposal.actions.length)} to a private Draft.
              {!("destination" in proposal) && " You can add a title and summary in the portal."}
              {"destination" in proposal && capture.scope.kind === "demo" && (
                <span className="capture-finish-playback-note">
                  An earlier <strong>Finish</strong> action can end playback before the new Screens. Update its destination in the Demo editor to continue past it.
                </span>
              )}
            </DialogDescription>
            <p>
              <strong>{"destination" in proposal ? reviewedDestination?.review.content.title : proposal.title}</strong>
            </p>
            {"destination" in proposal && reviewedDestination && <div className="capture-scope">
              <span>{capture.scope.kind === "document" ? "Section" : "Chapter"}: {reviewedDestination.review.gap.parent.title}</span>
              <span>{reviewedDestination.review.gap.previous ? `After “${reviewedDestination.review.gap.previous.title ?? reviewedDestination.review.gap.previous.type}”` : "At the start"}</span>
              <span>{reviewedDestination.review.gap.next ? `Before “${reviewedDestination.review.gap.next.title ?? reviewedDestination.review.gap.next.type}”` : "At the end"}</span>
              <p>Existing title, summary and publications stay unchanged.</p>
            </div>}
            {capture.scope.kind === "document" && proposal.actions.some(action => action.annotations?.length) && <p>
              Your marks will appear in the draft. Original screenshots stay unchanged.
            </p>}
            <DialogFooter>
              <IconButton variant="neutral"
                disabled={reviewLocked}
                onClick={() => setProposal(null)} label="Back to review"><CaptureArrowLeftIcon aria-hidden="true" /></IconButton>
              <Button className="whitespace-normal h-auto min-h-11" disabled={reviewLocked}
                onClick={() => {
                  if (disabled || currentContext.current !== finishContext || proposalContext !== finishContext) return;
                  if ("destination" in proposal) {
                    const value = checkedDestination.current;
                    const fresh = value?.context === finishContext && checkedCaptureFinishReview(value.review, currentInputs.current.connection, currentInputs.current.capture);
                    if (!fresh || JSON.stringify(fresh.destination) !== JSON.stringify(proposal.destination)) return;
                  }
                  const reviewed = proposal;
                  setProposal(null);
                  onFinish(reviewed);
                }}>
                <CaptureCheckIcon aria-hidden="true" />
                {"destination" in proposal ? `Add ${proposal.actions.length} reviewed ${captureUnits(capture.scope.kind, proposal.actions.length)}` : "Create draft"}
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      )}
    </section>
  );
}
