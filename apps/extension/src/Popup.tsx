import { OssieIcon } from "@ossie/brand/components";
import { appearancePresetIds, validateAppearanceChoice } from "@ossie/shared";
import { appearancePresets } from "@ossie/ui/lib/appearance";
import { useEffect, useRef, useState } from "react";
import { ChevronDown, House, MapPin, Unplug, Pencil, Check, X, RefreshCw } from "lucide-react";
import { Button } from "@ossie/ui/components/button";
import { IconButton } from "@ossie/ui/components/icon-button";

import { Input } from "@ossie/ui/components/input";
import { Field } from "@ossie/ui/components/field";
import {
  Dialog,
  DialogContent,
  DialogTitle,
  DialogDescription,
} from "@ossie/ui/components/dialog";
import "./destination-ui.css";
import { InstanceConnection } from "./InstanceConnection";
import { OpenSidePanelButton } from "./OpenSidePanelButton";
import { EmptyStateIllustration } from "@ossie/ui/components/empty-state-illustration";
import { DestinationBadge } from "./DestinationBadge";
import { DestinationPicker } from "./DestinationPicker";
import { StepScreenshotCaptureControls } from "./StepScreenshotCaptureControls";
import { CaptureControls } from "./CaptureControls";
import { RecentContents } from "./RecentContents";
import {
  ConnectionError,
  request,
  restoreInstanceAccess,
} from "./runtime-client";
import {
  connectionError,
  connectionStatus,
  type ConnectionState,
} from "./extension-types";

export function Popup() {
  const [state, setState] = useState<ConnectionState | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [readError, setReadError] = useState("");
  const [readErrorStatus, setReadErrorStatus] = useState<number>();
  const [errorStatus, setErrorStatus] = useState<number>();
  const [sidePanelError, setSidePanelError] = useState("");
  const [reviewDirty, setReviewDirty] = useState(false);
  const [notice, setNotice] = useState("");
  const [picker, setPicker] = useState<"organization" | "project" | null>(null);
  const [dialog, setDialog] = useState<"account" | "signout" | "label" | null>(null);
  const [label, setLabel] = useState("");
  const [uncertain, setUncertain] = useState(false);
  const [connect, setConnect] = useState(false);
  const [signoutChecked, setSignoutChecked] = useState(false);
  const [workflowBlocked, setWorkflowBlocked] = useState(true);
  const [workflowHasRecord, setWorkflowHasRecord] = useState(false);
  const [workflowHasSavedReceipt, setWorkflowHasSavedReceipt] = useState(false);
  const [workflowBusy, setWorkflowBusy] = useState(true);
  const [screenshotBlocked, setScreenshotBlocked] = useState(true);
  const [screenshotHasRecord, setScreenshotHasRecord] = useState(false);
  const captureBlocked = workflowBlocked || workflowBusy || screenshotBlocked;
  const captureHasRecord = workflowHasRecord || screenshotHasRecord;
  const [showCaptureDestination, setShowCaptureDestination] = useState(false);
  const alive = useRef(true);
  const locked = useRef(false);
  const connectionChangedWhileWorking = useRef(false);
  const epoch = useRef(0);
  const reads = useRef(0);
  const current = useRef(state);
  current.current = state;
  const trigger = useRef<HTMLButtonElement | null>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const contentRef = useRef<HTMLDivElement>(null);
  const cancelDialog = useRef<HTMLButtonElement>(null);
  const accountTrigger = useRef<HTMLButtonElement>(null);
  const organizationTrigger = useRef<HTMLButtonElement>(null);
  const projectTrigger = useRef<HTMLButtonElement>(null);
  const restoreFocus = useRef<"label" | "organization" | "project" | null>(null);
  const unknown =
    uncertain || !!state?.exchangeUnknown || !!state?.signoutUnknown;
  function setWorking(value: boolean) {
    locked.current = value;
    if (value) {
      epoch.current++;
      reads.current++;
    }
    setBusy(value);
    if (!value && alive.current && connectionChangedWhileWorking.current) syncConnection();
  }
  function accept(value: ConnectionState) {
    if (!alive.current) return;
    const old = current.current;
    if (
      !value.user ||
      old?.instance?.id !== value.instance?.id ||
      old?.user?.id !== value.user.id
    ) {
      setPicker(null);
      setDialog(null);
      setLabel("");
      setNotice("");
    } else if (
      old?.organization?.id !== value.organization?.id ||
      old?.project?.id !== value.project?.id
    ) {
      setPicker(null);
      setDialog(null);
      setNotice("");
    }
    current.current = value;
    setState(value);
    setReadError("");
    setReadErrorStatus(undefined);
    setUncertain(false);
  }
  async function refresh(background = false, readStored = false) {
    // A focus/poll read must never supersede the request that releases a foreground lock.
    if (background && locked.current) return;
    const sequence = ++reads.current;
    const started = epoch.current;
    try {
      const value = await request<ConnectionState>(readStored ? "state" : "refresh");
      if (
        !alive.current ||
        sequence !== reads.current ||
        started !== epoch.current
      )
        return;
      accept(value);
      if (!readStored || !value.signoutUnknown) setSignoutChecked(value.signoutUnknown);
    } catch (reason) {
      if (
        alive.current &&
        sequence === reads.current &&
        started === epoch.current
      ) {
        if (reason instanceof ConnectionError && reason.state)
          accept(reason.state);
        else if (!current.current && connectionStatus(reason) === 403) {
          try {
            const saved = await request<ConnectionState>("state");
            if (
              !alive.current ||
              sequence !== reads.current ||
              started !== epoch.current
            )
              return;
            // Saved identity permits an explicit host-access request; cached private scope stays hidden.
            accept({ ...saved, user: null, organization: null, project: null });
          } catch {
            /* Keep the generic Retry screen if even saved identity cannot be read. */
          }
        }
        if (
          !alive.current ||
          sequence !== reads.current ||
          started !== epoch.current
        )
          return;
        setReadErrorStatus(connectionStatus(reason));
        setReadError(connectionError(reason));
      }
    }
  }
  function syncConnection() {
    if (locked.current) {
      connectionChangedWhileWorking.current = true;
      return;
    }
    connectionChangedWhileWorking.current = false;
    // Reading the broker's safe state avoids a storage write/refresh loop.
    void refresh(true, !current.current?.pendingSignIn);
  }
  useEffect(() => {
    alive.current = true;
    void refresh();
    const focus = () => void refresh(true);
    const changed = (changes: Record<string, chrome.storage.StorageChange>, area: string) => {
      if (area === "local" && changes["ossie.connection"]) syncConnection();
    };
    const timer = window.setInterval(focus, 30_000);
    window.addEventListener("focus", focus);
    chrome.storage?.onChanged?.addListener(changed);
    return () => {
      alive.current = false;
      reads.current++;
      epoch.current++;
      window.clearInterval(timer);
      window.removeEventListener("focus", focus);
      chrome.storage?.onChanged?.removeListener(changed);
    };
  }, []);
  useEffect(() => {
    const current = state?.organization;
    const preset = appearancePresetIds.find(id => id === current?.internalTheme);
    const pair = current?.internalFontPair === undefined
      ? (preset ? appearancePresets[preset].defaultFontPair : undefined) : current.internalFontPair;
    const choice = validateAppearanceChoice({ preset, fontPair: pair });
    const attributes = document.documentElement.dataset;
    if (!current) {
      attributes.ossieTheme = 'ossie-pop'; attributes.ossieFontPair = 'ossie-pop';
    } else if (choice) {
      attributes.ossieTheme = choice.preset; attributes.ossieFontPair = choice.fontPair;
    } else {
      // A corrupt current setting uses readable base styling without claiming
      // an unknown preset or pair is the Organization's confirmed appearance.
      delete attributes.ossieTheme; delete attributes.ossieFontPair;
    }
    return () => { attributes.ossieTheme = 'ossie-pop'; attributes.ossieFontPair = 'ossie-pop'; };
  }, [state?.organization?.internalTheme, state?.organization?.internalFontPair, state?.organization?.id]);
  async function act(action: string, args?: Record<string, unknown>) {
    if (locked.current) return;
    setWorking(true);
    setError("");
    setErrorStatus(undefined);
    if (action === "signout") setSignoutChecked(false);
    const started = epoch.current;
    try {
      const value =
        action === "restoreAccess" && current.current?.instance
          ? await restoreInstanceAccess(current.current.instance.origin)
          : await request<ConnectionState>(action, args);
      if (!alive.current || started !== epoch.current) return;
      const wasSigningOut = current.current?.signoutUnknown;
      if (action === "label") restoreFocus.current = "label";
      if (action === "selectDestination") restoreFocus.current = args?.projectId ? "project" : "organization";
      accept(value);
      if (action === "refresh" || action === "restoreAccess")
        setSignoutChecked(value.signoutUnknown);
      if (
        (action === "refresh" || action === "restoreAccess") &&
        wasSigningOut &&
        !value.signoutUnknown &&
        !value.user
      )
        setConnect(true);
      if (action === "selectDestination") {
        setPicker(null);
        setNotice(
          value.project
            ? `Selected ${value.project.name}.`
            : "Choose a Project in this Organization.",
        );
      }
      if (action === "label") {
        setDialog(null);
        setNotice("Instance label updated. The connected origin is unchanged.");
      }
      if (action === "signout") {
        setConnect(true);
        setDialog(null);
        setNotice("Extension signed out. Your portal session is unchanged.");
      }
    } catch (reason) {
      if (!alive.current || started !== epoch.current) return;
      if (reason instanceof ConnectionError && reason.state)
        accept(reason.state);
      setError(connectionError(reason));
      setErrorStatus(connectionStatus(reason));
      try {
        let value = await request<ConnectionState>("state");
        if (
          [401, 403, 404].includes(connectionStatus(reason) ?? 0) &&
          !value.exchangeUnknown &&
          !value.signoutUnknown
        )
          value = await request<ConnectionState>("refresh");
        if (alive.current && started === epoch.current) accept(value);
      } catch (recoveryError) {
        if (recoveryError instanceof ConnectionError && recoveryError.state)
          accept(recoveryError.state);
        setReadErrorStatus(connectionStatus(recoveryError));
        setReadError(
          "The current connection could not be confirmed. Check its status before changing destinations.",
        );
        if (["exchange", "signout"].includes(action)) setUncertain(true);
      }
      if (reason instanceof ConnectionError && reason.state) {
        setReadErrorStatus(reason.status);
        setReadError(connectionError(reason));
      }
    } finally {
      if (alive.current && started === epoch.current) setWorking(false);
    }
  }
  function openPortal() {
    if (state?.instance)
      window.open(state.instance.origin, "_blank", "noopener,noreferrer");
  }
  function openSignout(button?: HTMLButtonElement) {
    if (captureBlocked) return;
    if (button) trigger.current = button;
    setError("");
    setDialog("signout");
  }
  const finalFocus = () =>
    trigger.current?.isConnected && !trigger.current.disabled
      ? trigger.current
      : (heading.current ??
        document.querySelector<HTMLElement>(".extension-content h1"));
  const signedIn = !!state?.user;
  const sidePanel = location.pathname.endsWith("/sidepanel.html");
  // Opening another surface closes the popup and discards its local review.
  const keepPopupOpen = reviewDirty && !sidePanel;
  const disabled = busy || unknown || !!readError || captureBlocked;
  const showDestinationControls =
    !captureBlocked && (!workflowHasSavedReceipt || showCaptureDestination);
  // A successful scope change briefly remounts these controls while capture
  // readers reconcile. BaseUI's close-time target may therefore be unavailable.
  useEffect(() => {
    const requested = restoreFocus.current;
    if (!requested) return;
    if (!state?.user || unknown || readError) { restoreFocus.current = null; return; }
    if (busy || captureBlocked || picker || dialog || !showDestinationControls) return;
    // BaseUI restores focus during the closing Popup's cleanup. Wait until that
    // cleanup has completed before restoring a trigger remounted by reconciliation.
    const frame = window.requestAnimationFrame(() => {
      const target = requested === "label" ? accountTrigger.current
        : requested === "organization" ? organizationTrigger.current : projectTrigger.current;
      if (!target || target.disabled || restoreFocus.current !== requested) return;
      const active = document.activeElement;
      restoreFocus.current = null;
      // Do not steal focus if the user has already reached another live control.
      if (active && active !== document.body && active !== document.documentElement && active !== heading.current &&
        active.isConnected && !active.closest("[data-slot='dialog-content']")) return;
      target.focus();
    });
    return () => window.cancelAnimationFrame(frame);
  }, [state, busy, unknown, readError, captureBlocked, picker, dialog, showDestinationControls]);
  useEffect(() => {
    const content = contentRef.current;
    if (!content) return;
    // Chromium can retain focus below the scrollport when the popup shrinks.
    const observer = new ResizeObserver(() => {
      const active = document.activeElement;
      if (!(active instanceof HTMLElement) || !content.contains(active)) return;
      const viewport = content.getBoundingClientRect();
      const focused = active.getBoundingClientRect();
      if (focused.top < viewport.top || focused.bottom > viewport.bottom) {
        active.scrollIntoView({ block: "nearest", inline: "nearest" });
      }
    });
    observer.observe(content);
    return () => observer.disconnect();
  }, []);
  return (
    <main
      className="extension-popup"
      data-connection={state && !signedIn ? "signed-out" : "signed-in"}
      data-sidepanel={sidePanel}
    >
      <header className="extension-header">
        <div className="extension-brand">
          <OssieIcon className="extension-mark" size={30} />
          Ossie
        </div>
        <div className="extension-header-actions">
          <span id="extension-camera-slot" />
          <OpenSidePanelButton reviewDirty={keepPopupOpen} onError={setSidePanelError} onOpen={() => setSidePanelError("")} />
            {signedIn && workflowHasSavedReceipt && !captureBlocked && (
              <IconButton label={showCaptureDestination ? "Hide destination controls" : "Change destination"}
                variant="neutral" onClick={() => setShowCaptureDestination((value) => !value)}
                aria-expanded={showCaptureDestination}>
                <MapPin aria-hidden="true" />
              </IconButton>
            )}
          {signedIn && state?.user ? (
            <Button ref={accountTrigger} variant="ghost" aria-label="Account settings"
              className="extension-avatar" aria-haspopup="dialog"
              onClick={event => { trigger.current = event.currentTarget; setDialog("account"); }}>
              {state.user.name.trim().split(/\s+/).slice(0,2).map(part => part[0]).join("").toUpperCase() || "?"}
            </Button>
          ) : state?.instance && (
            <IconButton label="Change instance" variant="ghost"
              disabled={busy || unknown || captureBlocked}
              onClick={event => openSignout(event.currentTarget)}>
              <Unplug aria-hidden="true" />
            </IconButton>
          )}
        </div>
      </header>
      <div className="extension-content" ref={contentRef}>
        {sidePanelError && <p role="alert" className="field-error">{sidePanelError}</p>}
        {notice && <p role="status" className="sr-only">{notice}</p>}
        {readError && (
          <div className="extension-status" data-state="error" role="alert">
            <p>{readError}</p>
            <div className="extension-icon-actions"><IconButton label="Retry status check" disabled={busy} onClick={() => void act("refresh")}><RefreshCw aria-hidden="true" /></IconButton></div>

          </div>
        )}
        {!state ? (
          <>
            <h1 ref={heading} tabIndex={-1} className={readError ? "sr-only" : undefined}>
              {readError ? "Connection unavailable" : "Checking connection…"}
            </h1>
            {!readError && (
              <div
                className="extension-skeleton"
                role="status"
                aria-label="Loading connection"
              >
                <div />
                <div />
              </div>
            )}
          </>
        ) : !signedIn ? (
          <InstanceConnection
            key={state.instance?.id ?? "new"}
            state={state}
            connect={connect}
            unknown={unknown}
            signoutChecked={signoutChecked}
            busy={busy}
            error={error}
            permissionDenied={errorStatus === 403 || readErrorStatus === 403}
            onRestoreAccess={() => void act("restoreAccess")}
            onBusy={setWorking}
            onState={(value) => {
              accept(value);
              setConnect(false);
            }}
            onAction={act}
          >

            {state.instance && <IconButton type="button" label="Open Ossie workspace" variant="neutral" disabled={busy || unknown} onClick={openPortal}>
              <House aria-hidden="true" />
            </IconButton>}
          </InstanceConnection>
        ) : (
          <>
            {showDestinationControls && (
              <>
                {!state.project && <EmptyStateIllustration kind="projects" className="destination-art" />}
                <h1 ref={heading} tabIndex={-1} className={state.project ? "sr-only" : "destination-heading"}>
                  {state.project ? "Destination ready" : "Choose a destination"}
                </h1>
                {!state.project && <p className="destination-hint">Ossie saves new captures here and remembers your choice.</p>}

                {error && (
                  <div
                    className="extension-status"
                    data-state="error"
                    role="alert"
                  >
                    {error}
                  </div>
                )}
                {unknown && (
                  <div className="extension-status" role="status">
                    <strong>Connection change needs review</strong>
                    <p>
                      Check the original instance before changing the connection
                      or destination.
                    </p>
                    <div className="extension-icon-actions"><IconButton label="Check connection status" disabled={busy} onClick={() => void act("refresh")}><RefreshCw aria-hidden="true" /></IconButton></div>
                  </div>
                )}
                <section
                  className="extension-destination"
                  aria-label="Selected destination"
                >
                  <div className="extension-destination-grid" data-setup={!state.project}>
                    <Button
                      ref={organizationTrigger}
                      className="extension-choice"
                      variant="ghost"
                      disabled={disabled}
                      onClick={(event) => {
                        trigger.current = event.currentTarget;
                        setPicker("organization");
                      }}
                    >
                      <DestinationBadge kind="organization" name={state.organization?.name} />
                      <span>
                        <span className={state.organization ? "destination-label" : "sr-only"}>Organization </span>
                        <small>
                          {state.organization?.name ?? "Choose an Organization"}
                        </small>
                      </span>
                      <ChevronDown aria-hidden="true" />
                    </Button>
                    <Button
                      ref={projectTrigger}
                      className="extension-choice"
                      variant="ghost"
                      disabled={disabled || !state.organization}
                      onClick={(event) => {
                        trigger.current = event.currentTarget;
                        setPicker("project");
                      }}
                    >
                      <DestinationBadge kind="project" name={state.project?.name} />
                      <span>
                        <span className={state.project ? "destination-label" : "sr-only"}>Project </span>
                        <small>
                          {state.project?.name ?? "Choose a Project"}
                        </small>
                      </span>
                      <ChevronDown aria-hidden="true" />
                    </Button>
                  </div>
                </section>
              </>
            )}
          </>
        )}
        <CaptureControls
          connection={state}
          connectionDisabled={busy || unknown || !!readError}
          startBlocked={screenshotBlocked}
          onReviewDirtyChange={setReviewDirty}
          onBusy={setWorkflowBusy}
          onBlocked={setWorkflowBlocked}
          onHasRecord={setWorkflowHasRecord}
          onHasSavedReceipt={setWorkflowHasSavedReceipt}
          onRefreshConnection={() => void refresh(true)}
        />
        <StepScreenshotCaptureControls
          connection={state}
          connectionDisabled={busy || unknown || !!readError}
          workflowBlocked={workflowBlocked || workflowBusy || workflowHasRecord}
          onBlocked={setScreenshotBlocked}
          onHasRecord={setScreenshotHasRecord}
          onRefreshConnection={() => void refresh(true)}
        />
        {!captureHasRecord && state?.user && state.project &&
          state.organization && state.instance && !busy && !unknown && !readError && (
          <RecentContents key={JSON.stringify([state.instance.id, state.user.id, state.project.id])} connection={state} onRefreshConnection={() => void refresh(true)} />
        )}

      </div>
      {dialog === "account" && state?.user && state.instance && (
        <Dialog open onOpenChange={open => { if (!open) setDialog(null); }}>
          <DialogContent className="extension-dialog extension-account" finalFocus={finalFocus}>
            <DialogTitle>Account settings</DialogTitle>
            <DialogDescription>{state.user.name} · {state.user.email}</DialogDescription>
            <div className="extension-account-server">
              <div><strong>{state.instance.label}</strong><small>{state.instance.origin}</small></div>
              <IconButton label="Edit label" variant="ghost" disabled={disabled}
                onClick={() => { setLabel(state.instance!.label); setError(""); setDialog("label"); }}>
                <Pencil aria-hidden="true" />
              </IconButton>
            </div>
            <Button variant="ghost" disabled={busy || unknown || keepPopupOpen} onClick={openPortal}>
              <House aria-hidden="true" />Open Ossie workspace
            </Button>
            <Button variant="ghost" disabled={busy || unknown || captureBlocked}
              onClick={() => openSignout()}>
              <Unplug aria-hidden="true" />Sign out and change instance
            </Button>
            {keepPopupOpen
              ? <p>Save or discard your review edits before leaving this popup.</p>
              : captureBlocked && <p>Finish or discard the capture before switching accounts.</p>}
          </DialogContent>
        </Dialog>
      )}
      {picker && state?.user && !unknown && !captureBlocked && (
        <DestinationPicker
          key={`${state.instance?.id}:${state.user.id}:${state.organization?.id}:${picker}`}
          kind={picker}
          state={state}
          busy={busy}
          mutationError={error}
          onOpenWorkspace={openPortal}
          onSelect={(organizationId, projectId) =>
            act("selectDestination", { organizationId, projectId })
          }
          onAuthorityLost={() => {
            setPicker(null);
            void act("refresh");
          }}
          onClose={() => setPicker(null)}
          finalFocus={finalFocus}
        />
      )}
      {dialog && dialog !== "account" && state?.instance && (
        <Dialog
          open
          onOpenChange={(open) => {
            if (!open && !busy && !unknown) {
              setDialog(null);
              setError("");
            }
          }}
        >
          <DialogContent
            className="extension-dialog"
            showCloseButton={!busy && !unknown}
            finalFocus={finalFocus}
            initialFocus={dialog === "signout" ? cancelDialog : undefined}
          >
            <DialogTitle>
              {dialog === "label"
                ? "Edit instance label"
                : state.user
                  ? `Sign out of ${state.instance.label}?`
                  : "Change instance?"}
            </DialogTitle>
            <DialogDescription>
              {dialog === "label"
                ? "A local name for this connection."
                : state.user
                  ? "This signs out the extension. Your portal session stays active."
                  : `Changing from ${state.instance.label} clears this extension’s destination and pending sign-in. Approved codes expire after five minutes.`}
            </DialogDescription>
            {dialog === "label" && (
              <Field id="instance-label" label="Instance label">
                <Input
                  id="instance-label"
                  value={label}
                  disabled={busy}
                  onChange={(event) => setLabel(event.target.value)}
                />
              </Field>
            )}
            {error && (
              <p role="alert" className="field-error">
                {error}
              </p>
            )}
            {unknown && (
              <p role="status">
                Check the connection status before continuing.
              </p>
            )}
            <div className="extension-actions extension-icon-actions">
              <IconButton label="Cancel" ref={cancelDialog}
                variant="neutral"
                disabled={busy || unknown}
                onClick={() => {
                  setDialog(null);
                  setError("");
                }}
              >
                <X aria-hidden="true" />
              </IconButton>
              {unknown ? (
                <IconButton label="Check connection status" disabled={busy} onClick={() => void act("refresh")}><RefreshCw aria-hidden="true" /></IconButton>
              ) : (
                <IconButton
                  label={dialog === "label" ? "Save label" : "Sign out and change instance"}
                  variant={dialog === "signout" ? "danger" : "default"}
                  disabled={busy || captureBlocked || (dialog === "label" && !label.trim())}
                  onClick={() =>
                    void act(
                      dialog === "label" ? "label" : "signout",
                      dialog === "label" ? { label } : undefined,
                    )
                  }
                >
                  {dialog === "label" ? <Check aria-hidden="true" /> : <Unplug aria-hidden="true" />}
                </IconButton>
              )}
            </div>
          </DialogContent>
        </Dialog>
      )}
    </main>
  );
}
