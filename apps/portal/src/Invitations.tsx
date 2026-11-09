import { useCallback, useEffect, useState } from "react";
import { Button } from "@ossie/ui/components/button";
import { EmptyStateIllustration } from "@ossie/ui/components/empty-state-illustration";
import { api, ApiError, type Session } from "./api";
import "./invitations.css";
type Preview = {
  available: true;
  organization?: { id: string; name: string };
  role?: "admin" | "member";
  alreadyMember?: boolean;
};
const unknownResult = (error: unknown) =>
  !(error instanceof ApiError) || error.status === 0 || error.status >= 500;
const message = (error: unknown) =>
  error instanceof Error ? error.message : "The request failed. Try again.";
const roleLabel = (role: string) => (role === "admin" ? "Admin" : "Member");

export function InvitationAcceptance({
  token,
  user,
  onSession,
  onDecline,
  onAuthenticate,
}: {
  token: string;
  user: Session["user"];
  onSession: (session: Session) => void;
  onDecline: () => void;
  onAuthenticate: () => void;
}) {
  const authenticated = !!user;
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
  }, [load, user?.id]);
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
                before accepting. For emailed invitations, use the email address that received the invitation.
              </p>
            )}
            {error && (
              <div className="ossie-alert" role="alert">
                {error}
              </div>
            )}
            {user && <p className="invitation-account">Signed in as <strong>{user.email}</strong></p>}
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
