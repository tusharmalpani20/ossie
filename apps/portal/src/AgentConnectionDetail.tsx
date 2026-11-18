import { useEffect, useId, useState } from "react";
import { Button } from "@ossie/ui/components/button";
import { Field, fieldDescription } from "@ossie/ui/components/field";
import { Input } from "@ossie/ui/components/input";
import { Textarea } from "@ossie/ui/components/textarea";
import type { ConnectionPolicy } from "@ossie/mcp/policy";
import { api } from "./api";
import { agentConnectionsApi, type AgentConnection, type PersonalToken } from "./agent-connections-api";
import { AgentPolicySummary, AgentProjectAccess, AgentProjectStatus, projectIncluded } from "./AgentPolicyFields";
import { useAgentProjects } from "./use-agent-projects";

const agentSetup: Record<string, string> = {
  "Claude web": "In Claude, add a custom connector using the connection URL. Use Connect and approve access in Ossie.",
  "Claude Code": "Add a remote HTTP MCP server in Claude Code with this URL. Then open /mcp, select the server and sign in to Ossie.",
  Codex: "Add the remote server in Codex. If sign-in does not start automatically, use the sign-in action in Codex or the login command below.",
  Cursor: "Add the connection to your personal mcp.json, open its sign-in action in Cursor, and approve access in Ossie.",
  Antigravity: "Add the remote server to your MCP configuration. Select Authenticate in Antigravity and follow the browser prompts.",
  "VS Code / Copilot": "In VS Code, run MCP: Add Server, select HTTP and enter this URL. Start the server and sign in to Ossie when prompted.",
  Other: "Add a Streamable HTTP MCP server using this URL. If the client supports OAuth, follow its sign-in prompt.",
};

function setupExample(connection: AgentConnection) {
  const name = `ossie-${connection.id.toLowerCase()}`;
  const url = connection.endpoint;
  switch (connection.agentLabel) {
    case "Claude Code": return `claude mcp add --transport http ${name} "${url}"`;
    case "Codex": return `codex mcp add ${name} --url "${url}"\ncodex mcp login ${name}`;
    case "Cursor": return JSON.stringify({ mcpServers: { [name]: { url } } }, null, 2);
    case "Antigravity": return JSON.stringify({ mcpServers: { [name]: { serverUrl: url } } }, null, 2);
    case "VS Code / Copilot": return JSON.stringify({ servers: { [name]: { type: "http", url } } }, null, 2);
    default: return null;
  }
}

export function AgentCopyField({ label, value, buttonLabel, multiline = false }: {
  label: string; value: string; buttonLabel: string; multiline?: boolean;
}) {
  const id = useId();
  const [notice, setNotice] = useState("");
  const help = notice || undefined;
  return <div className="agent-copy-field">
    <Field id={id} label={label} help={help}>
      {multiline ? <Textarea id={id} value={value} rows={Math.max(2, value.split("\n").length)} aria-describedby={fieldDescription(id, help)}
        readOnly onFocus={event => event.target.select()} />
        : <Input id={id} value={value} aria-describedby={fieldDescription(id, help)} readOnly onFocus={event => event.target.select()} />}
    </Field>
    <Button variant="neutral" onClick={async () => {
      try { await navigator.clipboard.writeText(value); setNotice("Copied."); }
      catch { setNotice("Clipboard is unavailable. Select the value to copy it manually."); }
    }}>{buttonLabel}</Button>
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
    <Button variant="neutral" onClick={() => setRetry(value => value + 1)}>Retry permissions</Button>
  </p>;
  if (!result) return <p role="status">Loading credential permissions…</p>;
  if (!result.issued) return <p>Organization access is unavailable.</p>;
  return <div className="agent-credential-access">
    <h3>Approved when issued</h3>
    <AgentPolicySummary policy={result.issued} />
    {result.issued.selectedCount !== null && result.issued.projects.mode === "selected" &&
      result.issued.selectedCount > result.issued.projects.projectIds.length && <p>Some originally approved Projects are unavailable now.</p>}
    <h3>Effective access now</h3>
    {effective ? <>
      <AgentPolicySummary policy={effective} />
      <p>Current Project roles limit which tools the credential can use.</p>
      <AgentProjectAccess policy={effective} projects={directory.projects} />
      <AgentProjectStatus directory={directory} />
    </> : <p>This credential has no current access.</p>}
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
  return <div className="agent-token-section">
    <p>Use a personal access token only if your client supports an Authorization header. Choose a name and expiry. Keep your token private.</p>
    {error ? <div className="ossie-alert" role="alert"><p>{error}</p><Button variant="neutral" onClick={() => setRetry(value => value + 1)}>Retry tokens</Button></div>
      : !tokens ? <p role="status">Loading personal tokens…</p>
        : !tokens.length ? <p>No personal tokens.</p> : <ul className="agent-summary-list">
          {tokens.map(token => {
            const state = token.revokedAt ? "revoked" : Date.parse(token.expiresAt) <= Date.now() ? "expired" : "authorized";
            return <li key={token.id} className="agent-management-row">
              <div><strong>{token.label}</strong><p>••••{token.suffix} · {authorizationLabel[state]} · Expires {dateLabel(token.expiresAt)}</p>
                {connection.policy && <CredentialPermissions key={state} connectionId={connection.id} authorizationId={token.id} />}
              </div>
              {!connection.revoked && state !== "revoked" && <div className="agent-actions">
                {connection.policy && <Button variant="neutral" disabled={disabled} aria-label={`Replace token ${token.label}`}
                  onClick={() => onAction({ kind: "replace-token", token })}>Replace</Button>}
                <Button variant="neutral" disabled={disabled} aria-label={`Revoke token ${token.label}`}
                  onClick={() => onAction({ kind: "revoke-token", token })}>Revoke</Button>
              </div>}
            </li>;
          })}
        </ul>}
    {connection.policy && !connection.revoked && <div className="agent-actions">
      <Button disabled={disabled || !tokens || !!error || active >= 5} onClick={() => onAction({ kind: "issue-token" })}>Create personal token</Button>
      {active >= 5 && <p>Five active tokens are allowed. Revoke or replace a token to continue.</p>}
    </div>}
  </div>;
}

export function AgentConnectionDetail({ connection, disabled, tokenRevision, onAction }: {
  connection: AgentConnection; disabled: boolean; tokenRevision: number; onAction: (action: AgentAction) => void;
}) {
  const [advanced, setAdvanced] = useState(false);
  const policy = connection.policy;
  const example = setupExample(connection);
  const directory = useAgentProjects(policy?.organizationId ?? "", !!policy && !connection.revoked);
  const hasProjects = !!policy && directory.projects.some(project => projectIncluded(policy, project.id));
  return <>
    {!policy && <p className="ossie-alert" role="status">Organization access is unavailable. You can still revoke this connection and its credentials.</p>}
    {connection.revoked && <p role="status">This connection is revoked. Its credentials can no longer access Ossie.</p>}
    <section className="workspace-card agent-section" aria-label="Connection">
      <div className="agent-management-row"><div><h2>Connection</h2>
        <p>{connection.agentLabel} · {connection.organization?.name ?? "Organization unavailable"}</p>
      </div>{!connection.revoked && <div className="agent-actions">
        <Button variant="neutral" disabled={disabled} onClick={() => onAction({ kind: "rename" })}>Rename</Button>
        <Button variant="danger" disabled={disabled} onClick={() => onAction({ kind: "revoke" })}>Revoke connection</Button>
      </div>}</div>
      <dl className="agent-definition"><dt>Connection ID</dt><dd>{connection.id}</dd></dl>
      {!!policy && !connection.revoked && <>
        <AgentCopyField label="Connection URL" value={connection.endpoint} buttonLabel="Copy URL" />
        <p>{Object.hasOwn(agentSetup, connection.agentLabel) ? agentSetup[connection.agentLabel] : agentSetup.Other}</p>
        {example && <details className="agent-policy-group"><summary>Setup example</summary>
          <AgentCopyField label="Client configuration" value={example} buttonLabel="Copy configuration" multiline />
        </details>}
        <p>To reconnect after changing permissions or revoking a credential, select sign-in again in your client and approve the updated access.</p>
      </>}
    </section>
    {policy && <section className="workspace-card agent-section" aria-label="Permissions">
      <div className="agent-management-row"><h2>Permissions</h2>
        {!connection.revoked && <Button variant="neutral" disabled={disabled} onClick={() => onAction({ kind: "policy" })}>Edit permissions</Button>}
      </div>
      <p>{policy.projects.mode === "all" ? "All projects you can access now or in the future in this Organization."
        : `${policy.projects.projectIds.length} accessible selected Projects.`}</p>
      {connection.unavailableProjects > 0 && <p>Some previously selected Projects are unavailable.</p>}
      <details className="agent-policy-group"><summary>Selected tools and capabilities</summary>
        <AgentPolicySummary policy={policy} />
      </details>
      {!connection.revoked && <details className="agent-policy-group"><summary>Access by Project</summary>
        <p>These are the tools available if a credential is issued with the current settings. Existing credentials may have narrower approval.</p>
        <AgentProjectAccess policy={policy} projects={directory.projects} />
        {!hasProjects && !directory.loading && !directory.error && !directory.more && <p>No Projects currently match this selection.</p>}
        <AgentProjectStatus directory={directory} />
      </details>}
    </section>}
    <section className="workspace-card agent-section" aria-label="OAuth authorizations">
      <h2>OAuth authorizations</h2>
      {!connection.authorizations.length ? <p>{connection.revoked ? "No OAuth authorizations." : "Awaiting setup. Sign in from your agent to create an authorization."}</p>
        : <ul className="agent-summary-list">{connection.authorizations.map(grant =>
          <li key={grant.id} className="agent-management-row">
            <div><strong>{grant.clientName}</strong><p>Client-reported name · {authorizationLabel[grant.state]} · Ends by {dateLabel(grant.expiresAt)}</p>
              {grant.state === "authorized" && grant.policyVersion !== connection.policyVersion && <p>Approve again in the client to use added permissions.</p>}
              {policy && <CredentialPermissions key={grant.state} connectionId={connection.id} authorizationId={grant.id} />}
            </div>
            {!connection.revoked && grant.state === "authorized" && <Button variant="neutral" disabled={disabled}
              aria-label={`Revoke OAuth authorization for ${grant.clientName}`}
              onClick={() => onAction({ kind: "revoke-oauth", id: grant.id, name: grant.clientName })}>Revoke authorization</Button>}
          </li>)}</ul>}
    </section>
    <section className="workspace-card agent-section">
      <details open={advanced} onToggle={event => setAdvanced(event.currentTarget.open)}>
        <summary>Advanced · Personal access tokens</summary>
        {advanced && <PersonalTokens connection={connection} revision={tokenRevision} disabled={disabled} onAction={onAction} />}
      </details>
    </section>
  </>;
}
