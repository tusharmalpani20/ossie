import "./demo-dialog-anatomy.css";
import { demoDialogReturnFocus } from "./demo-dialog-return-focus";
import { useEffect, useRef, useState } from "react";
import { demoChapterPlacement, demoChapterDeletionConsequences, previewDemoChapterDeletion, type DemoChapter, type DemoChapterPlacement, type DemoDraft } from "@ossie/shared";
import { IconButton } from "@ossie/ui/components/icon-button";
import { ArrowLeft, RefreshCw, Trash2 } from "lucide-react";
import "./demo-delete-dialog.css";
import { Dialog, DialogContent, DialogTitle, DialogDescription } from "@ossie/ui/components/dialog";
import { DemoNavigationIssues } from "./DemoNavigationIssues";
import type { StructureView } from "./draft-structure-controller";

export type DemoChapterDeletionReview = { draft: DemoDraft; chapter: DemoChapter; placement: DemoChapterPlacement; revision: number };
// Full target unit plus the names/order/destinations displayed in navigation review.
const reviewKey = (draft: DemoDraft, id: string) => JSON.stringify(draft.chapters.map(chapter => chapter.id === id ? chapter : {
  id: chapter.id, title: chapter.title, screens: chapter.screens.map(screen => ({ id: screen.id, title: screen.title,
    overlays: screen.overlays.map(guide => ({ id: guide.id, title: guide.title, ...((guide.type === "guide" || guide.type === "cta") ? { destination: guide.destination } : {}) })) })),
}));

export function DemoChapterDeleteDialog({ draft, chapterId, state, stale, onPrepare, onDelete, onCheck, onReview, onClose }: {
  projectId: string; draft: DemoDraft; chapterId: string; state: StructureView; stale: boolean;
  onPrepare: (id: string) => Promise<DemoChapterDeletionReview>;
  onDelete: (review: DemoChapterDeletionReview) => Promise<void>;
  onFailure: (reason: unknown) => Promise<boolean>;
  onCheck: () => void; onReview: () => void; onClose: () => void;
}) {
  const [snapshot, setSnapshot] = useState(() => structuredClone(draft));
  const [placement, setPlacement] = useState(() => demoChapterPlacement(draft, chapterId));
  const [revision, setRevision] = useState<number | null>(null);
  const [working, setWorking] = useState(false), [error, setError] = useState("");
  const alive = useRef(true), busy = useRef(false), confirmed = useRef(false);
  const heading = useRef<HTMLHeadingElement>(null), trigger = useRef(document.activeElement as HTMLElement | null);
  const selected = snapshot.chapters.find(chapter => chapter.id === chapterId)!;
  const overlayCount = selected.screens.reduce((count,screen)=>count+screen.overlays.length,0);
  const current = draft.chapters.find(chapter => chapter.id === chapterId);
  const locked = working || state.pending || state.unknown;
  const needsReview = reviewKey(snapshot, chapterId) !== reviewKey(draft, chapterId) || state.conflict;
  const lastChapter = snapshot.chapters.length <= 1;
  const consequences = lastChapter ? null : demoChapterDeletionConsequences(snapshot, chapterId, placement);
  const after = lastChapter ? null : previewDemoChapterDeletion(snapshot, chapterId, placement);
  const screens = snapshot.chapters.flatMap(chapter => chapter.screens);
  const name = (id: string | null) => id === null ? "No Screen" : screens.find(screen => screen.id === id)?.title ?? "Unavailable Screen";

  async function prepare() {
    if (busy.current || state.pending || state.unknown || stale || !current || draft.chapters.length <= 1) return;
    busy.current = true; setWorking(true); setError("");
    try {
      const result = await onPrepare(chapterId);
      if (!alive.current) return;
      setSnapshot(result.draft); setPlacement({ ...result.placement }); setRevision(result.revision); onReview();
    } catch (reason) { if (alive.current) setError(reason instanceof Error ? reason.message : "The Chapter could not be reviewed."); }
    finally { busy.current = false; if (alive.current) setWorking(false); }
  }
  useEffect(() => { alive.current = true; void prepare(); return () => { alive.current = false; }; }, []);
  useEffect(() => { if (locked) heading.current?.focus(); }, [locked]);
  function submit() {
    if (busy.current || locked || stale || needsReview || lastChapter || draft.chapters.length <= 1 || revision === null || !current) return;
    busy.current = true; setWorking(true); setError("");
    void onDelete({ draft: structuredClone(snapshot), chapter: structuredClone(selected), placement: { ...placement }, revision }).then(() => {
      if (alive.current) { confirmed.current = true; onClose(); }
    }).catch(reason => { if (alive.current) setError(reason instanceof Error ? reason.message : "The Chapter could not be deleted."); })
      .finally(() => { busy.current = false; if (alive.current) setWorking(false); });
  }
  return <Dialog open onOpenChange={open => { if (!open && !locked && !busy.current) onClose(); }}>
    <DialogContent className="demo-dialog-anatomy demo-screen-move-dialog demo-chapter-delete-dialog demo-lifecycle-dialog demo-compact-delete-dialog" initialFocus={heading} showCloseButton={!locked}
      finalFocus={() => confirmed.current ? false : demoDialogReturnFocus(trigger.current)}>
      <div className="demo-lifecycle-header">
      <DialogTitle ref={heading} tabIndex={-1}>{state.unknown ? "Chapter deletion awaiting confirmation" : draft.chapters.length <= 1 ? "Keep at least one Chapter" : "Delete this Chapter?"}</DialogTitle>
      <DialogDescription>{state.unknown ? `Deletion of “${selected.title}” is unconfirmed. Check this attempt before another change.` : draft.chapters.length <= 1 ? "This Demo has only one Chapter. Add another Chapter before deleting this one." : `Remove “${selected.title}” from the Working Draft.`}</DialogDescription>
      </div>
      <div className="demo-lifecycle-scroll">
      {draft.chapters.length>1&&<p><strong>{selected.screens.length ? `${selected.screens.length} ${selected.screens.length===1?'Screen':'Screens'} and ${overlayCount} ${overlayCount===1?'overlay':'overlays'} will be deleted.` : 'This Chapter is empty.'}</strong></p>}
      {consequences&&consequences.start.beforeScreenId!==consequences.start.afterScreenId&&<p className="demo-delete-warning">{consequences.start.afterScreenId?`The Demo would start at “${name(consequences.start.afterScreenId)}”.`:'The Demo would have no starting Screen.'}</p>}
      {consequences&&consequences.nextChanges.length>0&&<p>{consequences.nextChanges.length} Next-screen {consequences.nextChanges.length===1?'action will':'actions will'} change.</p>}
      {consequences&&consequences.after.issues.length>0&&<p className="demo-delete-warning" role="status">Review navigation before publishing.</p>}
      {consequences && after && (consequences.nextChanges.length>0||consequences.after.issues.length>0) && <details className="demo-delete-details"><summary>Navigation impact</summary><div className="demo-reviewed-gap">
        {consequences.nextChanges.length ? <ul>{consequences.nextChanges.map(change => <li key={change.overlayId}>“{name(change.screenId)}” · Overlay “{screens.flatMap(screen => screen.overlays).find(guide => guide.id === change.overlayId)?.title}”: Next changes from “{name(change.beforeScreenId)}” to “{name(change.afterScreenId)}”.</li>)}</ul> : null}
        <DemoNavigationIssues draft={after} issues={consequences.after.issues} />
      </div></details>}
      {draft.chapters.length>1&&<p className="demo-delete-retention">Available in Undo and history. Original media and published versions are kept.</p>}
      {!locked && !current && <p className="form-error" role="alert">This Chapter is no longer available. Cancel and choose another Chapter.</p>}
      {!locked && needsReview && current && draft.chapters.length > 1 && <div className="form-error demo-move-stale-review" role="alert"><p>The Chapter, its Screens or reviewed navigation changed. Review the current whole Chapter before confirming again.</p>
</div>}
      {stale && <p role="status">This review belongs to an earlier Draft. Resolve any unknown outcome before reopening.</p>}
      {(error || state.error) && <p className="form-error" role="alert">{error || state.error}</p>}
      </div>
      <footer className="demo-delete-footer">
        <IconButton label="Cancel" variant="neutral" disabled={locked} onClick={onClose}><ArrowLeft /></IconButton>
        {state.unknown ? <IconButton label="Check Chapter deletion outcome" disabled={state.pending} onClick={onCheck}><RefreshCw /></IconButton>
          : draft.chapters.length>1 && ((needsReview||revision===null&&!!error)&&current ? <IconButton label="Review current Chapter" disabled={locked||stale} onClick={()=>void prepare()}><RefreshCw /></IconButton>
          : <IconButton label={state.pending||working?revision===null?'Reviewing Chapter…':'Deleting Chapter…':'Delete Chapter'} variant="danger" disabled={locked||stale||needsReview||lastChapter||revision===null||!current} onClick={submit}><Trash2 /></IconButton>)}
      </footer>
    </DialogContent>
  </Dialog>;
}
