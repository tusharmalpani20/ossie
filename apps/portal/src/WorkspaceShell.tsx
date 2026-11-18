import { IconButton } from '@ossie/ui/components/icon-button';
import { WorkspaceSearch } from './WorkspaceSearch';
import { ProjectNavigation, ProjectNavigationButton } from './ProjectNavigation';
import { projectNavigationItems, type ProjectNavigationContext } from './project-navigation';
import { useEffect, useRef, useState, type ReactNode, type SyntheticEvent } from 'react';
import { House, Users, Menu, Palette, PanelLeftClose, PanelLeftOpen } from 'lucide-react';
import { ProjectsIcon } from '@ossie/ui/components/ossie-action-icons';
import { Button } from '@ossie/ui/components/button';
import { Dialog, DialogContent, DialogTitle, DialogDescription, DialogFooter } from '@ossie/ui/components/dialog';
import type { Session } from './api';
import { Brand } from './Entry';
import { navigate } from './navigation';
import { WorkspaceAccountMenu } from './WorkspaceAccountMenu';
import { WorkspaceOrganizationSwitcher } from './WorkspaceOrganizationSwitcher';

type ShellProps = {
  user: NonNullable<Session['user']>;
  agentConnections?: boolean;
  organizations: Session['organizations'];
  organization: Session['organizations'][number] | undefined;
  tab: string;
  projectId?: string;
  project?: ProjectNavigationContext | null;
  projectView: string;
  pending: boolean;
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
type NavigationItem = { tab: string; label: string; icon: typeof House | typeof ProjectsIcon };
const primary: NavigationItem[] = [
  { tab: 'home', label: 'Overview', icon: House },
  { tab: 'projects', label: 'Projects', icon: ProjectsIcon },
];
const members: NavigationItem = { tab: 'members', label: 'Members', icon: Users };
const appearance: NavigationItem = { tab: 'appearance', label: 'Appearance', icon: Palette };

function positionRailLabel(event: SyntheticEvent<HTMLElement>) {
  const rail = event.currentTarget;
  const button = event.type === 'scroll'
    ? rail.querySelector('.workspace-nav-button:is(:hover, :focus-visible)')
    : (event.target as Element).closest('.workspace-nav-button');
  if (!button || !rail.contains(button)) return;
  const bounds = button.getBoundingClientRect();
  // Fixed labels escape the scroll clip but must follow their actual button.
  rail.style.setProperty('--workspace-rail-label-top', `${bounds.top + bounds.height / 2}px`);
}

function NavigationButton({ item, tab, projectId }: { item: NavigationItem; tab: string; projectId?: string }) {
  const Icon = item.icon;
  return <Button variant="ghost" className="workspace-nav-button" aria-label={item.label} aria-current={!projectId && (tab === item.tab || (item.tab === 'members' && tab === 'invitations')) ? 'page' : undefined}
    onClick={() => navigate(`/?tab=${item.tab}`)}>
    <Icon aria-hidden="true" /><span className="workspace-nav-label">{item.label}</span>
  </Button>;
}

export function WorkspaceShell(props: ShellProps) {
  const { user, organizations, organization, children } = props;
  const admin = organization?.role === 'admin';
  const rail = [...primary, ...(admin ? [members] : [])];
  const [collapsed, setCollapsed] = useState(false);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const drawerTrigger = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    const close = () => setDrawerOpen(false);
    window.addEventListener('ossie:navigated', close);
    return () => window.removeEventListener('ossie:navigated', close);
  }, []);
  useEffect(() => { setDrawerOpen(false); }, [user.id, organization?.id, admin]);
  const navigation = props.projectId ? <ProjectNavigation project={props.project} selected={props.projectView}/> : <nav className="workspace-navigation" aria-label="Organization navigation">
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
      {organization && <>
        <IconButton variant="ghost" className="workspace-collapse-trigger" label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'} aria-expanded={!collapsed}
          onClick={() => setCollapsed(value => !value)}>
          {collapsed ? <PanelLeftOpen aria-hidden="true" /> : <PanelLeftClose aria-hidden="true" />}
        </IconButton>
      </>}
      <WorkspaceMenu key={menuKey} {...props} navigationOpen={drawerOpen} onOpenNavigation={trigger => { drawerTrigger.current = trigger; setDrawerOpen(true); }} />
    </header>
    <div className={`workspace-frame${organization ? '' : ' workspace-frame-unselected'}`}>
      {organization && <aside className="workspace-sidebar workspace-compact-rail"
        onMouseOver={positionRailLabel} onFocusCapture={positionRailLabel} onScroll={positionRailLabel}>
        <div className="workspace-rail-organization">
          <WorkspaceOrganizationSwitcher key={menuKey} {...props} />
        </div>
        {navigation}
      </aside>}
      {organization && <Dialog open={drawerOpen} onOpenChange={setDrawerOpen}>
        <DialogContent className="workspace-navigation-drawer" finalFocus={() => drawerTrigger.current}>
          <DialogTitle>{props.projectId ? "Project navigation" : "Navigation"}</DialogTitle>
          <DialogDescription>{props.project?.name ?? organization.name}</DialogDescription>
          {navigation}
          <DialogFooter><Button variant="neutral" onClick={() => setDrawerOpen(false)}>Close navigation</Button></DialogFooter>
        </DialogContent>
      </Dialog>}
      {children}
    </div>
  </div>;
}

function WorkspaceMenu(props: ShellProps & {navigationOpen: boolean; onOpenNavigation: (trigger: HTMLButtonElement) => void}) {
  const { user, organization, organizations, pending, query,
    onQueryChange, onSelectOrganization, onCreateOrganization, onSignout } = props;
  const bottom = [...primary, ...(organization?.role === 'admin' ? [members] : [])];
  const accountProps = { user, organization, pending, onSignout, agentConnections: props.agentConnections };
  return <>
    <div className={organization ? "workspace-header-organization" : undefined}><WorkspaceOrganizationSwitcher organization={organization} organizations={organizations} pending={pending}
      query={query} onQueryChange={onQueryChange} onSelectOrganization={onSelectOrganization} onCreateOrganization={onCreateOrganization} /></div>
    {organization && <WorkspaceSearch key={JSON.stringify([user.id, organization.id, organization.role, props.projectId ?? null, props.project?.role, organizations.map(item => [item.id, item.role])])}
      scope={props.projectId ? 'project' : 'organization'} scopeId={props.projectId ?? organization.id}
      name={props.projectId ? props.project?.name ?? 'Project' : organization.name}
      disabled={pending || !!props.loadError || (!!props.projectId && !props.project)} />}
    <WorkspaceAccountMenu {...accountProps} />
    {organization && <nav className="workspace-compact-bottom" aria-label={props.projectId ? "Primary Project navigation" : "Primary Organization navigation"}>
      {!props.projectId && bottom.map(item => <NavigationButton key={item.tab} item={item} tab={props.tab} projectId={props.projectId} />)}
      {props.projectId && props.project && projectNavigationItems(props.project.role).slice(0, 3).map(section => <ProjectNavigationButton key={section.view} project={props.project!} section={section} selected={props.projectView}/>)}
      {props.projectId ? <Button variant="ghost" className="workspace-nav-button" aria-label="More Project navigation" aria-haspopup="dialog" aria-expanded={props.navigationOpen} onClick={event => props.onOpenNavigation(event.currentTarget)}><Menu aria-hidden="true"/><span className="workspace-nav-label">More</span></Button> : <WorkspaceAccountMenu {...accountProps} mobile />}
    </nav>}
  </>;
}
