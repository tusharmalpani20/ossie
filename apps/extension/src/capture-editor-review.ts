import { isProjectRole } from "@ossie/shared";
import {validateAnyCaptureEditorHint,validateCaptureDestinationReview,type AnyCaptureEditorHint,type CaptureDestinationReview} from '@ossie/shared';
import { request } from './runtime-client';
import { connectionStatus } from './extension-types';
import type { ConnectionState } from './extension-types';
import { normalizeInstanceOrigin } from './instance-origin';
export type CheckedEditorCapture={hint:AnyCaptureEditorHint;review:CaptureDestinationReview};
export type CaptureEditorReviewView={loading:boolean;error:string;checked:CheckedEditorCapture|null};
const schedule=(expire:()=>void)=>{const timer=setTimeout(expire,20000);return()=>clearTimeout(timer);};
const invalid=()=>new Error('The editor position could not be confirmed. Check it again from the original editor.');

/** Fresh review supplies a destination only; the existing separate Start owns recording. */
export class CaptureEditorReviewClient {
 private state:CaptureEditorReviewView={loading:false,error:'',checked:null};
 private active=true;
 private cancel:(()=>void)|null=null;
 private connection:ConnectionState;
 constructor(connection:ConnectionState,private changed:()=>void,private transport:(action:string)=>Promise<unknown>=request,
  private deadline:(expire:()=>void)=>()=>void=schedule,private authorityLost:()=>void=()=>{},private kind:'document'|'demo'='document'){this.connection=structuredClone(connection);}
 private usable(){
  const c=this.connection,id=/^[0-7][0-9A-HJKMNP-TV-Z]{25}$/;
  try{return this.active&&!!c.instance&&c.instance.capture&&c.instance.protocolMajor===1&&!!c.user&&!!c.organization&&!!c.project
   &&[c.instance.id,c.user.id,c.organization.id,c.project.id].every(value=>id.test(value))
   &&c.project.organizationId===c.organization.id&&['admin','member'].includes(c.organization.role)&&isProjectRole(c.project.role)
   &&normalizeInstanceOrigin(c.instance.origin).origin===c.instance.origin&&Date.parse(c.sessionExpiresAt??'')>Date.now()
   &&!c.pendingSignIn&&!c.exchangeUnknown&&!c.signoutUnknown;}catch{return false;}
 }
 get view():CaptureEditorReviewView{return this.usable()?structuredClone(this.state):{loading:false,error:'',checked:null};}
 async read(action:'captureEditorPrepare'|'captureEditorReview'|'captureEditorClear'):Promise<void>{
  if(!this.usable()||this.state.loading)return;
  this.state={loading:true,error:'',checked:null};this.changed();
  let stop=()=>{};
  const interrupted=new Promise<never>((_,reject)=>{this.cancel=()=>reject(invalid());stop=this.deadline(this.cancel);});
  try{
   const raw=await Promise.race([this.transport(action),interrupted]);
   if(!this.usable())return;
   let checked:CheckedEditorCapture|null=null;
   if(raw!==null){
    if(!raw||typeof raw!=='object'||Object.getPrototypeOf(raw)!==Object.prototype
     ||Reflect.ownKeys(raw).length!==2||!['hint','review'].every(key=>Object.hasOwn(Object.getOwnPropertyDescriptor(raw,key)??{},'value')))throw invalid();
    const row=raw as Record<string,unknown>,c=this.connection;
    const hint=validateAnyCaptureEditorHint(row.hint,{origin:c.instance!.origin,projectId:c.project!.id});
    const review=hint&&validateCaptureDestinationReview(row.review,{projectId:c.project!.id,destination:hint.destination});
    if(!hint||hint.destination.kind!==this.kind||!review)throw invalid();checked={hint,review};
   }
   this.state={loading:false,error:'',checked};
  }catch(failure){
   if(this.usable()){this.state={loading:false,error:invalid().message,checked:null};if([401,403,404].includes(connectionStatus(failure)??0))this.authorityLost();}
  }finally{stop();this.cancel=null;if(this.usable())this.changed();}
 }
 dispose(){this.active=false;this.cancel?.();this.cancel=null;this.state={loading:false,error:'',checked:null};}
}
