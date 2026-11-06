import { useEffect, useRef, useState } from "react";
import { validateDemoGuideInput, type DemoDraft, type DemoGuideInput, type DemoGuidePlacement, type DemoGuideDestination, type DemoScreen } from "@ossie/shared";
import { Button } from "@ossie/ui/components/button";
import { Field } from "@ossie/ui/components/field";
import { Input } from "@ossie/ui/components/input";
import { Textarea } from "@ossie/ui/components/textarea";
import { Dialog, DialogContent, DialogTitle, DialogDescription } from "@ossie/ui/components/dialog";
import type { GuidePoint } from "./demo-guide-position";
import type { StructureView } from "./draft-structure-controller";

function context(draft: DemoDraft, screenId: string) {
  const screens = draft.chapters.flatMap(chapter => chapter.screens), index = screens.findIndex(screen => screen.id === screenId);
  const candidate = screens[index], screen = candidate && !("cardKind" in candidate) ? candidate : undefined, next = screens[index + 1];
  const placement: DemoGuidePlacement | null = screen ? { screenId, previousGuideId: screen.overlays.at(-1)?.id ?? null, nextGuideId: null } : null;
  const destination: DemoGuideDestination = next ? { type: "next" } : { type: "finish" };
  return { screen, placement, destination, destinationLabel: next ? `Next screen · ${next.title}` : "Finish the demo" };
}

/** Point and text stay local; only an explicitly reviewed current gap can commit. */
export function DemoGuideInsertDialog({ draft, screenId, point, state, stale, connected, onPrepare, onCreate, onCheck, onReview, onClose }: {
  draft: DemoDraft; screenId: string; point: GuidePoint; state: StructureView; stale: boolean; connected: boolean;
  onPrepare: (placement: DemoGuidePlacement) => Promise<{ draft: DemoDraft; screen: DemoScreen; placement: DemoGuidePlacement; revision: number }>;
  onCreate: (input: DemoGuideInput, placement: DemoGuidePlacement, revision: number) => Promise<void>;
  onCheck: () => void; onReview: () => void; onClose: () => void;
}) {
  const [reviewed, setReviewed] = useState(() => context(draft, screenId));
  const [snapshot, setSnapshot] = useState(() => JSON.stringify(draft));
  const [revision, setRevision] = useState<number | null>(null);
  const [title, setTitle] = useState(""), [accessibleText, setAccessibleText] = useState("");
  // A separate screen-reader label is only needed when the visible instruction is insufficient.
  const effectiveAccessibleText = accessibleText || title;
  const [accessibilityOpen, setAccessibilityOpen] = useState(false);
  const [errors, setErrors] = useState<{ title?: string; accessibleText?: string }>({});
  const [error, setError] = useState(""), [working, setWorking] = useState(false), [preparing, setPreparing] = useState(false);
  const alive = useRef(true), busy = useRef(false), confirmed = useRef(false);
  const heading = useRef<HTMLHeadingElement>(null), titleInput = useRef<HTMLInputElement>(null), accessibleInput = useRef<HTMLTextAreaElement>(null);
  const trigger = useRef(document.activeElement as HTMLElement | null);
  const current = context(draft, screenId), changed = snapshot !== JSON.stringify(draft);
  const locked = state.pending || state.unknown || working;
  async function prepare(refresh: boolean) {
    if (busy.current || state.pending || state.unknown || stale || !connected) return;
    const placement = refresh ? current.placement : reviewed.placement;
    if (!placement) return;
    busy.current = true; setWorking(true); setPreparing(true); setError("");
    try {
      const result = await onPrepare({ ...placement });
      if (!alive.current) return;
      setReviewed({ ...context(result.draft, screenId), placement: { ...result.placement } });
      setSnapshot(JSON.stringify(result.draft)); setRevision(result.revision); onReview();
    } catch (reason) {
      if (alive.current) setError(reason instanceof Error ? reason.message : "The Guide position could not be reviewed.");
    } finally {
      busy.current = false;
      if (alive.current) { setWorking(false); setPreparing(false); }
    }
  }
  useEffect(() => { alive.current = true; void prepare(false); return () => { alive.current = false; }; }, []);
  useEffect(() => { if (!connected && !state.unknown && !state.pending) setRevision(null); }, [connected, state.unknown, state.pending]);
  useEffect(() => { if (locked) heading.current?.focus(); }, [locked]);
  useEffect(() => { if (accessibilityOpen && errors.accessibleText) accessibleInput.current?.focus(); }, [accessibilityOpen, errors.accessibleText]);
  function submit() {
    if (locked || busy.current || stale || !connected || changed || state.conflict || !current.screen || !reviewed.placement || revision === null) return;
    let input: DemoGuideInput;
    try { input = validateDemoGuideInput({ title, accessibleText: effectiveAccessibleText, point: { ...point }, destination: { ...reviewed.destination } }); }
    catch {
      const valid = (value: string) => !!value.trim() && value.length <= 1000 && !value.includes("\0") && !/[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/u.test(value);
      const next = { ...(!valid(title) ? { title: "Enter a Guide title using 1–1,000 characters without unsupported characters." } : {}),
        ...(!valid(effectiveAccessibleText) && valid(title) ? { accessibleText: "Use 1–1,000 characters without unsupported characters." } : {}) };
      setErrors(next);
      if (next.accessibleText) setAccessibilityOpen(true);
      (next.title ? titleInput : accessibleInput).current?.focus(); return;
    }
    busy.current = true; setWorking(true); setError(""); setErrors({});
    void onCreate(input, { ...reviewed.placement }, revision).then(() => {
      if (alive.current) { confirmed.current = true; onClose(); }
    }).catch(reason => { if (alive.current) setError(reason instanceof Error ? reason.message : "The Guide could not be added."); })
      .finally(() => { busy.current = false; if (alive.current) setWorking(false); });
  }
  function gap(value: typeof reviewed, label: string) {
    const previous = value.screen?.overlays.find(guide => guide.id === value.placement?.previousGuideId);
    return <div className="demo-reviewed-gap"><strong>{label}</strong>
      <p>{previous ? `After “${previous.title}”` : "First Guide"} · At the end of this Screen’s Guides</p></div>;
  }
  return <Dialog open onOpenChange={open => { if (!open && !locked && !busy.current) onClose(); }}>
    <DialogContent className="demo-guide-insert-dialog" initialFocus={heading} showCloseButton={!locked}
      finalFocus={() => confirmed.current ? false : trigger.current?.isConnected && trigger.current.getClientRects().length ? trigger.current : document.getElementById("demo-selected-heading")}>
      <DialogTitle ref={heading} tabIndex={-1}>{state.unknown ? "Instruction not confirmed" : preparing ? "Checking position…" : "Add instruction"}</DialogTitle>
      <DialogDescription>{reviewed.screen?.title ?? "Unavailable screen"}</DialogDescription>
      <div>
        <Field id="demo-new-guide-title" label="Instruction" help="You can edit this directly on the screen later." error={errors.title}>
          <Input id="demo-new-guide-title" ref={titleInput} required maxLength={1000} value={title} disabled={stale || locked}
            aria-invalid={!!errors.title} aria-describedby={`demo-new-guide-title-help${errors.title ? " demo-new-guide-title-error" : ""}`}
            onChange={event => { setTitle(event.target.value); setErrors(previous => ({ ...previous, title: undefined })); }} />
        </Field>
      </div>
      <p><strong>On click:</strong> {reviewed.destinationLabel}</p>
      <details open={accessibilityOpen} onToggle={event => setAccessibilityOpen(event.currentTarget.open)}>
        <summary>Accessibility</summary>
        <Field id="demo-new-guide-accessible" label="Screen-reader label" help="Leave empty to use the instruction." error={errors.accessibleText}>
          <Textarea id="demo-new-guide-accessible" ref={accessibleInput} maxLength={1000} value={accessibleText} disabled={stale || locked}
            aria-invalid={!!errors.accessibleText} aria-describedby={`demo-new-guide-accessible-help${errors.accessibleText ? " demo-new-guide-accessible-error" : ""}`}
            onChange={event => { setAccessibleText(event.target.value); setErrors(previous => ({ ...previous, accessibleText: undefined })); }} />
        </Field>
      </details>
      <details>
        <summary>Placement details</summary>
        <div className="demo-guide-insert-context"><div className="demo-reviewed-gap"><strong>Target point</strong><p>X {(point.x * 100).toFixed(1)}% · Y {(point.y * 100).toFixed(1)}%</p></div>
          {gap(reviewed, changed ? "Originally reviewed order" : "Order")}</div>
      </details>
      {stale && <p className="content-note" role="status">This proposal belongs to an earlier Draft. Check any unconfirmed outcome before reopening the current Draft.</p>}
      {!current.screen && <p className="form-error" role="alert">The owning Screen is unavailable. Cancel and choose a visible Screen.</p>}
      {!connected && !state.unknown && <p className="content-note" role="status">Reconnect and review the current order before adding. Your text and point are retained.</p>}
      {!locked && current.screen && (changed || state.conflict || revision === null) && <div className="demo-move-stale-review form-error" role="alert">
        <p>The Draft changed. Your text and point are retained. Review the current order and destination before adding.</p>
        {gap(current, "Current order for review")}<p>{current.destinationLabel}</p>
        <Button variant="neutral" disabled={stale || !connected} onClick={() => void prepare(true)}>Review current order</Button>
      </div>}
      {state.unknown && <><p className="content-note" role="status">The result is not confirmed. Check this exact outcome without sending another Add.</p>
        <Button variant="neutral" disabled={state.pending} onClick={onCheck}>Check Guide outcome</Button></>}
      <div className="demo-dialog-actions"><Button variant="neutral" disabled={locked} onClick={onClose}>Cancel</Button>
        <Button disabled={stale || !connected || locked || changed || state.conflict || !current.screen || revision === null || !!errors.title || !!errors.accessibleText} onClick={submit}>
          {preparing ? "Checking position…" : state.pending || working ? "Adding…" : "Add instruction"}</Button></div>
      {(error || state.error) && <p className="form-error" role="alert">{error || state.error}</p>}
    </DialogContent>
  </Dialog>;
}
