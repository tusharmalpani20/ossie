import "./demo-cta-dialog.css";
import { useEffect, useRef, useState } from "react";
import { type DemoScreenshotScreen, type DemoDraft, type DemoHighlight, type DemoHighlightPlacement } from "@ossie/shared";
import { Button } from "@ossie/ui/components/button";
import { Dialog, DialogContent, DialogTitle, DialogDescription } from "@ossie/ui/components/dialog";
import { DemoRetainedGuideReview } from "./DemoRetainedGuideReview";
import { demoHighlightPlacement, sameDemoHighlightPlacement } from "./draft-demo-highlight-result";
import type { StructureView } from "./draft-structure-controller";

export type DemoHighlightDeletionReview = { draft: DemoDraft; highlight: DemoHighlight; placement: DemoHighlightPlacement; revision: number };
// Full literal payload and named parent/gap context are reviewed; Summary is unrelated.
const reviewKey = (draft: DemoDraft) => JSON.stringify({ title: draft.title, chapters: draft.chapters });
function context(draft: DemoDraft, id: string) {
  const chapter = draft.chapters.find(chapter => chapter.screens.some(screen => screen.overlays.some(highlight => highlight.id === id)));
  const screen = chapter?.screens.filter((screen): screen is DemoScreenshotScreen => !("cardKind" in screen)).find(screen => screen.overlays.some(highlight => highlight.id === id));
  const highlight = screen?.overlays.find((highlight): highlight is DemoHighlight => highlight.type === "highlight" && highlight.id === id);
  return { chapter, screen, highlight, placement: highlight ? demoHighlightPlacement(draft, id) : null };
}

export function DemoHighlightDeleteDialog({ draft, highlightId, state, stale, connected, onPrepare, onDelete, onCheck, onReview, onClose }: {
  draft: DemoDraft; highlightId: string; state: StructureView; stale: boolean; connected: boolean;
  onPrepare: (id: string) => Promise<DemoHighlightDeletionReview>;
  onDelete: (review: DemoHighlightDeletionReview) => Promise<void>;
  onCheck: () => void; onReview: () => void; onClose: () => void;
}) {
  // A mounted destructive review belongs to one immutable target and source Screen.
  // Retain that snapshot if props change, including during an uncertain operation.
  const identity = useRef({ id: highlightId, screenId: context(draft, highlightId).screen?.id });
  const id = identity.current.id;
  const [snapshot, setSnapshot] = useState(() => structuredClone(draft));
  const [placement, setPlacement] = useState(() => demoHighlightPlacement(draft, id));
  const [revision, setRevision] = useState<number | null>(null);
  const [working, setWorking] = useState(false), [error, setError] = useState("");
  const alive = useRef(true), busy = useRef(false), confirmed = useRef(false);
  const preparationEpoch = useRef(0);
  const latestContext = useRef({ connected, stale, highlightId, screenId: context(draft, id).screen?.id });
  const nextContext = { connected, stale, highlightId, screenId: context(draft, id).screen?.id };
  // Fence transitions synchronously: a late read cannot cross disconnect/reconnect,
  // target replacement, owner disappearance or Draft retirement before effects run.
  if (JSON.stringify(latestContext.current) !== JSON.stringify(nextContext)) preparationEpoch.current++;
  latestContext.current = nextContext;
  const heading = useRef<HTMLHeadingElement>(null), trigger = useRef(document.activeElement as HTMLElement | null);
  const selected = context(snapshot, id), current = context(draft, id);
  const targetChanged = highlightId !== id || current.screen?.id !== identity.current.screenId;
  const changed = reviewKey(snapshot) !== reviewKey(draft);
  const locked = working || state.pending || state.unknown;
  const needsReview = changed || state.conflict || revision === null || targetChanged;

  async function prepare() {
    if (busy.current || state.pending || state.unknown || stale || !connected || targetChanged || !current.highlight) return;
    const epoch = preparationEpoch.current;
    busy.current = true; setWorking(true); setError("");
    try {
      const result = structuredClone(await onPrepare(id));
      if (!alive.current) return;
      if (!latestContext.current.connected || latestContext.current.stale || epoch !== preparationEpoch.current) {
        setRevision(null); setError("The Draft context changed. Review the current Highlight before deleting."); return;
      }
      const reviewed = context(result.draft, id);
      if (!reviewed.highlight || reviewed.screen?.id !== identity.current.screenId || !reviewed.placement ||
          JSON.stringify(reviewed.highlight) !== JSON.stringify(result.highlight) ||
          !sameDemoHighlightPlacement(reviewed.placement, result.placement) ||
          !Number.isSafeInteger(result.revision) || result.revision < 1) {
        throw Error("The exact Highlight and Screen position could not be reviewed.");
      }
      setSnapshot(structuredClone(result.draft)); setPlacement({ ...result.placement }); setRevision(result.revision); onReview();
    } catch (reason) { if (alive.current) setError(reason instanceof Error ? reason.message : "The Highlight could not be reviewed."); }
    finally { busy.current = false; if (alive.current) setWorking(false); }
  }
  useEffect(() => { alive.current = true; void prepare(); return () => { alive.current = false; }; }, []);
  useEffect(() => {
    if ((!connected || stale || targetChanged) && !state.unknown && !state.pending) setRevision(null);
  }, [connected, stale, targetChanged, state.unknown, state.pending]);
  useEffect(() => { if (locked) heading.current?.focus(); }, [locked]);
  function submit() {
    if (busy.current || locked || stale || !connected || needsReview || revision === null || !current.highlight || !selected.highlight) return;
    busy.current = true; setWorking(true); setError("");
    void onDelete({ draft: structuredClone(snapshot), highlight: structuredClone(selected.highlight), placement: { ...placement }, revision }).then(() => {
      if (alive.current) { confirmed.current = true; onClose(); }
    }).catch(reason => { if (alive.current) setError(reason instanceof Error ? reason.message : "The Highlight could not be deleted."); })
      .finally(() => { busy.current = false; if (alive.current) setWorking(false); });
  }
  function describe(value: DemoDraft, label: string) {
    const target = context(value, id);
    if (!target.highlight || !target.placement || !target.screen || !target.chapter) return null;
    const name = (id: string | null) => target.screen!.overlays.find(highlight => highlight.id === id)?.title ?? "Unavailable Overlay";
    return <div className="demo-reviewed-gap demo-deletion-snapshot"><h3>{label}</h3>
      <p>{value.title} · {target.chapter.title}</p><p><strong>Screen:</strong> {target.screen.title}</p>
      <p>{target.placement.previousOverlayId ? `After “${name(target.placement.previousOverlayId)}”` : "At the Screen’s Overlay start"}{target.placement.nextOverlayId ? ` · Before “${name(target.placement.nextOverlayId)}”` : " · At the Screen’s Overlay end"}</p>
      <DemoRetainedGuideReview draft={value} guide={target.highlight} />
    </div>;
  }
  return <Dialog open onOpenChange={open => { if (!open && !locked && !busy.current) onClose(); }}>
    <DialogContent className="demo-screen-move-dialog demo-guide-delete-dialog demo-cta-dialog" initialFocus={heading} showCloseButton={!locked}
      finalFocus={() => confirmed.current ? false : trigger.current?.isConnected && trigger.current.getClientRects().length ? trigger.current : document.getElementById("demo-selected-heading")}>
      <div className="demo-ordering-heading"><DialogTitle ref={heading} tabIndex={-1}>{state.unknown ? "Highlight deletion awaiting confirmation" : changed || state.conflict ? "The Highlight changed" : "Delete Highlight?"}</DialogTitle>
      <DialogDescription>{state.unknown ? "This attempt has no confirmed outcome yet. The reviewed Highlight remains visible below." : `Remove “${selected.highlight?.title ?? "Unavailable Highlight"}” from this Draft.`}</DialogDescription></div>
      <div className="demo-ordering-review">
      <div className={`demo-deletion-snapshots${!locked && needsReview && current.highlight && changed ? " demo-deletion-comparing" : ""}`}>
        {describe(snapshot, changed ? "Original reviewed Highlight" : "Highlight to remove")}
        {!locked && needsReview && current.highlight && changed && describe(draft, "Current Highlight for fresh review")}
      </div>
      <p>The full Highlight stays retained for Undo and history. Its Screen and screenshot stay unchanged. Existing Publications do not change.</p>
      <p>Highlights explain this Screen; deleting one keeps its navigation unchanged.</p>
      {!locked && targetChanged && <p className="form-error" role="alert">The selected Highlight or its Screen changed. Cancel and open a new deletion review.</p>}
      {!locked && !current.highlight && <p className="form-error" role="alert">This Highlight is no longer available. Cancel and choose another Highlight.</p>}
      {!connected && !state.unknown && <p role="status">Reconnect and review the current Highlight before deleting. Your full review is retained.</p>}
      {!locked && needsReview && current.highlight && <div className="form-error demo-move-stale-review" role="alert">
        <p>{changed || state.conflict ? "The Highlight or reviewed Screen context changed. Review the current full Highlight before confirming again." : "Review the current Highlight before confirming deletion."}</p>
        <Button disabled={stale || !connected || targetChanged} onClick={() => void prepare()}>Review current Highlight</Button></div>}
      {stale && <p role="status">This review belongs to an earlier Draft. Resolve any unknown outcome before reopening.</p>}
      {(error || state.error) && <p className="form-error" role="alert">{error || state.error}</p>}
      {state.unknown && <><p role="status">Editing is paused until the outcome is known. Checking does not send another Delete request.</p>
        <Button disabled={state.pending} onClick={onCheck}>Check deletion status</Button></>}
      </div>
      <div className="demo-dialog-actions demo-ordering-actions"><Button variant="neutral" disabled={locked} onClick={onClose}>Cancel</Button>
        <Button variant="danger" disabled={locked || stale || !connected || needsReview || !current.highlight} onClick={submit}>{state.unknown ? state.pending ? "Checking deletion…" : "Delete Highlight" : state.pending || working ? revision === null ? "Reviewing Highlight…" : "Deleting Highlight…" : "Delete Highlight"}</Button></div>
    </DialogContent>
  </Dialog>;
}
