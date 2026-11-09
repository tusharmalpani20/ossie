import { expect, test } from 'bun:test';
import { validateDocumentAnalyticsSummary } from '@ossie/shared';
import type { ProjectAnalytics, ProjectAnalyticsQuery, DemoAnalyticsSummary } from '@ossie/shared';
import { ProjectAnalyticsController, DemoAnalyticsSummaryController } from './project-analytics-controller';
const projectId = '01M42KX1QWGDZ4426A3XNFS4BW', contentId = '01M42KX1W0NAFZ9ESV645KZS2X';
const base = { from: '2026-10-01', to: '2026-10-01', status: 'all' as const, page: 1 };
const query: ProjectAnalyticsQuery = { ...base, kind: 'all' };
const project: ProjectAnalytics = { ...query, projectId, asOf: '2026-10-04T00:00:00.000Z', pageSize: 25,
  totalLinks: 0, activeLinks: 0, linkedContents: 0, views: 0, started: 0, completed: 0, completionRate: null,
  previousViews: 0, dailyViews: [{ date: base.from, views: 0 }], links: [] };
const demo: DemoAnalyticsSummary = { ...project, kind: 'demo', content: { id: contentId, projectId, kind: 'demo', title: 'Review references' } };

test('neutral Project controller requests exact kind query and confirms empty mixed receipt', async () => {
  let path = '';
  const controller = new ProjectAnalyticsController(projectId, () => {}, () => {}, async input => { path = String(input); return Response.json(project); });
  await controller.load(query);
  expect(controller.view.verified).toBe(true); expect(controller.view.data).toEqual(project);
  const url = new URL(path, 'http://localhost'); expect(url.pathname).toBe(`/api/projects/${projectId}/analytics`);
  expect([...url.searchParams.keys()]).toEqual(['from', 'to', 'status', 'page', 'kind']); expect(url.searchParams.get('kind')).toBe('all');
});

test('neutral receipt filter is bound even when another kind returns a coherent empty response', async () => {
  const controller = new ProjectAnalyticsController(projectId, () => {}, () => {}, async () => Response.json({ ...project, kind: 'document' }));
  await controller.load(query); expect(controller.view.data).toBeNull(); expect(controller.view.error).not.toBe('');
});

test('Demo summary confirms only exact Demo identity and its four-field endpoint query', async () => {
  let path = '';
  const controller = new DemoAnalyticsSummaryController(projectId, contentId, () => {}, () => {}, async input => { path = String(input); return Response.json(demo); });
  await controller.load(base);
  expect(controller.view.verified).toBe(true); expect(controller.view.data).toEqual(demo);
  const url = new URL(path, 'http://localhost'); expect(url.pathname).toBe(`/api/contents/${contentId}/analytics`);
  expect([...url.searchParams.keys()]).toEqual(['from', 'to', 'status', 'page']);
});

test('Demo controller refuses another coherent Demo or Document and clears stalled denied body', async () => {
  const { kind: _kind, linkedContents: _linked, ...legacyCounts } = project;
  const document = { ...legacyCounts, linkedDocuments: 0, content: { ...demo.content, kind: 'document' as const } };
  expect(validateDocumentAnalyticsSummary(document)).not.toBeNull();
  for (const value of [{ ...demo, content: { ...demo.content, id: projectId } }, document]) {
    const controller = new DemoAnalyticsSummaryController(projectId, contentId, () => {}, () => {}, async () => Response.json(value));
    await controller.load(base); expect(controller.view.data).toBeNull(); expect(controller.view.verified).toBe(false);
  }
  let calls = 0, lost = 0, cancelled = false;
  const controller = new DemoAnalyticsSummaryController(projectId, contentId, () => {}, () => lost++, async () => ++calls === 1 ? Response.json(demo)
    : new Response(new ReadableStream({ cancel() { cancelled = true; } }), { status: 403 }));
  await controller.load(base); await controller.load();
  expect(cancelled).toBe(true); expect(controller.view.data).toBeNull(); expect(controller.view.denied).toBe(true); expect(lost).toBe(1);
});

 test('controller requests the selected page size and refuses a receipt for a different size',async()=>{
 let path='';let size=50;
 const controller=new ProjectAnalyticsController(projectId,()=>{},()=>{},async input=>{path=String(input);return Response.json({...project,pageSize:size});});
 await controller.load({...base,kind:'all',pageSize:50});
 expect(new URL(path,'http://localhost').searchParams.get('pageSize')).toBe('50');
 expect(controller.view.data?.pageSize).toBe(50);
 size=25;
 await controller.load({...base,kind:'all',pageSize:50});
 expect(controller.view.data).toBeNull();
});

test('same-report refresh keeps confirmed results until replacement and clears them on denied access',async()=>{
 let resolve!: (response:Response)=>void;
 let calls=0;
 const controller=new ProjectAnalyticsController(projectId,()=>{},()=>{},()=>++calls===1?Promise.resolve(Response.json(project)):new Promise(done=>{resolve=done;}));
 await controller.load(query);
 const refreshing=controller.load();
 expect(controller.view.loading).toBe(true);
 expect(controller.view.verified).toBe(true);
 expect(controller.view.data).toEqual(project);
 const updated={...project,asOf:'2026-10-05T00:00:00.000Z'};
 resolve(Response.json(updated));await refreshing;
 expect(controller.view.data).toEqual(updated);
 const denied=controller.load();
 expect(controller.view.data).toEqual(updated);
 resolve(new Response(null,{status:403}));await denied;
 expect(controller.view.data).toBeNull();expect(controller.view.denied).toBe(true);
});

test('changed filters, page and size never retain results from the previous report',async()=>{
 for(const patch of [{status:'active' as const},{kind:'demo' as const},{page:2},{pageSize:50 as const},{from:'2026-09-30'}]){
  let resolve!:(response:Response)=>void;let calls=0;
  const controller=new ProjectAnalyticsController(projectId,()=>{},()=>{},()=>++calls===1?Promise.resolve(Response.json(project)):new Promise(done=>{resolve=done;}));
  await controller.load(query);
  const pending=controller.load({...query,...patch});
  expect(controller.view.loading).toBe(true);expect(controller.view.data).toBeNull();expect(controller.view.verified).toBe(false);
  resolve(new Response(null,{status:503}));await pending;
 }
});
