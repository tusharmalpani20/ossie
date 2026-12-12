import { overlappingDemoCtas } from "./demo-cta-overlap";
import { DemoCtaOverlapNotice } from "./DemoCtaOverlapNotice";
import './demo-cta-dialog.css';
import {useEffect,useRef,useState,type ReactNode} from 'react';
import {validateDemoCtaSave,validateDemoGuideDestination,type DemoCta,type DemoCtaRect,type DemoCtaSave,type DemoDraft} from '@ossie/shared';
import {Select,SelectContent,SelectItem,SelectTrigger,SelectValue} from '@ossie/ui/components/select';
import {IconButton} from '@ossie/ui/components/icon-button';
import {RefreshCw, Save, Trash2} from 'lucide-react';
import {DraftEditorInspector} from './DraftEditorInspector';
import {useDemoOverlaySettingsExit} from './useDemoOverlaySettingsExit';
import type {StructureView} from './draft-structure-controller';
import {DemoCtaDestinationInput,type CtaDestinationProposal} from './DemoCtaDestinationInput';
import {describeDemoGuideDestination} from './demo-guide-destination-description';
import {ctaRectFields,ctaRectPercentages,parseCtaRectPercentages,type CtaRectField,type CtaRectInput} from './demo-cta-save-input';
const findCta=(draft:DemoDraft,id:string)=>draft.chapters.flatMap(c=>c.screens).flatMap(s=>s.overlays).find((o):o is DemoCta=>o.id===id&&o.type==='cta');
const proposal=(cta:DemoCtaSave|undefined):CtaDestinationProposal=>({type:cta?.destination.type??'finish',target:cta?.destination.type==='screen'?cta.destination.screenId:cta?.destination.type==='chapter'?cta.destination.chapterId:cta?.destination.type==='url'?cta.destination.url:''});
const bundle=(cta:DemoCta):DemoCtaSave=>validateDemoCtaSave({rect:cta.rect,style:cta.style,destination:cta.destination});
export function DemoCtaSaveDialog({draft,ctaId,rect,state,stale,connected,onPrepare,onSave,onCheck,onReview,onClose,onDelete,children}:{
 draft:DemoDraft;ctaId:string;rect:DemoCtaRect;state:StructureView;stale:boolean;connected:boolean;
 onRect:(rect:DemoCtaRect)=>void;
 onPrepare:(ctaId:string)=>Promise<{draft:DemoDraft;cta:DemoCta;before:DemoCtaSave;revision:number}>;
 onSave:(ctaId:string,before:DemoCtaSave,after:DemoCtaSave,revision:number)=>Promise<void>;
 onCheck:()=>void;onReview:()=>void;onClose:(saved?:boolean)=>void;onDelete?:()=>void;children?:ReactNode;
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
 const trigger=useRef<HTMLButtonElement|null>(null);
 const parsed=parseCtaRectPercentages(numbers,baseRect.current),changed=JSON.stringify(snapshot)!==JSON.stringify(draft),locked=working||state.pending||state.unknown;
 let after:DemoCtaSave|null=null,description:ReturnType<typeof describeDemoGuideDestination>|null=null,destinationError='';
 try{
  const value=validateDemoGuideDestination(destination.type==='screen'?{type:'screen',screenId:destination.target}:destination.type==='chapter'?{type:'chapter',chapterId:destination.target}:destination.type==='url'?{type:'url',url:destination.target}:{type:destination.type});
  description=describeDemoGuideDestination(snapshot,ctaId,value);destinationError=description.error;
  if(parsed.rect&&!destinationError)after=validateDemoCtaSave({rect:parsed.rect,style,destination:value});
 }catch{destinationError=destination.type==='url'?'Use an absolute HTTPS URL, or HTTP on localhost, without credentials.':'Choose an available target with a Screen.';}
 const noChange=!!before&&!!after&&JSON.stringify(before)===JSON.stringify(after);
 // An existing broken route may fail validation even when the author changed nothing.
 const exit = useDemoOverlaySettingsExit({
  dirty: !!before && (style !== before.style || JSON.stringify(destination) !== JSON.stringify(proposal(before))),
  locked, canLeave: () => isCurrentRender() && !busy.current, onClose: () => onClose(false), onDelete,
  description: "Button text saves separately. Your changes to the style or destination will be lost.",
 });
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
 const prepareRef=useRef(prepare);prepareRef.current=prepare;
 useEffect(()=>{alive.current=true;const mountedEpoch=epoch.current;queueMicrotask(()=>{if(alive.current&&mountedEpoch===epoch.current)void prepareRef.current();});return()=>{alive.current=false;epoch.current++;};},[]);
 useEffect(()=>{const previous=context.current;context.current={connected,stale,ctaId};if(previous.connected===connected&&previous.stale===stale&&previous.ctaId===ctaId)return;epoch.current++;if(!state.pending&&!state.unknown)setRevision(null);},[connected,stale,ctaId]);
 useEffect(()=>{
  // A valid numeric edit already belongs to the stage. External stage edits replace the fallback.
  const value=parseCtaRectPercentages(numbers,baseRect.current).rect;
  if(JSON.stringify(value)!==JSON.stringify(rect)){baseRect.current={...rect};setNumbers(ctaRectPercentages(rect));setErrors(previous=>({destination:previous.destination}));}
 },[rect.x,rect.y,rect.width,rect.height]);
 function submit(){
  if(!isCurrentRender()||locked||busy.current||stale||!connected||changed||state.conflict||!current||revision===null||!before||noChange)return;
  const next={...parsed.errors,...(destinationError?{destination:destinationError}:{})};setErrors(next);
  if(Object.keys(next).length||!after){const first=ctaRectFields.find(key=>next[key]);document.getElementById(first?`demo-cta-save-${first}`:destination.type==='url'?'demo-new-cta-url':'demo-new-cta-target')?.focus();return;}
  busy.current=true;setWorking(true);setError('');
  void onSave(ctaId,structuredClone(before),structuredClone(after),revision).then(()=>{if(alive.current){onClose(true);}}).catch(reason=>{if(alive.current)setError(reason instanceof Error?reason.message:'The CTA could not be saved.');}).finally(()=>{busy.current=false;if(alive.current)setWorking(false);});
 }
 // Native text saves independently. Recheck only when a staged settings change needs saving.
 const disabled=stale||locked||!current;
 const needsReview=(changed&&!noChange)||state.conflict||revision===null||!!state.error;
 return <DraftEditorInspector kind="demo" onDemand open suspended={false} showCloseAction={false}
  title={state.unknown?'Save not confirmed':cardKind?'Button settings':'CTA settings'} trigger={trigger}
  onOpenChange={exit.onOpenChange}
  footer={<footer className="demo-overlay-settings-footer">
   {onDelete&&<IconButton label="Delete CTA" variant="danger" disabled={disabled||!connected} onClick={exit.onDelete}><Trash2/></IconButton>}
   {state.unknown?<IconButton label="Check CTA status" disabled={state.pending} onClick={onCheck}><RefreshCw/></IconButton>
    :needsReview?<IconButton label={working?'Checking…':'Refresh CTA'} disabled={disabled||!connected} onClick={()=>void prepare()}><RefreshCw/></IconButton>
    :<IconButton label={locked?'Saving…':'Save CTA'} disabled={disabled||!connected||noChange} onClick={submit}><Save/></IconButton>}
  </footer>}>
  <div className="demo-overlay-settings">
   {children??<p><strong>{current?.title??'Unavailable CTA'}</strong></p>}
   <label>Button style<Select items={[{value:'primary',label:'Primary'},{value:'neutral',label:'Neutral'}]} value={style} disabled={disabled} onValueChange={value=>{if(isCurrentRender()&&!disabled&&!busy.current&&(value==='primary'||value==='neutral'))setStyle(value);}}><SelectTrigger aria-label="CTA button style"><SelectValue/></SelectTrigger><SelectContent><SelectItem value="primary">Primary</SelectItem><SelectItem value="neutral">Neutral</SelectItem></SelectContent></Select></label>
   {cardKind==='finish'?<p>This button completes the Demo.</p>:<DemoCtaDestinationInput draft={snapshot} value={destination} disabled={disabled} error={errors.destination??''} onChange={value=>{if(!isCurrentRender()||disabled||busy.current)return;setDestination(value);setErrors(previous=>({...previous,destination:undefined}));}}/>}
   {description&&<p className="content-note">Goes to: {description.target}</p>}
   {!cardKind&&parsed.rect&&<DemoCtaOverlapNotice overlaps={overlappingDemoCtas(owner?.overlays??[],parsed.rect,ctaId)}/>}
   {!current&&<p role="alert" className="form-error">This CTA is no longer available.</p>}
   {stale&&<p role="status">Reopen settings from the current draft.</p>}
   {!connected&&!state.unknown&&<p role="status">Reconnect to save. Your changes are kept here.</p>}
   {!locked&&changed&&!noChange&&<p role="status">The CTA changed. Refresh before saving.</p>}
   {state.unknown&&<p role="status">Check whether your changes saved before continuing.</p>}
   {noChange&&!locked&&!changed&&<p className="sr-only" role="status">All changes saved.</p>}
   {(error||state.error)&&<p className="form-error" role="alert">{error||state.error}</p>}
  </div>
  {exit.confirmation}
 </DraftEditorInspector>;
}
