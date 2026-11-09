import "./demo-dialog-anatomy.css";
import { useEffect, useRef, useState } from "react";
import { validateDemoChapterInput, type DemoChapterInput, type DemoChapterPlacement, type DemoDraft } from "@ossie/shared";
import { IconButton } from "@ossie/ui/components/icon-button";
import { ArrowLeft, FolderPlus, RefreshCw } from "lucide-react";
import { Button } from "@ossie/ui/components/button";
import { Field } from "@ossie/ui/components/field";
import { Input } from "@ossie/ui/components/input";
import { Dialog, DialogContent, DialogTitle, DialogDescription } from "@ossie/ui/components/dialog";
import type { StructureView } from "./draft-structure-controller";

const chapters = (draft: DemoDraft) => draft.chapters.map(chapter => ({ id: chapter.id, title: chapter.title }));

/** The proposed name and original adjacent Chapters survive until explicit review. */
export function DemoChapterInsertDialog({ draft, placement, state, stale, onPrepare, onCreate, onCheck, onReview, onClose }: {
  draft: DemoDraft;
  placement: DemoChapterPlacement;
  state: StructureView;
  stale: boolean;
  onPrepare: (placement: DemoChapterPlacement) => Promise<{ draft: DemoDraft; revision: number; placement: DemoChapterPlacement }>;
  onCreate: (input: DemoChapterInput, placement: DemoChapterPlacement, revision: number) => Promise<void>;
  onCheck: () => void;
  onReview: () => void;
  onClose: () => void;
}) {
  const [reviewed, setReviewed] = useState(() => ({ ...placement }));
  const [original, setOriginal] = useState(() => chapters(draft));
  const [revision, setRevision] = useState<number | null>(null);
  const [title, setTitle] = useState("");
  const [fieldError, setFieldError] = useState("");
  const [error, setError] = useState("");
  const [working, setWorking] = useState(false);
  const [preparing, setPreparing] = useState(false);
  const alive = useRef(true), busy = useRef(false), confirmed = useRef(false);
  const trigger = useRef(document.activeElement as HTMLElement | null);
  const heading = useRef<HTMLHeadingElement>(null), input = useRef<HTMLInputElement>(null);
  const current = chapters(draft);
  const changed = JSON.stringify(original) !== JSON.stringify(current);
  const anchorMissing = placement.previousChapterId !== null && !current.some(chapter => chapter.id === placement.previousChapterId);
  const currentIndex = placement.previousChapterId === null ? 0 : current.findIndex(chapter => chapter.id === placement.previousChapterId) + 1;
  const candidate = { previousChapterId: current[currentIndex - 1]?.id ?? null, nextChapterId: current[currentIndex]?.id ?? null };
  const locked = state.pending || state.unknown || working;
  async function prepare(refresh: boolean) {
    if (busy.current || state.pending || state.unknown || stale || anchorMissing) return;
    busy.current = true; setWorking(true); setPreparing(true); setError("");
    try {
      const result = await onPrepare(refresh ? { ...candidate } : { ...reviewed });
      if (!alive.current) return;
      setOriginal(chapters(result.draft)); setReviewed({ ...result.placement }); setRevision(result.revision); onReview();
    } catch (reason) {
      if (alive.current) setError(reason instanceof Error ? reason.message : "The Chapter position could not be reviewed.");
    } finally {
      busy.current = false;
      if (alive.current) { setWorking(false); setPreparing(false); }
    }
  }
  useEffect(() => {
    alive.current = true;
    void prepare(false);
    return () => { alive.current = false; };
  }, []);
  useEffect(() => { if (locked) heading.current?.focus(); }, [locked]);
  function submit() {
    if (locked || busy.current || stale || changed || state.conflict || anchorMissing || revision === null) return;
    let value: DemoChapterInput;
    try { value = validateDemoChapterInput({ title }); }
    catch {
      setFieldError(title.trim() ? "Use 1–255 characters without unsupported characters." : "Give this Chapter a title."); input.current?.focus(); return;
    }
    busy.current = true; setWorking(true); setError(""); setFieldError("");
    void onCreate(value, { ...reviewed }, revision).then(() => {
      if (!alive.current) return;
      confirmed.current = true; onClose();
    }).catch(reason => {
      if (alive.current) setError(reason instanceof Error ? reason.message : "The Chapter could not be added.");
    }).finally(() => { busy.current = false; if (alive.current) setWorking(false); });
  }
  function gap(items: typeof original, position: DemoChapterPlacement, label: string) {
    const previous = items.find(chapter => chapter.id === position.previousChapterId), next = items.find(chapter => chapter.id === position.nextChapterId);
    return <div className="demo-reviewed-gap"><strong>{label}</strong>
      <p>{previous ? `After “${previous.title}”` : "At the start"}</p><p>{next ? `Before “${next.title}”` : "At the end"}</p></div>;
  }
  return <Dialog open onOpenChange={open => { if (!open && !locked && !busy.current) onClose(); }}>
    <DialogContent className="demo-dialog-anatomy demo-chapter-insert-dialog" initialFocus={heading} showCloseButton={!locked}
      finalFocus={() => confirmed.current ? false : trigger.current?.isConnected && trigger.current.getClientRects().length
        ? trigger.current : document.getElementById("demo-selected-heading")}>
      <header className="demo-dialog-header"><DialogTitle ref={heading} tabIndex={-1}>{state.unknown ? "Chapter insertion not confirmed" : preparing ? "Review Chapter position" : "Add Chapter"}</DialogTitle>
      <DialogDescription>{state.unknown ? "Check this exact attempt before adding another Chapter." : "Name an empty Chapter and review its exact position."}</DialogDescription></header>
      <div className="demo-dialog-body">
      {fieldError && <p className="form-error" role="alert">{fieldError}</p>}
      {stale && <p className="content-note" role="status">This proposal belongs to an earlier Draft. Check any unconfirmed outcome before closing and reopening the current Draft.</p>}
      {state.unknown ? <div className="demo-reviewed-gap"><strong>Retained Chapter title</strong><p>{title}</p></div>
        : <Field id="demo-new-chapter-title" label="Chapter title (required)" help="Up to 255 characters." error={fieldError}>
          <Input id="demo-new-chapter-title" ref={input} required maxLength={255} value={title} disabled={stale || locked}
            aria-invalid={!!fieldError} aria-describedby={`demo-new-chapter-title-help${fieldError ? " demo-new-chapter-title-error" : ""}`}
            onChange={event => { setTitle(event.target.value); setFieldError(""); }} />
        </Field>}
      {gap(original, reviewed, "Reviewed Chapter position")}
      {!locked && (changed || state.conflict || anchorMissing || (revision === null && error)) && <div className="form-error" role="alert">
        <p>{anchorMissing ? "The reviewed Chapter position is unavailable. Cancel and choose a new position." : "Your Chapter title and original position are retained. Explicitly review the current position before adding it."}</p>
        {!anchorMissing && <>{gap(current, candidate, "Current position for review")}
          <Button variant="neutral" disabled={stale} onClick={() => void prepare(true)}>Review current position</Button></>}
      </div>}
      {state.unknown && <div className="content-note" role="status"><strong>Editing is paused</strong><p>Check the outcome before adding another copy.</p></div>}
      <p>The new Chapter starts with no Screens. Existing Screens, Project Media Assets and Publications stay unchanged.</p>
      {(error || state.error) && <p className="form-error" role="alert">{error || state.error}</p>}
      </div>
      <footer className="demo-dialog-actions">
        <IconButton label="Cancel" variant="neutral" disabled={locked} onClick={onClose}><ArrowLeft /></IconButton>
        {state.unknown ? <IconButton label="Check Chapter outcome" disabled={state.pending} onClick={onCheck}><RefreshCw /></IconButton>
          : <IconButton label={preparing ? "Reviewing position…" : state.pending || working ? "Adding Chapter…" : "Add Chapter"} disabled={stale || locked || changed || state.conflict || anchorMissing || revision === null || !!fieldError} onClick={submit}><FolderPlus /></IconButton>}
      </footer>
    </DialogContent>
  </Dialog>;
}
