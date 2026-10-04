import { expect, test } from 'bun:test';
import { validateDocumentAnalyticsSummary } from './document-analytics-summary';
const projectId='01M42KX1QWGDZ4426A3XNFS4BW', contentId='01M42KX1W0NAFZ9ESV645KZS2X';
const content={id:contentId,projectId,kind:'document' as const,title:'Reference instructions'};
const row={link:{id:'01M42KX1YAJFA2YDJ5KA94KB7Y',contentId,projectId,publicationId:'01M42KX1YAJFA2YDJ5KA94KB70',kind:'document' as const,name:'Reader guide',slug:'reader-guide',path:{organizationSlug:'reference-org',projectSlug:'reference-project',linkSlug:'reader-guide'},createdAt:'2026-10-01T00:00:00.000Z',createdBy:{id:'01M42KX1YAJFA2YDJ5KA94KB71',name:'Owner'},expiresAt:null,revokedAt:null,revision:1},documentTitle:content.title,publishedAt:'2026-10-01T00:00:00.000Z',views:3,started:3,completed:1,completionRate:1/3};
const receipt={content,projectId,from:'2026-10-01',to:'2026-10-01',status:'all' as const,page:1,asOf:'2026-10-04T00:00:00.000Z',pageSize:25 as const,totalLinks:1,activeLinks:1,linkedDocuments:1,views:3,started:3,completed:1,completionRate:1/3,previousViews:0,dailyViews:[{date:'2026-10-01',views:3}],links:[row]};
test('Document summary binds exact current Document metadata and every Link',()=>{
  expect(validateDocumentAnalyticsSummary(receipt)).toEqual(receipt);
  for(const changed of [{content:undefined},{content:{...content,id:projectId}},{content:{...content,projectId:contentId}},{content:{...content,kind:'demo'}},{content:{...content,title:'Different title'}},{content:{...content,title:'x'.repeat(256)}},{content:{...content,deletedAt:null}},{visitorIdentity:'not accepted'}])expect(validateDocumentAnalyticsSummary({...receipt,...changed})).toBeNull();
});
test('active unpublished Document has confirmed zero, while high pages retain whole totals',()=>{
  const zero={...receipt,links:[],totalLinks:0,activeLinks:0,linkedDocuments:0,views:0,started:0,completed:0,completionRate:null,dailyViews:[{date:receipt.from,views:0}]};
  expect(validateDocumentAnalyticsSummary(zero)?.content.title).toBe(content.title);
  expect(validateDocumentAnalyticsSummary({...receipt,page:2,links:[]})).not.toBeNull();
  expect(validateDocumentAnalyticsSummary({...receipt,page:2,links:[],linkedDocuments:2,totalLinks:2})).toBeNull();
  expect(validateDocumentAnalyticsSummary({...receipt,completionRate:.5})).toBeNull();
});
