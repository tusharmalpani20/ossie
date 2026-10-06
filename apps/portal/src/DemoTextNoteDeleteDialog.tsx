import './demo-cta-dialog.css';
import { useEffect, useRef, useState } from 'react';
import type { DemoDraft } from '@ossie/shared';
import { Button } from '@ossie/ui/components/button';
import { Dialog, DialogContent, DialogTitle, DialogDescription } from '@ossie/ui/components/dialog';
import { DocumentBodyRenderer } from './DocumentBodyRenderer';
import type { StructureView } from './draft-structure-controller';
import { assertTextNoteDeletionReview, textNoteContext, textNoteReviewKey, type DemoTextNoteDeletionReview } from './demo-text-note-dialog-review';

export type { DemoTextNoteDeletionReview } from './demo-text-note-dialog-review';
export function DemoTextNoteDeleteDialog({draft,noteId,state,stale,connected,onPrepare,onDelete,onCheck,onReview,onClose}: {
  draft: DemoDraft; noteId: string; state: StructureView; stale: boolean; connected: boolean;
  onPrepare: (id: string) => Promise<DemoTextNoteDeletionReview>;
  onDelete: (review: DemoTextNoteDeletionReview) => Promise<void>;
  onCheck: () => void; onReview: () => void; onClose: () => void;
}) {
  // One mounted destructive review retains one identity and permanent source Screen.
  const identity = useRef({id:noteId,screenId:textNoteContext(draft,noteId).screen?.id}), id=identity.current.id;
  const [snapshot,setSnapshot] = useState(()=>structuredClone(draft));
  const [placement,setPlacement] = useState(()=>textNoteContext(draft,id).placement);
  const [revision,setRevision] = useState<number|null>(null);
  const [working,setWorking] = useState(false), [error,setError] = useState('');
  const alive = useRef(true), busy = useRef(false), confirmed = useRef(false), epoch = useRef(0);
  const heading = useRef<HTMLHeadingElement>(null), trigger = useRef(document.activeElement as HTMLElement|null);
  const selected=textNoteContext(snapshot,id), current=textNoteContext(draft,id);
  const latest=useRef({draft,noteId,connected,stale,screenId:current.screen?.id});
  const next={draft,noteId,connected,stale,screenId:current.screen?.id};
  // Synchronous transitions prevent a late preparation crossing disconnect/reconnect,
  // selection, owner disappearance or generation retirement before effects run.
  if (latest.current.noteId!==noteId || latest.current.connected!==connected || latest.current.stale!==stale || latest.current.screenId!==next.screenId) epoch.current++;
  latest.current=next;
  const targetChanged=noteId!==id||current.screen?.id!==identity.current.screenId;
  const changed=textNoteReviewKey(snapshot)!==textNoteReviewKey(draft);
  const locked=working||state.pending||state.unknown;
  const needsReview=changed||state.conflict||revision===null||targetChanged;
  async function prepare() {
    if (busy.current||state.pending||state.unknown||stale||!connected||targetChanged||!current.note||!identity.current.screenId) return;
    const started=epoch.current; busy.current=true; setWorking(true); setError(''); setRevision(null);
    try {
      const result=structuredClone(await onPrepare(id));
      if (!alive.current) return;
      const now=latest.current;
      if (started!==epoch.current||!now.connected||now.stale||now.noteId!==id||now.screenId!==identity.current.screenId)
        throw Error('The Draft context changed. Review the current Text note before deleting.');
      assertTextNoteDeletionReview(result,now.draft,id,identity.current.screenId);
      setSnapshot(result.draft); setPlacement({...result.placement}); setRevision(result.revision); onReview();
    } catch (reason) { if (alive.current) setError(reason instanceof Error?reason.message:'The Text note could not be reviewed.'); }
    finally { busy.current=false; if (alive.current) setWorking(false); }
  }
  useEffect(()=>{alive.current=true; void prepare(); return ()=>{alive.current=false;epoch.current++;};},[]);
  useEffect(()=>{if ((!connected||stale||targetChanged)&&!state.unknown&&!state.pending) setRevision(null);},[connected,stale,targetChanged,state.unknown,state.pending]);
  useEffect(()=>{if (locked) heading.current?.focus();},[locked]);
  function submit() {
    if (busy.current||locked||stale||!connected||needsReview||revision===null||!placement||!current.note||!selected.note) return;
    busy.current=true; setWorking(true); setError('');
    // Never normalize retained Name/body or rebuild from plain text: the immutable
    // receipt binds the full literal note, including formatting and safe-link marks.
    void onDelete({draft:structuredClone(snapshot),note:structuredClone(selected.note),placement:{...placement},revision}).then(()=>{
      if (alive.current) { confirmed.current=true;onClose(); }
    }).catch(reason=>{if (alive.current) {setRevision(null);setError(reason instanceof Error?reason.message:'The Text note could not be deleted.');}})
      .finally(()=>{busy.current=false;if (alive.current) setWorking(false);});
  }
  function describe(value: DemoDraft, label: string) {
    const target=textNoteContext(value,id);
    if (!target.note||!target.placement||!target.screen||!target.chapter) return null;
    const name=(neighbour:string|null)=>target.screen!.overlays.find(overlay=>overlay.id===neighbour)?.title??'Unavailable Overlay';
    return <div className="demo-reviewed-gap demo-deletion-snapshot"><h3>{label}</h3>
      <p>{value.title} · {target.chapter.title}</p><p><strong>Screen:</strong> {target.screen.title}</p>
      <p>{target.placement.previousOverlayId?`After “${name(target.placement.previousOverlayId)}”`:'At the Screen’s Overlay start'}{target.placement.nextOverlayId?` · Before “${name(target.placement.nextOverlayId)}”`:' · At the Screen’s Overlay end'}</p>
      <p><strong>Name:</strong> <span className="demo-guide-body">{target.note.title}</span></p>
      <p><strong>Source position:</strong> X {target.note.rect.x*100}% · Y {target.note.rect.y*100}% · Width {target.note.rect.width*100}% · Height {target.note.rect.height*100}%</p>
      <div role="region" tabIndex={0} aria-label={`${label}: ${target.note.title} rich body`}><strong>Rich body:</strong><DocumentBodyRenderer body={target.note.body}/></div>
    </div>;
  }
  return <Dialog open onOpenChange={open=>{if (!open&&!locked&&!busy.current) onClose();}}>
    <DialogContent className="demo-screen-move-dialog demo-guide-delete-dialog demo-cta-dialog" initialFocus={heading} showCloseButton={!locked}
      finalFocus={()=>confirmed.current?false:trigger.current?.isConnected&&trigger.current.getClientRects().length?trigger.current:document.getElementById('demo-selected-heading')}>
      <div className="demo-ordering-heading"><DialogTitle ref={heading} tabIndex={-1}>{state.unknown?'Text note deletion not confirmed':changed||state.conflict?'The Text note changed':'Delete Text note?'}</DialogTitle>
        <DialogDescription>{state.unknown?'The original review stays locked until this attempt’s outcome is known.':`Remove “${selected.note?.title??'Unavailable Text note'}” from this Draft.`}</DialogDescription></div>
      <div className="demo-ordering-review">
        <div className={`demo-deletion-snapshots${!locked&&needsReview&&current.note&&changed?' demo-deletion-comparing':''}`}>
          {describe(snapshot,changed?'Original reviewed Text note':'Full Text note to remove')}
          {!locked&&needsReview&&current.note&&changed&&describe(draft,'Current Text note for fresh review')}
        </div>
        <p>The full name, rich body and rectangle stay retained for Undo and history.</p>
        {!locked&&targetChanged&&<p role="alert" className="form-error">The selected Text note or its Screen changed. Cancel and open a new deletion review.</p>}
        {!locked&&!current.note&&<p role="alert" className="form-error">This Text note is no longer available. Cancel and choose another note.</p>}
        {!connected&&!state.unknown&&<p role="status">Reconnect and review the current Text note before deleting. Your full review is retained.</p>}
        {!locked&&needsReview&&current.note&&<div role="alert" className="form-error demo-move-stale-review"><p>{changed||state.conflict?'The Text note or reviewed Screen context changed. Review the current full note before confirming again.':'Review the current Text note before confirming deletion.'}</p>
          <Button variant="neutral" disabled={stale||!connected||targetChanged} onClick={()=>void prepare()}>Review current Text note</Button></div>}
        {stale&&<p role="status">This review belongs to an earlier Draft. Resolve any unknown outcome before reopening.</p>}
        {(error||state.error)&&<p role="alert" className="form-error">{error||state.error}</p>}
        {state.unknown&&<p role="status">Name, body, position and dismissal are paused until the outcome is known. Checking does not send another Delete.</p>}
      </div>
      <div className="demo-dialog-actions demo-ordering-actions"><Button variant="neutral" disabled={locked} onClick={onClose}>Cancel</Button>
        {/* The original submission Promise stays open through uncertainty; only a running GET locks Check. */}
        {state.unknown?<Button disabled={state.pending} onClick={onCheck}>{state.pending?'Checking deletion…':'Check deletion outcome'}</Button>:
          <Button variant="danger" disabled={locked||stale||!connected||needsReview||!current.note} onClick={submit}>{state.pending||working?revision===null?'Reviewing Text note…':'Deleting Text note…':'Delete Text note'}</Button>}
      </div>
    </DialogContent>
  </Dialog>;
}
