import {describe, expect, test} from 'bun:test';
import {projectNavigationItems, projectSectionPath} from './project-navigation';

describe('Project navigation', () => {
  test('Members retain readable resources and analytics without management settings', () => {
    const sections = projectNavigationItems('member').map(item => item.view);
    expect(sections).toContain('members');
    expect(sections).toContain('links');
    expect(sections).toContain('analytics');
    expect(sections).not.toContain('settings');
    for (const role of ['admin', 'owner', 'project_admin'] as const) expect(projectNavigationItems(role).map(item => item.view)).toContain('settings');
  });
  test('section navigation leaves editor and analytics detail query state behind', () => {
    expect(projectSectionPath('project-1', 'documents')).toBe('/projects/project-1?view=documents');
    expect(projectSectionPath('project-1', 'overview')).toBe('/projects/project-1');
  });
});
