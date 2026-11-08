import { IconButton } from "@ossie/ui/components/icon-button";
import { ArrowLeft, RefreshCw, Save } from "lucide-react";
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
    <h3 id="demo-guide-destination-title">On click</h3>
    {(stale || state.unknown) && <p className="content-note">Currently: {saved.choice} → {saved.target}</p>}
    {saved.error && !proposal && <p className="form-error" role="alert">{saved.error}</p>}
    {!stale && !state.unknown && <fieldset disabled={disabled || locked}><legend className="sr-only">Destination</legend>
      <RadioGroup value={value.type} onValueChange={type => edit({ type: type as typeof value.type, target: type === value.type ? value.target : "" })} className="demo-destination-options">
        {Object.entries(demoDestinationLabels).map(([type, label]) => <label key={type} className="demo-destination-option" data-selected={value.type === type}>
          <RadioGroupItem value={type} disabled={disabled || locked} /> <span>{label}</span>
        </label>)}
      </RadioGroup>
    </fieldset>}
    {(value.type === "screen" || value.type === "chapter") && <div className="draft-label-field">
      <label id="demo-destination-target-label">{value.type === "screen" ? "Screen" : "Chapter"}</label>
      <Select items={[...options.map(option => ({ value: option.id, label: option.label })),
        ...(value.target && !options.some(option => option.id === value.target) ? [{ value: value.target, label: "Unavailable target" }] : [])]}
        value={value.target || null} onValueChange={selected => edit({ ...value, target: selected ?? "" })} disabled={disabled || locked || stale}>
        <SelectTrigger ref={targetSelect} aria-labelledby="demo-destination-target-label" aria-invalid={invalid || (!!proposal && targetBroken)} aria-describedby={`demo-destination-help${invalid ? " demo-destination-error" : ""}${targetBroken ? " demo-destination-target-error" : ""}`}><SelectValue placeholder={`Choose a ${value.type === "screen" ? "Screen" : "Chapter"}`} /></SelectTrigger>
        <SelectContent>{value.target && !options.some(option => option.id === value.target) && <SelectItem value={value.target} disabled>Unavailable target</SelectItem>}
          {options.map(option => <SelectItem key={option.id} value={option.id}>{option.label}</SelectItem>)}</SelectContent>
      </Select>
      {!options.length && <p>Add a Screen to use this destination.</p>}
      {targetBroken && <p id="demo-destination-target-error" className="form-error">{proposed?.error} Choose an available Screen or Chapter.</p>}
    </div>}
    {value.type === "url" && <div className="draft-label-field"><label htmlFor="demo-destination-url">Web address</label>
      <Input id="demo-destination-url" ref={target} type="text" inputMode="url" value={value.target} disabled={disabled || locked || stale}
        aria-invalid={invalid} aria-describedby={`demo-destination-help${invalid ? " demo-destination-error" : ""}`} onChange={event => edit({ ...value, target: event.target.value })} />
    </div>}
    <small id="demo-destination-help">{value.type === "url" ? "Opens in a new tab. Use HTTPS, or HTTP on localhost for testing."
      : value.type === "none" ? "Shows this instruction without navigating."
      : value.type === "next" ? `Next: ${proposed?.target ?? saved.target}`
      : value.type === "finish" ? "Completes this Demo."
      : proposed ? `Goes to: ${proposed.target}` : `Choose a ${value.type === "screen" ? "Screen" : "Chapter"}.`}</small>
    {(stale || state.unknown) && proposal && proposed && <p className="content-note">Your change: {proposed.choice} → {proposed.target}</p>}
    {stale && !state.unknown && <p role="status">The destination changed while you were editing. Review it again before saving.</p>}
    {!connected && proposal && <p role="status">Offline. Your changes are kept here. Reconnect, then review again.</p>}
    {(error || state.error) && <p id="demo-destination-error" className="form-error" role="alert">{error || state.error}</p>}
    {state.unknown ? <><p role="status">We could not confirm the save. Check its status before continuing.</p>
      <IconButton label="Check save status" variant="neutral" disabled={state.pending} onClick={onCheck}><RefreshCw /></IconButton></>
      : <>{proposal && (!review || stale || state.conflict) && <IconButton label="Refresh destination" variant="neutral" disabled={disabled || locked || !connected} onClick={() => void prepare(true)}><RefreshCw /></IconButton>}
        {proposal && <div className="demo-dialog-actions">
          <IconButton label="Cancel" variant="neutral" disabled={locked} onClick={cancel}><ArrowLeft /></IconButton>
          <IconButton label={locked ? "Saving…" : "Save destination"} disabled={disabled || locked || !connected || !review || stale || unchanged || invalid || targetBroken} onClick={() => void apply()}><Save /></IconButton>
        </div>}</>}
  </section>;
}
