import {expect,test} from 'bun:test';
import {demoHighlightRoutes,type DemoHighlightService} from './demo-highlight-routes';
import {buildBlankDraft,type DemoHighlightOperation} from '@ossie/shared';
import type {Session} from './core';
const origin='http://127.0.0.1:3000',id='01K6M000000000000000000001',uuid='abcdef01-2345-0000-0000-123456789abc';
const auth:Session={id:'01K6M000000000000000000003',user_id:'01K6M000000000000000000004',name:'Member',email:'member@example.test',active_organization_id:null};
const path=`/api/contents/${id}/demo-highlight-operations/${uuid}`;
const proposal={generation:1,action:'create',highlightId:null,highlight:{title:'Continue',tooltip:'Explain setup',rect:{x:.2,y:.3,width:.3,height:.1},style:'outline',intensity:'medium',color:'primary'},placement:{screenId:'01K6M000000000000000000002',previousOverlayId:null,nextOverlayId:null},expectedRevision:2,sourceOperationId:null,expectedOperationId:null};
const blank=buildBlankDraft('demo','Synthetic route state','');
const envelope={content:{id,projectId:proposal.placement.screenId,kind:'demo' as const,title:'Synthetic route state',revision:2,generation:1},draft:blank.canonical,stateBase64:Buffer.from(blank.state).toString('base64')};
if(envelope.draft.kind!=='demo')throw Error('Demo fixture required');
const demoEnvelope={...envelope,draft:envelope.draft};
const receipt:DemoHighlightOperation={operationId:uuid,action:'create',highlightId:'01K6M000000000000000000005',placement:proposal.placement,highlightDigest:'a'.repeat(64),sourceOperationId:null,generation:1,revision:2};
function fixture(){
 const calls:string[]=[],received:unknown[]=[];
 const service:DemoHighlightService={async moveRequest<T>(actor:Session,scope:string,work:()=>Promise<T>){expect(actor).toBe(auth);calls.push(`gate:${scope}`);try{return await work();}finally{calls.push('released');}},
 async readDemoHighlightOperation(actor:Session,scope:string,generation:number,operation:string){expect(actor).toBe(auth);calls.push(`read:${scope}:${generation}:${operation}`);return {operation:null,...demoEnvelope};},
 async changeDemoHighlightOperation(actor:Session,scope:string,operation:string,p:unknown){expect(actor).toBe(auth);calls.push(`write:${scope}:${operation}`);received.push(p);return {operation:receipt,...demoEnvelope,recovered:false,update:null};}};
 return {calls,received,service};
}
function request(suffix='',body?:unknown,headers:Record<string,string>={}){return new Request(origin+path+suffix,{method:body===undefined?'GET':'POST',headers:{...(body===undefined?{}:{origin,'content-type':'application/json'}),...headers},...(body===undefined?{}:{body:JSON.stringify(body)})});}
// Injected-service tests prove route admission/grammar/dispatch, not SQL authorization.
test('exact Highlight GET recovery and POST creation dispatch inside admission and disable caching',async()=>{
 const f=fixture(),read=await demoHighlightRoutes(request('?generation=1'),auth,f.service,origin);
 expect(read).toBeInstanceOf(Response);expect(read!.headers.get('cache-control')).toBe('no-store');expect(await read!.json()).toEqual({operation:null,...demoEnvelope});
 const write=await demoHighlightRoutes(request('',{...proposal,highlight:{...proposal.highlight,title:' Continue '}}),auth,f.service,origin);
 expect(await write!.json()).toEqual({operation:receipt,...demoEnvelope,recovered:false,update:null});expect(f.received).toEqual([proposal]);
 expect(f.calls).toEqual([`gate:${id}`,`read:${id}:1:${uuid}`,'released',`gate:${id}`,`write:${id}:${uuid}`,'released']);
});
test('Highlight route enforces auth, exact generation and portal origin before dispatch',async()=>{
 const f=fixture();
 await expect(demoHighlightRoutes(request('?generation=1'),null,f.service,origin)).rejects.toMatchObject({status:401});
 for(const query of ['','?generation=1&generation=1','?generation=01','?generation=1&extra=1'])await expect(demoHighlightRoutes(request(query),auth,f.service,origin)).rejects.toMatchObject({status:422});
 await expect(demoHighlightRoutes(request('',proposal,{origin:'https://foreign.example.test'}),auth,f.service,origin)).rejects.toMatchObject({status:403});
 expect(f.received).toEqual([]);
});
test('malformed Highlight fields, query POST, unsupported method and missing service never write',async()=>{
 const f=fixture();
 for(const body of [{...proposal,guideId:null},{...proposal,highlight:{...proposal.highlight,point:{x:.2,y:.3}}},{...proposal,placement:{screenId:proposal.placement.screenId,previousGuideId:null,nextGuideId:null}}])await expect(demoHighlightRoutes(request('',body),auth,f.service,origin)).rejects.toMatchObject({status:422});
 await expect(demoHighlightRoutes(request('?generation=1',proposal),auth,f.service,origin)).rejects.toMatchObject({status:422});
 await expect(demoHighlightRoutes(new Request(origin+path,{method:'DELETE'}),auth,f.service,origin)).rejects.toMatchObject({status:405});
 await expect(demoHighlightRoutes(request('?generation=1'),auth,null,origin)).rejects.toMatchObject({status:503});
 expect(f.received).toEqual([]);expect(await demoHighlightRoutes(new Request(origin+'/unrelated'),auth,f.service,origin)).toBeNull();
});

test('Highlight JSON body limits and malformed identities reject without command dispatch',async()=>{
 const f=fixture();
 const malformed=new Request(origin+path,{method:'POST',headers:{origin,'content-type':'application/json'},body:'{'});
 await expect(demoHighlightRoutes(malformed,auth,f.service,origin)).rejects.toMatchObject({status:400});
 const oversized=new Request(origin+path,{method:'POST',headers:{origin,'content-type':'application/json'},body:JSON.stringify({...proposal,padding:'x'.repeat(65536)})});
 await expect(demoHighlightRoutes(oversized,auth,f.service,origin)).rejects.toMatchObject({status:413});
 for(const [target,status] of [[path.replace(id,'invalid'),404],[path.replace(uuid,'invalid'),422]] as const)await expect(demoHighlightRoutes(new Request(origin+target+'?generation=1'),auth,f.service,origin)).rejects.toMatchObject({status});
 expect(f.received).toEqual([]);
});

test('maximum valid Unicode Highlight labels fit the bounded request before semantic dispatch', async () => {
 const f=fixture(),highlight={...proposal.highlight,title:'🐙'.repeat(1000),tooltip:'🐙'.repeat(4000)};
 const response=await demoHighlightRoutes(request('',{...proposal,highlight}),auth,f.service,origin);
 expect(response!.status).toBe(200);
 expect(f.received).toEqual([{...proposal,highlight}]);
});
