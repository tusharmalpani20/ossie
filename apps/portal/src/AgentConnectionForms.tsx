import { useEffect, useId, useRef, useState, type FormEvent, type ReactNode } from "react";
import { Checkbox } from "@ossie/ui/components/checkbox";
import { IconButton } from "@ossie/ui/components/icon-button";
import { ArrowLeft, ArrowRight, Check, ChevronDown, LoaderCircle, RotateCw, X } from "lucide-react";
import { DialogDescription } from "@ossie/ui/components/dialog";
import { Field, fieldDescription } from "@ossie/ui/components/field";
import { Input } from "@ossie/ui/components/input";
import { Select, SelectTrigger, SelectValue, SelectContent, SelectItem } from "@ossie/ui/components/select";
import { maxApprovedCredentials, type ConnectionProposal, type PersonalTokenProposal } from "@ossie/mcp/management";
import { defaultConnectionPolicy, sameConnectionPolicy, type ConnectionPolicy } from "@ossie/mcp/policy";
import type { Organization } from "./api";
import { agentSignInReference, listApprovalCredentials, type AgentConnection, type ApprovalCredentialPage, type PersonalToken } from "./agent-connections-api";
import { AgentPolicyFields, AgentPolicySummary } from "./AgentPolicyFields";
import { useAgentProjects } from "./use-agent-projects";

export const agentLabels = ["Claude web", "Claude Code", "Codex", "Cursor", "Antigravity", "VS Code / Copilot", "Other"];
const nameError = (value: string) => !value.trim() ? "Enter a name." :
  /[\u0000-\u001f\uD800-\uDFFF]/u.test(value) ? "Use text without control characters." : "";

function AgentSelect({ label, value, options, disabled, onChange }: {
  label: string; value: string; options: {value: string; label: string}[]; disabled: boolean; onChange: (value: string) => void;
}) {
  const id = useId();
  return <Field id={id} label={label}><Select value={value} items={options} disabled={disabled}
    onValueChange={next => { if (next !== null) onChange(next); }}>
    <SelectTrigger id={id}><SelectValue /></SelectTrigger><SelectContent>
      {options.map(option => <SelectItem key={option.value} value={option.value}>{option.label}</SelectItem>)}
    </SelectContent>
  </Select></Field>;
}

function Actions({ children }: { children: ReactNode }) {
  return <div className="agent-dialog-actions">{children}</div>;
}

function CredentialApprovalFields({ connectionId, disabled, selectedIds, stale, onChange, onRefreshed }: {
  connectionId: string; disabled: boolean; selectedIds: string[]; stale: boolean;
  onChange: (ids: string[]) => void; onRefreshed: () => void;
}) {
  const [page, setPage] = useState<ApprovalCredentialPage | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(false);
  const pending = useRef<AbortController | null>(null);
  const disclosure = useRef<HTMLDetailsElement>(null);
  const group = useId();
  const atLimit = selectedIds.length >= maxApprovedCredentials;
  useEffect(() => () => pending.current?.abort(), []);
  useEffect(() => {
    if (!stale || !disclosure.current) return;
    disclosure.current.open = true;
    disclosure.current.querySelector("summary")?.focus();
  }, [stale]);

  async function load(cursor: string | null = null, refresh = false) {
    if (pending.current) return;
    if (refresh) {
      onChange([]);
      setPage(null);
    }
    const controller = new AbortController();
    pending.current = controller;
    setLoading(true);
    setError(false);
    try {
      const result = await listApprovalCredentials(connectionId, cursor, controller.signal);
      if (!controller.signal.aborted) {
        setPage(previous => ({
          credentials: [...(cursor ? previous?.credentials ?? [] : []), ...result.credentials],
          nextCursor: result.nextCursor,
        }));
        if (refresh) {
          disclosure.current?.querySelector("summary")?.focus();
          onRefreshed();
        }
      }
    } catch {
      if (!controller.signal.aborted) setError(true);
    } finally {
      if (!controller.signal.aborted) {
        pending.current = null;
        setLoading(false);
      }
    }
  }

  return <details ref={disclosure} className="agent-policy-group" onToggle={event => {
    if (event.currentTarget.open && !page && !error && !stale) void load();
  }}>
    <summary>Approve access for existing credentials{selectedIds.length ? ` (${selectedIds.length} selected)` : ""}</summary>
    <p>Review the permissions above, then choose which sign-ins and tokens get them when you save.</p>
    {page && !page.credentials.length && <p>No active sign-ins or tokens are available.</p>}
    {page?.credentials.length ? <ul className="agent-choice-list">
      {page.credentials.map(credential => {
        const item = `${group}-${credential.id}`;
        const expiry = new Intl.DateTimeFormat(undefined, { dateStyle: "medium" }).format(new Date(credential.expiresAt));
        const reference = credential.kind === "oauth" ? `Sign-in · ${agentSignInReference(credential.id)}` : `Personal token · ••••${credential.suffix ?? ""}`;
        const lifetime = credential.kind === "oauth" ? `Ends by ${expiry}` : `Expires ${expiry}`;
        const checked = selectedIds.includes(credential.id);
        return <li key={credential.id}><label className="agent-choice">
          <Checkbox aria-labelledby={`${item} ${item}-reference`} aria-describedby={`${item}-expiry`}
            checked={checked} disabled={disabled || stale || (atLimit && !checked)}
            onCheckedChange={next => onChange(next ? [...selectedIds, credential.id] : selectedIds.filter(id => id !== credential.id))} />
          <span><strong id={item}>{credential.label}</strong><small>
            <span id={`${item}-reference`}>{reference}</span>{" · "}<span id={`${item}-expiry`}>{lifetime}</span>
          </small></span>
        </label></li>;
      })}
    </ul> : null}
    {atLimit && <p role="status">You can approve up to {maxApprovedCredentials.toLocaleString()} credentials per save.</p>}
    {loading && <p role="status">Loading sign-ins and tokens…</p>}
    {stale ? <div className="ossie-alert" role="alert">
      <p>{error ? "Could not refresh sign-ins and tokens. Try again." : "A selected credential is no longer available. Refresh the list and choose again."}</p>
      <p>Clear the selections to save without granting access.</p>
      <div className="agent-actions">
        <IconButton label="Refresh sign-ins and tokens" type="button" variant="neutral" disabled={disabled || loading}
          onClick={() => void load(null, true)}><RotateCw aria-hidden="true" /></IconButton>
        <IconButton label="Clear approval selections" type="button" variant="neutral" disabled={disabled || loading}
          onClick={() => {
            onChange([]);
            setPage(null);
            setError(false);
            if (disclosure.current) disclosure.current.open = false;
            disclosure.current?.querySelector("summary")?.focus();
            onRefreshed();
          }}><X aria-hidden="true" /></IconButton>
      </div>
    </div> : error ? <div className="ossie-alert" role="alert">
      <p>Could not load sign-ins and tokens.</p>
      <IconButton label="Retry sign-ins and tokens" type="button" variant="neutral" disabled={disabled}
        onClick={() => void load(page?.nextCursor)}><RotateCw aria-hidden="true" /></IconButton>
    </div> : page?.nextCursor && <IconButton label="Load more sign-ins and tokens" type="button" variant="neutral"
      disabled={disabled || loading} onClick={() => void load(page.nextCursor)}><ChevronDown aria-hidden="true" /></IconButton>}
  </details>;
}

export function ConnectionForm({
  organizations, initialOrganization, connection, disabled, onCancel, onSubmit, feedback,
  credentialsStale, policyStale, onCredentialsRefreshed,
}: {
  organizations: Organization[]; initialOrganization?: string; connection?: AgentConnection;
  disabled: boolean; onCancel: () => void; onSubmit: (proposal: ConnectionProposal) => void; feedback: ReactNode;
  credentialsStale: boolean; policyStale: boolean; onCredentialsRefreshed: () => void;
}) {
  const [name, setName] = useState(connection?.name ?? "");
  const [agent, setAgent] = useState("Other");
  const [policy, setPolicy] = useState<ConnectionPolicy>(() => connection?.policy ?? defaultConnectionPolicy(initialOrganization ?? organizations[0]?.id ?? ""));
  const [review, setReview] = useState(!!connection);
  const [error, setError] = useState("");
  const [removeUnavailableProjects, setRemoveUnavailableProjects] = useState(false);
  const [approvedAuthorizationIds, setApprovedAuthorizationIds] = useState<string[]>([]);
  const [approvalNotice, setApprovalNotice] = useState("");
  const nameId = useId();
  const focus = useRef<HTMLInputElement>(null);
  const policyTitle = useRef<HTMLHeadingElement>(null);
  const directory = useAgentProjects(policy.organizationId, review && policy.projects.mode === "selected");
  useEffect(() => { if (review) policyTitle.current?.focus(); }, [review]);
  const target = organizations.find(item => item.id === policy.organizationId);
  const locked = disabled || !target;
  const saveBlocked = locked || credentialsStale || policyStale;
  const hasUnavailableSelection = (connection?.unavailableProjects ?? 0) > 0 && policy.projects.mode === "selected";
  const canApprove = !hasUnavailableSelection || removeUnavailableProjects;
  function resetApprovals() {
    if (!approvedAuthorizationIds.length) return;
    setApprovedAuthorizationIds([]);
    setApprovalNotice("Permission changes cleared your credential selection. Choose the sign-ins and tokens again.");
  }
  function submit(event: FormEvent) {
    event.preventDefault();
    if (saveBlocked) return;
    if (!review) {
      const fieldError = nameError(name);
      setError(fieldError);
      if (fieldError) { focus.current?.focus(); return; }
      setReview(true);
      return;
    }
    const selected = policy.projects.mode === "selected" ? policy.projects.projectIds : null;
    const proposalPolicy = { ...policy, tools: [...policy.tools], capabilities: [...policy.capabilities],
      projects: selected ? { mode: "selected" as const, projectIds: [...selected] } : { mode: "all" as const } };
    if (connection) {
      const previous = connection.policy?.projects;
      const removedProjectIds = previous?.mode === "selected" && selected
        ? previous.projectIds.filter(id => !selected.includes(id))
        : undefined;
      onSubmit({ action: "set-policy", connectionId: connection.id, revision: connection.revision, policy: proposalPolicy,
        ...(removedProjectIds ? { removedProjectIds } : {}),
        ...(hasUnavailableSelection && removeUnavailableProjects ? { removeUnavailableProjects: true as const } : {}),
        ...(canApprove && approvedAuthorizationIds.length ? { approvedAuthorizationIds } : {}) });
    } else onSubmit({ action: "create", name: name.trim(), agentLabel: agent, policy: proposalPolicy });
  }
  return <form className="agent-dialog-form" onSubmit={submit} noValidate>
    <div className="agent-dialog-body">
      {!review ? <>
        <Field id={nameId} label="Connection name" error={error}>
          <Input ref={focus} id={nameId} disabled={disabled} value={name} maxLength={120}
            onChange={event => { setName(event.target.value); setError(""); }} aria-invalid={!!error} aria-describedby={fieldDescription(nameId, undefined, error)} />
        </Field>
        <AgentSelect label="Agent" options={agentLabels.map(label => ({ value: label, label }))} value={agent} disabled={disabled} onChange={setAgent} />
        <AgentSelect label="Organization" options={organizations.map(org => ({ value: org.id, label: org.name }))} value={policy.organizationId}
          disabled={disabled} onChange={id => setPolicy(previous => ({ ...previous, organizationId: id, projects: { mode: "all" } }))} />
      </> : <>
        <h3 className="agent-policy-title" ref={policyTitle} tabIndex={-1}>{target ? <>Access for {target.name}</> : "Organization unavailable"}</h3>
        {hasUnavailableSelection && <>
          <p>Unavailable Projects stay selected and become accessible again if your Project access returns.</p>
          <label className="agent-choice">
            <Checkbox aria-label="Remove unavailable project selections" checked={removeUnavailableProjects}
              disabled={saveBlocked} onCheckedChange={checked => {
                setRemoveUnavailableProjects(checked);
                resetApprovals();
              }} />
            <span>Remove unavailable project selections</span>
          </label>
        </>}
        <AgentPolicyFields value={policy} directory={directory} disabled={saveBlocked} onChange={next => {
          if (sameConnectionPolicy(policy, next)) return;
          setPolicy(next);
          resetApprovals();
        }} />
        {connection && <>
          <p>Removing access takes effect immediately for all sign-ins and tokens.</p>
          {approvalNotice && <p role="status">{approvalNotice}</p>}
          {canApprove ? <CredentialApprovalFields connectionId={connection.id} disabled={locked || policyStale}
            selectedIds={approvedAuthorizationIds} stale={credentialsStale} onRefreshed={onCredentialsRefreshed}
            onChange={ids => { setApprovedAuthorizationIds(ids); setApprovalNotice(""); }} />
            : <p>Remove unavailable Project selections above to approve added access for existing sign-ins and tokens.</p>}
        </>}
      </>}
      {feedback}
    </div>
    {connection ? <Actions>
      {!disabled && <IconButton label="Cancel" variant="neutral" type="button" onClick={onCancel}>
        <ArrowLeft aria-hidden="true" />
      </IconButton>}
      <IconButton label={disabled ? "Waiting for result…" : "Save permissions"} type="submit" disabled={saveBlocked}>
        {disabled ? <LoaderCircle className="motion-safe:animate-spin" aria-hidden="true" /> : <Check aria-hidden="true" />}
      </IconButton>
    </Actions> : <Actions>
      {!disabled && <IconButton label={review ? "Back" : "Cancel"} variant="neutral" type="button" onClick={review ? () => setReview(false) : onCancel}>
        <ArrowLeft aria-hidden="true" />
      </IconButton>}
      <IconButton label={disabled ? "Waiting for result…" : review ? "Create connection" : "Review access"} type="submit" disabled={locked}>
        {disabled ? <LoaderCircle className="motion-safe:animate-spin" aria-hidden="true" /> : review ? <Check aria-hidden="true" /> : <ArrowRight aria-hidden="true" />}
      </IconButton>
    </Actions>}
  </form>;
}

export function RenameConnectionForm({ name, disabled, onSave, onCancel, feedback }: {
  name: string; disabled: boolean; onSave: (name: string) => void; onCancel: () => void; feedback: ReactNode;
}) {
  const [value, setValue] = useState(name);
  const [error, setError] = useState("");
  const input = useRef<HTMLInputElement>(null);
  const id = useId();
  return <form className="agent-dialog-form" noValidate onSubmit={event => {
    event.preventDefault();
    const next = nameError(value);
    setError(next);
    if (next) { input.current?.focus(); return; }
    onSave(value.trim());
  }}>
    <div className="agent-dialog-body">
      <Field id={id} label="Connection name" error={error}><Input ref={input} id={id} value={value} maxLength={120}
        disabled={disabled} aria-invalid={!!error} aria-describedby={fieldDescription(id, undefined, error)}
        onChange={event => { setValue(event.target.value); setError(""); }} /></Field>
      {feedback}
    </div>
    <Actions>
      {!disabled && <IconButton label="Cancel" variant="neutral" type="button" onClick={onCancel}>
        <ArrowLeft aria-hidden="true" />
      </IconButton>}
      <IconButton label={disabled ? "Waiting for result…" : "Save name"} type="submit" disabled={disabled || value.trim() === name}>
        {disabled ? <LoaderCircle className="motion-safe:animate-spin" aria-hidden="true" /> : <Check aria-hidden="true" />}
      </IconButton>
    </Actions>
  </form>;
}

export function PersonalTokenForm({ connection, token, disabled, onSave, onCancel, feedback }: {
  connection: AgentConnection; token?: PersonalToken; disabled: boolean;
  onSave: (proposal: PersonalTokenProposal) => void; onCancel: () => void; feedback: ReactNode;
}) {
  const [label, setLabel] = useState(token?.label ?? "");
  const [days, setDays] = useState<7 | 30 | 90>(30);
  const [error, setError] = useState("");
  const input = useRef<HTMLInputElement>(null);
  const id = useId();
  const policy = connection.policy;
  return <form className="agent-dialog-form" noValidate onSubmit={event => {
    event.preventDefault();
    const next = nameError(label);
    setError(next);
    if (next) { input.current?.focus(); return; }
    const issuance = { label: label.trim(), days, policyVersion: connection.policyVersion };
    onSave(token ? { action: "replace", tokenId: token.id, ...issuance } : { action: "issue", ...issuance });
  }}>
    <div className="agent-dialog-body">
      <Field id={id} label="Token name" error={error}><Input ref={input} id={id} value={label} maxLength={120}
        disabled={disabled} aria-invalid={!!error} aria-describedby={fieldDescription(id, undefined, error)}
        onChange={event => { setLabel(event.target.value); setError(""); }} /></Field>
      <AgentSelect label="Expires after" value={String(days)} disabled={disabled}
        options={[7, 30, 90].map(value => ({ value: String(value), label: `${value} days` }))}
        onChange={value => setDays(value === "7" ? 7 : value === "90" ? 90 : 30)} />
      <DialogDescription>{policy && <>This token uses {policy.tools.length} selected tools and the current connection permissions in {connection.organization?.name}. </>}
        {token ? "Replacing the token immediately revokes its predecessor." : "Copy the token when it appears. Ossie shows it once."}
      </DialogDescription>
      {policy && <details className="agent-policy-group">
        <summary>Review token access</summary>
        <AgentPolicySummary policy={policy} />
      </details>}
      {feedback}
    </div>
    <Actions>
      {!disabled && <IconButton label="Cancel" type="button" variant="neutral" onClick={onCancel}>
        <ArrowLeft aria-hidden="true" />
      </IconButton>}
      <IconButton label={disabled ? "Waiting for result…" : token ? "Replace token" : "Create token"}
        type="submit" disabled={disabled || !policy}>
        {disabled ? <LoaderCircle className="motion-safe:animate-spin" aria-hidden="true" /> : <Check aria-hidden="true" />}
      </IconButton>
    </Actions>
  </form>;
}
