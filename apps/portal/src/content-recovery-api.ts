import { validateContentRecoveryPage, validateContentRecoveryQuery, type ContentRecoveryPage, type ContentRecoveryQuery } from '@ossie/shared';
import { ApiError } from './api';

export type ContentRecoveryScope={organizationId:string;projectId:string};
export type ContentRecoveryDependencies={
 transport?:(input:RequestInfo|URL,init?:RequestInit)=>Promise<Response>;
 deadline?:(expire:()=>void)=>()=>void;
};
// A 100-row page must also fit maximally escaped 255-character raw titles.
const maxBytes=256*1024;
const identifier=/^[0-7][0-9A-HJKMNP-TV-Z]{25}$/;
const schedule=(expire:()=>void)=>{const timer=setTimeout(expire,30000);return()=>clearTimeout(timer);};
const interrupted=()=>new ApiError('The recovery read was interrupted.',408);

/** Race every awaited boundary: neither fetch nor a stalled stream must cooperate with cancellation. */
async function wait<T>(pending:Promise<T>,signal:AbortSignal):Promise<T>{
 if(signal.aborted)throw interrupted();
 let abort!:()=>void;
 const cancelled=new Promise<never>((_,reject)=>{abort=()=>reject(interrupted());signal.addEventListener('abort',abort,{once:true});});
 try {const result=await Promise.race([pending,cancelled]);if(signal.aborted)throw interrupted();return result;}
 finally {signal.removeEventListener('abort',abort);}
}

/** A historical collection snapshot, without a grant of Restore authority. */
export async function readContentRecovery(
 scope:ContentRecoveryScope,query:ContentRecoveryQuery,signal:AbortSignal,dependencies:ContentRecoveryDependencies={},
):Promise<ContentRecoveryPage>{
 const frozenScope={...scope},frozenQuery=validateContentRecoveryQuery(query);
 if(!identifier.test(frozenScope.organizationId)||!identifier.test(frozenScope.projectId)||!frozenQuery)throw new ApiError('A valid recovery scope and query are required.',422);
 if(signal.aborted)throw interrupted();
 const abort=new AbortController();let timedOut=false,settled=false;
 const close=()=>abort.abort();signal.addEventListener('abort',close,{once:true});
 const stop=(dependencies.deadline??schedule)(()=>{if(!settled){timedOut=true;abort.abort();}});
 let reader:ReadableStreamDefaultReader<Uint8Array>|undefined;
 try {
  if(abort.signal.aborted)throw interrupted();
  const params=new URLSearchParams({kind:frozenQuery.kind,q:frozenQuery.q,sort:frozenQuery.sort,page:String(frozenQuery.page),pageSize:String(frozenQuery.pageSize)});
  const pending=(dependencies.transport??((input,init)=>globalThis.fetch(input,init)))(`/api/projects/${frozenScope.projectId}/deleted-contents?${params}`,{
   method:'GET',credentials:'same-origin',cache:'no-store',redirect:'error',signal:abort.signal,
  });
  // Observe late transport replies and release their body without publishing private metadata.
  pending.then(response=>{if(abort.signal.aborted)void response.body?.cancel().catch(()=>{});},()=>{});
  const response=await wait(pending,abort.signal);
  if(!response.ok){void response.body?.cancel().catch(()=>{});throw new ApiError('The recovery collection could not be read.',response.status);}
  const length=response.headers.get('Content-Length');
  if(response.redirected||response.headers.get('Content-Type')?.split(';')[0]?.trim().toLowerCase()!=='application/json'
   ||!response.body||(length!==null&&(!/^\d+$/.test(length)||Number(length)>maxBytes))){
   void response.body?.cancel().catch(()=>{});throw new Error('Invalid recovery response.');
  }
  reader=response.body.getReader();const decoder=new TextDecoder('utf-8',{fatal:true});let bytes=0,text='';
  for(;;){
   const {done,value}=await wait(reader.read(),abort.signal);if(done)break;
   bytes+=value.byteLength;if(bytes>maxBytes)throw new Error('Recovery response too large.');
   text+=decoder.decode(value,{stream:true});
  }
  text+=decoder.decode();
  const page=validateContentRecoveryPage(JSON.parse(text));
  if(!page||page.organizationId!==frozenScope.organizationId||page.projectId!==frozenScope.projectId
   ||JSON.stringify(page.query)!==JSON.stringify(frozenQuery))throw new Error('Unconfirmed recovery scope or query.');
  // The shared validator separately verifies the effective page against the requested page and total.
  if(abort.signal.aborted)throw interrupted();
  return page;
 }catch(error){
  void reader?.cancel().catch(()=>{});
  if(signal.aborted)throw interrupted();
  if(timedOut)throw new ApiError('The recovery read timed out. Retry reading the collection.');
  if(error instanceof ApiError)throw error;
  throw new ApiError('The recovery collection could not be confirmed. Retry reading the collection.');
 }finally {settled=true;stop();signal.removeEventListener('abort',close);reader?.releaseLock();}
}
