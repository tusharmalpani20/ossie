import './demo-cta-dialog.css';
import './demo-highlight-dialog.css';
import { useEffect, useRef, useState } from 'react';
import { validateDemoHighlightInput, type DemoDraft, type DemoScreen, type DemoHighlightInput, type DemoHighlightPlacement, type DemoHighlightSave } from '@ossie/shared';
import { Button } from '@ossie/ui/components/button';
import { Dialog, DialogContent, DialogTitle, DialogDescription } from '@ossie/ui/components/dialog';
import { DemoHighlightFields } from './DemoHighlightFields';
import { ctaRectFields, ctaRectPercentages, parseCtaRectPercentages, type CtaRectField } from './demo-cta-save-input';
import { parseHighlightFields, type HighlightFieldErrors } from './demo-highlight-input';
import type { StructureView } from './draft-structure-controller';
function context(draft:DemoDraft,id:string){const screen=draft.chapters.flatMap(c=>c.screens).find(s=>s.id===id && !("cardKind" in s));return {screen,placement:screen?{screenId:id,previousOverlayId:screen.overlays.at(-1)?.id??null,nextOverlayId:null}:null};}
export function DemoHighlightInsertDialog({draft,screenId,rect,state,stale,connected,onRect,onPrepare,onCreate,onCheck,onReview,onClose}: {
  draft:DemoDraft;screenId:string;rect:DemoHighlightInput['rect'];state:StructureView;stale:boolean;connected:boolean;
  onRect:(rect:DemoHighlightInput['rect'])=>void;
  onPrepare:(placement:DemoHighlightPlacement)=>Promise<{draft:DemoDraft;screen:DemoScreen;placement:DemoHighlightPlacement;revision:number}>;
  onCreate:(input:DemoHighlightInput,placement:DemoHighlightPlacement,revision:number)=>Promise<void>;
  onCheck:()=>void;onReview:()=>void;onClose:(saved?:boolean)=>void;
}) {
  const [snapshot,setSnapshot]=useState(()=>structuredClone(draft)),[placement,setPlacement]=useState<DemoHighlightPlacement|null>(()=>context(draft,screenId).placement),[revision,setRevision]=useState<number|null>(null);
  const [value,setValue]=useState<DemoHighlightSave>({title:'',tooltip:'',rect:{...rect},style:'outline',intensity:'medium',color:'highlight'}),[numbers,setNumbers]=useState(()=>ctaRectPercentages(rect));
  const [errors,setErrors]=useState<HighlightFieldErrors>({}),[error,setError]=useState(''),[working,setWorking]=useState(false);
  const alive=useRef(true),busy=useRef(false),confirmed=useRef(false),epoch=useRef(0),heading=useRef<HTMLHeadingElement>(null),trigger=useRef(document.activeElement as HTMLElement|null);
  const latest=useRef({draft,screenId,connected,stale});latest.current={draft,screenId,connected,stale};
  const previousContext=useRef({screenId,connected,stale});
  const current=context(draft,screenId),reviewed=context(snapshot,screenId),changed=JSON.stringify(snapshot)!==JSON.stringify(draft),locked=working||state.pending||state.unknown;
  async function prepare(){
    if(busy.current||state.pending||state.unknown||stale||!connected||!current.placement)return;
    const started=epoch.current,id=screenId;busy.current=true;setWorking(true);setError('');setRevision(null);
    try{
      const result=await onPrepare({...current.placement});if(!alive.current)return;
      const now=latest.current;
      if(started!==epoch.current||!now.connected||now.stale||now.screenId!==id||!context(now.draft,id).screen||JSON.stringify(result.draft)!==JSON.stringify(now.draft))throw Error('Review the current Screen before adding a Highlight.');
      if(result.screen.id!==id||result.placement.screenId!==id||JSON.stringify(result.placement)!==JSON.stringify(context(result.draft,id).placement))throw Error('The reviewed Highlight position is unavailable.');
      setSnapshot(structuredClone(result.draft));setPlacement({...result.placement});setRevision(result.revision);onReview();
    }catch(reason){if(alive.current)setError(reason instanceof Error?reason.message:'The Highlight position could not be reviewed.');}
    finally{busy.current=false;if(alive.current)setWorking(false);}
  }
  useEffect(()=>{alive.current=true;void prepare();return()=>{alive.current=false;epoch.current++;};},[]);
  useEffect(()=>{const old=previousContext.current;previousContext.current={screenId,connected,stale};if(old.screenId!==screenId||old.connected!==connected||old.stale!==stale){epoch.current++;if(!state.pending&&!state.unknown)setRevision(null);}},[screenId,connected,stale]);
  useEffect(()=>{if(locked)heading.current?.focus();},[locked]);
  useEffect(()=>{setValue(previous=>({...previous,rect:{...rect}}));setNumbers(ctaRectPercentages(rect));},[rect.x,rect.y,rect.width,rect.height]);
  function number(key:CtaRectField,text:string){const next={...numbers,[key]:text};setNumbers(next);setErrors(previous=>({...previous,[key]:undefined}));const result=parseCtaRectPercentages(next,value.rect);if(result.rect)onRect(result.rect);}
  function submit(){
    if(locked||busy.current||stale||!connected||changed||state.conflict||!current.screen||!placement||revision===null)return;
    const result=parseHighlightFields(value,numbers);setErrors(result.errors);
    if(!result.value){const field=result.errors.title?'name':result.errors.tooltip?'tooltip':ctaRectFields.find(key=>result.errors[key]);requestAnimationFrame(()=>document.getElementById(`demo-highlight-${field}`)?.focus());return;}
    const input=validateDemoHighlightInput(result.value);busy.current=true;setWorking(true);setError('');
    void onCreate(input,{...placement},revision).then(()=>{if(alive.current){confirmed.current=true;onClose(true);}}).catch(reason=>{if(alive.current)setError(reason instanceof Error?reason.message:'The Highlight could not be added.');}).finally(()=>{busy.current=false;if(alive.current)setWorking(false);});
  }
  return <Dialog open onOpenChange={open=>{if(!open&&!locked&&!busy.current)onClose(false);}}>
    <DialogContent className="demo-guide-insert-dialog demo-cta-dialog demo-highlight-dialog" initialFocus={heading} showCloseButton={!locked}
      finalFocus={()=>confirmed.current?false:trigger.current?.isConnected&&trigger.current.getClientRects().length?trigger.current:document.getElementById('demo-selected-heading')}>
      <div className="demo-ordering-heading"><DialogTitle ref={heading} tabIndex={-1}>{state.unknown?'Highlight insertion not confirmed':'Add Highlight'}</DialogTitle><DialogDescription>{reviewed.screen?.title??'Unavailable Screen'} · Proposed Highlight · Not added</DialogDescription></div>
      <div className="demo-ordering-review">
        <DemoHighlightFields value={value} numbers={numbers} errors={errors} disabled={stale||locked} onChange={next=>{setValue(next);setErrors(previous=>({...previous,title:undefined,tooltip:undefined}));}} onNumber={number}/>
        <div className="demo-reviewed-gap"><strong>{changed?'Original reviewed order':'Reviewed Overlay position'}</strong><p>{reviewed.screen?.overlays.at(-1)?`After “${reviewed.screen.overlays.at(-1)!.title}”`:'First Overlay'} · At the end of this Screen’s Overlays</p></div>
        {!current.screen&&<p role="alert" className="form-error">The owning Screen is unavailable. Cancel and choose a visible Screen.</p>}
        {stale&&<p role="status">This proposal belongs to an earlier Draft. Check any unconfirmed outcome before reopening.</p>}
        {!connected&&!state.unknown&&<p role="status">Reconnect and review the current order. Your proposed fields are retained.</p>}
        {!locked&&current.screen&&(changed||state.conflict||revision===null)&&<div className="form-error demo-move-stale-review" role="alert"><p>Review the current Draft before adding. Your proposed fields are retained.</p><Button variant="neutral" disabled={stale||!connected} onClick={()=>void prepare()}>Review current position</Button></div>}
        {state.unknown&&<><p role="status">Check this exact attempt before continuing. Checking does not send another Add.</p><Button variant="neutral" disabled={state.pending} onClick={onCheck}>Check Highlight outcome</Button></>}
        {(error||state.error)&&<p className="form-error" role="alert">{error||state.error}</p>}
      </div>
      <div className="demo-dialog-actions demo-ordering-actions"><Button variant="neutral" disabled={locked} onClick={()=>onClose(false)}>Cancel</Button><Button disabled={stale||locked||!connected||changed||state.conflict||!current.screen||revision===null} onClick={submit}>{working||state.pending?revision===null?'Reviewing position…':'Adding Highlight…':'Add Highlight'}</Button></div>
    </DialogContent>
  </Dialog>;
}
