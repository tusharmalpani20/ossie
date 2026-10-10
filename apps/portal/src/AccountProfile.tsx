import { useEffect, useRef, useState } from 'react';
import { Button } from '@ossie/ui/components/button';
import { Dialog, DialogContent, DialogTitle, DialogDescription, DialogFooter } from '@ossie/ui/components/dialog';
import type { Session } from './api';
import { AccountNameForm, type AccountFormState, type AccountUser } from './AccountNameForm';
import { AccountPasswordDialog } from './AccountPasswordDialog';
import { beforeNavigateEvent, type NavigationRequest } from './navigation';

export function AccountProfile({ user, organization, onUserSaved, onAccessLost }: {
  user: NonNullable<Session['user']>;
  organization: Session['organizations'][number] | undefined;
  onUserSaved: (user: AccountUser) => void;
  onAccessLost: () => void;
}) {
  const [nameState, setNameState] = useState<AccountFormState>({ dirty: false, locked: false });
  const [passwordState, setPasswordState] = useState<AccountFormState>({ dirty: false, locked: false });
  const [navigation, setNavigation] = useState<NavigationRequest['detail'] | null>(null);
  const [notice, setNotice] = useState('');
  const [formVersion, setFormVersion] = useState(0);
  const locked = nameState.locked || passwordState.locked;
  const dirty = nameState.dirty || passwordState.dirty;
  const live = useRef({ dirty, locked }); live.current = { dirty, locked };
  useEffect(() => { if (!locked) setNotice(''); }, [locked]);
  useEffect(() => {
    const guard = (event: Event) => {
      if (live.current.locked) { event.preventDefault(); setNotice('Wait for the update or check its result before leaving.'); }
      else if (live.current.dirty) { event.preventDefault(); setNavigation((event as NavigationRequest).detail); }
    };
    const unload = (event: BeforeUnloadEvent) => { if (live.current.locked || live.current.dirty) { event.preventDefault(); event.returnValue = ''; } };
    window.addEventListener(beforeNavigateEvent, guard); window.addEventListener('beforeunload', unload);
    return () => { window.removeEventListener(beforeNavigateEvent, guard); window.removeEventListener('beforeunload', unload); };
  }, []);
  const initials = user.name.trim().split(/\s+/).map(part => [...part][0]).slice(0, 2).join('').toUpperCase() || '?';
  return <section className="workspace-profile" aria-label="My profile">
    <h1 className="workspace-page-title">My profile</h1>
    <p className="workspace-page-subtitle">Manage your account details and Organization membership.</p>
    <div className="workspace-card account-identity">
      <span className="account-avatar" aria-hidden="true">{initials}</span>
      <div><h2>{user.name}</h2><p>{user.email}</p></div>
    </div>
    {notice && <p role="status">{notice}</p>}
    <div className="account-profile-grid">
      <AccountNameForm key={formVersion} user={user} onSaved={onUserSaved} onStateChange={setNameState} onAccessLost={onAccessLost} />
      <section className="workspace-card account-membership" aria-label="Organization membership">
        <h2>Organization membership</h2>
        <dl>
          <div><dt>Current Organization</dt><dd>{organization?.name ?? 'No Organization selected'}</dd></div>
          {organization && <div><dt>Your role</dt><dd><span className="role-badge">{organization.role === 'admin' ? 'Organization Admin' : 'Organization Member'}</span></dd></div>}
        </dl>
        <p>Your Organization Admin manages membership and roles.</p>
      </section>
      <AccountPasswordDialog key={formVersion} onStateChange={setPasswordState} onAccessLost={onAccessLost} />
    </div>
    <Dialog open={!!navigation} onOpenChange={open => { if (!open) setNavigation(null); }}>
      <DialogContent><DialogTitle>Discard your profile changes?</DialogTitle>
        <DialogDescription>Your unsaved changes will be cleared. Saved account details stay unchanged.</DialogDescription>
        <DialogFooter><Button variant="neutral" onClick={() => setNavigation(null)}>Keep editing</Button>
          <Button onClick={() => { const next = navigation; setNavigation(null); setFormVersion(value => value + 1); setNameState({ dirty: false, locked: false }); setPasswordState({ dirty: false, locked: false }); next?.proceed(); }}>Discard changes</Button></DialogFooter>
      </DialogContent>
    </Dialog>
  </section>;
}
