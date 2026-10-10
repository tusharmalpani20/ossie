import { useCallback, useRef, useState } from 'react';
import { ShieldCheck } from 'lucide-react';
import { Button } from '@ossie/ui/components/button';
import { Dialog, DialogContent, DialogTitle, DialogDescription, DialogTrigger } from '@ossie/ui/components/dialog';
import { AccountPasswordForm } from './AccountPasswordForm';
import type { AccountFormState } from './AccountNameForm';

const clean: AccountFormState = { dirty: false, locked: false };
export function AccountPasswordDialog({ onStateChange, onAccessLost }: {
  onStateChange: (state: AccountFormState) => void; onAccessLost: () => void;
}) {
  const [open, setOpen] = useState(false);
  const [state, setState] = useState(clean);
  const [notice, setNotice] = useState('');
  const live = useRef(state); live.current = state;
  const report = useCallback((next: AccountFormState) => {
    live.current = next; setState(next); onStateChange(next);
  }, [onStateChange]);
  function close() {
    setOpen(false); report(clean);
  }
  return <section className="workspace-card account-form account-security" aria-label="Security">
    <h2><ShieldCheck aria-hidden="true" />Security</h2>
    <p className="account-security-description">Keep your account secure with a unique password.</p>
    {notice && <p role="status">{notice}</p>}
    <Dialog open={open} onOpenChange={next => {
      if (live.current.locked) return;
      if (next) { setNotice(''); setOpen(true); }
      else close();
    }}>
      <DialogTrigger render={<Button className="account-password-trigger" />}>Change password</DialogTrigger>
      <DialogContent className="account-password-dialog" showCloseButton={!state.locked}>
        <DialogTitle>Change password</DialogTitle>
        <DialogDescription>This browser stays signed in. Other browser and extension sessions and pending extension approvals are revoked.</DialogDescription>
        {/* Unmount on dismissal so reopening never restores discarded credentials. */}
        {open && <AccountPasswordForm onStateChange={report} onAccessLost={onAccessLost} onCancel={close}
          onSuccess={() => { setNotice('Password updated. Your other browser and extension sessions are signed out.'); close(); }} />}
      </DialogContent>
    </Dialog>
  </section>;
}
