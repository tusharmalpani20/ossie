import './demo-cta-dialog.css';
import './demo-highlight-dialog.css';
import { useEffect, useRef, useState } from 'react';
import { validateDemoHighlightInput, type DemoDraft, type DemoScreen, type DemoHighlightInput, type DemoHighlightPlacement, type DemoHighlightSave } from '@ossie/shared';
import { Button } from '@ossie/ui/components/button';
import { IconButton } from '@ossie/ui/components/icon-button';
import { ArrowLeft, Plus, RefreshCw } from 'lucide-react';
import { DraftEditorInspector } from './DraftEditorInspector';
import { DemoHighlightFields } from './DemoHighlightFields';
import { ctaRectFields, ctaRectPercentages } from './demo-cta-save-input';
import { parseHighlightFields, type HighlightFieldErrors } from './demo-highlight-input';
import type { StructureView } from './draft-structure-controller';
function context(draft:DemoDraft,id:string){const screen=draft.chapters.flatMap(c=>c.screens).find(s=>s.id===id && !("cardKind" in s));return {screen,placement:screen?{screenId:id,previousOverlayId:screen.overlays.at(-1)?.id??null,nextOverlayId:null}:null};}
export function DemoHighlightInsertDialog({draft,screenId,rect,state,stale,connected,onPrepare,onCreate,onCheck,onReview,onClose,returnTarget}: {
  returnTarget?:HTMLElement|null;
  draft:DemoDraft;screenId:string;rect:DemoHighlightInput['rect'];state:StructureView;stale:boolean;connected:boolean;
  onRect:(rect:DemoHighlightInput['rect'])=>void;
  onPrepare:(placement:DemoHighlightPlacement)=>Promise<{draft:DemoDraft;screen:DemoScreen;placement:DemoHighlightPlacement;revision:number}>;
  onCreate:(input:DemoHighlightInput,placement:DemoHighlightPlacement,revision:number)=>Promise<void>;
  onCheck:()=>void;onReview:()=>void;onClose:(saved?:boolean)=>void;
}) {
  const [snapshot,setSnapshot]=useState(()=>structuredClone(draft)),[placement,setPlacement]=useState<DemoHighlightPlacement|null>(()=>context(draft,screenId).placement),[revision,setRevision]=useState<number|null>(null);
  const [value,setValue]=useState<DemoHighlightSave>({title:'',tooltip:'',rect:{...rect},style:'outline',intensity:'medium',color:'highlight'}),[numbers,setNumbers]=useState(()=>ctaRectPercentages(rect));
  const [errors,setErrors]=useState<HighlightFieldErrors>({}),[error,setError]=useState(''),[working,setWorking]=useState(false),[preparing,setPreparing]=useState(false);
  const alive=useRef(true),busy=useRef(false),epoch=useRef(0),confirmed=useRef(false),trigger=useRef<HTMLButtonElement|null>(null);
  const invoker=useRef(typeof document!=='undefined'&&document.activeElement instanceof HTMLElement?document.activeElement:null);
  const latest=useRef({draft,screenId,connected,stale});latest.current={draft,screenId,connected,stale};
  const previousContext=useRef({screenId,connected,stale});
  const current=context(draft,screenId),changed=JSON.stringify(snapshot)!==JSON.stringify(draft),locked=state.unknown||(!preparing&&(working||state.pending));
  async function prepare(){
    if(busy.current||state.pending||state.unknown||stale||!connected||!current.placement)return;
    const started=epoch.current,id=screenId;busy.current=true;setWorking(true);setPreparing(true);setError('');setRevision(null);
    try{
      const result=await onPrepare({...current.placement});if(!alive.current)return;
      const now=latest.current;
      if(started!==epoch.current||!now.connected||now.stale||now.screenId!==id||!context(now.draft,id).screen||JSON.stringify(result.draft)!==JSON.stringify(now.draft))throw Error('Review the current Screen before adding a Highlight.');
      if(result.screen.id!==id||result.placement.screenId!==id||JSON.stringify(result.placement)!==JSON.stringify(context(result.draft,id).placement))throw Error('The reviewed Highlight position is unavailable.');
      setSnapshot(structuredClone(result.draft));setPlacement({...result.placement});setRevision(result.revision);onReview();
    }catch(reason){if(alive.current)setError(reason instanceof Error?reason.message:'The Highlight position could not be reviewed.');}
    finally{busy.current=false;if(alive.current){setWorking(false);setPreparing(false);}}
  }
  useEffect(()=>{
    alive.current=true;
    const mountedEpoch=epoch.current;
    // Start only the surviving development-mode mount's read.
    queueMicrotask(()=>{if(alive.current&&mountedEpoch===epoch.current)void prepare();});
    return()=>{alive.current=false;epoch.current++;};
  },[]);
  useEffect(()=>{const old=previousContext.current;previousContext.current={screenId,connected,stale};if(old.screenId!==screenId||old.connected!==connected||old.stale!==stale){epoch.current++;if(!state.pending&&!state.unknown)setRevision(null);}},[screenId,connected,stale]);
  useEffect(()=>{setValue(previous=>({...previous,rect:{...rect}}));setNumbers(ctaRectPercentages(rect));},[rect.x,rect.y,rect.width,rect.height]);
  useEffect(()=>{if(locked)return;const frame=requestAnimationFrame(()=>{const field=document.getElementById('demo-highlight-name') as HTMLInputElement|null;const active=document.activeElement;if(field&&!field.disabled&&(!active?.closest('.document-editor-inspector')||active.matches('[data-slot=dialog-title]')))field.focus();});return()=>cancelAnimationFrame(frame);},[locked]);
  function submit(){
    if(locked||busy.current||stale||!connected||changed||state.conflict||!current.screen||!placement||revision===null)return;
    const result=parseHighlightFields(value,numbers);setErrors(result.errors);
    if(!result.value){const field=result.errors.title?'name':result.errors.tooltip?'tooltip':ctaRectFields.find(key=>result.errors[key]);requestAnimationFrame(()=>document.getElementById(`demo-highlight-${field}`)?.focus());return;}
    const input=validateDemoHighlightInput(result.value);busy.current=true;setWorking(true);setError('');
    void onCreate(input,{...placement},revision).then(()=>{if(alive.current){confirmed.current=true;onClose(true);}}).catch(reason=>{if(alive.current)setError(reason instanceof Error?reason.message:'The Highlight could not be added.');}).finally(()=>{busy.current=false;if(alive.current)setWorking(false);});
  }
  return <DraftEditorInspector kind="demo" onDemand open suspended={false} showCloseAction={false}
    title={state.unknown?'Highlight insertion not confirmed':'Add Highlight'} trigger={trigger}
    initialFocus={()=>document.getElementById('demo-highlight-name')}
    finalFocus={()=>{if(confirmed.current)return false;const target=returnTarget??invoker.current;requestAnimationFrame(()=>{if(target?.isConnected&&!target.matches(':disabled,[aria-disabled="true"]')&&target.getClientRects().length)target.focus();else document.getElementById('demo-selected-heading')?.focus();});return false;}}
    onOpenChange={open=>{if(!open&&!locked&&!busy.current)onClose(false);}}
    footer={<footer className="demo-overlay-settings-footer">
      <IconButton label="Cancel" variant="neutral" disabled={locked} onClick={()=>onClose(false)}><ArrowLeft /></IconButton>
      {state.unknown ? <IconButton label="Check Highlight outcome" disabled={state.pending} onClick={onCheck}><RefreshCw /></IconButton>
        : <IconButton label={preparing?'Checking position…':working||state.pending?'Adding Highlight…':'Add Highlight'}
          disabled={stale||locked||!connected||changed||state.conflict||!current.screen||revision===null} onClick={submit}><Plus /></IconButton>}
    </footer>}>
    <div className="demo-overlay-settings demo-highlight-dialog">
      <DemoHighlightFields value={value} errors={errors} disabled={stale||locked}
        onChange={next=>{setValue(next);setErrors(previous=>({...previous,title:undefined,tooltip:undefined}));}}/>
      {!current.screen&&<p role="alert" className="form-error">The owning Screen is unavailable. Cancel and choose a visible Screen.</p>}
      {stale&&<p role="status">This proposal belongs to an earlier Draft. Check any unconfirmed outcome before reopening.</p>}
      {!connected&&!state.unknown&&<p role="status">Reconnect and review the current order. Your proposed fields are retained.</p>}
      {!locked&&current.screen&&(changed||state.conflict||revision===null)&&<div className="form-error demo-move-stale-review" role="alert"><p>Review the current Draft before adding. Your proposed fields are retained.</p><Button variant="neutral" disabled={stale||!connected} onClick={()=>void prepare()}>Review current position</Button></div>}
      {state.unknown&&<p role="status">Check this exact attempt before continuing. Checking does not send another Add.</p>}
      {(error||state.error)&&<p className="form-error" role="alert">{error||state.error}</p>}
    </div>
  </DraftEditorInspector>;
}
