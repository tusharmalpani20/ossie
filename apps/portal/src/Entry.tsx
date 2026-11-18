import { BrandFavicon, OssieIcon } from "@ossie/brand/components";
import { useState, type FormEvent, type ReactNode } from "react";
import { ArrowRight, BookOpen, MousePointer2, Share2 } from "lucide-react";
import { Button } from "@ossie/ui/components/button";
import { Input, PasswordInput } from "@ossie/ui/components/input";
import { Field, fieldDescription } from "@ossie/ui/components/field";
import { EmptyStateIllustration } from "@ossie/ui/components/empty-state-illustration";
import { api, ApiError, formErrorMessage, type Session } from "./api";
import { navigate } from "./navigation";

export function Brand({ onNavigate }: { onNavigate?: () => void } = {}) {
  return (
    <a className="entry-brand" href="/" aria-label="Ossie home" onClick={event => {
      // Workspace home participates in the editor's navigation guard; opening
      // a separate tab keeps the normal link behavior and current work intact.
      if (onNavigate && !event.defaultPrevented && event.button === 0 &&
          !event.metaKey && !event.ctrlKey && !event.shiftKey && !event.altKey) {
        event.preventDefault();
        onNavigate();
      }
    }}>
      <OssieIcon className="ossie-brand-icon" /><BrandFavicon />
      <span>Ossie</span>
    </a>
  );
}

export function EntryLayout({
  signUp,
  onMode,
  modeLabel,
  modePrompt,
  children,
}: {
  signUp: boolean;
  onMode?: () => void;
  modeLabel?: string;
  modePrompt?: string;
  children: ReactNode;
}) {
  return (
    <main className="entry-layout">
      <aside className="entry-story">
        <Brand />
        <div className="entry-story-content">
          <h1>
            {signUp ? (
              <>
                Capture it. Shape it.
                <br />
                <span>Share it.</span>
              </>
            ) : (
              <>
                Pick up where <span>you left off.</span>
              </>
            )}
          </h1>
          <p>
            {signUp
              ? "Turn the steps you take into a clear Document or a guided Demo your team can use again."
              : "Your Projects, Documents, and guided Demos are ready when you are."}
          </p>
          <div className="entry-story-cards">
            {[
              [MousePointer2, "Capture", "Record browser steps"],
              [BookOpen, "Create", "Document or Demo"],
              [Share2, "Share", "Publish when ready"],
            ].map(([Icon, title, copy]) => {
              const Illustration = Icon as typeof MousePointer2;
              return (
                <div key={String(title)}>
                  <Illustration size={18} />
                  <strong>{String(title)}</strong>
                  <small>{String(copy)}</small>
                </div>
              );
            })}
          </div>
        </div>
        <small className="entry-story-footer">
          One place for your team's workflows.
        </small>
      </aside>
      <section className="entry-form-panel">
        <header>
          <div className="mobile-brand">
            <Brand />
          </div>
          {onMode && <span>
            {modePrompt ?? (signUp ? "Already have an account?" : "New to Ossie?")}{" "}
            <button type="button" className="text-action" onClick={onMode}>
              {modeLabel ?? (signUp ? "Sign in" : "Create account")}
            </button>
          </span>}
        </header>
        <div className="entry-form-content">{children}</div>
        <footer>Ossie keeps each Organization's Projects separate.</footer>
      </section>
    </main>
  );
}

export function AccountEntry({
  onSession,
  initialSignUp = true,
  passwordUpdated = false,
  signInDescription,
  allowSignUp = true,
}: {
  onSession: (session: Session) => void;
  initialSignUp?: boolean;
  passwordUpdated?: boolean;
  signInDescription?: string;
  allowSignUp?: boolean;
}) {
  const [signUp, setSignUp] = useState(initialSignUp && allowSignUp);
  const [values, setValues] = useState({
    name: "",
    email: "",
    password: "",
    confirmation: "",
  });
  const [fields, setFields] = useState<Record<string, string>>({});
  const [error, setError] = useState("");
  const [pending, setPending] = useState(false);
  const [unknown, setUnknown] = useState(false);
  function showFields(errors: Record<string, string>) {
    setFields(errors);
    requestAnimationFrame(() =>
      document.getElementById(Object.keys(errors)[0])?.focus(),
    );
  }
  async function submit(event: FormEvent) {
    event.preventDefault();
    if (pending || unknown) return;
    const invalid: Record<string, string> = {};
    if (signUp && !values.name.trim()) invalid.name = "Enter your name.";
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(values.email.trim()))
      invalid.email = "Enter a valid email address.";
    if (
      !values.password ||
      (signUp && (values.password.length < 8 || values.password.length > 128))
    )
      invalid.password = signUp
        ? "Use 8–128 characters."
        : "Enter your password.";
    if (signUp && values.password !== values.confirmation)
      invalid.confirmation = "Passwords do not match.";
    showFields(invalid);
    setError("");
    if (Object.keys(invalid).length) return;
    setPending(true);
    try {
      onSession(
        await api<Session>(
          signUp ? "/api/auth/signup" : "/api/auth/signin",
          values,
        ),
      );
    } catch (e) {
      const failure = e as ApiError;
      setError(formErrorMessage(failure));
      showFields(failure.fields || {});
      setUnknown(failure.status === 0 || failure.status >= 500);
    } finally {
      setPending(false);
    }
  }
  async function checkResult() {
    setPending(true);
    try {
      const result = await api<Session>("/api/session");
      if (result.user) onSession(result);
      else {
        setUnknown(false);
        setSignUp(false);
        setError(
          "No signed-in session was found. Sign in with these credentials to check whether the account was created.",
        );
      }
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setPending(false);
    }
  }
  function field(
    id: keyof typeof values,
    label: string,
    type = "text",
    help?: string,
  ) {
    const Control = type === "password" ? PasswordInput : Input;
    return (
      <Field id={id} label={label} help={help} error={fields[id]}>
        <Control
          {...(type === "password" ? {} : { type })}
          id={id}
          name={id}
          value={values[id]}
          maxLength={id === "name" ? 120 : id === "email" ? 254 : 128}
          autoComplete={
            id === "name"
              ? "name"
              : id === "email"
                ? "email"
                : signUp
                  ? "new-password"
                  : "current-password"
          }
          required
          readOnly={pending}
          aria-invalid={!!fields[id]}
          aria-describedby={fieldDescription(id, help, fields[id])}
          onChange={(e) => setValues({ ...values, [id]: e.target.value })}
        />
      </Field>
    );
  }
  return (
    <EntryLayout
      signUp={signUp}
      onMode={allowSignUp ? () => {
        setSignUp(!signUp);
        setFields({});
        setError("");
        setUnknown(false);
      } : undefined}
    >
      <h2>{signUp ? "Create your account" : "Sign in"}</h2>
      <p className="entry-intro">
        {signUp
          ? "Start with your own Organization, or accept an invitation after signing up."
          : signInDescription ?? "Continue to your work. If you followed an invitation, we'll return you to it after sign-in."}
      </p>
      <div className="entry-mobile-summary">
        Capture → Document or Demo → Share
      </div>
      {passwordUpdated && <p role="status">Your password has been reset. Sign in with your new password.</p>}
      <form noValidate onSubmit={submit} className="entry-form">
        {error && (
          <div className="ossie-alert" role="alert">
            {error}
          </div>
        )}
        {signUp && field("name", "Your name")}
        {field("email", "Email address", "email")}
        {field(
          "password",
          "Password",
          "password",
          signUp
            ? "Use a long, unique password of 8–128 characters."
            : undefined,
        )}
        {signUp && field("confirmation", "Confirm password", "password")}
        {!signUp && (
          <button type="button" className="text-action" disabled={pending}
            onClick={() => navigate(`/forgot-password?returnTo=${encodeURIComponent(location.pathname + location.search)}`)}>
            Forgot your password?
          </button>
        )}
        {unknown ? (
          <Button type="button" disabled={pending} onClick={checkResult}>
            {pending ? "Checking account…" : "Check account status"}
          </Button>
        ) : (
          <Button type="submit" disabled={pending}>
            {pending
              ? signUp
                ? "Creating account…"
                : "Signing in…"
              : signUp
                ? "Create account"
                : "Sign in"}
            <ArrowRight aria-hidden="true" />
          </Button>
        )}
        <small>
          {signUp
            ? "Publishing and sharing stay under your control."
            : "Need access to a team? Ask its Admin for an invitation link."}
        </small>
      </form>
    </EntryLayout>
  );
}

export function OrganizationEntry({
  onSession,
  onCancel,
}: {
  onSession: (s: Session) => void;
  onCancel?: () => void;
}) {
  const [name, setName] = useState("");
  const [slug, setSlug] = useState("");
  const [editedSlug, setEditedSlug] = useState(false);
  const [attempt, setAttempt] = useState<{ name: string; slug: string } | null>(
    null,
  );
  const [fields, setFields] = useState<Record<string, string>>({});
  const [error, setError] = useState("");
  const [pending, setPending] = useState(false);
  const [unknown, setUnknown] = useState(false);
  async function submit(e: FormEvent) {
    e.preventDefault();
    if (pending || unknown) return;
    setAttempt({ name: name.trim(), slug: slug.trim().toLowerCase() });
    setPending(true);
    setError("");
    setFields({});
    try {
      onSession(await api<Session>("/api/organizations", { name, slug }));
    } catch (e) {
      const failure = e as ApiError;
      setError(formErrorMessage(failure));
      setFields(failure.fields || {});
      setUnknown(!failure.status || failure.status >= 500);
      requestAnimationFrame(() =>
        document.getElementById(Object.keys(failure.fields || {})[0])?.focus(),
      );
    } finally {
      setPending(false);
    }
  }
  async function check() {
    setPending(true);
    try {
      const session = await api<Session>("/api/session");
      const match = session.organizations.find(
        (o) => o.slug === attempt?.slug && o.name === attempt?.name,
      );
      if (match)
        onSession(
          await api<Session>("/api/organizations/select", {
            organizationId: match.id,
          }),
        );
      else {
        setUnknown(false);
        setError(
          "This Organization was not found in your account. Review the values and try again.",
        );
      }
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setPending(false);
    }
  }
  return (
    <div className="organization-entry">
      <header className="workspace-header">
        <Brand />
        <span>Account ready · Organization setup</span>
      </header>
      <main className="organization-setup">
        <section>
          <h1>
            Give your space
            <br />a name.
          </h1>
          <p>
            Your Organization keeps its people, Projects, and shared work
            together. You can create another one later.
          </p>
          <form className="entry-form" onSubmit={submit} noValidate>
            {error && (
              <div className="ossie-alert" role="alert">
                {error}
              </div>
            )}
            <Field id="name" label="Organization name" error={fields.name}>
              <Input
                id="name"
                value={name}
                maxLength={120}
                readOnly={pending || unknown}
                aria-invalid={!!fields.name}
                aria-describedby={fieldDescription(
                  "name",
                  undefined,
                  fields.name,
                )}
                onChange={(e) => {
                  setName(e.target.value);
                  if (!editedSlug)
                    setSlug(
                      e.target.value
                        .toLowerCase()
                        .replace(/[^a-z0-9]+/g, "-")
                        .replace(/^-|-$/g, ""),
                    );
                }}
              />
            </Field>
            <Field
              id="slug"
              label="Organization URL slug"
              help="Use lowercase letters, numbers, and hyphens. This identifies your Organization in URLs."
              error={fields.slug}
            >
              <Input
                id="slug"
                value={slug}
                maxLength={63}
                readOnly={pending || unknown}
                aria-invalid={!!fields.slug}
                aria-describedby={fieldDescription("slug", "help", fields.slug)}
                onChange={(e) => {
                  setEditedSlug(true);
                  setSlug(e.target.value);
                }}
              />
            </Field>
            <div className="setup-benefits">
              <div>
                <strong>You're the Admin</strong>
                <small>Invite people and manage Organization settings.</small>
              </div>
              <div>
                <strong>Start empty</strong>
                <small>Add people and Projects as you need them.</small>
              </div>
            </div>
            {unknown ? (
              <Button type="button" onClick={check} disabled={pending}>
                Check Organization status
              </Button>
            ) : (
              <Button type="submit" disabled={pending}>
                {pending ? "Creating Organization…" : "Create Organization"}
                <ArrowRight aria-hidden="true" />
              </Button>
            )}
            {onCancel && (
              <Button
                type="button"
                variant="neutral"
                disabled={pending}
                onClick={onCancel}
              >
                Cancel
              </Button>
            )}
          </form>
        </section>
        <aside className="setup-preview">
          <div className="preview-card">
            <Brand />
            <h2>{name || "Your Organization"}</h2>
            <EmptyStateIllustration kind="projects" />
            <h3>Start with a clean slate</h3>
            <p>
              Your team's Documents, Demos and Media will live inside Projects.
            </p>
          </div>
        </aside>
      </main>
    </div>
  );
}
