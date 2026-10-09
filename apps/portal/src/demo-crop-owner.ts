import { documentCropProjection, validateDocumentCrop, type DocumentCrop } from '@ossie/shared';
import type { createDraftDemoScreenCropActions, DemoScreenCropScope } from './draft-demo-screen-crop-actions';
type Actions = ReturnType<typeof createDraftDemoScreenCropActions>;
export type DemoCropReview = Awaited<ReturnType<Actions['reviewDemoScreenCrop']>>;
export type DemoCropOwnerView = {
  owner:number; screenId:string; review:DemoCropReview|null; candidate:DocumentCrop|null;
  phase:'review'|'proposal'; loading:boolean; saving:boolean; error:string;
};
type Ports = {
  scope:()=>{actor:string;route:string;source:DemoScreenCropScope|null};
  operation:()=>{pending:boolean;unknown:boolean};
  review:Actions['reviewDemoScreenCrop']; save:Actions['saveDemoScreenCrop']; changed:()=>void;
};

/** Local review/proposal lifetime only. The existing controller owns semantic receipts and Check. */
export class DemoCropOwner {
  private value:DemoCropOwnerView|null=null;
  private binding='';
  private sequence=0;
  constructor(private ports:Ports) {}
  private key() {
    const scope=this.ports.scope();
    return scope.source ? JSON.stringify(scope) : '';
  }
  snapshot():DemoCropOwnerView|null {
    // Mask a previous actor/route/room synchronously, before effects or asynchronous callbacks.
    if(this.value && this.binding!==this.key()) this.retire(false);
    return this.value;
  }
  private write(value:DemoCropOwnerView|null) {this.value=value;this.ports.changed();}
  private unresolved() {const operation=this.ports.operation();return operation.pending||operation.unknown||!!this.value?.saving;}
  retire(notify=true) {this.sequence++;this.value=null;this.binding='';if(notify)this.ports.changed();}
  async open(screenId:string):Promise<boolean> {
    this.snapshot();
    const binding=this.key();
    if(!binding || this.unresolved() || this.value) return false;
    const sequence=++this.sequence;
    this.binding=binding;
    this.write({owner:sequence,screenId,review:null,candidate:null,phase:'review',loading:true,saving:false,error:''});
    try {
      const review=await this.ports.review(screenId);
      if(sequence!==this.sequence || binding!==this.key() || JSON.stringify(review.scope)!==JSON.stringify(this.ports.scope().source)) return false;
      const copy=structuredClone(review);
      this.write({owner:sequence,screenId,review:copy,candidate:copy.screen.crop?{...copy.screen.crop}:null,phase:'review',loading:false,saving:false,error:''});
      return true;
    } catch(reason) {
      if(sequence===this.sequence && binding===this.key()) this.write({...this.value!,loading:false,error:reason instanceof Error?reason.message:'The Crop source could not be reviewed.'});
      return false;
    } finally {this.snapshot();}
  }
  apply(owner:number,crop:DocumentCrop|null,originalLoaded:boolean):boolean {
    const value=this.snapshot();
    if(!value?.review || value.owner!==owner || value.loading || this.unresolved() || !originalLoaded) return false;
    try {
      const candidate=crop===null?null:validateDocumentCrop(crop);
      if(candidate && !documentCropProjection(value.review.screen,candidate)) return false;
      this.write({...value,candidate:candidate?{...candidate}:null,phase:'proposal',error:''});
      return true;
    } catch {return false;}
  }
  edit(owner:number):boolean {
    const value=this.snapshot();if(!value?.review||value.owner!==owner||this.unresolved())return false;
    this.write({...value,phase:'review',error:''});return true;
  }
  discard(owner:number):boolean {
    const value=this.snapshot(), operation=this.ports.operation();
    if(!value || value.owner!==owner || operation.unknown || value.saving || operation.pending&&!value.loading) return false;
    this.retire();return true;
  }
  async save(owner:number,originalLoaded:boolean):Promise<string|null> {
    const value=this.snapshot();
    if(!value?.review || value.owner!==owner || value.phase!=='proposal' || this.unresolved() || !originalLoaded) return null;
    const sequence=this.sequence,binding=this.binding;
    this.write({...value,saving:true,error:''});
    try {
      const id=await this.ports.save(value.screenId,structuredClone(value.review.screen),value.candidate?{...value.candidate}:null,value.review.revision);
      if(sequence!==this.sequence || binding!==this.key())return null;
      this.retire();return id;
    } catch(reason) {
      if(sequence===this.sequence && binding===this.key()) this.write({...value,saving:false,error:reason instanceof Error?reason.message:'The Crop could not be saved. Check its outcome before retrying.'});
      return null;
    } finally {this.snapshot();}
  }
}
