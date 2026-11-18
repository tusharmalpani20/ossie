import type { ProjectNavigationContext } from './project-navigation';
import { appearancePresetIds, validateAppearanceChoice } from "@ossie/shared";
import { appearancePresets } from "@ossie/ui/lib/appearance";
import { useEffect, useState, useCallback, useRef } from "react";
import { Button } from "@ossie/ui/components/button";
import { EmptyStateIllustration } from "@ossie/ui/components/empty-state-illustration";
import { WorkspaceShell } from "./WorkspaceShell";
import { AccountProfile } from "./AccountProfile";
import { AgentConnections } from "./AgentConnections";
import { AgentCitationReader } from "./AgentCitationReader";
import { McpAuthorizationEntry } from "./McpAuthorizationEntry";
import { McpSignOutRecovery } from "./McpSignOutEverywhere";
import { mcpConsentPath, mcpSignInPath } from "./mcp-authorization";
import { mcpSignOutRecoveryPath } from "./mcp-sign-out";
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
import { PasswordRecovery } from "./PasswordRecovery";
import "./entry.css";
import "./workspace.css";

const signedOut: Session = {
  user: null,
  organizations: [],
  activeOrganizationId: null,
};
export function App() {
  const route = useBrowserLocation();
  const pathname = route.split("?")[0]!;
  const extensionConnect = pathname === "/extension/connect";
  const projectId = pathname.match(/^\/projects\/([^/]+)$/)?.[1];
  const requestedReturn = new URLSearchParams(route.split("?")[1]).get("from");
  const returnPath = requestedReturn?.startsWith("/?")
    ? requestedReturn
    : "/?tab=projects";
  const tab = new URLSearchParams(route.split("?")[1]).get("tab") || "home";
  const [session, setSession] = useState<Session | null>(null);
  const agentConnections = session?.features?.agentConnections === true;
  const connectionsPage = agentConnections && pathname === "/account/agent-connections";
  const agentCitation = agentConnections && pathname === "/agent-citations";
  const agentAuthorization = agentConnections && (pathname === mcpSignInPath || pathname === mcpConsentPath);
  const signOutRecovery = agentConnections && pathname === mcpSignOutRecoveryPath;
  const sessionEpoch = useRef(0);
  const [projectNavigation, setProjectNavigation] = useState<{actorId: string; project: ProjectNavigationContext} | null>(null);
  const acceptProjectNavigation = useCallback((project: ProjectNavigationContext | null) => {
    setProjectNavigation(project && session?.user ? {actorId: session.user.id, project} : null);
  }, [session?.user?.id]);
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
    const epoch = sessionEpoch.current;
    setLoadError("");
    try {
      const next = await api<Session>("/api/session");
      if (epoch === sessionEpoch.current) setSession(next);
    } catch (e) {
      if (epoch !== sessionEpoch.current) return;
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
    sessionEpoch.current++;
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
    navigate(
      "/?tab=projects", false,
      () => void commitOrganizationSelection(id),
    );
  }
  async function commitOrganizationSelection(id: string) {
    // The guarded transition already left the reviewed editor before this write.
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
  function clearAccountSession() {
    sessionEpoch.current++;
    setSession({ ...signedOut, features: session?.features });
    setNewOrganization(false);
    setError("");
  }
  function completeGlobalSignOut(recover: boolean) {
    clearAccountSession();
    navigate(recover ? mcpSignOutRecoveryPath : "/signin", true);
  }
  async function commitSignout() {
    setPending(true);
    try {
      await api("/api/auth/signout", {});
      clearAccountSession();
    } catch (e) {
      setError((e as Error).message);
      await refresh();
    } finally {
      setPending(false);
    }
  }
  if (["/forgot-password", "/reset-password"].includes(route.split("?")[0]!))
    return <PasswordRecovery key={route} reset={route.split("?")[0] === "/reset-password"}
      onReset={() => { sessionEpoch.current++; setSession(signedOut); setInviteToken(null); setAuthMode(false); setNewOrganization(false); }} />;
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
          key={`${inviteToken}:${session.user?.id ?? "anonymous"}`}
          token={inviteToken}
          user={session.user}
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
  if (agentAuthorization)
    return <McpAuthorizationEntry key={route} route={route} session={session}
      onSession={acceptSession} onSignOut={() => void commitSignout()} signingOut={pending} />;
  if (!session.user)
    return (
      <AccountEntry
        key={
          extensionConnect || connectionsPage || agentCitation || signOutRecovery ? route : authMode ? "invitation" : "account"
        }
        initialSignUp={!extensionConnect && !connectionsPage && !agentCitation && !signOutRecovery && pathname !== "/signin"}
        allowSignUp={!agentCitation && !signOutRecovery}
        signInDescription={agentCitation ? "Sign in to open the exact source in Ossie."
          : signOutRecovery ? "Sign in to check the result of your previous sign-out request." : undefined}
        passwordUpdated={new URLSearchParams(route.split("?")[1]).get("updated") === "password"}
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
  if (agentCitation)
    return <AgentCitationReader key={`${session.user.id}:${route}`} route={route} userId={session.user.id} onAccessLost={refresh} />;
  if (signOutRecovery)
    return <McpSignOutRecovery key={session.user.id} user={session.user}
      onContinue={() => navigate("/?tab=profile", true)} onSessionLost={clearAccountSession} />;
  const profilePage = tab === "profile" && !projectId;
  if (newOrganization || (!session.organizations.length && !connectionsPage && !(agentConnections && profilePage)))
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
    <WorkspaceShell
      user={session.user}
      agentConnections={agentConnections}
      organizations={session.organizations}
      organization={organization}
      tab={connectionsPage ? "agent-connections" : tab}
      projectId={projectId}
      project={projectRestricted || projectNavigation?.actorId !== session.user.id || projectNavigation?.project.id !== projectId || projectNavigation?.project.organizationId !== organization?.id ? null : projectNavigation.project}
      projectView={new URLSearchParams(route.split("?")[1]).get("view") ?? "overview"}
      pending={pending}
      query={query}
      onQueryChange={setQuery}
      onSelectOrganization={selectOrganization}
      onCreateOrganization={() =>
        guardNavigationAction("/organizations/new", () => setNewOrganization(true))
      }
      onSignout={signout}
      error={error}
      loadError={loadError}
      onRefresh={refresh}
    >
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
        {connectionsPage ? <AgentConnections key={session.user.id} actorId={session.user.id} organizations={session.organizations}
          activeOrganizationId={session.activeOrganizationId ?? undefined} />
          : profilePage ? <AccountProfile key={session.user.id} user={session.user} organization={organization}
          onSignOutEverywhere={agentConnections ? completeGlobalSignOut : undefined}
          onAccessLost={() => void refresh()}
          onUserSaved={user => setSession(current => current?.user?.id === user.id ? { ...current, user } : current)} /> : organization ? (
          <>
            {projectId ? (
              <ProjectScreen
                key={`${session.user!.id}:${projectId}`}
                id={projectId}
                actorUserId={session.user!.id}
                onContext={ensureProjectContext}
            onNavigationContext={acceptProjectNavigation}
                onBack={() => navigate(returnPath)}
                onAccessLost={projectAccessLost}
              />
            ) : tab === "appearance" ? (
              <OrganizationAppearance key={organization.id} organization={organization} actorId={session.user!.id}
                onBack={() => navigate('/?tab=projects')} onSessionRefresh={() => void refresh()}
                onAccessLost={() => forgetOrganization(organization.id)} />
            ) : tab === "members" || tab === "invitations" ? (
              <InvitationAdmin
                key={`${session.user!.id}:${organization.id}`}
                organizationId={organization.id}
                organizationName={organization.name}
                organizationRole={organization.role}
                actorUserId={session.user!.id}
                onSessionRefresh={() => void refresh()}
                onAccessLost={() => forgetOrganization(organization.id)}
                membersContent={<OrganizationMembers embedded organization={organization}
                  onSessionRefresh={() => void refresh()}
                  onAccessLost={() => forgetOrganization(organization.id)}
                  onInvitations={() => navigate("/?tab=invitations")}
                  onOpenProject={id => navigate(`/projects/${id}?view=members&memberAction=transfer&from=${encodeURIComponent(location.pathname + location.search)}`)} />}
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
            onNavigationContext={acceptProjectNavigation}
            onBack={() => navigate(returnPath)}
            onAccessLost={projectAccessLost}
          />
        ) : (
          <section className="workspace-card">
            <h1>Choose your Organization</h1>
            <p>Use the Organization dropdown in the header to choose an Organization.</p>
          </section>
        )}
      </main>
    </WorkspaceShell>
  );
}
