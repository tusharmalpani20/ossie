import { OssieIcon } from "@ossie/brand/components";
import { appearancePresetIds, validateAppearanceChoice } from "@ossie/shared";
import { appearancePresets } from "@ossie/ui/lib/appearance";
import { useEffect, useRef, useState } from "react";
import { ArrowUpRight, ChevronDown, Unplug } from "lucide-react";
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
import { EmptyStateIllustration } from "@ossie/ui/components/empty-state-illustration";
import { InstanceConnection } from "./InstanceConnection";
import { OpenSidePanelButton } from "./OpenSidePanelButton";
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
  const [notice, setNotice] = useState("");
  const [picker, setPicker] = useState<"organization" | "project" | null>(null);
  const [dialog, setDialog] = useState<"signout" | "label" | null>(null);
  const [label, setLabel] = useState("");
  const [uncertain, setUncertain] = useState(false);
  const [connect, setConnect] = useState(false);
  const [signoutChecked, setSignoutChecked] = useState(false);
  const [workflowBlocked, setWorkflowBlocked] = useState(true);
  const [workflowHasRecord, setWorkflowHasRecord] = useState(false);
  const [workflowBusy, setWorkflowBusy] = useState(true);
  const [screenshotBlocked, setScreenshotBlocked] = useState(true);
  const [screenshotHasRecord, setScreenshotHasRecord] = useState(false);
  const captureBlocked = workflowBlocked || workflowBusy || screenshotBlocked;
  const captureHasRecord = workflowHasRecord || screenshotHasRecord;
  const [showCaptureDestination, setShowCaptureDestination] = useState(false);
  const alive = useRef(true);
  const locked = useRef(false);
  const epoch = useRef(0);
  const reads = useRef(0);
  const current = useRef(state);
  current.current = state;
  const trigger = useRef<HTMLButtonElement | null>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const unknown =
    uncertain || !!state?.exchangeUnknown || !!state?.signoutUnknown;
  function setWorking(value: boolean) {
    locked.current = value;
    if (value) {
      epoch.current++;
      reads.current++;
    }
    setBusy(value);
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
    )
      setPicker(null);
    current.current = value;
    setState(value);
    setReadError("");
    setReadErrorStatus(undefined);
    setUncertain(false);
  }
  async function refresh(background = false) {
    // A focus/poll read must never supersede the request that releases a foreground lock.
    if (background && locked.current) return;
    const sequence = ++reads.current;
    const started = epoch.current;
    try {
      const value = await request<ConnectionState>("refresh");
      if (
        !alive.current ||
        sequence !== reads.current ||
        started !== epoch.current
      )
        return;
      accept(value);
      setSignoutChecked(value.signoutUnknown);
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
  useEffect(() => {
    alive.current = true;
    void refresh();
    const focus = () => void refresh(true);
    const changed = (changes: Record<string, chrome.storage.StorageChange>, area: string) => {
      if (area === "local" && changes["ossie.connection"] && current.current?.pendingSignIn) void refresh(true);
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
  const disabled = busy || unknown || !!readError || captureBlocked;
  const showDestinationControls =
    !captureBlocked && (!captureHasRecord || showCaptureDestination);
  return (
    <main
      className="extension-popup"
      data-connection={state && !signedIn ? "signed-out" : "signed-in"}
      data-sidepanel={location.pathname.endsWith("/sidepanel.html")}
    >
      <header className="extension-header">
        <div className="extension-brand">
          <OssieIcon className="extension-mark" size={34} />
          Ossie
        </div>
        {state?.instance && (
          <IconButton
            label="Change instance"
            variant="neutral"
            disabled={busy || unknown || captureBlocked}
            onClick={(event) => openSignout(event.currentTarget)}
          >
            <Unplug aria-hidden="true" />
          </IconButton>
        )}
      </header>
      <div className="extension-content">
        {notice && <p role="status">{notice}</p>}
        {readError && (
          <div className="extension-status" data-state="error" role="alert">
            <p>{readError}</p>
            <p>
              Connection status could not be refreshed. Destination changes are
              disabled.
            </p>
            <Button disabled={busy} onClick={() => void act("refresh")}>
              Retry status check
            </Button>
            {readErrorStatus === 403 && state?.instance && (
              <Button
                variant="neutral"
                disabled={busy}
                onClick={() => void act("restoreAccess")}
              >
                Restore instance access
              </Button>
            )}
          </div>
        )}
        {!state ? (
          <>
            <h1 ref={heading} tabIndex={-1}>
              Connecting to your workspace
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
            <OpenSidePanelButton onError={setError} />
            {state.instance && <IconButton label="Open portal" variant="neutral" disabled={busy || unknown} onClick={openPortal}>
              <ArrowUpRight aria-hidden="true" />
            </IconButton>}
          </InstanceConnection>
        ) : (
          <>
            {captureHasRecord && !captureBlocked && (
              <Button
                variant="neutral"
                onClick={() => setShowCaptureDestination((value) => !value)}
                aria-expanded={showCaptureDestination}
              >
                {showCaptureDestination
                  ? "Hide destination controls"
                  : "Change destination"}
              </Button>
            )}
            {showDestinationControls && (
              <>
                <h1 ref={heading} tabIndex={-1}>
                  {state.project ? "Destination ready" : "Choose a destination"}
                </h1>
                <p>
                  Signed in as {state.user!.name} · {state.user!.email}
                </p>
                <div className="extension-context">
                  <strong>{state.instance!.label}</strong>
                  <span>{state.instance!.origin}</span>
                  <Button
                    variant="neutral"
                    disabled={disabled}
                    onClick={(event) => {
                      trigger.current = event.currentTarget;
                      setLabel(state.instance!.label);
                      setError("");
                      setDialog("label");
                    }}
                  >
                    Edit label
                  </Button>
                </div>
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
                    <Button disabled={busy} onClick={() => void act("refresh")}>
                      Check connection status
                    </Button>
                  </div>
                )}
                <section
                  className="extension-card"
                  aria-label="Selected destination"
                >
                  <h2>Destination</h2>
                  <div className="extension-actions">
                    <Button
                      className="extension-choice"
                      variant="neutral"
                      disabled={disabled}
                      onClick={(event) => {
                        trigger.current = event.currentTarget;
                        setPicker("organization");
                      }}
                    >
                      <span>
                        Organization
                        <small>
                          {state.organization?.name ?? "Choose an Organization"}
                        </small>
                      </span>
                      <ChevronDown aria-hidden="true" />
                    </Button>
                    <Button
                      className="extension-choice"
                      variant="neutral"
                      disabled={disabled || !state.organization}
                      onClick={(event) => {
                        trigger.current = event.currentTarget;
                        setPicker("project");
                      }}
                    >
                      <span>
                        Project
                        <small>
                          {state.project?.name ?? "Choose a Project"}
                        </small>
                      </span>
                      <ChevronDown aria-hidden="true" />
                    </Button>
                  </div>
                  {!state.organization && (
                    <p>Choose an Organization before choosing a Project.</p>
                  )}
                </section>
                {!state.project && (
                  <div className="extension-card extension-empty">
                    <EmptyStateIllustration kind="projects" />
                    <h2>No Project selected</h2>
                    <p>
                      Choose an authorized Project. If none is available, ask a
                      Project Owner for access or create one in the portal.
                    </p>
                    <Button
                      variant="neutral"
                      disabled={busy || unknown}
                      onClick={openPortal}
                    >
                      Open portal <ArrowUpRight aria-hidden="true" />
                    </Button>
                  </div>
                )}
              </>
            )}
          </>
        )}
        <CaptureControls
          showSidePanelButton={signedIn}
          connection={state}
          connectionDisabled={busy || unknown || !!readError}
          startBlocked={screenshotBlocked}
          onBusy={setWorkflowBusy}
          onBlocked={setWorkflowBlocked}
          onHasRecord={setWorkflowHasRecord}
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
        {location.pathname.endsWith("/sidepanel.html") && state?.user && state.project &&
          state.organization && state.instance && !busy && !unknown && !readError && (
          <RecentContents connection={state} onRefreshConnection={() => void refresh(true)} />
        )}
      </div>
      <footer className="extension-footer">
        <span>
          {state?.instance ? "One connected instance" : "No instance connected"}
        </span>
        {state?.instance && signedIn && (
          <IconButton
            label="Open portal"
            variant="neutral"
            disabled={busy || unknown}
            onClick={openPortal}
          >
            <ArrowUpRight aria-hidden="true" />
          </IconButton>
        )}
      </footer>
      {picker && state?.user && !unknown && !captureBlocked && (
        <DestinationPicker
          key={`${state.instance?.id}:${state.user.id}:${state.organization?.id}:${picker}`}
          kind={picker}
          state={state}
          busy={busy}
          mutationError={error}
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
      {dialog && state?.instance && (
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
                ? "This changes only the name shown on this device. The origin and destination stay attached to the same instance."
                : state.user
                  ? `The extension session at ${state.instance.origin} will end, and its Organization and Project choices will clear. Your portal session stays signed in. Sign out before connecting another instance.`
                  : `Change from ${state.instance.label} (${state.instance.origin}). This cancels any pending local sign-in and clears destination choices before verifying another instance. An approved one-time code expires automatically after five minutes.`}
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
                The response was not confirmed. Check this instance before
                leaving.
              </p>
            )}
            <div className="extension-actions">
              {unknown ? (
                <Button disabled={busy} onClick={() => void act("refresh")}>
                  Check connection status
                </Button>
              ) : (
                <Button
                  variant={dialog === "signout" ? "danger" : "default"}
                  disabled={busy || (dialog === "label" && !label.trim())}
                  onClick={() =>
                    void act(
                      dialog === "label" ? "label" : "signout",
                      dialog === "label" ? { label } : undefined,
                    )
                  }
                >
                  {busy
                    ? "Please wait…"
                    : dialog === "label"
                      ? "Save label"
                      : state.user
                        ? "Sign out and change instance"
                        : "Change instance"}
                </Button>
              )}
              <Button
                variant="neutral"
                disabled={busy || unknown}
                onClick={() => {
                  setDialog(null);
                  setError("");
                }}
              >
                Cancel
              </Button>
            </div>
          </DialogContent>
        </Dialog>
      )}
    </main>
  );
}
