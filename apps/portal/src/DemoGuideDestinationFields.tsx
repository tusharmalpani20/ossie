import { Button } from "@ossie/ui/components/button";
import { Input } from "@ossie/ui/components/input";
import { RadioGroup, RadioGroupItem } from "@ossie/ui/components/radio-group";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@ossie/ui/components/select";
import { demoDestinationLabels } from "./demo-guide-destination-description";
import { useDemoGuideDestinationController } from "./DemoGuideDestinationOwner";

/** The view borrows proposal ownership from the editor, not its portal lifetime. */
export function DemoGuideDestinationFields() {
  const { draft, state, connected, disabled, onCheck, target, targetSelect,
    value, saved, proposal, review, stale, locked, proposed, targetBroken, unchanged,
    error, invalid, prepare, edit, apply, cancel } = useDemoGuideDestinationController();
  const options = value.type === "chapter" ? draft.chapters.map(chapter => ({ id: chapter.id,
    label: `${chapter.title}${chapter.screens.length ? ` · ${chapter.screens[0]!.title}` : " · No Screens"}` }))
    : draft.chapters.flatMap(chapter => chapter.screens.map(screen => ({ id: screen.id, label: `${chapter.title} · ${screen.title}` })));
  return <section className="demo-guide-destination-fields" aria-labelledby="demo-guide-destination-title">
    <h3 id="demo-guide-destination-title">Guide destination</h3>
    <div className="demo-reviewed-gap"><strong>Saved choice</strong><p>{saved.choice} → {saved.target}</p>{saved.error && <p className="form-error">{saved.error}</p>}</div>
    {!stale && !state.unknown && <fieldset disabled={disabled || locked}><legend>Destination</legend>
      <RadioGroup value={value.type} onValueChange={type => edit({ type: type as typeof value.type, target: type === value.type ? value.target : "" })} className="demo-destination-options">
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
