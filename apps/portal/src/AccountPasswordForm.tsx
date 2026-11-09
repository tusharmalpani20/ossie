import { useEffect, useId, useRef, useState } from 'react';
import { IconButton } from '@ossie/ui/components/icon-button';
import { ArrowLeft, KeyRound } from 'lucide-react';
import { PasswordInput } from '@ossie/ui/components/input';
import { Field, fieldDescription } from '@ossie/ui/components/field';
import { api, ApiError } from './api';
import type { AccountFormState } from './AccountNameForm';

type Values = { currentPassword: string; newPassword: string; confirmation: string };
const empty: Values = { currentPassword: '', newPassword: '', confirmation: '' };
export function AccountPasswordForm({ onStateChange, onAccessLost, onSuccess, onCancel }: {
  onStateChange: (state: AccountFormState) => void; onAccessLost: () => void; onSuccess: () => void; onCancel: () => void;
}) {
  const id = useId();
  const form = useRef<HTMLFormElement>(null);
  const submitting = useRef(false);
  const [values, setValues] = useState(empty);
  const [pending, setPending] = useState(false);
  const [fields, setFields] = useState<Partial<Record<keyof Values, string>>>({});
  const [error, setError] = useState('');
  const dirty = Object.values(values).some(Boolean);
  useEffect(() => { onStateChange({ dirty, locked: pending }); }, [dirty, pending, onStateChange]);
  function showFields(invalid: typeof fields) {
    setFields(invalid);
    const first = (['currentPassword', 'newPassword', 'confirmation'] as const).find(key => invalid[key]);
    if (first) form.current?.querySelector<HTMLInputElement>(`[name="${first}"]`)?.focus();
  }
  async function update(event: React.FormEvent) {
    event.preventDefault();
    if (submitting.current) return;
    const invalid: typeof fields = {};
    if (!values.currentPassword) invalid.currentPassword = 'Enter your current password.';
    if (values.newPassword.length < 8 || values.newPassword.length > 128) invalid.newPassword = 'Use 8–128 characters.';
    if (values.newPassword && values.newPassword === values.currentPassword) invalid.newPassword = 'Choose a different password.';
    if (!values.confirmation) invalid.confirmation = 'Confirm your new password.';
    else if (values.newPassword !== values.confirmation) invalid.confirmation = 'Passwords do not match.';
    setError(''); showFields(invalid);
    if (Object.keys(invalid).length) return;
    submitting.current = true; setPending(true);
    try {
      await api('/api/account/password', values);
      setValues(empty); setFields({});
      onSuccess();
    } catch (failure) {
      const problem = failure as ApiError;
      if (problem.status === 0) {
        // Do not retain or automatically replay credentials after an ambiguous
        // response. The new password may already be active.
        setValues(empty); setFields({});
        setError('We could not confirm the update. It may have completed. Use your new password if you need to sign in again; before retrying, enter whichever password is now current.');
      } else {
        // Field validation is already explained beside the affected control.
        setError(Object.keys(problem.fields ?? {}).length ? '' : problem.message);
        showFields(problem.fields ?? {});
      }
      if (problem.status === 401) { setValues(empty); onAccessLost(); }
    } finally { submitting.current = false; setPending(false); }
  }
  function field(key: keyof Values, label: string, help?: string) {
    const fieldId = `${id}-${key}`;
    return <Field id={fieldId} label={label} help={help} error={fields[key]}>
      <PasswordInput id={fieldId} name={key} value={values[key]} required maxLength={128} readOnly={pending}
        autoComplete={key === 'currentPassword' ? 'current-password' : 'new-password'}
        aria-invalid={!!fields[key]} aria-describedby={fieldDescription(fieldId, help, fields[key])}
        onChange={event => { setValues(current => ({ ...current, [key]: event.target.value })); setFields(current => ({ ...current, [key]: undefined })); }} />
    </Field>;
  }
  return <form ref={form} className="account-form account-password-form" aria-label="Change password" noValidate onSubmit={update}>
    <div className="account-password-fields">
    {field('currentPassword', 'Current password')}
    {field('newPassword', 'New password', 'Use a unique password of 8–128 characters.')}
    {field('confirmation', 'Confirm new password')}
    {error && <p className="ossie-alert" role="alert">{error}</p>}
    </div>
    <div className="account-actions account-password-actions">
      <IconButton label="Cancel" type="button" variant="neutral" disabled={pending} onClick={onCancel}><ArrowLeft aria-hidden="true" /></IconButton>
      <IconButton label={pending ? 'Updating password…' : 'Change password'} type="submit" disabled={pending}><KeyRound aria-hidden="true" /></IconButton>
    </div>
  </form>;
}
