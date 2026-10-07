import './demo-cta-dialog.css';
import {useEffect,useRef,useState} from 'react';
import {validateDemoCtaSave,validateDemoGuideDestination,type DemoCta,type DemoCtaRect,type DemoCtaSave,type DemoDraft} from '@ossie/shared';
import {Button} from '@ossie/ui/components/button';
import {Field} from '@ossie/ui/components/field';
import {Input} from '@ossie/ui/components/input';
import {Select,SelectContent,SelectItem,SelectTrigger,SelectValue} from '@ossie/ui/components/select';
import {Dialog,DialogContent,DialogTitle,DialogDescription} from '@ossie/ui/components/dialog';
import type {StructureView} from './draft-structure-controller';
import {DemoCtaDestinationInput,type CtaDestinationProposal} from './DemoCtaDestinationInput';
import {describeDemoGuideDestination} from './demo-guide-destination-description';
import {ctaRectFields,ctaRectPercentages,parseCtaRectPercentages,type CtaRectField,type CtaRectInput} from './demo-cta-save-input';
const findCta=(draft:DemoDraft,id:string)=>draft.chapters.flatMap(c=>c.screens).flatMap(s=>s.overlays).find((o):o is DemoCta=>o.id===id&&o.type==='cta');
const proposal=(cta:DemoCta|undefined):CtaDestinationProposal=>({type:cta?.destination.type??'finish',target:cta?.destination.type==='screen'?cta.destination.screenId:cta?.destination.type==='chapter'?cta.destination.chapterId:cta?.destination.type==='url'?cta.destination.url:''});
const bundle=(cta:DemoCta):DemoCtaSave=>validateDemoCtaSave({rect:cta.rect,style:cta.style,destination:cta.destination});
export function DemoCtaSaveDialog({draft,ctaId,rect,state,stale,connected,onRect,onPrepare,onSave,onCheck,onReview,onClose}:{
 draft:DemoDraft;ctaId:string;rect:DemoCtaRect;state:StructureView;stale:boolean;connected:boolean;
 onRect:(rect:DemoCtaRect)=>void;
 onPrepare:(ctaId:string)=>Promise<{draft:DemoDraft;cta:DemoCta;before:DemoCtaSave;revision:number}>;
 onSave:(ctaId:string,before:DemoCtaSave,after:DemoCtaSave,revision:number)=>Promise<void>;
 onCheck:()=>void;onReview:()=>void;onClose:(saved?:boolean)=>void;
}){
 const current=findCta(draft,ctaId);
 const owner=draft.chapters.flatMap(chapter=>chapter.screens).find(screen=>screen.overlays.some(overlay=>overlay.id===ctaId&&overlay.type==='cta'));
 const cardKind=owner&&'cardKind' in owner?owner.cardKind:null;
 const [snapshot,setSnapshot]=useState(()=>structuredClone(draft)),[before,setBefore]=useState<DemoCtaSave|null>(()=>current?bundle(current):null),[revision,setRevision]=useState<number|null>(null);
 const [numbers,setNumbers]=useState<CtaRectInput>(()=>ctaRectPercentages(rect)),[style,setStyle]=useState<DemoCta['style']>(current?.style??'primary'),[destination,setDestination]=useState(()=>proposal(current));
 const [errors,setErrors]=useState<Partial<Record<CtaRectField|'destination',string>>>({}),[error,setError]=useState(''),[working,setWorking]=useState(false);
 const alive=useRef(true),busy=useRef(false),epoch=useRef(0),baseRect=useRef({...rect});
 // A held handler cannot dispatch using a replaced render's private proposal.
 const renderBinding={};
 const activeRender=useRef(renderBinding);activeRender.current=renderBinding;
 const isCurrentRender=()=>alive.current&&activeRender.current===renderBinding;
 const context=useRef({connected,stale,ctaId});
 const latest=useRef({draft,ctaId,stale,connected});latest.current={draft,ctaId,stale,connected};
 const heading=useRef<HTMLHeadingElement>(null);
 const parsed=parseCtaRectPercentages(numbers,baseRect.current),changed=JSON.stringify(snapshot)!==JSON.stringify(draft),locked=working||state.pending||state.unknown;
 let after:DemoCtaSave|null=null,description:ReturnType<typeof describeDemoGuideDestination>|null=null,destinationError='';
 try{
  const value=validateDemoGuideDestination(destination.type==='screen'?{type:'screen',screenId:destination.target}:destination.type==='chapter'?{type:'chapter',chapterId:destination.target}:destination.type==='url'?{type:'url',url:destination.target}:{type:destination.type});
  description=describeDemoGuideDestination(snapshot,ctaId,value);destinationError=description.error;
  if(parsed.rect&&!destinationError)after=validateDemoCtaSave({rect:parsed.rect,style,destination:value});
 }catch{destinationError=destination.type==='url'?'Use an absolute HTTPS URL, or HTTP on localhost, without credentials.':'Choose an available target with a Screen.';}
 const noChange=!!before&&!!after&&JSON.stringify(before)===JSON.stringify(after);
 async function prepare(){
  if(!isCurrentRender()||busy.current||state.pending||state.unknown||stale||!connected||!current)return;
  const started=epoch.current,id=ctaId;busy.current=true;setWorking(true);setRevision(null);setError('');
  try{
   const result=await onPrepare(id);if(!alive.current)return;
   const now=latest.current;
   if(started!==epoch.current||!now.connected||now.stale||now.ctaId!==id||!findCta(now.draft,id)||JSON.stringify(result.draft)!==JSON.stringify(now.draft)){setError('Review the current CTA settings before saving.');return;}
   if(result.cta.id!==id||!findCta(result.draft,id))throw Error('The CTA is unavailable. Cancel and choose a visible CTA.');
   setSnapshot(structuredClone(result.draft));setBefore(validateDemoCtaSave(result.before));setRevision(result.revision);onReview();
  }catch(reason){if(alive.current)setError(reason instanceof Error?reason.message:'The CTA settings could not be reviewed.');}
  finally{busy.current=false;if(alive.current)setWorking(false);}
 }
 useEffect(()=>{alive.current=true;void prepare();return()=>{alive.current=false;epoch.current++;};},[]);
 useEffect(()=>{const previous=context.current;context.current={connected,stale,ctaId};if(previous.connected===connected&&previous.stale===stale&&previous.ctaId===ctaId)return;epoch.current++;if(!state.pending&&!state.unknown)setRevision(null);},[connected,stale,ctaId]);
 useEffect(()=>{if(locked)heading.current?.focus();},[locked]);
 useEffect(()=>{
  // A valid numeric edit already belongs to the stage. External stage edits replace the fallback.
  const value=parseCtaRectPercentages(numbers,baseRect.current).rect;
  if(JSON.stringify(value)!==JSON.stringify(rect)){baseRect.current={...rect};setNumbers(ctaRectPercentages(rect));setErrors(previous=>({destination:previous.destination}));}
 },[rect.x,rect.y,rect.width,rect.height]);
 function changeNumber(key:CtaRectField,value:string){
  if(!isCurrentRender()||stale||locked||!current||busy.current)return;
  const next={...numbers,[key]:value};setNumbers(next);setErrors(previous=>({...previous,[key]:undefined}));const parsed=parseCtaRectPercentages(next,baseRect.current);if(parsed.rect)onRect(parsed.rect);
 }
 function submit(){
  if(!isCurrentRender()||locked||busy.current||stale||!connected||changed||state.conflict||!current||revision===null||!before||noChange)return;
  const next={...parsed.errors,...(destinationError?{destination:destinationError}:{})};setErrors(next);
  if(Object.keys(next).length||!after){const first=ctaRectFields.find(key=>next[key]);document.getElementById(first?`demo-cta-save-${first}`:destination.type==='url'?'demo-new-cta-url':'demo-new-cta-target')?.focus();return;}
  busy.current=true;setWorking(true);setError('');
  void onSave(ctaId,structuredClone(before),structuredClone(after),revision).then(()=>{if(alive.current){onClose(true);}}).catch(reason=>{if(alive.current)setError(reason instanceof Error?reason.message:'The CTA could not be saved.');}).finally(()=>{busy.current=false;if(alive.current)setWorking(false);});
 }
 const disabled=stale||locked||!current;
 const reviewed=before?describeDemoGuideDestination(snapshot,ctaId,before.destination):null;
 return <Dialog open onOpenChange={open=>{if(isCurrentRender()&&!open&&!locked&&!busy.current)onClose(false);}}>
  <DialogContent className={`demo-guide-insert-dialog demo-cta-dialog${cardKind?' demo-cta-card-dialog':''}`} initialFocus={heading} showCloseButton={!locked} finalFocus={()=>false}>
   <div className="demo-ordering-heading"><DialogTitle ref={heading} tabIndex={-1}>{state.unknown?(cardKind?'Card action Save not confirmed':'CTA Save not confirmed'):cardKind?'Edit card action':'Edit CTA position & action'}</DialogTitle><DialogDescription>Review “{current?.title??'Unavailable CTA'}” before saving {cardKind?'its button style and action':'its position and action'}.</DialogDescription></div>
   <div className="demo-ordering-review">
    <div className="demo-reviewed-gap">{cardKind&&<p><strong>{owner?.title}</strong></p>}<strong>Button text</strong><p>{current?.title??'Unavailable CTA'}</p><strong>Accessible name</strong><p>{current?.accessibleText??'Unavailable CTA'}</p></div>
    {Object.values(errors).filter(Boolean).length>1&&<div className="form-error" role="alert"><p>Review the highlighted fields.</p>{ctaRectFields.filter(key=>errors[key]).map(key=><p key={key}><a href={`#demo-cta-save-${key}`}>{key.toUpperCase()}: {errors[key]}</a></p>)}{errors.destination&&<p><a href={destination.type==='url'?'#demo-new-cta-url':'#demo-new-cta-target'}>Action destination: {errors.destination}</a></p>}</div>}
    {!cardKind&&<div className="demo-cta-coordinate-fields">{ctaRectFields.map(key=><Field key={key} id={`demo-cta-save-${key}`} label={`${key==='x'?'X':key==='y'?'Y':key==='width'?'Width':'Height'} (%)`} help={key==='width'||key==='height'?'Greater than 0; keep the rectangle within the image.':'From 0 to 100.'} error={errors[key]}><Input id={`demo-cta-save-${key}`} inputMode="decimal" value={numbers[key]} disabled={disabled} aria-invalid={!!errors[key]} aria-describedby={`demo-cta-save-${key}-help${errors[key]?` demo-cta-save-${key}-error`:''}`} onChange={event=>changeNumber(key,event.target.value)} onBlur={()=>{if(isCurrentRender()&&!disabled&&!busy.current)setErrors(previous=>({...previous,[key]:parseCtaRectPercentages(numbers,baseRect.current).errors[key]}));}}/></Field>)}</div>}
    <div className="demo-guide-insert-fields"><label>Button style<Select items={[{value:'primary',label:'Primary'},{value:'neutral',label:'Neutral'}]} value={style} disabled={disabled} onValueChange={value=>{if(isCurrentRender()&&!disabled&&!busy.current&&(value==='primary'||value==='neutral'))setStyle(value);}}><SelectTrigger aria-label="CTA button style"><SelectValue/></SelectTrigger><SelectContent><SelectItem value="primary">Primary</SelectItem><SelectItem value="neutral">Neutral</SelectItem></SelectContent></Select></label>
    {cardKind==='finish'?<div className="demo-reviewed-gap"><strong>Explicit Finish action</strong><p>The viewer activates this button to complete the Demo. Arriving at this card does not complete it.</p></div>:<DemoCtaDestinationInput draft={snapshot} value={destination} disabled={disabled} error={errors.destination??''} onChange={value=>{if(!isCurrentRender()||disabled||busy.current)return;setDestination(value);setErrors(previous=>({...previous,destination:undefined}));}}/>}</div>
    {before&&!cardKind&&<div className="demo-reviewed-gap"><strong>Reviewed position</strong><p>{ctaRectFields.map(key=>`${key.toUpperCase()} ${ctaRectPercentages(before.rect)[key]}%`).join(' · ')}</p></div>}
    {reviewed&&<div className="demo-reviewed-gap"><strong>Reviewed action</strong><p>{reviewed.choice} → {reviewed.target}</p><p>Style: {before?.style==='primary'?'Primary':'Neutral'}</p></div>}
    {description&&<div className="demo-reviewed-gap"><strong>Proposed action</strong><p>{description.choice} → {description.target}</p><p>Style: {style==='primary'?'Primary':'Neutral'}</p></div>}
    {!current&&<p role="alert" className="form-error">The owning CTA or Screen is unavailable. Cancel and choose a visible CTA.</p>}
    {stale&&<p role="status">This proposal belongs to an earlier Draft. Check any unconfirmed outcome before reopening.</p>}
    {!connected&&!state.unknown&&<p role="status">Reconnect and review the current settings. Your proposed {cardKind?'style and action':'position, style and action'} are retained.</p>}
    {!locked&&current&&(changed||state.conflict||revision===null)&&<div role="alert" className="form-error demo-move-stale-review"><p>Review the current Draft before saving. Your proposed settings are retained.</p><Button variant="neutral" disabled={stale||!connected} onClick={()=>void prepare()}>Review current settings</Button></div>}
    {noChange&&!locked&&revision!==null&&!changed&&<p role="status">The proposed settings match the reviewed CTA.</p>}
    {state.unknown&&<><p role="status">The outcome is unconfirmed. Check this exact Save before continuing.</p>{!cardKind&&<Button variant="neutral" disabled={state.pending} onClick={()=>{if(isCurrentRender()&&!state.pending)onCheck();}}>Check CTA outcome</Button>}</>}
    {(error||state.error)&&<p className="form-error" role="alert">{error||state.error}</p>}
   </div>
   <div className="demo-dialog-actions demo-ordering-actions"><Button variant={cardKind?"outline":"neutral"} disabled={locked} onClick={()=>{if(isCurrentRender()&&!locked)onClose(false);}}>Cancel</Button>{cardKind&&state.unknown?<Button disabled={state.pending} onClick={()=>{if(isCurrentRender()&&!state.pending)onCheck();}}>Check action outcome</Button>:<Button disabled={disabled||!connected||changed||state.conflict||revision===null||noChange} onClick={submit}>{working||state.pending?revision===null?'Reviewing settings…':cardKind?'Saving action…':'Saving CTA…':cardKind?'Save action':'Save CTA'}</Button>}</div>
  </DialogContent>
 </Dialog>;
}
