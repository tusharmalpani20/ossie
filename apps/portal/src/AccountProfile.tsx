import { useCallback, useEffect, useRef, useState } from 'react';
import { IconButton } from '@ossie/ui/components/icon-button';
import { ArrowLeft, Download, Trash2 } from 'lucide-react';
import './document-option-dialog.css';
import { Dialog, DialogContent, DialogTitle, DialogDescription } from '@ossie/ui/components/dialog';
import type { Session } from './api';
import { AccountNameForm, type AccountFormState, type AccountUser } from './AccountNameForm';
import { AccountPasswordDialog } from './AccountPasswordDialog';
import { McpSignOutEverywhere } from './McpSignOutEverywhere';
import { beforeNavigateEvent, type NavigationRequest } from './navigation';

export function AccountProfile({ user, organization, onUserSaved, onAccessLost, onSignOutEverywhere }: {
  user: NonNullable<Session['user']>;
  organization: Session['organizations'][number] | undefined;
  onUserSaved: (user: AccountUser) => void;
  onAccessLost: () => void;
  onSignOutEverywhere?: (recover: boolean) => void;
}) {
  const [nameState, setNameState] = useState<AccountFormState>({ dirty: false, locked: false });
  const [passwordState, setPasswordState] = useState<AccountFormState>({ dirty: false, locked: false });
  const [navigation, setNavigation] = useState<NavigationRequest['detail'] | null>(null);
  const [notice, setNotice] = useState('');
  const [formVersion, setFormVersion] = useState(0);
  const [signOutLocked, setSignOutLocked] = useState(false);
  const locked = nameState.locked || passwordState.locked || signOutLocked;
  const dirty = nameState.dirty || passwordState.dirty;
  const live = useRef({ dirty, locked }); live.current = { dirty, locked };
  const reportSignOutLock = useCallback((locked: boolean) => {
    live.current.locked = locked;
    setSignOutLocked(locked);
  }, []);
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
      <AccountPasswordDialog key={formVersion} onStateChange={setPasswordState} onAccessLost={onAccessLost}
        securityActions={onSignOutEverywhere ? <McpSignOutEverywhere userId={user.id} onLockedChange={reportSignOutLock}
          onSignedOut={onSignOutEverywhere} disabled={nameState.locked || passwordState.locked || dirty} /> : undefined} />
      <section className="workspace-card account-membership" aria-label="Ossie Capture">
        <div className="flex items-center justify-between gap-4">
          <h2>Ossie Capture</h2>
          <IconButton label="Download extension" nativeButton={false} role="link"
            render={<a href="/api/account/extension-download" download />}><Download aria-hidden="true" /></IconButton>
        </div>
        <p>Unzip the download. In <code>chrome://extensions</code>, turn on <strong>Developer mode</strong>, choose <strong>Load unpacked</strong>, and select the extracted folder.</p>
      </section>
    </div>
    <Dialog open={!!navigation} onOpenChange={open => { if (!open) setNavigation(null); }}>
      <DialogContent className="document-option-dialog"><header className="document-option-header"><DialogTitle>Discard your profile changes?</DialogTitle></header>
        <div className="document-option-body"><DialogDescription>Your unsaved changes will be cleared. Saved account details stay unchanged.</DialogDescription></div>
        <footer className="document-option-footer"><IconButton label="Keep editing" variant="neutral" onClick={() => setNavigation(null)}><ArrowLeft aria-hidden="true" /></IconButton>
          <IconButton label="Discard changes" onClick={() => { const next = navigation; setNavigation(null); setFormVersion(value => value + 1); setNameState({ dirty: false, locked: false }); setPasswordState({ dirty: false, locked: false }); next?.proceed(); }}><Trash2 aria-hidden="true" /></IconButton></footer>
      </DialogContent>
    </Dialog>
  </section>;
}
