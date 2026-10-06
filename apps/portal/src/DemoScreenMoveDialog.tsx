import { useEffect, useRef, useState } from "react";
import { demoScreenPlacement, demoScreenMoveConsequences, type DemoDraft, type DemoScreen, type DemoScreenPlacement } from "@ossie/shared";
import { Button } from "@ossie/ui/components/button";
import { Dialog, DialogContent, DialogTitle, DialogDescription } from "@ossie/ui/components/dialog";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@ossie/ui/components/select";
import { DemoNavigationIssues } from "./DemoNavigationIssues";
import { previewDemoScreenMove } from "@ossie/shared";
import { DocumentOrderList } from "./DocumentOrderList";
import type { StructureView } from "./draft-structure-controller";

// Only information used in the review participates; an unrelated Summary edit is harmless.
const reviewKey = (draft: DemoDraft, screenId: string) => JSON.stringify(draft.chapters.map(chapter => ({
  id: chapter.id, title: chapter.title, screens: chapter.screens.map(screen => screen.id === screenId ? screen : {
    id: screen.id, title: screen.title, overlays: screen.overlays.map(guide => ({ id: guide.id, title: guide.title, ...((guide.type === "guide" || guide.type === "cta") ? { destination: guide.destination } : {}) })),
  }),
})));

export function DemoScreenMoveDialog({ draft, screenId, state, stale, onPrepare, onMove, onCheck, onReview, onClose, disabled = false, scopeKey = "", onGestureStart }: {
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
  const proposed = [...screens.slice(0, index), selected, ...screens.slice(index)];
  function choose(chapterId: string, at: number) {
    if (unavailable || busy.current) return;
    setTo(position(chapterId, at)); setError(""); onReview();
  }
  const consequences = unchanged ? null : demoScreenMoveConsequences(snapshot, { screenId, from, to });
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
    <DialogContent className="demo-screen-move-dialog demo-ordering-dialog" initialFocus={heading} showCloseButton={!locked}
      finalFocus={() => confirmed.current ? false : trigger.current?.isConnected && trigger.current.getClientRects().length ? trigger.current : document.getElementById("demo-selected-heading")}>
      <div className="demo-ordering-heading">
      <DialogTitle ref={heading} tabIndex={-1}>{state.unknown ? "Check the Screen order" : "Move Screen"}</DialogTitle>
      <DialogDescription>{state.unknown ? "The outcome is unknown. The order behind this dialog is unverified; check this exact attempt before moving again." : `Choose a Chapter and position for “${selected.title}”.`}</DialogDescription>
      </div>
      <div className="demo-ordering-review">
      <div className="demo-move-positions">{describe(snapshot, from, state.unknown ? "Last confirmed before request" : "Current reviewed position")}{describe(snapshot, to, "Requested position")}</div>
      <div className="demo-move-controls"><label>Destination Chapter<Select items={snapshot.chapters.map(chapter => ({ value: chapter.id, label: chapter.title }))} value={to.chapterId}
        disabled={unavailable} onValueChange={id => { if (id) choose(id, 0); }}>
        <SelectTrigger><SelectValue /></SelectTrigger><SelectContent>{snapshot.chapters.map(chapter => <SelectItem key={chapter.id} value={chapter.id}>{chapter.title}</SelectItem>)}</SelectContent>
      </Select></label>
      <label>Insert position<Select items={options} value={String(index)} disabled={unavailable}
        onValueChange={value => { if (value !== null) choose(to.chapterId, Number(value)); }}>
        <SelectTrigger><SelectValue /></SelectTrigger><SelectContent>{options.map(option => <SelectItem key={option.value} value={option.value}>{option.label}</SelectItem>)}</SelectContent>
      </Select></label></div>
      <div className="demo-ordering-buttons">
        <Button variant="neutral" disabled={unavailable || index <= 0} onClick={() => choose(to.chapterId, index - 1)}>Move up</Button>
        <Button variant="neutral" disabled={unavailable || index >= screens.length} onClick={() => choose(to.chapterId, index + 1)}>Move down</Button>
      </div>
      {(index === 0 || index === screens.length) && <small>{screens.length === 0 ? "This Chapter has no other Screens; there is only one insertion position." : index === 0 ? "First position: Move up is unavailable." : "Last position: Move down is unavailable."}</small>}
      <p className="content-note" role="status">Proposed Screen position {index + 1} of {screens.length + 1} in “{destination.title}”.</p>
      <DocumentOrderList rows={proposed.map(screen => ({ id: screen.id, label: screen.title }))}
        movingId={screenId} disabled={unavailable}
        contextKey={`${scopeKey}:${to.chapterId}:${reviewKey(draft, screenId)}`}
        onGestureStart={onGestureStart} onChoose={at => choose(to.chapterId, at)} />
      {consequences && <div className="demo-reviewed-gap"><strong>Navigation after this move</strong>
        {consequences.nextChanges.length ? <ul>{consequences.nextChanges.map(change => <li key={change.overlayId}>“{name(snapshot, change.screenId)}” · Overlay “{snapshot.chapters.flatMap(chapter => chapter.screens).flatMap(screen => screen.overlays).find(guide => guide.id === change.overlayId)?.title}”: Next changes from “{name(snapshot, change.beforeScreenId)}” to “{name(snapshot, change.afterScreenId)}”.</li>)}</ul> : <p>Resolved Next Screen targets stay the same.</p>}
        {<p>{consequences.start.beforeScreenId !== consequences.start.afterScreenId ? `Demo start changes from “${name(snapshot, consequences.start.beforeScreenId)}” to “${name(snapshot, consequences.start.afterScreenId)}”.` : `Demo start stays “${name(snapshot, consequences.start.beforeScreenId)}”.`}</p>}
        <DemoNavigationIssues draft={previewDemoScreenMove(snapshot, { screenId, from, to })} issues={consequences.after.issues} />
      </div>}
      {!locked && (changed || state.conflict || (revision === null && error)) && <div className="form-error" role="alert"><p>Your requested position is retained. {anchorMissing ? "Its Chapter, anchor or Screen is unavailable. Cancel and choose again." : "Review the current position before submitting."}</p>
        {!anchorMissing && <>{describe(draft, candidate, "Current position for review")}<Button variant="neutral" disabled={disabled || stale} onClick={() => void prepare(true)}>Review current position</Button></>}
      </div>}
      {stale && <p className="content-note" role="status">This proposal belongs to an earlier Draft. Reconcile any unknown outcome before reopening the current Draft.</p>}
      <p>The screenshot and Overlays stay attached to this Screen.</p>
      {state.unknown && <Button disabled={state.pending} variant="neutral" onClick={onCheck}>Check Screen move outcome</Button>}
      {(error || state.error) && <p className="form-error" role="alert">{error || state.error}</p>}
      </div>
      <div className="demo-dialog-actions demo-ordering-actions"><Button variant="neutral" disabled={locked} onClick={onClose}>Cancel</Button>
        <Button disabled={unavailable || unchanged} onClick={submit}>{state.unknown ? "Move Screen" : preparing ? "Reviewing position…" : state.pending || working ? "Saving move…" : "Move Screen"}</Button></div>
    </DialogContent>
  </Dialog>;
}
