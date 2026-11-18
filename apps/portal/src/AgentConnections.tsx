import { useEffect, useRef, useState, type ReactNode } from "react";
import { Button } from "@ossie/ui/components/button";
import { IconButton } from "@ossie/ui/components/icon-button";
import { ArrowLeft, ArrowRight, Plus } from "lucide-react";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@ossie/ui/components/dialog";
import { EmptyStateIllustration } from "@ossie/ui/components/empty-state-illustration";
import { api, type Organization } from "./api";
import {
  agentConnectionsApi, agentConnectionsPath, useAgentConnectionOperation,
  type AgentConnection, type ListedAgentConnection,
} from "./agent-connections-api";
import { ConnectionForm, PersonalTokenForm, RenameConnectionForm } from "./AgentConnectionForms";
import { AgentConnectionDetail, AgentCopyField, authorizationLabel, type AgentAction } from "./AgentConnectionDetail";
import { beforeNavigateEvent, navigate, useBrowserLocation } from "./navigation";
import "./agent-connections.css";

type Page = { connections: ListedAgentConnection[]; nextCursor: string | null };

export function AgentConnections({ actorId, organizations, activeOrganizationId }: {
  actorId: string; organizations: Organization[]; activeOrganizationId?: string;
}) {
  const route = useBrowserLocation();
  const selected = new URLSearchParams(route.split("?")[1]).get("connection");
  const connectionId = selected && /^[0-7][0-9A-HJKMNP-TV-Z]{25}$/.test(selected) ? selected : null;
  const [result, setResult] = useState<Page | null>(null);
  const [detail, setDetail] = useState<AgentConnection | null>(null);
  const [action, setAction] = useState<AgentAction | null>(null);
  const [revision, setRevision] = useState(0);
  const [tokenRevision, setTokenRevision] = useState(0);
  const [error, setError] = useState("");
  const [pendingRead, setPendingRead] = useState(false);
  const [notice, setNotice] = useState("");
  const [reveal, setReveal] = useState<{ connectionId: string; value: string } | null>(null);
  const secret = reveal?.connectionId === connectionId ? reveal?.value ?? "" : "";
  const heading = useRef<HTMLHeadingElement>(null);
  const focusAfterChange = useRef(false);
  const dialogFinalFocus = useRef<HTMLElement>(null);
  const canRefresh = useRef(true);
  const guard = useRef(false);

  const connection = detail?.id === connectionId ? detail : null;
  const operation = useAgentConnectionOperation(actorId, settled => {
    guard.current = false;
    const { receipt } = settled;
    setAction(null);
    if (!receipt.tokenId) setRevision(value => value + 1);
    setTokenRevision(value => value + 1);
    if (settled.secret) setReveal({ connectionId: receipt.connectionId, value: settled.secret });
    if (settled.secretUnavailable) setNotice("The token was created without a confirmed reply. Its secret cannot be recovered. Revoke it or create a replacement.");
    else setNotice(receipt.action === "create" ? "Connection created." : "Change saved.");
    if (receipt.action === "create" || (settled.secretUnavailable && !connectionId)) openDetail(receipt.connectionId);
    else focusAfterChange.current = true;
  });
  const locked = !!operation.locked;
  guard.current = locked;
  canRefresh.current = !action && !locked && !secret;
  useEffect(() => { setReveal(null); }, [connectionId]);
  const organizationFingerprint = organizations.map(org => `${org.id}:${org.role}`).join(",");
  useEffect(() => {
    const controller = new AbortController();
    setError("");
    setPendingRead(true);
    if (connectionId) setDetail(null);
    const work = connectionId ? api<AgentConnection>(`${agentConnectionsApi}/${connectionId}`, undefined, controller.signal)
      .then(value => { if (!controller.signal.aborted) setDetail(value); })
      : api<Page>(agentConnectionsApi, undefined, controller.signal).then(value => { if (!controller.signal.aborted) setResult(value); });
    void work.catch(cause => { if (!controller.signal.aborted) setError(cause.message); })
      .finally(() => { if (!controller.signal.aborted) setPendingRead(false); });
    return () => controller.abort();
  }, [connectionId, revision, organizationFingerprint]);

  useEffect(() => {
    const block = (event: Event) => {
      if (!guard.current) return;
      event.preventDefault();
      setNotice("Wait for the result or use Check status before leaving.");
    };
    const unload = (event: BeforeUnloadEvent) => {
      if (guard.current) { event.preventDefault(); event.returnValue = ""; }
    };
    const refreshOnFocus = () => { if (canRefresh.current) setRevision(value => value + 1); };
    window.addEventListener(beforeNavigateEvent, block);
    window.addEventListener("beforeunload", unload);
    window.addEventListener("focus", refreshOnFocus);
    return () => {
      window.removeEventListener(beforeNavigateEvent, block);
      window.removeEventListener("beforeunload", unload);
      window.removeEventListener("focus", refreshOnFocus);
    };
  }, []);
  useEffect(() => {
    if (focusAfterChange.current && !pendingRead && !action) {
      focusAfterChange.current = false;
      heading.current?.focus();
    }
  }, [connectionId, pendingRead, action, revision]);

  async function loadMore() {
    const cursor = result?.nextCursor;
    if (!cursor || pendingRead) return;
    setPendingRead(true);
    setError("");
    try {
      const next = await api<Page>(`${agentConnectionsApi}?cursor=${encodeURIComponent(cursor)}`);
      setResult(previous => ({ ...next, connections: [...(previous?.connections ?? []), ...next.connections] }));
    } catch (cause) { setError((cause as Error).message); }
    finally { setPendingRead(false); }
  }
  function openDetail(id: string) {
    focusAfterChange.current = true;
    navigate(`${agentConnectionsPath}?connection=${id}`);
  }
  function choose(next: AgentAction) {
    dialogFinalFocus.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    setNotice("");
    operation.clearError();
    setAction(next);
  }
  function closeAction() {
    if (locked) return;
    setAction(null);
    operation.clearError();
  }
  const feedback = <OperationFeedback state={operation} />;
  const tokenAction = action?.kind === "issue-token" || action?.kind === "replace-token";
  const canOpen = !locked && !action;
  let dialog: ReactNode = null;
  let title = "";
  if (action?.kind === "create" || (action?.kind === "policy" && connection)) {
    const edit = action.kind === "policy" ? connection ?? undefined : undefined;
    title = edit ? "Edit permissions" : "Create connection";
    dialog = <ConnectionForm organizations={organizations} initialOrganization={activeOrganizationId} connection={edit}
      disabled={locked} onCancel={closeAction} feedback={feedback} onSubmit={proposal => void operation.submit({ proposal })} />;
  } else if (action?.kind === "rename" && connection) {
    title = "Rename connection";
    dialog = <RenameConnectionForm name={connection.name} disabled={locked} onCancel={closeAction} feedback={feedback}
      onSave={name => void operation.submit({ proposal: { action: "rename", connectionId: connection.id, revision: connection.revision, name } })} />;
  } else if (tokenAction && connection) {
    const token = action.kind === "replace-token" ? action.token : undefined;
    title = token ? "Replace personal token" : "Create personal token";
    dialog = <PersonalTokenForm connection={connection} token={token} disabled={locked} onCancel={closeAction} feedback={feedback}
      onSave={proposal => void operation.submit({ connectionId: connection.id, proposal })} />;
  } else if (connection && action && ["revoke", "revoke-oauth", "revoke-token"].includes(action.kind)) {
    title = action.kind === "revoke" ? "Revoke connection?" : action.kind === "revoke-oauth" ? "Revoke OAuth authorization?" : "Revoke personal token?";
    const description = action.kind === "revoke" ? `All credentials for ${connection.name} will stop working immediately.`
      : action.kind === "revoke-oauth" ? `The OAuth authorization for ${action.name} will stop working immediately.`
        : action.kind === "revoke-token" ? `The token ${action.token.label} will stop working immediately.` : "";
    dialog = <><div className="agent-dialog-body"><DialogDescription>{description}</DialogDescription>{feedback}</div>
      <div className="agent-dialog-actions">
        {!locked && <Button variant="neutral" onClick={closeAction}>Cancel</Button>}
        <Button variant="danger" disabled={locked} onClick={() => {
          if (action.kind === "revoke-token") void operation.submit({ connectionId: connection.id, proposal: { action: "revoke", tokenId: action.token.id } });
          else if (action.kind === "revoke-oauth") void operation.submit({
            proposal: { action: "revoke-oauth", connectionId: connection.id, revision: connection.revision, authorizationId: action.id },
          });
          else void operation.submit({ proposal: { action: "revoke", connectionId: connection.id, revision: connection.revision } });
        }}>{locked ? "Waiting for result…" : "Revoke"}</Button>
      </div></>;
  }

  return <section className="agent-connections" aria-label="Agent Connections">
    <header className="agent-management-row">
      <div className="agent-title-group">
        {selected && <IconButton label="Back to Agent Connections" variant="neutral" disabled={!canOpen} onClick={() => {
          focusAfterChange.current = true; setNotice(""); navigate(agentConnectionsPath);
        }}><ArrowLeft aria-hidden="true" /></IconButton>}
        <h1 ref={heading} tabIndex={-1} className="workspace-page-title">{connection?.name ?? "Agent Connections"}</h1>
      </div>
      {!selected && !!organizations.length && <IconButton label="Create connection" disabled={locked} onClick={() => choose({ kind: "create" })}>
        <Plus aria-hidden="true" />
      </IconButton>}
    </header>
    {notice && <p role="status">{notice}</p>}
    {!action && feedback}
    {pendingRead && (!result || selected) && <div className="workspace-card" role="status">Loading {selected ? "connection" : "Agent Connections"}…</div>}
    {error && <div className="ossie-alert" role="alert"><p>{error}</p><Button variant="neutral" onClick={() => setRevision(value => value + 1)}>Retry</Button></div>}
    {selected ? connection ? <AgentConnectionDetail key={connection.id} connection={connection} disabled={locked} tokenRevision={tokenRevision} onAction={choose} />
      : !connectionId && <div className="workspace-card collection-state"><EmptyStateIllustration kind="permission" /><h2>This connection is unavailable</h2></div>
      : result && !error && <section className="workspace-card agent-section">
        {!!result.connections.length ? <ul className="agent-summary-list">
          {result.connections.map(item => {
            const state = item.revoked ? "Revoked" : !item.organization ? "Organization unavailable"
              : item.authorizationState ? authorizationLabel[item.authorizationState] : "Awaiting setup";
            return <li key={item.id} className="agent-management-row">
              <div><strong>{item.name}</strong><p>{item.agentLabel} · {item.organization?.name ?? "Organization unavailable"}</p></div>
              <div className="agent-actions"><span className="role-badge">{state}</span>
                <IconButton variant="neutral" disabled={!canOpen} label={`Open connection ${item.name}`} onClick={() => openDetail(item.id)}>
                  <ArrowRight aria-hidden="true" />
                </IconButton>
              </div>
            </li>;
          })}
        </ul> : <div className="collection-state">
          <EmptyStateIllustration kind={organizations.length ? "agent-connections" : "permission"} />
          <h2>No agent connections yet</h2>
          <p>{organizations.length ? "Create a named connection and choose the Projects and tools an agent can use."
            : "Join or create an Organization before setting up a connection."}</p>
        </div>}
        {!!result.nextCursor && <div className="agent-actions"><Button variant="neutral" disabled={pendingRead || !canOpen} onClick={() => void loadMore()}>Load more connections</Button></div>}
      </section>}
    <Dialog open={!!dialog} onOpenChange={open => { if (!open) closeAction(); }}>
      <DialogContent className="agent-dialog" showCloseButton={!locked} finalFocus={() => dialogFinalFocus.current ?? heading.current}>
        <header className="agent-dialog-header"><DialogTitle>{title}</DialogTitle></header>
        {dialog}
      </DialogContent>
    </Dialog>
    <Dialog open={!!secret} onOpenChange={open => { if (!open) setReveal(null); }}>
      {secret && <DialogContent className="agent-dialog">
        <header className="agent-dialog-header"><DialogTitle>Copy your personal token</DialogTitle>
          <DialogDescription>Save this token now. Ossie won’t show it again.</DialogDescription></header>
        <div className="agent-dialog-body"><AgentCopyField label="Personal access token" value={secret} buttonLabel="Copy token" />
          <p>In clients that support custom headers, set the Authorization header to Bearer followed by this token.</p>
        </div>
        <div className="agent-dialog-actions"><Button onClick={() => setReveal(null)}>Done</Button></div>
      </DialogContent>}
    </Dialog>
  </section>;
}

function OperationFeedback({ state }: { state: ReturnType<typeof useAgentConnectionOperation> }) {
  if (state.locked?.phase === "unknown" || state.locked?.phase === "checking")
    return <div className="ossie-alert agent-recovery" role="status">
      <p>{state.locked.message ?? "Checking the result…"}</p>
      <Button variant="neutral" disabled={state.locked.phase === "checking"} onClick={() => void state.check()}>Check status</Button>
    </div>;
  if (state.error) return <p className="ossie-alert" role="alert">{state.error}</p>;
  return null;
}
