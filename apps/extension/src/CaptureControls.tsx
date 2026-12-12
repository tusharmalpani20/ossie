import { hasReviewEdits, reviewIdentity, watchReviewEdits } from "./review-session";
import { Button } from "@ossie/ui/components/button";
import { IconButton } from "@ossie/ui/components/icon-button";
import { ArrowLeft as CaptureArrowLeftIcon, Check as CaptureCheckIcon, Eye as CapturePreviewIcon, FilePenLine, RefreshCw as CaptureRefreshCwIcon, LogOut as CaptureLogOutIcon, Plus as CapturePlusIcon, Pause as CapturePauseIcon, Play as CapturePlayIcon, SquareArrowRightEnter, Trash2 as CaptureTrash2Icon } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { validateCaptureDestination, type CaptureDestination } from "@ossie/shared";
import { captureReviewCurrent } from "./capture-review-guards";
import { captureStartBinding } from "./capture-start-binding";
import {
  Dialog,
  DialogContent,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from "@ossie/ui/components/dialog";
import { request } from "./runtime-client";
import { connectionError, type ConnectionState } from "./extension-types";
import { CaptureStart } from "./CaptureStart";
import { CaptureRetake } from "./CaptureRetake";
import { CaptureReview } from "./CaptureReview";
import { RadioGroup, RadioGroupItem } from "@ossie/ui/components/radio-group";
import { CaptureEditorDestination } from "./CaptureEditorDestination";
import { CaptureExistingDestinationChooser } from "./CaptureExistingDestinationChooser";
import type {
  CaptureKind,
  CaptureState,
  CaptureFinishProposal,
} from "./capture-ui-types";
import "./capture.css";
import { useCaptureToolbarClearance } from './use-capture-toolbar-clearance';

function RecordingTimer({ elapsedMs, running }: { elapsedMs: number; running: boolean }) {
  const [elapsed, setElapsed] = useState(elapsedMs);
  useEffect(() => {
    setElapsed(elapsedMs);
    if (!running) return;
    const start = performance.now() - elapsedMs;
    const timer = window.setInterval(() => setElapsed(performance.now() - start), 500);
    return () => window.clearInterval(timer);
  }, [elapsedMs, running]);
  const seconds = Math.floor(elapsed / 1000);
  return <span className="capture-timer" role="timer" aria-label="Recording time">
    {String(Math.floor(seconds / 60)).padStart(2, "0")}:{String(seconds % 60).padStart(2, "0")}
  </span>;
}

export function CaptureControls({
  connection,
  connectionDisabled,
  onBlocked,
  onHasRecord,
  onHasSavedReceipt,
  onReviewDirtyChange,
  startBlocked = false,
  onBusy,
  onRefreshConnection,
}: {
  connection: ConnectionState | null;
  connectionDisabled: boolean;
  startBlocked?: boolean;
  onBusy?: (busy: boolean) => void;
  onBlocked: (blocked: boolean) => void;
  onHasRecord: (hasRecord: boolean) => void;
  onReviewDirtyChange?: (dirty: boolean) => void;
  onHasSavedReceipt?: (hasReceipt: boolean) => void;
  onRefreshConnection: () => void;
}) {
  const [capture, setCapture] = useState<CaptureState>(null),
    [loading, setLoading] = useState(true),
    [busy, setBusy] = useState(false),
    [error, setError] = useState(""),
    [readError, setReadError] = useState(""),
    [review, setReview] = useState(false),
    [dialog, setDialog] = useState<"document" | "demo" | "discard" | null>(
      null,
    ),
    [pausing, setPausing] = useState(false),
    [uncertain, setUncertain] = useState(false);
  useEffect(() => { onBusy?.(loading || busy || pausing); }, [loading, busy, pausing, onBusy]);
  const [, expireConnection] = useState(0);
  useEffect(() => {
    const expiry = Date.parse(connection?.sessionExpiresAt ?? '');
    if (!Number.isFinite(expiry) || expiry <= Date.now()) return;
    let timer: number;
    function checkExpiry() {
      const remaining = expiry - Date.now();
      if (remaining <= 0) expireConnection(value => value + 1);
      else timer = window.setTimeout(checkExpiry, Math.min(2147483647, remaining + 1));
    }
    checkExpiry();
    return () => window.clearTimeout(timer);
  }, [connection?.sessionExpiresAt]);
  const [destinationMode, setDestinationMode] = useState<"new" | "existing" | "editor">("new");
  const [startBinding, setStartBinding] = useState("");
  const [checkedStart, setCheckedStart] = useState<{ context: string; kind: CaptureKind; destination: Extract<CaptureDestination, { type: "existing" }> } | null>(null);
  const checkedStartNow = useRef(checkedStart); checkedStartNow.current = checkedStart;
  const connectionNow = useRef(connection); connectionNow.current = connection;
  const startContext = JSON.stringify(connection);
  const startGuard = useRef({ binding: "", context: "", mode: "new" as "new" | "existing" | "editor", dialog: null as typeof dialog, ready: false, expiresAt: 0 });
  const alive = useRef(false),
    epoch = useRef(0),
    reads = useRef(0),
    locked = useRef(false),
    current = useRef(capture),
    pauseLocked = useRef(false),
    heading = useRef<HTMLHeadingElement>(null),
    trigger = useRef<HTMLButtonElement | null>(null),
    toolbar = useRef<HTMLDivElement>(null);
  const callbacks = useRef({ onBlocked, onHasRecord, onRefreshConnection });
  callbacks.current = { onBlocked, onHasRecord, onRefreshConnection };
  const focusCaptureHeading = useRef(false);
  const startButton = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    const target = heading.current ?? startButton.current;
    if (focusCaptureHeading.current && !busy && !pausing && target &&
      !(target instanceof HTMLButtonElement && target.disabled)) {
      focusCaptureHeading.current = false;
      target.focus();
    }
  }, [capture, busy, pausing, review, startBlocked, connectionDisabled]);
  current.current = capture;
  // A sign-out can render before the upload status arrives from the worker.
  const snapshotActor = useRef<string | undefined>(undefined);
  function accept(value: CaptureState) {
    // Keep the actor from the render that issued the request, even if the reply is late.
    snapshotActor.current = connection?.user?.id;
    if (!alive.current) return;
    const previous = current.current;
    current.current = value;
    setCapture(value);
    setReadError("");
    setUncertain(false);
    callbacks.current.onHasRecord(!!value);
    callbacks.current.onBlocked(!!value && value.status !== "saved");
    // The other surface may resume or replace the capture between polls.
    // Keep an open Discard dialog stable while the same session records.
    const replaced = previous?.session?.id !== value?.session?.id;
    if (replaced || value?.status === "saved" || (!value && previous)) {
      setReview(false);
      setDialog(null);
    }
    if (value?.status === "recording" || value?.retake?.pending ||
        (value?.status === "paused" && previous?.status === "reviewing")) {
      setReview(false);
    } else if (
      (value?.status === "reviewing" && (previous?.status !== "reviewing" || replaced)) ||
      !!value?.retake?.results.some(row => row.choice === null)
    ) {
      setReview(true);
    }
  }
  async function refresh(background = false) {
    if (background && locked.current) return;
    const sequence = ++reads.current,
      version = epoch.current;
    try {
      const value = await request<CaptureState>("captureState");
      if (
        alive.current &&
        sequence === reads.current &&
        version === epoch.current
      )
        accept(value);
    } catch (failure) {
      if (
        alive.current &&
        sequence === reads.current &&
        version === epoch.current
      ) {
        setReadError(connectionError(failure));
        callbacks.current.onBlocked(true);
      }
    } finally {
      if (
        alive.current &&
        sequence === reads.current &&
        version === epoch.current
      )
        setLoading(false);
    }
  }
  const refresher = useRef(refresh);
  refresher.current = refresh;
  useEffect(() => {
    alive.current = true;
    void refresher.current();
    const tick = () => void refresher.current(true);
    window.addEventListener("focus", tick);
    const timer = setInterval(tick, 2000);
    return () => {
      alive.current = false;
      epoch.current++;
      reads.current++;
      window.removeEventListener("focus", tick);
      clearInterval(timer);
    };
  }, []);
  // A disconnected actor must never retain a fetched review image or edited proposal.
  useEffect(() => {
    if (
      capture &&
      (!connection?.user ||
        connection.user.id !== capture.scope.actorId ||
        connection.instance?.id !== capture.scope.instanceId ||
        connection.instance?.origin !== capture.scope.origin)
    ) {
      setReview(false);
      setDialog(null);
    }
  }, [
    connection?.user?.id,
    connection?.instance?.id,
    connection?.instance?.origin,
    capture?.scope.actorId,
  ]);
  async function act(action: string, args: Record<string, unknown> = {}) {
    if (action === "captureStart") {
      const guard = startGuard.current;
      if (!guard.ready || guard.expiresAt <= Date.now() || guard.binding !== guard.context || (guard.dialog !== "document" && guard.dialog !== "demo") || args.kind !== guard.dialog) return;
      if (guard.mode !== "new") {
        const checked = checkedStartNow.current;
        if (!checked || checked.context !== guard.context || checked.kind !== guard.dialog ||
          JSON.stringify(args.destination) !== JSON.stringify(checked.destination)) return;
      } else if (Object.hasOwn(args, "destination")) return;
      const reviewedScope = captureStartBinding(connectionNow.current);
      if (!reviewedScope) return;
      args = { ...args, reviewedScope };
    }
    if (["captureReview", "captureResume", "captureContinueOnTab"].includes(action) &&
      (current.current?.status === "finalizing" || current.current?.finishUnknown)) return;
    if (locked.current) return;
    locked.current = true;
    const version = ++epoch.current;
    reads.current++;
    setBusy(true);
    setError("");
    if (action === "captureStart") callbacks.current.onBlocked(true);
    try {
      const value = await request<CaptureState>(action, args);
      if (!alive.current || version !== epoch.current) return;
      if (["captureStart", "captureResume", "captureContinueOnTab", "captureFinish", "captureCheckFinish", "captureClearSaved", "captureDiscard"].includes(action))
        focusCaptureHeading.current = true;
      accept(value);
      if (action === "captureReview") setReview(true);
      if (action === "captureStart") {
        setDialog(null);
      }
    } catch (failure) {
      if (!alive.current || version !== epoch.current) return;
      setError(connectionError(failure));
      try {
        const value = await request<CaptureState>("captureState");
        if (alive.current && version === epoch.current) accept(value);
      } catch {
        if (alive.current && version === epoch.current) {
          setUncertain(true);
          callbacks.current.onBlocked(true);
        }
      }
      callbacks.current.onRefreshConnection();
    } finally {
      if (alive.current && version === epoch.current) {
        locked.current = false;
        setBusy(false);
        setLoading(false);
      }
    }
  }
  async function pause() {
    // Pause intentionally bypasses the foreground mutation lock: the controller stops
    // accepting clicks immediately even while an upload or status request is slow.
    if (pauseLocked.current || current.current?.status !== "recording") return;
    pauseLocked.current = true;
    setPausing(true);
    try {
      const value = await request<CaptureState>("capturePause");
      if (alive.current) {
        focusCaptureHeading.current = true;
        accept(value);
      }
    } catch (failure) {
      if (alive.current) {
        setError(connectionError(failure));
        void refresher.current();
      }
    } finally {
      pauseLocked.current = false;
      if (alive.current) setPausing(false);
    }
  }
  function finish(proposal: CaptureFinishProposal) {
    const capture = current.current;
    if (!capture || !captureReviewCurrent(connectionNow.current, capture)) {
      setError("Check the original capture and connection before saving.");
      return;
    }
    let destinationMatches = false;
    try {
      // Chromium storage can reorder object keys. The shared validator copies
      // both placements in canonical order before comparing the original gap.
      const original = capture.scope.destination && validateCaptureDestination(capture.scope.destination);
      const reviewed = "destination" in proposal ? validateCaptureDestination(proposal.destination) : null;
      destinationMatches = original?.type === "existing"
        ? reviewed?.type === "existing" && reviewed.kind === original.kind && reviewed.contentId === original.contentId
          && JSON.stringify(reviewed.placement) === JSON.stringify(original.placement)
        : reviewed === null;
    } catch { /* Invalid destinations require a fresh review. */ }
    if (!destinationMatches) {
      setError("Check the original destination and review the position before saving.");
      return;
    }
    void act("captureFinish", proposal);
  }
  async function signOutDifferentAccount() {
    if (
      locked.current ||
      !connection?.user ||
      connection.user.id === current.current?.scope.actorId
    )
      return;
    locked.current = true;
    const version = ++epoch.current;
    reads.current++;
    setBusy(true);
    setError("");
    try {
      // This ends only the mismatched account session; the original capture stays bound.
      await request<ConnectionState>("signout");
      if (!alive.current || version !== epoch.current) return;
      callbacks.current.onRefreshConnection();
      const value = await request<CaptureState>("captureState");
      if (alive.current && version === epoch.current) accept(value);
    } catch (failure) {
      if (alive.current && version === epoch.current) {
        setError(connectionError(failure));
        callbacks.current.onRefreshConnection();
      }
    } finally {
      if (alive.current && version === epoch.current) {
        locked.current = false;
        setBusy(false);
      }
    }
  }
  const actorMatches =
    !!capture &&
    connection?.user?.id === capture.scope.actorId &&
    connection.instance?.id === capture.scope.instanceId &&
    connection.instance?.origin === capture.scope.origin &&
    !!connection.sessionExpiresAt && Date.parse(connection.sessionExpiresAt) > Date.now() &&
    !connection.pendingSignIn && !connection.exchangeUnknown && !connection.signoutUnknown;
  // A restarted worker can return paused even if the popup closed mid-review.
  const recoverable = actorMatches && capture.session && (capture.status === "paused" || capture.status === "reviewing") &&
    !capture.pending && !capture.retake?.pending && !capture.finishUnknown ? reviewIdentity(capture) : null;
  useEffect(() => {
    if (!recoverable) return;
    let active = true;
    void hasReviewEdits(recoverable).then(found => {
      if (active && found && !locked.current) setReview(true);
    }).catch(() => {});
    return () => { active = false; };
  }, [recoverable]);
  const hiddenSavedReceipt = capture?.status === "saved" && !actorMatches;
  const visibleSavedReceipt = capture?.status === "saved" && actorMatches;
  const canPreviewSavedDemo = visibleSavedReceipt && capture.saved?.kind === "demo" && capture.scope.destination?.type === "existing"
    && capture.scope.destination.contentId === capture.saved.id;
  function openSavedDraft(preview = false) {
    if (!capture?.saved || !visibleSavedReceipt || (preview && !canPreviewSavedDemo)) return;
    const url = new URL(`/projects/${encodeURIComponent(capture.scope.projectId)}`, capture.scope.origin);
    url.search = new URLSearchParams({
      view: capture.saved.kind === "demo" ? "demos" : "documents",
      contentId: capture.saved.id,
      contentEdit: "1",
      ...(preview ? { demoPreview: "1" } : {}),
    }).toString();
    window.open(url.href, "_blank", "noopener,noreferrer");
  }
  useEffect(() => {
    onHasSavedReceipt?.(visibleSavedReceipt);
    if (hiddenSavedReceipt) setError("");
  }, [hiddenSavedReceipt, onHasSavedReceipt, visibleSavedReceipt]);
  const toolbarInReview = review && actorMatches && !capture?.finishUnknown && capture?.status !== "finalizing";
  useCaptureToolbarClearance(toolbar, !!capture && capture.status !== 'saved' && !toolbarInReview);
  const unresolved = !!capture && capture.status !== "saved",
    kind = capture?.scope.kind === "demo" ? "Demo" : "Document";
  const capturePaused = capture?.status === "paused" || capture?.status === "reviewing";
  const canResume = capture?.canResume !== false && capture?.activeOriginalTab !== false;
  const canContinue = !review && actorMatches && !!capture?.session && capture.canContinueOnTab === true &&
    (capturePaused || capture.status === "interrupted") && (capture.activeOriginalTab !== true || capture.status === "interrupted");
  const showPendingRetake = !review && actorMatches && !!capture?.retake?.pending;
  const needsCaptureCheck = actorMatches && !showPendingRetake && unresolved && !capture.finishUnknown && capture.status !== "finalizing" &&
    (!capture.redaction?.pending || toolbarInReview) && (capture.pending || (capture.status === "interrupted" && !canContinue) || uncertain);
  const finalFocus = () =>
    trigger.current?.isConnected && !trigger.current.disabled
      ? trigger.current
      : heading.current;
  const canStart =
    !capture &&
    !startBlocked &&
    !connectionDisabled &&
    !!captureStartBinding(connection);
  const reviewDisabled =
    busy ||
    !!capture?.pending ||
    !!capture?.finishUnknown ||
    capture?.status === "finalizing" ||
    !!readError ||
    uncertain;
  const startDialogCurrent = dialog === "discard" || (startBinding === startContext && canStart);
  startGuard.current = { binding: startBinding, context: startContext, mode: destinationMode, dialog, ready: canStart && !busy && !readError && !uncertain && !loading, expiresAt: Date.parse(connection?.sessionExpiresAt ?? "") || 0 };
  const discardBlocked = capture?.finishUnknown || capture?.status === "finalizing" || capture?.retakeUploading ||
    (capture?.retake?.pending && snapshotActor.current !== connection?.user?.id);
  function confirmDiscard(button: HTMLButtonElement) {
    if (locked.current || discardBlocked) return;
    trigger.current = button;
    setDialog("discard");
  }
  function openCaptureDialog(kind: CaptureKind) {
    checkedStartNow.current = null; setCheckedStart(null);
    setDestinationMode("new"); setStartBinding(startContext); setDialog(kind);
  }
  // Fresh capture snapshots arrive on focus and every two seconds. A second
  // view must not offer Resume, Discard or Finish over an active editor.
  const sessionId = capture?.session?.id;
  // A popup can edit and close between polls. Recheck ownership in this
  // parent before mounting a fresh review so two views cannot claim the edit.
  const [editRevision, setEditRevision] = useState(0);
  const reviewKey = actorMatches && sessionId && (capturePaused || review) ? reviewIdentity(capture) : null;
  useEffect(() => {
    if (!reviewKey || !sessionId) return;
    return watchReviewEdits(reviewKey, () => {
      if (document.documentElement.dataset.editingCapture === sessionId || locked.current) return;
      setEditRevision(value => value + 1);
      setDialog(null);
      setReview(true);
    });
  }, [reviewKey, sessionId]);
  if (actorMatches && sessionId && capture.status !== "saved" &&
      typeof chrome !== "undefined" && chrome.extension?.getViews?.().some(view =>
        view !== window && !view.closed && view.document.documentElement?.dataset.editingCapture === sessionId
      )) {
    return <p className="extension-status" role="status">You have unsaved edits in another Ossie window. Finish your review there.</p>;
  }
  if (loading && !capture)
    return (
      <div className="extension-status" role="status">
        Checking capture…
      </div>
    );
  return (
    <section className="capture-controls">
      {readError && (
        <div className="extension-status" data-state="error" role="alert">
          <p>{readError}</p>
          <p>Check capture status to unlock connection and destination changes.</p>
          <IconButton disabled={busy} onClick={() => void refresh()} label="Check capture status"><CaptureRefreshCwIcon aria-hidden="true" /></IconButton>
        </div>
      )}
      {error && (
        <div className="extension-status" data-state="error" role="alert">
          {error}
        </div>
      )}
      {hiddenSavedReceipt ? (
        connection?.user && !connectionDisabled && (
          <div className="capture-start">
            <h2>Capture</h2>
            <div className="capture-start-actions">
              <IconButton disabled={busy || !!readError || uncertain} onClick={() => void act("captureClearSaved")} label="New capture">
                <CapturePlusIcon aria-hidden="true" />
              </IconButton>
            </div>
          </div>
        )
      ) : !capture ? (
        <>
          {canStart ? (
            <CaptureStart disabled={busy || !!readError || uncertain} startRef={startButton}
              onStart={(format, button) => {
                trigger.current = button;
                openCaptureDialog(format);
              }} />
          ) : connection?.project && !startBlocked ? (
            <div className="extension-status">
              <strong>Capture is unavailable</strong>
              <p>Check your connection and Project access.</p>
            </div>
          ) : null}
        </>
      ) : (
        <>
          <div className={review ? "sr-only" : "capture-heading"} data-status={capture.status}>
            <h1 ref={heading} tabIndex={-1}>
              {capture.status === "saved"
                ? "Capture saved"
                : capture.finishUnknown
                  ? "Check if your draft was saved"
                  : capture.status === "recording"
                    ? "Recording this tab"
                    : capture.status === "finalizing"
                      ? "Saving your draft"
                      : capture.status === "interrupted"
                        ? "Capture interrupted"
                        : capture.status === "starting"
                          ? "Starting capture"
                          : "Capture paused"}
            </h1>
            {actorMatches && capture.progress && (capture.status === "recording" || capturePaused) &&
              <RecordingTimer elapsedMs={capture.progress.elapsedMs} running={capture.status === "recording"} />}
          </div>
          {actorMatches ? (
            <div className="capture-recording-target">
              <strong>{capture.scope.projectName} · {kind}</strong>
              <span>{capture.scope.organizationName} · {capture.scope.instanceLabel}</span>
            </div>
          ) : (
            <div className="extension-status">
              <strong>
                Sign in to the original instance to recover this capture
              </strong>

              {connection?.user &&
                connection.user.id !== capture.scope.actorId && (
                  <IconButton variant="neutral"
                    disabled={busy}
                    onClick={() => void signOutDifferentAccount()} label="Sign out this account"><CaptureLogOutIcon aria-hidden="true" /></IconButton>
                )}
            </div>
          )}
          {capture.status !== "saved" && (actorMatches || capture.pending) && <div className={review ? "sr-only" : "capture-counts"} role="status">
            {actorMatches && (
              <strong>
                {capture.session?.confirmedCount ?? 0} confirmed action
                {capture.session?.confirmedCount === 1 ? "" : "s"}
              </strong>
            )}
            {capture.pending && <span>One action awaiting confirmation.</span>}
            {actorMatches && capture.status === "recording" && capture.notice && <span className="capture-progress-notice">{capture.notice}</span>}
          </div>}
          {actorMatches && capture.error && !showPendingRetake && !needsCaptureCheck && !capture.redaction?.pending && (
            <div className="extension-status" data-state="error" role="alert">
              {capture.error}
            </div>
          )}
          {capture.status === "saved" && capture.saved ? (
            <div className="capture-saved">
              <h2>{capture.saved.title}</h2>
              <p>Private {kind} draft · Screenshots in Media Library</p>
              <div className="extension-actions extension-icon-actions">
                {canPreviewSavedDemo && <IconButton label="Preview saved Demo" disabled={busy || connectionDisabled}
                  onClick={() => openSavedDraft(true)}><CapturePreviewIcon aria-hidden="true" /></IconButton>}
                <Button disabled={busy || connectionDisabled} onClick={() => openSavedDraft()} aria-label={`Edit ${kind}`}>
                  <FilePenLine aria-hidden="true" /> Edit {kind}
                </Button>
                <IconButton variant="neutral"
                  disabled={busy}
                  onClick={() => void act("captureClearSaved")} label="New capture"><CapturePlusIcon aria-hidden="true" /></IconButton>
              </div>
            </div>
          ) : (
            <>
              {capture.finishUnknown ? (
                <div className="extension-status">
                  <p>
                    Check before trying again to avoid saving twice.
                  </p>
                  <IconButton disabled={busy}
                    onClick={() => void act("captureCheckFinish")} label={busy ? "Checking…" : "Check Finish status"}><CaptureRefreshCwIcon aria-hidden="true" /></IconButton>
                </div>
              ) : capture.status === "finalizing" ? (
                <p role="status">
                  This may take a moment.
                </p>
              ) : capture.redaction?.pending && !toolbarInReview ? (
                <div className="extension-status">
                  <p>Check whether your redacted copy was saved.</p>
                  <IconButton disabled={busy || !actorMatches} onClick={() => void act("captureCheckRedaction", { captureSessionId: capture.session?.id })} label={busy ? "Checking…" : "Check redaction status"}><CaptureRefreshCwIcon aria-hidden="true" /></IconButton>
                </div>
              ) : needsCaptureCheck ? (
                <div className="extension-status" data-state={capture.error ? "error" : undefined}>
                  {capture.error && <p role="alert">{capture.error}</p>}
                  <p>{capture.pending ? "Check whether the pending action was saved." : "Check the capture status to continue."}</p>
                  <IconButton disabled={busy || !actorMatches}
                    onClick={() => void act("captureCheck")} label={busy ? "Checking…" : "Check capture status"}><CaptureRefreshCwIcon aria-hidden="true" /></IconButton>
                </div>
              ) : !canResume && !canContinue && !review && actorMatches && capturePaused && !capture.retake?.pending ? (
                <p role="status">
                  Recording can’t resume. {capture.session?.confirmedCount && capture.session.state !== "expired"
                    ? "Review and save the confirmed actions."
                    : "Discard this capture to start a new one."}
                </p>
              ) : null}
              {showPendingRetake && <CaptureRetake
                onDiscard={confirmDiscard}
                capture={capture} connection={connection} disabled={busy || !!readError}
                onError={() => callbacks.current.onRefreshConnection()}
                onState={value => {
                  if (!alive.current || locked.current || !current.current || value.session?.id !== current.current.session?.id || JSON.stringify(value.scope) !== JSON.stringify(current.current.scope)) return;
                  reads.current++; accept(value); if (!value.retake?.pending) setReview(true);
                }} />}
              {review && actorMatches && (
                <div
                  hidden={
                    capture.finishUnknown || capture.status === "finalizing"
                  }
                >
                  <CaptureReview
                    key={`${capture.session?.id}:${capture.session?.confirmedCount}:${editRevision}`}
                    capture={capture}
                    connection={connection}
                    disabled={reviewDisabled}
                    retakeDisabled={busy || !!readError}
                    onDiscard={confirmDiscard}
                    onDirtyChange={onReviewDirtyChange}
                    onFinish={finish}
                    onBack={() => {
                      focusCaptureHeading.current = true;
                      setReview(false);
                    }}
                    onCheckRedaction={() => void act("captureCheckRedaction", { captureSessionId: capture.session?.id })}
                    onError={() => callbacks.current.onRefreshConnection()}
                    onState={value => {
                      if (!alive.current || locked.current || !current.current || value.session?.id !== current.current.session?.id || JSON.stringify(value.scope) !== JSON.stringify(current.current.scope)) return;
                      reads.current++; accept(value);
                    }}
                  />
                </div>
              )}
              {!toolbarInReview && (!capture.retake?.pending || (!actorMatches && !discardBlocked)) && capture.status !== "finalizing" && <div
                ref={toolbar}
                className="capture-toolbar"
                data-review={toolbarInReview}
              >
                {!capture.finishUnknown && <IconButton className="capture-discard-action" variant="neutral"
                  disabled={busy}
                  onClick={(event) => confirmDiscard(event.currentTarget)} label="Discard capture"><CaptureTrash2Icon aria-hidden="true" /></IconButton>}
                {!capture.retake?.pending && capture.status === "recording" && <IconButton variant="neutral"
                  disabled={pausing}
                  onClick={() => void pause()} label={pausing ? "Pausing…" : "Pause capture"}><CapturePauseIcon aria-hidden="true" /></IconButton>}
                {!review && canResume && capturePaused && actorMatches && !reviewDisabled && !capture.redaction?.pending && !capture.retake?.results.some(row => row.choice === null) && (
                  <IconButton variant="neutral"
                    disabled={
                      busy ||
                      capture.pending ||
                      !!capture.redaction?.pending ||
                      !!capture.retake?.pending ||
                      !!capture.retake?.results.some(row => row.choice === null) ||
                      capture.finishUnknown ||
                      capture.session?.state === "expired" ||
                      !actorMatches ||
                      !!readError
                    }
                    onClick={() => void act("captureResume")} label="Resume capture"><CapturePlayIcon aria-hidden="true" /></IconButton>
                )}
                {canContinue && capture.session && <IconButton label="Continue on this tab" variant="neutral" disabled={busy || !!readError || connectionDisabled || uncertain}
                  onClick={() => void act("captureContinueOnTab", { captureSessionId: capture.session!.id })}>
                  <SquareArrowRightEnter aria-hidden="true" />
                </IconButton>}
                {!review && actorMatches && !reviewDisabled && !capture.redaction?.pending && !capture.pending &&
                  (capture.status !== "interrupted" || canContinue) && (canResume || !!capture.session?.confirmedCount) && (
                  <Button className="capture-finish-button" aria-label="Finish & review" disabled={
                      !!capture.retake?.results.some(row => row.choice === null) ||
                      !capture.session?.confirmedCount || capture.session.state === "expired"
                    } onClick={() => void act("captureReview")}><CaptureCheckIcon aria-hidden="true" /> Finish</Button>
                )}
              </div>}
              {!review && actorMatches && !connectionDisabled && !readError &&
                (capture.status === "recording" || capturePaused) && !!capture.progress?.latest.length &&
                <ol className="capture-latest" aria-label="Latest confirmed actions">
                  {capture.progress.latest.map(item =>
                    <li key={item.sequence}><span>{item.sequence}</span>{item.instruction}</li>)}
                </ol>}
              {!review && actorMatches && canResume && !showPendingRetake && !capture.finishUnknown && (capture.status === "paused" || capture.status === "recording") && <details className="capture-shortcut-details"><summary>Keyboard shortcut</summary>
              {capture.shortcut && (
                <p className="capture-shortcut">
                  Pause or resume with {capture.shortcut}.
                </p>
              )}
              {!capture.shortcut && (
                <p className="capture-shortcut">
                  Set the Pause/Resume shortcut in your browser's extension
                  shortcuts.
                </p>
              )}</details>}
            </>
          )}
        </>
      )}
      {dialog && startDialogCurrent && (
        <Dialog
          open
          onOpenChange={(open) => {
            if (!open && !busy && !uncertain) setDialog(null);
          }}
        >
          <DialogContent
            className={`extension-dialog capture-confirm-dialog${dialog !== "discard" ? " capture-destination-dialog" : ""}`}
            showCloseButton={!busy && !uncertain}
            finalFocus={finalFocus}
            initialFocus={dialog === "discard" ? undefined : () => document.querySelector<HTMLElement>("[data-slot='dialog-title']")}
          >
            <DialogTitle tabIndex={-1}>
              {dialog === "discard"
                ? "Discard this capture?"
                : "Before you capture"}
            </DialogTitle>
            <div className={dialog !== "discard" ? "capture-destination-dialog-body" : undefined}>
            <DialogDescription>
              {dialog === "discard"
                ? "All captured steps and screens will be discarded. Uploaded screenshots stay in the Project Library."
                : "Clicks and screenshots upload as you record. Pause before opening sensitive information."}
            </DialogDescription>
            {dialog === "discard" ? (
              <div className="capture-scope">
                <strong>{actorMatches ? capture?.scope.instanceLabel : "Original capture"}</strong>
                <span>{actorMatches
                  ? `${capture?.scope.organizationName} / ${capture?.scope.projectName}`
                  : "Original destination required"}</span>
              </div>
            ) : (
              <div className="capture-start-target">
                <strong>{connection?.project?.name}</strong>
                <span>{connection?.organization?.name} · {connection?.instance?.label}</span>
              </div>
            )}
            {dialog === "discard" && capture?.pending && <p>One unconfirmed action will be discarded.</p>}
            {(dialog === "document" || dialog === "demo") && <>
              <fieldset className="capture-destination-mode" disabled={busy || uncertain}>
                <legend className="sr-only">{dialog === "demo" ? "Demo" : "Document"} destination</legend>
                <RadioGroup value={destinationMode} onValueChange={value => {
                  if (value !== "new" && value !== "existing" && value !== "editor") return;
                  if (startGuard.current.context !== startContext || startGuard.current.binding !== startContext || startGuard.current.dialog !== dialog) return;
                  checkedStartNow.current = null; setCheckedStart(null);
                  startGuard.current.mode = value;
                  setDestinationMode(value);
                }}>
                  <label><RadioGroupItem value="new" />New {dialog === "demo" ? "Demo" : "Document"}</label>
                  <label><RadioGroupItem value="existing" />Existing {dialog === "demo" ? "Demo" : "Document"}</label>
                  <label><RadioGroupItem value="editor" />Position from editor</label>
                </RadioGroup>
              </fieldset>
              {destinationMode === "editor" && connection && <CaptureEditorDestination kind={dialog} connection={connection} disabled={busy || uncertain} onAuthorityLost={() => callbacks.current.onRefreshConnection()} onChecked={destination => {
                if (startGuard.current.context !== startContext || startGuard.current.binding !== startContext || startGuard.current.dialog !== dialog || startGuard.current.mode !== "editor") return;
                let checked: typeof checkedStart = null;
                try { const value = destination && validateCaptureDestination(destination); if (value?.type === "existing" && value.kind === dialog) checked = { context: startContext, kind: dialog, destination: value }; } catch { /* Unchecked page data cannot enable Start. */ }
                checkedStartNow.current = checked; setCheckedStart(checked);
              }} />}
              {destinationMode === "existing" && connection && <CaptureExistingDestinationChooser kind={dialog} connection={connection} disabled={busy || uncertain} onAuthorityLost={() => callbacks.current.onRefreshConnection()} onChecked={destination => {
                if (startGuard.current.context !== startContext || startGuard.current.binding !== startContext || startGuard.current.dialog !== dialog || startGuard.current.mode !== "existing") return;
                let checked: typeof checkedStart = null;
                try { const value = destination && validateCaptureDestination(destination); if (value?.type === "existing" && value.kind === dialog) checked = { context: startContext, kind: dialog, destination: value }; } catch { /* Invalid review cannot admit Start. */ }
                checkedStartNow.current = checked; setCheckedStart(checked);
              }} onChooseNew={() => { if (startGuard.current.context !== startContext || startGuard.current.binding !== startContext || startGuard.current.dialog !== dialog) return; checkedStartNow.current = null; setCheckedStart(null); startGuard.current.mode = "new"; setDestinationMode("new"); }} />}
            </>}
            {error && (
              <p role="alert" className="field-error">
                {error}
              </p>
            )}
            </div>
            <DialogFooter>
              <IconButton variant="neutral"
                disabled={busy || uncertain}
                onClick={() => setDialog(null)} label={dialog === "discard" ? "Keep capture" : "Back"}><CaptureArrowLeftIcon aria-hidden="true" /></IconButton>
              <IconButton variant={dialog === "discard" ? "danger" : "default"}
                disabled={
                  busy || uncertain || (dialog === "discard" && discardBlocked) || (dialog !== "discard" && (!canStart || !!readError || (destinationMode !== "new" && (!checkedStart || checkedStart.context !== startContext || checkedStart.kind !== dialog))))
                }
                onClick={() =>
                  void act(
                    dialog === "discard" ? "captureDiscard" : "captureStart",
                    dialog === "discard" ? { captureSessionId: capture?.session?.id } : { kind: dialog as CaptureKind, ...(destinationMode !== "new" && checkedStart ? { destination: structuredClone(checkedStart.destination) } : {}) },
                  )
                } label={busy
                  ? "Please wait…"
                  : dialog === "discard"
                    ? "Discard capture"
                    : "Start capture"}>{dialog === "discard" ? <CaptureTrash2Icon aria-hidden="true" /> : <CapturePlayIcon aria-hidden="true" />}</IconButton>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      )}
    </section>
  );
}
