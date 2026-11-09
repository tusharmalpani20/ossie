import { useEffect, useId, useRef, useState } from 'react';
import { IconButton } from '@ossie/ui/components/icon-button';
import { CancelChangesActionIcon, SaveChangesActionIcon, RefreshAnalyticsIcon } from '@ossie/ui/components/ossie-action-icons';
import { Input } from '@ossie/ui/components/input';
import { Field, fieldDescription } from '@ossie/ui/components/field';
import { api, ApiError, formErrorMessage, type Session } from './api';

export type AccountFormState = { dirty: boolean; locked: boolean };
export type AccountUser = NonNullable<Session['user']>;
export function AccountNameForm({ user, onSaved, onStateChange, onAccessLost }: {
  user: AccountUser; onSaved: (user: AccountUser) => void; onStateChange: (state: AccountFormState) => void; onAccessLost: () => void;
}) {
  const id = useId();
  const [name, setName] = useState(user.name);
  const [baseline, setBaseline] = useState(user.name);
  const [phase, setPhase] = useState<'idle' | 'saving' | 'unknown' | 'checking'>('idle');
  const [error, setError] = useState('');
  const [fieldError, setFieldError] = useState('');
  const [notice, setNotice] = useState('');
  const proposed = useRef('');
  const input = useRef<HTMLInputElement>(null);
  const dirty = name.trim() !== baseline;
  const locked = phase !== 'idle';
  useEffect(() => { onStateChange({ dirty, locked }); }, [dirty, locked, onStateChange]);
  useEffect(() => {
    // Refresh a clean form without replacing an unsaved name or unknown proposal.
    if (!dirty && !locked) { setName(user.name); setBaseline(user.name); }
  }, [user.name, dirty, locked]);
  function confirmed(saved: AccountUser) {
    setName(saved.name); setBaseline(saved.name); setPhase('idle'); setError('');
    onSaved(saved); setNotice('Your display name is saved.');
  }
  async function save(event: React.FormEvent) {
    event.preventDefault();
    if (locked) return;
    const next = name.trim();
    setNotice(''); setError('');
    if (!next || next.length > 120) { setFieldError('Enter a name of 1–120 characters.'); input.current?.focus(); return; }
    setFieldError('');
    if (!dirty) return;
    proposed.current = next; setPhase('saving');
    try { confirmed((await api<{ user: AccountUser }>('/api/account/profile', { name: next })).user); }
    catch (failure) {
      const problem = failure as ApiError;
      setError(formErrorMessage(problem)); setFieldError(problem.fields?.name ?? '');
      setPhase(problem.status === 0 ? 'unknown' : 'idle');
      if (problem.status === 401) onAccessLost();
      if (problem.fields?.name) input.current?.focus();
    }
  }
  async function check() {
    setPhase('checking'); setError('');
    try {
      const session = await api<Session>('/api/session');
      if (!session.user || session.user.id !== user.id) throw new ApiError('Sign in again to check your saved name.', 401);
      if (session.user.name === proposed.current) confirmed(session.user);
      else {
        setBaseline(session.user.name); onSaved(session.user); setPhase('idle');
        setError('Your proposed name is not the current saved name. Review it before saving again.');
      }
    } catch (failure) {
      setError((failure as Error).message);
      if (failure instanceof ApiError && failure.status === 401) { setPhase('idle'); onAccessLost(); }
      else setPhase('unknown');
    }
  }
  const help = 'This name appears across Ossie. Use 1–120 characters.';
  return <form className="workspace-card account-form" aria-label="Account details" noValidate onSubmit={save}>
    <h2>Account details</h2>
    <Field id={id} label="Display name" help={help} error={fieldError}>
      <Input ref={input} id={id} name="name" autoComplete="name" maxLength={120} required readOnly={locked}
        value={name} aria-invalid={!!fieldError} aria-describedby={fieldDescription(id, help, fieldError)}
        onChange={event => { setName(event.target.value); setFieldError(''); setNotice(''); }} />
    </Field>
    <div><span className="account-detail-label">Email address</span><p className="account-email">{user.email}</p></div>
    {error && <p className="ossie-alert" role="alert">{error}</p>}
    {notice && <p role="status">{notice}</p>}
    {phase === 'unknown' && <p>Check the saved name before retrying this update.</p>}
    <div className="account-actions">
      <IconButton label="Cancel" type="button" variant="neutral" disabled={!dirty || locked} onClick={() => { setName(baseline); setError(''); setFieldError(''); setNotice(''); }}><CancelChangesActionIcon /></IconButton>
      {phase === 'unknown' || phase === 'checking' ? <IconButton type="button" disabled={phase === 'checking'} onClick={() => void check()} label={phase === 'checking' ? 'Checking…' : 'Check saved name'}><RefreshAnalyticsIcon /></IconButton>
        : <IconButton type="submit" disabled={!dirty || locked} label={phase === 'saving' ? 'Saving…' : 'Save changes'}><SaveChangesActionIcon /></IconButton>}
    </div>
  </form>;
}
