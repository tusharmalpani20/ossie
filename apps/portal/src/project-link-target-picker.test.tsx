import { expect, test } from 'bun:test';
import { renderToStaticMarkup } from 'react-dom/server';
import type { ProjectLinkTargetsQuery } from '@ossie/shared';
import { ProjectLinkTargetPicker } from './ProjectLinkTargetPicker';

function render(changes: Partial<ProjectLinkTargetsQuery> = {}) {
  const query: ProjectLinkTargetsQuery = { kind: 'all', q: '', page: 1, ...changes };
  return renderToStaticMarkup(<ProjectLinkTargetPicker projectId="project" selected={null} disabled={false}
    view={{ query, data: { ...query, projectId: 'project', canManage: true, pageSize: 25, total: 0, items: [] }, loading: false, verified: true, denied: false, error: '' }}
    onQuery={() => {}} onSelect={() => {}} />);
}

test('published-content picker keeps concise guidance and accessible icon search', () => {
  const html = render();
  expect(html).toContain('aria-label="Search"');
  expect(html).not.toContain('aria-label="Clear filters"');
  expect(html).toContain('Publish a Document or Demo first, then return here.');
  expect(html).not.toContain('No search filter');
  expect(html).not.toContain('Newest Publication first');
  expect(html).toMatch(/<h4 class="sr-only"[^>]*aria-live="polite"/);
});
for (const change of [{ q: 'guide' }, { kind: 'demo' as const }]) {
  test(`published-content picker exposes reset for ${JSON.stringify(change)}`, () => {
    expect(render(change)).toContain('aria-label="Clear filters"');
  });
}
