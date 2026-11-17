import { useEffect, useRef, useState } from "react";
import { ArrowLeft, Copy, Eye, EyeOff, LogOut, RefreshCw, ShieldCheck, Trash2 } from "lucide-react";
import { IconButton } from "@ossie/ui/components/icon-button";
import { Input } from "@ossie/ui/components/input";
import { Field } from "@ossie/ui/components/field";
import { api, ApiError, type Session } from "./api";
import { Brand } from "./Entry";
import { beforeNavigateEvent, navigate } from "./navigation";
import "./extension-authorization.css";

type Authorization = {
  id: string;
  operationId: string;
  status: "ready" | "consumed" | "revoked" | "expired";
  expiresAt: string;
  codeDigest: string;
  codeChallenge: string;
  credentialDigest: string;
};
type Attempt = {
  operationId: string;
  code: string | null;
  codeDigest: string | null;
};
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const ulid = /^[0-9A-HJKMNP-TV-Z]{26}$/;
const unknownResult = (failure: unknown) =>
  !(failure instanceof ApiError) || !failure.status || failure.status >= 500;
const message = (failure: unknown) =>
  failure instanceof Error
    ? failure.message
    : "The request could not be confirmed.";

function pendingOperation(key: string): Attempt | null {
  try {
    const value = sessionStorage.getItem(key);
    return value && uuid.test(value)
      ? { operationId: value, code: null, codeDigest: null }
      : null;
  } catch {
    return null;
  }
}
async function newCode() {
  const bytes = crypto.getRandomValues(new Uint8Array(32));
  const code = btoa(String.fromCharCode(...bytes))
    .replaceAll("+", "-")
    .replaceAll("/", "_")
    .replaceAll("=", "");
  const digest = await crypto.subtle.digest(
    "SHA-256",
    new TextEncoder().encode(code),
  );
  const codeDigest = Array.from(new Uint8Array(digest), (byte) =>
    byte.toString(16).padStart(2, "0"),
  ).join("");
  return { code, codeDigest };
}

export function ExtensionAuthorization({
  route,
  user,
  sessionError,
  onSession,
  onSignOut,
  signingOut,
  onRefresh,
}: {
  route: string;
  user: NonNullable<Session["user"]>;
  sessionError: string;
  onSession: (session: Session) => void;
  onSignOut: () => void;
  signingOut: boolean;
  onRefresh: () => Promise<void>;
}) {
  const params = new URLSearchParams(route.split("?")[1]);
  const automatic = params.get("handoff") === "automatic";
  const instanceId = params.get("instanceId") || "";
  const codeChallenge = params.get("codeChallenge") || "";
  const credentialDigest = params.get("credentialDigest") || "";
  const validRequest =
    ulid.test(instanceId) &&
    /^[A-Za-z0-9_-]{42}[AEIMQUYcgkosw048]$/.test(codeChallenge) &&
    /^[0-9a-f]{64}$/.test(credentialDigest);
  const storageKey = `ossie:extension-authorization:${user.id}`;
  const attempt = useRef<Attempt | null>(pendingOperation(storageKey));
  const alive = useRef(false);
  const generation = useRef(0);
  const locked = useRef(false);
  const backgroundRead = useRef<number | null>(null);
  const clipboardSequence = useRef(0);
  const latestAuthorization = useRef<Authorization | null>(null);
  const sessionFailure = useRef(sessionError);
  sessionFailure.current = sessionError;
  const callbacks = useRef({ onSession });
  callbacks.current = { onSession };
  const [authorization, setAuthorization] = useState<Authorization | null>(
    null,
  );
  const [unconfirmed, setUnconfirmed] = useState(!!attempt.current);
  const [pending, setPending] = useState(false);
  const [checking, setChecking] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [showCode, setShowCode] = useState(true);
  const [fallbackOpen, setFallbackOpen] = useState(false);
  const [now, setNow] = useState(Date.now());
  const codeInput = useRef<HTMLInputElement>(null);
  const handoffScript = useRef<HTMLScriptElement>(null);
  const active = (sequence: number) =>
    alive.current && sequence === generation.current;
  function maskRenderedCode() {
    if (codeInput.current) codeInput.current.value = "";
    if (handoffScript.current) handoffScript.current.textContent = "";
  }
  function publishAuthorization(value: Authorization | null) {
    latestAuthorization.current = value;
    setAuthorization(value);
  }
  function retireBackgroundRead() {
    // Foreground actions may supersede a read, never an approval/revocation POST.
    if (backgroundRead.current === null) return;
    generation.current++;
    backgroundRead.current = null;
    locked.current = false;
    setChecking(false);
  }
  function clearCode() {
    if (attempt.current) {
      attempt.current.code = null;
      attempt.current.codeDigest = null;
    }
    generation.current++;
    clipboardSequence.current++;
    backgroundRead.current = null;
    locked.current = false;
    // Clear synchronously before a page can enter the browser's back/forward cache.
    maskRenderedCode();
    setPending(false);
    setChecking(false);
    if (attempt.current) setUnconfirmed(true);
    setShowCode(false);
  }
  function forgetAttempt() {
    // A consumed/revoked result must remove the handoff code immediately, while
    // keeping the in-flight status request's generation valid for its finally.
    if (attempt.current) { attempt.current.code = null; attempt.current.codeDigest = null; }
    clipboardSequence.current++;
    maskRenderedCode();
    attempt.current = null;
    try {
      sessionStorage.removeItem(storageKey);
    } catch {}
  }
  function remembered(next: Attempt) {
    // Only an operation UUID is retained. A reload must revoke a ready approval,
    // since its original code can never be recovered from server or storage.
    sessionStorage.setItem(storageKey, next.operationId);
    attempt.current = next;
  }
  function validReceipt(value: Authorization, expected: Attempt) {
    return (
      value &&
      ulid.test(value.id) &&
      value.operationId === expected.operationId &&
      ["ready", "consumed", "revoked", "expired"].includes(value.status) &&
      Number.isFinite(Date.parse(value.expiresAt)) &&
      /^[0-9a-f]{64}$/.test(value.codeDigest) &&
      (!expected.codeDigest ||
        (value.codeDigest === expected.codeDigest &&
          value.codeChallenge === codeChallenge &&
          value.credentialDigest === credentialDigest))
    );
  }
  function accept(value: Authorization, expected: Attempt) {
    if (!validReceipt(value, expected))
      throw new Error(
        "This approval does not match the extension request. Revoke the saved approval before starting again.",
      );
    publishAuthorization(value);
    setUnconfirmed(false);
    if (value.status !== "ready") {
      forgetAttempt();
      setShowCode(false);
      setNotice("");
    }
  }
  async function sameAccount(sequence: number) {
    const current = await api<Session>("/api/session");
    // A superseded background read cannot switch the current account.
    if (!active(sequence)) return false;
    if (!current.user || current.user.id !== user.id) {
      clearCode();
      callbacks.current.onSession(current);
      return false;
    }
    return true;
  }
  async function check(background = false) {
    if (!background) retireBackgroundRead();
    const expected = attempt.current;
    if (!expected || locked.current) return;
    locked.current = true;
    const sequence = generation.current;
    backgroundRead.current = background ? sequence : null;
    clipboardSequence.current++;
    maskRenderedCode();
    if (background) setChecking(true);
    else setPending(true);
    setError("");
    try {
      if (!(await sameAccount(sequence)) || !active(sequence)) return;
      const result = await api<{ authorization: Authorization | null }>(
        `/api/extension/authorizations/${expected.operationId}`,
      );
      if (!active(sequence)) return;
      if (!(await sameAccount(sequence)) || !active(sequence)) return;
      if (!result.authorization) {
        forgetAttempt();
        publishAuthorization(null);
        setUnconfirmed(false);
        setNotice(
          "No approval was committed. You can explicitly approve a new code.",
        );
      } else accept(result.authorization, expected);
    } catch (failure) {
      if (active(sequence)) {
        setUnconfirmed(true);
        setError(message(failure));
      }
    } finally {
      if (active(sequence)) {
        locked.current = false;
        backgroundRead.current = null;
        if (background) setChecking(false);
        else setPending(false);
      }
    }
  }
  async function approve() {
    if (
      !validRequest ||
      locked.current ||
      attempt.current ||
      unconfirmed ||
      sessionError
    )
      return;
    locked.current = true;
    const sequence = generation.current;
    setPending(true);
    setError("");
    setNotice("");
    publishAuthorization(null);
    try {
      if (!(await sameAccount(sequence)) || !active(sequence)) return;
      const secret = await newCode();
      if (!active(sequence)) return;
      const next = { operationId: crypto.randomUUID(), ...secret };
      try {
        remembered(next);
      } catch {
        throw new Error(
          "This browser could not save the recovery operation. Approval was not submitted. Allow session storage and try again.",
        );
      }
      setUnconfirmed(true);
      const result = await api<{ authorization: Authorization }>(
        "/api/extension/authorizations",
        {
          operationId: next.operationId,
          instanceId,
          code: next.code,
          codeChallenge,
          credentialDigest,
        },
      );
      if (!active(sequence)) return;
      if (!(await sameAccount(sequence)) || !active(sequence)) return;
      accept(result.authorization, next);
      setShowCode(true);
    } catch (failure) {
      if (!active(sequence)) return;
      if (attempt.current && unknownResult(failure)) {
        setUnconfirmed(true);
        setError(
          "Approval is unconfirmed. Check its status before using a code or approving again.",
        );
      } else if (attempt.current) {
        // Even a definite rejection can be an operation conflict. Reconcile the
        // exact operation rather than replacing it while a ready code may exist.
        setUnconfirmed(true);
        setError(message(failure));
      } else setError(message(failure));
    } finally {
      if (sequence === generation.current) locked.current = false;
      if (active(sequence)) setPending(false);
    }
  }
  async function revoke() {
    retireBackgroundRead();
    const expected = attempt.current;
    if (!expected || locked.current) return;
    locked.current = true;
    const sequence = generation.current;
    setPending(true);
    setError("");
    setShowCode(false);
    clipboardSequence.current++;
    // Removing every rendered/memory copy immediately fences an uncertain revoke.
    maskRenderedCode();
    expected.code = null;
    expected.codeDigest = null;
    try {
      if (!(await sameAccount(sequence)) || !active(sequence)) return;
      const result = await api<{ authorization: Authorization }>(
        `/api/extension/authorizations/${expected.operationId}/revoke`,
        {},
      );
      if (!active(sequence)) return;
      // A restored operation can belong to an older proof request. Revocation is
      // actor-scoped and safe; do not require the current query's proof to revoke it.
      if (
        !result.authorization ||
        result.authorization.operationId !== expected.operationId ||
        result.authorization.status !== "revoked"
      )
        throw new Error(
          "Revocation could not be confirmed. Check approval status.",
        );
      forgetAttempt();
      publishAuthorization(result.authorization);
      setUnconfirmed(false);
      setNotice(
        automatic ? "" : "The previous code was revoked. Approve again to create a new code.",
      );
    } catch (failure) {
      if (active(sequence)) {
        setUnconfirmed(true);
        setError(
          "Revocation is unconfirmed. Check approval status before starting again. " +
            message(failure),
        );
      }
    } finally {
      if (sequence === generation.current) locked.current = false;
      if (active(sequence)) setPending(false);
    }
  }
  useEffect(() => {
    alive.current = true;
    if (attempt.current) void check();
    const clear = () => clearCode();
    const restore = (event: PageTransitionEvent) => {
      // A restored page checks its retained operation; it never replays a POST.
      if (event.persisted && attempt.current) void check();
    };
    window.addEventListener("pagehide", clear);
    window.addEventListener(beforeNavigateEvent, clear);
    window.addEventListener("pageshow", restore);
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => {
      alive.current = false;
      generation.current++;
      locked.current = false;
      backgroundRead.current = null;
      if (attempt.current) {
        attempt.current.code = null;
        attempt.current.codeDigest = null;
      }
      window.removeEventListener("pagehide", clear);
      window.removeEventListener(beforeNavigateEvent, clear);
      window.removeEventListener("pageshow", restore);
      clearInterval(timer);
    };
  }, []);
  const expired = !!authorization && Date.parse(authorization.expiresAt) <= now;
  const ready =
    authorization?.status === "ready" &&
    !expired &&
    !unconfirmed &&
    !sessionError &&
    !!attempt.current?.code;
  const usable = ready && !pending && !checking;
  const lostCode = !!attempt.current && !attempt.current.code;
  const restartAutomatic = automatic && (lostCode || authorization?.status === "revoked" ||
    authorization?.status === "expired" || authorization?.status === "ready" && expired);
  const currentProof = validRequest && !!authorization &&
    !!attempt.current?.codeDigest && validReceipt(authorization, attempt.current);
  const automaticReady = automatic && ready && currentProof;
  const handoffReady = automaticReady && usable;
  useEffect(() => {
    if (!handoffReady || error || fallbackOpen) return;
    // Manual fallback stays usable while open; a foreground check otherwise
    // intentionally masks the code until this same approval is confirmed again.
    const timer = window.setInterval(() => { void check(true); }, 2000);
    return () => window.clearInterval(timer);
  }, [handoffReady, error, fallbackOpen, authorization?.id, authorization?.expiresAt]);
  async function copyCode() {
    if (!usable || locked.current || !attempt.current?.code) return;
    const sequence = generation.current;
    const expected = attempt.current, code = expected.code!;
    const receipt = latestAuthorization.current;
    const copy = ++clipboardSequence.current;
    const currentCopy = () => active(sequence) && clipboardSequence.current === copy &&
      attempt.current === expected && expected.code === code &&
      latestAuthorization.current === receipt && receipt?.status === "ready" &&
      Date.parse(receipt.expiresAt) > Date.now() && !sessionFailure.current;
    try {
      await navigator.clipboard.writeText(code);
      if (currentCopy())
        setNotice(
          "Code copied. Paste it into the Ossie extension for this instance.",
        );
    } catch {
      if (currentCopy()) {
        setShowCode(true);
        setError(
          "Clipboard access was unavailable. Select and copy the code manually.",
        );
        requestAnimationFrame(() => {
          if (currentCopy()) {
            codeInput.current?.focus();
            codeInput.current?.select();
          }
        });
      }
    }
  }
  const fallbackCode = usable ? <>
    {!automatic && <h2>One-time sign-in code</h2>}
    <p>Expires at {new Date(authorization!.expiresAt).toLocaleTimeString()}. Copy before leaving; this code cannot be recovered after reload.</p>
    <Field id="extension-approval-code" label="Sign-in code">
      <Input ref={codeInput} id="extension-approval-code" readOnly value={attempt.current!.code!} type={showCode ? "text" : "password"} autoComplete="off" spellCheck={false} />
    </Field>
    <div className="extension-approval-actions">
      <IconButton label="Copy code" onClick={() => void copyCode()}><Copy aria-hidden="true" /></IconButton>
      <IconButton label={showCode ? "Hide code" : "Show code"} variant="neutral" onClick={() => setShowCode((value) => !value)}>
        {showCode ? <EyeOff aria-hidden="true" /> : <Eye aria-hidden="true" />}
      </IconButton>
    </div>
    <p className="extension-approval-help">Keep this code private. It works only for this extension request and expires after five minutes.</p>
  </> : null;
  return (
    <div className="extension-authorization">
      <header className="workspace-header">
        <Brand />
        <IconButton label="Sign out" variant="neutral" disabled={pending || signingOut} onClick={() => { clearCode(); onSignOut(); }}><LogOut aria-hidden="true" /></IconButton>
      </header>
      <main className="extension-approval-card">
        <div className="extension-approval-heading"><span className="extension-approval-icon"><ShieldCheck aria-hidden="true" /></span><h1>{authorization?.status === "consumed" ? "Extension connected" : "Connect the Ossie extension"}</h1></div>
        {validRequest && authorization?.status !== "consumed" && <p>{automatic ? "Approve to connect. No code to copy." : "Approve this request to connect the extension to your account."}</p>}
        <dl className="extension-approval-context">
          <div><dt>Instance</dt><dd>{location.origin}</dd></div>
          <div><dt>Account</dt><dd>{user.name}<span>{user.email}</span></dd></div>
        </dl>
        {authorization?.status !== "consumed" && <>
          <p>The extension gets its own sign-in and access to your authorized Organizations and Projects. Portal sign-out does not sign out the extension.</p>
          <p className="extension-approval-consent">Only approve a request you started in Ossie. Capture requires a separate action.</p>
        </>}
        {!validRequest && <p className="ossie-alert" role="alert">This extension request is incomplete or invalid. Return to the extension and open a new sign-in request.</p>}
        {sessionError && <div className="ossie-alert" role="alert">
          Your current account could not be refreshed. {sessionError}
          <IconButton label="Check account" variant="neutral" disabled={pending} onClick={() => void onRefresh()}><RefreshCw aria-hidden="true" /></IconButton>
        </div>}
        {error && <p className="ossie-alert" role="alert">{error}</p>}
        {notice && <p role="status">{notice}</p>}
        {pending && <p role="status">Checking with this instance…</p>}
        {checking && fallbackOpen && <p role="status">Checking approval status…</p>}
        {handoffReady && <script ref={handoffScript} type="application/json" data-ossie-extension-approval>{JSON.stringify({
          code: attempt.current!.code, instanceId, codeChallenge, credentialDigest, expiresAt: authorization!.expiresAt,
        })}</script>}
        {(automatic ? automaticReady : usable) && <section className="extension-approved-code" aria-busy={checking}>
          {automatic ? <>
            <p className="extension-approval-success" role="status">Approved. Return to the extension.</p>
            <details className="extension-code-fallback" open={fallbackOpen} onToggle={event => setFallbackOpen(event.currentTarget.open)}>
              <summary>Use a sign-in code instead</summary>{fallbackCode}
            </details>
          </> : fallbackCode}
        </section>}
        {!pending && authorization?.status === "consumed" && <p role="status">Choose a destination in the extension.</p>}
        {!pending && (authorization?.status === "expired" || (authorization?.status === "ready" && expired)) && <p role="status">{automatic ? "This code expired." : "This code expired. Check its status before approving a replacement."}</p>}
        {!pending && authorization?.status === "revoked" && <p role="status">This code was revoked and can no longer sign in.</p>}
        {lostCode && <p>The code is no longer available. Revoke this approval before creating another.</p>}
        {restartAutomatic && <p>Reopen sign-in from the extension.</p>}
        <footer className="extension-approval-actions extension-approval-footer">
          <IconButton label="Back to Ossie" variant="neutral" disabled={pending} onClick={() => navigate("/")}><ArrowLeft aria-hidden="true" /></IconButton>
          {!attempt.current && !unconfirmed && validRequest && !restartAutomatic && authorization?.status !== "consumed" && <IconButton label="Approve extension access" disabled={pending || signingOut || !!sessionError} onClick={() => void approve()}><ShieldCheck aria-hidden="true" /></IconButton>}
          {attempt.current && <IconButton label="Check approval status" disabled={pending || signingOut} variant="neutral" onClick={() => void check()}><RefreshCw aria-hidden="true" /></IconButton>}
          {attempt.current && <IconButton label="Revoke this approval" disabled={pending || signingOut} variant="danger" onClick={() => void revoke()}><Trash2 aria-hidden="true" /></IconButton>}
        </footer>
      </main>
    </div>
  );
}
