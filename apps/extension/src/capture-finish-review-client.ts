import {validateCaptureDestination,validateCaptureFinishDestinationReview,
 type CaptureFinishDestinationReview,type CaptureFinishReviewScope} from '@ossie/shared';
import type {CaptureSnapshot} from './capture-ui-types';
import {connectionStatus,type ConnectionState} from './extension-types';
import {normalizeInstanceOrigin} from './instance-origin';
import {request} from './runtime-client';
export type CaptureFinishReviewRead=(action:string,args:Record<string,unknown>)=>Promise<unknown>;
export type CaptureFinishReviewDeadline=(expire:()=>void)=>()=>void;
export type CaptureFinishReviewView={status:'unavailable'|'idle'|'loading'|'ready'|'denied'|'expired'|'stale'|'error';
 review:CaptureFinishDestinationReview|null;error:string};
const empty=(available:boolean):CaptureFinishReviewView=>({status:available?'idle':'unavailable',review:null,error:''});
const id=(value:unknown)=>typeof value==='string'&&/^[0-7][0-9A-HJKMNP-TV-Z]{25}$/.test(value);
const deadline:CaptureFinishReviewDeadline=expire=>{const timer=setTimeout(expire,20_000);return()=>clearTimeout(timer);};
function context(connection:ConnectionState,capture:CaptureSnapshot|null){
 // Current selected Organization/Project are not authority for an original capture.
 const key=JSON.stringify([connection.instance,connection.user?.id,connection.sessionExpiresAt,
  connection.pendingSignIn,connection.exchangeUnknown,connection.signoutUnknown,capture]);
 const expires=Date.parse(connection.sessionExpiresAt??'');
 let scope:CaptureFinishReviewScope|null=null;
 try{
  const original=capture?.scope,session=capture?.session;
  const destination=original?.destination&&validateCaptureDestination(original.destination);
  if(original&&session&&destination?.type==='existing'&&destination.kind===original.kind
   &&[original.instanceId,original.actorId,original.organizationId,original.projectId,session.id].every(id)
   &&normalizeInstanceOrigin(original.origin).origin===original.origin
   &&connection.instance?.id===original.instanceId&&connection.instance.origin===original.origin
   &&connection.instance.protocolMajor===1&&connection.instance.capture&&connection.user?.id===original.actorId
   &&expires>Date.now()&&!connection.pendingSignIn&&!connection.exchangeUnknown&&!connection.signoutUnknown
   &&['paused','interrupted','reviewing'].includes(capture.status)&&['active','paused'].includes(session.state)
   &&Number.isSafeInteger(session.revision)&&session.revision>=1&&session.revision<=1_000_000_000
   &&Number.isSafeInteger(session.confirmedCount)&&session.confirmedCount>=1&&session.confirmedCount<=200
   &&session.contentId===null&&!capture.pending&&!capture.finishUnknown&&!capture.saved){
   scope={captureSessionId:session.id,projectId:original.projectId,destination};
  }
 }catch{/* Invalid original facts never become another destination. */}
 return {key,scope,expires,revision:capture?.session?.revision,count:capture?.session?.confirmedCount};
}
async function interrupted(pending:Promise<unknown>,signal:AbortSignal){
 let reject!:()=>void;
 const cancelled=new Promise<never>((_resolve,fail)=>{reject=()=>fail(new Error('Retired Finish review'));});
 signal.addEventListener('abort',reject,{once:true});if(signal.aborted)reject();
 try{return await Promise.race([pending,cancelled]);}finally{signal.removeEventListener('abort',reject);}
}
/** Ephemeral checked details only: no Start/Finish authority or durable destination replacement. */
export class CaptureFinishReviewClient{
 private scope:ReturnType<typeof context>;
 private state:CaptureFinishReviewView;
 private active=true;
 private sequence=0;
 private abort:AbortController|null=null;
 constructor(connection:ConnectionState,capture:CaptureSnapshot|null,private changed:()=>void,
  private accessLost:()=>void=()=>{},private read:CaptureFinishReviewRead=request,
  private startDeadline:CaptureFinishReviewDeadline=deadline){
  this.scope=context(structuredClone(connection),structuredClone(capture));this.state=empty(!!this.scope.scope);
 }
 private usable(){return this.active&&!!this.scope.scope&&this.scope.expires>Date.now();}
 get view():CaptureFinishReviewView{return this.usable()?structuredClone(this.state):empty(false);}
 private retire(){this.sequence++;this.abort?.abort();this.abort=null;}
 setContext(connection:ConnectionState,capture:CaptureSnapshot|null){
  if(!this.active)return;
  const next=context(structuredClone(connection),structuredClone(capture));
  if(next.key===this.scope.key&&!!next.scope===!!this.scope.scope)return;
  this.retire();this.scope=next;this.state=empty(!!next.scope);this.changed();
 }
 async check():Promise<void>{
  if(!this.active)return;
  this.retire();
  if(!this.usable()){this.state=empty(false);this.changed();return;}
  const owned=this.scope,sequence=this.sequence,abort=new AbortController();this.abort=abort;
  const current=()=>this.active&&sequence===this.sequence;
  this.state={status:'loading',review:null,error:''};let lost=false;
  const cancelDeadline=this.startDeadline(()=>{if(current())abort.abort();});
  try{
   this.changed();if(!current())return;
   if(abort.signal.aborted||!this.usable())throw new Error('Interrupted Finish review');
   const raw=await interrupted(this.read('captureFinishDestinationReview',{}),abort.signal);
   if(!current())return;
   if(abort.signal.aborted||!this.usable())throw new Error('Interrupted Finish review');
   const review=validateCaptureFinishDestinationReview(raw,owned.scope!);
   if(!review||review.captureRevision!==owned.revision||review.confirmedCount!==owned.count)throw new Error('Unconfirmed Finish review');
   this.state={status:'ready',review,error:''};
  }catch(error){
   if(!current())return;
   const status=connectionStatus(error);
   if([401,403,404].includes(status??0)){
    this.state={status:'denied',review:null,error:'Access to the original capture destination is unavailable. Check the original connection.'};lost=true;
   }else if(status===410){
    this.state={status:'expired',review:null,error:'The original capture is no longer available. Check its recovery item.'};lost=true;
   }else if(status===409)this.state={status:'stale',review:null,error:'The original capture or destination changed. Check capture recovery and review the position again.'};
   else this.state={status:'error',review:null,error:'The original destination details could not be confirmed. Try again.'};
  }finally{
   cancelDeadline();
   if(current()){
    this.abort=null;if(!this.usable())this.state=empty(false);this.changed();
    if(lost&&current()&&this.usable())this.accessLost();
   }
  }
 }
 dispose(){this.retire();this.active=false;this.state=empty(false);}
}
