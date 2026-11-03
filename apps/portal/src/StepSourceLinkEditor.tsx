import { useRef } from "react";
import { IconButton } from "@ossie/ui/components/icon-button";
import { CancelChangesActionIcon, SaveChangesActionIcon, DeleteActionIcon } from "@ossie/ui/components/ossie-action-icons";
import { Button } from "@ossie/ui/components/button";
import { Field, fieldDescription } from "@ossie/ui/components/field";
import { Input } from "@ossie/ui/components/input";
import type { DraftStepSourceReview } from "./draft-step-source-actions";
import { sameStepSource, type DraftStepSourceProposal } from "./useDraftStepSource";
import "./step-source-link.css";

const help = "Use HTTP or HTTPS. No sign-in details, query parameters or fragments. Maximum 2,048 characters.";

export function StepSourceLinkEditor({ stepId, current, savedValue, proposal, disabled, writeReady, unavailableReason,
  onChange, onApply, onReset, onBlur, compact = false }: {
  compact?: boolean;
  stepId: string; current: DraftStepSourceReview | null; savedValue: string | null;
  proposal?: DraftStepSourceProposal; disabled: boolean; writeReady: boolean; unavailableReason: string;
  onChange: (value: string) => void; onApply: (clear: boolean) => boolean;
  onReset: () => void; onBlur: () => void;
}) {
  const input = useRef<HTMLInputElement>(null);
  const id = `step-source-${stepId}`, value = proposal?.value ?? current?.value ?? savedValue ?? "";
  const conflict = !!proposal && !!current && !sameStepSource(proposal.review, current);
  const blocked = disabled || !writeReady || !current || conflict;
  const error = proposal?.invalid ? proposal.error : undefined;
  function apply(clear: boolean) {
    if (blocked || (!clear && (!proposal || proposal.invalid))) return;
    if (!onApply(clear)) input.current?.focus();
  }
  return <form className={`step-source-editor${compact ? " step-source-editor-compact" : ""}`} noValidate onSubmit={event => { event.preventDefault(); apply(false); }}>
    {!compact && <><h3>Source link</h3>
    <p>Readers can open this link in a new tab.</p>
    <div className="step-source-current"><strong>Current Draft source</strong><span>{current?.value ?? savedValue ?? "No source link"}</span></div></>}
    {compact && conflict && <div className="step-source-current"><strong>Current source link</strong><span>{current?.value || "No source link"}</span></div>}
    {conflict && <div className="step-source-conflict" role="status">
      <strong>Source link changed</strong><p>A collaborator changed this source link. Your proposed link remains below. Review the current Draft source before editing again.</p>
      <Button type="button" disabled={disabled} onClick={() => { onReset(); input.current?.focus(); }}>Use current source link</Button>
    </div>}
    <Field id={id} label={compact ? "Source webpage" : "Source link to apply"} help={compact ? "Optional webpage readers can open from this Step." : help} error={error}>
      <Input ref={input} id={id} type="text" inputMode="url" autoComplete="off" placeholder="https://example.org/source"
        value={value} disabled={disabled || !current} aria-invalid={!!error} aria-describedby={fieldDescription(id, compact ? "Optional webpage readers can open from this Step." : help, error)}
        onChange={event => onChange(event.target.value)} onBlur={onBlur} />
    </Field>
    {proposal?.error && !proposal.invalid && !conflict && <p className="error-banner" role="alert">{proposal.error}</p>}
    <div className="step-source-actions">
      {compact ? <>
        {proposal && <IconButton type="button" variant="neutral" label="Cancel source link changes" onClick={() => { onReset(); input.current?.focus(); }}><CancelChangesActionIcon /></IconButton>}
        {!proposal && current?.value && <IconButton type="button" variant="danger" label="Clear source link" disabled={blocked} onClick={() => apply(true)}><DeleteActionIcon /></IconButton>}
        <IconButton type="submit" label="Save source link" disabled={blocked || !proposal || proposal.invalid}><SaveChangesActionIcon /></IconButton>
      </> : <>
        <Button type="submit" disabled={blocked || !proposal || proposal.invalid}>Apply source link</Button>
        <Button type="button" variant="neutral" disabled={blocked || (!current?.value && !proposal)} onClick={() => apply(true)}>Clear source link</Button>
      </>}
    </div>
    {(disabled || !writeReady || !current) && <p className="content-note">{compact ? "Source link editing is temporarily unavailable." : unavailableReason}</p>}
    {!compact && !disabled && writeReady && current && !proposal && !current.value && <p className="content-note">Enter a source link to apply. There is no Draft link to clear.</p>}
    {!compact && proposal && !conflict && <Button type="button" variant="neutral" onClick={() => { onReset(); input.current?.focus(); }}>Discard proposed source link</Button>}
  </form>;
}
