import type {Project} from './projects-api';

export type ProjectNavigationContext = Pick<Project, 'id' | 'organizationId' | 'name' | 'role'>;
export type ProjectSection = 'overview' | 'documents' | 'demos' | 'media' | 'links' | 'members' | 'analytics' | 'settings';
const sections: {view: ProjectSection; label: string}[] = [
  {view: 'overview', label: 'Overview'},
  {view: 'documents', label: 'Documents'},
  {view: 'demos', label: 'Demos'},
  {view: 'media', label: 'Media Library'},
  {view: 'links', label: 'Shared Links'},
  {view: 'members', label: 'Members'},
  {view: 'analytics', label: 'Analytics'},
  {view: 'settings', label: 'Settings'},
];
export function projectNavigationItems(role: Project['role']) {
  return sections.filter(item => item.view !== 'settings' || role !== 'member');
}
// Enter the section itself, without carrying editor/analytics detail parameters.
export function projectSectionPath(id: string, section: ProjectSection) {
  return `/projects/${encodeURIComponent(id)}${section === 'overview' ? '' : `?view=${section}`}`;
}
