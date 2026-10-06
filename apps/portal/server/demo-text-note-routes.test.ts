import {expect,test} from 'bun:test';
import {demoTextNoteRoutes,type DemoTextNoteService} from './demo-text-note-routes';
import {buildBlankDraft,type DemoTextNoteOperation} from '@ossie/shared';
import type {Session} from './core';
const origin='http://127.0.0.1:3000',id='01K6M000000000000000000001',uuid='abcdef01-2345-0000-0000-123456789abc';
const auth:Session={id:'01K6M000000000000000000003',user_id:'01K6M000000000000000000004',name:'Member',email:'member@example.test',active_organization_id:null};
const path=`/api/contents/${id}/demo-text-note-operations/${uuid}`;
const proposal={generation:1,action:'create',noteId:null,note:{title:'Continue',rect:{x:.2,y:.3,width:.3,height:.1}},placement:{screenId:'01K6M000000000000000000002',previousOverlayId:null,nextOverlayId:null},expectedRevision:2,sourceOperationId:null,expectedOperationId:null};
const blank=buildBlankDraft('demo','Synthetic route state','');
const envelope={content:{id,projectId:proposal.placement.screenId,kind:'demo' as const,title:'Synthetic route state',revision:2,generation:1},draft:blank.canonical,stateBase64:Buffer.from(blank.state).toString('base64')};
if(envelope.draft.kind!=='demo')throw Error('Demo fixture required');
const demoEnvelope={...envelope,draft:envelope.draft};
const receipt:DemoTextNoteOperation={operationId:uuid,action:'create',noteId:'01K6M000000000000000000005',placement:proposal.placement,noteDigest:'a'.repeat(64),sourceOperationId:null,generation:1,revision:2};
function fixture(){
 const calls:string[]=[],received:unknown[]=[];
 const service:DemoTextNoteService={async moveRequest<T>(actor:Session,scope:string,work:()=>Promise<T>){expect(actor).toBe(auth);calls.push(`gate:${scope}`);try{return await work();}finally{calls.push('released');}},
 async readDemoTextNoteOperation(actor:Session,scope:string,generation:number,operation:string){expect(actor).toBe(auth);calls.push(`read:${scope}:${generation}:${operation}`);return {operation:null,...demoEnvelope};},
 async changeDemoTextNoteOperation(actor:Session,scope:string,operation:string,p:unknown){expect(actor).toBe(auth);calls.push(`write:${scope}:${operation}`);received.push(p);return {operation:receipt,...demoEnvelope,recovered:false,update:null};}};
 return {calls,received,service};
}
function request(suffix='',body?:unknown,headers:Record<string,string>={}){return new Request(origin+path+suffix,{method:body===undefined?'GET':'POST',headers:{...(body===undefined?{}:{origin,'content-type':'application/json'}),...headers},...(body===undefined?{}:{body:JSON.stringify(body)})});}
// Injected-service tests prove route admission/grammar/dispatch, not SQL authorization.
test('exact Text note GET recovery and POST creation dispatch inside admission and disable caching',async()=>{
 const f=fixture(),read=await demoTextNoteRoutes(request('?generation=1'),auth,f.service,origin);
 expect(read).toBeInstanceOf(Response);expect(read!.headers.get('cache-control')).toBe('no-store');expect(await read!.json()).toEqual({operation:null,...demoEnvelope});
 const write=await demoTextNoteRoutes(request('',{...proposal,note:{...proposal.note,title:' Continue '}}),auth,f.service,origin);
 expect(await write!.json()).toEqual({operation:receipt,...demoEnvelope,recovered:false,update:null});expect(f.received).toEqual([proposal]);
 expect(f.calls).toEqual([`gate:${id}`,`read:${id}:1:${uuid}`,'released',`gate:${id}`,`write:${id}:${uuid}`,'released']);
});
test('Text note route enforces auth, exact generation and portal origin before dispatch',async()=>{
 const f=fixture();
 await expect(demoTextNoteRoutes(request('?generation=1'),null,f.service,origin)).rejects.toMatchObject({status:401});
 for(const query of ['','?generation=1&generation=1','?generation=01','?generation=1&extra=1'])await expect(demoTextNoteRoutes(request(query),auth,f.service,origin)).rejects.toMatchObject({status:422});
 await expect(demoTextNoteRoutes(request('',proposal,{origin:'https://foreign.example.test'}),auth,f.service,origin)).rejects.toMatchObject({status:403});
 expect(f.received).toEqual([]);
});
test('malformed Text note fields, query POST, unsupported method and missing service never write',async()=>{
 const f=fixture();
 for(const body of [{...proposal,guideId:null},{...proposal,note:{...proposal.note,point:{x:.2,y:.3}}},{...proposal,placement:{screenId:proposal.placement.screenId,previousGuideId:null,nextGuideId:null}}])await expect(demoTextNoteRoutes(request('',body),auth,f.service,origin)).rejects.toMatchObject({status:422});
 await expect(demoTextNoteRoutes(request('?generation=1',proposal),auth,f.service,origin)).rejects.toMatchObject({status:422});
 await expect(demoTextNoteRoutes(new Request(origin+path,{method:'DELETE'}),auth,f.service,origin)).rejects.toMatchObject({status:405});
 await expect(demoTextNoteRoutes(request('?generation=1'),auth,null,origin)).rejects.toMatchObject({status:503});
 expect(f.received).toEqual([]);expect(await demoTextNoteRoutes(new Request(origin+'/unrelated'),auth,f.service,origin)).toBeNull();
});

test('Text note JSON body limits and malformed identities reject without command dispatch',async()=>{
 const f=fixture();
 const malformed=new Request(origin+path,{method:'POST',headers:{origin,'content-type':'application/json'},body:'{'});
 await expect(demoTextNoteRoutes(malformed,auth,f.service,origin)).rejects.toMatchObject({status:400});
 const oversized=new Request(origin+path,{method:'POST',headers:{origin,'content-type':'application/json'},body:JSON.stringify({...proposal,padding:'x'.repeat(65536)})});
 await expect(demoTextNoteRoutes(oversized,auth,f.service,origin)).rejects.toMatchObject({status:413});
 for(const [target,status] of [[path.replace(id,'invalid'),404],[path.replace(uuid,'invalid'),422]] as const)await expect(demoTextNoteRoutes(new Request(origin+target+'?generation=1'),auth,f.service,origin)).rejects.toMatchObject({status});
 expect(f.received).toEqual([]);
});

test('maximum valid Unicode Text note labels fit the bounded request before semantic dispatch', async () => {
 const f=fixture(),note={...proposal.note,title:'🐙'.repeat(1000)};
 const response=await demoTextNoteRoutes(request('',{...proposal,note}),auth,f.service,origin);
 expect(response!.status).toBe(200);
 expect(f.received).toEqual([{...proposal,note}]);
});

test('refused request admission leaves private JSON unread and never dispatches a Note command', async () => {
 const f=fixture(),pending=request('',proposal);
 f.service.moveRequest=async()=>{throw Object.assign(new Error('Admission refused'),{status:403});};
 await expect(demoTextNoteRoutes(pending,auth,f.service,origin)).rejects.toMatchObject({status:403});
 expect(pending.bodyUsed).toBe(false);
 expect(f.received).toEqual([]);
 expect(f.calls).toEqual([]);
});
