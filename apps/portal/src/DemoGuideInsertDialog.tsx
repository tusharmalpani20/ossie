import { useEffect, useRef, useState } from "react";
import { createId, validateDemoGuideDestination, validateDemoGuideInput, type DemoDraft, type DemoGuideInput, type DemoGuidePlacement, type DemoGuideDestination, type DemoScreen } from "@ossie/shared";
import { Button } from "@ossie/ui/components/button";
import { Field } from "@ossie/ui/components/field";
import { Textarea } from "@ossie/ui/components/textarea";
import { IconButton } from "@ossie/ui/components/icon-button";
import { Dialog, DialogContent, DialogTitle } from "@ossie/ui/components/dialog";
import { Check, X, Accessibility } from "lucide-react";
import { useGuideComposerPosition } from "./useGuideComposerPosition";
import "./demo-guide-composer.css";
import "./demo-cta-dialog.css";
import type { GuidePoint } from "./demo-guide-position";
import { DemoCtaDestinationInput, type CtaDestinationProposal } from "./DemoCtaDestinationInput";
import { describeNewDemoGuide } from "./demo-guide-insertion-context";
import type { StructureView } from "./draft-structure-controller";

function context(draft: DemoDraft, screenId: string) {
  const screens = draft.chapters.flatMap(chapter => chapter.screens), index = screens.findIndex(screen => screen.id === screenId);
  const candidate = screens[index], screen = candidate && !("cardKind" in candidate) ? candidate : undefined;
  const placement: DemoGuidePlacement | null = screen ? { screenId, previousGuideId: screen.overlays.at(-1)?.id ?? null, nextGuideId: null } : null;
  return { screen, placement };
}

/** Point and text stay local; only an explicitly reviewed current gap can commit. */
export function DemoGuideInsertDialog({ draft, screenId, point, state, stale, connected, onPreviewTitle, onPrepare, onCreate, onCheck, onReview, onClose, returnTarget }: {
  returnTarget?: HTMLElement | null;
  draft: DemoDraft; screenId: string; point: GuidePoint; state: StructureView; stale: boolean; connected: boolean;
  onPreviewTitle?: (title: string) => void;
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
  const composer = useGuideComposerPosition();
  const [destination, setDestination] = useState<CtaDestinationProposal>(() => {
    const screens = draft.chapters.flatMap(chapter => chapter.screens);
    const index = screens.findIndex(screen => screen.id === screenId);
    return { type: index >= 0 && screens[index + 1] ? "next" : "none", target: "" };
  });
  const localId = useRef(createId());
  const [discard, setDiscard] = useState(false);
  const [accessibilityOpen, setAccessibilityOpen] = useState(false);
  const [errors, setErrors] = useState<{ title?: string; accessibleText?: string }>({});
  const [error, setError] = useState(""), [working, setWorking] = useState(false), [preparing, setPreparing] = useState(false);
  const alive = useRef(true), busy = useRef(false), epoch = useRef(0), confirmed = useRef(false);
  const titleInput = useRef<HTMLTextAreaElement>(null), accessibleInput = useRef<HTMLTextAreaElement>(null);
  const invoker = useRef(document.activeElement instanceof HTMLElement ? document.activeElement : null);
  const latest = useRef({ draft, screenId, stale, connected }); latest.current = { draft, screenId, stale, connected };
  const previousContext = useRef({ screenId, stale, connected });
  const current = context(draft, screenId), changed = snapshot !== JSON.stringify(draft);
  let selectedDestination: DemoGuideDestination | null = null, destinationError = "", destinationDescription = "";
  try {
    selectedDestination = validateDemoGuideDestination(destination.type === "screen" ? {type:"screen",screenId:destination.target} : destination.type === "chapter" ? {type:"chapter",chapterId:destination.target} : destination.type === "url" ? {type:"url",url:destination.target} : {type:destination.type});
    const description = describeNewDemoGuide(draft, screenId, localId.current, selectedDestination);
    destinationError = description.error; destinationDescription = description.target;
  } catch { destinationError = destination.type === "url" ? "Enter a valid HTTPS web address." : "Choose an available Screen or Chapter."; }
  const locked = state.unknown || (!preparing && (state.pending || working));
  async function prepare(refresh: boolean) {
    if (busy.current || state.pending || state.unknown || stale || !connected) return;
    const placement = refresh ? current.placement : reviewed.placement;
    if (!placement) return;
    const started = epoch.current, id = screenId;
    busy.current = true; setWorking(true); setPreparing(true); setRevision(null); setError("");
    try {
      const result = await onPrepare({ ...placement });
      if (!alive.current) return;
      const now = latest.current;
      if (started !== epoch.current || !now.connected || now.stale || now.screenId !== id || JSON.stringify(result.draft) !== JSON.stringify(now.draft)) throw Error("Review the current Screen before adding an instruction.");
      if (result.screen.id !== id || JSON.stringify(result.placement) !== JSON.stringify(context(result.draft, id).placement)) throw Error("The reviewed Guide position is unavailable.");
      setReviewed({ ...context(result.draft, screenId), placement: { ...result.placement } });
      setSnapshot(JSON.stringify(result.draft)); setRevision(result.revision); onReview();
    } catch (reason) {
      if (alive.current) setError(reason instanceof Error ? reason.message : "The Guide position could not be reviewed.");
    } finally {
      busy.current = false;
      if (alive.current) { setWorking(false); setPreparing(false); }
    }
  }
  useEffect(() => {
    alive.current = true;
    const mountedEpoch = epoch.current;
    // Only the surviving StrictMode mount starts the authoritative read.
    queueMicrotask(() => { if (alive.current && mountedEpoch === epoch.current) void prepare(false); });
    return () => { alive.current = false; epoch.current++; };
  }, []);
  useEffect(() => {
    const old = previousContext.current; previousContext.current = { screenId, stale, connected };
    if (old.screenId !== screenId || old.stale !== stale || old.connected !== connected) {
      epoch.current++; if (!state.pending && !state.unknown) setRevision(null);
    }
  }, [screenId, stale, connected, state.pending, state.unknown]);
  useEffect(() => {
    // The portal may attach after its initial focus callback.
    const frame = requestAnimationFrame(() => {
      const active = document.activeElement;
      if (!titleInput.current?.disabled && (!active?.closest(".demo-guide-composer") || active.matches("[data-slot=dialog-title]"))) titleInput.current?.focus();
    });
    return () => cancelAnimationFrame(frame);
  }, [locked]);
  useEffect(() => { if (accessibilityOpen) accessibleInput.current?.focus(); }, [accessibilityOpen, errors.accessibleText]);
  function submit() {
    if (locked || busy.current || destinationError || !selectedDestination || stale || !connected || changed || state.conflict || !current.screen || !reviewed.placement || revision === null) return;
    let input: DemoGuideInput;
    try { input = validateDemoGuideInput({ title, accessibleText: effectiveAccessibleText, point: { ...point }, destination: selectedDestination }); }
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
  function cancel() {
    if (locked) return;
    if (title || accessibleText || destination.target) setDiscard(true);
    else onClose();
  }
  return <Dialog open onOpenChange={(open, details) => {
    if (open || locked || ("isComposing" in details.event && details.event.isComposing)) return;
    if (discard) { setDiscard(false); requestAnimationFrame(() => titleInput.current?.focus()); return; }
    if (details.reason === "outside-press" && (title || accessibleText || destination.target)) {
      submit();
      return;
    }
    cancel();
  }}>
    <DialogContent ref={composer} className="demo-guide-composer" showCloseButton={false}
    initialFocus={() => titleInput.current}
    finalFocus={() => {
      if (confirmed.current) return false;
      const target = returnTarget ?? invoker.current;
      // Placement guards release on the closing render, before the next frame.
      requestAnimationFrame(() => {
        if (target?.isConnected && !target.matches(':disabled,[aria-disabled="true"]') && target.getClientRects().length) target.focus();
        else document.getElementById("demo-selected-heading")?.focus();
      });
      return false;
    }}
    >
      <DialogTitle className="sr-only">{state.unknown ? "Instruction not confirmed" : "Add instruction"}</DialogTitle>
      {discard ? <div role="alert" className="demo-guide-discard">
        <strong>Discard this instruction?</strong>
        <Button autoFocus variant="neutral" onClick={() => {setDiscard(false);requestAnimationFrame(() => titleInput.current?.focus());}}>Keep editing</Button>
        <Button variant="danger" onClick={onClose}>Discard</Button>
      </div> : <>
      <Field id="demo-new-guide-title" label="Instruction" error={errors.title}>
        <Textarea id="demo-new-guide-title" ref={titleInput} rows={1} required maxLength={1000} value={title} disabled={stale || locked}
          aria-invalid={!!errors.title} aria-describedby={errors.title ? "demo-new-guide-title-error" : undefined}
          placeholder="What should the viewer do?"
          onKeyDown={event => {
            if (event.key === "Enter" && !event.shiftKey && !event.nativeEvent.isComposing) { event.preventDefault(); submit(); }
          }}
          onChange={event => { setTitle(event.target.value); onPreviewTitle?.(event.target.value); setErrors(previous => ({ ...previous, title: undefined })); }} />
      </Field>
      <DemoCtaDestinationInput kind="Guide" draft={draft} value={destination} disabled={stale || locked} error={destinationError} onChange={setDestination} />
      {!destinationError && destination.type === "next" && <small>{destinationDescription}</small>}
      {accessibilityOpen && <Field id="demo-new-guide-accessible" label="Screen-reader label" help="Leave empty to use the instruction." error={errors.accessibleText}>
        <Textarea id="demo-new-guide-accessible" ref={accessibleInput} maxLength={1000} value={accessibleText} disabled={stale || locked}
          aria-invalid={!!errors.accessibleText} aria-describedby={`demo-new-guide-accessible-help${errors.accessibleText ? " demo-new-guide-accessible-error" : ""}`}
          onChange={event => { setAccessibleText(event.target.value); setErrors(previous => ({ ...previous, accessibleText: undefined })); }} />
      </Field>}
      {stale && <p className="content-note" role="status">This proposal belongs to an earlier Draft. Check any unconfirmed outcome before reopening the current Draft.</p>}
      {!current.screen && <p className="form-error" role="alert">The owning Screen is unavailable. Cancel and choose a visible Screen.</p>}
      {!connected && !state.unknown && <p className="content-note" role="status">Reconnect and review the current order before adding. Your text and point are retained.</p>}
      {!locked && !preparing && current.screen && (changed || state.conflict || revision === null) && <div className="demo-move-stale-review form-error" role="alert">
        <p>The Draft changed. Your text and point are retained. Review the current order and destination before adding.</p>
        {gap(current, "Current order for review")}
        <Button variant="neutral" disabled={stale || !connected} onClick={() => void prepare(true)}>Review current order</Button>
      </div>}
      {state.unknown && <><p className="content-note" role="status">The result is not confirmed. Check this exact outcome without sending another Add.</p>
        <Button variant="neutral" disabled={state.pending} onClick={onCheck}>Check Guide outcome</Button></>}
      {(error || state.error) && <p className="form-error" role="alert">{error || state.error}</p>}
      {preparing && <small role="status">Checking where to add this instruction…</small>}
      <footer>
        <IconButton label="Customize spoken name" aria-expanded={accessibilityOpen} variant="neutral" disabled={stale || locked}
          onClick={() => setAccessibilityOpen(!accessibilityOpen)}><Accessibility /></IconButton>
        <IconButton label="Cancel" variant="neutral" disabled={locked} onClick={cancel}><X /></IconButton>
        <IconButton label={preparing ? "Checking position…" : state.pending || working ? "Adding…" : "Add instruction"}
          disabled={stale || !connected || locked || preparing || changed || state.conflict || !current.screen || revision === null || !!errors.title || !!errors.accessibleText || !!destinationError}
          onClick={submit}><Check /></IconButton>
      </footer>
      </>}
    </DialogContent>
  </Dialog>;
}
