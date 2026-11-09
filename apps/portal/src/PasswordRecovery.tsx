import { useEffect, useRef, useState, type FormEvent } from "react";
import { Button } from "@ossie/ui/components/button";
import { Field, fieldDescription } from "@ossie/ui/components/field";
import { Input, PasswordInput } from "@ossie/ui/components/input";
import { api, ApiError, formErrorMessage } from "./api";
import { EntryLayout } from "./Entry";
import { navigate } from "./navigation";
import { recoveryReturnPath, resetLinkToken } from "./password-recovery-link";

export function PasswordRecovery({ reset, onReset }: { reset: boolean; onReset: () => void }) {
  // Initializers only read the fragment: StrictMode may call them twice.
  const [token, setToken] = useState(() => reset ? resetLinkToken(location.hash) : "");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirmation, setConfirmation] = useState("");
  const [fields, setFields] = useState<Record<string, string>>({});
  const [error, setError] = useState("");
  const [pending, setPending] = useState(false);
  const [sent, setSent] = useState(false);
  const [invalid, setInvalid] = useState(reset && !token);
  const [unknown, setUnknown] = useState(false);
  const active = useRef(true);
  const generation = useRef(0);
  const request = useRef<AbortController | null>(null);
  const back = recoveryReturnPath(new URLSearchParams(location.search).get("returnTo"));
  useEffect(() => {
    active.current = true;
    const capture = () => {
      if (!reset || !location.hash) return;
      generation.current++;
      request.current?.abort();
      const next = resetLinkToken(location.hash);
      setToken(next); setInvalid(!next); setUnknown(false); setPending(false);
      setPassword(""); setConfirmation(""); setFields({}); setError("");
      // Preserve the navigation index while keeping credentials out of browser history.
      history.replaceState(history.state, "", location.pathname + location.search);
    };
    capture();
    window.addEventListener("hashchange", capture);
    return () => {
      active.current = false; generation.current++; request.current?.abort();
      window.removeEventListener("hashchange", capture);
    };
  }, [reset]);
  function showFields(next: Record<string, string>) {
    setFields(next);
    requestAnimationFrame(() => {
      if (active.current) document.getElementById(Object.keys(next)[0] ?? "")?.focus();
    });
  }
  async function submit(event: FormEvent) {
    event.preventDefault();
    if (pending || invalid || unknown) return;
    const next: Record<string, string> = {};
    if (reset) {
      if (password.length < 8 || password.length > 128) next.password = "Use 8–128 characters.";
      if (password !== confirmation) next.confirmation = "Passwords do not match.";
    } else if (email.trim().length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) next.email = "Enter a valid email address.";
    showFields(next);
    setError("");
    if (Object.keys(next).length) return;
    setPending(true);
    const controller = new AbortController();
    const current = generation.current;
    request.current = controller;
    const timer = setTimeout(() => controller.abort(), 20_000);
    try {
      await api(reset ? "/api/auth/reset-password" : "/api/auth/forgot-password",
        reset ? { token, password, confirmation } : { email: email.trim() }, controller.signal);
      if (!active.current || current !== generation.current) return;
      if (reset) {
        setToken(""); setPassword(""); setConfirmation("");
        onReset();
        navigate("/signin?updated=password", true);
      } else setSent(true);
    } catch (failure) {
      if (!active.current || current !== generation.current) return;
      const e = failure as ApiError;
      if (reset && [400, 404, 410].includes(e.status)) {
        setInvalid(true); setToken(""); setPassword(""); setConfirmation("");
      } else if (reset && (e.status === 0 || e.status >= 500)) {
        setUnknown(true); setToken(""); setPassword(""); setConfirmation("");
      } else {
        setError(formErrorMessage(e));
        showFields(e.fields ?? {});
      }
    } finally {
      clearTimeout(timer);
      if (active.current && current === generation.current) setPending(false);
    }
  }
  const passwordHelp = "Use a long, unique password of 8–128 characters.";
  return <EntryLayout signUp={false} modeLabel="Sign in" modePrompt="" onMode={() => navigate("/signin")}>
    <h2>{reset ? "Set a new password" : "Forgot your password?"}</h2>
    <p className="entry-intro">{reset
      ? "Choose a new password. This signs out your existing portal and extension sessions."
      : "Enter your account email. If it is eligible, we’ll send a link that expires in one hour."}</p>
    {invalid ? <div className="entry-form">
      <p className="ossie-alert" role="alert">This reset link is missing, expired, or already used. Request a new link to continue.</p>
      <Button onClick={() => navigate("/forgot-password")}>Request a new reset link</Button>
    </div> : unknown ? <div className="entry-form">
      <p className="ossie-alert" role="alert">We couldn’t confirm the result. Your password may have changed. Try signing in with your new password, or request a new reset link.</p>
      <Button onClick={() => navigate("/signin")}>Go to sign in</Button>
      <Button variant="neutral" onClick={() => navigate("/forgot-password")}>Request a new reset link</Button>
    </div> : sent ? <div className="entry-form">
      <p role="status">If the account is eligible, a password reset email will be sent. Check your inbox and spam folder.</p>
      <Button variant="neutral" onClick={() => { setSent(false); setError(""); }}>Use another email</Button>
    </div> : <form noValidate className="entry-form" onSubmit={submit}>
      {error && <p className="ossie-alert" role="alert">{error}</p>}
      {reset ? <>
        <Field id="password" label="New password" help={passwordHelp} error={fields.password}>
          <PasswordInput id="password" name="password" autoComplete="new-password" maxLength={128}
            required readOnly={pending} value={password} onChange={event => setPassword(event.target.value)}
            aria-invalid={!!fields.password} aria-describedby={fieldDescription("password", passwordHelp, fields.password)} />
        </Field>
        <Field id="confirmation" label="Confirm password" error={fields.confirmation}>
          <PasswordInput id="confirmation" name="confirmation" autoComplete="new-password" maxLength={128}
            required readOnly={pending} value={confirmation} onChange={event => setConfirmation(event.target.value)}
            aria-invalid={!!fields.confirmation} aria-describedby={fieldDescription("confirmation", undefined, fields.confirmation)} />
        </Field>
      </> : <Field id="email" label="Email address" error={fields.email}>
        <Input id="email" name="email" type="email" autoComplete="email" maxLength={254}
          required readOnly={pending} value={email} onChange={event => setEmail(event.target.value)}
          aria-invalid={!!fields.email} aria-describedby={fieldDescription("email", undefined, fields.email)} />
      </Field>}
      <Button type="submit" disabled={pending}>{pending ? "Please wait…" : reset ? "Reset password" : "Send reset link"}</Button>
    </form>}
    <p><button type="button" className="text-action" disabled={pending} onClick={() => navigate(back)}>Back to sign in</button></p>
  </EntryLayout>;
}
