import type { StepScreenshotCaptureHint } from '@ossie/shared';
import { ApiError } from './api';
import { readStepScreenshotCaptureHint, type StepScreenshotPreparationScope } from './step-screenshot-capture-read';
export type StepScreenshotPreparationView = {pending:boolean;hint:StepScreenshotCaptureHint|null;error:string};
/** Retain the original Step and scope; each explicit refresh owns one abortable read. */
export class StepScreenshotCapturePreparation {
  view: StepScreenshotPreparationView = {pending:false,hint:null,error:''};
  private active=true;
  private sequence=0;
  private abort:AbortController|null=null;
  private checkedIdentity:object|null=null;
  private scope:StepScreenshotPreparationScope;
  constructor(scope:StepScreenshotPreparationScope, private valid:()=>boolean, private identity:()=>object|null,
    private changed:()=>void, private denied:()=>void, private read:typeof readStepScreenshotCaptureHint=readStepScreenshotCaptureHint) {
    this.scope={...scope};
  }
  matchesIdentity() { return this.checkedIdentity===null || this.identity()===this.checkedIdentity; }
  async check() {
    if(!this.active || !this.valid() || this.view.pending)return;
    const identity=this.identity(); if(!identity)return;
    const sequence=++this.sequence, abort=new AbortController();this.abort?.abort();this.abort=abort;this.checkedIdentity=identity;
    const current=()=>this.active && sequence===this.sequence;
    this.view={pending:true,hint:null,error:''};this.changed();
    try {
      const hint=await this.read(this.scope,abort.signal);
      if(!current())return;
      if(!this.valid() || this.identity()!==identity){this.retire();return;}
      this.view={pending:false,hint,error:''};
    }catch(error){
      if(!current())return;
      if(!this.valid() || this.identity()!==identity){this.retire();return;}
      this.view={pending:false,hint:null,error:error instanceof Error?error.message:'The screenshot target could not be checked.'};
      if(error instanceof ApiError && [401,403,404].includes(error.status))this.denied();
    }finally {if(current())this.changed();}
  }
  retire() {
    if(!this.active)return;this.sequence++;this.abort?.abort();this.abort=null;this.checkedIdentity=null;
    this.view={pending:false,hint:null,error:'The Step changed or is not saved. Finish your changes, then refresh its saved target.'};this.changed();
  }
  dispose(){this.active=false;this.sequence++;this.abort?.abort();this.changed=()=>{};this.denied=()=>{};}
}
