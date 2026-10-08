import { useEffect, useRef, useState } from "react";
import type { CaptureFinishDestinationReview, CaptureRedactionOperation } from "@ossie/shared";
import { checkedCaptureFinishReview } from "./capture-review-guards";
import { ArrowUp, ArrowDown, X } from "lucide-react";
import { Button } from "@ossie/ui/components/button";
import { Input } from "@ossie/ui/components/input";
import { Textarea } from "@ossie/ui/components/textarea";
import { Checkbox } from "@ossie/ui/components/checkbox";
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
  CaptureSelection,
  CaptureSnapshot,
} from "./capture-ui-types";

type Reviewed = CaptureSelection & { source: CaptureAction };
export function CaptureReview({
  capture,
  connection,
  disabled,
  retakeDisabled = disabled,
  onFinish,
  onBack,
  onError,
  onState,
}: {
  capture: CaptureSnapshot;
  connection: ConnectionState | null;
  disabled: boolean;
  retakeDisabled?: boolean;
  onFinish: (proposal: CaptureFinishProposal) => void;
  onBack: () => void;
  onError: (message: string) => void;
  onState: (value: CaptureSnapshot) => void;
}) {
  const [items, setItems] = useState<Reviewed[]>([]),
    [removed, setRemoved] = useState<Reviewed[]>([]),
    [selected, setSelected] = useState<string | null>(null),
    [title, setTitle] = useState(""),
    [summary, setSummary] = useState(""),
    [loading, setLoading] = useState(true),
    [error, setError] = useState(""),
    [fields, setFields] = useState<Record<string, string>>({}),
    [preview, setPreview] = useState<{ dataUrl: string; source?: { width: number; height: number }; actionId: string; redactionOperationId?: string; retry: number; request: number; context: string } | null>(null),
    [previewLoading, setPreviewLoading] = useState(false),
    [previewError, setPreviewError] = useState(""),
    [retry, setRetry] = useState(0),
    [previewRetry, setPreviewRetry] = useState(0);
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
    redactionButton = useRef<HTMLButtonElement>(null);
  const onErrorRef = useRef(onError);
  onErrorRef.current = onError;
  const sessionId = capture.session?.id;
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
        setItems(view.items); setRemoved(view.removed); setTitle(view.title); setSummary(view.summary);
        setRetakeComparison(view.unresolved);
        const pendingAction = currentInputs.current.capture.redaction?.pending?.proposal.actionId;
        setSelected(view.items.find(row => row.actionId === pendingAction)?.actionId ?? view.selected);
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
  }, [sessionId, retry, JSON.stringify(capture.retake)]);
  const active = items.find((item) => item.actionId === selected) ?? items[0],
    index = active ? items.indexOf(active) : -1;
  const currentAction = useRef(active?.actionId); currentAction.current = active?.actionId;
  const confirmedRedaction = capture.redaction?.results.find(value => value.captureSessionId === sessionId && value.actionId === active?.actionId && value.sourceAssetId === active?.source.assetId);
  const pendingRedaction = !!capture.redaction?.pending && !!active && capture.redaction.pending.proposal.actionId === active.actionId && capture.redaction.pending.proposal.sourceAssetId === active.source.assetId;
  const redactionOpen = !!active && (pendingRedaction || redactionEdit?.actionId === active.actionId && redactionEdit.context === finishContext);
  useEffect(() => {
    const sequence = ++previewReads.current;
    setPreview(null);
    setLoadedPreview(null);
    setPreviewDimensions(null);
    setPreviewError("");
    if (!active) return;
    setPreviewLoading(true);
    void request<{ dataUrl: string; source?: { width: number; height: number } }>("capturePreview", {
      actionId: active.actionId,
      ...(active.redactionOperationId ? { captureSessionId: sessionId, redactionOperationId: active.redactionOperationId } : {}),
    })
      .then((result) => {
        if (!alive.current || sequence !== previewReads.current) return;
        if (
          !/^data:image\/(webp|png|jpeg);base64,/.test(result.dataUrl) ||
          result.dataUrl.length > 2_000_000
        )
          throw new Error(
            "This screenshot preview could not be safely displayed.",
          );
        setPreview({ dataUrl: result.dataUrl, source: result.source, actionId: active.actionId, redactionOperationId: active.redactionOperationId, retry: previewRetry, request: sequence, context: finishContext });
      })
      .catch((failure) => {
        if (alive.current && sequence === previewReads.current)
          setPreviewError(connectionError(failure));
      })
      .finally(() => {
        if (alive.current && sequence === previewReads.current)
          setPreviewLoading(false);
      });
  }, [active?.actionId, active?.redactionOperationId, previewRetry, finishContext]);
  // Selection can render before its effect clears the previous image. Never pair
  // another event's screenshot (or late image callback) with this event's point.
  const currentPreview = preview?.actionId === active?.actionId && preview?.redactionOperationId === active?.redactionOperationId && preview?.retry === previewRetry && preview?.context === finishContext ? preview : null;
  function closeRedaction() {
    if (disabled || capture.redaction?.pending || currentContext.current !== finishContext) return;
    const actionId = active?.actionId;
    setRedactionEdit(null);
    requestAnimationFrame(() => {
      if (alive.current && currentContext.current === finishContext && currentInputs.current.capture.session?.id === sessionId && actionId === currentAction.current)
        redactionButton.current?.focus();
    });
  }
  function selectRedaction(value: CaptureRedactionOperation) {
    if (redactionDisabled || !active || currentContext.current !== finishContext || capture.redaction?.pending
      || value.captureSessionId !== sessionId || value.actionId !== active.actionId || value.sourceAssetId !== active.source.assetId
      || !capture.redaction?.results.some(row => JSON.stringify(row) === JSON.stringify(value))) return;
    invalidateImageChoice();
    setItems(rows => rows.map(row => row.actionId === active.actionId ? { ...row, redactionOperationId: value.operationId } : row));
    closeRedaction();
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
  function move(delta: number) {
    if (
      reviewLocked ||
      !active ||
      index + delta < 0 ||
      index + delta >= items.length
    )
      return;
    const next = [...items];
    [next[index], next[index + delta]] = [next[index + delta]!, next[index]!];
    setItems(next);
  }
  function remove() {
    if (reviewLocked || !active) return;
    setRemoved((rows) => [...rows, active]);
    const next = items.filter((row) => row.actionId !== active.actionId);
    setItems(next);
    setSelected(next[Math.min(index, next.length - 1)]?.actionId ?? null);
  }
  function finish() {
    if (currentContext.current !== finishContext || reviewLocked || loading || error || (existing && !reviewedDestination)) return;
    const invalid: Record<string, string> = {};
    if (!existing && (!title.trim() || title.trim().length > 255))
      invalid.title = "Enter a title from 1 to 255 characters.";
    if (!existing && summary.trim().length > 2000)
      invalid.summary = "Use no more than 2,000 characters.";
    const bad = items.find(
      (row) =>
        !row.instruction.trim() ||
        row.instruction.trim().length > 1000 ||
        !row.altText.trim() ||
        row.altText.trim().length > 1000,
    );
    if (bad) {
      setSelected(bad.actionId);
      if (!bad.instruction.trim() || bad.instruction.trim().length > 1000)
        invalid.instruction =
          "Enter an instruction from 1 to 1,000 characters.";
      if (!bad.altText.trim() || bad.altText.trim().length > 1000)
        invalid.altText = "Describe this screenshot in 1 to 1,000 characters.";
    }
    if (!items.length)
      invalid.actions = "Include at least one confirmed action.";
    setFields(invalid);
    if (Object.keys(invalid).length) {
      requestAnimationFrame(() =>
        document
          .getElementById(`capture-review-${Object.keys(invalid)[0]}`)
          ?.focus(),
      );
      return;
    }
    setProposalContext(finishContext);
    setProposal({
      ...(existing && reviewedDestination ? { destination: structuredClone(reviewedDestination.destination) } : { title: title.trim(), summary: summary.trim() }),
      actions: items.map(({ actionId, instruction, altText, includeSourceLink, annotations, redactionOperationId, source }) => ({
        actionId,
        instruction: instruction.trim(),
        altText: altText.trim(),
        ...(redactionOperationId ? { redactionOperationId } : {}),
        ...(capture.scope.kind === "document" ? { includeSourceLink: !!source.sourceUrl && includeSourceLink !== false } : {}),
        ...(capture.scope.kind === "document" && annotations !== undefined ? { annotations: structuredClone(annotations) } : {}),
      })),
    });
  }
  if (!loading && !error && (retakeOpen || retakeWaiting || retakeComparison)) {
    const selection = ({ source, ...row }: Reviewed) => row;
    return <CaptureRetake key={`${sessionId}:${retakeComparison?.result.operationId ?? capture.retake?.pending?.operationId ?? 'preflight'}`}
      capture={capture} connection={connection} disabled={retakeDisabled}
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
      <h2 ref={heading} tabIndex={-1}>
        Review captured{" "}
        {capture.scope.kind === "document" ? "Steps" : "Screens"}
      </h2>
      <p>
        Confirm the order, instructions and screenshot descriptions before{" "}
        {existing ? "adding to the original private Draft" : "creating a new private Draft"}.
        Original images are already in the Project Media Library.
      </p>
      {existing && <CaptureFinishDestination key={destinationEpoch} connection={connection} capture={capture} disabled={reviewLocked || proposal !== null} onChecked={acceptDestination}
        onAccessLost={() => onErrorRef.current("Check access to the original capture destination.")} />}
      {loading ? (
        <p role="status">Loading all confirmed actions in pages of 25…</p>
      ) : error ? (
        <div className="extension-status" data-state="error" role="alert">
          {error}
          <Button
            variant="neutral"
            disabled={reviewLocked}
            onClick={() => setRetry((value) => value + 1)}
          >
            Reload review
          </Button>
        </div>
      ) : (
        <>
          {!existing && <><Field
            id="capture-review-title"
            label={`New ${capture.scope.kind === "document" ? "Document" : "Demo"} title`}
            error={fields.title}
          >
            <Input
              id="capture-review-title"
              value={title}
              disabled={reviewLocked}
              maxLength={255}
              aria-invalid={!!fields.title}
              aria-describedby={fieldDescription(
                "capture-review-title",
                undefined,
                fields.title,
              )}
              onChange={(event) => {
                if (reviewLocked) return;
                setTitle(event.target.value);
                setFields((current) => ({ ...current, title: "" }));
              }}
            />
          </Field>
          <Field
            id="capture-review-summary"
            label="Summary (optional)"
            error={fields.summary}
          >
            <Textarea
              id="capture-review-summary"
              value={summary}
              disabled={reviewLocked}
              maxLength={2000}
              aria-invalid={!!fields.summary}
              aria-describedby={fieldDescription(
                "capture-review-summary",
                undefined,
                fields.summary,
              )}
              onChange={(event) => { if (!reviewLocked) setSummary(event.target.value); }}
            />
          </Field>
          </>}
          <div className="capture-review-outline">
            <h3>
              {items.length} selected of{" "}
              {capture.session?.confirmedCount ?? items.length} confirmed
            </h3>
            <VirtualList
              items={items}
              getKey={(row) => row.actionId}
              total={items.length}
              resetKey={`${sessionId}:${items.map((row) => row.actionId).join(",")}`}
              label="Selected capture order"
              renderItem={(row, position) => (
                <Button
                  variant={
                    row.actionId === active?.actionId ? "default" : "neutral"
                  }
                  className="capture-order-choice"
                  disabled={reviewLocked}
                  aria-current={
                    row.actionId === active?.actionId ? "step" : undefined
                  }
                  onClick={() => setSelected(row.actionId)}
                >
                  <span>{position + 1}</span>
                  <span>{row.instruction}</span>
                </Button>
              )}
            />
          </div>
          {active && (
            <div className="capture-reviewed-action">
              <h3>
                {capture.scope.kind === "document" ? "Step" : "Screen"}{" "}
                {index + 1}
              </h3>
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
                    onError={() => {
                      if (currentPreview.request !== previewReads.current) return;
                      setPreview(null);
                      setPreviewError("This screenshot preview could not be displayed.");
                    }}
                  />
                  {loadedPreview === currentPreview.request && active.annotations && <AnnotationOverlay
                    annotations={active.annotations} src={currentPreview.dataUrl} onImageError={() => {
                      if (currentPreview.request !== previewReads.current) return;
                      setPreview(null); setPreviewError("This screenshot preview could not be displayed.");
                    }} />}
                  {loadedPreview === currentPreview.request && (
                    <div className="capture-click-layer" aria-hidden="true">
                      <span className="capture-click-marker" style={{
                        left: `${active.source.click.x * 100}%`,
                        top: `${active.source.click.y * 100}%`,
                      }} />
                    </div>
                  )}
                </div>
              ) : previewLoading ? (
                <p role="status">Loading screenshot preview…</p>
              ) : (
                <div className="extension-status" data-state="error">
                  <p>
                    {previewError || "This screenshot preview is unavailable."}
                  </p>
                  <Button
                    variant="neutral"
                    disabled={reviewLocked}
                    onClick={() => setPreviewRetry((value) => value + 1)}
                  >
                    Retry preview
                  </Button>
                </div>
              )}
              {!redactionOpen && !annotationEdit && <div className="capture-reorder">
                <Button variant="neutral" disabled={reviewLocked || redactionDisabled || (capture.session?.confirmedCount ?? 200) >= 200}
                  onClick={() => { if (!reviewLocked && !redactionDisabled) { setProposal(null); setRetakeOpen(true); } }}>Retake {capture.scope.kind === "document" ? "Step" : "Screen"}</Button>
                <Button ref={redactionButton} variant="neutral" disabled={redactionDisabled || reviewLocked || !!active.redactionOperationId || !currentPreview?.source || !previewDimensions || loadedPreview !== currentPreview?.request}
                  onClick={() => {
                    if (redactionDisabled || reviewLocked || active.redactionOperationId || !currentPreview?.source || !previewDimensions || loadedPreview !== currentPreview.request) return;
                    setRedactionEdit({ actionId: active.actionId, context: finishContext });
                  }}>True Redaction</Button>
                {confirmedRedaction && !active.redactionOperationId && <Button variant="neutral" disabled={redactionDisabled || reviewLocked}
                  onClick={() => { if (!redactionDisabled && !reviewLocked) setRedactionEdit({ actionId: active.actionId, context: finishContext, receipt: structuredClone(confirmedRedaction) }); }}>
                  Review redacted copy
                </Button>}
                {active.redactionOperationId && <Button variant="neutral" disabled={reviewLocked} onClick={() => {
                  if (reviewLocked) return;
                  invalidateImageChoice();
                  setItems(rows => rows.map(row => { if (row.actionId !== active.actionId) return row; const next = { ...row }; delete next.redactionOperationId; return next; }));
                }}>Use original screenshot</Button>}
              </div>}
              {!redactionOpen && <p>{active.redactionOperationId ? "Redacted copy selected. Choose the original before creating another copy." : "Original screenshot selected. Creating a copy does not select it for Finish."}</p>}
              {capture.scope.kind === "document" && !annotationEdit && !redactionOpen && <>
                <Button ref={annotationButton} variant="neutral" disabled={reviewLocked || !currentPreview?.source || !previewDimensions || loadedPreview !== currentPreview?.request}
                  onClick={() => {
                    if (reviewLocked || !currentPreview?.source || !previewDimensions || loadedPreview !== currentPreview.request) return;
                    setAnnotationEdit({ actionId: active.actionId, context: finishContext });
                  }}>Annotate screenshot</Button>
                <p>{active.annotations?.length ?? 0} marks applied to this review.
                  {currentPreview && !currentPreview.source && " Annotation editing requires original image dimensions from the instance."}</p>
              </>}
              <div className="capture-event-metadata">
                <p>Captured action {active.source.sequence} · Confirmed saved</p>
                <p>Captured: <time dateTime={active.source.capturedAt}>
                  {active.source.capturedAt.replace("T", " ").replace("Z", " UTC")}
                </time></p>
                <p>Viewport: {active.source.viewport.width} × {active.source.viewport.height} px</p>
                <p>Click: {(active.source.click.x * 100).toFixed(1)}% across, {(active.source.click.y * 100).toFixed(1)}% down</p>
              </div>
              <div className="capture-reorder">
                <Button
                  variant="neutral"
                  disabled={reviewLocked || index === 0}
                  aria-label="Move selected action earlier"
                  onClick={() => move(-1)}
                >
                  <ArrowUp aria-hidden="true" />
                  Earlier
                </Button>
                <Button
                  variant="neutral"
                  disabled={reviewLocked || index === items.length - 1}
                  aria-label="Move selected action later"
                  onClick={() => move(1)}
                >
                  <ArrowDown aria-hidden="true" />
                  Later
                </Button>
                <Button variant="neutral" disabled={reviewLocked} onClick={remove}>
                  <X aria-hidden="true" />
                  Exclude
                </Button>
              </div>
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
              <Field
                id="capture-review-altText"
                label="Screenshot description"
                help="Describe the meaningful screenshot content for people who cannot see it."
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
                    "Describe the meaningful screenshot content for people who cannot see it.",
                    fields.altText,
                  )}
                  onChange={(event) => edit("altText", event.target.value)}
                />
              </Field>
              <p className="capture-source">
                Captured page: {active.source.pageTitle}
                {active.source.sourceUrl && <> · {active.source.sourceUrl}</>}
              </p>
              {capture.scope.kind === "document" && (
                <>
                  <label className="capture-source-choice">
                    <Checkbox
                      checked={!!active.source.sourceUrl && active.includeSourceLink !== false}
                      disabled={reviewLocked || !active.source.sourceUrl}
                      aria-describedby="capture-source-help"
                      onCheckedChange={(checked) => {
                        if (reviewLocked || !active.source.sourceUrl) return;
                        setItems((rows) => rows.map((row) => row.actionId === active.actionId
                          ? { ...row, includeSourceLink: checked === true } : row));
                      }}
                    />
                    Include source link
                  </label>
                  <p id="capture-source-help" className="field-help">
                    {active.source.sourceUrl
                      ? "Include this captured page link in the Document Step. The saved capture keeps its original URL."
                      : "No source link is available for this captured action."}
                  </p>
                </>
              )}
            </div>
          )}
          {removed.length > 0 && (
            <div className="extension-status">
              <p>
                {removed.length} action{removed.length === 1 ? "" : "s"}{" "}
                excluded from this Draft. Their confirmed Media Assets remain in
                the Library.
              </p>
              <Button
                variant="neutral"
                disabled={reviewLocked}
                onClick={() => {
                  if (reviewLocked) return;
                  setItems((rows) => [...rows, ...removed]);
                  setRemoved([]);
                }}
              >
                Include excluded actions at end
              </Button>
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
          <p>
            True Redaction creates a separate image; the original stays stored. Retake is not available here. Existing publications stay unchanged.
          </p>
        </>
      )}
      {!annotationEdit && <div className="capture-review-footer">
        <Button variant="neutral" disabled={reviewLocked} onClick={onBack}>
          Back to capture
        </Button>
        <Button
          ref={finishButton}
          disabled={reviewLocked || loading || !!error || !items.length || (existing && !reviewedDestination)}
          onClick={finish}
        >
          {existing ? `Add ${items.length} ${capture.scope.kind === "document" ? "Steps" : "Screens"}` : "Finish new Draft"}
        </Button>
      </div>}
      {proposal && proposalContext === finishContext && (!("destination" in proposal) || (reviewedDestination && JSON.stringify(reviewedDestination.destination) === JSON.stringify(proposal.destination))) && (
        <Dialog
          open
          onOpenChange={(open) => {
            if (!open && !disabled) setProposal(null);
          }}
        >
          <DialogContent
            className="extension-dialog"
            showCloseButton={!disabled}
            finalFocus={() =>
              finishButton.current?.isConnected
                ? finishButton.current
                : heading.current
            }
          >
            <DialogTitle>{"destination" in proposal ? "Add to this original Draft?" : "Create this new Draft?"}</DialogTitle>
            <DialogDescription>
              Confirm that you have reviewed the order, instructions and
              screenshot descriptions for all {proposal.actions.length} selected
              actions. {"destination" in proposal ? "This adds them to the original private" : "This creates a private"}{" "}
              {capture.scope.kind === "document" ? "Document" : "Demo"} Draft.
              No publication or public Link is created.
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
            {capture.scope.kind === "document" && <p>
              Source links included for {proposal.actions.filter(action => action.includeSourceLink === true).length} of {proposal.actions.length} Steps.
            </p>}
            {capture.scope.kind === "document" && <p>
              {proposal.actions.reduce((count, action) => count + (action.annotations?.length ?? 0), 0)} reviewed screenshot marks included.
              Original Project images stay unchanged.
            </p>}
            <DialogFooter>
              <Button
                variant="neutral"
                disabled={reviewLocked}
                onClick={() => setProposal(null)}
              >
                Back to review
              </Button>
              <Button
                disabled={reviewLocked}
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
                }}
              >
                {"destination" in proposal ? `Add ${proposal.actions.length} reviewed ${capture.scope.kind === "document" ? "Steps" : "Screens"}` : "Create reviewed Draft"}
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      )}
    </section>
  );
}
