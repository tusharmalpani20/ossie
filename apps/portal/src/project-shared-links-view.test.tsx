import { expect, test } from 'bun:test';
import { renderToStaticMarkup } from 'react-dom/server';
import { ProjectSharedLinksView, type ProjectSharedLinksViewProps } from './ProjectSharedLinksView';

const query = { q: '', kind: 'all', status: 'all', sort: 'newest', page: 1, pageSize: 25 } as const;
const noop = () => {};
function render(changes: Partial<ProjectSharedLinksViewProps['view']['query']> = {}, state: { totalAll?: number; loading?: boolean; error?: string } = {}) {
  const selected = { ...query, ...changes };
  return renderToStaticMarkup(<ProjectSharedLinksView projectId="project" projectName="Example" online busy={false}
    view={{ query: selected, data: { ...selected, projectId: 'project', canManage: true, publicBaseUrl: 'https://example.test', asOf: '2026-11-02T00:00:00Z', total: 0, counts: { total: state.totalAll ?? 0, active: state.totalAll ?? 0, expired: 0, revoked: 0 }, items: [] }, loading: state.loading ?? false, verified: !state.loading, denied: false, error: state.error ?? '' }}
    onQuery={noop} onRefresh={noop} onBack={noop} onContents={noop} onCreate={noop} onDetails={noop} onAnalytics={noop} />);
}

test('default shared Links exposes named icon actions without an unnecessary reset', () => {
  const html = render();
  for (const label of ['Search', 'Refresh Links', 'Create Link']) expect(html).toContain(`aria-label="${label}"`);
  expect(html).not.toContain('aria-label="Clear filters"');
  expect(html).toContain('data-ossie-illustration="shared-links"');
  expect(html).toContain('Browse Documents');
  expect(html).toContain('Browse Demos');
});
for (const change of [{ q: 'guide' }, { kind: 'demo' as const }, { status: 'active' as const }, { sort: 'oldest' as const }]) {
  test(`shared Links offers reset for ${JSON.stringify(change)}`, () => {
    expect(render(change)).toContain('aria-label="Clear filters"');
  });
}


test('shared Links retains repeated filter results for screen readers without visible recap', () => {
  const html = render({ q: 'guide', kind: 'demo', status: 'active' }, { totalAll: 1 });
  expect(html).toContain('class="shared-links-results-heading sr-only"');
  expect(html).toContain('class="shared-links-result-summary sr-only" role="status"');
  expect(html).toContain('Search: “guide”');
  expect(html).toContain('class="shared-links-muted sr-only">Filters affect');
  expect(html).toContain('No Links match');
});
test('shared Links keeps actual loading and errors separate from the hidden summary', () => {
  const loading = render({kind:'demo'}, {loading:true});
  expect(loading).toContain('class="shared-links-loading" role="status"');
  expect(loading).toContain('Loading shared Links…');
  const failed = render({}, {error:'Read failed'});
  expect(failed).toContain('class="shared-links-state shared-links-failed" role="alert"');
  expect(failed).toContain('Read failed');
});
