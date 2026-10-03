import { useEffect, useRef, useState } from "react";
import { demoScreenPlacement, demoScreenDeletionConsequences, previewDemoScreenDeletion, type DemoDraft, type DemoScreen, type DemoScreenPlacement } from "@ossie/shared";
import { Button } from "@ossie/ui/components/button";
import { Dialog, DialogContent, DialogTitle, DialogDescription } from "@ossie/ui/components/dialog";
import { DemoScreenStage } from "./DemoScreenStage";
import { DemoNavigationIssues } from "./DemoNavigationIssues";
import type { StructureView } from "./draft-structure-controller";

export type DemoScreenDeletionReview = { draft: DemoDraft; screen: DemoScreen; placement: DemoScreenPlacement; revision: number };
// Summary does not affect deletion; names/order/navigation shown in review do.
const reviewKey = (draft: DemoDraft, id: string) => JSON.stringify(draft.chapters.map(chapter => ({
  id: chapter.id, title: chapter.title, screens: chapter.screens.map(screen => screen.id === id ? screen : {
    id: screen.id, title: screen.title, overlays: screen.overlays.map(guide => ({ id: guide.id, title: guide.title, destination: guide.destination })),
  }),
})));

export function DemoScreenDeleteDialog({ projectId, draft, screenId, state, stale, onPrepare, onDelete, onFailure, onCheck, onReview, onClose }: {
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
  const currentChapter = draft.chapters.find(chapter => chapter.screens.some(screen => screen.id === screenId));
  const current = currentChapter?.screens.find(screen => screen.id === screenId);
  const changed = reviewKey(snapshot, screenId) !== reviewKey(draft, screenId);
  const locked = working || state.pending || state.unknown;
  const needsReview = changed || state.conflict;
  const consequences = demoScreenDeletionConsequences(snapshot, screenId, placement);
  const after = previewDemoScreenDeletion(snapshot, screenId, placement);
  const name = (id: string | null) => id === null ? "No Screen" : snapshot.chapters.flatMap(chapter => chapter.screens).find(screen => screen.id === id)?.title ?? "Unavailable Screen";

  function describe(value: DemoDraft, screen: DemoScreen, label: string) {
    const chapter = value.chapters.find(chapter => chapter.screens.some(item => item.id === screen.id))!;
    const position = demoScreenPlacement(value, screen.id);
    const names = (id: string | null) => value.chapters.flatMap(chapter => chapter.screens).find(item => item.id === id)?.title ?? "Unavailable Screen";
    return <div className="demo-reviewed-gap demo-deletion-snapshot"><strong>{label}</strong>
      <h3>{screen.title}</h3><p>“{chapter.title}” · Screen {value.chapters.flatMap(chapter => chapter.screens).findIndex(item => item.id === screen.id) + 1}</p>
      <p>{position.previousScreenId ? `After “${names(position.previousScreenId)}”` : "At the Chapter start"}{position.nextScreenId ? ` · Before “${names(position.nextScreenId)}”` : " · At the Chapter end"}</p>
      <div className="demo-deletion-media"><DemoScreenStage projectId={projectId} screen={screen} resetKey={JSON.stringify(screen)} onFailure={onFailure} />
        <div><p>Screenshot {screen.width} × {screen.height}</p><p><strong>Screenshot description:</strong> {screen.altText}</p></div></div>
      {screen.overlays.length ? <><strong>{screen.overlays.length} captured {screen.overlays.length === 1 ? "Guide" : "Guides"} retained with this Screen</strong>
        <ol>{screen.overlays.map(guide => <li key={guide.id}><strong>{guide.title}</strong><p>Accessible text: {guide.accessibleText}</p>
          <p>{guide.destination.type === "finish" ? "Finish" : `Next Screen · ${value.chapters.flatMap(chapter => chapter.screens)[value.chapters.flatMap(chapter => chapter.screens).findIndex(item => item.id === screen.id) + 1]?.title ?? "No next Screen"}`} · Click · Enabled · Empty body</p>
          <p>Position {guide.point.x * 100}% across, {guide.point.y * 100}% down</p></li>)}</ol></>
        : <p>No Overlays on this Screen.</p>}
    </div>;
  }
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
    <DialogContent className="demo-screen-move-dialog demo-screen-delete-dialog" initialFocus={heading} showCloseButton={!locked}
      finalFocus={() => confirmed.current ? false : trigger.current?.isConnected && trigger.current.getClientRects().length ? trigger.current : document.getElementById("demo-selected-heading")}>
      <DialogTitle ref={heading} tabIndex={-1}>{state.unknown ? "Screen deletion awaiting confirmation" : "Delete this Screen?"}</DialogTitle>
      <DialogDescription>{state.unknown ? "The outcome is unknown. Check this exact attempt before another change or dismissal." : `Remove “${selected.title}” from the Working Draft.`}</DialogDescription>
      <div className={`demo-deletion-snapshots${!locked && needsReview && current ? " demo-deletion-comparing" : ""}`}>
        {describe(snapshot, selected, state.unknown ? "Last confirmed before request" : "Reviewed Screen")}
        {!locked && needsReview && current && describe(draft, current, "Current Screen for fresh review")}
      </div>
      <div className="demo-reviewed-gap"><strong>Navigation after this deletion</strong>
        {consequences.nextChanges.length ? <ul>{consequences.nextChanges.map(change => <li key={change.overlayId}>“{name(change.screenId)}” · Guide “{snapshot.chapters.flatMap(chapter => chapter.screens).flatMap(screen => screen.overlays).find(guide => guide.id === change.overlayId)?.title}”: Next changes from “{name(change.beforeScreenId)}” to “{name(change.afterScreenId)}”.</li>)}</ul> : <p>Surviving Guides keep their resolved Next targets.</p>}
        <p>{consequences.start.beforeScreenId !== consequences.start.afterScreenId ? `Demo start changes from “${name(consequences.start.beforeScreenId)}” to “${name(consequences.start.afterScreenId)}”.` : `Demo start stays “${name(consequences.start.beforeScreenId)}”.`}</p>
        {!after.chapters.find(chapter => chapter.id === placement.chapterId)!.screens.length && <p>“{snapshot.chapters.find(chapter => chapter.id === placement.chapterId)!.title}” will remain as an empty Chapter.</p>}
        <DemoNavigationIssues draft={after} issues={consequences.after.issues} />
      </div>
      <p>The whole Screen and its Guides remain available for Undo and retained history. The original image stays in Project Media. Existing Publications stay unchanged.</p>
      {!locked && !current && <p className="form-error" role="alert">This Screen is no longer available. Cancel and choose another Screen.</p>}
      {!locked && needsReview && current && <div className="form-error demo-move-stale-review" role="alert"><p>The Screen or reviewed navigation changed. Review the current whole Screen before confirming again.</p>
        <Button variant="neutral" disabled={stale} onClick={() => void prepare()}>Review current Screen</Button></div>}
      {!locked && revision === null && !needsReview && current && error && <Button variant="neutral" disabled={stale} onClick={() => void prepare()}>Review current Screen</Button>}
      {stale && <p role="status">This review belongs to an earlier Draft. Resolve any unknown outcome before reopening.</p>}
      {(error || state.error) && <p className="form-error" role="alert">{error || state.error}</p>}
      {state.unknown && <Button disabled={state.pending} onClick={onCheck}>Check Screen deletion outcome</Button>}
      <div className="demo-dialog-actions"><Button variant="neutral" disabled={locked} onClick={onClose}>Cancel</Button>
        <Button variant="danger" disabled={locked || stale || needsReview || revision === null || !current} onClick={submit}>{state.pending || working ? state.unknown ? "Checking deletion…" : revision === null ? "Reviewing Screen…" : "Deleting Screen…" : "Delete Screen"}</Button></div>
    </DialogContent>
  </Dialog>;
}
