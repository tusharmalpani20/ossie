import { useRef, useState } from "react";
import { Button } from "@ossie/ui/components/button";
import { Input } from "@ossie/ui/components/input";
import { Field, fieldDescription } from "@ossie/ui/components/field";
import { EmptyStateIllustration } from "@ossie/ui/components/empty-state-illustration";
import {
  connectionError,
  connectionStatus,
  type ConnectionState,
} from "./extension-types";
import { verifyInstance, normalizeInstanceOrigin } from "./runtime-client";

type Props = {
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
  onChange: () => void;
};

/** Verification is distinct from approval and activating an extension session. */
export function InstanceConnection({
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
  onChange,
}: Props) {
  const [url, setUrl] = useState("");
  const [validation, setValidation] = useState("");
  const [failure, setFailure] = useState("");
  const [failureStatus, setFailureStatus] = useState<number>();
  const [normalization, setNormalization] = useState("");
  const [code, setCode] = useState("");
  const input = useRef<HTMLInputElement>(null);
  const instance = state.instance;
  const urlHelp = validation
    ? undefined
    : "HTTPS required; localhost may use HTTP. Paths and queries are removed.";
  async function verify() {
    setValidation("");
    setFailure("");
    setNormalization("");
    let normalized: ReturnType<typeof normalizeInstanceOrigin>;
    try {
      normalized = normalizeInstanceOrigin(url);
    } catch (reason) {
      setValidation(connectionError(reason));
      input.current?.focus();
      return;
    }
    if (normalized.removedPath)
      setNormalization(
        `Paths, queries and fragments were removed. Verifying ${normalized.origin}.`,
      );
    onBusy(true);
    try {
      // Calling this from the click handler preserves the optional-host-permission gesture.
      const value = await verifyInstance(normalized.origin);
      onState(value);
    } catch (reason) {
      setFailure(connectionError(reason));
      setFailureStatus(connectionStatus(reason));
    } finally {
      onBusy(false);
    }
  }
  if (!instance || connect)
    return (
      <>
        <h1>Connect an Ossie instance</h1>
        <p>
          One instance at a time. Sign out before connecting a different
          deployment.
        </p>
        <div className="extension-status">
          {instance
            ? `Not signed in · previously verified ${instance.origin}`
            : "No instance connected"}
        </div>
        <form
          noValidate
          className="extension-card extension-connect"
          onSubmit={(event) => {
            event.preventDefault();
            void verify();
          }}
        >
          <h2>Instance address</h2>
          <Field
            id="instance-url"
            label="Instance URL"
            help={urlHelp}
            error={validation}
          >
            <Input
              ref={input}
              id="instance-url"
              type="url"
              value={url}
              placeholder="https://your-ossie.example"
              disabled={busy}
              aria-invalid={!!validation}
              aria-describedby={fieldDescription(
                "instance-url",
                urlHelp,
                validation,
              )}
              onChange={(event) => {
                setUrl(event.target.value);
                setValidation("");
                setFailure("");
              }}
            />
          </Field>
          {normalization && <p role="status">{normalization}</p>}
          {busy && (
            <div className="extension-status" role="status">
              <strong>Verifying instance…</strong>
              <p>Checking this exact origin. Sign-in has not started.</p>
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
              <p>
                No instance is connected. Correct the URL or retry verification.
              </p>
            </div>
          )}
          <div className="extension-actions">
            <Button type="submit" disabled={busy || !url.trim()}>
              {busy
                ? "Verifying…"
                : failure
                  ? "Retry verification"
                  : "Verify instance"}
            </Button>
          </div>
        </form>
      </>
    );
  return (
    <>
      <h1>Sign in to {instance.label}</h1>
      <p>
        This instance is verified. Sign in before choosing one of its
        Organizations and Projects.
      </p>
      <div className="extension-context">
        <strong>{instance.label}</strong>
        <span>{instance.origin}</span>
        <span>Compatible Ossie instance · not signed in</span>
      </div>
      {!state.pendingSignIn && !unknown && (
        <div className="extension-empty">
          <EmptyStateIllustration kind="permission" />
        </div>
      )}
      {state.pendingSignIn && (
        <form
          className="extension-card"
          onSubmit={(event) => {
            event.preventDefault();
            void onAction("exchange", { code }).then(() => setCode(""));
          }}
        >
          <h2>Complete sign-in</h2>
          <p>
            Approve access in the portal, then paste its five-minute one-time
            code here. Portal sign-in and extension sign-in are separate.
          </p>
          <Field
            id="extension-code"
            label="One-time code"
            help="The code belongs to this instance and this sign-in attempt."
          >
            <Input
              id="extension-code"
              className="extension-code"
              type="password"
              autoComplete="off"
              value={code}
              disabled={busy || unknown}
              aria-describedby="extension-code-help"
              onChange={(event) => setCode(event.target.value)}
            />
          </Field>
          <div className="extension-actions">
            <Button
              type="submit"
              disabled={busy || unknown || permissionDenied || !code.trim()}
            >
              {busy ? "Signing in…" : "Complete sign-in"}
            </Button>
          </div>
        </form>
      )}
      {unknown && (
        <div className="extension-status" role="status">
          <strong>
            {state.signoutUnknown
              ? "Sign-out needs a status check"
              : "Sign-in needs a status check"}
          </strong>
          <p>
            The response was not confirmed. Check this instance before repeating
            sign-in or sign-out, or changing the connection.
          </p>
        </div>
      )}
      {error && (
        <div className="extension-status" data-state="error" role="alert">
          {error}
        </div>
      )}
      <div className="extension-actions">
        {(permissionDenied || state.signoutUnknown) && (
          <Button variant="neutral" disabled={busy} onClick={onRestoreAccess}>
            Restore instance access
          </Button>
        )}
        {unknown ? (
          <Button disabled={busy} onClick={() => void onAction("refresh")}>
            Check connection status
          </Button>
        ) : (
          <Button
            disabled={busy || permissionDenied}
            onClick={() => void onAction("startSignIn")}
          >
            {state.pendingSignIn
              ? "Reopen portal approval"
              : `Sign in to ${instance.label}`}
          </Button>
        )}
        {state.signoutUnknown && signoutChecked && (
          <Button
            variant="danger"
            disabled={busy}
            onClick={() => void onAction("signout")}
          >
            Retry sign-out of {instance.label}
          </Button>
        )}
        <Button variant="neutral" disabled={busy || unknown} onClick={onChange}>
          Use another URL
        </Button>
      </div>
    </>
  );
}
