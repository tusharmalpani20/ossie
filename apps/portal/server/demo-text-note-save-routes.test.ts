import {expect,test} from 'bun:test';
import {demoTextNoteSaveRoutes,type DemoTextNoteSaveService} from './demo-text-note-save-routes';
import {buildBlankDraft,type DemoTextNoteSaveOperation} from '@ossie/shared';
import type {Session} from './core';
const origin='http://127.0.0.1:3000',id='01K6M000000000000000000001',noteId='01K6M000000000000000000002',uuid='abcdef01-2345-0000-0000-123456789abc';
const auth:Session={id:'01K6M000000000000000000003',user_id:'01K6M000000000000000000004',name:'Member',email:'member@example.test',active_organization_id:null};
const path=`/api/contents/${id}/demo-text-note-save-operations/${uuid}`;
const before={rect:{x:.2,y:.3,width:.3,height:.1}};
const after={rect:{x:.4,y:.3,width:.3,height:.1}};
const proposal={generation:1,action:'change' as const,noteId,before,after,expectedRevision:2,sourceOperationId:null,expectedOperationId:null};
const blank=buildBlankDraft('demo','Synthetic route state','');
if(blank.canonical.kind!=='demo')throw Error('Demo fixture required');
const envelope={content:{id,projectId:noteId,kind:'demo' as const,title:'Synthetic route state',revision:3,generation:1},draft:blank.canonical,stateBase64:Buffer.from(blank.state).toString('base64')};
const receipt:DemoTextNoteSaveOperation={operationId:uuid,action:'change',noteId,before,after,sourceOperationId:null,generation:1,revision:3};
function fixture(){
 const calls:string[]=[],received:unknown[]=[];
 const service:DemoTextNoteSaveService={async moveRequest<T>(actor:Session,scope:string,work:()=>Promise<T>){expect(actor).toBe(auth);calls.push(`gate:${scope}`);try{return await work();}finally{calls.push('released');}},
 async readDemoTextNoteSaveOperation(actor:Session,scope:string,generation:number,operation:string){expect(actor).toBe(auth);calls.push(`read:${scope}:${generation}:${operation}`);return {operation:receipt,...envelope};},
 async changeDemoTextNoteSaveOperation(actor:Session,scope:string,operation:string,p:unknown){expect(actor).toBe(auth);calls.push(`write:${scope}:${operation}`);received.push(p);return {operation:receipt,...envelope,recovered:false,update:null};}};
 return {calls,received,service};
}
function request(suffix='',body?:unknown,headers:Record<string,string>={}){return new Request(origin+path+suffix,{method:body===undefined?'GET':'POST',headers:{...(body===undefined?{}:{origin,'content-type':'application/json'}),...headers},...(body===undefined?{}:{body:JSON.stringify(body)})});}
// Injected service verifies the route boundary; it supplies no SQL authorization evidence.
test('Text note position Save and exact GET recovery share admission and return uncached receipts',async()=>{
 const f=fixture();
 const read=await demoTextNoteSaveRoutes(request('?generation=1'),auth,f.service,origin);
 expect(read!.headers.get('cache-control')).toBe('no-store');expect(await read!.json()).toEqual({operation:receipt,...envelope});
 const write=await demoTextNoteSaveRoutes(request('',proposal),auth,f.service,origin);
 expect(await write!.json()).toEqual({operation:receipt,...envelope,recovered:false,update:null});expect(f.received).toEqual([proposal]);
 expect(f.calls).toEqual([`gate:${id}`,`read:${id}:1:${uuid}`,'released',`gate:${id}`,`write:${id}:${uuid}`,'released']);
});
test('Text note position Save refuses unauthenticated, foreign origin and inexact generation requests',async()=>{
 const f=fixture();await expect(demoTextNoteSaveRoutes(request('?generation=1'),null,f.service,origin)).rejects.toMatchObject({status:401});
 for(const suffix of ['','?generation=1&generation=1','?generation=01','?generation=1&extra=1'])await expect(demoTextNoteSaveRoutes(request(suffix),auth,f.service,origin)).rejects.toMatchObject({status:422});
 await expect(demoTextNoteSaveRoutes(request('',proposal,{origin:'https://foreign.example.test'}),auth,f.service,origin)).rejects.toMatchObject({status:403});
 expect(f.received).toEqual([]);
});
test('Text note position Save rejects prose/action coupling and widened rectangle bundles without dispatch',async()=>{
 const f=fixture();
 for(const body of [{...proposal,guideId:noteId},{...proposal,after:{...after,title:'peer label'}},{...proposal,after:{...after,rect:{...after.rect,x:.9}}},{...proposal,after:{...after,body:{type:'doc',content:[]}}},{...proposal,after:{...after,style:'primary'}},{...proposal,after:{...after,destination:{type:'finish'}}},{...proposal,after:before}])await expect(demoTextNoteSaveRoutes(request('',body),auth,f.service,origin)).rejects.toMatchObject({status:422});
 await expect(demoTextNoteSaveRoutes(request('?generation=1',proposal),auth,f.service,origin)).rejects.toMatchObject({status:422});
 await expect(demoTextNoteSaveRoutes(new Request(origin+path,{method:'DELETE'}),auth,f.service,origin)).rejects.toMatchObject({status:405});
 await expect(demoTextNoteSaveRoutes(request('?generation=1'),auth,null,origin)).rejects.toMatchObject({status:503});
 expect(await demoTextNoteSaveRoutes(new Request(origin+'/unrelated'),auth,f.service,origin)).toBeNull();expect(f.received).toEqual([]);
});
test('Text note position Save rejects malformed/oversized JSON and invalid path identities',async()=>{
 const f=fixture();const headers={origin,'content-type':'application/json'};
 await expect(demoTextNoteSaveRoutes(new Request(origin+path,{method:'POST',headers,body:'{'}),auth,f.service,origin)).rejects.toMatchObject({status:400});
 await expect(demoTextNoteSaveRoutes(request('',{...proposal,padding:'x'.repeat(16384)}),auth,f.service,origin)).rejects.toMatchObject({status:413});
 for(const [target,status] of [[path.replace(id,'invalid'),404],[path.replace(uuid,'invalid'),422]] as const)await expect(demoTextNoteSaveRoutes(new Request(origin+target+'?generation=1'),auth,f.service,origin)).rejects.toMatchObject({status});
 expect(f.received).toEqual([]);
});
