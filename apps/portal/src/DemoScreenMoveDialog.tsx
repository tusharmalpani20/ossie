import "./demo-dialog-anatomy.css";
import { demoDialogReturnFocus } from "./demo-dialog-return-focus";
import { useEffect, useRef, useState } from "react";
import { demoScreenPlacement, demoScreenMoveConsequences, type DemoDraft, type DemoScreen, type DemoScreenPlacement } from "@ossie/shared";
import { IconButton } from "@ossie/ui/components/icon-button";
import { ArrowLeft, ArrowRightLeft, RefreshCw } from "lucide-react";
import "./demo-move-dialog.css";
import { Dialog, DialogContent, DialogTitle, DialogDescription } from "@ossie/ui/components/dialog";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@ossie/ui/components/select";
import { DemoNavigationIssues } from "./DemoNavigationIssues";
import { previewDemoScreenMove } from "@ossie/shared";
import type { StructureView } from "./draft-structure-controller";

// Only information used in the review participates; an unrelated Summary edit is harmless.
const reviewKey = (draft: DemoDraft, screenId: string) => JSON.stringify(draft.chapters.map(chapter => ({
  id: chapter.id, title: chapter.title, screens: chapter.screens.map(screen => screen.id === screenId ? screen : {
    id: screen.id, title: screen.title, overlays: screen.overlays.map(guide => ({ id: guide.id, title: guide.title, ...((guide.type === "guide" || guide.type === "cta") ? { destination: guide.destination } : {}) })),
  }),
})));

export function DemoScreenMoveDialog({ draft, screenId, state, stale, onPrepare, onMove, onCheck, onReview, onClose, disabled = false }: {
  draft: DemoDraft; screenId: string; state: StructureView; stale: boolean;
  onPrepare: (screenId: string, to: DemoScreenPlacement) => Promise<{ draft: DemoDraft; screen: DemoScreen; from: DemoScreenPlacement; to: DemoScreenPlacement; revision: number }>;
  onMove: (screen: DemoScreen, from: DemoScreenPlacement, to: DemoScreenPlacement, revision: number) => Promise<void>;
  onCheck: () => void; onReview: () => void; onClose: () => void;
  disabled?: boolean; scopeKey?: string; onGestureStart?: () => boolean;
}) {
  const [snapshot, setSnapshot] = useState(draft);
  const [from, setFrom] = useState(() => demoScreenPlacement(draft, screenId));
  const [to, setTo] = useState(() => demoScreenPlacement(draft, screenId));
  const [revision, setRevision] = useState<number | null>(null);
  const [working, setWorking] = useState(false), [error, setError] = useState("");
  const [preparing, setPreparing] = useState(false);
  const alive = useRef(true), busy = useRef(false), confirmed = useRef(false);
  const heading = useRef<HTMLHeadingElement>(null), trigger = useRef(document.activeElement as HTMLElement | null);
  const selected = snapshot.chapters.flatMap(chapter => chapter.screens).find(screen => screen.id === screenId)!;
  const changed = reviewKey(snapshot, screenId) !== reviewKey(draft, screenId);
  const locked = working || state.pending || state.unknown;
  const unchanged = JSON.stringify(from) === JSON.stringify(to);
  const destination = snapshot.chapters.find(chapter => chapter.id === to.chapterId)!;
  const screens = destination.screens.filter(screen => screen.id !== screenId);
  const index = to.nextScreenId === null ? screens.length : screens.findIndex(screen => screen.id === to.nextScreenId);
  const options = Array.from({ length: screens.length + 1 }, (_, i) => ({ value: String(i), label: `${i + 1} of ${screens.length + 1} · ${i === 0 ? "At the start" : `After “${screens[i - 1]!.title}”`}` }));
  const position = (chapterId: string, i: number): DemoScreenPlacement => {
    const items = snapshot.chapters.find(chapter => chapter.id === chapterId)!.screens.filter(screen => screen.id !== screenId);
    return { chapterId, previousScreenId: items[i - 1]?.id ?? null, nextScreenId: items[i]?.id ?? null };
  };
  const currentChapter = draft.chapters.find(chapter => chapter.id === to.chapterId);
  const currentScreens = currentChapter?.screens.filter(screen => screen.id !== screenId) ?? [];
  const targetVisible = draft.chapters.some(chapter => chapter.screens.some(screen => screen.id === screenId));
  const anchorMissing = !currentChapter || !targetVisible || (to.previousScreenId !== null && !currentScreens.some(screen => screen.id === to.previousScreenId));
  const currentIndex = to.previousScreenId === null ? 0 : currentScreens.findIndex(screen => screen.id === to.previousScreenId) + 1;
  const candidate = { chapterId: to.chapterId, previousScreenId: currentScreens[currentIndex - 1]?.id ?? null, nextScreenId: currentScreens[currentIndex]?.id ?? null };
  const unavailable = disabled || locked || stale || changed || state.conflict || revision === null || anchorMissing;
  function choose(chapterId: string, at: number) {
    if (unavailable || busy.current) return;
    setTo(position(chapterId, at)); setError(""); onReview();
  }
  const needsReview = changed || state.conflict || (revision === null && !!error);
  const consequences = unchanged || changed || state.conflict || state.unknown || stale ? null : demoScreenMoveConsequences(snapshot, { screenId, from, to });
  const name = (value: DemoDraft, id: string | null) => id === null ? "No Screen" : value.chapters.flatMap(chapter => chapter.screens).find(screen => screen.id === id)?.title ?? "Unavailable Screen";
  function describe(value: DemoDraft, placement: DemoScreenPlacement, label: string) {
    const chapter = value.chapters.find(chapter => chapter.id === placement.chapterId);
    const items = chapter?.screens.filter(screen => screen.id !== screenId) ?? [];
    const at = placement.previousScreenId === null ? 0 : items.findIndex(screen => screen.id === placement.previousScreenId) + 1;
    return <div className="demo-reviewed-gap"><strong>{label}</strong><p>{chapter?.title ?? "Unavailable Chapter"}</p>
      <p>Chapter {value.chapters.findIndex(candidate => candidate.id === placement.chapterId) + 1} · Screen {at + 1} of {items.length + 1}</p>
      <p>{placement.previousScreenId ? `After “${name(value, placement.previousScreenId)}”` : "At the start"}</p>
      <p>{placement.nextScreenId ? `Before “${name(value, placement.nextScreenId)}”` : "At the end"}</p></div>;
  }
  async function prepare(refresh: boolean) {
    if (busy.current || state.pending || state.unknown || stale || (refresh && (disabled || anchorMissing))) return;
    busy.current = true; setWorking(true); setPreparing(true); setError("");
    try {
      const result = await onPrepare(screenId, { ...(refresh ? candidate : to) });
      if (!alive.current) return;
      setSnapshot(result.draft); setFrom({ ...result.from }); setTo({ ...result.to }); setRevision(result.revision); onReview();
    } catch (reason) { if (alive.current) setError(reason instanceof Error ? reason.message : "The Screen position could not be reviewed."); }
    finally { busy.current = false; if (alive.current) { setWorking(false); setPreparing(false); } }
  }
  useEffect(() => { alive.current = true; void prepare(false); return () => { alive.current = false; }; }, []);
  useEffect(() => { if (locked) heading.current?.focus(); }, [locked]);
  function submit() {
    if (busy.current || unavailable || unchanged) return;
    busy.current = true; setWorking(true); setError("");
    void onMove(structuredClone(selected), { ...from }, { ...to }, revision).then(() => {
      if (alive.current) { confirmed.current = true; onClose(); }
    }).catch(reason => { if (alive.current) setError(reason instanceof Error ? reason.message : "The Screen could not be moved."); })
      .finally(() => { busy.current = false; if (alive.current) setWorking(false); });
  }
  return <Dialog open onOpenChange={open => { if (!open && !locked && !busy.current) onClose(); }}>
    <DialogContent className="demo-dialog-anatomy demo-screen-move-dialog demo-ordering-dialog demo-compact-move-dialog" initialFocus={heading} showCloseButton={!locked}
      finalFocus={() => confirmed.current ? false : demoDialogReturnFocus(trigger.current)}>
      <div className="demo-ordering-heading">
      <DialogTitle ref={heading} tabIndex={-1}>{state.unknown ? "Check the Screen order" : "Move Screen"}</DialogTitle>
      <DialogDescription>{state.unknown ? "The outcome is unknown. The order behind this dialog is unverified; check this exact attempt before moving again." : `Choose a Chapter and position for “${selected.title}”.`}</DialogDescription>
      </div>
      <div className="demo-ordering-review">
      <p className="demo-move-current">Currently in {snapshot.chapters.find(chapter=>chapter.id===from.chapterId)?.title} · Screen {snapshot.chapters.find(chapter=>chapter.id===from.chapterId)!.screens.findIndex(screen=>screen.id===screenId)+1}</p>
      {state.unknown && <div className="demo-move-positions">{describe(snapshot, from, "Last confirmed position")}{describe(snapshot, to, "Requested position")}</div>}
      <div className="demo-move-controls"><label>Destination Chapter<Select items={snapshot.chapters.map(chapter => ({ value: chapter.id, label: chapter.title }))} value={to.chapterId}
        disabled={unavailable} onValueChange={id => { if (id) choose(id, 0); }}>
        <SelectTrigger><SelectValue /></SelectTrigger><SelectContent>{snapshot.chapters.map(chapter => <SelectItem key={chapter.id} value={chapter.id}>{chapter.title}</SelectItem>)}</SelectContent>
      </Select></label>
      <label>Insert position<Select items={options} value={String(index)} disabled={unavailable}
        onValueChange={value => { if (value !== null) choose(to.chapterId, Number(value)); }}>
        <SelectTrigger><SelectValue /></SelectTrigger><SelectContent>{options.map(option => <SelectItem key={option.value} value={option.value}>{option.label}</SelectItem>)}</SelectContent>
      </Select></label></div>
      {consequences && (consequences.nextChanges.length>0 || consequences.start.beforeScreenId!==consequences.start.afterScreenId || consequences.after.issues.length>0) && <div className="demo-reviewed-gap"><strong>Navigation after this move</strong>
        {consequences.nextChanges.length ? <ul>{consequences.nextChanges.map(change => <li key={change.overlayId}>“{name(snapshot, change.screenId)}” · Overlay “{snapshot.chapters.flatMap(chapter => chapter.screens).flatMap(screen => screen.overlays).find(guide => guide.id === change.overlayId)?.title}”: Next changes from “{name(snapshot, change.beforeScreenId)}” to “{name(snapshot, change.afterScreenId)}”.</li>)}</ul> : null}
        {consequences.start.beforeScreenId !== consequences.start.afterScreenId && <p>Demo start changes from “{name(snapshot, consequences.start.beforeScreenId)}” to “{name(snapshot, consequences.start.afterScreenId)}”.</p>}
        <DemoNavigationIssues draft={previewDemoScreenMove(snapshot, { screenId, from, to })} issues={consequences.after.issues} />
      </div>}
      {!locked && needsReview && <div className="form-error" role="alert"><p>Your requested position is retained. {anchorMissing ? "Its Chapter, anchor or Screen is unavailable. Cancel and choose again." : "Review the current position before submitting."}</p>
        {!anchorMissing && <>{describe(draft, candidate, "Current position for review")}</>}
      </div>}
      {stale && <p className="content-note" role="status">This proposal belongs to an earlier Draft. Reconcile any unknown outcome before reopening the current Draft.</p>}
      {(error || state.error) && <p className="form-error" role="alert">{error || state.error}</p>}
      </div>
      <footer className="demo-move-footer">
        <IconButton label="Cancel" variant="neutral" disabled={locked} onClick={onClose}><ArrowLeft /></IconButton>
        {state.unknown ? <IconButton label="Check Screen move outcome" disabled={state.pending} onClick={onCheck}><RefreshCw /></IconButton>
          : needsReview ? <IconButton label="Review current position" disabled={locked||disabled||stale||anchorMissing} onClick={()=>void prepare(true)}><RefreshCw /></IconButton>
          : <IconButton label={preparing ? "Reviewing position…" : state.pending||working ? "Saving move…" : "Move Screen"} disabled={unavailable||unchanged} onClick={submit}><ArrowRightLeft /></IconButton>}
      </footer>
    </DialogContent>
  </Dialog>;
}
