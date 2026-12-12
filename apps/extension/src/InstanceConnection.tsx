import { useEffect, useRef, useState, type ReactNode } from "react";
import { Button } from "@ossie/ui/components/button";
import { IconButton } from "@ossie/ui/components/icon-button";
import { LogIn, LogOut, RefreshCw, ShieldCheck } from "lucide-react";
import { Input } from "@ossie/ui/components/input";
import { Field, fieldDescription } from "@ossie/ui/components/field";
import {
  connectionError,
  connectionStatus,
  type ConnectionState,
} from "./extension-types";
import { verifyInstance, normalizeInstanceOrigin } from "./runtime-client";
import { pendingVerification, type VerificationReturn } from "./verification-return";

const hosted = "https://app.ossie.io";

type Props = {
  children?: ReactNode;
  state: ConnectionState;
  connect: boolean;
  unknown: boolean;
  signoutChecked: boolean;
  busy: boolean;
  error: string;
  permissionDenied: boolean;
  onRestoreAccess: () => void;
  onBusy: (value: boolean) => void;
  onState: (value: ConnectionState) => void;
  onAction: (
    action: "startSignIn" | "exchange" | "refresh" | "signout",
    args?: Record<string, unknown>,
  ) => Promise<void>;
};

/** Verification is distinct from approval and activating an extension session. */
export function InstanceConnection({
  children,
  state,
  connect,
  unknown,
  signoutChecked,
  busy,
  error,
  permissionDenied,
  onRestoreAccess,
  onBusy,
  onState,
  onAction,
}: Props) {
  const [custom, setCustom] = useState(connect);
  const [url, setUrl] = useState("");
  const [validation, setValidation] = useState("");
  const [failure, setFailure] = useState("");
  const [failureStatus, setFailureStatus] = useState<number>();
  const [normalization, setNormalization] = useState("");
  const [verificationPhase, setVerificationPhase] = useState<"permission" | "discovery">();
  const [code, setCode] = useState("");
  const input = useRef<HTMLInputElement>(null);
  const instance = state.instance;
  const [returning, setReturning] = useState(false);
  const started = useRef(false);
  const popup = typeof document !== "undefined" && document.documentElement.classList.contains("extension-action-popup");
  useEffect(() => {
    if (!popup || busy || unknown || started.current) return;
    let current = true;
    void pendingVerification(state).then(record => {
      if (!current || !record || started.current) return;
      setReturning(true);
      setCustom(record.origin !== hosted);
      setUrl(record.origin);
      void verify(record);
    });
    return () => { current = false; };
  }, [popup, busy, unknown, state]);
  async function verify(resume?: VerificationReturn) {
    started.current = true;
    setValidation("");
    setFailure("");
    setNormalization("");
    let normalized: ReturnType<typeof normalizeInstanceOrigin>;
    try {
      normalized = normalizeInstanceOrigin(resume?.origin ?? (custom ? url : hosted));
    } catch (reason) {
      setValidation(connectionError(reason));
      input.current?.focus();
      return;
    }
    if (normalized.removedPath)
      setNormalization(
        `Using ${normalized.origin}.`,
      );
    onBusy(true);
    setVerificationPhase(resume ? "discovery" : "permission");
    try {
      // Calling this from the click handler preserves the optional-host-permission gesture.
      const value = await verifyInstance(normalized.origin, () => setVerificationPhase("discovery"),
        popup ? { previous: instance?.origin ?? null, resume } : undefined);
      setReturning(false);
      onState(value);
    } catch (reason) {
      const status = connectionStatus(reason);
      const message = connectionError(reason);
      // Verification only checks reachability. The generic broker message also
      // serves writes, where the outcome may need checking before retrying.
      setFailure(status === 0 && message === "The instance could not confirm the result. Retry or check this same instance."
        ? "Check the Ossie URL and make sure the instance is running."
        : message);
      setFailureStatus(status);
    } finally {
      setVerificationPhase(undefined);
      onBusy(false);
    }
  }
  if (!instance || connect || (returning && !state.pendingSignIn && !unknown))
    return (
      <>
        <h1>Connect to Ossie</h1>
        <p>Record a workflow as a step-by-step Document or an interactive Demo.</p>
        {instance && (
          <div className="extension-status">
            Current address · {instance.origin}
          </div>
        )}
        <form
          noValidate
          className="extension-connect"
          onSubmit={(event) => {
            event.preventDefault();
            void verify();
          }}
        >
          {custom && <Field
            id="instance-url"
            label="Ossie URL"
            error={validation}
          >
            <Input
              ref={input}
              id="instance-url"
              type="url"
              autoFocus={!returning}
              value={url}
              placeholder="https://your-ossie.example"
              disabled={busy}
              aria-invalid={!!validation}
              aria-describedby={fieldDescription(
                "instance-url",
                undefined,
                validation,
              )}
              onChange={(event) => {
                started.current = true;
                setUrl(event.target.value);
                setValidation("");
                setFailure("");
              }}
            />
          </Field>}
          {normalization && <p role="status">{normalization}</p>}
          {verificationPhase && (
            <div className="extension-status" role="status">
              <strong>{verificationPhase === "permission" ? "Allow access in Chrome" : "Verifying instance…"}</strong>
            </div>
          )}
          {failure && (
            <div className="extension-status" data-state="error" role="alert">
              <strong>
                {failureStatus === 422
                  ? "Instance not compatible"
                  : failureStatus === 403
                    ? "Instance access is needed"
                    : "Could not reach the instance"}
              </strong>
              <p>{failure}</p>
            </div>
          )}
          {error && !failure && <p className="field-error" role="alert">{error}</p>}
          <div className="extension-actions">
            <Button type="submit" disabled={busy || (custom && !url.trim())}>
              <ShieldCheck aria-hidden="true" />
              {busy ? "Connecting…" : failure ? "Retry verification" :
                custom ? "Verify instance" : "Continue with app.ossie.io"}
            </Button>
            <Button variant="ghost" type="button" disabled={busy}
              onClick={() => {
                started.current = true;
                setCustom(!custom);
                setValidation("");
                setFailure("");
                setNormalization("");
              }}>
              {custom ? "Use app.ossie.io" : "Use a custom server"}
            </Button>
          </div>
        </form>
      </>
    );
  return (
    <>
      <h1>Sign in</h1>
      <div className="extension-context">
        <strong>{instance.label}</strong>
        <span>{instance.origin}</span>
      </div>
      {state.pendingSignIn && (
        <>
        <p>Approve access in your browser.</p>
        <details className="extension-code-fallback">
          <summary>Use a sign-in code instead</summary>
        <form
          className="extension-card"
          onSubmit={(event) => {
            event.preventDefault();
            void onAction("exchange", { code }).then(() => setCode(""));
          }}
        >
          <Field
            id="extension-code"
            label="One-time code"
          >
            <Input
              id="extension-code"
              className="extension-code"
              type="password"
              autoComplete="off"
              value={code}
              disabled={busy || unknown}
              onChange={(event) => setCode(event.target.value)}
            />
          </Field>
          <div className="extension-actions extension-icon-actions">
            <IconButton
              label={busy ? "Signing in…" : "Complete sign-in"}
              type="submit"
              disabled={busy || unknown || permissionDenied || !code.trim()}
            >
              <LogIn aria-hidden="true" />
            </IconButton>
          </div>
        </form>
        </details>
        </>
      )}
      {unknown && (
        <div className="extension-status" role="status">
          <strong>
            {state.signoutUnknown
              ? "Sign-out needs a status check"
              : "Sign-in needs a status check"}
          </strong>
          <p>
            Check the connection status before trying again.
          </p>
        </div>
      )}
      {error && (
        <div className="extension-status" data-state="error" role="alert">
          {error}
        </div>
      )}
      <div className="extension-icon-actions extension-signin-actions">
        {(permissionDenied || state.signoutUnknown) && (
          <IconButton label="Restore instance access" variant="neutral" disabled={busy} onClick={onRestoreAccess}>
            <ShieldCheck aria-hidden="true" />
          </IconButton>
        )}
        {unknown ? (
          <IconButton label="Check connection status" disabled={busy} onClick={() => void onAction("refresh")}>
            <RefreshCw aria-hidden="true" />
          </IconButton>
        ) : (
          <Button
            aria-label={state.pendingSignIn ? "Reopen portal approval" : `Sign in to ${instance.label}`}
            disabled={busy || permissionDenied}
            onClick={() => void onAction("startSignIn")}
          >
            <LogIn aria-hidden="true" />
            {state.pendingSignIn ? "Reopen approval" : "Sign in"}
          </Button>
        )}
        {state.signoutUnknown && signoutChecked && (
          <IconButton
            label={`Retry sign-out of ${instance.label}`}
            variant="danger"
            disabled={busy}
            onClick={() => void onAction("signout")}
          >
            <LogOut aria-hidden="true" />
          </IconButton>
        )}
        {children}
      </div>
    </>
  );
}
