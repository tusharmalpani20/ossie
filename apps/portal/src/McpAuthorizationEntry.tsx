import { useEffect, useRef, useState, type ReactNode } from "react";
import { ArrowLeft, Check, FolderPlus, Image, ImagePlus, Link2, LogOut, RefreshCw, ShieldCheck, Unlink, X } from "lucide-react";
import { Button } from "@ossie/ui/components/button";
import { IconButton } from "@ossie/ui/components/icon-button";
import { appearancePresets } from "@ossie/ui/lib/appearance";
import { appearancePresetIds, validateAppearanceChoice, type AppearanceChoice } from "@ossie/shared";
import { capabilityLabels, permitsProjectCreation, toolPolicies, type Capability, type ToolId } from "@ossie/mcp/policy";
import { AccountEntry, Brand } from "./Entry";
import { ApiError, api, type Session } from "./api";
import { navigate } from "./navigation";
import {
  mcpAuthorizationResume, mcpConsentResponse, mcpConsentInteraction, mcpConsentPath, mcpConsentRedirect,
  type McpConsentDetails,
} from "./mcp-authorization";
import "./extension-authorization.css";
import "./agent-connections.css";

type Props = {
  route: string;
  session: Session;
  onSession: (session: Session) => void;
  onSignOut: () => void;
  signingOut: boolean;
};

function AuthorizationCard({ title, children, signOut, signingOut = false, busy = false, appearance }: {
  title: string;
  children: ReactNode;
  signOut?: () => void;
  signingOut?: boolean;
  busy?: boolean;
  appearance?: AppearanceChoice;
}) {
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => heading.current?.focus(), []);
  return <div className="extension-authorization" data-ossie-theme={appearance?.preset} data-ossie-font-pair={appearance?.fontPair}
    style={appearance && { fontFamily: "var(--font-body)", color: "var(--foreground)", background: "var(--background)" }}>
    <header className="workspace-header">
      <Brand />
      {signOut && <IconButton label="Switch account" variant="neutral" disabled={busy || signingOut} onClick={signOut}>
        <LogOut aria-hidden="true" />
      </IconButton>}
    </header>
    <main className="extension-approval-card" aria-busy={busy}>
      <div className="extension-approval-heading">
        <span className="extension-approval-icon"><ShieldCheck aria-hidden="true" /></span>
        <h1 className="mcp-approval-title" ref={heading} tabIndex={-1}>{title}</h1>
      </div>
      {children}
    </main>
  </div>;
}

function UnavailableApproval({ text, signOut, signingOut }: { text: string; signOut?: () => void; signingOut?: boolean }) {
  return <AuthorizationCard title="Connection request unavailable" signOut={signOut} signingOut={signingOut}>
    <p role="alert">{text}</p>
    <footer className="extension-approval-actions extension-approval-footer">
      <Button variant="neutral" onClick={() => navigate("/")}>Back to Ossie</Button>
    </footer>
  </AuthorizationCard>;
}

function ResumeAuthorization({ destination }: { destination: string }) {
  useEffect(() => { window.location.replace(destination); }, [destination]);
  return <AuthorizationCard title="Connecting your assistant" busy>
    <p role="status">Checking your connection request…</p>
  </AuthorizationCard>;
}

function ApprovalDetails({ details, user }: { details: McpConsentDetails; user: NonNullable<Session["user"]> }) {
  const { policy } = details.connection;
  const allows = (id: ToolId) => policy.tools.includes(id) &&
    (toolPolicies[id].require as readonly Capability[]).every(capability => policy.capabilities.includes(capability)) &&
    (!("anySource" in toolPolicies[id]) || (toolPolicies[id] as { anySource: readonly Capability[] }).anySource.some(capability => policy.capabilities.includes(capability)));
  const canUploadScreenshots = allows("upload_screenshot");
  const canRedactScreenshots = allows("redact_screenshot");
  return <>
    <dl className="extension-approval-context">
      <div><dt>Assistant</dt><dd>{details.client.name?.trim() || "Unnamed OAuth client"}</dd></div>
      <div><dt>Returns to</dt><dd>{details.client.redirectHost || details.client.redirectScheme + ":"}</dd></div>
      <div><dt>Account</dt><dd>{user.name}<span>{user.email}</span></dd></div>
      <div><dt>Connection</dt><dd>{details.connection.name}<span>{details.organization.name}</span></dd></div>
      <div><dt>Projects</dt><dd>{policy.projects.mode === "all" ? "All current and future Projects you can access"
        : details.projects.length ? details.projects.map(project => project.name).join(", ") : "No Projects selected"}</dd></div>
      <div><dt>Your Organization role</dt><dd>{details.organization.role === "admin" ? "Organization Admin" : "Organization Member"}</dd></div>
    </dl>
    <p>The assistant can receive data from the tools you approve. Your Project permissions still apply.</p>
    {(permitsProjectCreation(policy) || canUploadScreenshots || canRedactScreenshots || allows("create_link") || allows("revoke_link") || allows("export_document")) && <ul className="agent-access-notes">
      {permitsProjectCreation(policy) && <li><FolderPlus aria-hidden="true" /><span>The assistant can create Projects in this Organization.</span></li>}
      {canRedactScreenshots && <li><Image aria-hidden="true" /><span>Redaction removes pixels from a new screenshot. Earlier versions retain their saved images.</span></li>}
      {canUploadScreenshots && <li><ImagePlus aria-hidden="true" /><span>Uploaded screenshots are saved to the Project Media Library.</span></li>}
      {allows("create_link") && <li><Link2 aria-hidden="true" /><span><strong>Public Links.</strong> Where your role allows it, the assistant can create Links that anyone can use to open the Publication.</span></li>}
      {allows("revoke_link") && <li><Unlink aria-hidden="true" /><span>The assistant can revoke public Links where your role allows it.</span></li>}
      {allows("export_document") && <li><Image aria-hidden="true" /><span>Private exports can include original images.</span></li>}
    </ul>}
    <details className="agent-policy-group mcp-consent-details">
      <summary>Review tools and data access</summary>
      <div className="mcp-consent-review">
        <section>
          <h2>Tools</h2>
          {policy.tools.length ? <ul className="agent-access-tags" aria-label="Tools">
            {policy.tools.map(id => <li key={id}>{toolPolicies[id].title}
              {id === "create_project" && policy.projects.mode === "selected" ? " · Requires All projects" : !allows(id) && " · Needs additional data access"}
            </li>)}
          </ul> : <p>No tools selected.</p>}
        </section>
        <section>
          <h2>Data access</h2>
          {policy.capabilities.length ? <ul className="agent-access-tags agent-data-tags" aria-label="Data access">
            {policy.capabilities.map(id => <li key={id}>{capabilityLabels[id]}</li>)}
          </ul> : <p>No data access selected.</p>}
        </section>
      </div>
    </details>
  </>;
}

function ConsentPrompt({ interaction, user, organizations, onSignOut, signingOut }: {
  interaction: string;
  user: NonNullable<Session["user"]>;
  organizations: Session["organizations"];
  onSignOut: () => void;
  signingOut: boolean;
}) {
  const path = "/api/account/agent-connections/consent/" + interaction;
  const mutation = useRef<AbortController | null>(null);
  const [details, setDetails] = useState<McpConsentDetails | null>(null);
  const [reload, setReload] = useState(0);
  const [checking, setChecking] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");
  const [unknown, setUnknown] = useState(false);
  const [terminal, setTerminal] = useState(false);
  const errorTarget = useRef<HTMLParagraphElement>(null);
  const busy = checking || submitting;
  const canDecide = !!details && !unknown;
  const canRetry = !busy && !terminal && (unknown || !details);

  useEffect(() => {
    const controller = new AbortController();
    setChecking(true);
    setError("");
    void api<unknown>(path, undefined, AbortSignal.any([controller.signal, AbortSignal.timeout(15_000)])).then(result => {
      if (controller.signal.aborted) return;
      const parsed = mcpConsentResponse.safeParse(result);
      if (!parsed.success) throw new Error("Invalid approval details.");
      if (parsed.data.status === "answered") {
        setDetails(null);
        setTerminal(true);
        setError("You already answered this request. If your assistant is still waiting, start a new request from it.");
        return;
      }
      if (parsed.data.id !== interaction) throw new Error("Invalid approval details.");
      setDetails(parsed.data);
      setUnknown(false);
    }).catch(failure => {
      if (controller.signal.aborted) return;
      setDetails(null);
      if (failure instanceof ApiError && [401, 404, 410].includes(failure.status)) {
        setTerminal(true);
        setError("This request is unavailable. It may have expired, already been answered, or belong to a different account. Start a new request from your assistant.");
      } else setError("Ossie couldn’t check this request. Check again before approving.");
    }).finally(() => { if (!controller.signal.aborted) setChecking(false); });
    return () => controller.abort();
  }, [interaction, path, reload]);
  useEffect(() => () => mutation.current?.abort(), []);
  useEffect(() => { if (error && !busy) errorTarget.current?.focus(); }, [busy, error]);

  async function decide(accept: boolean) {
    if (!details || busy || signingOut || unknown || mutation.current) return;
    const controller = new AbortController();
    mutation.current = controller;
    setSubmitting(true);
    setError("");
    try {
      const response = await api<{ redirect?: unknown }>(path, { accept }, AbortSignal.any([controller.signal, AbortSignal.timeout(15_000)]));
      if (controller.signal.aborted) return;
      const callback = mcpConsentRedirect(response.redirect, details.client, accept);
      if (!callback) throw new Error("Invalid callback.");
      window.location.replace(callback);
    } catch (failure) {
      if (controller.signal.aborted) return;
      if (failure instanceof ApiError && [401, 404, 410].includes(failure.status)) {
        setDetails(null);
        setTerminal(true);
        setError("This request is unavailable. Start a new request from your assistant.");
      } else {
        setUnknown(true);
        setError("Ossie couldn’t confirm the response. Check the request before trying again.");
      }
    } finally {
      if (!controller.signal.aborted) setSubmitting(false);
      mutation.current = null;
    }
  }
  function switchAccount() {
    setDetails(null);
    setTerminal(false);
    setError("");
    onSignOut();
  }

  // A fresh portal login has no active Organization. Use this connection's
  // authorized Organization without changing the account's workspace context.
  const organization = organizations.find(item => details?.organization.id === item.id);
  const preset = appearancePresetIds.find(id => id === organization?.internalTheme);
  const fontPair = organization?.internalFontPair ?? (preset ? appearancePresets[preset].defaultFontPair : undefined);
  const appearance = validateAppearanceChoice({ preset, fontPair }) ?? undefined;
  return <AuthorizationCard title="Connect your assistant" signOut={switchAccount} signingOut={signingOut} busy={busy} appearance={appearance}>
    {busy && <p role="status">{submitting ? "Sending your response…" : "Checking your connection request…"}</p>}
    {details && <ApprovalDetails details={details} user={user} />}
    {error && <p className="ossie-alert" role="alert" tabIndex={-1} ref={errorTarget}>{error}</p>}
    {(canDecide || canRetry || terminal) && <footer className="extension-approval-actions extension-approval-footer">
      {terminal && <IconButton label="Back to Ossie" variant="neutral" disabled={signingOut} onClick={() => navigate("/")}>
        <ArrowLeft aria-hidden="true" />
      </IconButton>}
      {canRetry && <IconButton label="Check request" variant="neutral" disabled={signingOut} onClick={() => setReload(count => count + 1)}>
        <RefreshCw aria-hidden="true" />
      </IconButton>}
      {canDecide && <>
        <IconButton label="Deny" variant="neutral" disabled={busy || signingOut} onClick={() => void decide(false)}><X aria-hidden="true" /></IconButton>
        <IconButton label="Approve" disabled={busy || signingOut} onClick={() => void decide(true)}><Check aria-hidden="true" /></IconButton>
      </>}
    </footer>}
  </AuthorizationCard>;
}

export function McpAuthorizationEntry({ route, session, onSession, onSignOut, signingOut }: Props) {
  if (route.split("?")[0] === mcpConsentPath) {
    const interaction = mcpConsentInteraction(route, location.origin);
    if (!interaction) return <UnavailableApproval text="Open a new connection request from your assistant." />;
    if (!session.user) return <UnavailableApproval text="This request ended when you signed out. Start a new request from your assistant." />;
    return <ConsentPrompt key={interaction + ":" + session.user.id} interaction={interaction} user={session.user} organizations={session.organizations}
      signingOut={signingOut} onSignOut={onSignOut} />;
  }
  const destination = mcpAuthorizationResume(route, location.origin);
  if (!destination) return <UnavailableApproval text="Open a new connection request from your assistant." />;
  if (session.user && new URL(route, location.origin).searchParams.get("switch") === "1") {
    return <UnavailableApproval signOut={onSignOut} signingOut={signingOut}
      text="This connection is unavailable to your current account. Switch accounts or start a new request from your assistant." />;
  }
  if (session.user) return <ResumeAuthorization destination={destination} />;
  return <AccountEntry initialSignUp={false} allowSignUp={false}
    signInDescription="Sign in to the Ossie account that owns this Agent Connection." onSession={onSession} />;
}
