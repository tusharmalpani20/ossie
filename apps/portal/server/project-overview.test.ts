import {expect,test} from 'bun:test';
import type {SQL} from 'bun';
import {ApiError,type Session} from './core';
import {projectOverviewRoutes} from './project-overview';
const id=(n:number)=>`01K6M000000000000000000${String(n).padStart(3,'0')}`;
const projectId=id(4),auth:Session={id:id(1),user_id:id(2),active_organization_id:id(3),name:'Private',email:'private@example.test'};
const path=`https://ossie.test/api/projects/${projectId}/overview`;
function fake(options:{denied?:boolean;expired?:boolean;rows?:unknown[];late?:()=>void}={}){
 const calls:string[]=[],values:unknown[][]=[];let selected=false;
 const tx=Object.assign(async(strings:TemplateStringsArray,...params:unknown[])=>{
  const sql=strings.join('?');calls.push(sql);values.push(params);
  if(sql.includes('FROM sessions'))return options.expired&&selected?[]:[{id:auth.id}];
  if(sql.includes('organization_id::text FROM projects'))return [{organization_id:id(3)}];
  if(sql.includes('FROM organization_memberships'))return [{role:'member'}];
  if(sql.includes('owner_id::text,deleted_at'))return [{owner_id:auth.user_id,deleted_at:null}];
  if(sql.includes('FROM project_memberships'))return options.denied?[]:[{role:'member'}];
  if(sql.includes('FROM organizations'))return [{id:id(3)}];throw Error('Unexpected query');
 },{unsafe:async(sql:string,params:unknown[])=>{
  calls.push(sql);values.push(params);
  if(sql.includes('FROM projects p'))return [{id:projectId,organizationId:id(3)}];
  selected=true;options.late?.();return options.rows??[{totals:{documents:1,demos:0,mediaAssets:2,activeLinks:1},recent:[{id:id(6),projectId,kind:"document",title:"  Reviewed  ",hasPublication:true,stepCount:3,updatedAt:"2026-10-06T12:00:00.123456+00:00"}]}];
 }});
 const db={begin:async(work:(tx:any)=>Promise<unknown>)=>work(tx)} as unknown as SQL;
 return {db,calls,values};
}
async function rejection(f:ReturnType<typeof fake>,request:Request,actor:Session|null,status:number){
 try{await projectOverviewRoutes(f.db,request,actor);throw Error('Expected rejection');}catch(e){expect(e).toBeInstanceOf(ApiError);expect((e as ApiError).status).toBe(status);}
}
test('Project overview reads one active tenant snapshot with canonical counts, publication truth and eligible Links only',async()=>{
 const f=fake(),response=await projectOverviewRoutes(f.db,new Request(path),auth);expect(response?.status).toBe(200);expect(response?.headers.get('Cache-Control')).toBe('no-store, private');
 expect(await response?.json()).toEqual({projectId,totals:{documents:1,demos:0,mediaAssets:2,activeLinks:1},recent:[{id:id(6),projectId,kind:'document',title:'  Reviewed  ',updatedAt:'2026-10-06T12:00:00.123Z',hasPublication:true,stepCount:3}]});
 const query=f.calls.find(x=>x.includes('active_content'))!;expect(f.values[f.calls.indexOf(query)]).toEqual([projectId,id(3)]);expect(query).toContain('c.organization_id=$2::ulid');expect(query).toContain('c.deleted_at IS NULL');expect(query).toContain('c.project_id=$1::ulid');expect(query).toContain('jsonb_array_elements');expect(query).toContain('FROM media_assets');expect(query).toContain('document_publications');expect(query).toContain('demo_publications');expect(query).toContain("date_trunc('milliseconds'");expect(query).toContain('LIMIT 6');expect(query.match(/l.revoked_at IS NULL/g)).toHaveLength(2);expect(query.match(/clock_timestamp\(\)/g)).toHaveLength(1);expect(query).toContain('as_of AS MATERIALIZED (SELECT clock_timestamp() AS at)');expect(query.match(/l.expires_at>\(SELECT at FROM as_of\)/g)).toHaveLength(2);expect(query).toContain("c.kind='document'");expect(query).toContain("c.kind='demo'");expect(query).toContain('p.id=l.publication_id');expect(query).toContain('p.content_id=l.content_id');expect(query).toContain('p.project_id=l.project_id');expect(f.calls.at(-1)).toContain('expires_at>clock_timestamp()');expect(f.calls.some(x=>/^\s*(INSERT|UPDATE|DELETE)\b/.test(x))).toBe(false);
});
test('Project overview fixed GET denies callers and malformed routes before content disclosure',async()=>{
 for(const [req,actor,status] of [[new Request(path+'?status=deleted'),auth,422],[new Request(path,{method:'POST'}),auth,404],[new Request(path),null,401]] as const){const f=fake();await rejection(f,req,actor,status);expect(f.calls).toHaveLength(0);}
 const denied=fake({denied:true});await rejection(denied,new Request(path),auth,404);expect(denied.calls.some(x=>x.includes('active_content'))).toBe(false);expect(await projectOverviewRoutes(fake().db,new Request(path+'/extra'),auth)).toBeNull();
});
test('Project overview suppresses late expiry/abort and incoherent data; empty reads remain truthful',async()=>{
 await rejection(fake({expired:true}),new Request(path),auth,401);const c=new AbortController();await rejection(fake({late:()=>c.abort()}),new Request(path,{signal:c.signal}),auth,408);
 for(const data of [{totals:{documents:1,demos:0,mediaAssets:-1,activeLinks:0},recent:[]},{totals:{documents:1,demos:0,mediaAssets:0,activeLinks:0},recent:[]}])await rejection(fake({rows:[data]}),new Request(path),auth,503);
 const mixed={totals:{documents:0,demos:1,mediaAssets:0,activeLinks:0},recent:[{id:id(5),projectId,kind:'demo',title:'Review',updatedAt:'2026-10-06T12:00:00.000Z',hasPublication:false,screenCount:0,stepCount:null}]};
 expect((await (await projectOverviewRoutes(fake({rows:[mixed]}).db,new Request(path),auth))?.json()).recent).toEqual([{id:id(5),projectId,kind:'demo',title:'Review',updatedAt:'2026-10-06T12:00:00.000Z',hasPublication:false,screenCount:0}]);
 const empty={totals:{documents:0,demos:0,mediaAssets:0,activeLinks:0},recent:[]};expect(await (await projectOverviewRoutes(fake({rows:[empty]}).db,new Request(path),auth))?.json()).toEqual({projectId,...empty});
});
