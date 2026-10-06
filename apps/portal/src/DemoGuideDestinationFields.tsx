import { useEffect, useRef, useState } from "react";
import { validateDemoGuideDestination, type DemoDraft, type DemoGuide, type DemoGuideDestination } from "@ossie/shared";
import { Button } from "@ossie/ui/components/button";
import { Input } from "@ossie/ui/components/input";
import { RadioGroup, RadioGroupItem } from "@ossie/ui/components/radio-group";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@ossie/ui/components/select";
import type { StructureView } from "./draft-structure-controller";
import { demoDestinationLabels, describeDemoGuideDestination } from "./demo-guide-destination-description";

type Review = { draft: DemoDraft; before: DemoGuideDestination; revision: number };
type Proposal = { type: DemoGuideDestination["type"]; target: string };
const proposalFor = (destination: DemoGuideDestination): Proposal => ({ type: destination.type,
  target: destination.type === "screen" ? destination.screenId : destination.type === "chapter" ? destination.chapterId : destination.type === "url" ? destination.url : "" });
const reviewKey = (draft: DemoDraft, guide: DemoGuide) => JSON.stringify({ destination: guide.destination,
  chapters: draft.chapters.map(chapter => ({ id: chapter.id, title: chapter.title,
    screens: chapter.screens.map(screen => ({ id: screen.id, title: screen.title })) })) });
function destinationFor(proposal: Proposal): DemoGuideDestination {
  return validateDemoGuideDestination(proposal.type === "screen" ? { type: proposal.type, screenId: proposal.target }
    : proposal.type === "chapter" ? { type: proposal.type, chapterId: proposal.target }
    : proposal.type === "url" ? { type: proposal.type, url: proposal.target } : { type: proposal.type });
}

/** Local proposals remain separate from the confirmed, currently resolved destination. */
export function DemoGuideDestinationFields({ draft, guide, state, connected, disabled, onReview, onApply, onCheck, onDismiss, onDirty }: {
  draft: DemoDraft; guide: DemoGuide; state: StructureView; connected: boolean; disabled: boolean;
  onReview: (guideId: string) => Promise<Review>;
  onApply: (guideId: string, before: DemoGuideDestination, after: DemoGuideDestination, revision: number) => Promise<unknown>;
  onCheck: () => void; onDismiss: () => void; onDirty: (dirty: boolean) => void;
}) {
  const [proposal, setProposal] = useState<Proposal | null>(null);
  const [review, setReview] = useState<Review | null>(null);
  const [key, setKey] = useState("");
  const [error, setError] = useState("");
  const [invalid, setInvalid] = useState(false);
  const [working, setWorking] = useState(false);
  const alive = useRef(true), busy = useRef(false), target = useRef<HTMLInputElement>(null);
  const targetSelect = useRef<HTMLButtonElement>(null);
  const latest = useRef({ draft, guide, proposal }); latest.current = { draft, guide, proposal };
  const currentKey = reviewKey(draft, guide), stale = !!proposal && (key !== currentKey || state.conflict);
  const locked = working || state.pending || state.unknown;
  const value = proposal ?? proposalFor(guide.destination), saved = describeDemoGuideDestination(draft, guide.id);
  let destination: DemoGuideDestination | null = null;
  try { destination = destinationFor(value); } catch { /* Incomplete local fields are retained. */ }
  const proposed = destination ? describeDemoGuideDestination(draft, guide.id, destination) : null;
  const targetBroken = value.type === "screen" || value.type === "chapter" ? !!proposed?.error : false;
  const unchanged = !!destination && JSON.stringify(destination) === JSON.stringify(guide.destination);
  useEffect(() => { onDirty(!!proposal || locked); }, [proposal, locked, onDirty]);
  useEffect(() => { alive.current = true; return () => { alive.current = false; onDirty(false); }; }, [onDirty]);
  // A reviewed revision cannot authorize Apply across a connection loss.
  useEffect(() => { if (!connected) setReview(null); }, [connected]);

  async function prepare(refresh: boolean) {
    if (busy.current || disabled || state.pending || state.unknown || !connected) return;
    busy.current = true; setWorking(true); setError("");
    const captured = latest.current, originalKey = reviewKey(captured.draft, captured.guide);
    try {
      const result = await onReview(captured.guide.id);
      if (!alive.current) return;
      const currentGuide = result.draft.chapters.flatMap(c => c.screens.flatMap(s => s.overlays)).find((g): g is DemoGuide => g.type === "guide" && g.id === captured.guide.id);
      if (!currentGuide) throw Error("The Guide is no longer available.");
      const nextKey = reviewKey(result.draft, currentGuide);
      if (!refresh && originalKey !== nextKey) { setError("The destination or its targets changed. Review the current destination."); return; }
      setReview(result); setKey(nextKey); onDismiss();
    } catch (reason) {
      if (alive.current) setError(reason instanceof Error ? reason.message : "The destination could not be reviewed.");
    } finally { busy.current = false; if (alive.current) setWorking(false); }
  }
  function edit(next: Proposal) {
    if (disabled || locked) return;
    if (!proposal) { setKey(currentKey); setReview(null); if (connected) void prepare(false); }
    setProposal(next); setInvalid(false); setError("");
  }
  async function apply() {
    if (!proposal || !review || stale || disabled || locked || !connected || unchanged) return;
    let after: DemoGuideDestination;
    try { after = destinationFor(proposal); if (targetBroken) throw new Error(); }
    catch { setInvalid(true); setError(value.type === "url" ? "Use an absolute HTTPS URL, or HTTP on localhost for testing, without credentials."
      : "Choose an available target with a Screen.");
      if (value.type === "url") target.current?.focus(); else targetSelect.current?.focus(); return; }
    busy.current = true; setWorking(true); setError("");
    try {
      await onApply(guide.id, review.before, after, review.revision);
      if (alive.current) { setProposal(null); setReview(null); setKey(""); setInvalid(false); }
    } catch (reason) {
      if (alive.current) setError(reason instanceof Error ? reason.message : "The destination could not be applied.");
    } finally { busy.current = false; if (alive.current) setWorking(false); }
  }
  function cancel() { if (locked) return; setProposal(null); setReview(null); setKey(""); setError(""); setInvalid(false); onDismiss(); }
  const options = value.type === "chapter" ? draft.chapters.map(chapter => ({ id: chapter.id,
    label: `${chapter.title}${chapter.screens.length ? ` · ${chapter.screens[0]!.title}` : " · No Screens"}` }))
    : draft.chapters.flatMap(chapter => chapter.screens.map(screen => ({ id: screen.id, label: `${chapter.title} · ${screen.title}` })));
  return <section className="demo-guide-destination-fields" aria-labelledby="demo-guide-destination-title">
    <h3 id="demo-guide-destination-title">Guide destination</h3>
    <div className="demo-reviewed-gap"><strong>Saved choice</strong><p>{saved.choice} → {saved.target}</p>{saved.error && <p className="form-error">{saved.error}</p>}</div>
    {!stale && !state.unknown && <fieldset disabled={disabled || locked}><legend>Destination</legend>
      <RadioGroup value={value.type} onValueChange={type => edit({ type: type as Proposal["type"], target: type === value.type ? value.target : "" })} className="demo-destination-options">
        {Object.entries(demoDestinationLabels).map(([type, label]) => <label key={type} className="demo-destination-option" data-selected={value.type === type}>
          <RadioGroupItem value={type} disabled={disabled || locked} /> <span>{label}</span>
        </label>)}
      </RadioGroup>
    </fieldset>}
    {(value.type === "screen" || value.type === "chapter") && <div className="draft-label-field">
      <label id="demo-destination-target-label">Target {value.type === "screen" ? "Screen" : "Chapter"}</label>
      <Select items={[...options.map(option => ({ value: option.id, label: option.label })),
        ...(value.target && !options.some(option => option.id === value.target) ? [{ value: value.target, label: "Unavailable target" }] : [])]}
        value={value.target || null} onValueChange={selected => edit({ ...value, target: selected ?? "" })} disabled={disabled || locked || stale}>
        <SelectTrigger ref={targetSelect} aria-labelledby="demo-destination-target-label" aria-invalid={invalid || (!!proposal && targetBroken)} aria-describedby={`demo-destination-help${invalid ? " demo-destination-error" : ""}${targetBroken ? " demo-destination-target-error" : ""}`}><SelectValue placeholder={`Choose a ${value.type === "screen" ? "Screen" : "Chapter"}`} /></SelectTrigger>
        <SelectContent>{value.target && !options.some(option => option.id === value.target) && <SelectItem value={value.target} disabled>Unavailable target</SelectItem>}
          {options.map(option => <SelectItem key={option.id} value={option.id}>{option.label}</SelectItem>)}</SelectContent>
      </Select>
      {!options.length && <p>No available targets. Add a Screen before choosing this destination.</p>}
      {targetBroken && <p id="demo-destination-target-error" className="form-error">{proposed?.error} Choose a target with a Screen before applying.</p>}
    </div>}
    {value.type === "url" && <div className="draft-label-field"><label htmlFor="demo-destination-url">External URL</label>
      <Input id="demo-destination-url" ref={target} type="text" inputMode="url" value={value.target} disabled={disabled || locked || stale}
        aria-invalid={invalid} aria-describedby={`demo-destination-help${invalid ? " demo-destination-error" : ""}`} onChange={event => edit({ ...value, target: event.target.value })} />
    </div>}
    <small id="demo-destination-help">{value.type === "url" ? "HTTPS, or HTTP on localhost for testing. Viewer links open separately; Apply does not open this URL."
      : value.type === "next" ? "Next follows the current Screen order."
      : value.type === "finish" ? "This Guide completes the Demo."
      : "The selected target keeps its identity when Screens or Chapters move."}</small>
    {proposal && proposed && <p>Proposed: {proposed.choice} → {proposed.target}{proposed.error ? ` · ${proposed.error}` : ""}</p>}
    {stale && !state.unknown && <p role="status">The saved destination or its targets changed. Your proposal is retained. Review the current destination before applying.</p>}
    {!connected && proposal && <p role="status">Offline · Proposal not applied. Reconnect, then review the current destination.</p>}
    {(error || state.error) && <p id="demo-destination-error" className="form-error" role="alert">{error || state.error}</p>}
    {state.unknown ? <><p role="status">The result is not confirmed. Check reads this same attempt’s outcome and does not send another change.</p>
      <Button variant="neutral" disabled>Cancel destination proposal</Button><Button disabled>Apply pending</Button>
      <Button variant="neutral" disabled={state.pending} onClick={onCheck}>Check destination outcome</Button></>
      : <>{proposal && (!review || stale || state.conflict) && <Button variant="neutral" disabled={disabled || locked || !connected} onClick={() => void prepare(true)}>Review current destination</Button>}
        <Button disabled={disabled || locked || !connected || !proposal || !review || stale || unchanged || invalid || targetBroken} onClick={() => void apply()}>{locked ? "Applying destination…" : "Apply destination"}</Button>
        {proposal && <Button variant="neutral" disabled={locked} onClick={cancel}>Cancel destination proposal</Button>}</>}
  </section>;
}
