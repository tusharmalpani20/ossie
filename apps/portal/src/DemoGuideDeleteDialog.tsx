import { useEffect, useRef, useState } from "react";
import { demoGuidePlacement, type DemoScreenshotScreen, type DemoDraft, type DemoGuide, type DemoGuidePlacement } from "@ossie/shared";
import { Button } from "@ossie/ui/components/button";
import { Dialog, DialogContent, DialogTitle, DialogDescription } from "@ossie/ui/components/dialog";
import { DemoRetainedGuideReview } from "./DemoRetainedGuideReview";
import { DemoNavigationIssues } from "./DemoNavigationIssues";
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
  function describe(value: DemoDraft, label: string) {
    const target = context(value, guideId);
    if (!target.guide || !target.placement || !target.screen || !target.chapter) return null;
    const name = (id: string | null) => target.screen!.overlays.find(guide => guide.id === id)?.title ?? "Unavailable Guide";
    return <div className="demo-reviewed-gap demo-deletion-snapshot"><h3>{label}</h3>
      <p>{value.title} · {target.chapter.title}</p><p><strong>Screen:</strong> {target.screen.title}</p>
      <p>{target.placement.previousGuideId ? `After “${name(target.placement.previousGuideId)}”` : "At the Screen’s Guide start"}{target.placement.nextGuideId ? ` · Before “${name(target.placement.nextGuideId)}”` : " · At the Screen’s Guide end"}</p>
      <DemoRetainedGuideReview draft={value} guide={target.guide} />
    </div>;
  }
  return <Dialog open onOpenChange={open => { if (!open && !locked && !busy.current) onClose(); }}>
    <DialogContent className="demo-screen-move-dialog demo-guide-delete-dialog" initialFocus={heading} showCloseButton={!locked}
      finalFocus={() => confirmed.current ? false : trigger.current?.isConnected && trigger.current.getClientRects().length ? trigger.current : document.getElementById("demo-selected-heading")}>
      <DialogTitle ref={heading} tabIndex={-1}>{state.unknown ? "Guide deletion awaiting confirmation" : changed || state.conflict ? "The Guide changed" : "Delete Guide?"}</DialogTitle>
      <DialogDescription>{state.unknown ? "This attempt has no confirmed outcome yet. The reviewed Guide remains visible below." : `Remove “${selected.guide?.title ?? "Unavailable Guide"}” from this Draft.`}</DialogDescription>
      <div className={`demo-deletion-snapshots${!locked && needsReview && current.guide && changed ? " demo-deletion-comparing" : ""}`}>
        {describe(snapshot, changed ? "Original reviewed Guide" : "Guide to remove")}
        {!locked && needsReview && current.guide && changed && describe(draft, "Current Guide for fresh review")}
      </div>
      <p>The full Guide stays retained for Undo and history. Its Screen and screenshot stay unchanged. Existing Publications do not change.</p>
      <div className="demo-reviewed-gap"><strong>Navigation after this deletion</strong><p>Surviving Guides keep their saved destinations and resolved Next targets.</p><DemoNavigationIssues draft={after} /></div>
      {!locked && !current.guide && <p className="form-error" role="alert">This Guide is no longer available. Cancel and choose another Guide.</p>}
      {!connected && !state.unknown && <p role="status">Reconnect and review the current Guide before deleting. Your full review is retained.</p>}
      {!locked && needsReview && current.guide && <div className="form-error demo-move-stale-review" role="alert">
        <p>{changed || state.conflict ? "The Guide or reviewed navigation changed. Review the current full Guide before confirming again." : "Review the current Guide before confirming deletion."}</p>
        <Button disabled={stale || !connected} onClick={() => void prepare()}>Review current Guide</Button></div>}
      {stale && <p role="status">This review belongs to an earlier Draft. Resolve any unknown outcome before reopening.</p>}
      {(error || state.error) && <p className="form-error" role="alert">{error || state.error}</p>}
      {state.unknown && <><p role="status">Editing is paused until the outcome is known. Checking does not send another Delete request.</p>
        <Button disabled={state.pending} onClick={onCheck}>Check deletion status</Button></>}
      <div className="demo-dialog-actions"><Button variant="neutral" disabled={locked} onClick={onClose}>Cancel</Button>
        <Button variant="danger" disabled={locked || stale || !connected || needsReview || !current.guide} onClick={submit}>{state.unknown ? state.pending ? "Checking deletion…" : "Delete Guide" : state.pending || working ? revision === null ? "Reviewing Guide…" : "Deleting Guide…" : "Delete Guide"}</Button></div>
    </DialogContent>
  </Dialog>;
}
