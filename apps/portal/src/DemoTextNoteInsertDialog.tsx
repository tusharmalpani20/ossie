import './demo-cta-dialog.css';
import { useEffect, useRef, useState } from 'react';
import { validateDemoTextNoteInput, type DemoDraft, type DemoTextNoteInput, type DemoTextNotePlacement } from '@ossie/shared';
import { IconButton } from '@ossie/ui/components/icon-button';
import { ArrowLeft, Plus, RefreshCw } from 'lucide-react';
import { DraftEditorInspector } from './DraftEditorInspector';
import { Field } from '@ossie/ui/components/field';
import { Input } from '@ossie/ui/components/input';
import type { StructureView } from './draft-structure-controller';
import { assertTextNoteInsertionReview, textNoteEndContext, textNoteReviewKey, type DemoTextNoteInsertionReview } from './demo-text-note-dialog-review';

export function DemoTextNoteInsertDialog({draft,screenId,rect,state,stale,connected,imageReady,onRetryImage,onPrepare,onCreate,onCheck,onReview,onClose,returnTarget}: {
  draft: DemoDraft; screenId: string; rect: DemoTextNoteInput['rect']; state: StructureView; stale: boolean; connected: boolean; imageReady: boolean;
  onRetryImage: () => void;
  onPrepare: (placement: DemoTextNotePlacement) => Promise<DemoTextNoteInsertionReview>;
  onCreate: (input: DemoTextNoteInput, placement: DemoTextNotePlacement, revision: number) => Promise<void>;
  onCheck: () => void; onReview: () => void; onClose: (saved?: boolean) => void;
  returnTarget?: HTMLElement|null;
}) {
  const identity = useRef(screenId), id = identity.current;
  const [snapshot,setSnapshot] = useState(()=>structuredClone(draft));
  const [placement,setPlacement] = useState<DemoTextNotePlacement|null>(()=>textNoteEndContext(draft,id).placement);
  const [revision,setRevision] = useState<number|null>(null);
  const [title,setTitle] = useState(''), [nameError,setNameError] = useState('');
  const [error,setError] = useState(''), [working,setWorking] = useState(false), [preparing,setPreparing] = useState(false);
  const alive = useRef(true), busy = useRef(false), confirmed = useRef(false), epoch = useRef(0);
  const invoker = useRef(document.activeElement instanceof HTMLElement?document.activeElement:null);
  const input = useRef<HTMLInputElement>(null);
  const trigger = useRef<HTMLButtonElement|null>(null);
  const current = textNoteEndContext(draft,id);
  const latest = useRef({draft,screenId,connected,imageReady,stale,present:!!current.screen});
  const next = {draft,screenId,connected,imageReady,stale,present:!!current.screen};
  // Fence disconnect/reconnect and owner retirement during an asynchronous review,
  // including transitions that arrive before React effects run.
  if (latest.current.screenId!==screenId || latest.current.connected!==connected || latest.current.stale!==stale || latest.current.imageReady!==imageReady || latest.current.present!==next.present) epoch.current++;
  latest.current = next;
  const targetChanged = screenId!==id, changed = textNoteReviewKey(snapshot)!==textNoteReviewKey(draft);
  const locked = state.unknown || (!preparing && (working || state.pending));
  const needsReview = changed || state.conflict || revision===null || targetChanged;

  async function prepare() {
    if (busy.current || state.pending || state.unknown || stale || !connected || !imageReady || targetChanged || !current.placement) return;
    const started = epoch.current;
    busy.current=true; setWorking(true); setPreparing(true); setError(''); setRevision(null);
    try {
      const result = structuredClone(await onPrepare({...current.placement}));
      if (!alive.current) return;
      const now = latest.current;
      if (started!==epoch.current || !now.connected || !now.imageReady || now.stale || now.screenId!==id || !now.present)
        throw Error('The Draft context changed. Review the current Screen before adding a Text note.');
      assertTextNoteInsertionReview(result,now.draft,id);
      setSnapshot(result.draft); setPlacement({...result.placement}); setRevision(result.revision); onReview();
    } catch (reason) { if (alive.current) setError(reason instanceof Error?reason.message:'The Text note position could not be reviewed.'); }
    finally { busy.current=false; if (alive.current) { setWorking(false); setPreparing(false); } }
  }
  useEffect(()=>{
    alive.current=true;
    const mountedEpoch=epoch.current;
    // Development StrictMode replays effects; only the surviving mount starts its read.
    queueMicrotask(()=>{if(alive.current&&mountedEpoch===epoch.current)void prepare();});
    return ()=>{alive.current=false; epoch.current++;};
  },[]);
  useEffect(()=>{if ((!connected||!imageReady||stale||targetChanged)&&!state.pending&&!state.unknown) setRevision(null);},[connected,imageReady,stale,targetChanged,state.pending,state.unknown]);
  useEffect(()=>{if(locked)return;const frame=requestAnimationFrame(()=>{const active=document.activeElement;if(!input.current?.disabled&&(!active?.closest('.document-editor-inspector')||active.matches('[data-slot=dialog-title]')))input.current?.focus();});return()=>cancelAnimationFrame(frame);},[locked]);
  function submit() {
    if (busy.current || locked || stale || !connected || !imageReady || needsReview || !placement || !current.screen || revision===null) return;
    // A valid unit rectangle isolates the shared Name grammar from placement errors.
    // Creation normalization and Unicode limits remain owned by the shared validator.
    try { validateDemoTextNoteInput({title,rect:{x:0,y:0,width:1,height:1}}); }
    catch { setNameError('Enter a name using 1–1,000 characters without unsupported characters.'); input.current?.focus(); return; }
    let proposal: DemoTextNoteInput;
    try { proposal=validateDemoTextNoteInput({title,rect:{...rect}}); }
    catch { setError('Review the source rectangle before adding a Text note.'); return; }
    busy.current=true; setWorking(true); setError('');
    void onCreate(proposal,{...placement},revision).then(()=>{
      if (alive.current) { confirmed.current=true; onClose(true); }
    }).catch(reason=>{if (alive.current) { setRevision(null); setError(reason instanceof Error?reason.message:'The Text note could not be added.'); }})
      .finally(()=>{busy.current=false; if (alive.current) setWorking(false);});
  }
  return <DraftEditorInspector kind="demo" onDemand open suspended={false} showCloseAction={false}
    title={state.unknown?'Save not confirmed':'Add Text note'} trigger={trigger}
    onOpenChange={open=>{if(!open&&!locked&&!busy.current)onClose(false);}}
    initialFocus={()=>input.current}
    finalFocus={()=>{
      if(confirmed.current)return false;
      const target=returnTarget??invoker.current;
      requestAnimationFrame(()=>{if(target?.isConnected&&!target.matches(':disabled,[aria-disabled="true"]')&&target.getClientRects().length)target.focus();else document.getElementById('demo-selected-heading')?.focus();});
      return false;
    }}
    footer={<footer className="demo-overlay-settings-footer">
      <IconButton label="Cancel" variant="neutral" disabled={locked} onClick={()=>onClose(false)}><ArrowLeft/></IconButton>
      {state.unknown?<IconButton label="Check Text note status" disabled={state.pending} onClick={onCheck}><RefreshCw/></IconButton>
        :needsReview?<IconButton label={working?'Checking…':'Refresh Text note'} disabled={locked||preparing||stale||!connected||!imageReady||targetChanged||!current.screen} onClick={()=>void prepare()}><RefreshCw/></IconButton>
        :<IconButton label={locked?'Adding Text note…':'Add Text note'} disabled={locked||stale||!connected||!imageReady||!current.screen} onClick={submit}><Plus/></IconButton>}
    </footer>}>
    <div className="demo-overlay-settings">
      <Field id="demo-new-text-note-name" label="Title" error={nameError}>
        <Input id="demo-new-text-note-name" ref={input} required maxLength={1000} value={title} disabled={stale||locked||targetChanged} aria-invalid={!!nameError}
          aria-describedby={nameError?'demo-new-text-note-name-error':undefined} onChange={event=>{setTitle(event.target.value);setNameError('');}}/>
      </Field>
      {!current.screen&&<p role="alert" className="form-error">This Screen is no longer available.</p>}
      {targetChanged&&<p role="alert" className="form-error">The selected Screen changed. Reopen the Text note.</p>}
      {stale&&<p role="status">Reopen the Text note from the current draft.</p>}
      {!imageReady&&!state.unknown&&<div role="status"><p>Load the screenshot to continue.</p><IconButton label="Retry screenshot" disabled={locked||stale||!connected||targetChanged||!current.screen} onClick={onRetryImage}><RefreshCw/></IconButton></div>}
      {!connected&&!state.unknown&&<p role="status">Reconnect to save. Your changes are kept here.</p>}
      {!locked&&changed&&<p role="status">The Screen changed. Refresh before adding.</p>}
      {state.unknown&&<p role="status">Check whether the Text note was added before continuing.</p>}
      {(error||state.error)&&<p role="alert" className="form-error">{error||state.error}</p>}
    </div>
  </DraftEditorInspector>;
}
