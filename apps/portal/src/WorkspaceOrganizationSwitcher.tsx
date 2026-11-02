import { useEffect, useRef, useState } from 'react';
import { Check, ChevronDown, Plus } from 'lucide-react';
import { Button } from '@ossie/ui/components/button';
import { Input } from '@ossie/ui/components/input';
import { Menu, MenuContent, MenuGroup, MenuItem, MenuLabel, MenuSeparator, MenuTrigger } from '@ossie/ui/components/menu';
import type { Session } from './api';

export function WorkspaceOrganizationSwitcher({ organization, organizations, pending, query,
  onQueryChange, onSelectOrganization, onCreateOrganization }: {
  organization: Session['organizations'][number] | undefined;
  organizations: Session['organizations'];
  pending: boolean; query: string;
  onQueryChange: (query: string) => void;
  onSelectOrganization: (id: string) => void;
  onCreateOrganization: () => void;
}) {
  const [open, setOpen] = useState(false);
  const trigger = useRef<HTMLButtonElement>(null);
  const handingOff = useRef(false);
  const disabled = pending;
  const options = organizations.filter(item => item.name.toLowerCase().includes(query.trim().toLowerCase()));
  useEffect(() => {
    const close = () => setOpen(false);
    window.addEventListener('ossie:navigated', close);
    return () => window.removeEventListener('ossie:navigated', close);
  }, []);
  function choose(action: () => void) {
    // Guarded actions may open an editor confirmation; do not steal its focus
    // when this dropdown closes. The callbacks still own all session writes.
    handingOff.current = true;
    // Menu items unmount on selection; guards need a persistent focus target.
    trigger.current?.focus();
    action();
  }
  return <Menu modal={false} open={open} onOpenChange={value => {
    if (value) handingOff.current = false;
    setOpen(value);
  }}>
    <MenuTrigger ref={trigger} disabled={disabled} render={<Button variant="outline" className="workspace-current-organization" />}
      title={organization?.name ?? 'Choose Organization'}
      aria-label={`Choose Organization: ${organization?.name ?? 'no selection'}`}>
      <span className="workspace-organization-monogram" aria-hidden="true">{organization?.name.slice(0, 1).toUpperCase() ?? 'O'}</span>
      <span className="workspace-organization-identity"><strong>{organization?.name ?? 'Choose Organization'}</strong>{organization && <small>{organization.role === 'admin' ? 'Organization Admin' : 'Organization Member'}</small>}</span><ChevronDown aria-hidden="true" />
    </MenuTrigger>
    <MenuContent className="workspace-organization-dropdown" aria-label="Your Organizations"
      finalFocus={() => handingOff.current && document.querySelector('[role="dialog"], [role="alertdialog"]') ? false : trigger.current}>
      <MenuGroup><MenuLabel>Your Organizations</MenuLabel>
        {(organizations.length > 5 || query) && <div className="workspace-dropdown-search">
          <label htmlFor="workspace-organization-search">Find an Organization</label>
          <Input id="workspace-organization-search" type="search" value={query} disabled={disabled}
            placeholder="Search your Organizations" onChange={event => onQueryChange(event.target.value)}
            onKeyDown={event => { if (!['Escape', 'ArrowDown', 'ArrowUp', 'Tab'].includes(event.key)) event.stopPropagation(); }} />
        </div>}
        {options.map(item => <MenuItem key={item.id} disabled={disabled} aria-current={item.id === organization?.id ? 'true' : undefined}
          onClick={() => { if (item.id !== organization?.id) choose(() => onSelectOrganization(item.id)); }}>
          <span className="workspace-dropdown-organization"><strong>{item.name}</strong><small>{item.role === 'admin' ? 'Admin' : 'Member'}</small></span>
          {item.id === organization?.id && <Check aria-label="Current Organization" />}
        </MenuItem>)}
        {!options.length && <p className="workspace-dropdown-empty">{organizations.length ? 'No matching Organizations.' : 'No Organizations yet.'}</p>}
      </MenuGroup>
      <MenuSeparator />
      <MenuItem disabled={disabled} onClick={() => choose(onCreateOrganization)}><Plus aria-hidden="true" />Create Organization</MenuItem>
    </MenuContent>
  </Menu>;
}
