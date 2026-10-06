import { appearancePresetIds, validateAppearanceChoice } from "@ossie/shared";
import { appearancePresets } from "@ossie/ui/lib/appearance";
import { useEffect, useState, useCallback, useRef } from "react";
import { Button } from "@ossie/ui/components/button";
import { EmptyStateIllustration } from "@ossie/ui/components/empty-state-illustration";
import {
  Select,
  SelectTrigger,
  SelectValue,
  SelectContent,
  SelectItem,
} from "@ossie/ui/components/select";
import { Input } from "@ossie/ui/components/input";
import { ProjectsLibrary, ProjectScreen } from "./Projects";
import { OrganizationOverview } from "./OrganizationOverview";
import { OrganizationMembers } from "./OrganizationMembers";
import { OrganizationAppearance } from "./OrganizationAppearance";
import {
  guardNavigationAction,
  navigate,
  useBrowserLocation,
} from "./navigation";
import { api, ApiError, type Session } from "./api";
import { AccountEntry, OrganizationEntry, Brand } from "./Entry";
import { InvitationAcceptance } from "./Invitations";
import { InvitationAdmin } from "./InvitationAdmin";
import { ExtensionAuthorization } from "./ExtensionAuthorization";
import "./entry.css";
import "./workspace.css";

const signedOut: Session = {
  user: null,
  organizations: [],
  activeOrganizationId: null,
};
export function App() {
  const route = useBrowserLocation();
  const extensionConnect = route.split("?")[0] === "/extension/connect";
  const projectId = route.split("?")[0].match(/^\/projects\/([^/]+)$/)?.[1];
  const inProjectSettings =
    !!projectId &&
    new URLSearchParams(route.split("?")[1]).get("view") === "settings";
  const requestedReturn = new URLSearchParams(route.split("?")[1]).get("from");
  const returnPath = requestedReturn?.startsWith("/?")
    ? requestedReturn
    : "/?tab=projects";
  const tab = new URLSearchParams(route.split("?")[1]).get("tab") || "home";
  const [session, setSession] = useState<Session | null>(null);
  const [unavailableProject, setUnavailableProject] = useState<string | null>(null);
  const projectRestricted = !!projectId && unavailableProject === projectId;
  const safeProjectRecovery = useRef<HTMLButtonElement>(null);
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
      if (e instanceof ApiError && e.status === 401) {
        setSession(signedOut);
        setLoadError("");
      } else setLoadError((e as Error).message);
    }
  }, []);
  const projectAccessLost = useCallback(() => {
    setUnavailableProject(projectId ?? null);
    void refresh();
  }, [projectId, refresh]);
  useEffect(() => setUnavailableProject(null), [projectId]);
  useEffect(() => {
    if (projectRestricted)
      window.requestAnimationFrame(() => safeProjectRecovery.current?.focus());
  }, [projectRestricted]);
  useEffect(() => {
    void refresh();
  }, [refresh]);
  useEffect(() => {
    const current = organization;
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
  }, [organization?.internalTheme, organization?.internalFontPair, organization?.id]);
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
    navigate("/", true);
    setInviteToken(null);
    setAuthMode(false);
  }
  function selectOrganization(id: string) {
    guardNavigationAction(
      "/?tab=projects",
      () => void commitOrganizationSelection(id),
    );
  }
  async function commitOrganizationSelection(id: string) {
    // Leave the reviewed editor before the async session write can rerender it.
    navigate("/?tab=projects");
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
  function forgetOrganization(id: string) {
    // A confirmed removal clears its private context before the session refresh returns.
    setSession((current) =>
      current
        ? {
            ...current,
            organizations: current.organizations.filter(
              (item) => item.id !== id,
            ),
            activeOrganizationId:
              current.activeOrganizationId === id
                ? null
                : current.activeOrganizationId,
          }
        : current,
    );
    void refresh();
  }
  async function ensureProjectContext(id: string) {
    if (organization?.id === id) return;
    const next = await api<Session>("/api/organizations/select", {
      organizationId: id,
    });
    acceptSession(next);
    setQuery("");
  }
  function signout() {
    guardNavigationAction("/", () => void commitSignout());
  }
  async function commitSignout() {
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
        key={
          extensionConnect ? "extension" : authMode ? "invitation" : "account"
        }
        initialSignUp={!extensionConnect}
        onSession={acceptSession}
      />
    );
  if (extensionConnect)
    return (
      <ExtensionAuthorization
        key={`${session.user.id}:${route}`}
        route={route}
        user={session.user}
        sessionError={loadError}
        onSession={acceptSession}
        onSignOut={signout}
        signingOut={pending}
        onRefresh={refresh}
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
  if (projectRestricted)
    return (
      <div className="workspace-shell">
        <header className="workspace-header">
          <Brand />
          <span>{session.user.name}</span>
          <Button variant="neutral" onClick={signout} disabled={pending}>
            {pending ? "Please wait…" : "Sign out"}
          </Button>
        </header>
        <main className="workspace-content">
          <section className="collection-state">
            <EmptyStateIllustration kind="permission" />
            <h1>This Project is unavailable</h1>
            <p>Choose a Project you can access.</p>
            <Button
              ref={safeProjectRecovery}
              onClick={() => navigate("/?tab=projects")}
            >
              Back to Projects
            </Button>
          </section>
        </main>
      </div>
    );
  return (
    <div className="workspace-shell">
      <header className="workspace-header">
        <Brand />
        <span>{session.user.name}</span>
        <Button
          variant="neutral"
          onClick={signout}
          disabled={pending || inProjectSettings}
        >
          {pending ? "Please wait…" : "Sign out"}
        </Button>
      </header>
      <div className="workspace-frame">
        <aside className="workspace-sidebar">
          <section
            className="organization-picker"
            aria-label="Organization selection"
          >
            <div>
              <label htmlFor="organization-search">Find an Organization</label>
              <Input
                id="organization-search"
                type="search"
                disabled={inProjectSettings}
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
                disabled={pending || inProjectSettings}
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
                  ) && (
                    <p className="picker-empty">No matching Organizations.</p>
                  )}
                </SelectContent>
              </Select>
            </div>
            <Button
              variant="neutral"
              disabled={pending || inProjectSettings}
              onClick={() =>
                guardNavigationAction("/organizations/new", () =>
                  setNewOrganization(true),
                )
              }
            >
              Create Organization
            </Button>
          </section>
          {organization && (
            <>
              {" "}
              <nav
                className="workspace-navigation"
                aria-label="Organization navigation"
              >
                <Button variant={tab === "home" && !projectId ? "default" : "neutral"} onClick={() => navigate("/?tab=home")}>Overview</Button>
                <Button
                  variant={
                    tab === "projects" && !projectId ? "default" : "neutral"
                  }
                  onClick={() => navigate("/?tab=projects")}
                >
                  Projects
                </Button>
                {organization.role === "admin" && (
                  <Button
                    variant={
                      tab === "members" && !projectId ? "default" : "neutral"
                    }
                    onClick={() => navigate("/?tab=members")}
                  >
                    Members
                  </Button>
                )}
                {organization.role === "admin" && (
                  <Button
                    variant={
                      tab === "invitations" && !projectId
                        ? "default"
                        : "neutral"
                    }
                    onClick={() => navigate("/?tab=invitations")}
                  >
                    Invitations
                  </Button>
                )}
                <Button variant={tab === 'appearance' && !projectId ? 'default' : 'neutral'} onClick={() => navigate('/?tab=appearance')}>Appearance</Button>
              </nav>{" "}
            </>
          )}
        </aside>
        <main className="workspace-content">
          {loadError && (
            <div className="ossie-alert" role="alert">
              Current access could not be refreshed. {loadError}
              <Button variant="neutral" onClick={refresh}>
                Check access
              </Button>
            </div>
          )}
          {error && (
            <div className="ossie-alert" role="alert">
              {error}
            </div>
          )}
          {organization ? (
            <>
              <div className="organization-heading">
                <h2>{organization.name}</h2>
                <span className="role-badge">
                  {organization.role === "admin"
                    ? "Organization Admin"
                    : "Organization Member"}
                </span>
              </div>
              {inProjectSettings && (
                <p className="field-help">
                  Return from Project settings to switch Organizations or sign
                  out.
                </p>
              )}

              {projectId ? (
                <ProjectScreen
                  key={`${session.user!.id}:${projectId}`}
                  id={projectId}
                  actorUserId={session.user!.id}
                  onContext={ensureProjectContext}
                  onBack={() => navigate(returnPath)}
                  onAccessLost={projectAccessLost}
                />
              ) : tab === "appearance" ? (
                <OrganizationAppearance key={organization.id} organization={organization} actorId={session.user!.id}
                  onBack={() => navigate('/?tab=projects')} onSessionRefresh={() => void refresh()}
                  onAccessLost={() => forgetOrganization(organization.id)} />
              ) : tab === "members" ? (
                <OrganizationMembers
                  key={organization.id}
                  organization={organization}
                  onSessionRefresh={() => void refresh()}
                  onAccessLost={() => forgetOrganization(organization.id)}
                  onInvitations={() => navigate("/?tab=invitations")}
                  onOpenProject={(id) =>
                    navigate(
                      `/projects/${id}?view=members&memberAction=transfer&from=${encodeURIComponent(location.pathname + location.search)}`,
                    )
                  }
                />
              ) : tab === "invitations" ? (
                <InvitationAdmin
                  key={organization.id}
                  organizationId={organization.id}
                  organizationName={organization.name}
                  organizationRole={organization.role}
                  actorUserId={session.user!.id}
                  onSessionRefresh={() => void refresh()}
                  onAccessLost={() => forgetOrganization(organization.id)}
                />
              ) : tab === "home" ? (
                <OrganizationOverview key={organization.id} organization={organization} actorUserId={session.user!.id}
                  onOpenProject={project => navigate(`/projects/${project.id}?from=${encodeURIComponent(location.pathname + location.search)}`)}
                  onOpenContent={content => navigate(`/projects/${content.projectId}?view=${content.kind === "document" ? "documents" : "demos"}&contentId=${content.id}&from=${encodeURIComponent(location.pathname + location.search)}`)}
                  onAccessLost={() => forgetOrganization(organization.id)} />
              ) : (
                <ProjectsLibrary
                  key={organization.id}
                  organization={organization}
                  onOpen={(project) =>
                    navigate(
                      `/projects/${project.id}?from=${encodeURIComponent(location.pathname + location.search)}`,
                    )
                  }
                  onAccessLost={refresh}
                />
              )}
            </>
          ) : projectId ? (
            <ProjectScreen
              key={`${session.user!.id}:${projectId}`}
              id={projectId}
              actorUserId={session.user!.id}
              onContext={ensureProjectContext}
              onBack={() => navigate(returnPath)}
              onAccessLost={projectAccessLost}
            />
          ) : (
            <section className="workspace-card">
              <h1>Choose your Organization</h1>
              <p>Select an Organization above to continue.</p>
            </section>
          )}
        </main>
      </div>
    </div>
  );
}
