import { useEffect, useRef, useState, type ReactNode } from 'react';
import { ChevronDown, House, Folder, Users, Menu, Mail, Palette, PanelLeftClose, PanelLeftOpen } from 'lucide-react';
import { Button } from '@ossie/ui/components/button';
import { Input } from '@ossie/ui/components/input';
import { Select, SelectTrigger, SelectValue, SelectContent, SelectItem } from '@ossie/ui/components/select';
import { Dialog, DialogContent, DialogTitle, DialogDescription, DialogFooter } from '@ossie/ui/components/dialog';
import type { Session } from './api';
import { Brand } from './Entry';
import { beforeNavigateEvent, navigate } from './navigation';

type ShellProps = {
  user: NonNullable<Session['user']>;
  organizations: Session['organizations'];
  organization: Session['organizations'][number] | undefined;
  tab: string;
  projectId?: string;
  pending: boolean;
  inProjectSettings: boolean;
  query: string;
  onQueryChange: (query: string) => void;
  onSelectOrganization: (id: string) => void;
  onCreateOrganization: () => void;
  onSignout: () => void;
  error: string;
  loadError: string;
  onRefresh: () => void;
  children: ReactNode;
};
type NavigationItem = { tab: string; label: string; icon: typeof House };
const primary: NavigationItem[] = [
  { tab: 'home', label: 'Overview', icon: House },
  { tab: 'projects', label: 'Projects', icon: Folder },
];
const members: NavigationItem = { tab: 'members', label: 'Members', icon: Users };
const appearance: NavigationItem = { tab: 'appearance', label: 'Appearance', icon: Palette };
const invitations: NavigationItem = { tab: 'invitations', label: 'Invitations', icon: Mail };

function NavigationButton({ item, tab, projectId }: { item: NavigationItem; tab: string; projectId?: string }) {
  const Icon = item.icon;
  return <Button variant="ghost" className="workspace-nav-button" aria-label={item.label} title={item.label} aria-current={!projectId && tab === item.tab ? 'page' : undefined}
    onClick={() => navigate(`/?tab=${item.tab}`)}>
    <Icon aria-hidden="true" /><span className="workspace-nav-label">{item.label}</span>
  </Button>;
}

export function WorkspaceShell(props: ShellProps) {
  const { user, organizations, organization, children } = props;
  const admin = organization?.role === 'admin';
  const rail = [...primary, ...(admin ? [members, invitations] : [])];
  const [collapsed, setCollapsed] = useState(false);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const drawerTrigger = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    const close = () => setDrawerOpen(false);
    window.addEventListener('ossie:navigated', close);
    return () => window.removeEventListener('ossie:navigated', close);
  }, []);
  useEffect(() => { setDrawerOpen(false); }, [user.id, organization?.id, admin]);
  const navigation = <nav className="workspace-navigation" aria-label="Organization navigation">
    <span className="workspace-navigation-group">Workspace</span>
    {rail.map(item => <NavigationButton key={item.tab} item={item} tab={props.tab} projectId={props.projectId} />)}
    <div className="workspace-navigation-settings">
      <span className="workspace-navigation-group">Settings</span>
      <NavigationButton item={appearance} tab={props.tab} projectId={props.projectId} />
    </div>
  </nav>;
  // Only ephemeral menu state resets after authority/context changes. The editor
  // subtree must retain its existing identity and unresolved proposals.
  const membership = organizations.map(item => [item.id, item.role]).sort((a, b) => a[0]!.localeCompare(b[0]!));
  const menuKey = JSON.stringify([user.id, organization?.id ?? null, membership]);
  return <div className={`workspace-shell workspace-compact${collapsed ? ' workspace-rail-collapsed' : ''}`}>
    <header className="workspace-header workspace-compact-header">
      {organization && <Button ref={drawerTrigger} variant="ghost" className="workspace-drawer-trigger"
        aria-label="Open navigation" aria-haspopup="dialog" aria-expanded={drawerOpen}
        onClick={() => setDrawerOpen(true)}><Menu aria-hidden="true" /></Button>}
      <Brand onNavigate={() => navigate('/')} />
      <WorkspaceMenu key={menuKey} {...props} />
    </header>
    <div className={`workspace-frame${organization ? '' : ' workspace-frame-unselected'}`}>
      {organization && <aside className="workspace-sidebar workspace-compact-rail">
        <Button variant="ghost" className="workspace-collapse-trigger" aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
          title={collapsed ? 'Expand sidebar' : 'Collapse sidebar'} aria-expanded={!collapsed}
          onClick={() => setCollapsed(value => !value)}>
          {collapsed ? <PanelLeftOpen aria-hidden="true" /> : <PanelLeftClose aria-hidden="true" />}
          <span className="workspace-nav-label">Collapse sidebar</span>
        </Button>
        {navigation}
      </aside>}
      {organization && <Dialog open={drawerOpen} onOpenChange={setDrawerOpen}>
        <DialogContent className="workspace-navigation-drawer" finalFocus={() => drawerTrigger.current}>
          <DialogTitle>Navigation</DialogTitle>
          <DialogDescription>{organization.name}</DialogDescription>
          {navigation}
          <DialogFooter><Button variant="neutral" onClick={() => setDrawerOpen(false)}>Close navigation</Button></DialogFooter>
        </DialogContent>
      </Dialog>}
      {children}
    </div>
  </div>;
}

function WorkspaceMenu({ user, organization, organizations, tab, projectId, pending, inProjectSettings,
  query, onQueryChange, onSelectOrganization, onCreateOrganization, onSignout, error, loadError, onRefresh }: ShellProps) {
  const [open, setOpen] = useState(false), [notice, setNotice] = useState('');
  const currentOpen = useRef(open), alive = useRef(false);
  currentOpen.current = open;
  const trigger = useRef<HTMLButtonElement | null>(null), headerMenu = useRef<HTMLButtonElement>(null);
  const admin = organization?.role === 'admin';
  const bottom = [...primary, ...(admin ? [members] : [])];
  const options = organizations.filter(item => item.name.toLowerCase().includes(query.toLowerCase()));
  useEffect(() => {
    alive.current = true;
    const accepted = () => { setNotice(''); setOpen(false); };
    const requested = (event: Event) => {
      if (!currentOpen.current) return;
      setNotice('');
      // Later listeners may reject navigation or open a sibling confirmation.
      // Read the final cancellation rather than closing the menu optimistically.
      queueMicrotask(() => {
        if (alive.current && currentOpen.current && event.defaultPrevented)
          setNotice('Resolve or confirm your current changes before leaving.');
      });
    };
    window.addEventListener('ossie:navigated', accepted);
    window.addEventListener(beforeNavigateEvent, requested);
    return () => {
      alive.current = false;
      window.removeEventListener('ossie:navigated', accepted);
      window.removeEventListener(beforeNavigateEvent, requested);
    };
  }, []);
  function show(event: React.MouseEvent<HTMLButtonElement>) {
    trigger.current = event.currentTarget;
    setNotice(''); setOpen(true);
  }
  // A narrow More trigger can become hidden while its Dialog is open.
  const finalFocus = () => trigger.current?.isConnected && !trigger.current.disabled && trigger.current.getClientRects().length
    ? trigger.current : headerMenu.current;
  return <>
    <Button variant="outline" className="workspace-current-organization" disabled={pending || inProjectSettings}
      aria-label={`Choose Organization: ${organization?.name ?? 'no selection'}`} aria-haspopup="dialog" aria-expanded={open} aria-controls={open ? 'workspace-menu' : undefined} onClick={show}>
      <span>{organization?.name ?? 'Choose Organization'}</span><ChevronDown aria-hidden="true" />
    </Button>
    <Button ref={headerMenu} variant="outline" className="workspace-menu-trigger" aria-label={`Open account and workspace menu for ${user.name}`} title={user.name} aria-haspopup="dialog" aria-expanded={open} aria-controls={open ? 'workspace-menu' : undefined} onClick={show}>
      <span aria-hidden="true">{user.name.trim().split(/\s+/).map(part => [...part][0]).slice(0, 2).join('').toUpperCase() || '?'}</span>
    </Button>
    {organization && <nav className="workspace-compact-bottom" aria-label="Primary Organization navigation">
      {bottom.map(item => <NavigationButton key={item.tab} item={item} tab={tab} projectId={projectId} />)}
      <Button variant="ghost" className="workspace-nav-button" onClick={show} aria-label="More workspace options" aria-haspopup="dialog" aria-expanded={open} aria-controls={open ? 'workspace-menu' : undefined}>
        <Menu aria-hidden="true" /><span className="workspace-nav-label">More</span>
      </Button>
    </nav>}
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogContent id="workspace-menu" className="workspace-menu-dialog" finalFocus={finalFocus}>
        <DialogTitle>Workspace menu</DialogTitle>
        <DialogDescription>Choose your Organization or manage your account.</DialogDescription>
        {pending && <p className="workspace-menu-notice" role="status">Your account or Organization change is being confirmed.</p>}
        {inProjectSettings && <p className="workspace-menu-notice">Return from Project settings to switch Organizations or sign out.</p>}
        {notice && <p className="workspace-menu-notice" role="status">{notice}</p>}
        {loadError && <div className="ossie-alert" role="alert">
          Current access could not be refreshed. {loadError}
          <Button variant="neutral" onClick={onRefresh}>Check access</Button>
        </div>}
        {error && <p className="ossie-alert" role="alert">{error}</p>}
        <section className="organization-picker" aria-label="Organization selection">
          <div><label htmlFor="organization-search">Find an Organization</label>
            <Input id="organization-search" type="search" disabled={inProjectSettings} value={query}
              onChange={event => onQueryChange(event.target.value)} placeholder="Search your Organizations" />
          </div>
          <div><label id="organization-label">Organization</label>
            <Select items={organizations.map(item => ({ value: item.id, label: item.name }))}
              value={organization?.id ?? null} disabled={pending || inProjectSettings}
              onValueChange={id => { if (id) onSelectOrganization(id); }}>
              <SelectTrigger aria-labelledby="organization-label"><SelectValue placeholder="Choose an Organization" /></SelectTrigger>
              <SelectContent>
                {options.map(item => <SelectItem key={item.id} value={item.id}>{item.name} · {item.role === 'admin' ? 'Admin' : 'Member'}</SelectItem>)}
                {!options.length && <p className="picker-empty">No matching Organizations.</p>}
              </SelectContent>
            </Select>
          </div>
          <Button variant="neutral" disabled={pending || inProjectSettings} onClick={onCreateOrganization}>Create Organization</Button>
        </section>
        {organization && <nav className="workspace-menu-options" aria-label="Organization options">
          <Button variant="neutral" onClick={() => navigate('/?tab=appearance')}>Appearance</Button>
          {admin && <Button variant="neutral" onClick={() => navigate('/?tab=invitations')}>Invitations</Button>}
        </nav>}
        <section className="workspace-menu-account" aria-label="Account">
          <div><span>Signed in as</span><strong>{user.name}</strong></div>
          <Button variant="neutral" disabled={pending || inProjectSettings} onClick={onSignout}>{pending ? 'Please wait…' : 'Sign out'}</Button>
        </section>
        <DialogFooter><Button onClick={() => setOpen(false)}>Done</Button></DialogFooter>
      </DialogContent>
    </Dialog>
  </>;
}
