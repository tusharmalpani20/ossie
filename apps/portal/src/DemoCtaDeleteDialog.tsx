import "./demo-cta-dialog.css";
import { useEffect, useRef, useState } from "react";
import { type DemoScreenshotScreen, type DemoDraft, type DemoCta, type DemoCtaPlacement } from "@ossie/shared";
import { Button } from "@ossie/ui/components/button";
import { Dialog, DialogContent, DialogTitle, DialogDescription } from "@ossie/ui/components/dialog";
import { DemoRetainedGuideReview } from "./DemoRetainedGuideReview";
import { DemoNavigationIssues } from "./DemoNavigationIssues";
import { demoCtaPlacement } from "./draft-demo-cta-result";
import type { StructureView } from "./draft-structure-controller";

export type DemoCtaDeletionReview = { draft: DemoDraft; cta: DemoCta; placement: DemoCtaPlacement; revision: number };
// Review includes full CTA payloads, names/order and routes; Demo summary is unrelated.
const reviewKey = (draft: DemoDraft) => JSON.stringify({ title: draft.title, chapters: draft.chapters });
function context(draft: DemoDraft, id: string) {
  const chapter = draft.chapters.find(chapter => chapter.screens.some(screen => screen.overlays.some(cta => cta.id === id)));
  const screen = chapter?.screens.filter((screen): screen is DemoScreenshotScreen => !("cardKind" in screen)).find(screen => screen.overlays.some(cta => cta.id === id));
  const cta = screen?.overlays.find((cta): cta is DemoCta => cta.type === "cta" && cta.id === id);
  return { chapter, screen, cta, placement: cta ? demoCtaPlacement(draft, id) : null };
}

export function DemoCtaDeleteDialog({ draft, ctaId, state, stale, connected, onPrepare, onDelete, onCheck, onReview, onClose }: {
  draft: DemoDraft; ctaId: string; state: StructureView; stale: boolean; connected: boolean;
  onPrepare: (id: string) => Promise<DemoCtaDeletionReview>;
  onDelete: (review: DemoCtaDeletionReview) => Promise<void>;
  onCheck: () => void; onReview: () => void; onClose: () => void;
}) {
  const [snapshot, setSnapshot] = useState(() => structuredClone(draft));
  const [placement, setPlacement] = useState(() => demoCtaPlacement(draft, ctaId));
  const [revision, setRevision] = useState<number | null>(null);
  const [working, setWorking] = useState(false), [error, setError] = useState("");
  const alive = useRef(true), busy = useRef(false), confirmed = useRef(false);
  const connectionEpoch = useRef(0), isConnected = useRef(connected);
  isConnected.current = connected;
  const heading = useRef<HTMLHeadingElement>(null), trigger = useRef(document.activeElement as HTMLElement | null);
  const selected = context(snapshot, ctaId), current = context(draft, ctaId);
  const changed = reviewKey(snapshot) !== reviewKey(draft);
  const locked = working || state.pending || state.unknown;
  const needsReview = changed || state.conflict || revision === null;
  const after = { ...snapshot, chapters: snapshot.chapters.map(chapter => ({ ...chapter,
    screens: chapter.screens.map(screen => "cardKind" in screen ? screen : ({ ...screen, overlays: screen.overlays.filter(cta => cta.id !== ctaId) })) })) };

  async function prepare() {
    if (busy.current || state.pending || state.unknown || stale || !connected || !current.cta) return;
    const epoch = connectionEpoch.current;
    busy.current = true; setWorking(true); setError("");
    try {
      const result = await onPrepare(ctaId);
      if (!alive.current) return;
      if (!isConnected.current || epoch !== connectionEpoch.current) {
        setRevision(null); setError("Reconnect and review the current CTA before deleting."); return;
      }
      setSnapshot(structuredClone(result.draft)); setPlacement({ ...result.placement }); setRevision(result.revision); onReview();
    } catch (reason) { if (alive.current) setError(reason instanceof Error ? reason.message : "The CTA could not be reviewed."); }
    finally { busy.current = false; if (alive.current) setWorking(false); }
  }
  useEffect(() => { alive.current = true; void prepare(); return () => { alive.current = false; }; }, []);
  useEffect(() => {
    if (!connected) { connectionEpoch.current++; if (!state.unknown && !state.pending) setRevision(null); }
  }, [connected, state.unknown, state.pending]);
  useEffect(() => { if (locked) heading.current?.focus(); }, [locked]);
  function submit() {
    if (busy.current || locked || stale || !connected || needsReview || revision === null || !current.cta || !selected.cta) return;
    busy.current = true; setWorking(true); setError("");
    void onDelete({ draft: structuredClone(snapshot), cta: structuredClone(selected.cta), placement: { ...placement }, revision }).then(() => {
      if (alive.current) { confirmed.current = true; onClose(); }
    }).catch(reason => { if (alive.current) setError(reason instanceof Error ? reason.message : "The CTA could not be deleted."); })
      .finally(() => { busy.current = false; if (alive.current) setWorking(false); });
  }
  function describe(value: DemoDraft, label: string) {
    const target = context(value, ctaId);
    if (!target.cta || !target.placement || !target.screen || !target.chapter) return null;
    const name = (id: string | null) => target.screen!.overlays.find(cta => cta.id === id)?.title ?? "Unavailable Overlay";
    return <div className="demo-reviewed-gap demo-deletion-snapshot"><h3>{label}</h3>
      <p>{value.title} · {target.chapter.title}</p><p><strong>Screen:</strong> {target.screen.title}</p>
      <p>{target.placement.previousOverlayId ? `After “${name(target.placement.previousOverlayId)}”` : "At the Screen’s Overlay start"}{target.placement.nextOverlayId ? ` · Before “${name(target.placement.nextOverlayId)}”` : " · At the Screen’s Overlay end"}</p>
      <DemoRetainedGuideReview draft={value} guide={target.cta} />
    </div>;
  }
  return <Dialog open onOpenChange={open => { if (!open && !locked && !busy.current) onClose(); }}>
    <DialogContent className="demo-screen-move-dialog demo-guide-delete-dialog demo-cta-dialog" initialFocus={heading} showCloseButton={!locked}
      finalFocus={() => confirmed.current ? false : trigger.current?.isConnected && trigger.current.getClientRects().length ? trigger.current : document.getElementById("demo-selected-heading")}>
      <div className="demo-ordering-heading"><DialogTitle ref={heading} tabIndex={-1}>{state.unknown ? "CTA deletion awaiting confirmation" : changed || state.conflict ? "The CTA changed" : "Delete CTA?"}</DialogTitle>
      <DialogDescription>{state.unknown ? "This attempt has no confirmed outcome yet. The reviewed CTA remains visible below." : `Remove “${selected.cta?.title ?? "Unavailable CTA"}” from this Draft.`}</DialogDescription></div>
      <div className="demo-ordering-review">
      <div className={`demo-deletion-snapshots${!locked && needsReview && current.cta && changed ? " demo-deletion-comparing" : ""}`}>
        {describe(snapshot, changed ? "Original reviewed CTA" : "CTA to remove")}
        {!locked && needsReview && current.cta && changed && describe(draft, "Current CTA for fresh review")}
      </div>
      <p>The full CTA stays retained for Undo and history. Its Screen and screenshot stay unchanged. Existing Publications do not change.</p>
      <div className="demo-reviewed-gap"><strong>Navigation after this deletion</strong><p>Surviving Overlays keep their saved destinations and resolved Next targets.</p><DemoNavigationIssues draft={after} /></div>
      {!locked && !current.cta && <p className="form-error" role="alert">This CTA is no longer available. Cancel and choose another CTA.</p>}
      {!connected && !state.unknown && <p role="status">Reconnect and review the current CTA before deleting. Your full review is retained.</p>}
      {!locked && needsReview && current.cta && <div className="form-error demo-move-stale-review" role="alert">
        <p>{changed || state.conflict ? "The CTA or reviewed navigation changed. Review the current full CTA before confirming again." : "Review the current CTA before confirming deletion."}</p>
        <Button disabled={stale || !connected} onClick={() => void prepare()}>Review current CTA</Button></div>}
      {stale && <p role="status">This review belongs to an earlier Draft. Resolve any unknown outcome before reopening.</p>}
      {(error || state.error) && <p className="form-error" role="alert">{error || state.error}</p>}
      {state.unknown && <><p role="status">Editing is paused until the outcome is known. Checking does not send another Delete request.</p>
        <Button disabled={state.pending} onClick={onCheck}>Check deletion status</Button></>}
      </div>
      <div className="demo-dialog-actions demo-ordering-actions"><Button variant="neutral" disabled={locked} onClick={onClose}>Cancel</Button>
        <Button variant="danger" disabled={locked || stale || !connected || needsReview || !current.cta} onClick={submit}>{state.unknown ? state.pending ? "Checking deletion…" : "Delete CTA" : state.pending || working ? revision === null ? "Reviewing CTA…" : "Deleting CTA…" : "Delete CTA"}</Button></div>
    </DialogContent>
  </Dialog>;
}
