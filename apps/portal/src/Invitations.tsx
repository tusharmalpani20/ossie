import { useCallback, useEffect, useRef, useState } from "react";
import { Button } from "@ossie/ui/components/button";
import { Input } from "@ossie/ui/components/input";
import { Field, fieldDescription } from "@ossie/ui/components/field";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@ossie/ui/components/select";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from "@ossie/ui/components/dialog";
import { EmptyStateIllustration } from "@ossie/ui/components/empty-state-illustration";
import { api, ApiError, type Session } from "./api";
import "./invitations.css";

type Invitation = {
  id: string;
  role: "admin" | "member";
  status: "ready" | "used" | "expired" | "revoked";
  createdAt: string;
  expiresAt: string;
  creator: { name: string };
};
type Preview = {
  available: true;
  organization?: { id: string; name: string };
  role?: "admin" | "member";
  alreadyMember?: boolean;
};
const date = (value: string) => new Date(value).toLocaleString();
const unknownResult = (error: unknown) =>
  !(error instanceof ApiError) || error.status === 0 || error.status >= 500;
const message = (error: unknown) =>
  error instanceof Error ? error.message : "The request failed. Try again.";
const roleLabel = (role: string) => (role === "admin" ? "Admin" : "Member");

export function InvitationAdmin({
  organizationId,
  organizationName,
  onAccessLost,
}: {
  organizationId: string;
  organizationName: string;
  onAccessLost: () => void;
}) {
  const [rows, setRows] = useState<Invitation[] | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [role, setRole] = useState<"member" | "admin">("member");
  const [roleError, setRoleError] = useState("");
  const [pending, setPending] = useState(false);
  const [unconfirmed, setUnconfirmed] = useState(false);
  const [created, setCreated] = useState<{
    invitation: Invitation;
    url: string;
  } | null>(null);
  const [copyFeedback, setCopyFeedback] = useState("");
  const [revoke, setRevoke] = useState<Invitation | null>(null);
  const [revokeError, setRevokeError] = useState("");
  const urlRef = useRef<HTMLInputElement>(null);
  const revokeTrigger = useRef<HTMLButtonElement | null>(null);
  const accessLostRef = useRef(onAccessLost);
  accessLostRef.current = onAccessLost;
  const path = `/api/organizations/${organizationId}/invitations`;
  const accessError = useCallback((failure: unknown) => {
    if (
      failure instanceof ApiError &&
      [401, 403, 404].includes(failure.status)
    ) {
      setRows(null);
      setCreated(null);
      setRevoke(null);
      accessLostRef.current();
      return true;
    }
    return false;
  }, []);
  const refresh = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const result = await api<{ invitations: Invitation[] }>(path);
      setRows(result.invitations);
      setUnconfirmed(false);
      return result.invitations;
    } catch (failure) {
      setRows(null);
      if (!accessError(failure)) setError(message(failure));
      return null;
    } finally {
      setLoading(false);
    }
  }, [path, accessError]);
  useEffect(() => {
    setCreated(null);
    setRevoke(null);
    setNotice("");
    void refresh();
  }, [refresh]);
  async function create(event: React.FormEvent) {
    event.preventDefault();
    if (pending || unconfirmed) return;
    setPending(true);
    setError("");
    setRoleError("");
    setNotice("");
    setCopyFeedback("");
    setCreated(null);
    try {
      const result = await api<{ invitation: Invitation; url: string }>(path, {
        role,
      });
      setCreated(result);
      setRows((current) => [result.invitation, ...(current ?? [])]);
      setNotice(
        "Invitation created. Copy and share it privately now; the URL is shown only here.",
      );
    } catch (failure) {
      if (!accessError(failure)) {
        if (failure instanceof ApiError)
          setRoleError(failure.fields.role ?? "");
        if (unknownResult(failure)) {
          setUnconfirmed(true);
          setError(
            "Creation is unconfirmed. Refresh the list before creating another link. A created URL cannot be recovered; revoke an unwanted ready invitation before replacing it.",
          );
        } else setError(message(failure));
      }
    } finally {
      setPending(false);
    }
  }
  async function copy() {
    if (!created) return;
    try {
      await navigator.clipboard.writeText(created.url);
      setCopyFeedback(
        "Copied. Send the link privately through your own channel.",
      );
    } catch {
      urlRef.current?.focus();
      urlRef.current?.select();
      setCopyFeedback(
        "Copy unavailable. The URL is selected; copy it manually.",
      );
    }
  }
  async function confirmRevoke() {
    if (!revoke || pending || unconfirmed) return;
    setPending(true);
    setRevokeError("");
    try {
      await api(`${path}/${revoke.id}/revoke`, {});
      setRows(
        (current) =>
          current?.map((row) =>
            row.id === revoke.id ? { ...row, status: "revoked" } : row,
          ) ?? null,
      );
      if (created?.invitation.id === revoke.id) setCreated(null);
      setNotice("Invitation revoked. Existing memberships are unchanged.");
      setRevoke(null);
    } catch (failure) {
      if (!accessError(failure)) {
        if (unknownResult(failure)) {
          setUnconfirmed(true);
          setRevokeError(
            "Revocation is unconfirmed. Check the latest status before trying again.",
          );
        } else {
          setRevokeError(message(failure));
          if (failure instanceof ApiError && failure.status === 409)
            await refresh();
        }
      }
    } finally {
      setPending(false);
    }
  }
  async function checkRevoke() {
    const latest = await refresh();
    if (!latest || !revoke) return;
    const current = latest.find((row) => row.id === revoke.id);
    if (current?.status === "revoked") {
      setNotice("The server confirms this invitation is revoked.");
      setRevoke(null);
      if (created?.invitation.id === revoke.id) setCreated(null);
    } else if (current?.status !== "ready") {
      setRevoke(null);
      setNotice(
        "This invitation is no longer ready. Its latest status is shown below.",
      );
    } else
      setRevokeError(
        "The server confirms this invitation is still ready. You may retry revocation.",
      );
  }
  return (
    <div className="invitation-admin">
      <div>
        <h2>Invitation links</h2>
        <p>
          Invite someone to {organizationName}. You copy and send the link;
          Ossie sends no email.
        </p>
      </div>
      {error && (
        <div className="ossie-alert" role="alert">
          {error}
          <div className="invitation-actions">
            <Button
              variant="neutral"
              disabled={loading || pending}
              onClick={() => void refresh()}
            >
              Refresh invitations
            </Button>
          </div>
        </div>
      )}
      {notice && (
        <div className="invitation-note" role="status">
          {notice}
        </div>
      )}
      <div className="invitation-create-grid">
        <form className="invitation-card invitation-form" onSubmit={create}>
          <h3>Create invitation link</h3>
          <Field
            id="invitation-role"
            label="Organization role"
            help="The role is fixed when the link is created."
            error={roleError}
          >
            <Select
              value={role}
              onValueChange={(value) => {
                if (value === "admin" || value === "member") setRole(value);
              }}
              disabled={pending || unconfirmed || loading}
            >
              <SelectTrigger
                id="invitation-role"
                aria-invalid={!!roleError}
                aria-describedby={fieldDescription(
                  "invitation-role",
                  "help",
                  roleError,
                )}
              >
                <SelectValue>{roleLabel(role)}</SelectValue>
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="member">Member</SelectItem>
                <SelectItem value="admin">Admin</SelectItem>
              </SelectContent>
            </Select>
          </Field>
          <p>
            {role === "admin"
              ? "Admins manage all Projects, members, themes, and settings in this Organization."
              : "Members can create Projects and work in Projects they own or join."}
          </p>
          <div className="invitation-note">
            Single use · expires seven days after creation.
          </div>
          <Button
            type="submit"
            disabled={pending || unconfirmed || loading || !rows}
          >
            {pending ? (revoke ? "Please wait…" : "Creating…") : "Create link"}
          </Button>
        </form>
        <aside className="invitation-card">
          <h3>What happens next</h3>
          <ol>
            <li>Copy the URL and send it privately.</li>
            <li>
              The recipient signs in or creates an account, then chooses whether
              to join.
            </li>
            <li>Project access depends on their role and memberships.</li>
          </ol>
          <p>
            To invite at another role, revoke the old link and create a new one.
          </p>
        </aside>
      </div>
      {created && (
        <section className="invitation-card">
          <h3>Your new invitation</h3>
          <p>
            {roleLabel(created.invitation.role)} · expires{" "}
            {date(created.invitation.expiresAt)}
          </p>
          <Field
            id="invitation-url"
            label="Invitation URL"
            help="Copy this now. Reloading or leaving this page hides the URL."
          >
            <Input
              id="invitation-url"
              ref={urlRef}
              className="invitation-url"
              value={created.url}
              readOnly
              aria-describedby="invitation-url-help"
              onFocus={(event) => event.currentTarget.select()}
            />
          </Field>
          <div className="invitation-actions">
            <Button onClick={() => void copy()}>Copy link</Button>
            <Button
              variant="neutral"
              onClick={() => {
                setCreated(null);
                setCopyFeedback("");
              }}
            >
              Hide URL
            </Button>
          </div>
          {copyFeedback && <p role="status">{copyFeedback}</p>}
        </section>
      )}
      <section aria-label="Created invitations" aria-busy={loading}>
        <div className="invitation-heading">
          <h3>
            {rows
              ? `${rows.length} invitation${rows.length === 1 ? "" : "s"}`
              : "Created invitations"}
          </h3>
          <Button
            variant="neutral"
            disabled={loading || pending}
            onClick={() => void refresh()}
          >
            Refresh
          </Button>
        </div>
        {loading ? (
          <p role="status">Loading invitations…</p>
        ) : rows?.length === 0 ? (
          <div className="invitation-card invitation-empty">
            <EmptyStateIllustration kind="links" />
            <h3>Invite your first teammate</h3>
            <p>Create a link above and share it privately.</p>
          </div>
        ) : (
          <div className="invitation-rows">
            {rows?.map((row) => (
              <article className="invitation-row" key={row.id}>
                <div>
                  <strong>{roleLabel(row.role)} invitation</strong>
                  <p>
                    Created by {row.creator.name} · {date(row.createdAt)}
                  </p>
                  <p>Expires {date(row.expiresAt)}</p>
                </div>
                <span className="invitation-badge" data-status={row.status}>
                  {row.status}
                </span>
                {row.status === "ready" && (
                  <Button
                    variant="neutral"
                    disabled={pending || unconfirmed}
                    onClick={(event) => {
                      revokeTrigger.current = event.currentTarget;
                      setRevoke(row);
                      setRevokeError("");
                    }}
                  >
                    Revoke
                  </Button>
                )}
              </article>
            ))}
          </div>
        )}
      </section>
      <Dialog
        open={!!revoke}
        onOpenChange={(open) => {
          if (!open && !pending) setRevoke(null);
        }}
      >
        <DialogContent
          className="invitation-dialog"
          showCloseButton={!pending}
          finalFocus={revokeTrigger}
        >
          <DialogTitle>
            Revoke this {revoke ? roleLabel(revoke.role) : ""} invitation?
          </DialogTitle>
          <DialogDescription>
            Created {revoke ? date(revoke.createdAt) : ""}. Copied URLs will
            stop working. Existing Organization memberships are unchanged.
          </DialogDescription>
          {revokeError && (
            <div className="ossie-alert" role="alert">
              {revokeError}
            </div>
          )}
          <div className="invitation-actions">
            <Button
              variant="neutral"
              disabled={pending}
              onClick={() => setRevoke(null)}
            >
              Cancel
            </Button>
            {unconfirmed ? (
              <Button disabled={loading} onClick={() => void checkRevoke()}>
                {loading ? "Checking…" : "Check latest status"}
              </Button>
            ) : (
              <Button
                variant="danger"
                disabled={pending}
                onClick={() => void confirmRevoke()}
              >
                {pending ? "Revoking…" : "Revoke link"}
              </Button>
            )}
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}

export function InvitationAcceptance({
  token,
  authenticated,
  onSession,
  onDecline,
  onAuthenticate,
}: {
  token: string;
  authenticated: boolean;
  onSession: (session: Session) => void;
  onDecline: () => void;
  onAuthenticate: () => void;
}) {
  const [preview, setPreview] = useState<Preview | null>(null);
  const [loading, setLoading] = useState(true);
  const [unavailable, setUnavailable] = useState(false);
  const [error, setError] = useState("");
  const [pending, setPending] = useState(false);
  const [unconfirmed, setUnconfirmed] = useState(false);
  const path = `/api/invitations/${encodeURIComponent(token)}`;
  const load = useCallback(async () => {
    setLoading(true);
    setPreview(null);
    setUnavailable(false);
    setError("");
    try {
      setPreview(await api<Preview>(path));
      return true;
    } catch (failure) {
      if (failure instanceof ApiError && failure.status === 404)
        setUnavailable(true);
      else setError(message(failure));
      return false;
    } finally {
      setLoading(false);
    }
  }, [path]);
  useEffect(() => {
    setUnconfirmed(false);
    void load();
  }, [load, authenticated]);
  async function accept() {
    if (pending || unconfirmed) return;
    setPending(true);
    setError("");
    try {
      onSession(await api<Session>(`${path}/accept`, {}));
    } catch (failure) {
      if (failure instanceof ApiError && failure.status === 404) {
        setPreview(null);
        setUnavailable(true);
      } else if (failure instanceof ApiError && failure.status === 401) {
        setPreview(null);
        onAuthenticate();
      } else {
        setError(
          unknownResult(failure)
            ? "Acceptance is unconfirmed. Check your membership before trying again."
            : message(failure),
        );
        setUnconfirmed(unknownResult(failure));
      }
    } finally {
      setPending(false);
    }
  }
  async function reconcile() {
    setPending(true);
    try {
      const session = await api<Session>("/api/session");
      if (
        preview?.organization &&
        session.activeOrganizationId === preview.organization.id &&
        session.organizations.some((org) => org.id === preview.organization!.id)
      ) {
        onSession(session);
        return;
      }
      if (await load()) setUnconfirmed(false);
    } catch (failure) {
      setError(message(failure));
    } finally {
      setPending(false);
    }
  }
  return (
    <main className="invitation-acceptance">
      <section>
        {loading ? (
          <>
            <h1>Checking invitation</h1>
            <p role="status">Checking this link on this Ossie instance…</p>
          </>
        ) : unavailable ? (
          <>
            <EmptyStateIllustration kind="links" />
            <h1>This link can't be used.</h1>
            <p>
              It may have expired, been revoked, already been used, or belong to
              another Ossie instance. Ask an Organization Admin for a new
              invitation link.
            </p>
            <Button onClick={onDecline}>Go to Ossie</Button>
          </>
        ) : (
          <>
            <h1>Make space for great work.</h1>
            <p>
              You've been invited to join an Organization on this Ossie
              instance.
            </p>
            {preview?.organization && (
              <div className="invitation-summary">
                <strong>{preview.organization.name}</strong>
                <span className="invitation-badge">
                  {roleLabel(preview.role ?? "member")}
                </span>
              </div>
            )}
            {preview?.alreadyMember ? (
              <p>
                <strong>Already a member.</strong> Accepting switches to this
                Organization and uses the invitation. Your existing role stays
                unchanged.
              </p>
            ) : authenticated && preview?.organization ? (
              <p>
                Accepting adds you as an Organization{" "}
                {roleLabel(preview.role ?? "member")}. You can create your own
                Projects; access to other Projects depends on your role and
                membership.
              </p>
            ) : (
              <p>
                Sign in or create an account to review the Organization and role
                before accepting.
              </p>
            )}
            {error && (
              <div className="ossie-alert" role="alert">
                {error}
              </div>
            )}
            <div className="invitation-actions">
              {unconfirmed ? (
                <Button disabled={pending} onClick={() => void reconcile()}>
                  {pending ? "Checking…" : "Check membership"}
                </Button>
              ) : preview ? (
                authenticated ? (
                  <Button disabled={pending} onClick={() => void accept()}>
                    {pending ? "Accepting…" : "Accept invitation"}
                  </Button>
                ) : (
                  <Button onClick={onAuthenticate}>
                    Sign in or create account
                  </Button>
                )
              ) : (
                <Button onClick={() => void load()}>Retry</Button>
              )}
              <Button variant="neutral" disabled={pending} onClick={onDecline}>
                Decline invitation
              </Button>
            </div>
          </>
        )}
      </section>
      <aside>
        <h2>After you join</h2>
        <ul>
          <li>See your own Projects and those you can access.</li>
          <li>Create a Project for your Documents, Demos, and Media.</li>
          <li>Keep sharing under each Project's controls.</li>
        </ul>
        <p>
          This invitation belongs to this Ossie instance. It won't follow you to
          another server.
        </p>
      </aside>
    </main>
  );
}
