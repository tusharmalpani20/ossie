import { expect, test } from 'bun:test';
import { ProjectSharedLinksController } from './project-shared-links-controller';
const projectId = '01K6M000000000000000000001';
const query = { q: '', kind: 'all' as const, status: 'all' as const, sort: 'newest' as const, page: 1, pageSize: 25 as const };
const receipt = { projectId, canManage: false, publicBaseUrl: 'https://ossie.example', asOf: '2026-10-05T00:00:00.000Z', ...query,
 total: 0, counts: { total: 0, active: 0, expired: 0, revoked: 0 }, items: [] };
function item(n: number) {
 return { link: { id: '01K6M'+n.toString().padStart(21,'0'), contentId:'01K6M000000000000000000002',projectId,
 publicationId:'01K6M000000000000000000003',kind:'demo',name:'Reference copy',slug:'reference-copy',
 path:{organizationSlug:'fact-book',projectSlug:'research',linkSlug:'reference-copy'},createdAt:'2026-10-04T00:00:00.000Z',
 createdBy:{id:'01K6M000000000000000000004',name:'Priya'},expiresAt:null,revokedAt:null,revision:1 },
 contentTitle:'Current research title',publishedAt:'2026-10-03T09:15:00.000Z',views:n };
}
const tick = async () => { for(let n=0;n<6;n++)await Promise.resolve(); };

test('shared collection confirms exact Project and six frozen query keys with credentialed GET',async()=>{
 let path='',init:RequestInit|undefined,finish!:(r:Response)=>void;
 const selected={...query,q:'  %_ annual & citations  ',status:'expired' as const,sort:'oldest' as const,page:2,pageSize:100 as const};
 const expected={...selected};
 const c=new ProjectSharedLinksController(projectId,()=>{},()=>{},async(input,options)=>{path=String(input);init=options;return new Promise(resolve=>finish=resolve);});
 const pending=c.load(selected);selected.q='changed externally';finish(Response.json({...receipt,...expected}));await pending;
 expect(c.view.verified).toBe(true);expect(c.view.query).toEqual(expected);
 const u=new URL(path,'http://localhost');expect(u.pathname).toBe(`/api/projects/${projectId}/shared-links`);
 expect(Object.fromEntries(u.searchParams)).toEqual(Object.fromEntries(Object.entries(expected).map(([k,v])=>[k,String(v)])));
 expect(init?.credentials).toBe('same-origin');expect(init?.cache).toBe('no-store');expect(init?.signal).toBeInstanceOf(AbortSignal);
 for(const change of [{projectId:'01K6M000000000000000000099'},{q:'other'},{kind:'demo'},{status:'active'},{sort:'oldest'},{page:2},{pageSize:50},{extra:true}]){
  const wrong=new ProjectSharedLinksController(projectId,()=>{},()=>{},async()=>Response.json({...receipt,...change}));await wrong.load();
  expect(wrong.view.data).toBeNull();expect(wrong.view.verified).toBe(false);expect(wrong.view.error).not.toBe('');wrong.dispose();
 }
 c.dispose();
});

test('100 full Links are accepted, malformed fixed-kind and foreign rows are withheld',async()=>{
 const value={...receipt,pageSize:100 as const,total:100,counts:{total:100,active:100,expired:0,revoked:0},items:Array.from({length:100},(_,i)=>item(200-i))};
 const c=new ProjectSharedLinksController(projectId,()=>{},()=>{},async()=>Response.json(value));await c.load({...query,pageSize:100});
 expect(c.view.data?.items).toHaveLength(100);expect(c.view.verified).toBe(true);c.dispose();
 for(const linkChange of [{kind:'pdf'},{publicationId:'../other'},{projectId:'01K6M000000000000000000099'}]){
  const first=item(1);const bad=new ProjectSharedLinksController(projectId,()=>{},()=>{},async()=>Response.json({...receipt,total:1,counts:{total:1,active:1,expired:0,revoked:0},items:[{...first,link:{...first.link,...linkChange}}]}));
  await bad.load();expect(bad.view.data).toBeNull();expect(bad.view.error).not.toBe('');bad.dispose();
 }
});

test('refresh clears old rows, superseded denial cannot clear the newer query or notify access loss',async()=>{
 let calls=0,finish!:(r:Response)=>void,oldSignal:AbortSignal|undefined,lost=0,cancelled=false;
 const c=new ProjectSharedLinksController(projectId,()=>{},()=>lost++,async(_input,init)=>{
  if(++calls===2){oldSignal=init?.signal??undefined;return new Promise(resolve=>finish=resolve);}
  return Response.json({...receipt,q:calls===3?'new':''});
 });
 await c.load();expect(c.view.verified).toBe(true);const old=c.load();expect(c.view.data).toBeNull();expect(c.view.loading).toBe(true);
 await c.load({...query,q:'new'});await old;expect(oldSignal?.aborted).toBe(true);
 finish(new Response(new ReadableStream({cancel(){cancelled=true;}}),{status:403}));await tick();
 expect(cancelled).toBe(true);expect(c.view.data?.q).toBe('new');expect(lost).toBe(0);c.dispose();
});

test('one whole deadline settles ignored fetch or stalled stream and retries the exact retained query',async()=>{
 for(const stream of [false,true]){
  let expire!:()=>void,retired=0,cancelled=false,calls=0;
  const c=new ProjectSharedLinksController(projectId,()=>{},()=>{},async()=>++calls===1
   ?stream?new Response(new ReadableStream({cancel(){cancelled=true;}})):new Promise<Response>(()=>{})
   :Response.json({...receipt,q:'retained'}),callback=>{expire=callback;return()=>retired++;});
  const pending=c.load({...query,q:'retained'});await tick();expire();await pending;
  expect(c.view.loading).toBe(false);expect(c.view.data).toBeNull();expect(c.view.query.q).toBe('retained');expect(c.view.error).not.toBe('');expect(retired).toBe(1);
  if(stream)expect(cancelled).toBe(true);await c.load();expect(c.view.data?.q).toBe('retained');expect(calls).toBe(2);c.dispose();
 }
});

test('current denial cancels unread body, clears all private rows, and is terminal exactly once',async()=>{
 for(const status of [401,403,404]){
  let calls=0,lost=0,cancelled=false;
  const c=new ProjectSharedLinksController(projectId,()=>{},()=>lost++,async()=>++calls===1?Response.json(receipt):new Response(new ReadableStream({cancel(){cancelled=true;}}),{status}));
  await c.load();await c.load();expect(c.view.denied).toBe(true);expect(c.view.data).toBeNull();expect(c.view.verified).toBe(false);expect(cancelled).toBe(true);expect(lost).toBe(1);
  await c.load({...query,q:'new'});expect(calls).toBe(2);c.dispose();
 }
});

test('dispose settles ignored transport; late receipt and expired old timer cannot publish or notify',async()=>{
 let finish!:(r:Response)=>void,expire!:()=>void,changes=0,lost=0;
 const c=new ProjectSharedLinksController(projectId,()=>changes++,()=>lost++,async()=>new Promise(resolve=>finish=resolve),callback=>{expire=callback;return()=>{};});
 const pending=c.load();c.dispose();await pending;const before=changes;finish(Response.json(receipt));expire();await tick();
 expect(c.view.data).toBeNull();expect(c.view.loading).toBe(false);expect(changes).toBe(before);expect(lost).toBe(0);
 const callbacks:Array<()=>void>=[];let resolve!:(r:Response)=>void,calls=0;
 const current=new ProjectSharedLinksController(projectId,()=>{},()=>{},async()=>++calls===1?Response.json(receipt):new Promise(r=>resolve=r),callback=>{callbacks.push(callback);return()=>{};});
 await current.load();const next=current.load({...query,q:'next'});callbacks[0]!();resolve(Response.json({...receipt,q:'next'}));await next;expect(current.view.data?.q).toBe('next');current.dispose();
});

test('receipt byte bound cancels oversized streamed body rather than consuming the remaining stream',async()=>{
 let cancelled=false;
 const c=new ProjectSharedLinksController(projectId,()=>{},()=>{},async()=>new Response(new ReadableStream({start(controller){controller.enqueue(new Uint8Array(1024*1024+1));},cancel(){cancelled=true;}})));
 await c.load();expect(cancelled).toBe(true);expect(c.view.data).toBeNull();expect(c.view.loading).toBe(false);expect(c.view.error).not.toBe('');c.dispose();
});
