import "./demo-dialog-anatomy.css";
import "./demo-cta-dialog.css";
import { useEffect, useRef, useState } from "react";
import { demoNavigation, type DemoScreenshotScreen, type DemoDraft, type DemoCta, type DemoCtaPlacement } from "@ossie/shared";
import { IconButton } from "@ossie/ui/components/icon-button";
import { ArrowLeft, RefreshCw, Trash2 } from "lucide-react";
import { Dialog, DialogContent, DialogTitle, DialogDescription } from "@ossie/ui/components/dialog";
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
  const previousIssues=new Set(demoNavigation(snapshot).issues.map(issue=>JSON.stringify(issue)));
  const interruptsNavigation=demoNavigation(after).issues.some(issue=>!previousIssues.has(JSON.stringify(issue)));
  return <Dialog open onOpenChange={open=>{if(!open&&!locked&&!busy.current)onClose();}}>
    <DialogContent className="demo-dialog-anatomy demo-screen-move-dialog demo-lifecycle-dialog demo-duplicate-dialog demo-guide-delete-dialog" initialFocus={heading} showCloseButton={!locked}
      finalFocus={()=>confirmed.current?false:trigger.current?.isConnected&&trigger.current.getClientRects().length?trigger.current:document.getElementById('demo-selected-heading')}>
      <div className="demo-lifecycle-header"><DialogTitle ref={heading} tabIndex={-1}>{state.unknown?'Deletion not confirmed':'Delete CTA?'}</DialogTitle>
        <DialogDescription>{state.unknown?'Check its status before trying again.':`Delete “${selected.cta?.title??'this CTA'}”?`}</DialogDescription></div>
      <div className="demo-lifecycle-scroll">
        <p>The Screen and screenshot stay. You can undo this deletion.</p>
        {interruptsNavigation&&<p className="content-note">This removes a route through your demo. Add another Guide or action before publishing.</p>}
        {!current.cta&&<p role="alert" className="form-error">This CTA is no longer available.</p>}
        {!connected&&!state.unknown&&<p role="status">Reconnect before deleting.</p>}
        {!locked&&needsReview&&current.cta&&<div role="alert" className="form-error demo-move-stale-review"><p>{changed||state.conflict?'The CTA changed. Refresh before deleting.':'Refresh the CTA before deleting.'}</p>
          <IconButton label="Refresh CTA" disabled={stale||!connected} onClick={()=>void prepare()}><RefreshCw/></IconButton></div>}
        {stale&&<p role="status">Reopen this dialog from the current draft.</p>}
        {(error||state.error)&&<p role="alert" className="form-error">{error||state.error}</p>}
        {state.unknown&&<p role="status">Checking status won’t delete again.</p>}
      </div>
      <div className="demo-dialog-actions demo-lifecycle-actions"><IconButton label="Cancel" variant="neutral" disabled={locked} onClick={onClose}><ArrowLeft/></IconButton>
        {state.unknown?<IconButton label="Check deletion status" disabled={state.pending} onClick={onCheck}><RefreshCw/></IconButton>
          :<IconButton label={locked?'Deleting CTA…':'Delete CTA'} variant="danger" disabled={locked||stale||!connected||needsReview||!current.cta} onClick={submit}><Trash2/></IconButton>}
      </div>
    </DialogContent>
  </Dialog>;
}
