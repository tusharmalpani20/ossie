import './demo-cta-dialog.css';
import './demo-highlight-dialog.css';
import { useEffect, useRef, useState } from 'react';
import { validateDemoHighlightSave, type DemoDraft, type DemoHighlight, type DemoHighlightSave } from '@ossie/shared';
import { Button } from '@ossie/ui/components/button';
import { Dialog, DialogContent, DialogTitle, DialogDescription } from '@ossie/ui/components/dialog';
import { DemoHighlightFields } from './DemoHighlightFields';
import { ctaRectFields, ctaRectPercentages, parseCtaRectPercentages, type CtaRectField } from './demo-cta-save-input';
import { parseHighlightFields, type HighlightFieldErrors } from './demo-highlight-input';
import type { StructureView } from './draft-structure-controller';
const find = (draft: DemoDraft, id: string) => draft.chapters.flatMap(c=>c.screens).flatMap(s=>s.overlays).find((o):o is DemoHighlight=>o.id===id&&o.type==='highlight');
const bundle = (highlight: DemoHighlight) => validateDemoHighlightSave({title:highlight.title,tooltip:highlight.tooltip,rect:highlight.rect,style:highlight.style,intensity:highlight.intensity,color:highlight.color});
export function DemoHighlightSaveDialog({draft,highlightId,rect,state,stale,connected,onRect,onPrepare,onSave,onCheck,onReview,onClose}: {
  draft: DemoDraft; highlightId: string; rect: DemoHighlight['rect']; state: StructureView; stale: boolean; connected: boolean;
  onRect: (rect: DemoHighlight['rect'])=>void;
  onPrepare: (id:string)=>Promise<{draft:DemoDraft;highlight:DemoHighlight;before:DemoHighlightSave;revision:number}>;
  onSave: (id:string,before:DemoHighlightSave,after:DemoHighlightSave,revision:number)=>Promise<void>;
  onCheck:()=>void;onReview:()=>void;onClose:(saved?:boolean)=>void;
}) {
  const current=find(draft,highlightId);
  const [snapshot,setSnapshot]=useState(()=>structuredClone(draft)),[before,setBefore]=useState<DemoHighlightSave|null>(()=>current?bundle(current):null);
  const [value,setValue]=useState<DemoHighlightSave>(()=>current?{...bundle(current),rect:{...rect}}:{title:'',tooltip:'',rect:{...rect},style:'outline',intensity:'medium',color:'highlight'});
  const [numbers,setNumbers]=useState(()=>ctaRectPercentages(rect)),[revision,setRevision]=useState<number|null>(null);
  const [errors,setErrors]=useState<HighlightFieldErrors>({}),[error,setError]=useState(''),[working,setWorking]=useState(false);
  const alive=useRef(true),busy=useRef(false),epoch=useRef(0),heading=useRef<HTMLHeadingElement>(null);
  const latest=useRef({draft,highlightId,connected,stale});latest.current={draft,highlightId,connected,stale};
  const previousContext=useRef({highlightId,connected,stale});
  const locked=working||state.pending||state.unknown,changed=JSON.stringify(snapshot)!==JSON.stringify(draft);
  const needsReview=changed||state.conflict||revision===null||!!state.error;
  const parsed=parseHighlightFields(value,numbers),noChange=!!before&&!!parsed.value&&JSON.stringify(before)===JSON.stringify(parsed.value);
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
  useEffect(()=>{alive.current=true;void prepare();return()=>{alive.current=false;epoch.current++;};},[]);
  useEffect(()=>{const old=previousContext.current;previousContext.current={highlightId,connected,stale};if(old.highlightId!==highlightId||old.connected!==connected||old.stale!==stale){epoch.current++;if(!state.pending&&!state.unknown)setRevision(null);}},[highlightId,connected,stale]);
  useEffect(()=>{if(locked)heading.current?.focus();},[locked]);
  useEffect(()=>{setValue(previous=>({...previous,rect:{...rect}}));setNumbers(ctaRectPercentages(rect));},[rect.x,rect.y,rect.width,rect.height]);
  function number(key:CtaRectField,text:string){const next={...numbers,[key]:text};setNumbers(next);setErrors(previous=>({...previous,[key]:undefined}));const result=parseCtaRectPercentages(next,value.rect);if(result.rect)onRect(result.rect);}
  function submit(){
    if(locked||busy.current||stale||!connected||needsReview||!current||!before||noChange)return;
    setErrors(parsed.errors);
    if(!parsed.value){const field=parsed.errors.title?'name':parsed.errors.tooltip?'tooltip':ctaRectFields.find(key=>parsed.errors[key]);requestAnimationFrame(()=>document.getElementById(`demo-highlight-${field}`)?.focus());return;}
    busy.current=true;setWorking(true);setError('');
    void onSave(highlightId,structuredClone(before),structuredClone(parsed.value),revision).then(()=>{if(alive.current)onClose(true);}).catch(reason=>{if(alive.current)setError(reason instanceof Error?reason.message:'The Highlight could not be saved.');}).finally(()=>{busy.current=false;if(alive.current)setWorking(false);});
  }
  return <Dialog open onOpenChange={open=>{if(!open&&!locked&&!busy.current)onClose(false);}}>
    <DialogContent className="demo-guide-insert-dialog demo-cta-dialog demo-highlight-dialog" initialFocus={heading} showCloseButton={!locked} finalFocus={()=>false}>
      <div className="demo-ordering-heading"><DialogTitle ref={heading} tabIndex={-1}>{state.unknown?'Highlight Save not confirmed':'Edit Highlight'}</DialogTitle><DialogDescription>{current?.title??'Unavailable Highlight'} · Proposed settings · Not saved</DialogDescription></div>
      <div className="demo-ordering-review">
        {state.unknown&&<div className="demo-highlight-state" role="status"><strong>Check before editing</strong><p>The outcome is unconfirmed. Your proposed fields are retained. Checking does not send another Save.</p></div>}
        {!locked&&current&&needsReview&&<div className="demo-highlight-state" role="alert"><strong>{state.error?'Proposal kept':'Fresh review needed'}</strong><p>Review the current Highlight before saving. Your proposed fields are retained.</p></div>}
        <DemoHighlightFields value={value} numbers={numbers} errors={errors} disabled={stale||locked||!current} onChange={next=>{setValue(next);setErrors(previous=>({...previous,title:undefined,tooltip:undefined}));}} onNumber={number}/>
        {!current&&<p className="form-error" role="alert">The Highlight or its Screen is unavailable. Cancel and choose a visible Highlight.</p>}
        {stale&&<p role="status">This proposal belongs to an earlier Draft. Check any unconfirmed outcome before reopening.</p>}
        {!connected&&!state.unknown&&<p role="status">Reconnect and review the current Highlight. Your proposed fields are retained.</p>}
        {changed&&current&&<div className="demo-reviewed-gap"><strong>Current saved Highlight for comparison</strong><p>{current.title}</p><p className="demo-highlight-literal">{current.tooltip||'No tooltip'}</p><p>{current.style} · {current.intensity} · {current.color}</p><p>{ctaRectFields.map(key=>`${key.toUpperCase()} ${ctaRectPercentages(current.rect)[key]}%`).join(' · ')}</p></div>}
        {noChange&&!locked&&revision!==null&&!changed&&<p role="status">The proposed settings match the reviewed Highlight.</p>}

        {(error||state.error)&&<p className="form-error" role="alert">{error||state.error}</p>}
      </div>
      <div className="demo-dialog-actions demo-ordering-actions"><Button variant="neutral" disabled={locked} onClick={()=>onClose(false)}>Cancel</Button>{state.unknown?<Button disabled={state.pending} onClick={onCheck}>{state.pending?'Checking outcome…':'Check Highlight outcome'}</Button>:needsReview?<Button disabled={stale||locked||!connected||!current} onClick={()=>void prepare()}>{working||state.pending?'Reviewing Highlight…':state.error?'Retry review':'Review current Highlight'}</Button>:<Button disabled={stale||locked||!connected||!current||noChange} onClick={submit}>{working||state.pending?revision===null?'Reviewing Highlight…':'Saving Highlight…':'Save Highlight'}</Button>}</div>
    </DialogContent>
  </Dialog>;
}
