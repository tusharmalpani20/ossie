import { useRef } from "react";
import { Button } from "@ossie/ui/components/button";
import { Field, fieldDescription } from "@ossie/ui/components/field";
import { Input } from "@ossie/ui/components/input";
import type { DraftStepSourceReview } from "./draft-step-source-actions";
import { sameStepSource, type DraftStepSourceProposal } from "./useDraftStepSource";
import "./step-source-link.css";

const help = "Use HTTP or HTTPS. No sign-in details, query parameters or fragments. Maximum 2,048 characters.";

export function StepSourceLinkEditor({ stepId, current, savedValue, proposal, disabled, writeReady, unavailableReason,
  onChange, onApply, onReset, onBlur }: {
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
  return <form className="step-source-editor" noValidate onSubmit={event => { event.preventDefault(); apply(false); }}>
    <h3>Source link</h3>
    <p>Readers can open this link in a new tab.</p>
    <div className="step-source-current"><strong>Current Draft source</strong><span>{current?.value ?? savedValue ?? "No source link"}</span></div>
    {conflict && <div className="step-source-conflict" role="status">
      <strong>Source link changed</strong><p>A collaborator changed this source link. Your proposed link remains below. Review the current Draft source before editing again.</p>
      <Button type="button" disabled={disabled} onClick={() => { onReset(); input.current?.focus(); }}>Use current source link</Button>
    </div>}
    <Field id={id} label="Source link to apply" help={help} error={error}>
      <Input ref={input} id={id} type="text" inputMode="url" autoComplete="off" placeholder="https://example.org/source"
        value={value} disabled={disabled || !current} aria-invalid={!!error} aria-describedby={fieldDescription(id, help, error)}
        onChange={event => onChange(event.target.value)} onBlur={onBlur} />
    </Field>
    {proposal?.error && !proposal.invalid && !conflict && <p className="error-banner" role="alert">{proposal.error}</p>}
    <div className="step-source-actions">
      <Button type="submit" disabled={blocked || !proposal || proposal.invalid}>Apply source link</Button>
      <Button type="button" variant="neutral" disabled={blocked || (!current?.value && !proposal)} onClick={() => apply(true)}>Clear source link</Button>
    </div>
    {disabled || !writeReady || !current ? <p className="content-note">{unavailableReason}</p> : !proposal && !current.value ?
      <p className="content-note">Enter a source link to apply. There is no Draft link to clear.</p> : null}
    {proposal && !conflict && <Button type="button" variant="neutral" onClick={() => { onReset(); input.current?.focus(); }}>Discard proposed source link</Button>}
  </form>;
}
