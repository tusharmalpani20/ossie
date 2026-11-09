import "./demo-dialog-anatomy.css";
import { useEffect, useRef, useState } from "react";
import { demoGuidePlacement, demoNavigation, type DemoScreenshotScreen, type DemoDraft, type DemoGuide, type DemoGuidePlacement } from "@ossie/shared";
import { IconButton } from "@ossie/ui/components/icon-button";
import { ArrowLeft, RefreshCw, Trash2 } from "lucide-react";
import { Dialog, DialogContent, DialogTitle, DialogDescription } from "@ossie/ui/components/dialog";
import type { StructureView } from "./draft-structure-controller";

export type DemoGuideDeletionReview = { draft: DemoDraft; guide: DemoGuide; placement: DemoGuidePlacement; revision: number };
// Review includes full Guide payloads, names/order and routes; Demo summary is unrelated.
const reviewKey = (draft: DemoDraft) => JSON.stringify({ title: draft.title, chapters: draft.chapters });
function context(draft: DemoDraft, id: string) {
  const chapter = draft.chapters.find(chapter => chapter.screens.some(screen => screen.overlays.some(guide => guide.id === id)));
  const screen = chapter?.screens.filter((screen): screen is DemoScreenshotScreen => !("cardKind" in screen)).find(screen => screen.overlays.some(guide => guide.id === id));
  const guide = screen?.overlays.find((guide): guide is DemoGuide => guide.type === "guide" && guide.id === id);
  return { chapter, screen, guide, placement: guide ? demoGuidePlacement(draft, id) : null };
}

export function DemoGuideDeleteDialog({ draft, guideId, state, stale, connected, onPrepare, onDelete, onCheck, onReview, onClose }: {
  draft: DemoDraft; guideId: string; state: StructureView; stale: boolean; connected: boolean;
  onPrepare: (id: string) => Promise<DemoGuideDeletionReview>;
  onDelete: (review: DemoGuideDeletionReview) => Promise<void>;
  onCheck: () => void; onReview: () => void; onClose: () => void;
}) {
  const [snapshot, setSnapshot] = useState(() => structuredClone(draft));
  const [placement, setPlacement] = useState(() => demoGuidePlacement(draft, guideId));
  const [revision, setRevision] = useState<number | null>(null);
  const [working, setWorking] = useState(false), [error, setError] = useState("");
  const alive = useRef(true), busy = useRef(false), confirmed = useRef(false);
  const connectionEpoch = useRef(0), isConnected = useRef(connected);
  isConnected.current = connected;
  const heading = useRef<HTMLHeadingElement>(null), trigger = useRef(document.activeElement as HTMLElement | null);
  const selected = context(snapshot, guideId), current = context(draft, guideId);
  const changed = reviewKey(snapshot) !== reviewKey(draft);
  const locked = working || state.pending || state.unknown;
  const needsReview = changed || state.conflict || revision === null;
  const after = { ...snapshot, chapters: snapshot.chapters.map(chapter => ({ ...chapter,
    screens: chapter.screens.map(screen => "cardKind" in screen ? screen : ({ ...screen, overlays: screen.overlays.filter(guide => guide.id !== guideId) })) })) };

  async function prepare() {
    if (busy.current || state.pending || state.unknown || stale || !connected || !current.guide) return;
    const epoch = connectionEpoch.current;
    busy.current = true; setWorking(true); setError("");
    try {
      const result = await onPrepare(guideId);
      if (!alive.current) return;
      if (!isConnected.current || epoch !== connectionEpoch.current) {
        setRevision(null); setError("Reconnect and review the current Guide before deleting."); return;
      }
      setSnapshot(structuredClone(result.draft)); setPlacement({ ...result.placement }); setRevision(result.revision); onReview();
    } catch (reason) { if (alive.current) setError(reason instanceof Error ? reason.message : "The Guide could not be reviewed."); }
    finally { busy.current = false; if (alive.current) setWorking(false); }
  }
  useEffect(() => { alive.current = true; void prepare(); return () => { alive.current = false; }; }, []);
  useEffect(() => {
    if (!connected) { connectionEpoch.current++; if (!state.unknown && !state.pending) setRevision(null); }
  }, [connected, state.unknown, state.pending]);
  useEffect(() => { if (locked) heading.current?.focus(); }, [locked]);
  function submit() {
    if (busy.current || locked || stale || !connected || needsReview || revision === null || !current.guide || !selected.guide) return;
    busy.current = true; setWorking(true); setError("");
    void onDelete({ draft: structuredClone(snapshot), guide: structuredClone(selected.guide), placement: { ...placement }, revision }).then(() => {
      if (alive.current) { confirmed.current = true; onClose(); }
    }).catch(reason => { if (alive.current) setError(reason instanceof Error ? reason.message : "The Guide could not be deleted."); })
      .finally(() => { busy.current = false; if (alive.current) setWorking(false); });
  }
  const previousIssues = new Set(demoNavigation(snapshot).issues.map(issue => JSON.stringify(issue)));
  const interruptsNavigation = demoNavigation(after).issues.some(issue => !previousIssues.has(JSON.stringify(issue)));
  return <Dialog open onOpenChange={open => { if (!open && !locked && !busy.current) onClose(); }}>
    <DialogContent className="demo-dialog-anatomy demo-screen-move-dialog demo-lifecycle-dialog demo-duplicate-dialog demo-guide-delete-dialog" initialFocus={heading} showCloseButton={!locked}
      finalFocus={() => confirmed.current ? false : trigger.current?.isConnected && trigger.current.getClientRects().length ? trigger.current : document.getElementById("demo-selected-heading")}>
      <div className="demo-lifecycle-header">
        <DialogTitle ref={heading} tabIndex={-1}>{state.unknown ? "Deletion not confirmed" : changed || state.conflict ? "The Guide changed" : "Delete Guide?"}</DialogTitle>
        <DialogDescription>{state.unknown ? "Check its status before trying again." : `Delete “${selected.guide?.title ?? "this Guide"}”?`}</DialogDescription>
      </div>
      <div className="demo-lifecycle-scroll">
        <p>The Screen and screenshot stay. You can undo this deletion.</p>
        {interruptsNavigation && <p className="content-note">This removes a route through your demo. Add another Guide or action before publishing.</p>}
        {!locked && !current.guide && <p className="form-error" role="alert">This Guide is no longer available.</p>}
        {!connected && !state.unknown && <p role="status">Reconnect before deleting.</p>}
        {!locked && needsReview && current.guide && <div className="form-error demo-move-stale-review" role="alert">
          <p>{changed || state.conflict ? "The Guide changed. Refresh before deleting." : working ? "Checking Guide…" : "Refresh the Guide before deleting."}</p>
          {!working && <IconButton label="Refresh Guide" disabled={stale || !connected} onClick={() => void prepare()}><RefreshCw /></IconButton>}
        </div>}
        {stale && <p role="status">Reopen this dialog from the current draft.</p>}
        {(error || state.error) && <p className="form-error" role="alert">{error || state.error}</p>}
        {state.unknown && <p role="status">Checking status won’t delete again.</p>}
      </div>
      <div className="demo-dialog-actions demo-lifecycle-actions">
        <IconButton label="Cancel" variant="neutral" disabled={locked} onClick={onClose}><ArrowLeft /></IconButton>
        {state.unknown ? <IconButton label="Check deletion status" disabled={state.pending} onClick={onCheck}><RefreshCw /></IconButton>
          : <IconButton label={state.pending ? "Deleting Guide…" : working ? "Checking Guide…" : "Delete Guide"} variant="danger" disabled={locked || stale || !connected || needsReview || !current.guide} onClick={submit}><Trash2 /></IconButton>}
      </div>
    </DialogContent>
  </Dialog>;
}
