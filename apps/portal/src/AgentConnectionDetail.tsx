import { useEffect, useId, useRef, useState } from "react";
import { IconButton } from "@ossie/ui/components/icon-button";
import { Check, ChevronDown, Copy, KeyRound, LogIn, Pencil, Plus, RefreshCw, RotateCw, ShieldCheck, SlidersHorizontal, Terminal, Unplug } from "lucide-react";
import { Field, fieldDescription } from "@ossie/ui/components/field";
import { Input } from "@ossie/ui/components/input";
import { sameConnectionPolicy, type ConnectionPolicy } from "@ossie/mcp/policy";
import { api } from "./api";
import { agentConnectionsApi, agentSignInReference, type AgentConnection, type AgentSignInPage, type PersonalToken } from "./agent-connections-api";
import { AgentPolicySummary, AgentProjectAccess, AgentProjectStatus, projectIncluded, selectedProjectLabel } from "./AgentPolicyFields";
import { useAgentProjects } from "./use-agent-projects";

const agentSetup: Record<string, string> = {
  "Claude web": "Add this URL as a custom connector in Claude, then select Connect.",
  "Claude Code": "Run the command in your terminal, then use /mcp in Claude Code to sign in.",
  Codex: "Run this command and approve the Ossie sign-in when prompted.",
  Cursor: "Add this entry to mcp.json, then sign in to Ossie.",
  Antigravity: "Add this entry to mcp_config.json, then follow the sign-in prompt.",
  "VS Code / Copilot": "Run MCP: Add Server, choose HTTP, and enter this URL.",
  Other: "Add this URL as a Streamable HTTP server in your client.",
};

function setupExample(connection: AgentConnection) {
  const name = `ossie-${connection.id.toLowerCase()}`;
  const url = connection.endpoint;
  switch (connection.agentLabel) {
    case "Claude Code": return `claude mcp add --transport http --scope user ${name} "${url}"`;
    case "Codex": return `codex mcp add ${name} --url "${url}"`;
    case "Cursor": return JSON.stringify({ mcpServers: { [name]: { url } } }, null, 2);
    case "Antigravity": return JSON.stringify({ mcpServers: { [name]: { serverUrl: url } } }, null, 2);
    case "VS Code / Copilot": return JSON.stringify({ servers: { [name]: { type: "http", url } } }, null, 2);
    default: return null;
  }
}

function SetupCopyAction({ label, value, disabled, snippetLabel }: { label: string; value: string; disabled: boolean; snippetLabel?: string }) {
  const [feedback, setFeedback] = useState("");
  async function copy() {
    try { await navigator.clipboard.writeText(value); setFeedback("Copied."); }
    catch { setFeedback(snippetLabel ? "Select the text to copy it manually." : "Open Setup details to copy manually."); }
  }
  const icon = feedback === "Copied." ? <Check aria-hidden="true" /> : <Copy aria-hidden="true" />;
  return <div className="agent-setup-action">
    {snippetLabel ? <div className="agent-setup-snippet">
      <pre aria-label={snippetLabel}><code>{value}</code></pre>
      <IconButton label={label} variant="neutral" type="button" disabled={disabled} onClick={copy}>{icon}</IconButton>
    </div> : <IconButton label={label} type="button" disabled={disabled} onClick={copy}>{icon}</IconButton>}
    {feedback && <span role="status">{feedback}</span>}
  </div>;
}

export function AgentCopyField({ label, value, buttonLabel }: {
  label: string; value: string; buttonLabel: string;
}) {
  const id = useId();
  const [notice, setNotice] = useState("");
  const copied = notice === "Copied.";
  const help = copied ? undefined : notice || undefined;
  return <div className="agent-copy-field">
    <Field id={id} label={label} help={help}>
      <Input id={id} value={value} aria-describedby={fieldDescription(id, help)} readOnly onFocus={event => event.target.select()} />
    </Field>
    <IconButton label={buttonLabel} variant="neutral" onClick={async () => {
      try { await navigator.clipboard.writeText(value); setNotice("Copied."); }
      catch { setNotice("Select the text to copy it manually."); }
    }}>{copied ? <Check aria-hidden="true" /> : <Copy aria-hidden="true" />}</IconButton>
    <span className="sr-only" role="status">{notice}</span>
  </div>;
}

const dateLabel = (value: string) => new Date(value).toLocaleDateString(undefined, { dateStyle: "medium" });
export const authorizationLabel = {
  authorized: "Authorized", expired: "Expired", revoked: "Revoked",
} as const;
export type AgentAction =
  | { kind: "create" | "rename" | "policy" | "revoke" | "issue-token" }
  | { kind: "revoke-oauth"; id: string; name: string }
  | { kind: "replace-token" | "revoke-token"; token: PersonalToken };

type CredentialAccess = {
  issued: (ConnectionPolicy & { selectedCount: number | null }) | null;
  effective: ConnectionPolicy | null;
};

function CredentialPermissions({ connectionId, authorizationId }: { connectionId: string; authorizationId: string }) {
  const [expanded, setExpanded] = useState(false);
  return <details open={expanded} onToggle={event => setExpanded(event.currentTarget.open)}>
    <summary>Credential permissions</summary>
    {expanded && <CredentialPermissionContent connectionId={connectionId} authorizationId={authorizationId} />}
  </details>;
}

function CredentialPermissionContent({ connectionId, authorizationId }: { connectionId: string; authorizationId: string }) {
  const [result, setResult] = useState<CredentialAccess | null>(null);
  const [error, setError] = useState("");
  const [retry, setRetry] = useState(0);
  const effective = result?.effective;
  const directory = useAgentProjects(effective?.organizationId ?? "", !!effective);
  useEffect(() => {
    const controller = new AbortController();
    setError("");
    void api<CredentialAccess>(`${agentConnectionsApi}/${connectionId}/authorizations/${authorizationId}/access`, undefined, controller.signal)
      .then(value => { if (!controller.signal.aborted) setResult(value); })
      .catch(cause => { if (!controller.signal.aborted) setError(cause.message); });
    return () => controller.abort();
  }, [connectionId, authorizationId, retry]);
  if (error) return <p className="ossie-alert" role="alert">{error}{" "}
    <IconButton label="Retry permissions" variant="neutral" onClick={() => setRetry(value => value + 1)}><RotateCw aria-hidden="true" /></IconButton>
  </p>;
  if (!result) return <p role="status">Loading credential permissions…</p>;
  if (!result.issued) return <p>Organization access is unavailable.</p>;
  const { issued } = result;
  const missingProjects = issued.projects.mode === "selected" && issued.selectedCount !== null &&
    issued.selectedCount > issued.projects.projectIds.length;
  const showHistory = !effective || missingProjects || !sameConnectionPolicy(issued, effective);
  return <div className="agent-credential-access">
    {effective ? <>
      <h3>Current access</h3>
      <AgentPolicySummary policy={effective} />
      <p>Current Project roles limit which tools the credential can use.</p>
      <AgentProjectAccess policy={effective} projects={directory.projects} />
      <AgentProjectStatus directory={directory} />
    </> : <p>This credential has no current access.</p>}
    {showHistory && <details className="agent-policy-group">
      <summary>Access when first approved</summary>
      <AgentPolicySummary policy={issued} />
      {missingProjects && <p>Some originally approved Projects are unavailable now.</p>}
    </details>}
  </div>;
}

function PersonalTokens({ connection, revision, disabled, onAction }: {
  connection: AgentConnection; revision: number; disabled: boolean; onAction: (action: AgentAction) => void;
}) {
  const [tokens, setTokens] = useState<PersonalToken[] | null>(null);
  const [error, setError] = useState("");
  const [retry, setRetry] = useState(0);
  useEffect(() => {
    const controller = new AbortController();
    setError("");
    void api<{tokens: PersonalToken[]}>(`${agentConnectionsApi}/${connection.id}/tokens`, undefined, controller.signal)
      .then(value => { if (!controller.signal.aborted) setTokens(value.tokens); })
      .catch(cause => { if (!controller.signal.aborted) setError(cause.message); });
    return () => controller.abort();
  }, [connection.id, revision, retry]);
  const active = tokens?.filter(token => !token.revokedAt && Date.parse(token.expiresAt) > Date.now()).length ?? 0;
  const issuanceBlocked = connection.unavailableProjects > 0;
  return <div className="agent-token-section">
    <p>A token is a secret for clients that use token authentication. If your agent can sign in with Ossie, you can skip this.</p>
    {error ? <div className="ossie-alert" role="alert"><p>{error}</p>
      <IconButton label="Retry tokens" variant="neutral" onClick={() => setRetry(value => value + 1)}><RotateCw aria-hidden="true" /></IconButton>
    </div>
      : !tokens ? <p role="status">Loading personal tokens…</p>
        : !tokens.length ? <p>No personal tokens.</p> : <ul className="agent-summary-list">
          {tokens.map(token => {
            const state = token.revokedAt ? "revoked" : Date.parse(token.expiresAt) <= Date.now() ? "expired" : "authorized";
            return <li key={token.id} className="agent-management-row">
              <div><strong>{token.label}</strong><p>••••{token.suffix} · {authorizationLabel[state]} · Expires {dateLabel(token.expiresAt)}</p>
                {connection.policy && <CredentialPermissions key={state} connectionId={connection.id} authorizationId={token.id} />}
              </div>
              {!connection.revoked && state !== "revoked" && <div className="agent-actions">
                {connection.policy && <IconButton variant="neutral" disabled={disabled || issuanceBlocked} label={`Replace token ${token.label}`}
                  onClick={() => onAction({ kind: "replace-token", token })}><RefreshCw aria-hidden="true" /></IconButton>}
                <IconButton variant="neutral" disabled={disabled} label={`Revoke token ${token.label}`}
                  onClick={() => onAction({ kind: "revoke-token", token })}><Unplug aria-hidden="true" /></IconButton>
              </div>}
            </li>;
          })}
        </ul>}
    {connection.policy && !connection.revoked && <div className="agent-actions">
      <IconButton label="Create personal token" disabled={disabled || issuanceBlocked || !tokens || !!error || active >= 5}
        onClick={() => onAction({ kind: "issue-token" })}><Plus aria-hidden="true" /></IconButton>
      {active >= 5 && <p>Five active tokens are allowed. Revoke or replace a token to continue.</p>}
    </div>}
  </div>;
}

export function AgentConnectionDetail({ connection, disabled, tokenRevision, onAction }: {
  connection: AgentConnection; disabled: boolean; tokenRevision: number; onAction: (action: AgentAction) => void;
}) {
  const [advanced, setAdvanced] = useState(false);
  const [olderSignIns, setOlderSignIns] = useState<AgentSignInPage | null>(null);
  const [signInsPending, setSignInsPending] = useState(false);
  const [signInsError, setSignInsError] = useState("");
  const signInsHeading = useRef<HTMLHeadingElement>(null);
  const nextSignIns = (olderSignIns ?? connection).authorizationCursor;
  async function loadOlderSignIns(trigger: HTMLButtonElement) {
    if (!nextSignIns || signInsPending) return;
    setSignInsPending(true);
    setSignInsError("");
    try {
      const page = await api<AgentSignInPage>(`${agentConnectionsApi}/${connection.id}/authorizations?cursor=${nextSignIns}`,
        undefined, AbortSignal.timeout(15_000));
      if (!page.authorizationCursor && document.activeElement === trigger)
        signInsHeading.current?.focus();
      setOlderSignIns(previous => ({ ...page, authorizations: [...(previous?.authorizations ?? []), ...page.authorizations] }));
    } catch {
      setSignInsError("Older sign-ins could not be loaded. Try again.");
    } finally { setSignInsPending(false); }
  }
  const policy = connection.policy;
  const example = setupExample(connection);
  const canSetUp = !!policy && !connection.revoked;
  const commandSetup = connection.agentLabel === "Codex" || connection.agentLabel === "Claude Code";
  const directory = useAgentProjects(policy?.organizationId ?? "", !!policy && !connection.revoked);
  const hasProjects = !!policy && directory.projects.some(project => projectIncluded(policy, project.id));
  return <>
    {!policy && <p className="ossie-alert" role="status">Organization access is unavailable. You can still revoke this connection.</p>}
    {connection.revoked && <p role="status">This connection is revoked.</p>}
    <div className="agent-detail-layout">
      <section className="workspace-card agent-section agent-detail-card agent-setup-card" aria-label="Connection">
        <div className="agent-management-row"><div><h2><Terminal aria-hidden="true" />Setup</h2>
          <p>{connection.agentLabel} · {connection.organization?.name ?? "Organization unavailable"}</p>
        </div>{!connection.revoked && <div className="agent-actions">
          <IconButton label="Rename" variant="neutral" disabled={disabled} onClick={() => onAction({ kind: "rename" })}><Pencil aria-hidden="true" /></IconButton>
          <IconButton label="Revoke connection" variant="danger" disabled={disabled} onClick={() => onAction({ kind: "revoke" })}><Unplug aria-hidden="true" /></IconButton>
        </div>}</div>
        {canSetUp && <>
          <p>{Object.hasOwn(agentSetup, connection.agentLabel) ? agentSetup[connection.agentLabel] : agentSetup.Other}</p>
          {connection.unavailableProjects > 0 && <p>New sign-ins and tokens require access to all selected Projects. Restore access or remove unavailable selections in Edit permissions.</p>}
          <SetupCopyAction label={example ? commandSetup ? "Copy setup commands" : "Copy setup configuration" : "Copy MCP URL"}
            value={example ?? connection.endpoint} disabled={disabled} snippetLabel={example ? "Client configuration" : undefined} />
        </>}
        {canSetUp && <details className="agent-policy-group">
          <summary><Terminal aria-hidden="true" />Setup details</summary>
          <p className="text-sm font-semibold">Connection URL</p>
          <SetupCopyAction label="Copy URL" value={connection.endpoint} disabled={disabled} snippetLabel="Connection URL" />
        </details>}
      </section>
      {policy && <section className="workspace-card agent-section agent-detail-card agent-permissions-card" aria-label="Permissions">
        <div className="agent-management-row"><h2><ShieldCheck aria-hidden="true" />Permissions</h2>
          {!connection.revoked && <IconButton label="Edit permissions" variant="neutral" disabled={disabled}
            onClick={() => onAction({ kind: "policy" })}><SlidersHorizontal aria-hidden="true" /></IconButton>}
        </div>
        <p>{policy.projects.mode === "all" ? "All current and future accessible Projects" : selectedProjectLabel(policy.projects.projectIds.length)}
          {" · "}{policy.tools.length} {policy.tools.length === 1 ? "tool" : "tools"}</p>
        {connection.unavailableProjects > 0 && <p>Some selected Projects are unavailable.</p>}
        <AgentPolicySummary policy={policy} showProjects={false} />
        {!connection.revoked && <details className="agent-policy-group"><summary>Available tools by Project</summary>
          <p>Project roles determine which selected tools are available.</p>
          <AgentProjectAccess policy={policy} projects={directory.projects} />
          {!hasProjects && !directory.loading && !directory.error && !directory.more && <p>No Projects currently match this selection.</p>}
          <AgentProjectStatus directory={directory} />
        </details>}
      </section>}
      <section className="workspace-card agent-section agent-detail-card agent-signins-card" aria-label="Agent sign-ins">
        <h2 ref={signInsHeading} tabIndex={-1}><LogIn aria-hidden="true" />Agent sign-ins</h2>
        {!connection.authorizations.length ? <p>{connection.revoked ? "No sign-ins." : "Sign in from your agent to connect."}</p>
          : <ul className="agent-summary-list">{[...connection.authorizations, ...(olderSignIns?.authorizations ?? [])].map(grant =>
            <li key={grant.id} className="agent-management-row">
              <div><strong>{grant.clientName}</strong><p>Sign-in {agentSignInReference(grant.id)} · {authorizationLabel[grant.state]} · Ends by {dateLabel(grant.expiresAt)}</p>
                {policy && <CredentialPermissions key={grant.state} connectionId={connection.id} authorizationId={grant.id} />}
              </div>
              {!connection.revoked && grant.state === "authorized" && <IconButton variant="neutral" disabled={disabled}
                label={`Revoke OAuth authorization for ${grant.clientName}`}
                onClick={() => onAction({ kind: "revoke-oauth", id: grant.id, name: grant.clientName })}><Unplug aria-hidden="true" /></IconButton>}
            </li>)}</ul>}
        {signInsError && <p role="alert">{signInsError}</p>}
        {nextSignIns && <div className="agent-actions">
          <IconButton label="Load older sign-ins" variant="neutral" type="button" aria-disabled={signInsPending || disabled}
            onClick={event => { if (!disabled) void loadOlderSignIns(event.currentTarget); }}><ChevronDown aria-hidden="true" /></IconButton>
          {signInsPending && <span role="status">Loading sign-ins…</span>}
        </div>}
        <details className="agent-credential-tokens" open={advanced} onToggle={event => setAdvanced(event.currentTarget.open)}>
          <summary><KeyRound aria-hidden="true" />Personal access tokens</summary>
          {advanced && <PersonalTokens connection={connection} revision={tokenRevision} disabled={disabled} onAction={onAction} />}
        </details>
      </section>
    </div>
  </>;
}
