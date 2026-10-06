import {expect,test} from 'bun:test';
import type {SQL} from 'bun';
import {ApiError,type Session} from './core';
import {organizationOverviewRoutes} from './organization-overview';
const id=(n:number)=>`01K6M000000000000000000${String(n).padStart(3,'0')}`;
const organizationId=id(3),auth:Session={id:id(1),user_id:id(2),active_organization_id:organizationId,name:'Private',email:'private@example.test'};
const path=`https://ossie.test/api/organizations/${organizationId}/overview`;
const raw=()=>({totals:{projects:1,documents:1,demos:0,members:4},recent:[{id:id(6),projectId:id(4),projectName:'  Reviewed  ',kind:'document',title:'Article',updatedAt:'2026-10-06T12:00:00.123456+00:00'}]});
function fake(options:{denied?:boolean;expired?:boolean;data?:unknown;late?:()=>void}={}){
 const calls:string[]=[],values:unknown[][]=[];let selected=false;
 const tx=Object.assign(async(strings:TemplateStringsArray,...params:unknown[])=>{const sql=strings.join('?');calls.push(sql);values.push(params);
  if(sql.includes('FROM sessions'))return options.expired&&selected?[]:[{id:auth.id}];
  if(sql.includes('FROM organization_memberships'))return options.denied?[]:[{role:'member'}];
  if(sql.includes('FROM organizations'))return [{id:organizationId}];throw Error('Unexpected query');
 },{unsafe:async(sql:string,params:unknown[])=>{calls.push(sql);values.push(params);selected=true;options.late?.();return [options.data??raw()];}});
 return {db:{begin:async(work:(tx:any)=>Promise<unknown>)=>work(tx)} as unknown as SQL,calls,values};
}
async function rejection(f:ReturnType<typeof fake>,req:Request,actor:Session|null,status:number){try{await organizationOverviewRoutes(f.db,req,actor);throw Error('Expected rejection');}catch(e){expect(e).toBeInstanceOf(ApiError);expect((e as ApiError).status).toBe(status);}}
test('overview transaction shares existing authorized Project scope, counts only active Content, exposes minimal wire data',async()=>{
 const f=fake(),response=await organizationOverviewRoutes(f.db,new Request(path),auth);expect(response?.status).toBe(200);expect(response?.headers.get('Cache-Control')).toBe('no-store, private');
 expect(await response?.json()).toEqual({organizationId,totals:raw().totals,recent:[{...raw().recent[0],updatedAt:'2026-10-06T12:00:00.123Z'}]});
 const query=f.calls.find(x=>x.includes('authorized_projects'))!;expect(query).toContain("om.role='admin' OR pm.user_id IS NOT NULL");expect(query).toContain('p.organization_id=$2::ulid');expect(query).toContain('p.deleted_at IS NULL');expect(query).toContain('c.deleted_at IS NULL');expect(query).toContain('c.organization_id=$2::ulid');expect(query).toContain('JOIN authorized_projects');expect(query).toContain('FROM organization_memberships WHERE organization_id=$2::ulid');expect(query).toContain("date_trunc('milliseconds'");expect(query).toContain('LIMIT 6');expect(f.values[f.calls.indexOf(query)]).toEqual([auth.user_id,organizationId]);expect(f.calls.at(-1)).toContain('expires_at>clock_timestamp()');
 expect(f.calls.some(x=>/^\s*(INSERT|UPDATE|DELETE)\b/.test(x))).toBe(false);
});
test('fixed overview route refuses query/writes/no-auth; denied Organization never reads overview',async()=>{
 for(const [req,actor,status] of [[new Request(path+'?q=x'),auth,422],[new Request(path,{method:'POST'}),auth,404],[new Request(path),null,401]] as const){const f=fake();await rejection(f,req,actor,status);expect(f.calls).toHaveLength(0);}
 const denied=fake({denied:true});await rejection(denied,new Request(path),auth,403);expect(denied.calls.some(x=>x.includes('authorized_projects'))).toBe(false);
 expect(await organizationOverviewRoutes(fake().db,new Request(path+'/extra'),auth)).toBeNull();
});
test('late expiry, abort and malformed overview cannot disclose data; empty is explicit',async()=>{
 await rejection(fake({expired:true}),new Request(path),auth,401);const c=new AbortController();await rejection(fake({late:()=>c.abort()}),new Request(path,{signal:c.signal}),auth,408);
 for(const data of [{...raw(),totals:{...raw().totals,documents:-1}},{...raw(),recent:[{...raw().recent[0],updatedAt:'invalid'}]},{...raw(),recent:[]}])await rejection(fake({data}),new Request(path),auth,503);
 const data={totals:{projects:0,documents:0,demos:0,members:1},recent:[]};expect(await (await organizationOverviewRoutes(fake({data}).db,new Request(path),auth))?.json()).toEqual({organizationId,...data});
});
