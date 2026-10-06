import { useEffect, useRef, useState } from "react";
import { demoChapterPlacement, demoChapterDeletionConsequences, previewDemoChapterDeletion, type DemoChapter, type DemoChapterPlacement, type DemoDraft } from "@ossie/shared";
import { Button } from "@ossie/ui/components/button";
import { Dialog, DialogContent, DialogTitle, DialogDescription } from "@ossie/ui/components/dialog";
import { DemoRetainedScreenReview } from "./DemoRetainedScreenReview";
import { DemoNavigationIssues } from "./DemoNavigationIssues";
import type { StructureView } from "./draft-structure-controller";

export type DemoChapterDeletionReview = { draft: DemoDraft; chapter: DemoChapter; placement: DemoChapterPlacement; revision: number };
// Full target unit plus the names/order/destinations displayed in navigation review.
const reviewKey = (draft: DemoDraft, id: string) => JSON.stringify(draft.chapters.map(chapter => chapter.id === id ? chapter : {
  id: chapter.id, title: chapter.title, screens: chapter.screens.map(screen => ({ id: screen.id, title: screen.title,
    overlays: screen.overlays.map(guide => ({ id: guide.id, title: guide.title, ...((guide.type === "guide" || guide.type === "cta") ? { destination: guide.destination } : {}) })) })),
}));

export function DemoChapterDeleteDialog({ projectId, draft, chapterId, state, stale, onPrepare, onDelete, onFailure, onCheck, onReview, onClose }: {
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
  const current = draft.chapters.find(chapter => chapter.id === chapterId);
  const locked = working || state.pending || state.unknown;
  const needsReview = reviewKey(snapshot, chapterId) !== reviewKey(draft, chapterId) || state.conflict;
  const lastChapter = snapshot.chapters.length <= 1;
  const consequences = lastChapter ? null : demoChapterDeletionConsequences(snapshot, chapterId, placement);
  const after = lastChapter ? null : previewDemoChapterDeletion(snapshot, chapterId, placement);
  const screens = snapshot.chapters.flatMap(chapter => chapter.screens);
  const name = (id: string | null) => id === null ? "No Screen" : screens.find(screen => screen.id === id)?.title ?? "Unavailable Screen";

  function describe(value: DemoDraft, chapter: DemoChapter, label: string) {
    const gap = demoChapterPlacement(value, chapter.id);
    const chapterName = (id: string) => value.chapters.find(item => item.id === id)?.title ?? "Unavailable Chapter";
    return <div className="demo-reviewed-gap demo-deletion-snapshot"><strong>{label}</strong><h3>{chapter.title}</h3>
      <p>Chapter {value.chapters.findIndex(item => item.id === chapter.id) + 1} of {value.chapters.length} · {chapter.screens.length} {chapter.screens.length === 1 ? "Screen" : "Screens"} · {chapter.screens.reduce((count, screen) => count + screen.overlays.length, 0)} Overlays</p>
      <p>{gap.previousChapterId ? `After “${chapterName(gap.previousChapterId)}”` : "At the Demo start"}{gap.nextChapterId ? ` · Before “${chapterName(gap.nextChapterId)}”` : " · At the Demo end"}</p>
      {chapter.screens.length ? <ol className="demo-chapter-deletion-screens">{chapter.screens.map((screen, index) => <li key={screen.id} className="demo-reviewed-gap demo-deletion-snapshot">
        <h4>{index + 1} · {screen.title}</h4><DemoRetainedScreenReview projectId={projectId} draft={value} screen={screen} onFailure={onFailure} />
      </li>)}</ol> : <p>This Chapter has no Screens. No screenshot or Overlay will be removed.</p>}
    </div>;
  }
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
    <DialogContent className="demo-screen-move-dialog demo-chapter-delete-dialog" initialFocus={heading} showCloseButton={!locked}
      finalFocus={() => confirmed.current ? false : trigger.current?.isConnected && trigger.current.getClientRects().length ? trigger.current : document.getElementById("demo-selected-heading")}>
      <DialogTitle ref={heading} tabIndex={-1}>{state.unknown ? "Chapter deletion awaiting confirmation" : draft.chapters.length <= 1 ? "Keep at least one Chapter" : "Delete this Chapter?"}</DialogTitle>
      <DialogDescription>{state.unknown ? "The outcome is unknown. Check this exact attempt before another change or dismissal." : draft.chapters.length <= 1 ? "This Demo has only one Chapter. Add another Chapter before deleting this one." : `Remove “${selected.title}” and its ${selected.screens.length} Screens, including their Overlays, from the Working Draft.`}</DialogDescription>
      <div className={`demo-deletion-snapshots${!locked && needsReview && current ? " demo-deletion-comparing" : ""}`}>
        {describe(snapshot, selected, state.unknown ? "Last confirmed before request" : "Reviewed Chapter")}
        {!locked && needsReview && current && describe(draft, current, "Current Chapter for fresh review")}
      </div>
      {consequences && after && <div className="demo-reviewed-gap"><strong>Navigation after this deletion</strong>
        {consequences.nextChanges.length ? <ul>{consequences.nextChanges.map(change => <li key={change.overlayId}>“{name(change.screenId)}” · Overlay “{screens.flatMap(screen => screen.overlays).find(guide => guide.id === change.overlayId)?.title}”: Next changes from “{name(change.beforeScreenId)}” to “{name(change.afterScreenId)}”.</li>)}</ul> : <p>Surviving navigation actions keep their resolved Next targets.</p>}
        <p>{consequences.start.beforeScreenId !== consequences.start.afterScreenId ? `Demo start changes from “${name(consequences.start.beforeScreenId)}” to “${name(consequences.start.afterScreenId)}”.` : `Demo start stays “${name(consequences.start.beforeScreenId)}”.`}</p>
        <DemoNavigationIssues draft={after} issues={consequences.after.issues} />
      </div>}
      <p>The full Chapter, its ordered Screens and all Overlays remain available for Undo and retained history. Original images stay in Project Media. Existing Publications stay unchanged.</p>
      {!locked && draft.chapters.length <= 1 && <p className="form-error" role="alert">Keep at least one Chapter. Add another Chapter before deleting this one.</p>}
      {!locked && !current && <p className="form-error" role="alert">This Chapter is no longer available. Cancel and choose another Chapter.</p>}
      {!locked && needsReview && current && draft.chapters.length > 1 && <div className="form-error demo-move-stale-review" role="alert"><p>The Chapter, its Screens or reviewed navigation changed. Review the current whole Chapter before confirming again.</p>
        <Button variant="neutral" disabled={stale} onClick={() => void prepare()}>Review current Chapter</Button></div>}
      {!locked && revision === null && !needsReview && current && draft.chapters.length > 1 && error && <Button variant="neutral" disabled={stale} onClick={() => void prepare()}>Review current Chapter</Button>}
      {stale && <p role="status">This review belongs to an earlier Draft. Resolve any unknown outcome before reopening.</p>}
      {(error || state.error) && <p className="form-error" role="alert">{error || state.error}</p>}
      {state.unknown && <Button disabled={state.pending} onClick={onCheck}>Check Chapter deletion outcome</Button>}
      <div className="demo-dialog-actions"><Button variant="neutral" disabled={locked} onClick={onClose}>Cancel</Button>
        <Button variant="danger" disabled={locked || stale || needsReview || lastChapter || draft.chapters.length <= 1 || revision === null || !current} onClick={submit}>{state.pending || working ? state.unknown ? "Checking deletion…" : revision === null ? "Reviewing Chapter…" : "Deleting Chapter…" : "Delete Chapter"}</Button></div>
    </DialogContent>
  </Dialog>;
}
