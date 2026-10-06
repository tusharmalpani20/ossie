import './demo-cta-dialog.css';
import {useEffect,useRef,useState} from 'react';
import {validateDemoTextNoteSave,type DemoDraft,type DemoCtaRect,type DemoTextNoteSave} from '@ossie/shared';
import {Button} from '@ossie/ui/components/button';
import {Field} from '@ossie/ui/components/field';
import {Input} from '@ossie/ui/components/input';
import {Dialog,DialogContent,DialogTitle,DialogDescription} from '@ossie/ui/components/dialog';
import {DocumentBodyRenderer} from './DocumentBodyRenderer';
import type {StructureView} from './draft-structure-controller';
import {textNoteContext} from './demo-text-note-dialog-review';
import {copyTextNoteSaveReview,textNoteSaveReviewKey,type DemoTextNoteSavePreparation,type DemoTextNoteSaveReview} from './demo-text-note-save-dialog-review';
import {ctaRectFields,ctaRectPercentages,parseCtaRectPercentages,type CtaRectField} from './demo-cta-save-input';
export type {DemoTextNoteSavePreparation} from './demo-text-note-save-dialog-review';
export function DemoTextNoteSaveDialog({draft,noteId,rect,generation,imageReady,state,stale,connected,onRect,onPrepare,onSave,onCheck,onReview,onReturnToPosition,onClose}:{
 draft:DemoDraft;noteId:string;rect:DemoCtaRect;generation:number;imageReady:boolean;state:StructureView;stale:boolean;connected:boolean;
 onRect:(rect:DemoCtaRect)=>void;onPrepare:(id:string)=>Promise<DemoTextNoteSavePreparation>;
 onSave:(id:string,before:DemoTextNoteSave,after:DemoTextNoteSave,revision:number)=>Promise<void>;
 onCheck:()=>void;onReview:()=>void;onReturnToPosition?:()=>void;onClose:(saved:boolean)=>void;
}){
 const identity=useRef({id:noteId,generation,screenId:textNoteContext(draft,noteId).screen?.id}),id=identity.current.id;
 const [review,setReview]=useState<DemoTextNoteSaveReview|null>(null),[numbers,setNumbers]=useState(()=>ctaRectPercentages(rect));
 const [errors,setErrors]=useState<Partial<Record<CtaRectField,string>>>({}),[error,setError]=useState(''),[working,setWorking]=useState(false);
 const alive=useRef(true),busy=useRef(false),confirmed=useRef(false),epoch=useRef(0),baseRect=useRef({...rect});
 const heading=useRef<HTMLHeadingElement>(null),trigger=useRef(document.activeElement as HTMLElement|null);
 const current=textNoteContext(draft,id),key=textNoteSaveReviewKey(draft),next={draft,noteId,generation,imageReady,stale,connected,screenId:current.screen?.id,key};
 const latest=useRef(next);
 // Context transitions retire an in-flight review before effects, even if connection/source later returns.
 if(latest.current.noteId!==noteId||latest.current.generation!==generation||latest.current.imageReady!==imageReady||latest.current.stale!==stale||latest.current.connected!==connected||latest.current.screenId!==next.screenId||latest.current.key!==key)epoch.current++;
 latest.current=next;
 const targetChanged=noteId!==id||generation!==identity.current.generation||current.screen?.id!==identity.current.screenId;
 const locked=working||state.pending||state.unknown,changed=!!review&&textNoteSaveReviewKey(review.draft)!==key;
 const needsReview=!review||changed||state.conflict||!!state.error||targetChanged;
 const parsed=parseCtaRectPercentages(numbers,baseRect.current),after=parsed.rect?validateDemoTextNoteSave({rect:parsed.rect}):null;
 const noChange=!!review&&!!after&&JSON.stringify(review.before)===JSON.stringify(after);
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
 useEffect(()=>{alive.current=true;void prepare();return()=>{alive.current=false;epoch.current++;};},[]);
 useEffect(()=>{if((!connected||stale||!imageReady||targetChanged)&&!state.pending&&!state.unknown)setReview(null);},[connected,stale,imageReady,targetChanged,state.pending,state.unknown]);
 useEffect(()=>{if(locked)heading.current?.focus();},[locked]);
 useEffect(()=>{
  // Invalid numeric text stays local; only a distinct valid stage proposal replaces it.
  if(JSON.stringify(parseCtaRectPercentages(numbers,baseRect.current).rect)!==JSON.stringify(rect)){baseRect.current={...rect};setNumbers(ctaRectPercentages(rect));setErrors({});}
 },[rect.x,rect.y,rect.width,rect.height]);
 function number(field:CtaRectField,text:string){if(locked||stale||!imageReady||targetChanged)return;const next={...numbers,[field]:text};setNumbers(next);setErrors(previous=>({...previous,[field]:undefined}));const value=parseCtaRectPercentages(next,baseRect.current);if(value.rect)onRect(value.rect);}
 function submit(){
  if(locked||busy.current||stale||!connected||!imageReady||needsReview||!review||!current.note||noChange)return;
  setErrors(parsed.errors);if(!after){const field=ctaRectFields.find(key=>parsed.errors[key]);if(field)document.getElementById(`demo-text-note-save-${field}`)?.focus();return;}
  busy.current=true;setWorking(true);setError('');
  void onSave(id,structuredClone(review.before),structuredClone(after),review.revision).then(()=>{if(alive.current){confirmed.current=true;onClose(true);}})
   .catch(reason=>{if(alive.current){setReview(null);setError(reason instanceof Error?reason.message:'The Text note position could not be saved.');}})
   .finally(()=>{busy.current=false;if(alive.current)setWorking(false);});
 }
 const preview=locked&&review?review.note:current.note,disabled=stale||locked||!imageReady||targetChanged||!current.note;
 const describe=(value:DemoCtaRect)=>ctaRectFields.map(field=>`${field==='width'?'Width':field==='height'?'Height':field.toUpperCase()} ${ctaRectPercentages(value)[field]}%`).join(' · ');
 return <Dialog open onOpenChange={open=>{if(!open&&!locked&&!busy.current)onClose(false);}}>
  <DialogContent className="demo-guide-insert-dialog demo-cta-dialog" initialFocus={heading} showCloseButton={!locked}
   finalFocus={()=>confirmed.current?false:trigger.current?.isConnected&&trigger.current.getClientRects().length?trigger.current:document.getElementById('demo-selected-heading')}>
   <div className="demo-ordering-heading"><DialogTitle ref={heading} tabIndex={-1}>{state.unknown?'Position Save not confirmed':'Review Text note position'}</DialogTitle><DialogDescription>{preview?.title??'Unavailable Text note'} · Proposed rectangle · Not saved</DialogDescription></div>
   <div className="demo-ordering-review">
    {state.unknown&&<div className="demo-reviewed-gap" role="status"><strong>Check before continuing</strong><p>The outcome is unconfirmed. Position fields and dismissal stay locked. Checking this exact attempt does not send another Save.</p></div>}
    {preview&&<div className="demo-reviewed-gap demo-deletion-snapshot"><strong>Name and rich body · Read-only context</strong><p className="demo-guide-body">{preview.title}</p><div role="region" tabIndex={0} aria-label={`Text note rich body: ${preview.title}`}><DocumentBodyRenderer body={preview.body}/></div></div>}
    <p>Name and rich body autosave separately. This Save changes the rectangle only.</p>
    {Object.values(errors).filter(Boolean).length>1&&<div className="form-error" role="alert"><p>Review the highlighted position fields.</p>{ctaRectFields.filter(field=>errors[field]).map(field=><p key={field}><a href={`#demo-text-note-save-${field}`}>{field.toUpperCase()}: {errors[field]}</a></p>)}</div>}
    <div className="demo-cta-coordinate-fields">{ctaRectFields.map(field=><Field key={field} id={`demo-text-note-save-${field}`} label={`${field==='width'?'Width':field==='height'?'Height':field.toUpperCase()} (%)`} help={field==='width'||field==='height'?'Greater than 0; keep the rectangle within the image.':'From 0 to 100.'} error={errors[field]}>
     <Input id={`demo-text-note-save-${field}`} inputMode="decimal" value={numbers[field]} disabled={disabled} aria-invalid={!!errors[field]} aria-describedby={`demo-text-note-save-${field}-help${errors[field]?` demo-text-note-save-${field}-error`:''}`} onChange={event=>number(field,event.target.value)} onBlur={()=>setErrors(previous=>({...previous,[field]:parseCtaRectPercentages(numbers,baseRect.current).errors[field]}))}/></Field>)}</div>
    {after&&<div className="demo-reviewed-gap"><strong>Proposed position · Not saved</strong><p>{describe(after.rect)}</p></div>}
    {review&&<div className="demo-reviewed-gap"><strong>Reviewed source position</strong><p>{describe(review.before.rect)}</p><p>{textNoteContext(review.draft,id).screen?.title} · {review.source.width} × {review.source.height}</p></div>}
    {!locked&&changed&&current.note&&<div className="demo-reviewed-gap"><strong>Current saved position for comparison</strong><p>{describe(current.note.rect)}</p></div>}
    {!locked&&targetChanged&&<p className="form-error" role="alert">The Text note, its Screen or Draft generation changed. Cancel and open a current position review.</p>}
    {!current.note&&<p className="form-error" role="alert">The Text note or its Screen is unavailable. Cancel and choose a visible Text note.</p>}
    {!imageReady&&!state.unknown&&<p role="status">Load or retry this Screen’s screenshot before reviewing or saving. Your rectangle proposal is retained.</p>}
    {!imageReady&&current.note&&!locked&&!stale&&!targetChanged&&onReturnToPosition&&<Button variant="neutral" onClick={onReturnToPosition}>Return to screenshot</Button>}
    {!connected&&!state.unknown&&<p role="status">Reconnect before reviewing the current position. Your rectangle proposal is retained.</p>}
    {stale&&<p role="status">This proposal belongs to an earlier Draft. Resolve any unconfirmed outcome before reopening.</p>}
    {!locked&&needsReview&&!targetChanged&&current.note&&<div className="demo-reviewed-gap" role="alert"><strong>{error||state.error?'Proposal retained':'Fresh review needed'}</strong><p>Review the current position before another explicit Save. Your proposed rectangle is retained.</p></div>}
    {noChange&&!locked&&!needsReview&&<p role="status">The proposed rectangle matches the reviewed position.</p>}
    {(error||state.error)&&<p className="form-error" role="alert">{error||state.error}</p>}
   </div>
   <div className="demo-dialog-actions demo-ordering-actions"><Button variant="neutral" disabled={locked} onClick={()=>onClose(false)}>Cancel position</Button>
    {state.unknown?<Button disabled={state.pending} onClick={onCheck}>{state.pending?'Checking position…':'Check position outcome'}</Button>:needsReview?<Button disabled={stale||locked||!connected||!imageReady||targetChanged||!current.note} onClick={()=>void prepare()}>{working||state.pending?'Reviewing position…':error||state.error?'Retry review':'Review current position'}</Button>:<Button disabled={stale||locked||!connected||!imageReady||targetChanged||!current.note||noChange} onClick={submit}>{working||state.pending?'Saving position…':'Save position'}</Button>}
   </div>
  </DialogContent>
 </Dialog>;
}
