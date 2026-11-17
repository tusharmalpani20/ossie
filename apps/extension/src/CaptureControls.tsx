import { IconButton } from "@ossie/ui/components/icon-button";
import { ArrowLeft as CaptureArrowLeftIcon, Check as CaptureCheckIcon, FileText as CaptureFileTextIcon, MonitorPlay as CaptureMonitorPlayIcon, RefreshCw as CaptureRefreshCwIcon, LogOut as CaptureLogOutIcon, ExternalLink as CaptureExternalLinkIcon, Plus as CapturePlusIcon, Pause as CapturePauseIcon, Play as CapturePlayIcon, Trash2 as CaptureTrash2Icon } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { validateCaptureDestination, type CaptureDestination } from "@ossie/shared";
import { captureReviewCurrent } from "./capture-review-guards";
import { OpenSidePanelButton } from "./OpenSidePanelButton";
import {
  Dialog,
  DialogContent,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from "@ossie/ui/components/dialog";
import { request } from "./runtime-client";
import { connectionError, type ConnectionState } from "./extension-types";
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

export function CaptureControls({
  connection,
  connectionDisabled,
  onBlocked,
  onHasRecord,
  startBlocked = false,
  showSidePanelButton = true,
  onBusy,
  onRefreshConnection,
}: {
  connection: ConnectionState | null;
  connectionDisabled: boolean;
  startBlocked?: boolean;
  showSidePanelButton?: boolean;
  onBusy?: (busy: boolean) => void;
  onBlocked: (blocked: boolean) => void;
  onHasRecord: (hasRecord: boolean) => void;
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
  const startDocumentButton = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    const target = heading.current ?? startDocumentButton.current;
    if (focusCaptureHeading.current && !busy && !pausing && target &&
      !(target instanceof HTMLButtonElement && target.disabled)) {
      focusCaptureHeading.current = false;
      target.focus();
    }
  }, [capture, busy, pausing, startBlocked, connectionDisabled]);
  current.current = capture;
  function accept(value: CaptureState) {
    if (!alive.current) return;
    const previous = current.current;
    current.current = value;
    setCapture(value);
    setReadError("");
    setUncertain(false);
    callbacks.current.onHasRecord(!!value);
    callbacks.current.onBlocked(!!value && value.status !== "saved");
    if ((!value && previous) || value?.status === "saved") {
      setReview(false);
      setDialog(null);
    } else if (
      (value?.status === "reviewing" && previous?.status !== "reviewing") ||
      (!!value?.retake?.results.some(row => row.choice === null) && !value?.retake?.pending)
    )
      setReview(true);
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
    }
    if (["captureReview", "captureResume"].includes(action) &&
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
      if (["captureStart", "captureResume", "captureFinish", "captureCheckFinish", "captureClearSaved", "captureDiscard"].includes(action))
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
    if (!capture || !captureReviewCurrent(connectionNow.current, capture)) return;
    const original = capture.scope.destination;
    if (original?.type === "existing") {
      if (!("destination" in proposal) || proposal.destination.kind !== original.kind ||
        proposal.destination.contentId !== original.contentId || JSON.stringify(proposal.destination.placement) !== JSON.stringify(original.placement)) return;
    } else if ("destination" in proposal) return;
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
  const toolbarInReview = review && actorMatches && !capture?.finishUnknown && capture?.status !== "finalizing";
  useCaptureToolbarClearance(toolbar, !!capture && capture.status !== 'saved' && !toolbarInReview);
  const unresolved = !!capture && capture.status !== "saved",
    kind = capture?.scope.kind === "demo" ? "Demo" : "Document";
  const finalFocus = () =>
    trigger.current?.isConnected && !trigger.current.disabled
      ? trigger.current
      : heading.current;
  const canStart =
    !capture &&
    !startBlocked &&
    !connectionDisabled &&
    !!connection?.project &&
    !!connection.instance?.capture;
  const reviewDisabled =
    busy ||
    !!capture?.pending ||
    !!capture?.finishUnknown ||
    capture?.status === "finalizing" ||
    !!readError ||
    uncertain;
  const startDialogCurrent = dialog === "discard" || (startBinding === startContext && canStart);
  startGuard.current = { binding: startBinding, context: startContext, mode: destinationMode, dialog, ready: canStart && !busy && !readError && !uncertain && !loading, expiresAt: Date.parse(connection?.sessionExpiresAt ?? "") || 0 };
  function openCaptureDialog(kind: CaptureKind) {
    checkedStartNow.current = null; setCheckedStart(null);
    setDestinationMode("new"); setStartBinding(startContext); setDialog(kind);
  }
  if (loading && !capture)
    return (
      <div className="extension-status" role="status">
        Checking capture recovery…
      </div>
    );
  return (
    <section className="capture-controls">
      {readError && (
        <div className="extension-status" data-state="error" role="alert">
          <p>{readError}</p>
          <p>
            Capture status is unconfirmed. Connection and destination changes
            remain blocked.
          </p>
          <IconButton disabled={busy} onClick={() => void refresh()} label="Check capture status"><CaptureRefreshCwIcon aria-hidden="true" /></IconButton>
        </div>
      )}
      {error && (
        <div className="extension-status" data-state="error" role="alert">
          {error}
        </div>
      )}
      {!capture ? (
        <>
          {canStart ? (
            <div className="capture-start">
              <h2>Capture</h2>
<p>Choose a Document or Demo.</p>
              <div className="extension-actions extension-icon-actions">
                <IconButton ref={startDocumentButton} disabled={busy || !!readError || uncertain}
                  onClick={(event) => {
                    trigger.current = event.currentTarget;
                    openCaptureDialog("document");
                  }} label="Start Document capture"><CaptureFileTextIcon aria-hidden="true" /></IconButton>
                <IconButton
                  disabled={busy || !!readError || uncertain}
                  onClick={(event) => {
                    trigger.current = event.currentTarget;
                    openCaptureDialog("demo");
                  }} label="Start Demo capture"><CaptureMonitorPlayIcon aria-hidden="true" /></IconButton>
              </div>
            </div>
          ) : connection?.project ? (
            <div className="extension-status">
              <strong>{startBlocked ? "Screenshot attachment owns capture" : "Capture is unavailable on this instance"}</strong>
              <p>
                {startBlocked ? "Check or clear the original screenshot target before starting a workflow." : "Choose a destination or restore the connection. No browsing screenshots have been recorded."}
              </p>
            </div>
          ) : null}
        </>
      ) : (
        <>
          <h1 ref={heading} tabIndex={-1} className={review ? "sr-only" : undefined}>
            {capture.status === "saved"
              ? "Capture saved"
              : capture.finishUnknown
                ? "Finish outcome needs checking"
                : capture.status === "recording"
                  ? "Recording this tab"
                  : capture.status === "finalizing"
                    ? "Finishing your Draft"
                    : capture.status === "interrupted"
                      ? "Capture interrupted"
                      : capture.status === "starting"
                        ? "Starting capture"
                        : "Capture paused"}
          </h1>
          {actorMatches ? (
            <div className="capture-scope">
              <strong>{capture.scope.instanceLabel}</strong>
              <span>
                {capture.scope.organizationName} / {capture.scope.projectName}
              </span>
              <small>Fixed destination · {capture.scope.destination?.type === "existing" ? `Existing ${kind}` : `New ${kind}`}</small>
            </div>
          ) : (
            <div className="extension-status">
              <strong>
                Sign in to the original instance to recover this capture
              </strong>
              <p>
                The original actor and destination are required. Private review
                data is hidden.
              </p>
              {connection?.user &&
                connection.user.id !== capture.scope.actorId && (
                  <IconButton variant="neutral"
                    disabled={busy}
                    onClick={() => void signOutDifferentAccount()} label="Sign out this account"><CaptureLogOutIcon aria-hidden="true" /></IconButton>
                )}
            </div>
          )}
          <div className={review ? "sr-only" : "capture-counts"} role="status">
            {actorMatches && (
              <strong>
                {capture.session?.confirmedCount ?? 0} confirmed action
                {capture.session?.confirmedCount === 1 ? "" : "s"}
              </strong>
            )}
            <span>
              {capture.pending
                ? "One action awaiting confirmation."
                : ""}
            </span>
            {capture.status === "recording" ? (
              <span>New clicks are being recorded.</span>
            ) : (
              <span>No new clicks are being recorded.</span>
            )}
          </div>
          {capture.error && (
            <div className="extension-status" data-state="error" role="alert">
              {capture.error}
            </div>
          )}
          {capture.status === "saved" && capture.saved ? (
            <div className="capture-saved">
              <h2>
                {actorMatches ? capture.saved.title : "Saved Draft receipt"}
              </h2>
              <p>Private {kind} Draft saved. Open it to continue editing.</p>
              <div className="extension-actions extension-icon-actions">
                {actorMatches && (
                  <IconButton onClick={() => {
                      const url = new URL(
                        capture.saved!.portalPath,
                        capture.scope.origin,
                      );
                      if (
                        url.origin === capture.scope.origin &&
                        url.pathname.startsWith("/projects/")
                      )
                        window.open(url.href, "_blank", "noopener,noreferrer");
                    }} label="Open saved Draft"><CaptureExternalLinkIcon aria-hidden="true" /></IconButton>
                )}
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
                    Check whether your Draft was saved before trying again.
                  </p>
                  <IconButton disabled={busy}
                    onClick={() => void act("captureCheckFinish")} label={busy ? "Checking…" : "Check Finish status"}><CaptureRefreshCwIcon aria-hidden="true" /></IconButton>
                </div>
              ) : capture.status === "finalizing" ? (
                <p role="status">
                  Finishing the reviewed Draft… Another Finish is disabled.
                </p>
              ) : capture.redaction?.pending ? (
                <div className="extension-status">
                  <p>The redaction outcome is unconfirmed. Check the exact attempt before changing review or finishing. Check does not create another copy.</p>
                  <IconButton disabled={busy || !actorMatches} onClick={() => void act("captureCheckRedaction", { captureSessionId: capture.session?.id })} label={busy ? "Checking…" : "Check exact redaction attempt"}><CaptureRefreshCwIcon aria-hidden="true" /></IconButton>
                </div>
              ) : capture.pending ||
                capture.status === "interrupted" ||
                uncertain ? (
                <div className="extension-status">
                  <p>
                    Check the pending action. Confirmed screenshots are saved.
                  </p>
                  <IconButton disabled={busy || !actorMatches}
                    onClick={() => void act("captureCheck")} label={busy ? "Checking…" : "Check capture status"}><CaptureRefreshCwIcon aria-hidden="true" /></IconButton>
                </div>
              ) : null}
              {!review && actorMatches && !!capture.retake?.pending && <CaptureRetake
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
                    key={capture.session?.id}
                    capture={capture}
                    connection={connection}
                    disabled={reviewDisabled}
                    retakeDisabled={busy || !!readError}
                    onFinish={finish}
                    onBack={() => setReview(false)}
                    onError={() => callbacks.current.onRefreshConnection()}
                    onState={value => {
                      if (!alive.current || locked.current || !current.current || value.session?.id !== current.current.session?.id || JSON.stringify(value.scope) !== JSON.stringify(current.current.scope)) return;
                      reads.current++; accept(value);
                    }}
                  />
                </div>
              )}
              {!toolbarInReview && !capture.retake?.pending && capture.status !== "finalizing" && <div
                ref={toolbar}
                className="capture-toolbar"
                data-review={toolbarInReview}
              >
                {capture.status === "recording" && <IconButton variant="neutral"
                  disabled={pausing}
                  onClick={() => void pause()} label={pausing ? "Pausing…" : "Pause capture"}><CapturePauseIcon aria-hidden="true" /></IconButton>}
                {!review && actorMatches && !reviewDisabled && !capture.redaction?.pending && !capture.pending && capture.status !== "interrupted" && (
                  <IconButton disabled={
                      reviewDisabled ||
                      !!capture.redaction?.pending ||
                      !!capture.retake?.pending ||
                      !!capture.retake?.results.some(row => row.choice === null) ||
                      !actorMatches ||
                      !capture.session?.confirmedCount ||
                      capture.session.state === "expired"
                    }
                    onClick={() => void act("captureReview")} label="Finish & review"><CaptureCheckIcon aria-hidden="true" /></IconButton>
                )}
                {!review && capture.status === "paused" && actorMatches && !reviewDisabled && !capture.redaction?.pending && !capture.retake?.results.some(row => row.choice === null) && (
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
                {!capture.finishUnknown && <IconButton variant="neutral"
                  disabled={busy}
                  onClick={(event) => {
                    trigger.current = event.currentTarget;
                    setDialog("discard");
                  }} label="Discard capture"><CaptureTrash2Icon aria-hidden="true" /></IconButton>}
              </div>}
              {!review && !capture.finishUnknown && capture.status !== "finalizing" && <details className="capture-shortcut-details"><summary>Keyboard shortcut</summary>
              {capture.shortcut && (
                <p className="capture-shortcut">
                  Pause/Resume shortcut: {capture.shortcut}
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
      {showSidePanelButton && <OpenSidePanelButton onError={setError} />}
      {dialog && startDialogCurrent && (
        <Dialog
          open
          onOpenChange={(open) => {
            if (!open && !busy && !uncertain) setDialog(null);
          }}
        >
          <DialogContent
            className={`extension-dialog${dialog !== "discard" ? " capture-destination-dialog" : ""}`}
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
                ? "Discard clears local recovery and creates no Draft. Confirmed images and redacted copies stay in the Project Library. Unreachable server staging may remain until its recovery deadline."
                : "Clicks and screenshots upload immediately. Pause before opening sensitive content. Redacted copies keep the uploaded original."}
            </DialogDescription>
            <div className="capture-scope">
              <strong>
                {dialog === "discard"
                  ? actorMatches
                    ? capture?.scope.instanceLabel
                    : "Original capture"
                  : connection?.instance?.label}
              </strong>
              <span>
                {dialog === "discard"
                  ? actorMatches
                    ? `${capture?.scope.organizationName} / ${capture?.scope.projectName}`
                    : "Original destination required"
                  : `${connection?.organization?.name} / ${connection?.project?.name}`}
              </span>
            </div>
            {dialog === "discard" && (
              <p>
                {actorMatches
                  ? `${capture?.session?.confirmedCount ?? 0} confirmed actions will remain as Media Assets.`
                  : "Confirmed Media Assets on the original destination are retained."}{" "}
                {capture?.pending
                  ? "One unconfirmed action will be discarded."
                  : "No local action is pending."}
              </p>
            )}
            {dialog !== "discard" && (
              <p>Capture only records the starting tab. Open Ossie from the browser toolbar on that tab to grant access.</p>
            )}
            {(dialog === "document" || dialog === "demo") && <>
              <fieldset className="capture-destination-mode" disabled={busy || uncertain}>
                <legend>{dialog === "demo" ? "Demo" : "Document"} destination</legend>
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
                  busy || uncertain || (dialog !== "discard" && (!canStart || !!readError || (destinationMode !== "new" && (!checkedStart || checkedStart.context !== startContext || checkedStart.kind !== dialog))))
                }
                onClick={() =>
                  void act(
                    dialog === "discard" ? "captureDiscard" : "captureStart",
                    dialog === "discard" ? {} : { kind: dialog as CaptureKind, ...(destinationMode !== "new" && checkedStart ? { destination: structuredClone(checkedStart.destination) } : {}) },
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
