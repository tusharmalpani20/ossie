import {expect,test} from 'bun:test';
import type {SQL} from 'bun';
import {ApiError,type Session} from './core';
import {recentContentRoutes} from './recent-contents';
const id=(n:number)=>`01K6M000000000000000000${String(n).padStart(3,'0')}`;
const projectId=id(4),auth:Session={id:id(1),user_id:id(2),active_organization_id:id(3),name:'Private',email:'private@example.test'};
const path=`https://ossie.test/api/extension/projects/${projectId}/recent-contents`;
const row=()=>({id:id(6),projectId,kind:'document',title:'  Reviewed  ',updatedAt:new Date('2026-10-06T12:00:00.000Z'),hasPublication:true,stepCount:3,screenCount:null});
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
  selected=true;options.late?.();return options.rows??[row()];
 }});
 const db={begin:async(work:(tx:any)=>Promise<unknown>)=>work(tx)} as unknown as SQL;
 return {db,calls,values};
}
async function rejection(f:ReturnType<typeof fake>,request:Request,actor:Session|null,status:number){
 try{await recentContentRoutes(f.db,request,actor);throw Error('Expected rejection');}catch(e){expect(e).toBeInstanceOf(ApiError);expect((e as ApiError).status).toBe(status);}
}
test('authorized fixed recents GET uses existing counts, active owned scope, deterministic cap and minimal response',async()=>{
 const f=fake(),response=await recentContentRoutes(f.db,new Request(path),auth);
 expect(response?.status).toBe(200);expect(response?.headers.get('Cache-Control')).toBe('no-store, private');
 expect(await response?.json()).toEqual({projectId,items:[{id:id(6),projectId,kind:'document',title:'  Reviewed  ',updatedAt:'2026-10-06T12:00:00.000Z',hasPublication:true,stepCount:3}]});
 const query=f.calls.find(x=>x.includes('document_publications'))!;expect(query).toContain('demo_publications');expect(query).toContain('c.deleted_at IS NULL');expect(query).toContain("ORDER BY date_trunc('milliseconds',recent.\"updatedAt\") DESC,recent.id DESC");expect(query).toContain('LIMIT 6');expect(query).toContain('jsonb_array_elements');expect(f.values[f.calls.indexOf(query)]).toEqual([projectId]);
 expect(f.calls.at(-1)).toContain('expires_at>clock_timestamp()');expect(f.calls.some(x=>/^\s*(INSERT|UPDATE|DELETE)\b/.test(x))).toBe(false);
});
test('recents rejects non-GET/query/unauthorized before content read, and does not route other paths',async()=>{
 for(const [request,actor,status] of [[new Request(path,{method:'POST'}),auth,404],[new Request(path+'?limit=6'),auth,422],[new Request(path),null,401]] as const){const f=fake();await rejection(f,request,actor,status);expect(f.calls).toHaveLength(0);}
 const f=fake({denied:true});await rejection(f,new Request(path),auth,404);expect(f.calls.some(x=>x.includes('document_publications'))).toBe(false);
 expect(await recentContentRoutes(fake().db,new Request(path+'/extra'),auth)).toBeNull();
});
test('late expiry, abort and malformed projection cannot disclose recents; empty succeeds',async()=>{
 await rejection(fake({expired:true}),new Request(path),auth,401);
 for(const rows of [[{...row(),projectId:id(9)}],[{...row(),stepCount:-1}]])await rejection(fake({rows}),new Request(path),auth,503);
 const c=new AbortController();await rejection(fake({late:()=>c.abort()}),new Request(path,{signal:c.signal}),auth,408);
 const mixed=await recentContentRoutes(fake({rows:[row(),{...row(),id:id(5),kind:'demo',hasPublication:false,stepCount:null,screenCount:2}]}).db,new Request(path),auth);
 expect((await mixed?.json()).items[1]).toEqual({id:id(5),projectId,kind:'demo',title:'  Reviewed  ',updatedAt:'2026-10-06T12:00:00.000Z',hasPublication:false,screenCount:2});
 const empty=await recentContentRoutes(fake({rows:[]}).db,new Request(path),auth);expect(await empty?.json()).toEqual({projectId,items:[]});
});
