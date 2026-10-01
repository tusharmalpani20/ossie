import { useEffect, useState, useCallback } from "react";
import { Button } from "@ossie/ui/components/button";
import {
  Select,
  SelectTrigger,
  SelectValue,
  SelectContent,
  SelectItem,
} from "@ossie/ui/components/select";
import { Input } from "@ossie/ui/components/input";
import { EmptyStateIllustration } from "@ossie/ui/components/empty-state-illustration";
import { api, type Session } from "./api";
import { AccountEntry, OrganizationEntry, Brand } from "./Entry";
import { InvitationAdmin, InvitationAcceptance } from "./Invitations";
import "./entry.css";
import "./workspace.css";

const signedOut: Session = {
  user: null,
  organizations: [],
  activeOrganizationId: null,
};
export function App() {
  const [session, setSession] = useState<Session | null>(null);
  const [loadError, setLoadError] = useState("");
  const [newOrganization, setNewOrganization] = useState(false);
  const [authMode, setAuthMode] = useState(false);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  const [query, setQuery] = useState("");
  const [inviteToken, setInviteToken] = useState<string | null>(
    () => location.pathname.match(/^\/invitations\/([^/]+)$/)?.[1] || null,
  );
  const organization = session?.organizations.find(
    (o) => o.id === session.activeOrganizationId,
  );
  const refresh = useCallback(async () => {
    setLoadError("");
    try {
      setSession(await api<Session>("/api/session"));
    } catch (e) {
      setLoadError((e as Error).message);
    }
  }, []);
  useEffect(() => {
    void refresh();
  }, [refresh]);
  useEffect(() => {
    document.documentElement.dataset.ossieTheme =
      organization?.internalTheme || "ossie-pop";
  }, [organization?.internalTheme]);
  // A removed membership must stop showing tenant details in already-open screens.
  useEffect(() => {
    const onFocus = () => void refresh();
    window.addEventListener("focus", onFocus);
    const timer = setInterval(onFocus, 30000);
    return () => {
      window.removeEventListener("focus", onFocus);
      clearInterval(timer);
    };
  }, [refresh]);
  function acceptSession(next: Session) {
    setSession(next);
    setAuthMode(false);
    setNewOrganization(false);
    setError("");
  }
  function leaveInvite() {
    history.replaceState(null, "", "/");
    setInviteToken(null);
    setAuthMode(false);
  }
  async function selectOrganization(id: string) {
    setPending(true);
    setError("");
    try {
      acceptSession(
        await api<Session>("/api/organizations/select", { organizationId: id }),
      );
      setQuery("");
    } catch (e) {
      setError((e as Error).message);
      await refresh();
    } finally {
      setPending(false);
    }
  }
  async function signout() {
    setPending(true);
    try {
      await api("/api/auth/signout", {});
      setSession(signedOut);
      setNewOrganization(false);
      setError("");
    } catch (e) {
      setError((e as Error).message);
      await refresh();
    } finally {
      setPending(false);
    }
  }
  if (!session)
    return (
      <main className="initial-state">
        <Brand />
        {loadError ? (
          <>
            <h1>Ossie couldn't connect</h1>
            <p className="ossie-alert" role="alert">
              {loadError}
            </p>
            <Button onClick={refresh}>Retry connection</Button>
          </>
        ) : (
          <p role="status">Checking your session…</p>
        )}
      </main>
    );
  if (inviteToken && !authMode)
    return (
      <div className="invite-entry">
        <header className="workspace-header">
          <Brand />
          {session.user && (
            <Button variant="neutral" disabled={pending} onClick={signout}>
              Sign out
            </Button>
          )}
        </header>
        <InvitationAcceptance
          key={inviteToken}
          token={inviteToken}
          authenticated={!!session.user}
          onSession={(next) => {
            acceptSession(next);
            leaveInvite();
          }}
          onDecline={leaveInvite}
          onAuthenticate={() => {
            setSession(signedOut);
            setAuthMode(true);
          }}
        />
      </div>
    );
  if (!session.user)
    return (
      <AccountEntry
        key={authMode ? "invitation" : "account"}
        onSession={acceptSession}
      />
    );
  if (newOrganization || !session.organizations.length)
    return (
      <OrganizationEntry
        onSession={acceptSession}
        onCancel={
          session.organizations.length
            ? () => setNewOrganization(false)
            : undefined
        }
      />
    );
  return (
    <div className="workspace-shell">
      <header className="workspace-header">
        <Brand />
        <span>{session.user.name}</span>
        <Button variant="neutral" onClick={signout} disabled={pending}>
          {pending ? "Please wait…" : "Sign out"}
        </Button>
      </header>
      <main className="workspace-main">
        {error && (
          <div className="ossie-alert" role="alert">
            {error}
          </div>
        )}
        <section
          className="organization-picker"
          aria-label="Organization selection"
        >
          <div>
            <label htmlFor="organization-search">Find an Organization</label>
            <Input
              id="organization-search"
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search your Organizations"
            />
          </div>
          <div>
            <label id="organization-label">Organization</label>
            <Select
              items={session.organizations.map((o) => ({
                value: o.id,
                label: o.name,
              }))}
              value={organization?.id || null}
              onValueChange={(id) => {
                if (id) void selectOrganization(id);
              }}
              disabled={pending}
            >
              <SelectTrigger aria-labelledby="organization-label">
                <SelectValue placeholder="Choose an Organization" />
              </SelectTrigger>
              <SelectContent>
                {session.organizations
                  .filter((o) =>
                    o.name.toLowerCase().includes(query.toLowerCase()),
                  )
                  .map((o) => (
                    <SelectItem key={o.id} value={o.id}>
                      {o.name} · {o.role === "admin" ? "Admin" : "Member"}
                    </SelectItem>
                  ))}
                {!session.organizations.some((o) =>
                  o.name.toLowerCase().includes(query.toLowerCase()),
                ) && <p className="picker-empty">No matching Organizations.</p>}
              </SelectContent>
            </Select>
          </div>
          <Button
            variant="neutral"
            disabled={pending}
            onClick={() => setNewOrganization(true)}
          >
            Create Organization
          </Button>
        </section>
        {organization ? (
          <>
            <div className="organization-heading">
              <h1>{organization.name}</h1>
              <span className="role-badge">
                {organization.role === "admin"
                  ? "Organization Admin"
                  : "Organization Member"}
              </span>
            </div>
            <section className="workspace-card organization-welcome">
              <EmptyStateIllustration kind="projects" />
              <div>
                <h2>Your space is ready</h2>
                <p>
                  Invite your team to this Organization. Projects and capture
                  are the next part of the build.
                </p>
              </div>
            </section>
            {organization.role === "admin" ? (
              <InvitationAdmin
                key={organization.id}
                organizationId={organization.id}
                organizationName={organization.name}
                onAccessLost={refresh}
              />
            ) : (
              <section className="workspace-card">
                <h2>Organization access</h2>
                <p>
                  Ask an Organization Admin for Project access or invitation
                  management.
                </p>
              </section>
            )}
          </>
        ) : (
          <section className="workspace-card">
            <h1>Choose your Organization</h1>
            <p>Select an Organization above to continue.</p>
          </section>
        )}
      </main>
    </div>
  );
}
