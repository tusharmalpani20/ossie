import './demo-cta-dialog.css';
import { useEffect, useRef, useState } from 'react';
import { validateDemoTextNoteInput, type DemoDraft, type DemoTextNoteInput, type DemoTextNotePlacement } from '@ossie/shared';
import { Button } from '@ossie/ui/components/button';
import { Dialog, DialogContent, DialogTitle, DialogDescription } from '@ossie/ui/components/dialog';
import { Field } from '@ossie/ui/components/field';
import { Input } from '@ossie/ui/components/input';
import type { StructureView } from './draft-structure-controller';
import { assertTextNoteInsertionReview, textNoteEndContext, textNoteReviewKey, type DemoTextNoteInsertionReview } from './demo-text-note-dialog-review';

export function DemoTextNoteInsertDialog({draft,screenId,rect,state,stale,connected,imageReady,onRetryImage,onPrepare,onCreate,onCheck,onReview,onClose}: {
  draft: DemoDraft; screenId: string; rect: DemoTextNoteInput['rect']; state: StructureView; stale: boolean; connected: boolean; imageReady: boolean;
  onRetryImage: () => void;
  onPrepare: (placement: DemoTextNotePlacement) => Promise<DemoTextNoteInsertionReview>;
  onCreate: (input: DemoTextNoteInput, placement: DemoTextNotePlacement, revision: number) => Promise<void>;
  onCheck: () => void; onReview: () => void; onClose: (saved?: boolean) => void;
}) {
  const identity = useRef(screenId), id = identity.current;
  const [snapshot,setSnapshot] = useState(()=>structuredClone(draft));
  const [placement,setPlacement] = useState<DemoTextNotePlacement|null>(()=>textNoteEndContext(draft,id).placement);
  const [revision,setRevision] = useState<number|null>(null);
  const [title,setTitle] = useState(''), [nameError,setNameError] = useState('');
  const [error,setError] = useState(''), [working,setWorking] = useState(false);
  const alive = useRef(true), busy = useRef(false), confirmed = useRef(false), epoch = useRef(0);
  const heading = useRef<HTMLHeadingElement>(null), input = useRef<HTMLInputElement>(null);
  const trigger = useRef(document.activeElement as HTMLElement|null);
  const current = textNoteEndContext(draft,id), reviewed = textNoteEndContext(snapshot,id);
  const latest = useRef({draft,screenId,connected,imageReady,stale,present:!!current.screen});
  const next = {draft,screenId,connected,imageReady,stale,present:!!current.screen};
  // Fence disconnect/reconnect and owner retirement during an asynchronous review,
  // including transitions that arrive before React effects run.
  if (latest.current.screenId!==screenId || latest.current.connected!==connected || latest.current.stale!==stale || latest.current.imageReady!==imageReady || latest.current.present!==next.present) epoch.current++;
  latest.current = next;
  const targetChanged = screenId!==id, changed = textNoteReviewKey(snapshot)!==textNoteReviewKey(draft);
  const locked = working || state.pending || state.unknown;
  const needsReview = changed || state.conflict || revision===null || targetChanged;

  async function prepare() {
    if (busy.current || state.pending || state.unknown || stale || !connected || !imageReady || targetChanged || !current.placement) return;
    const started = epoch.current;
    busy.current=true; setWorking(true); setError(''); setRevision(null);
    try {
      const result = structuredClone(await onPrepare({...current.placement}));
      if (!alive.current) return;
      const now = latest.current;
      if (started!==epoch.current || !now.connected || !now.imageReady || now.stale || now.screenId!==id || !now.present)
        throw Error('The Draft context changed. Review the current Screen before adding a Text note.');
      assertTextNoteInsertionReview(result,now.draft,id);
      setSnapshot(result.draft); setPlacement({...result.placement}); setRevision(result.revision); onReview();
    } catch (reason) { if (alive.current) setError(reason instanceof Error?reason.message:'The Text note position could not be reviewed.'); }
    finally { busy.current=false; if (alive.current) setWorking(false); }
  }
  useEffect(()=>{alive.current=true; void prepare(); return ()=>{alive.current=false; epoch.current++;};},[]);
  useEffect(()=>{if ((!connected||!imageReady||stale||targetChanged)&&!state.pending&&!state.unknown) setRevision(null);},[connected,imageReady,stale,targetChanged,state.pending,state.unknown]);
  useEffect(()=>{if (locked) heading.current?.focus();},[locked]);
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
  function gap(value: typeof current, label: string) {
    const previous=value.screen?.overlays.at(-1);
    return <div className="demo-reviewed-gap"><strong>{label}</strong><p>{previous?`After “${previous.title}”`:'First Overlay'} · At the end of this Screen’s Overlays</p></div>;
  }
  return <Dialog open onOpenChange={open=>{if (!open&&!locked&&!busy.current) onClose(false);}}>
    <DialogContent className="demo-guide-insert-dialog demo-cta-dialog" initialFocus={heading} showCloseButton={!locked}
      finalFocus={()=>confirmed.current?false:trigger.current?.isConnected&&trigger.current.getClientRects().length?trigger.current:document.getElementById('demo-selected-heading')}>
      <div className="demo-ordering-heading"><DialogTitle ref={heading} tabIndex={-1}>{state.unknown?'Text note insertion not confirmed':'Add Text note'}</DialogTitle>
        <DialogDescription>{reviewed.screen?.title??'Unavailable Screen'} · Proposed note · Not added</DialogDescription></div>
      <div className="demo-ordering-review">
        <Field id="demo-new-text-note-name" label="Name (required)" help={`Use a visible name that identifies this caption. ${[...title].length}/1,000 characters.`} error={nameError}>
          <Input id="demo-new-text-note-name" ref={input} required value={title} disabled={stale||locked||targetChanged} aria-invalid={!!nameError}
            aria-describedby={`demo-new-text-note-name-help${nameError?' demo-new-text-note-name-error':''}`} onChange={event=>{setTitle(event.target.value);setNameError('');}} />
        </Field>
        <div className="demo-reviewed-gap"><strong>Initial body is empty</strong><p>The new note starts with an empty paragraph. After adding it, edit the name and rich body with autosave.</p></div>
        <div className="demo-reviewed-gap"><strong>Reviewed source position</strong><p>X {(rect.x*100).toFixed(1)}% · Y {(rect.y*100).toFixed(1)}% · Width {(rect.width*100).toFixed(1)}% · Height {(rect.height*100).toFixed(1)}%</p></div>
        {gap(reviewed,changed?'Original reviewed Overlay position':'Reviewed Overlay position')}
        {!current.screen&&<p role="alert" className="form-error">The owning Screen is unavailable. Cancel and choose a visible Screen.</p>}
        {targetChanged&&<p role="alert" className="form-error">The selected Screen changed. Cancel and open a new Text note review.</p>}
        {stale&&<p role="status">This proposal belongs to an earlier Draft. Check any unconfirmed outcome before reopening.</p>}
        {!imageReady&&!state.unknown&&<div role="status"><p>Load or retry this Screen’s screenshot before reviewing or adding. Your proposed name and rectangle are retained.</p><Button variant="neutral" disabled={locked||stale||!connected||targetChanged||!current.screen} onClick={onRetryImage}>Retry screenshot</Button></div>}
        {!connected&&!state.unknown&&<p role="status">Reconnect and review the current order. Your proposed name and rectangle are retained.</p>}
        {!locked&&current.screen&&needsReview&&<div className="form-error demo-move-stale-review" role="alert"><p>Review the current Draft before adding. Your proposed name and rectangle are retained.</p>
          {changed&&gap(current,'Current order for fresh review')}<Button variant="neutral" disabled={stale||!connected||!imageReady||targetChanged} onClick={()=>void prepare()}>Review current position</Button></div>}
        {state.unknown&&<p role="status">Check this exact attempt before continuing. Checking does not send another Add.</p>}
        {(error||state.error)&&<p role="alert" className="form-error">{error||state.error}</p>}
      </div>
      <div className="demo-dialog-actions demo-ordering-actions"><Button variant="neutral" disabled={locked} onClick={()=>onClose(false)}>Cancel</Button>
        {/* The original submission Promise stays open through uncertainty; only a running GET locks Check. */}
        {state.unknown?<Button disabled={state.pending} onClick={onCheck}>{state.pending?'Checking outcome…':'Check Text note outcome'}</Button>:
          <Button disabled={locked||stale||!connected||!imageReady||needsReview||!current.screen} onClick={submit}>{working||state.pending?revision===null?'Reviewing position…':'Adding Text note…':'Add Text note'}</Button>}
      </div>
    </DialogContent>
  </Dialog>;
}
