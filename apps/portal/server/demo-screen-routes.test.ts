import {expect,test} from 'bun:test';
import {buildBlankDraft,createId,DRAFT_MAX_CANONICAL_BYTES,type DemoScreenProposal} from '@ossie/shared';
import {demoScreenRoutes,type DemoScreenService} from './demo-screen-routes';
import type {Session} from './core';

const origin='http://127.0.0.1:3000',id=createId(),operationId='abcdef01-2345-0000-0000-123456789abc';
const auth:Session={id:createId(),user_id:createId(),name:'Member',email:'member@example.test',active_organization_id:null};
const blank=buildBlankDraft('demo','Route fixture','');
if(blank.canonical.kind!=='demo')throw Error('Expected Demo');
const proposal:DemoScreenProposal={generation:1,action:'create',screenId:null,
 screen:{cardKind:'finish',title:'Finish',body:{type:'doc',content:[{type:'paragraph',content:[{type:'text',text:'🐙'.repeat(40_000)}]}]},action:{title:'Finish',accessibleText:'Finish walkthrough',style:'primary',destination:{type:'finish'}}},
 placement:{chapterId:blank.canonical.chapters[0]!.id,previousScreenId:null,nextScreenId:null},expectedRevision:1,sourceOperationId:null,expectedOperationId:null};
function fixture(){
 const received:DemoScreenProposal[]=[],calls:string[]=[];
 const service:DemoScreenService={
  async moveRequest<T>(actor:Session,scope:string,work:()=>Promise<T>){expect(actor).toBe(auth);expect(scope).toBe(id);calls.push('gate');try{return await work();}finally{calls.push('released');}},
  async changeDemoScreenOperation(_auth,_id,_operation,input){received.push(input);return null as never;},
  async readDemoScreenOperation(){return null as never;},
 };
 return {service,received,calls};
}
function request(body:unknown=proposal,extraHeaders:Record<string,string>={}){return new Request(`${origin}/api/contents/${id}/demo-screen-operations/${operationId}`,{method:'POST',headers:{origin,'content-type':'application/json',...extraHeaders},body:JSON.stringify(body)});}
// Real body consumption/proposal admission; the injected service proves dispatch,
// not database authorization or persistence.
test('Screen creation admits a valid rich Unicode card above the old Screenshot request limit',async()=>{
 const f=fixture();expect(new TextEncoder().encode(JSON.stringify(proposal)).byteLength).toBeGreaterThan(16384);
 const response=await demoScreenRoutes(request(),auth,f.service,origin);
 expect(response!.status).toBe(200);expect(response!.headers.get('cache-control')).toBe('no-store');
 expect(f.received).toEqual([proposal]);expect(f.calls).toEqual(['gate','released']);
});
test('Screen creation keeps bounded streamed consumption and rejects invalid card hybrids before dispatch',async()=>{
 const f=fixture();
 await expect(demoScreenRoutes(request({...proposal,padding:'x'.repeat(DRAFT_MAX_CANONICAL_BYTES)}),auth,f.service,origin)).rejects.toMatchObject({status:413});
 await expect(demoScreenRoutes(request({...proposal,screen:{...proposal.screen,assetId:createId()}}),auth,f.service,origin)).rejects.toMatchObject({status:422});
 expect(f.received).toEqual([]);expect(f.calls).toEqual(['gate','released','gate','released']);
});
test('card payloads remain behind authentication and same-origin admission',async()=>{
 const f=fixture();
 await expect(demoScreenRoutes(request(),null,f.service,origin)).rejects.toMatchObject({status:401});
 await expect(demoScreenRoutes(request(proposal,{origin:'https://foreign.example.test'}),auth,f.service,origin)).rejects.toMatchObject({status:403});
 expect(f.calls).toEqual([]);expect(f.received).toEqual([]);
});
