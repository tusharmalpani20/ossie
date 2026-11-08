import { documentCropProjection, validateDocumentCrop, type DocumentCrop } from '@ossie/shared';
import type { DemoCropFields } from './demo-crop-candidate';
import type { createDraftDemoScreenCropActions, DemoScreenCropScope } from './draft-demo-screen-crop-actions';
type Actions = ReturnType<typeof createDraftDemoScreenCropActions>;
export type DemoCropReview = Awaited<ReturnType<Actions['reviewDemoScreenCrop']>>;
export type DemoCropOwnerView = {
  owner:number; screenId:string; review:DemoCropReview|null; candidate:DocumentCrop|null;
  phase:'review'|'proposal'; fields?:DemoCropFields; loading:boolean; saving:boolean; reviewRequired:boolean; error:string;
};
type Ports = {
  scope:()=>{actor:string;route:string;source:DemoScreenCropScope|null};
  operation:()=>{pending:boolean;unknown:boolean;conflict:boolean};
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
  async open(screenId:string,clear=false):Promise<boolean> {
    this.snapshot();
    if(this.value||this.unresolved())return false;
    return this.read(screenId,clear);
  }
  async reviewCurrent(owner:number,candidate?:DocumentCrop|null,fields?:DemoCropFields):Promise<boolean> {
    const value=this.snapshot();
    if(!value?.review||value.owner!==owner||this.unresolved())return false;
    try {
      const retained=candidate===undefined?value.candidate:candidate===null?null:validateDocumentCrop(candidate);
      if(retained&&!documentCropProjection(value.review.screen,retained))return false;
      return this.read(value.screenId,false,{...value,candidate:retained?{...retained}:null,fields:fields?{...fields}:value.fields});
    } catch {return false;}
  }
  private async read(screenId:string,clear:boolean,previous?:DemoCropOwnerView):Promise<boolean> {
    const binding=this.key();
    if(!binding)return false;
    const sequence=++this.sequence;
    this.binding=binding;
    this.write({owner:sequence,screenId,review:previous?.review??null,candidate:previous?.candidate?{...previous.candidate}:null,phase:'review',fields:previous?.fields?{...previous.fields}:undefined,loading:true,saving:false,reviewRequired:previous?.reviewRequired??false,error:''});
    try {
      const review=await this.ports.review(screenId);
      if(sequence!==this.sequence || binding!==this.key() || JSON.stringify(review.scope)!==JSON.stringify(this.ports.scope().source)) return false;
      const copy=structuredClone(review);
      this.write({owner:sequence,screenId,review:copy,candidate:previous?previous.candidate?{...previous.candidate}:null:clear?null:copy.screen.crop?{...copy.screen.crop}:null,phase:'review',fields:previous?.fields?{...previous.fields}:undefined,loading:false,saving:false,reviewRequired:false,error:''});
      return true;
    } catch(reason) {
      if(sequence===this.sequence && binding===this.key()) this.write({...this.value!,loading:false,error:reason instanceof Error?reason.message:'The Crop source could not be reviewed.'});
      return false;
    } finally {this.snapshot();}
  }
  apply(owner:number,crop:DocumentCrop|null,originalLoaded:boolean):boolean {
    const value=this.snapshot();
    if(!value?.review || value.owner!==owner || value.loading || value.reviewRequired || this.unresolved() || !originalLoaded) return false;
    try {
      const candidate=crop===null?null:validateDocumentCrop(crop);
      if(candidate && !documentCropProjection(value.review.screen,candidate)) return false;
      this.write({...value,candidate:candidate?{...candidate}:null,phase:'proposal',fields:undefined,error:''});
      return true;
    } catch {return false;}
  }
  edit(owner:number):boolean {
    const value=this.snapshot();if(!value?.review||value.owner!==owner||this.unresolved())return false;
    this.write({...value,phase:'review',error:value.reviewRequired?value.error:''});return true;
  }
  discard(owner:number):boolean {
    const value=this.snapshot(), operation=this.ports.operation();
    if(!value || value.owner!==owner || operation.unknown || value.saving || operation.pending&&!value.loading) return false;
    this.retire();return true;
  }
  async save(owner:number,originalLoaded:boolean,removeOverlayIds?:string[]):Promise<string|null> {
    const value=this.snapshot();
    if(!value?.review || value.owner!==owner || value.phase!=='proposal' || value.reviewRequired || this.unresolved() || !originalLoaded) return null;
    const sequence=this.sequence,binding=this.binding;
    this.write({...value,saving:true,error:''});
    try {
      const args=[value.screenId,structuredClone(value.review.screen),value.candidate?{...value.candidate}:null,value.review.revision] as const;
      const id=await (removeOverlayIds?this.ports.save(...args,[...removeOverlayIds]):this.ports.save(...args));
      if(sequence!==this.sequence || binding!==this.key())return null;
      this.retire();return id;
    } catch(reason) {
      // A terminal absence/conflict does not make the old reviewed source fresh.
      // Latch before a later Dismiss can clear the controller's live conflict.
      if(sequence===this.sequence && binding===this.key()) this.write({...value,saving:false,reviewRequired:value.reviewRequired||this.ports.operation().conflict,error:reason instanceof Error?reason.message:'The Crop could not be saved. Check its outcome before retrying.'});
      return null;
    } finally {this.snapshot();}
  }
}
