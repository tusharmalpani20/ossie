import { draftControlReadinessMessage, type DraftControlReadiness } from "./draft-control-readiness";
import { useId, useRef } from 'react';
import { Button } from '@ossie/ui/components/button';
import { IconButton } from '@ossie/ui/components/icon-button';
import { SaveChangesActionIcon, CancelChangesActionIcon } from '@ossie/ui/components/ossie-action-icons';
import { Field, fieldDescription } from '@ossie/ui/components/field';
import { Input } from '@ossie/ui/components/input';
import type { DraftIconReview } from './draft-icon-actions';
import { sameIconReview, type useDraftIcon } from './useDraftIcon';
import './draft-metadata.css';

export function DraftIconEditor({ saved, icon, disabled, readiness, compact = false }: {
  saved: DraftIconReview | null; icon: ReturnType<typeof useDraftIcon>; disabled: boolean; readiness?: DraftControlReadiness; compact?: boolean;
}) {
  const id = useId(), input = useRef<HTMLInputElement>(null), heading = useRef<HTMLHeadingElement>(null);
  const currentScope = useRef('');
  currentScope.current = saved ? JSON.stringify([icon.scopeKey, saved.contentId, saved.generation, saved.roomIdentity]) : '';
  if (!saved) return <section className="draft-metadata-editor workspace-card"><h2>Document icon</h2><p>The icon is unavailable until the authorized Draft is ready.</p></section>;
  const scope = currentScope.current, proposal = icon.proposal;
  const value = proposal ? proposal.value : saved.value;
  const stale = !!proposal && !sameIconReview(proposal.review, saved);
  const retired = !!proposal && (proposal.review.generation !== saved.generation || proposal.review.roomIdentity !== saved.roomIdentity);
  const help = compact ? 'One emoji, e.g. 🐙.' : 'Paste one complete emoji, such as 🐙 or 👩🏽‍💻, using your device’s emoji input. Spaces and additional text are not allowed. Apply saves it; Clear removes it.';
  function current() { return scope === currentScope.current && icon.isCurrentScope(); }
  function focusInput() {
    requestAnimationFrame(() => {
      if (!current()) return;
      if (input.current?.isConnected && !input.current.disabled) input.current.focus();
      else heading.current?.focus();
    });
  }
  function discard() { if (!current()) return; icon.discard(); focusInput(); }
  return <form className="draft-metadata-editor workspace-card" noValidate onSubmit={event => {
    event.preventDefault();
    if (!current() || disabled || stale || retired || !proposal) return;
    if (!icon.apply()) focusInput();
  }}>
    <h2 ref={heading} tabIndex={-1}>Document icon</h2>
    {(!compact || proposal) && <p role={compact ? 'status' : undefined}>{proposal ? (compact ? 'Unsaved icon changes' : 'Unapplied icon · Not saved') : 'Optional emoji displayed beside the Document title.'}</p>}
    {proposal && (!compact || stale || retired) && <div className="draft-metadata-current" role="status">
      <strong>{retired ? 'Draft room or generation changed' : stale ? 'Current icon changed' : 'Current Draft icon'}</strong>
      <p>{retired ? 'Your proposal is retained. Discard it and reopen the current Draft before applying.' : stale ? 'Your proposal remains below. Review the current icon before replacing it.' : 'Apply replaces this saved icon with your proposal.'}</p>
      <p>Current icon: {saved.value ?? 'No icon'}</p>
      {stale && !retired && <Button type="button" variant="neutral" disabled={disabled} onClick={icon.reviewCurrent}>Review current icon</Button>}
      <Button type="button" variant="neutral" onClick={discard}>Use current icon</Button>
    </div>}
    <Field id={`${id}-icon`} label="Icon emoji" help={help} error={compact ? proposal?.error?.replace('Use Clear icon for no icon.', 'Leave empty to remove the icon.') : proposal?.error}>
      <Input ref={input} id={`${id}-icon`} data-icon-control="input" value={value ?? ''} disabled={disabled || retired}
        maxLength={64} autoComplete="off" spellCheck={false} aria-invalid={!!proposal?.error}
        aria-describedby={fieldDescription(`${id}-icon`, help, proposal?.error)} onChange={event => compact && event.target.value === '' ? icon.clear() : icon.change(event.target.value)} />
    </Field>
    {proposal && value === null && <p>{compact ? 'Save to remove the icon.' : 'Your proposal removes the icon. Apply to confirm.'}</p>}
    {proposal?.notice && <p className="error-banner" role="status">{proposal.notice}</p>}
    <div className="draft-metadata-actions">
      {compact ? <>
        <IconButton label="Cancel icon changes" type="button" variant="neutral" disabled={!proposal} onClick={discard}><CancelChangesActionIcon /></IconButton>
        <IconButton label="Save icon" type="submit" disabled={disabled || retired || stale || !proposal}><SaveChangesActionIcon /></IconButton>
      </> : <>
        <Button type="submit" disabled={disabled || retired || stale || !proposal}>Apply icon</Button>
        {value !== null && <Button type="button" variant="neutral" disabled={disabled || retired} onClick={icon.clear}>Clear icon</Button>}
        {proposal && <Button type="button" variant="neutral" onClick={discard}>Discard icon proposal</Button>}
      </>}
    </div>
    {!compact && disabled && <p role={readiness?.checking ? "status" : undefined}>{draftControlReadinessMessage("icon", readiness)}</p>}
  </form>;
}
