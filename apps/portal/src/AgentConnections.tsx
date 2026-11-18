import { useEffect, useRef, useState, type ReactNode } from "react";
import { CollectionPagination } from "@ossie/ui/components/collection-pagination";
import { IconButton } from "@ossie/ui/components/icon-button";
import { ArrowLeft, Bot, Check, ClipboardCheck, LoaderCircle, Plus, RotateCw, Unplug } from "lucide-react";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@ossie/ui/components/dialog";
import { EmptyStateIllustration } from "@ossie/ui/components/empty-state-illustration";
import { api, type Organization } from "./api";
import {
  agentConnectionsApi, agentConnectionsPath, useAgentConnectionOperation,
  type AgentConnection, type ListedAgentConnection,
} from "./agent-connections-api";
import { ConnectionForm, PersonalTokenForm, RenameConnectionForm } from "./AgentConnectionForms";
import { AgentConnectionDetail, AgentCopyField, authorizationLabel, type AgentAction } from "./AgentConnectionDetail";
import { AgentConnectionFilters, connectionFilters, type ConnectionFilters } from "./AgentConnectionFilters";
import { beforeNavigateEvent, navigate, useBrowserLocation } from "./navigation";
import "./agent-connections.css";

type Page = { connections: ListedAgentConnection[]; total: number; totalAll: number; page: number; pageSize: number };

export function AgentConnections({ actorId, organizations, activeOrganizationId }: {
  actorId: string; organizations: Organization[]; activeOrganizationId?: string;
}) {
  const route = useBrowserLocation();
  const selected = new URLSearchParams(route.split("?")[1]).get("connection");
  const connectionId = selected && /^[0-7][0-9A-HJKMNP-TV-Z]{25}$/.test(selected) ? selected : null;
  const [filters, setFilters] = useState(connectionFilters);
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
  const recoverPaginationFocus = useRef(false);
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
      : api<Page>(`${agentConnectionsApi}?${new URLSearchParams(Object.entries(filters).map(([key, value]) => [key, String(value)]))}`,
        undefined, controller.signal).then(value => { if (!controller.signal.aborted) setResult(value); });
    void work.catch(cause => { if (!controller.signal.aborted) setError(cause.message); })
      .finally(() => { if (!controller.signal.aborted) setPendingRead(false); });
    return () => controller.abort();
  }, [connectionId, revision, organizationFingerprint, filters]);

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
  useEffect(() => {
    if (pendingRead || !recoverPaginationFocus.current) return;
    recoverPaginationFocus.current = false;
    const focus = document.activeElement;
    if (focus === document.body || focus?.matches(":disabled")) heading.current?.focus();
  }, [pendingRead]);

  function updateFilters(patch: Partial<ConnectionFilters>) {
    recoverPaginationFocus.current = false;
    setResult(null);
    setPendingRead(true);
    setFilters(previous => ({ ...previous, ...patch }));
  }
  function updatePagination(patch: Partial<Pick<ConnectionFilters, "page" | "pageSize">>) {
    if (pendingRead) return;
    recoverPaginationFocus.current = true;
    setPendingRead(true);
    setFilters(previous => ({ ...previous, ...patch }));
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
    if (operation.error?.code === "approval_policy_changed") {
      focusAfterChange.current = true;
      setRevision(value => value + 1);
    }
    setAction(null);
    operation.clearError();
  }
  const feedback = <OperationFeedback state={operation} onReloadPolicy={closeAction} />;
  const tokenAction = action?.kind === "issue-token" || action?.kind === "replace-token";
  const canOpen = !locked && !action;
  let dialog: ReactNode = null;
  let title = "";
  if (action?.kind === "create" || (action?.kind === "policy" && connection)) {
    const edit = action.kind === "policy" ? connection ?? undefined : undefined;
    title = edit ? "Edit permissions" : "Create connection";
    dialog = <ConnectionForm organizations={organizations} initialOrganization={activeOrganizationId} connection={edit}
      credentialsStale={operation.error?.code === "approval_credentials_changed"} policyStale={operation.error?.code === "approval_policy_changed"}
      onCredentialsRefreshed={operation.clearError}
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
        {!locked && <IconButton label="Cancel" type="button" variant="neutral" onClick={closeAction}>
          <ArrowLeft aria-hidden="true" />
        </IconButton>}
        <IconButton label={locked ? "Waiting for result…" : "Revoke"} type="button" variant="danger" disabled={locked} onClick={() => {
          if (action.kind === "revoke-token") void operation.submit({ connectionId: connection.id, proposal: { action: "revoke", tokenId: action.token.id } });
          else if (action.kind === "revoke-oauth") void operation.submit({
            proposal: { action: "revoke-oauth", connectionId: connection.id, revision: connection.revision, authorizationId: action.id },
          });
          else void operation.submit({ proposal: { action: "revoke", connectionId: connection.id, revision: connection.revision } });
        }}>
          {locked ? <LoaderCircle className="motion-safe:animate-spin" aria-hidden="true" /> : <Unplug aria-hidden="true" />}
        </IconButton>
      </div></>;
  }

  return <section className={selected ? "agent-connections" : "agent-connections agent-connections-index"} aria-label="Agent Connections">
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
    {selected && pendingRead && <div className="workspace-card" role="status">Loading connection…</div>}
    {selected && error && <div className="ossie-alert" role="alert"><p>{error}</p>
      <IconButton label="Retry" variant="neutral" onClick={() => setRevision(value => value + 1)}><RotateCw aria-hidden="true" /></IconButton>
    </div>}
    {selected ? connection ? <AgentConnectionDetail key={connection.id} connection={connection} disabled={locked} tokenRevision={tokenRevision} onAction={choose} />
      : !connectionId && <div className="workspace-card collection-state"><EmptyStateIllustration kind="permission" /><h2>This connection is unavailable</h2></div>
      : <section className="collection-card agent-collection" aria-label="Connections" aria-busy={pendingRead}>
        <AgentConnectionFilters filters={filters} organizations={organizations} disabled={!canOpen} update={updateFilters} />
        {error ? <div className="ossie-alert" role="alert"><p>{error}</p>
          <IconButton label="Retry" variant="neutral" onClick={() => setRevision(value => value + 1)}><RotateCw aria-hidden="true" /></IconButton>
        </div> : !result ? <p role="status">Loading Agent Connections…</p> : <>
        {!!result.connections.length ? <div className="agent-collection-results">
          <div className="project-row-labels agent-collection-row" aria-hidden="true">
            <span>Connection</span><span>Agent</span><span>Organization</span><span>Status</span>
          </div>
          <ul className="agent-collection-list">
          {result.connections.map(item => {
            const state = item.revoked ? "Revoked" : !item.organization ? "Organization unavailable"
              : item.authorizationState ? authorizationLabel[item.authorizationState] : "Awaiting setup";
            return <li key={item.id} className="project-row agent-collection-row">
              <div className="agent-collection-name">
                <span className="agent-collection-icon"><Bot aria-hidden="true" /></span>
                <button type="button" className="project-name" title={item.name} disabled={!canOpen} onClick={() => openDetail(item.id)}>
                  {item.name}
                </button>
              </div>
              <span className="agent-collection-meta">{item.agentLabel}</span>
              <span className="agent-collection-meta">{item.organization?.name ?? "Organization unavailable"}</span>
              <span className="role-badge">{state}</span>
            </li>;
          })}
          </ul>
        </div> : <div className="collection-state">
          <EmptyStateIllustration kind={organizations.length ? "agent-connections" : "permission"} />
          <h2>{result.totalAll ? "No matching connections" : "No agent connections yet"}</h2>
          <p>{result.totalAll ? "Try a different search or clear the filters."
            : organizations.length ? "Create a named connection and choose the Projects and tools an agent can use."
              : "Join or create an Organization before setting up a connection."}</p>
        </div>}
        {!!result.total && <CollectionPagination total={result.total} page={result.page} pageSize={result.pageSize}
          onPage={page => updatePagination({ page })} onPageSize={pageSize => updatePagination({ page: 1, pageSize })}
          disabled={!canOpen} ariaLabel="Connection pages" />}
        </>}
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
        <div className="agent-dialog-actions">
          <IconButton label="Done" type="button" onClick={() => setReveal(null)}><Check aria-hidden="true" /></IconButton>
        </div>
      </DialogContent>}
    </Dialog>
  </section>;
}

function OperationFeedback({ state, onReloadPolicy }: {
  state: ReturnType<typeof useAgentConnectionOperation>; onReloadPolicy: () => void;
}) {
  const checking = state.locked?.phase === "checking";
  if (state.locked?.phase === "unknown" || state.locked?.phase === "checking")
    return <div className="ossie-alert agent-recovery" role="status">
      <p>{state.locked.message ?? "Checking the result…"}</p>
      <IconButton label="Check status" variant="neutral" type="button" disabled={checking} onClick={() => void state.check()}>
        {checking ? <LoaderCircle className="motion-safe:animate-spin" aria-hidden="true" /> : <ClipboardCheck aria-hidden="true" />}
      </IconButton>
    </div>;
  if (state.error?.code === "approval_policy_changed") return <div className="ossie-alert agent-recovery" role="alert">
    <p>Permissions changed while you were editing. Close and reload to review the latest version. Your unsaved edits will be discarded.</p>
    <IconButton label="Close and reload permissions" type="button" variant="neutral" onClick={onReloadPolicy}>
      <RotateCw aria-hidden="true" />
    </IconButton>
  </div>;
  if (state.error && state.error.code !== "approval_credentials_changed")
    return <p className="ossie-alert" role="alert">{state.error.message}</p>;
  return null;
}
