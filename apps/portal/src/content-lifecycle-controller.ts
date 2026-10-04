import {
  validateContentLifecycleReview, validateContentLifecycleResult, validateContentDeleteProposal, validateContentRestoreProposal,
  type ContentLifecycleKind, type ContentLifecycleReview, type ContentLifecycleReceipt,
  type ContentDeleteProposal, type ContentRestoreProposal,
} from '@ossie/shared';
import { ApiError } from './api';
export type ContentLifecycleScope={contentId:string;organizationId:string;projectId:string;kind:ContentLifecycleKind};
export type ContentLifecycleContext={actorId():string|null;canRead():boolean;canManage():boolean;online():boolean};
export type ContentLifecycleTransport=(input:Parameters<typeof fetch>[0],init?:Parameters<typeof fetch>[1])=>ReturnType<typeof fetch>;
export type ContentLifecycleDeadline=(expire:()=>void)=>()=>void;
type Action='delete'|'restore';
type Proposal=ContentDeleteProposal|ContentRestoreProposal;
export type ContentLifecycleView={
  review:ContentLifecycleReview|null;reviewed:ContentLifecycleReview|null;operation:ContentLifecycleReceipt|null;
  proposal:Proposal|null;action:Action|null;operationId:string|null;confirmationTitle:string;
  phase:'idle'|'loading'|'review'|'pending'|'unknown'|'checking'|'confirmed'|'failed';
  error:string;accessDenied:boolean;reviewRequired:boolean;verified:boolean;
};
type Attempt={actorId:string;operationId:string;action:Action;proposal:Proposal;reviewed:ContentLifecycleReview};
export const initialContentLifecycleView=():ContentLifecycleView=>({review:null,reviewed:null,operation:null,proposal:null,action:null,operationId:null,confirmationTitle:'',phase:'idle',error:'',accessDenied:false,reviewRequired:true,verified:false});
const deadline:ContentLifecycleDeadline=expire=>{const timer=setTimeout(expire,30000);return()=>clearTimeout(timer);};
const id=/^[0-7][0-9A-HJKMNP-TV-Z]{25}$/;
async function abortable<T>(pending:Promise<T>,signal:AbortSignal):Promise<T>{
  if(signal.aborted)throw new Error('Lifecycle request closed.');
  let abort!:()=>void;
  const cancelled=new Promise<never>((_,reject)=>{abort=()=>reject(new Error('Lifecycle request interrupted.'));signal.addEventListener('abort',abort,{once:true});});
  try{return await Promise.race([pending,cancelled]);}finally{signal.removeEventListener('abort',abort);}
}
/** Fixed management scope, one frozen write identity, and explicit GET-only recovery. */
export class ContentLifecycleController{
  view:ContentLifecycleView=initialContentLifecycleView();
  private disposed=false;private sequence=0;private abort:AbortController|null=null;private attempt:Attempt|null=null;
  private actorId:string|null;
  constructor(private scope:ContentLifecycleScope,private context:ContentLifecycleContext,private changed:()=>void,
    private accessLost:()=>void=()=>{},private transport:ContentLifecycleTransport=(input,init)=>globalThis.fetch(input,init),private clock:ContentLifecycleDeadline=deadline){
    if(!id.test(scope.contentId)||!id.test(scope.projectId)||!id.test(scope.organizationId)||!['document','demo'].includes(scope.kind))throw Error('Invalid Content lifecycle scope.');
    this.scope={...scope};this.actorId=context.actorId();
  }
  private publish(patch:Partial<ContentLifecycleView>){if(!this.disposed){this.view={...this.view,...patch};this.changed();}}
  private clear(){
    if(this.disposed||this.view.accessDenied)return;
    this.sequence++;this.abort?.abort();this.abort=null;this.attempt=null;
    this.publish({...initialContentLifecycleView(),phase:'failed',accessDenied:true,error:'This Content lifecycle review is unavailable.'});
    if(!this.disposed)this.accessLost();
  }
  private readable(){
    if(this.disposed||this.view.accessDenied)return false;
    if(!this.actorId||!id.test(this.actorId)||this.context.actorId()!==this.actorId||!this.context.canRead()||!this.context.canManage()){this.clear();return false;}
    return true;
  }
  private current(sequence:number){return sequence===this.sequence&&this.readable();}
  private matches(review:ContentLifecycleReview){const c=review.content;return c.id===this.scope.contentId&&c.projectId===this.scope.projectId&&c.organizationId===this.scope.organizationId&&c.kind===this.scope.kind;}
  private async receive(path:string,body:unknown,abort:AbortController):Promise<unknown>{
    let settled=false;const stop=this.clock(()=>{if(!settled)abort.abort();});
    let reader:ReadableStreamDefaultReader<Uint8Array>|undefined;
    try{
      if(abort.signal.aborted)throw Error('Lifecycle request interrupted.');
      const pending=this.transport(path,{method:body===undefined?'GET':'POST',credentials:'same-origin',cache:'no-store',redirect:'error',signal:abort.signal,
        ...(body===undefined?{}:{headers:{'Content-Type':'application/json'},body:JSON.stringify(body)})});
      pending.then(response=>{if(abort.signal.aborted)void response.body?.cancel().catch(()=>{});},()=>{});
      const response=await abortable(pending,abort.signal);
      // Authority/status headers survive stalled or malformed error bodies.
      if(!response.ok){void response.body?.cancel().catch(()=>{});throw new ApiError('The Content lifecycle request failed.',response.status);}
      reader=response.body?.getReader();
      const length=response.headers.get('Content-Length');
      if(response.redirected||response.headers.get('Content-Type')?.split(';')[0]?.trim().toLowerCase()!=='application/json'
        ||!reader||(length!==null&&(!/^\d+$/.test(length)||Number(length)>65536)))throw Error('Invalid lifecycle response.');
      const chunks:Uint8Array[]=[];let size=0;
      for(;;){const {done,value}=await abortable(reader.read(),abort.signal);if(done)break;size+=value.byteLength;if(size>65536)throw Error('Lifecycle response too large.');chunks.push(value);}
      const bytes=new Uint8Array(size);let offset=0;for(const chunk of chunks){bytes.set(chunk,offset);offset+=chunk.byteLength;}
      return JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(bytes));
    }catch(error){void reader?.cancel().catch(()=>{});throw error;}
    finally{settled=true;stop();reader?.releaseLock();}
  }
  async load():Promise<void>{
    if(!this.readable()||this.attempt||this.view.phase==='loading')return;
    if(!this.context.online()){this.publish({review:null,verified:false,reviewRequired:true,phase:'failed',error:'Reconnect to review this Content.'});return;}
    const sequence=++this.sequence,abort=new AbortController();this.abort=abort;
    this.publish({review:null,verified:false,reviewRequired:true,phase:'loading',error:''});
    try{
      if(!this.current(sequence))return;
      const review=validateContentLifecycleReview(await this.receive(`/api/contents/${this.scope.contentId}/lifecycle?kind=${this.scope.kind}`,undefined,abort));
      if(!this.current(sequence))return;
      if(!review||!this.matches(review))throw Error('Unconfirmed lifecycle scope.');
      this.publish({review,phase:'review',verified:true,reviewRequired:false,error:''});
    }catch(error){if(!this.current(sequence))return;if(error instanceof ApiError&&[401,403,404,410].includes(error.status))this.clear();
      else this.publish({review:null,phase:'failed',verified:false,reviewRequired:true,error:'This Content lifecycle review could not be confirmed. Retry the review.'});}
    finally{if(this.abort===abort)this.abort=null;}
  }
  review():Promise<void>{return this.load();}
  stageTitle(value:string):void{
    if(!this.readable()||this.attempt||typeof value!=='string')return;
    this.publish({confirmationTitle:value,operation:null,error:''});
  }
  delete():Promise<ContentLifecycleReceipt|null>{return this.change('delete');}
  restore():Promise<ContentLifecycleReceipt|null>{return this.change('restore');}
  private async change(action:Action):Promise<ContentLifecycleReceipt|null>{
    if(!this.readable()||this.attempt||this.view.phase==='loading')return null;
    const review=this.view.review;
    if(!this.context.online()||!review||!this.view.verified||this.view.reviewRequired){this.publish({error:'Load and review current Content before confirming.'});return null;}
    if(action==='delete'?review.content.deletedAt!==null:!review.canRestore){this.publish({error:action==='delete'?'This Content is already deleted.':'This Content cannot be restored within its recovery window.'});return null;}
    if(action==='delete'&&this.view.confirmationTitle!==review.content.title){this.publish({error:'Enter the exact current Content title to confirm Delete.'});return null;}
    const source={kind:this.scope.kind,expectedGeneration:review.content.generation,expectedRevision:review.content.revision,expectedLifecycleRevision:review.content.lifecycleRevision};
    const proposal=action==='delete'?validateContentDeleteProposal({...source,confirmationTitle:this.view.confirmationTitle,dependencies:review.dependencies}):validateContentRestoreProposal(source);
    if(!proposal){this.publish({error:'Review a valid Content lifecycle proposal.'});return null;}
    const attempt:Attempt={actorId:this.actorId!,operationId:crypto.randomUUID(),action,proposal:structuredClone(proposal),reviewed:structuredClone(review)};
    // Reserve/freeze identity before callbacks can re-enter or mutate display data.
    Object.freeze(attempt.reviewed.content);Object.freeze(attempt.reviewed.dependencies);Object.freeze(attempt.reviewed);
    if('dependencies'in attempt.proposal)Object.freeze(attempt.proposal.dependencies);Object.freeze(attempt.proposal);Object.freeze(attempt);
    this.attempt=attempt;this.publish({action,operationId:attempt.operationId,proposal:structuredClone(proposal),reviewed:structuredClone(review),operation:null,phase:'pending',verified:false,error:''});
    return this.resolve(attempt,false);
  }
  async check():Promise<ContentLifecycleReceipt|null>{
    if(!this.readable()||!this.attempt||this.view.phase!=='unknown')return null;
    if(!this.context.online()){this.publish({error:'Reconnect to check this exact Content lifecycle operation.'});return null;}
    const attempt=this.attempt;this.publish({phase:'checking',error:''});return this.resolve(attempt,true);
  }
  private receiptMatches(receipt:ContentLifecycleReceipt,attempt:Attempt){
    const c=receipt.review.content,p=attempt.proposal;
    return receipt.actorId===attempt.actorId&&receipt.operationId===attempt.operationId&&receipt.action===attempt.action&&this.matches(receipt.review)
      &&c.lifecycleRevision===p.expectedLifecycleRevision+1&&c.generation===p.expectedGeneration&&c.revision===p.expectedRevision
      &&Date.parse(receipt.review.asOf)>=Date.parse(attempt.reviewed.asOf)&&c.title===attempt.reviewed.content.title
      &&(attempt.action!=='delete'||('dependencies'in p&&JSON.stringify(receipt.review.dependencies)===JSON.stringify(p.dependencies)));
  }
  private async resolve(attempt:Attempt,checking:boolean):Promise<ContentLifecycleReceipt|null>{
    if(!this.readable()||this.attempt!==attempt||(checking?this.view.phase!=='checking':this.view.phase!=='pending'))return null;
    const sequence=++this.sequence,abort=new AbortController();this.abort=abort;
    try{
      const path=`/api/contents/${this.scope.contentId}/lifecycle-${attempt.action}-operations/${attempt.operationId}`;
      const raw=await this.receive(checking?`${path}?kind=${this.scope.kind}`:path,checking?undefined:attempt.proposal,abort);
      if(!this.current(sequence)||this.attempt!==attempt)return null;
      const result=validateContentLifecycleResult(raw);
      if(!result||!this.matches(result.review)||result.operation&&!this.receiptMatches(result.operation,attempt))throw Error('Unconfirmed lifecycle result.');
      if(!result.operation){
        if(!checking)throw Error('Missing lifecycle outcome.');
        this.attempt=null;this.publish({review:result.review,verified:false,reviewRequired:true,operation:null,operationId:null,phase:'failed',error:'This operation was not applied. Explicitly review current Content before confirming again.'});return null;
      }
      this.attempt=null;this.publish({review:result.review,operation:result.operation,verified:true,reviewRequired:false,phase:'confirmed',error:''});
      return this.current(sequence)?structuredClone(result.operation):null;
    }catch(error){
      if(!this.current(sequence)||this.attempt!==attempt)return null;
      if(error instanceof ApiError&&[401,403,404,410].includes(error.status))this.clear();
      else if(!checking&&error instanceof ApiError&&error.status>0&&error.status<500&&![408].includes(error.status)){
        this.attempt=null;this.publish({review:null,verified:false,reviewRequired:true,operationId:null,phase:'failed',error:error.status===409?'This Content changed. Your proposal is preserved; explicitly review current Content.':'The operation was not applied. Review current Content before confirming again.'});
      }else this.publish({review:null,verified:false,reviewRequired:true,phase:'unknown',error:'The result could not be confirmed. Check this exact operation before another confirmation.'});
      return null;
    }finally{if(this.abort===abort)this.abort=null;}
  }
  cancel():void{
    if(!this.readable())return;
    this.sequence++;this.abort?.abort();this.abort=null;
    if(this.attempt){this.publish({review:null,verified:false,reviewRequired:true,phase:'unknown',error:'The result could not be confirmed. Check this exact operation.'});return;}
    this.publish({review:null,verified:false,reviewRequired:true,phase:'idle',error:''});
  }
  contextChanged():void{
    if(!this.readable())return;
    if(!this.context.online()){this.cancel();if(!this.attempt)this.publish({phase:'failed',error:'Reconnect to review this Content.'});}
  }
  dispose():void{this.disposed=true;this.sequence++;this.abort?.abort();this.abort=null;this.attempt=null;this.view=initialContentLifecycleView();this.changed=()=>{};this.accessLost=()=>{};}
}
