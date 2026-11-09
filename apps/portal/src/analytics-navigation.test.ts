import { expect, test } from 'bun:test';
import { contentAnalyticsParams, contentAnalyticsQuery, projectAnalyticsParams, projectAnalyticsQuery, linkAnalyticsParams } from './analytics-navigation';
const projectQuery = { from: '2026-10-01', to: '2026-10-04', status: 'active' as const, page: 2, kind: 'demo' as const };
const summaryQuery = { from: projectQuery.from, to: projectQuery.to, status: projectQuery.status, page: 1 };

test('Demo summary and Link return paths retain separate Project page and kind filters', () => {
  const overview = projectAnalyticsParams(new URLSearchParams('view=analytics'), projectQuery);
  const summary = contentAnalyticsParams(overview, 'selected-demo', 'demo', summaryQuery, projectQuery);
  const link = linkAnalyticsParams(summary, 'selected-demo', 'primary-link', 'demo', summaryQuery, 'summary');
  expect(projectAnalyticsQuery(link, 'project')).toEqual(projectQuery);
  const backSummary = contentAnalyticsParams(link, 'selected-demo', 'demo', contentAnalyticsQuery(link));
  expect(backSummary.get('linkId')).toBeNull(); expect(backSummary.get('analyticsSource')).toBeNull();
  expect(backSummary.get('analyticsKind')).toBe('demo'); expect(contentAnalyticsQuery(backSummary)).toEqual(summaryQuery);
  const backProject = projectAnalyticsParams(backSummary, projectAnalyticsQuery(backSummary, 'project'));
  expect(backProject.toString()).toBe('view=analytics&from=2026-10-01&to=2026-10-04&status=active&page=2&kind=demo');
});

test('mixed Project drilldown sets the row kind and leaving retires content context', () => {
  const params = new URLSearchParams('view=analytics&analyticsKind=demo&summarySource=project&projectPage=2');
  const link = linkAnalyticsParams(params, 'instructions', 'article-link', 'document', { ...projectQuery, kind: 'all' }, 'project');
  expect(link.get('analyticsKind')).toBe('document'); expect(projectAnalyticsQuery(link)?.kind).toBe('all');
  const back = projectAnalyticsParams(link, projectAnalyticsQuery(link));
  expect(back.has('contentId')).toBe(false); expect(back.has('analyticsKind')).toBe(false); expect(back.has('projectPage')).toBe(false);
  const document = contentAnalyticsParams(link, 'instructions', 'document', summaryQuery);
  expect(document.has('kind')).toBe(false); expect(document.get('analyticsKind')).toBe('document');
});

 test('page size survives drilldowns and browser navigation while resetting restores the default',()=>{
 const query={...projectQuery,page:1,pageSize:50 as const};
 const overview=projectAnalyticsParams(new URLSearchParams('view=analytics'),query);
 expect(projectAnalyticsQuery(overview)).toEqual(query);
 const summary=contentAnalyticsParams(overview,'demo','demo',{...summaryQuery,pageSize:100},query);
 expect(projectAnalyticsQuery(summary,'project')).toEqual(query);
 expect(contentAnalyticsQuery(summary)?.pageSize).toBe(100);
 const reset=projectAnalyticsParams(overview,projectQuery);
 expect(reset.has('pageSize')).toBe(false);
 expect(projectAnalyticsQuery(reset)).toEqual(projectQuery);
});
