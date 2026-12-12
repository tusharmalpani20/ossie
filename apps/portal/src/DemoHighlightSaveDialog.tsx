import './demo-cta-dialog.css';
import './demo-highlight-dialog.css';
import { useEffect, useRef, useState } from 'react';
import { validateDemoHighlightSave, type DemoDraft, type DemoHighlight, type DemoHighlightSave } from '@ossie/shared';
import { IconButton } from '@ossie/ui/components/icon-button';
import { RefreshCw, Save, Trash2 } from 'lucide-react';
import { DraftEditorInspector } from './DraftEditorInspector';
import { useDemoOverlaySettingsExit } from './useDemoOverlaySettingsExit';
import { DemoHighlightFields } from './DemoHighlightFields';
import { ctaRectFields, ctaRectPercentages } from './demo-cta-save-input';
import { parseHighlightFields, type HighlightFieldErrors } from './demo-highlight-input';
import type { StructureView } from './draft-structure-controller';
const find = (draft: DemoDraft, id: string) => draft.chapters.flatMap(c=>c.screens).flatMap(s=>s.overlays).find((o):o is DemoHighlight=>o.id===id&&o.type==='highlight');
const bundle = (highlight: DemoHighlight) => validateDemoHighlightSave({title:highlight.title,tooltip:highlight.tooltip,rect:highlight.rect,style:highlight.style,intensity:highlight.intensity,color:highlight.color});
export function DemoHighlightSaveDialog({draft,highlightId,rect,state,stale,connected,onPrepare,onSave,onCheck,onReview,onClose,onDelete}: {
  draft: DemoDraft; highlightId: string; rect: DemoHighlight['rect']; state: StructureView; stale: boolean; connected: boolean;
  onRect: (rect: DemoHighlight['rect'])=>void;
  onPrepare: (id:string)=>Promise<{draft:DemoDraft;highlight:DemoHighlight;before:DemoHighlightSave;revision:number}>;
  onSave: (id:string,before:DemoHighlightSave,after:DemoHighlightSave,revision:number)=>Promise<void>;
  onCheck:()=>void;onReview:()=>void;onClose:(saved?:boolean)=>void;onDelete:()=>void;
}) {
  const trigger=useRef<HTMLButtonElement|null>(null),confirmed=useRef(false);
  const invoker=useRef(typeof document!=='undefined'&&document.activeElement instanceof HTMLElement?document.activeElement:null);
  const current=find(draft,highlightId);
  const [snapshot,setSnapshot]=useState(()=>structuredClone(draft)),[before,setBefore]=useState<DemoHighlightSave|null>(()=>current?bundle(current):null);
  const [value,setValue]=useState<DemoHighlightSave>(()=>current?{...bundle(current),rect:{...rect}}:{title:'',tooltip:'',rect:{...rect},style:'outline',intensity:'medium',color:'highlight'});
  const [numbers,setNumbers]=useState(()=>ctaRectPercentages(rect)),[revision,setRevision]=useState<number|null>(null);
  const [errors,setErrors]=useState<HighlightFieldErrors>({}),[error,setError]=useState(''),[working,setWorking]=useState(false);
  const alive=useRef(true),busy=useRef(false),epoch=useRef(0);
  const latest=useRef({draft,highlightId,connected,stale});latest.current={draft,highlightId,connected,stale};
  const previousContext=useRef({highlightId,connected,stale});
  const locked=working||state.pending||state.unknown,changed=JSON.stringify(snapshot)!==JSON.stringify(draft);
  const needsReview=changed||state.conflict||revision===null||!!state.error;
  const parsed=parseHighlightFields(value,numbers),noChange=!!before&&!!parsed.value&&JSON.stringify(before)===JSON.stringify(parsed.value);
  const exit = useDemoOverlaySettingsExit({
    dirty: !!before && !noChange, locked, canLeave: () => alive.current && !busy.current,
    onClose: () => onClose(false), onDelete,
    description: "Your changes to this highlight will be lost.",
  });
  async function prepare() {
    if(busy.current||state.pending||state.unknown||stale||!connected||!current)return;
    const started=epoch.current,id=highlightId;busy.current=true;setWorking(true);setRevision(null);setError('');
    try {
      const result=await onPrepare(id);if(!alive.current)return;
      const now=latest.current;
      if(started!==epoch.current||!now.connected||now.stale||now.highlightId!==id||!find(now.draft,id)||JSON.stringify(result.draft)!==JSON.stringify(now.draft))throw Error('Review the current Highlight before saving.');
      if(result.highlight.id!==id||!find(result.draft,id))throw Error('The Highlight is unavailable. Cancel and choose a visible Highlight.');
      setSnapshot(structuredClone(result.draft));setBefore(validateDemoHighlightSave(result.before));setRevision(result.revision);onReview();
    }catch(reason){if(alive.current)setError(reason instanceof Error?reason.message:'The Highlight could not be reviewed.');}
    finally{busy.current=false;if(alive.current)setWorking(false);}
  }
  useEffect(()=>{
    alive.current=true;
    const mountedEpoch=epoch.current;
    // React development mode replays setup/cleanup. Start only the surviving
    // mount's read so its own cleanup cannot invalidate the initial result.
    queueMicrotask(()=>{if(alive.current&&mountedEpoch===epoch.current)void prepare();});
    return()=>{alive.current=false;epoch.current++;};
  },[]);
  useEffect(()=>{const old=previousContext.current;previousContext.current={highlightId,connected,stale};if(old.highlightId!==highlightId||old.connected!==connected||old.stale!==stale){epoch.current++;if(!state.pending&&!state.unknown)setRevision(null);}},[highlightId,connected,stale]);
  useEffect(()=>{setValue(previous=>({...previous,rect:{...rect}}));setNumbers(ctaRectPercentages(rect));},[rect.x,rect.y,rect.width,rect.height]);
  function submit(){
    if(locked||busy.current||stale||!connected||needsReview||!current||!before||noChange)return;
    setErrors(parsed.errors);
    if(!parsed.value){const field=parsed.errors.title?'name':parsed.errors.tooltip?'tooltip':ctaRectFields.find(key=>parsed.errors[key]);requestAnimationFrame(()=>document.getElementById(`demo-highlight-${field}`)?.focus());return;}
    busy.current=true;setWorking(true);setError('');
    void onSave(highlightId,structuredClone(before),structuredClone(parsed.value),revision).then(()=>{if(alive.current){confirmed.current=true;onClose(true);}}).catch(reason=>{if(alive.current)setError(reason instanceof Error?reason.message:'The Highlight could not be saved.');}).finally(()=>{busy.current=false;if(alive.current)setWorking(false);});
  }
  return <DraftEditorInspector kind="demo" onDemand open suspended={false} showCloseAction={false}
    title={state.unknown ? 'Save not confirmed' : 'Highlight settings'} trigger={trigger}
    finalFocus={()=>confirmed.current?false:invoker.current?.isConnected&&!invoker.current.matches(':disabled,[aria-disabled="true"]')&&invoker.current.getClientRects().length?invoker.current:document.getElementById('demo-selected-heading')}
    onOpenChange={exit.onOpenChange}
    footer={<footer className="demo-guide-settings-footer demo-highlight-settings-footer">
      <IconButton label="Delete Highlight" variant="danger" disabled={locked||stale||!connected||!current} onClick={exit.onDelete}><Trash2 /></IconButton>
      {state.unknown ? <IconButton label="Check save status" disabled={state.pending} onClick={onCheck}><RefreshCw /></IconButton>
        : needsReview ? <IconButton label={working?'Checking Highlight…':'Refresh Highlight'} disabled={stale||locked||!connected||!current} onClick={()=>void prepare()}><RefreshCw /></IconButton>
        : <IconButton label={locked?'Saving…':'Save Highlight'} disabled={stale||locked||!connected||!current||noChange} onClick={submit}><Save /></IconButton>}
    </footer>}>
    <div className="demo-highlight-dialog">
      <DemoHighlightFields compact value={value} errors={errors} disabled={stale||locked||!current}
        onChange={next=>{setValue(next);setErrors(previous=>({...previous,title:undefined,tooltip:undefined}));}}/>
      {!current&&<p className="form-error" role="alert">This Highlight is no longer available.</p>}
      {stale&&<p role="status">Reopen settings from the current draft.</p>}
      {!connected&&!state.unknown&&<p role="status">Reconnect to save. Your changes are kept here.</p>}
      {changed&&current&&<p role="status">The Highlight changed. Refresh before saving.</p>}
      {state.unknown&&<p role="status">Check whether your changes saved before continuing.</p>}
      {(error||state.error)&&<p className="form-error" role="alert">{error||state.error}</p>}
    </div>
    {exit.confirmation}
  </DraftEditorInspector>;
}
