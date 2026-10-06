import {expect,test} from 'bun:test';
import {demoCtaSaveRoutes,type DemoCtaSaveService} from './demo-cta-save-routes';
import {buildBlankDraft,type DemoCtaSaveOperation} from '@ossie/shared';
import type {Session} from './core';
const origin='http://127.0.0.1:3000',id='01K6M000000000000000000001',ctaId='01K6M000000000000000000002',uuid='abcdef01-2345-0000-0000-123456789abc';
const auth:Session={id:'01K6M000000000000000000003',user_id:'01K6M000000000000000000004',name:'Member',email:'member@example.test',active_organization_id:null};
const path=`/api/contents/${id}/demo-cta-save-operations/${uuid}`;
const before={rect:{x:.2,y:.3,width:.3,height:.1},style:'primary' as const,destination:{type:'next' as const}};
const after={rect:{x:.4,y:.3,width:.3,height:.1},style:'neutral' as const,destination:{type:'finish' as const}};
const proposal={generation:1,action:'change' as const,ctaId,before,after,expectedRevision:2,sourceOperationId:null,expectedOperationId:null};
const blank=buildBlankDraft('demo','Synthetic route state','');
if(blank.canonical.kind!=='demo')throw Error('Demo fixture required');
const envelope={content:{id,projectId:ctaId,kind:'demo' as const,title:'Synthetic route state',revision:3,generation:1},draft:blank.canonical,stateBase64:Buffer.from(blank.state).toString('base64')};
const receipt:DemoCtaSaveOperation={operationId:uuid,action:'change',ctaId,before,after,sourceOperationId:null,generation:1,revision:3};
function fixture(){
 const calls:string[]=[],received:unknown[]=[];
 const service:DemoCtaSaveService={async moveRequest<T>(actor:Session,scope:string,work:()=>Promise<T>){expect(actor).toBe(auth);calls.push(`gate:${scope}`);try{return await work();}finally{calls.push('released');}},
 async readDemoCtaSaveOperation(actor:Session,scope:string,generation:number,operation:string){expect(actor).toBe(auth);calls.push(`read:${scope}:${generation}:${operation}`);return {operation:receipt,...envelope};},
 async changeDemoCtaSaveOperation(actor:Session,scope:string,operation:string,p:unknown){expect(actor).toBe(auth);calls.push(`write:${scope}:${operation}`);received.push(p);return {operation:receipt,...envelope,recovered:false,update:null};}};
 return {calls,received,service};
}
function request(suffix='',body?:unknown,headers:Record<string,string>={}){return new Request(origin+path+suffix,{method:body===undefined?'GET':'POST',headers:{...(body===undefined?{}:{origin,'content-type':'application/json'}),...headers},...(body===undefined?{}:{body:JSON.stringify(body)})});}
// Injected service verifies the route boundary; it supplies no SQL authorization evidence.
test('CTA Save and exact GET recovery share admission and return uncached receipts',async()=>{
 const f=fixture();
 const read=await demoCtaSaveRoutes(request('?generation=1'),auth,f.service,origin);
 expect(read!.headers.get('cache-control')).toBe('no-store');expect(await read!.json()).toEqual({operation:receipt,...envelope});
 const write=await demoCtaSaveRoutes(request('',proposal),auth,f.service,origin);
 expect(await write!.json()).toEqual({operation:receipt,...envelope,recovered:false,update:null});expect(f.received).toEqual([proposal]);
 expect(f.calls).toEqual([`gate:${id}`,`read:${id}:1:${uuid}`,'released',`gate:${id}`,`write:${id}:${uuid}`,'released']);
});
test('CTA Save refuses unauthenticated, foreign origin and inexact generation requests',async()=>{
 const f=fixture();await expect(demoCtaSaveRoutes(request('?generation=1'),null,f.service,origin)).rejects.toMatchObject({status:401});
 for(const suffix of ['','?generation=1&generation=1','?generation=01','?generation=1&extra=1'])await expect(demoCtaSaveRoutes(request(suffix),auth,f.service,origin)).rejects.toMatchObject({status:422});
 await expect(demoCtaSaveRoutes(request('',proposal,{origin:'https://foreign.example.test'}),auth,f.service,origin)).rejects.toMatchObject({status:403});
 expect(f.received).toEqual([]);
});
test('CTA Save rejects widened bundles and unsafe destinations without dispatch',async()=>{
 const f=fixture();
 for(const body of [{...proposal,guideId:ctaId},{...proposal,after:{...after,title:'peer label'}},{...proposal,after:{...after,rect:{...after.rect,x:.9}}},{...proposal,after:{...after,destination:{type:'url',url:'javascript:alert(1)'}}},{...proposal,after:before}])await expect(demoCtaSaveRoutes(request('',body),auth,f.service,origin)).rejects.toMatchObject({status:422});
 await expect(demoCtaSaveRoutes(request('?generation=1',proposal),auth,f.service,origin)).rejects.toMatchObject({status:422});
 await expect(demoCtaSaveRoutes(new Request(origin+path,{method:'DELETE'}),auth,f.service,origin)).rejects.toMatchObject({status:405});
 await expect(demoCtaSaveRoutes(request('?generation=1'),auth,null,origin)).rejects.toMatchObject({status:503});
 expect(await demoCtaSaveRoutes(new Request(origin+'/unrelated'),auth,f.service,origin)).toBeNull();expect(f.received).toEqual([]);
});
test('CTA Save rejects malformed/oversized JSON and invalid path identities',async()=>{
 const f=fixture();const headers={origin,'content-type':'application/json'};
 await expect(demoCtaSaveRoutes(new Request(origin+path,{method:'POST',headers,body:'{'}),auth,f.service,origin)).rejects.toMatchObject({status:400});
 await expect(demoCtaSaveRoutes(request('',{...proposal,padding:'x'.repeat(16384)}),auth,f.service,origin)).rejects.toMatchObject({status:413});
 for(const [target,status] of [[path.replace(id,'invalid'),404],[path.replace(uuid,'invalid'),422]] as const)await expect(demoCtaSaveRoutes(new Request(origin+target+'?generation=1'),auth,f.service,origin)).rejects.toMatchObject({status});
 expect(f.received).toEqual([]);
});
