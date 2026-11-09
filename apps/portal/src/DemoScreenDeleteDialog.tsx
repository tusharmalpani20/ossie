import "./demo-dialog-anatomy.css";
import { demoDialogReturnFocus } from "./demo-dialog-return-focus";
import { useEffect, useRef, useState } from "react";
import { demoScreenPlacement, demoScreenDeletionConsequences, previewDemoScreenDeletion, type DemoDraft, type DemoScreen, type DemoScreenPlacement } from "@ossie/shared";
import { IconButton } from "@ossie/ui/components/icon-button";
import { ArrowLeft, RefreshCw, Trash2 } from "lucide-react";
import "./demo-delete-dialog.css";
import { Dialog, DialogContent, DialogTitle, DialogDescription } from "@ossie/ui/components/dialog";
import { DemoNavigationIssues } from "./DemoNavigationIssues";
import type { StructureView } from "./draft-structure-controller";

export type DemoScreenDeletionReview = { draft: DemoDraft; screen: DemoScreen; placement: DemoScreenPlacement; revision: number };
// Summary does not affect deletion; names/order/navigation shown in review do.
const reviewKey = (draft: DemoDraft, id: string) => JSON.stringify(draft.chapters.map(chapter => ({
  id: chapter.id, title: chapter.title, screens: chapter.screens.map(screen => screen.id === id ? screen : {
    id: screen.id, title: screen.title, overlays: screen.overlays.map(guide => ({ id: guide.id, title: guide.title, ...((guide.type === "guide" || guide.type === "cta") ? { destination: guide.destination } : {}) })),
  }),
})));

export function DemoScreenDeleteDialog({ draft, screenId, state, stale, onPrepare, onDelete, onCheck, onReview, onClose }: {
  projectId: string; draft: DemoDraft; screenId: string; state: StructureView; stale: boolean;
  onPrepare: (id: string) => Promise<DemoScreenDeletionReview>;
  onDelete: (review: DemoScreenDeletionReview) => Promise<void>;
  onFailure: (reason: unknown) => Promise<boolean>;
  onCheck: () => void; onReview: () => void; onClose: () => void;
}) {
  const [snapshot, setSnapshot] = useState(draft);
  const [placement, setPlacement] = useState(() => demoScreenPlacement(draft, screenId));
  const [revision, setRevision] = useState<number | null>(null);
  const [working, setWorking] = useState(false), [error, setError] = useState("");
  const alive = useRef(true), busy = useRef(false), confirmed = useRef(false);
  const heading = useRef<HTMLHeadingElement>(null), trigger = useRef(document.activeElement as HTMLElement | null);
  const selected = snapshot.chapters.flatMap(chapter => chapter.screens).find(screen => screen.id === screenId)!;
  const cardKind = 'cardKind' in selected ? selected.cardKind : null;
  const currentChapter = draft.chapters.find(chapter => chapter.screens.some(screen => screen.id === screenId));
  const current = currentChapter?.screens.find(screen => screen.id === screenId);
  const changed = reviewKey(snapshot, screenId) !== reviewKey(draft, screenId);
  const locked = working || state.pending || state.unknown;
  const needsReview = changed || state.conflict;
  const consequences = demoScreenDeletionConsequences(snapshot, screenId, placement);
  const after = previewDemoScreenDeletion(snapshot, screenId, placement);
  const name = (id: string | null) => id === null ? "No Screen" : snapshot.chapters.flatMap(chapter => chapter.screens).find(screen => screen.id === id)?.title ?? "Unavailable Screen";

  async function prepare() {
    if (busy.current || state.pending || state.unknown || stale || !current) return;
    busy.current = true; setWorking(true); setError("");
    try {
      const result = await onPrepare(screenId);
      if (!alive.current) return;
      setSnapshot(result.draft); setPlacement({ ...result.placement }); setRevision(result.revision); onReview();
    } catch (reason) { if (alive.current) setError(reason instanceof Error ? reason.message : "The Screen could not be reviewed."); }
    finally { busy.current = false; if (alive.current) setWorking(false); }
  }
  useEffect(() => { alive.current = true; void prepare(); return () => { alive.current = false; }; }, []);
  useEffect(() => { if (locked) heading.current?.focus(); }, [locked]);
  function submit() {
    if (busy.current || locked || stale || needsReview || revision === null || !current) return;
    busy.current = true; setWorking(true); setError("");
    void onDelete({ draft: structuredClone(snapshot), screen: structuredClone(selected), placement: { ...placement }, revision }).then(() => {
      if (alive.current) { confirmed.current = true; onClose(); }
    }).catch(reason => { if (alive.current) setError(reason instanceof Error ? reason.message : "The Screen could not be deleted."); })
      .finally(() => { busy.current = false; if (alive.current) setWorking(false); });
  }
  return <Dialog open onOpenChange={open => { if (!open && !locked && !busy.current) onClose(); }}>
    <DialogContent className="demo-dialog-anatomy demo-screen-move-dialog demo-screen-delete-dialog demo-lifecycle-dialog demo-compact-delete-dialog" initialFocus={heading} showCloseButton={!locked}
      finalFocus={() => confirmed.current ? false : demoDialogReturnFocus(trigger.current)}>
      <div className="demo-lifecycle-header">
        <DialogTitle ref={heading} tabIndex={-1}>{state.unknown ? "Screen deletion awaiting confirmation" : cardKind ? `Delete ${cardKind === "welcome" ? "Welcome" : "Finish"} card?` : "Delete this Screen?"}</DialogTitle>
        <DialogDescription>{state.unknown ? `Deletion of “${selected.title}” is unconfirmed. Check this attempt before another change.` : `Remove “${selected.title}” from the Working Draft.`}</DialogDescription>
      </div>
      <div className="demo-lifecycle-scroll">
      {cardKind ? <p>The card’s content and button will be removed.</p> : selected.overlays.length>0 && <p>This also removes {selected.overlays.length} {selected.overlays.length===1?'overlay':'overlays'} on this Screen.</p>}
      {consequences.start.beforeScreenId!==consequences.start.afterScreenId&&<p className="demo-delete-warning">{consequences.start.afterScreenId?`The Demo would start at “${name(consequences.start.afterScreenId)}”.`:'The Demo would have no starting Screen.'}</p>}
      {!after.chapters.find(chapter=>chapter.id===placement.chapterId)!.screens.length&&<p>The Chapter would remain empty.</p>}
      {consequences.nextChanges.length>0&&<p>{consequences.nextChanges.length} Next-screen {consequences.nextChanges.length===1?'action will':'actions will'} change.</p>}
      {consequences.after.issues.length>0&&<p className="demo-delete-warning" role="status">Review navigation before publishing.</p>}
      {(consequences.nextChanges.length>0||consequences.after.issues.length>0)&&<details className="demo-delete-details"><summary>Navigation impact</summary>
      <div className="demo-reviewed-gap"><strong>Navigation after this deletion</strong>
        {consequences.nextChanges.length ? <ul>{consequences.nextChanges.map(change => <li key={change.overlayId}>“{name(change.screenId)}” · Overlay “{snapshot.chapters.flatMap(chapter => chapter.screens).flatMap(screen => screen.overlays).find(guide => guide.id === change.overlayId)?.title}”: Next changes from “{name(change.beforeScreenId)}” to “{name(change.afterScreenId)}”.</li>)}</ul> : null}
        <DemoNavigationIssues draft={after} issues={consequences.after.issues} />
      </div>
      </details>}
      <p className="demo-delete-retention">Available in Undo and history. Original media and published versions are kept.</p>
      {!locked && !current && <p className="form-error" role="alert">This Screen is no longer available. Cancel and choose another Screen.</p>}
      {!locked && needsReview && current && <div className="form-error demo-move-stale-review" role="alert"><p>The Screen or reviewed navigation changed. Review the current whole Screen before confirming again.</p>
</div>}
      {stale && <p role="status">This review belongs to an earlier Draft. Resolve any unknown outcome before reopening.</p>}
      {(error || state.error) && <p className="form-error" role="alert">{error || state.error}</p>}
      </div>
      <footer className="demo-delete-footer">
        <IconButton label="Cancel" variant="neutral" disabled={locked} onClick={onClose}><ArrowLeft /></IconButton>
        {state.unknown ? <IconButton label="Check Screen deletion outcome" disabled={state.pending} onClick={onCheck}><RefreshCw /></IconButton>
          : (needsReview||revision===null&&!!error)&&current ? <IconButton label="Review current Screen" disabled={locked||stale} onClick={()=>void prepare()}><RefreshCw /></IconButton>
          : <IconButton label={state.pending||working?revision===null?'Reviewing Screen…':'Deleting Screen…':cardKind?'Delete card':'Delete Screen'} variant="danger" disabled={locked||stale||needsReview||revision===null||!current} onClick={submit}><Trash2 /></IconButton>}
      </footer>
    </DialogContent>
  </Dialog>;
}
