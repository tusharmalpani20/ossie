import {ArrowLeft, House, FileText, Play, Image, Link, Users, ChartColumn, Settings} from 'lucide-react';
import {Button} from '@ossie/ui/components/button';
import {IconButton} from '@ossie/ui/components/icon-button';
import {navigate} from './navigation';
import {projectNavigationItems, projectSectionPath, type ProjectNavigationContext} from './project-navigation';
const icons = {overview: House, documents: FileText, demos: Play, media: Image, links: Link, members: Users, analytics: ChartColumn, settings: Settings};
export function ProjectNavigationButton({project, section, selected}: {project: ProjectNavigationContext; section: ReturnType<typeof projectNavigationItems>[number]; selected: string}) {
  const Icon = icons[section.view];
  return <Button variant="ghost" className="workspace-nav-button" aria-label={section.label} aria-current={selected === section.view ? 'page' : undefined}
    onClick={() => navigate(projectSectionPath(project.id, section.view))}>
    <Icon aria-hidden="true"/><span className="workspace-nav-label">{section.label}</span>
  </Button>;
}
export function ProjectNavigation({project, selected}: {project?: ProjectNavigationContext | null; selected: string}) {
  return <nav className="workspace-navigation" aria-label="Project navigation">
    <div className="workspace-project-context">
      <IconButton variant="ghost" label="Back to Projects" onClick={() => navigate('/?tab=projects')}>
        <ArrowLeft aria-hidden="true"/>
      </IconButton>
      {project && <strong className="workspace-project-name" title={project.name}>{project.name}</strong>}
    </div>
    {project ? <>
      {projectNavigationItems(project.role).map(section => <ProjectNavigationButton key={section.view} project={project} section={section} selected={selected}/>)}
    </> : <span className="workspace-navigation-group">Project navigation unavailable</span>}
  </nav>;
}
