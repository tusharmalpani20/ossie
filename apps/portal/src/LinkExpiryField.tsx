import { useEffect, useState, type RefObject } from 'react';
import { Field } from '@ossie/ui/components/field';
import { Input } from '@ossie/ui/components/input';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@ossie/ui/components/select';

const choices = [['none', 'Never'], ['24', '24 hours'], ['168', '7 days'], ['240', '10 days'], ['720', '30 days'], ['custom', 'Custom date']] as const;
export function LinkExpiryField({ value, onChange, disabled, error, inputRef }: {
  value: string; onChange(value: string): void; disabled: boolean; error?: string; inputRef: RefObject<HTMLInputElement | null>;
}) {
  const [choice, setChoice] = useState(value ? 'custom' : 'none');
  useEffect(() => {
    if (!value && choice !== 'custom' && choice !== 'none') setChoice('none');
  }, [value, choice]);
  return <div className="document-share-expiry">
    <Field id="document-share-expiry-choice" label="Expires">
      <Select value={choice} disabled={disabled} onValueChange={value => {
        const next = String(value); setChoice(next);
        onChange(next === 'none' || next === 'custom' ? '' : new Date(Date.now() + Number(next) * 3600000).toISOString().slice(0, 16));
      }}>
        <SelectTrigger id="document-share-expiry-choice"><SelectValue>{choices.find(([key]) => key === choice)?.[1]}</SelectValue></SelectTrigger>
        <SelectContent>{choices.map(([key, label]) => <SelectItem key={key} value={key}>{label}</SelectItem>)}</SelectContent>
      </Select>
    </Field>
    {choice === 'custom' && <Field id="document-share-expiry" label="Date and time (UTC)" error={error}>
      <Input id="document-share-expiry" ref={inputRef} type="datetime-local" required value={value} disabled={disabled}
        aria-invalid={!!error} aria-describedby={error ? 'document-share-expiry-error' : undefined} onChange={event => onChange(event.target.value)} />
    </Field>}
    {choice !== 'custom' && error && <p role="alert" className="form-error">{error}</p>}
  </div>;
}
