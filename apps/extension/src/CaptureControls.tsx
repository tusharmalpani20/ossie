import { useEffect, useRef, useState } from "react";
import { validateCaptureDestination, type CaptureDestination } from "@ossie/shared";
import { captureReviewCurrent } from "./capture-review-guards";
import { Pause, Play, PanelRightOpen } from "lucide-react";
import { Button } from "@ossie/ui/components/button";
import { IconButton } from "@ossie/ui/components/icon-button";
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
  onBusy,
  onRefreshConnection,
}: {
  connection: ConnectionState | null;
  connectionDisabled: boolean;
  startBlocked?: boolean;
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
  const [panelWindowId, setPanelWindowId] = useState<number | null>(null);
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
    let cancelled = false;
    if (typeof chrome.sidePanel?.open !== "function") return;
    // Resolve context before the click, preserving Chrome's user-gesture grant.
    void chrome.windows
      .getCurrent()
      .then((window) => {
        if (!cancelled && typeof window.id === "number")
          setPanelWindowId(window.id);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, []);
  function openPanel() {
    if (panelWindowId === null || typeof chrome.sidePanel?.open !== "function")
      return;
    // Call directly in the trusted click handler, without awaiting broker work.
    try {
      void chrome.sidePanel.open({ windowId: panelWindowId }).catch(() => {
        if (alive.current)
          setError(
            "The side panel could not open. Click Open side panel again from the extension popup.",
          );
      });
    } catch {
      if (alive.current)
        setError("The side panel is unavailable in this browser window.");
    }
  }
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
      accept(value);
      if (action === "captureReview") setReview(true);
      if (action === "captureStart") {
        setDialog(null);
        heading.current?.focus();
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
    if (pauseLocked.current) return;
    pauseLocked.current = true;
    setPausing(true);
    try {
      const value = await request<CaptureState>("capturePause");
      if (alive.current) accept(value);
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
          <Button disabled={busy} onClick={() => void refresh()}>
            Check capture status
          </Button>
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
              <h2>Capture this tab</h2>
              <p>
                Choose a new or existing Draft. Only clicks in the starting tab are
                recorded.
              </p>
              <div className="extension-actions">
                <Button
                  disabled={busy || !!readError || uncertain}
                  onClick={(event) => {
                    trigger.current = event.currentTarget;
                    openCaptureDialog("document");
                  }}
                >
                  Start Document capture
                </Button>
                <Button
                  variant="neutral"
                  disabled={busy || !!readError || uncertain}
                  onClick={(event) => {
                    trigger.current = event.currentTarget;
                    openCaptureDialog("demo");
                  }}
                >
                  Start Demo capture
                </Button>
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
          <h1 ref={heading} tabIndex={-1}>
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
                  <Button
                    variant="neutral"
                    disabled={busy}
                    onClick={() => void signOutDifferentAccount()}
                  >
                    Sign out this account
                  </Button>
                )}
            </div>
          )}
          <div className="capture-counts" role="status">
            {actorMatches && (
              <strong>
                {capture.session?.confirmedCount ?? 0} confirmed action
                {capture.session?.confirmedCount === 1 ? "" : "s"}
              </strong>
            )}
            <span>
              {capture.pending
                ? "One action awaiting confirmation."
                : "No local action pending."}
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
              <p>
                The private {kind} Draft is confirmed saved. Selected screenshots
                are linked from the Project Media Library. No public Link was
                created.
              </p>
              <p>
                Open the Draft to continue editing, preview or publish.
              </p>
              <div className="extension-actions">
                {actorMatches && (
                  <Button
                    onClick={() => {
                      const url = new URL(
                        capture.saved!.portalPath,
                        capture.scope.origin,
                      );
                      if (
                        url.origin === capture.scope.origin &&
                        url.pathname.startsWith("/projects/")
                      )
                        window.open(url.href, "_blank", "noopener,noreferrer");
                    }}
                  >
                    Open saved Draft
                  </Button>
                )}
                <Button
                  variant="neutral"
                  disabled={busy}
                  onClick={() => void act("captureClearSaved")}
                >
                  New capture
                </Button>
              </div>
            </div>
          ) : (
            <>
              {capture.finishUnknown ? (
                <div className="extension-status">
                  <p>
                    The original Finish proposal is frozen. Check its outcome
                    before changing selection, retrying or starting another
                    capture.
                  </p>
                  <Button
                    disabled={busy}
                    onClick={() => void act("captureCheckFinish")}
                  >
                    {busy ? "Checking…" : "Check Finish status"}
                  </Button>
                </div>
              ) : capture.status === "finalizing" ? (
                <p role="status">
                  Finishing the reviewed Draft… Another Finish is disabled.
                </p>
              ) : capture.redaction?.pending ? (
                <div className="extension-status">
                  <p>The redaction outcome is unconfirmed. Check the exact attempt before changing review or finishing. Check does not create another copy.</p>
                  <Button disabled={busy || !actorMatches} onClick={() => void act("captureCheckRedaction", { captureSessionId: capture.session?.id })}>
                    {busy ? "Checking…" : "Check exact redaction attempt"}
                  </Button>
                </div>
              ) : capture.pending ||
                capture.status === "interrupted" ||
                uncertain ? (
                <div className="extension-status">
                  <p>
                    Check the original action before retrying. Confirmed
                    screenshots are already saved; pending work is not counted
                    as saved.
                  </p>
                  <Button
                    disabled={busy || !actorMatches}
                    onClick={() => void act("captureCheck")}
                  >
                    {busy ? "Checking…" : "Check capture status"}
                  </Button>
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
              <div
                ref={toolbar}
                className="capture-toolbar"
                data-review={toolbarInReview}
              >
                <Button
                  variant="neutral"
                  disabled={pausing || capture.status === "finalizing"}
                  onClick={() => void pause()}
                >
                  <Pause aria-hidden="true" />
                  {pausing ? "Pausing…" : "Pause capture"}
                </Button>
                {!review && (
                  <Button
                    disabled={
                      reviewDisabled ||
                      !!capture.redaction?.pending ||
                      !!capture.retake?.pending ||
                      !!capture.retake?.results.some(row => row.choice === null) ||
                      !actorMatches ||
                      !capture.session?.confirmedCount ||
                      capture.session.state === "expired"
                    }
                    onClick={() => void act("captureReview")}
                  >
                    Finish & review
                  </Button>
                )}
                {!review && capture.status !== "recording" && (
                  <Button
                    variant="neutral"
                    disabled={
                      busy ||
                      capture.pending ||
                      !!capture.redaction?.pending ||
                      !!capture.retake?.pending ||
                      !!capture.retake?.results.some(row => row.choice === null) ||
                      capture.finishUnknown ||
                      capture.status === "interrupted" ||
                      capture.session?.state === "expired" ||
                      !actorMatches ||
                      !!readError
                    }
                    onClick={() => void act("captureResume")}
                  >
                    <Play aria-hidden="true" />
                    Resume capture
                  </Button>
                )}
                <Button
                  variant="neutral"
                  disabled={
                    busy ||
                    capture.finishUnknown ||
                    capture.status === "finalizing"
                  }
                  onClick={(event) => {
                    trigger.current = event.currentTarget;
                    setDialog("discard");
                  }}
                >
                  Discard capture
                </Button>
              </div>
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
              )}
            </>
          )}
        </>
      )}
      <IconButton
        label="Open side panel"
        variant="neutral"
        disabled={panelWindowId === null}
        onClick={openPanel}
      >
        <PanelRightOpen aria-hidden="true" />
      </IconButton>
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
          >
            <DialogTitle>
              {dialog === "discard"
                ? "Discard this capture?"
                : "Before you capture"}
            </DialogTitle>
            <div className={dialog !== "discard" ? "capture-destination-dialog-body" : undefined}>
            <DialogDescription>
              {dialog === "discard"
                ? "Discard clears unconfirmed local recovery, including any pending screenshot or redaction attempt. Already confirmed images and redacted copies remain in the Project Media Library. If the original instance cannot be reached or access is lost, server staging may remain until its original recovery deadline. No Draft is created by discarding."
                : "Every accepted click and screenshot uploads immediately to your selected Ossie instance. Pause before opening sensitive pages or entering private information. True Redaction creates a separate copy; it cannot erase the uploaded original."}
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
              <p>
                Use Pause or the configured keyboard shortcut to stop new
                actions. Starting requires opening Ossie from the browser
                toolbar on a supported web tab; a side panel click does not
                grant tab access.
              </p>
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
              <Button
                variant="neutral"
                disabled={busy || uncertain}
                onClick={() => setDialog(null)}
              >
                {dialog === "discard" ? "Keep capture" : "Back"}
              </Button>
              <Button
                variant={dialog === "discard" ? "danger" : "default"}
                disabled={
                  busy || uncertain || (dialog !== "discard" && (!canStart || !!readError || (destinationMode !== "new" && (!checkedStart || checkedStart.context !== startContext || checkedStart.kind !== dialog))))
                }
                onClick={() =>
                  void act(
                    dialog === "discard" ? "captureDiscard" : "captureStart",
                    dialog === "discard" ? {} : { kind: dialog as CaptureKind, ...(destinationMode !== "new" && checkedStart ? { destination: structuredClone(checkedStart.destination) } : {}) },
                  )
                }
              >
                {busy
                  ? "Please wait…"
                  : dialog === "discard"
                    ? "Discard capture"
                    : "Start capture"}
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      )}
    </section>
  );
}
