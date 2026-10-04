import { describe, expect, test } from 'bun:test';
import type { ContentRecoveryPage, ContentRecoveryQuery } from '@ossie/shared';
import { ApiError } from './api';
import { readContentRecovery, type ContentRecoveryDependencies } from './content-recovery-api';
const scope={organizationId:'01J00000000000000000000001',projectId:'01J00000000000000000000002'};
const query:ContentRecoveryQuery={kind:'document',q:'',sort:'newest',page:7,pageSize:25};
const page=():ContentRecoveryPage=>({...scope,asOf:'2026-10-05T00:00:00.000Z',query:{...query},page:1,total:0,totalAll:0,items:[]});
const signal=()=>new AbortController().signal;
const json=(value:unknown)=>Response.json(value);
const deps=(response:Response):ContentRecoveryDependencies=>({transport:async()=>response});
function deferred<T>(){let resolve!:(value:T)=>void;const promise=new Promise<T>(done=>{resolve=done;});return {promise,resolve};}
async function failure(pending:Promise<unknown>){try{await pending;throw Error('Expected rejection');}catch(error){expect(error).toBeInstanceOf(ApiError);return error as ApiError;}}

describe('bounded private Content recovery read',()=>{
 test('a full legal page fits the bound even when raw titles require JSON escaping',async()=>{
  const fullQuery:ContentRecoveryQuery={...query,pageSize:100};
  const value:ContentRecoveryPage={...page(),query:fullQuery,total:100,totalAll:100,
   items:Array.from({length:100},(_,index)=>({canRestore:true,content:{
    ...scope,id:`01K${scope.projectId.slice(3,23)}${String(100-index).padStart(3,'0')}`,kind:'document',
    title:'a'+'\u0001'.repeat(254),generation:1,revision:1,lifecycleRevision:2,
    deletedAt:'2026-10-05T00:00:00.000Z',recoveryDeadline:'2026-11-04T00:00:00.000Z',
   }}))};
  expect(new TextEncoder().encode(JSON.stringify(value)).byteLength).toBeGreaterThan(128*1024);
  expect((await readContentRecovery(scope,fullQuery,signal(),deps(json(value)))).items).toHaveLength(100);
 });
 test('GET preserves literal query and accepts separately corrected effective page',async()=>{
  const q={...query,q:'紫 %_ &+'};const value={...page(),query:q};let path='';let options:RequestInit|undefined;
  const result=await readContentRecovery(scope,q,signal(),{transport:async(input,init)=>{path=String(input);options=init;return json(value);}});
  expect(path).toBe(`/api/projects/${scope.projectId}/deleted-contents?kind=document&q=%E7%B4%AB+%25_+%26%2B&sort=newest&page=7&pageSize=25`);
  expect(options).toMatchObject({method:'GET',credentials:'same-origin',cache:'no-store',redirect:'error'});
  expect(options?.body).toBeUndefined();expect(result.page).toBe(1);expect(result.query.page).toBe(7);
 });
 test('freezes requested identity and query while fetch is pending',async()=>{
  const held=deferred<Response>();const s={...scope},q={...query};const read=readContentRecovery(s,q,signal(),{transport:()=>held.promise});
  s.projectId='01J00000000000000000000003';q.page=1;held.resolve(json(page()));expect((await read).projectId).toBe(scope.projectId);
 });
 test('rejects foreign scopes, query echoes and malformed receipts',async()=>{
  for(const value of [{...page(),organizationId:'01J00000000000000000000003'},{...page(),projectId:'01J00000000000000000000003'}, ...['page','kind','q','sort','pageSize'].map(field=>({...page(),query:{...query,[field]:({page:1,kind:'demo',q:'other',sort:'name',pageSize:50} as Record<string,unknown>)[field]}})), {...page(),extra:true},{...page(),page:7}]){
   expect((await failure(readContentRecovery(scope,query,signal(),deps(json(value))))).status).toBe(0);
  }
 });
 test('invalid query or scope never fetches',async()=>{
  let calls=0;const dependency={transport:async()=>{calls++;return json(page());}};
  expect((await failure(readContentRecovery({...scope,projectId:'../foreign'},query,signal(),dependency))).status).toBe(422);
  expect((await failure(readContentRecovery(scope,{...query,page:0},signal(),dependency))).status).toBe(422);expect(calls).toBe(0);
 });
 test('denial status settles without reading a stalled error body',async()=>{
  for(const status of [401,403,404,410]){
   let pulls=0,cancelled=false;
   const body=new ReadableStream<Uint8Array>({pull(){pulls++;return new Promise(()=>{});},cancel(){cancelled=true;}},{highWaterMark:0});
   const error=await failure(readContentRecovery(scope,query,signal(),deps(new Response(body,{status}))));
   expect(error.status).toBe(status);expect(pulls).toBe(0);expect(cancelled).toBe(true);
  }
 });
 test('whole deadline settles an ignored fetch and cancels its late body',async()=>{
  let expire!:()=>void,stopped=false,cancelled=false;const held=deferred<Response>();
  const read=readContentRecovery(scope,query,signal(),{transport:()=>held.promise,deadline:callback=>{expire=callback;return()=>{stopped=true;};}});
  expire();const error=await failure(read);expect(error.status).toBe(0);expect(error.message).toContain('timed out');expect(stopped).toBe(true);
  held.resolve(new Response(new ReadableStream({cancel(){cancelled=true;}}),{headers:{'Content-Type':'application/json'}}));await Promise.resolve();expect(cancelled).toBe(true);
 });
 test('deadline covers a stalled streamed body and ignores late completion',async()=>{
  let expire!:()=>void;let pulled!:()=>void;const started=new Promise<void>(resolve=>{pulled=resolve;});
  const body=new ReadableStream<Uint8Array>({pull(){pulled();return new Promise(()=>{});}});
  const read=readContentRecovery(scope,query,signal(),{transport:async()=>new Response(body,{headers:{'Content-Type':'application/json'}}),deadline:callback=>{expire=callback;return()=>{};}});
  await started;expire();expect((await failure(read)).message).toContain('timed out');
 });
 test('caller abort differs from failure and settles ignored transport',async()=>{
  const abort=new AbortController();const read=readContentRecovery(scope,query,abort.signal,{transport:()=>new Promise(()=>{})});abort.abort();
  expect((await failure(read)).status).toBe(408);
  const closed=new AbortController();closed.abort();let calls=0;
  expect((await failure(readContentRecovery(scope,query,closed.signal,{transport:async()=>{calls++;return json(page());}}))).status).toBe(408);expect(calls).toBe(0);
 });
 test('fatal UTF8, malformed JSON, wrong MIME and oversize streams fail closed',async()=>{
  const responses=[new Response(new Uint8Array([0xff]),{headers:{'Content-Type':'application/json'}}),new Response('{',{headers:{'Content-Type':'application/json'}}),new Response('{}'),Response.json(page(),{headers:{'Content-Length':'262145'}}),new Response(' '.repeat(256*1024)+JSON.stringify(page()),{headers:{'Content-Type':'application/json'}})];
  for(const response of responses)expect((await failure(readContentRecovery(scope,query,signal(),deps(response)))).status).toBe(0);
 });
 test('valid UTF8 split across chunks is decoded and nested receipt is owned',async()=>{
  const value:ContentRecoveryPage={...page(),query:{...query,page:1},total:1,totalAll:1,items:[{content:{id:'01J00000000000000000000003',...scope,kind:'document',title:'紫',generation:1,revision:1,lifecycleRevision:2,deletedAt:'2026-10-04T00:00:00.000Z',recoveryDeadline:'2026-11-03T00:00:00.000Z'},canRestore:true}]};
  const bytes=new TextEncoder().encode(JSON.stringify(value));const offset=bytes.indexOf(0xe7)+1;
  const body=new ReadableStream<Uint8Array>({start(controller){controller.enqueue(bytes.slice(0,offset));controller.enqueue(bytes.slice(offset));controller.close();}});
  const result=await readContentRecovery(scope,value.query,signal(),deps(new Response(body,{headers:{'Content-Type':'application/json'}})));
  expect(result.items[0]?.content.title).toBe('紫');value.items[0]!.content.title='changed';expect(result.items[0]?.content.title).toBe('紫');
 });
});
