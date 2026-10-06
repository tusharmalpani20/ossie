import {expect,test} from 'bun:test';
import {demoHighlightSaveRoutes,type DemoHighlightSaveService} from './demo-highlight-save-routes';
import {buildBlankDraft,type DemoHighlightSaveOperation} from '@ossie/shared';
import type {Session} from './core';
const origin='http://127.0.0.1:3000',id='01K6M000000000000000000001',highlightId='01K6M000000000000000000002',uuid='abcdef01-2345-0000-0000-123456789abc';
const auth:Session={id:'01K6M000000000000000000003',user_id:'01K6M000000000000000000004',name:'Member',email:'member@example.test',active_organization_id:null};
const path=`/api/contents/${id}/demo-highlight-save-operations/${uuid}`;
const before={title:'Target',tooltip:'Explanation',rect:{x:.2,y:.3,width:.3,height:.1},style:'outline' as const,intensity:'medium' as const,color:'primary' as const};
const after={title:'Target',tooltip:'Explanation',rect:{x:.4,y:.3,width:.3,height:.1},style:'scrim' as const,intensity:'high' as const,color:'highlight' as const};
const proposal={generation:1,action:'change' as const,highlightId,before,after,expectedRevision:2,sourceOperationId:null,expectedOperationId:null};
const blank=buildBlankDraft('demo','Synthetic route state','');
if(blank.canonical.kind!=='demo')throw Error('Demo fixture required');
const envelope={content:{id,projectId:highlightId,kind:'demo' as const,title:'Synthetic route state',revision:3,generation:1},draft:blank.canonical,stateBase64:Buffer.from(blank.state).toString('base64')};
const receipt:DemoHighlightSaveOperation={operationId:uuid,action:'change',highlightId,before,after,sourceOperationId:null,generation:1,revision:3};
function fixture(){
 const calls:string[]=[],received:unknown[]=[];
 const service:DemoHighlightSaveService={async moveRequest<T>(actor:Session,scope:string,work:()=>Promise<T>){expect(actor).toBe(auth);calls.push(`gate:${scope}`);try{return await work();}finally{calls.push('released');}},
 async readDemoHighlightSaveOperation(actor:Session,scope:string,generation:number,operation:string){expect(actor).toBe(auth);calls.push(`read:${scope}:${generation}:${operation}`);return {operation:receipt,...envelope};},
 async changeDemoHighlightSaveOperation(actor:Session,scope:string,operation:string,p:unknown){expect(actor).toBe(auth);calls.push(`write:${scope}:${operation}`);received.push(p);return {operation:receipt,...envelope,recovered:false,update:null};}};
 return {calls,received,service};
}
function request(suffix='',body?:unknown,headers:Record<string,string>={}){return new Request(origin+path+suffix,{method:body===undefined?'GET':'POST',headers:{...(body===undefined?{}:{origin,'content-type':'application/json'}),...headers},...(body===undefined?{}:{body:JSON.stringify(body)})});}
// Injected service verifies the route boundary; it supplies no SQL authorization evidence.
test('Highlight Save and exact GET recovery share admission and return uncached receipts',async()=>{
 const f=fixture();
 const read=await demoHighlightSaveRoutes(request('?generation=1'),auth,f.service,origin);
 expect(read!.headers.get('cache-control')).toBe('no-store');expect(await read!.json()).toEqual({operation:receipt,...envelope});
 const write=await demoHighlightSaveRoutes(request('',proposal),auth,f.service,origin);
 expect(await write!.json()).toEqual({operation:receipt,...envelope,recovered:false,update:null});expect(f.received).toEqual([proposal]);
 expect(f.calls).toEqual([`gate:${id}`,`read:${id}:1:${uuid}`,'released',`gate:${id}`,`write:${id}:${uuid}`,'released']);
});
test('Highlight Save refuses unauthenticated, foreign origin and inexact generation requests',async()=>{
 const f=fixture();await expect(demoHighlightSaveRoutes(request('?generation=1'),null,f.service,origin)).rejects.toMatchObject({status:401});
 for(const suffix of ['','?generation=1&generation=1','?generation=01','?generation=1&extra=1'])await expect(demoHighlightSaveRoutes(request(suffix),auth,f.service,origin)).rejects.toMatchObject({status:422});
 await expect(demoHighlightSaveRoutes(request('',proposal,{origin:'https://foreign.example.test'}),auth,f.service,origin)).rejects.toMatchObject({status:403});
 expect(f.received).toEqual([]);
});
test('Highlight Save rejects widened bundles and forbidden action fields without dispatch',async()=>{
 const f=fixture();
 for(const body of [{...proposal,guideId:highlightId},{...proposal,after:{...after,trigger:'click'}},{...proposal,after:{...after,rect:{...after.rect,x:.9}}},{...proposal,after:{...after,destination:{type:'url',url:'javascript:alert(1)'}}},{...proposal,after:before}])await expect(demoHighlightSaveRoutes(request('',body),auth,f.service,origin)).rejects.toMatchObject({status:422});
 await expect(demoHighlightSaveRoutes(request('?generation=1',proposal),auth,f.service,origin)).rejects.toMatchObject({status:422});
 await expect(demoHighlightSaveRoutes(new Request(origin+path,{method:'DELETE'}),auth,f.service,origin)).rejects.toMatchObject({status:405});
 await expect(demoHighlightSaveRoutes(request('?generation=1'),auth,null,origin)).rejects.toMatchObject({status:503});
 expect(await demoHighlightSaveRoutes(new Request(origin+'/unrelated'),auth,f.service,origin)).toBeNull();expect(f.received).toEqual([]);
});
test('Highlight Save rejects malformed/oversized JSON and invalid path identities',async()=>{
 const f=fixture();const headers={origin,'content-type':'application/json'};
 await expect(demoHighlightSaveRoutes(new Request(origin+path,{method:'POST',headers,body:'{'}),auth,f.service,origin)).rejects.toMatchObject({status:400});
 await expect(demoHighlightSaveRoutes(request('',{...proposal,padding:'x'.repeat(131072)}),auth,f.service,origin)).rejects.toMatchObject({status:413});
 for(const [target,status] of [[path.replace(id,'invalid'),404],[path.replace(uuid,'invalid'),422]] as const)await expect(demoHighlightSaveRoutes(new Request(origin+target+'?generation=1'),auth,f.service,origin)).rejects.toMatchObject({status});
 expect(f.received).toEqual([]);
});


test('full before/after Unicode label settings fit the bounded Save request', async () => {
 const f=fixture(),before={...proposal.before,title:'🐙'.repeat(1000),tooltip:'🐙'.repeat(4000)},after={...proposal.after,title:'🐙'.repeat(1000),tooltip:'🐙'.repeat(4000)};
 const response=await demoHighlightSaveRoutes(request('',{...proposal,before,after}),auth,f.service,origin);
 expect(response!.status).toBe(200);
 expect(f.received).toEqual([{...proposal,before,after}]);
});
