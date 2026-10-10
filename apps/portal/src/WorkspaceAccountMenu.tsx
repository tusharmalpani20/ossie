import { useEffect, useRef, useState } from 'react';
import { LogOut, Menu as MenuIcon, Settings, UserRound } from 'lucide-react';
import { Button } from '@ossie/ui/components/button';
import { Menu, MenuContent, MenuGroup, MenuItem, MenuLabel, MenuSeparator, MenuTrigger } from '@ossie/ui/components/menu';
import type { Session } from './api';
import { navigate } from './navigation';

export function WorkspaceAccountMenu({ user, organization, pending, inProjectSettings, onSignout, mobile = false }: {
  user: NonNullable<Session['user']>;
  organization: Session['organizations'][number] | undefined;
  pending: boolean; inProjectSettings: boolean; onSignout: () => void; mobile?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const trigger = useRef<HTMLButtonElement>(null);
  const handingOff = useRef(false);
  useEffect(() => {
    const close = () => setOpen(false);
    window.addEventListener('ossie:navigated', close);
    return () => window.removeEventListener('ossie:navigated', close);
  }, []);
  function choose(action: () => void) {
    // Existing navigation guards own rejected transitions and their dialogs.
    handingOff.current = true;
    action();
  }
  const initials = user.name.trim().split(/\s+/).map(part => [...part][0]).slice(0, 2).join('').toUpperCase() || '?';
  return <Menu modal={false} open={open} onOpenChange={value => {
    if (value) handingOff.current = false;
    setOpen(value);
  }}>
    <MenuTrigger ref={trigger} render={<Button variant={mobile ? 'ghost' : 'outline'} className={mobile ? 'workspace-nav-button' : 'workspace-menu-trigger'} />}
      aria-label={mobile ? 'More workspace options' : `Open account menu for ${user.name}`} title={mobile ? undefined : user.name}>
      {mobile ? <><MenuIcon aria-hidden="true" /><span className="workspace-nav-label">More</span></> : <span aria-hidden="true">{initials}</span>}
    </MenuTrigger>
    <MenuContent className="workspace-account-dropdown" aria-label="Account menu" align="end" side={mobile ? 'top' : 'bottom'}
      finalFocus={() => handingOff.current && document.querySelector('[role="dialog"], [role="alertdialog"]') ? false : trigger.current?.getClientRects().length ? trigger.current : document.querySelector<HTMLButtonElement>('.workspace-menu-trigger')}>
      <MenuGroup><MenuLabel className="workspace-dropdown-identity">
        <span className="workspace-dropdown-avatar" aria-hidden="true">{initials}</span>
        <span className="workspace-dropdown-person"><strong>{user.name}</strong><span>{user.email}</span></span>
        {organization && <><span className="workspace-dropdown-role">{organization.role === 'admin' ? 'Organization Admin' : 'Organization Member'}</span><span className="workspace-dropdown-context">{organization.name}</span></>}
      </MenuLabel>
        <MenuSeparator />
        <MenuItem disabled={pending} onClick={() => choose(() => navigate('/?tab=profile'))}><UserRound aria-hidden="true" />My profile</MenuItem>
        {organization && <MenuItem disabled={pending} onClick={() => choose(() => navigate('/?tab=appearance'))}><Settings aria-hidden="true" /><span>Settings<small className="workspace-dropdown-setting-help">Organization appearance</small></span></MenuItem>}
        <MenuSeparator />
        {inProjectSettings && <p className="workspace-dropdown-empty">Return from Project settings to sign out.</p>}
        <MenuItem variant="danger" disabled={pending || inProjectSettings} onClick={() => choose(onSignout)}><LogOut aria-hidden="true" />{pending ? 'Please wait…' : 'Sign out'}</MenuItem>
      </MenuGroup>
    </MenuContent>
  </Menu>;
}
