import { useEffect, useId, useRef, useState, type FormEvent, type ReactNode } from "react";
import { Button } from "@ossie/ui/components/button";
import { IconButton } from "@ossie/ui/components/icon-button";
import { ArrowLeft, ArrowRight, Check, LoaderCircle } from "lucide-react";
import { DialogDescription } from "@ossie/ui/components/dialog";
import { Field, fieldDescription } from "@ossie/ui/components/field";
import { Input } from "@ossie/ui/components/input";
import { Select, SelectTrigger, SelectValue, SelectContent, SelectItem } from "@ossie/ui/components/select";
import type { ConnectionProposal, PersonalTokenProposal } from "@ossie/mcp/management";
import { defaultConnectionPolicy, type ConnectionPolicy } from "@ossie/mcp/policy";
import type { Organization } from "./api";
import type { AgentConnection, PersonalToken } from "./agent-connections-api";
import { AgentPolicyFields, AgentPolicySummary } from "./AgentPolicyFields";
import { useAgentProjects } from "./use-agent-projects";

const agents = ["Claude web", "Claude Code", "Codex", "Cursor", "Antigravity", "VS Code / Copilot", "Other"];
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

export function ConnectionForm({ organizations, initialOrganization, connection, disabled, onCancel, onSubmit, feedback }: {
  organizations: Organization[]; initialOrganization?: string; connection?: AgentConnection;
  disabled: boolean; onCancel: () => void; onSubmit: (proposal: ConnectionProposal) => void; feedback: ReactNode;
}) {
  const [name, setName] = useState(connection?.name ?? "");
  const [agent, setAgent] = useState("Other");
  const [policy, setPolicy] = useState<ConnectionPolicy>(() => connection?.policy ?? defaultConnectionPolicy(initialOrganization ?? organizations[0]?.id ?? ""));
  const [review, setReview] = useState(!!connection);
  const [error, setError] = useState("");
  const nameId = useId();
  const focus = useRef<HTMLInputElement>(null);
  const policyTitle = useRef<HTMLParagraphElement>(null);
  const directory = useAgentProjects(policy.organizationId, review && policy.projects.mode === "selected");
  useEffect(() => { if (review) policyTitle.current?.focus(); }, [review]);
  const target = organizations.find(item => item.id === policy.organizationId);
  const locked = disabled || !target;
  function submit(event: FormEvent) {
    event.preventDefault();
    if (locked) return;
    if (!review) {
      const fieldError = nameError(name);
      setError(fieldError);
      if (fieldError) { focus.current?.focus(); return; }
      setReview(true);
      return;
    }
    onSubmit(connection ? { action: "set-policy", connectionId: connection.id, revision: connection.revision,
      policy: { ...policy, tools: [...policy.tools], capabilities: [...policy.capabilities],
        projects: policy.projects.mode === "all" ? policy.projects : { mode: "selected", projectIds: [...policy.projects.projectIds] } } }
      : { action: "create", name: name.trim(), agentLabel: agent, policy: { ...policy, tools: [...policy.tools], capabilities: [...policy.capabilities],
        projects: policy.projects.mode === "all" ? policy.projects : { mode: "selected", projectIds: [...policy.projects.projectIds] } } });
  }
  return <form className="agent-dialog-form" onSubmit={submit} noValidate>
    <div className="agent-dialog-body">
      {!review ? <>
        <Field id={nameId} label="Connection name" error={error}>
          <Input ref={focus} id={nameId} disabled={disabled} value={name} maxLength={120}
            onChange={event => { setName(event.target.value); setError(""); }} aria-invalid={!!error} aria-describedby={fieldDescription(nameId, undefined, error)} />
        </Field>
        <AgentSelect label="Agent" options={agents.map(label => ({ value: label, label }))} value={agent} disabled={disabled} onChange={setAgent} />
        <AgentSelect label="Organization" options={organizations.map(org => ({ value: org.id, label: org.name }))} value={policy.organizationId}
          disabled={disabled} onChange={id => setPolicy(previous => ({ ...previous, organizationId: id, projects: { mode: "all" } }))} />
      </> : <>
        <p ref={policyTitle} tabIndex={-1}>{target ? <>Access for <strong>{target.name}</strong></> : "The Organization is unavailable."}</p>
        {(connection?.unavailableProjects ?? 0) > 0 && <p role="status">Some previously selected Projects are unavailable. Saving this policy drops those selections.</p>}
        <AgentPolicyFields value={policy} directory={directory} disabled={locked} onChange={setPolicy} />
        {connection && <p>Reductions apply to existing credentials immediately. To use added permissions, reconnect using OAuth or issue a new token.</p>}
      </>}
      {feedback}
    </div>
    {connection ? <Actions>
      {!disabled && <Button variant="neutral" type="button" onClick={onCancel}>Cancel</Button>}
      <Button type="submit" disabled={locked}>{disabled ? "Waiting for result…" : "Save permissions"}</Button>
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
    <Actions>{!disabled && <Button variant="neutral" onClick={onCancel}>Cancel</Button>}
      <Button type="submit" disabled={disabled || value.trim() === name}>{disabled ? "Waiting for result…" : "Save name"}</Button>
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
    <Actions>{!disabled && <Button variant="neutral" onClick={onCancel}>Cancel</Button>}
      <Button type="submit" disabled={disabled || !policy}>{disabled ? "Waiting for result…" : token ? "Replace token" : "Create token"}</Button>
    </Actions>
  </form>;
}
