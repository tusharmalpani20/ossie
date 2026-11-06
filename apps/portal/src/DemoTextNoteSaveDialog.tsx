import './demo-cta-dialog.css';
import {useEffect,useRef,useState,type ReactNode} from 'react';
import {validateDemoTextNoteSave,type DemoDraft,type DemoCtaRect,type DemoTextNoteSave} from '@ossie/shared';
import {IconButton} from '@ossie/ui/components/icon-button';
import {RefreshCw, Save, Trash2} from 'lucide-react';
import {DraftEditorInspector} from './DraftEditorInspector';
import type {StructureView} from './draft-structure-controller';
import {textNoteContext} from './demo-text-note-dialog-review';
import {copyTextNoteSaveReview,textNoteSaveReviewKey,type DemoTextNoteSavePreparation,type DemoTextNoteSaveReview} from './demo-text-note-save-dialog-review';
import {ctaRectPercentages,parseCtaRectPercentages} from './demo-cta-save-input';
export type {DemoTextNoteSavePreparation} from './demo-text-note-save-dialog-review';
export function DemoTextNoteSaveDialog({draft,noteId,rect,generation,imageReady,state,stale,connected,onPrepare,onSave,onCheck,onReview,onClose,onDelete,children}:{
 draft:DemoDraft;noteId:string;rect:DemoCtaRect;generation:number;imageReady:boolean;state:StructureView;stale:boolean;connected:boolean;
 onRect:(rect:DemoCtaRect)=>void;onPrepare:(id:string)=>Promise<DemoTextNoteSavePreparation>;
 onSave:(id:string,before:DemoTextNoteSave,after:DemoTextNoteSave,revision:number)=>Promise<void>;
 onCheck:()=>void;onReview:()=>void;onReturnToPosition?:()=>void;onClose:(saved:boolean)=>void;onDelete?:()=>void;children?:ReactNode;
}){
 const identity=useRef({id:noteId,generation,screenId:textNoteContext(draft,noteId).screen?.id}),id=identity.current.id;
 const [review,setReview]=useState<DemoTextNoteSaveReview|null>(null),[numbers,setNumbers]=useState(()=>ctaRectPercentages(rect));
 const [error,setError]=useState(''),[working,setWorking]=useState(false);
 const alive=useRef(true),busy=useRef(false),epoch=useRef(0),baseRect=useRef({...rect});
 const trigger=useRef<HTMLButtonElement|null>(null);
 const current=textNoteContext(draft,id),key=textNoteSaveReviewKey(draft),next={draft,noteId,generation,imageReady,stale,connected,screenId:current.screen?.id,key};
 const latest=useRef(next);
 // Context transitions retire an in-flight review before effects, even if connection/source later returns.
 if(latest.current.noteId!==noteId||latest.current.generation!==generation||latest.current.imageReady!==imageReady||latest.current.stale!==stale||latest.current.connected!==connected||latest.current.screenId!==next.screenId||latest.current.key!==key)epoch.current++;
 latest.current=next;
 const targetChanged=noteId!==id||generation!==identity.current.generation||current.screen?.id!==identity.current.screenId;
 const locked=working||state.pending||state.unknown,changed=!!review&&textNoteSaveReviewKey(review.draft)!==key;

 const parsed=parseCtaRectPercentages(numbers,baseRect.current),after=parsed.rect?validateDemoTextNoteSave({rect:parsed.rect}):null;
 const noChange=!!review&&!!after&&JSON.stringify(review.before)===JSON.stringify(after);
 const needsReview=!review||(changed&&!noChange)||state.conflict||!!state.error||targetChanged;
 async function prepare(){
  if(busy.current||state.pending||state.unknown||stale||!connected||!imageReady||targetChanged||!current.note||!identity.current.screenId)return;
  const started=epoch.current;busy.current=true;setWorking(true);setReview(null);setError('');
  try{
   const result=await onPrepare(id);if(!alive.current)return;const now=latest.current;
   if(started!==epoch.current||now.noteId!==id||now.generation!==identity.current.generation||!now.imageReady||!now.connected||now.stale||now.screenId!==identity.current.screenId)throw Error('The Draft context changed. Review the current Text note position.');
   setReview(copyTextNoteSaveReview(result,now.draft,id,identity.current.screenId,identity.current.generation));onReview();
  }catch(reason){if(alive.current)setError(reason instanceof Error?reason.message:'The Text note position could not be reviewed.');}
  finally{busy.current=false;if(alive.current)setWorking(false);}
 }
 useEffect(()=>{alive.current=true;const mountedEpoch=epoch.current;queueMicrotask(()=>{if(alive.current&&mountedEpoch===epoch.current)void prepare();});return()=>{alive.current=false;epoch.current++;};},[]);
 useEffect(()=>{if((!connected||stale||!imageReady||targetChanged)&&!state.pending&&!state.unknown)setReview(null);},[connected,stale,imageReady,targetChanged,state.pending,state.unknown]);
 useEffect(()=>{
  // Invalid numeric text stays local; only a distinct valid stage proposal replaces it.
  if(JSON.stringify(parseCtaRectPercentages(numbers,baseRect.current).rect)!==JSON.stringify(rect)){baseRect.current={...rect};setNumbers(ctaRectPercentages(rect));}
 },[rect.x,rect.y,rect.width,rect.height]);
 function submit(){
  if(locked||busy.current||stale||!connected||!imageReady||needsReview||!review||!current.note||noChange)return;
  if(!after){setError('Move the Text note inside the screenshot.');return;}
  busy.current=true;setWorking(true);setError('');
  void onSave(id,structuredClone(review.before),structuredClone(after),review.revision).then(()=>{if(alive.current){onClose(true);}})
   .catch(reason=>{if(alive.current){setReview(null);setError(reason instanceof Error?reason.message:'The Text note position could not be saved.');}})
   .finally(()=>{busy.current=false;if(alive.current)setWorking(false);});
 }
 // Native text saves independently. Recheck only when a staged settings change needs saving.
 const disabled=stale||locked||!imageReady||targetChanged||!current.note;
 return <DraftEditorInspector kind="demo" onDemand open suspended={false} showCloseAction={false}
  title={state.unknown?'Save not confirmed':'Text note settings'} trigger={trigger}
  onOpenChange={open=>{if(!open&&!locked&&!busy.current)onClose(false);}}
  footer={<footer className="demo-overlay-settings-footer">
   {onDelete&&<IconButton label="Delete Text note" variant="danger" disabled={disabled||!connected} onClick={onDelete}><Trash2/></IconButton>}
   {state.unknown?<IconButton label="Check Text note status" disabled={state.pending} onClick={onCheck}><RefreshCw/></IconButton>
    :needsReview?<IconButton label={working?'Checking…':'Refresh Text note'} disabled={disabled||!connected} onClick={()=>void prepare()}><RefreshCw/></IconButton>
    :<IconButton label={locked?'Saving…':'Save Text note'} disabled={disabled||!connected||noChange} onClick={submit}><Save/></IconButton>}
  </footer>}>
  <div className="demo-overlay-settings">
   {children??<p>{current.note?.title}</p>}
   {!current.note&&<p className="form-error" role="alert">This Text note is no longer available.</p>}
   {targetChanged&&<p className="form-error" role="alert">The selected Text note changed. Reopen settings.</p>}
   {stale&&<p role="status">Reopen settings from the current draft.</p>}
   {!imageReady&&!state.unknown&&<p role="status">Load the screenshot to continue.</p>}
   {!connected&&!state.unknown&&<p role="status">Reconnect to save. Your changes are kept here.</p>}
   {!locked&&changed&&!noChange&&<p role="status">The Text note changed. Refresh before saving.</p>}
   {state.unknown&&<p role="status">Check whether your changes saved before continuing.</p>}
   {noChange&&!locked&&!changed&&<p className="sr-only" role="status">All changes saved.</p>}
   {(error||state.error)&&<p className="form-error" role="alert">{error||state.error}</p>}
  </div>
 </DraftEditorInspector>;
}
