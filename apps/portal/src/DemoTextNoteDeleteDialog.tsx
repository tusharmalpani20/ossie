import "./demo-dialog-anatomy.css";
import './demo-cta-dialog.css';
import { useEffect, useRef, useState } from 'react';
import type { DemoDraft } from '@ossie/shared';
import { IconButton } from '@ossie/ui/components/icon-button';
import { ArrowLeft, RefreshCw, Trash2 } from 'lucide-react';
import { Dialog, DialogContent, DialogTitle, DialogDescription } from '@ossie/ui/components/dialog';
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
  useEffect(()=>{alive.current=true;const mountedEpoch=epoch.current;queueMicrotask(()=>{if(alive.current&&mountedEpoch===epoch.current)void prepare();});return()=>{alive.current=false;epoch.current++;};},[]);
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
  return <Dialog open onOpenChange={open=>{if(!open&&!locked&&!busy.current)onClose();}}>
    <DialogContent className="demo-dialog-anatomy demo-screen-move-dialog demo-lifecycle-dialog demo-duplicate-dialog demo-guide-delete-dialog" initialFocus={heading} showCloseButton={!locked}
      finalFocus={()=>confirmed.current?false:trigger.current?.isConnected&&trigger.current.getClientRects().length?trigger.current:document.getElementById('demo-selected-heading')}>
      <div className="demo-lifecycle-header"><DialogTitle ref={heading} tabIndex={-1}>{state.unknown?'Deletion not confirmed':'Delete Text note?'}</DialogTitle>
        <DialogDescription>{state.unknown?'Check its status before trying again.':`Delete “${selected.note?.title??'this Text note'}”?`}</DialogDescription></div>
      <div className="demo-lifecycle-scroll">
        <p>You can undo this deletion.</p>
        {!locked&&targetChanged&&<p role="alert" className="form-error">The selected Text note changed. Reopen this dialog.</p>}
        {!current.note&&<p role="alert" className="form-error">This Text note is no longer available.</p>}
        {!connected&&!state.unknown&&<p role="status">Reconnect before deleting.</p>}
        {!locked&&needsReview&&current.note&&<div role="alert" className="form-error demo-move-stale-review"><p>{changed||state.conflict?'The Text note changed. Refresh before deleting.':'Refresh the Text note before deleting.'}</p>
          <IconButton label="Refresh Text note" disabled={stale||!connected||targetChanged} onClick={()=>void prepare()}><RefreshCw/></IconButton></div>}
        {stale&&<p role="status">Reopen this dialog from the current draft.</p>}
        {(error||state.error)&&<p role="alert" className="form-error">{error||state.error}</p>}
        {state.unknown&&<p role="status">Checking status won’t delete again.</p>}
      </div>
      <div className="demo-dialog-actions demo-lifecycle-actions"><IconButton label="Cancel" variant="neutral" disabled={locked} onClick={onClose}><ArrowLeft/></IconButton>
        {state.unknown?<IconButton label="Check deletion status" disabled={state.pending} onClick={onCheck}><RefreshCw/></IconButton>
          :<IconButton label={locked?'Deleting Text note…':'Delete Text note'} variant="danger" disabled={locked||stale||!connected||needsReview||!current.note} onClick={submit}><Trash2/></IconButton>}
      </div>
    </DialogContent>
  </Dialog>;
}
