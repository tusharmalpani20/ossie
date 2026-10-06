import { useEffect, useRef, useState } from "react";
import {
  demoChapterPlacement,
  demoChapterMoveConsequences,
  previewDemoChapterMove,
  type DemoChapter,
  type DemoChapterPlacement,
  type DemoDraft,
} from "@ossie/shared";
import { Button } from "@ossie/ui/components/button";
import {
  Dialog,
  DialogContent,
  DialogTitle,
  DialogDescription,
} from "@ossie/ui/components/dialog";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@ossie/ui/components/select";
import { DemoNavigationIssues } from "./DemoNavigationIssues";
import { DocumentOrderList } from "./DocumentOrderList";
import type { StructureView } from "./draft-structure-controller";

// Freeze the whole target, but only sibling metadata used to review navigation.
// An unrelated Draft Summary edit does not invalidate this reviewed position.
const reviewKey = (draft: DemoDraft, chapterId: string) =>
  JSON.stringify(draft.chapters.map(chapter => chapter.id === chapterId ? chapter : {
    id: chapter.id,
    title: chapter.title,
    screens: chapter.screens.map(screen => ({
      id: screen.id,
      title: screen.title,
      overlays: screen.overlays.map(guide => ({
        id: guide.id,
        title: guide.title,
        ...((guide.type === "guide" || guide.type === "cta") ? { destination: guide.destination } : {}),
      })),
    })),
  }));

export function DemoChapterMoveDialog({
  draft, chapterId, state, stale, onPrepare, onMove, onCheck, onReview, onClose,
  disabled = false, scopeKey = "", onGestureStart,
}: {
  draft: DemoDraft;
  chapterId: string;
  state: StructureView;
  stale: boolean;
  disabled?: boolean;
  scopeKey?: string;
  onGestureStart?: () => boolean;
  onPrepare: (chapterId: string, to: DemoChapterPlacement) => Promise<{
    draft: DemoDraft;
    chapter: DemoChapter;
    from: DemoChapterPlacement;
    to: DemoChapterPlacement;
    revision: number;
  }>;
  onMove: (
    chapter: DemoChapter,
    from: DemoChapterPlacement,
    to: DemoChapterPlacement,
    revision: number,
  ) => Promise<void>;
  onCheck: () => void;
  onReview: () => void;
  onClose: () => void;
}) {
  const [snapshot, setSnapshot] = useState(() => structuredClone(draft));
  const [from, setFrom] = useState(() => demoChapterPlacement(draft, chapterId));
  const [to, setTo] = useState(() => demoChapterPlacement(draft, chapterId));
  const [revision, setRevision] = useState<number | null>(null);
  const [working, setWorking] = useState(false);
  const [preparing, setPreparing] = useState(false);
  const [error, setError] = useState("");
  const alive = useRef(true), busy = useRef(false);
  const heading = useRef<HTMLHeadingElement>(null);
  const trigger = useRef(document.activeElement as HTMLElement | null);
  const selected = snapshot.chapters.find(chapter => chapter.id === chapterId)!;
  const changed = reviewKey(snapshot, chapterId) !== reviewKey(draft, chapterId);
  const locked = working || state.pending || state.unknown;
  const unchanged = JSON.stringify(from) === JSON.stringify(to);
  const chapters = snapshot.chapters.filter(chapter => chapter.id !== chapterId);
  const index = to.nextChapterId === null
    ? chapters.length
    : chapters.findIndex(chapter => chapter.id === to.nextChapterId);
  const options = Array.from({ length: chapters.length + 1 }, (_, i) => ({
    value: String(i),
    label: `${i + 1} of ${chapters.length + 1} · ${i === 0
      ? "At the start"
      : `After “${chapters[i - 1]!.title}”`}`,
  }));
  const position = (i: number): DemoChapterPlacement => ({
    previousChapterId: chapters[i - 1]?.id ?? null,
    nextChapterId: chapters[i]?.id ?? null,
  });

  const currentChapters = draft.chapters.filter(chapter => chapter.id !== chapterId);
  const targetVisible = draft.chapters.some(chapter => chapter.id === chapterId);
  const anchorMissing = !targetVisible || (to.previousChapterId !== null &&
    !currentChapters.some(chapter => chapter.id === to.previousChapterId));
  const unavailable = disabled || locked || stale || changed || state.conflict || revision === null || anchorMissing;
  const proposed = [...chapters.slice(0, index), selected, ...chapters.slice(index)];
  function choose(at: number) {
    if (unavailable || busy.current) return;
    setTo(position(at)); setError(""); onReview();
  }
  const currentIndex = to.previousChapterId === null ? 0 :
    currentChapters.findIndex(chapter => chapter.id === to.previousChapterId) + 1;
  // Fresh review preserves the requested preceding anchor; only its successor changes.
  const candidate: DemoChapterPlacement = {
    previousChapterId: currentChapters[currentIndex - 1]?.id ?? null,
    nextChapterId: currentChapters[currentIndex]?.id ?? null,
  };
  const showConsequences = !unchanged && !changed && !state.conflict &&
    !state.unknown && !stale;
  const consequences = showConsequences
    ? demoChapterMoveConsequences(snapshot, { chapterId, from, to })
    : null;
  const screenName = (value: DemoDraft, id: string | null) => id === null
    ? "No Screen"
    : value.chapters.flatMap(chapter => chapter.screens)
      .find(screen => screen.id === id)?.title ?? "Unavailable Screen";
  const chapterName = (value: DemoDraft, id: string) =>
    value.chapters.find(chapter => chapter.id === id)?.title ?? "Unavailable Chapter";

  function describe(value: DemoDraft, placement: DemoChapterPlacement, label: string) {
    const target = value.chapters.find(chapter => chapter.id === chapterId);
    const items = value.chapters.filter(chapter => chapter.id !== chapterId);
    const at = placement.previousChapterId === null ? 0 :
      items.findIndex(chapter => chapter.id === placement.previousChapterId) + 1;
    return <div className="demo-reviewed-gap">
      <strong>{label}</strong>
      <p>{target?.title ?? selected.title}</p>
      <p>Chapter {at + 1} of {items.length + (target ? 1 : 0)}</p>
      <p>{placement.previousChapterId === null ? "At the start of the Demo" :
        `After “${chapterName(value, placement.previousChapterId)}”`}</p>
      <p>{placement.nextChapterId === null ? "At the end of the Demo" :
        `Before “${chapterName(value, placement.nextChapterId)}”`}</p>
    </div>;
  }

  async function prepare(refresh: boolean) {
    if (busy.current || state.pending || state.unknown || stale ||
      (refresh && (disabled || anchorMissing))) return;
    busy.current = true;
    setWorking(true);
    setPreparing(true);
    setError("");
    try {
      const result = await onPrepare(chapterId, { ...(refresh ? candidate : to) });
      if (!alive.current) return;
      setSnapshot(structuredClone(result.draft));
      setFrom({ ...result.from });
      setTo({ ...result.to });
      setRevision(result.revision);
      onReview();
    } catch (reason) {
      if (alive.current) setError(reason instanceof Error ? reason.message :
        "The Chapter position could not be reviewed.");
    } finally {
      busy.current = false;
      if (alive.current) {
        setWorking(false);
        setPreparing(false);
      }
    }
  }
  useEffect(() => {
    alive.current = true;
    void prepare(false);
    return () => { alive.current = false; };
  }, []);
  useEffect(() => { if (locked) heading.current?.focus(); }, [locked]);

  function submit() {
    if (busy.current || unavailable || unchanged) return;
    busy.current = true;
    setWorking(true);
    setError("");
    void onMove(structuredClone(selected), { ...from }, { ...to }, revision)
      .then(() => { if (alive.current) onClose(); })
      .catch(reason => {
        if (alive.current) setError(reason instanceof Error ? reason.message :
          "The Chapter could not be moved.");
      })
      .finally(() => {
        busy.current = false;
        if (alive.current) setWorking(false);
      });
  }

  return <Dialog open onOpenChange={open => {
    if (!open && !locked && !busy.current) onClose();
  }}>
    <DialogContent className="demo-screen-move-dialog demo-ordering-dialog" initialFocus={heading}
      showCloseButton={!locked}
      finalFocus={() => trigger.current?.isConnected && trigger.current.getClientRects().length
        ? trigger.current : document.getElementById("demo-selected-heading")}>
      <div className="demo-ordering-heading">
      <DialogTitle ref={heading} tabIndex={-1}>
        {state.unknown ? "Check the Chapter order" : "Move Chapter"}
      </DialogTitle>
      <DialogDescription>{state.unknown
        ? "Editing is paused. The order behind this dialog is unverified; check this exact attempt before moving again."
        : `Choose a position for “${selected.title}”. Its Screens stay attached.`}
      </DialogDescription>
      </div>
      <div className="demo-ordering-review">
      <div className="demo-move-positions">
        {describe(snapshot, from, state.unknown ? "Last confirmed before request" : "Current reviewed position")}
        {describe(snapshot, to, "Requested position")}
      </div>
      <div className="demo-move-controls demo-chapter-move-controls">
        <label>Insert Chapter position
          <Select items={options} value={String(index)}
            disabled={unavailable}
            onValueChange={value => {
              if (value !== null) {
                choose(Number(value));
              }
            }}>
            <SelectTrigger><SelectValue /></SelectTrigger>
            <SelectContent>{options.map(option =>
              <SelectItem key={option.value} value={option.value}>{option.label}</SelectItem>)}</SelectContent>
          </Select>
        </label>
      </div>
      <div className="demo-ordering-buttons">
        <Button variant="neutral" disabled={unavailable || index <= 0} onClick={() => choose(index - 1)}>Move up</Button>
        <Button variant="neutral" disabled={unavailable || index >= chapters.length} onClick={() => choose(index + 1)}>Move down</Button>
      </div>
      {(index === 0 || index === chapters.length) && <small>{chapters.length === 0 ? "This Demo has one Chapter; there is no other position." : index === 0 ? "First position: Move up is unavailable." : "Last position: Move down is unavailable."}</small>}
      <p className="content-note" role="status">Proposed Chapter position {index + 1} of {chapters.length + 1}.</p>
      <DocumentOrderList rows={proposed.map(chapter => ({ id: chapter.id, label: chapter.title }))}
        movingId={chapterId} disabled={unavailable}
        contextKey={`${scopeKey}:${reviewKey(draft, chapterId)}`}
        onGestureStart={onGestureStart} onChoose={choose} />
      <div className="demo-reviewed-gap">
        <strong>{selected.screens.length} {selected.screens.length === 1 ? "Screen" : "Screens"} stay attached</strong>
        <p>{selected.screens[0] ? `First Screen: “${selected.screens[0].title}”` : "No first Screen. This Chapter is empty."}</p>
        {selected.screens.length > 0 && <ol>{selected.screens.map(screen =>
          <li key={screen.id}>{screen.title}</li>)}</ol>}
      </div>
      {consequences && <div className="demo-reviewed-gap">
        <strong>Navigation after this move</strong>
        {consequences.nextChanges.length ? <ul>{consequences.nextChanges.map(change => {
          const guide = snapshot.chapters.flatMap(chapter => chapter.screens)
            .flatMap(screen => screen.overlays).find(guide => guide.id === change.overlayId);
          return <li key={change.overlayId}>“{screenName(snapshot, change.screenId)}” · Overlay “{guide?.title}”:
            Next changes from “{screenName(snapshot, change.beforeScreenId)}” to “{screenName(snapshot, change.afterScreenId)}”.</li>;
        })}</ul> : <p>Resolved Next Screen targets stay the same.</p>}
        <p>{consequences.start.beforeScreenId !== consequences.start.afterScreenId
          ? `Demo start changes from “${screenName(snapshot, consequences.start.beforeScreenId)}” to “${screenName(snapshot, consequences.start.afterScreenId)}”.`
          : `Demo start stays “${screenName(snapshot, consequences.start.beforeScreenId)}”.`}</p>
        <DemoNavigationIssues draft={previewDemoChapterMove(snapshot, { chapterId, from, to })}
          issues={consequences.after.issues} />
      </div>}
      {!locked && (changed || state.conflict || (revision === null && error)) &&
        <div className="form-error demo-move-stale-review" role="alert">
          <p>Your requested position is retained. {anchorMissing
            ? "Its Chapter or preceding anchor is unavailable. Cancel and choose again."
            : "Review the current position before submitting."}</p>
          {!anchorMissing && <>
            <p>Current order: {draft.chapters.map(chapter => chapter.title).join(" → ")}</p>
            {describe(draft, demoChapterPlacement(draft, chapterId), "Current Chapter position")}
            {describe(draft, candidate, "Requested position in current order")}
            <Button variant="neutral" disabled={disabled || stale} onClick={() => void prepare(true)}>
              Review current position
            </Button>
          </>}
        </div>}
      {stale && <p className="content-note" role="status">
        This proposal belongs to an earlier Draft. Reconcile any unknown outcome before reopening the current Draft.
      </p>}
      {unchanged && !state.unknown && <p>Choose a different position to move this Chapter.</p>}
      <p>Its Screens, Overlays and original media stay attached. Existing Publications stay unchanged.</p>
      {state.unknown && <Button disabled={state.pending} variant="neutral" onClick={onCheck}>
        Check Chapter move outcome
      </Button>}
      {(error || state.error) && <p className="form-error" role="alert">{error || state.error}</p>}
      </div>
      <div className="demo-dialog-actions demo-ordering-actions">
        <Button variant="neutral" disabled={locked} onClick={onClose}>Cancel</Button>
        <Button disabled={unavailable || unchanged}
          onClick={submit}>
          {state.unknown ? "Move Chapter" : preparing ? "Reviewing position…" :
            state.pending || working ? "Saving move…" : "Move Chapter"}
        </Button>
      </div>
    </DialogContent>
  </Dialog>;
}
