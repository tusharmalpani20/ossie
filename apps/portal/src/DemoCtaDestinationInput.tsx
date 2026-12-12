import { DemoGuideDestinationSelect } from "./DemoGuideDestinationSelect";
import { useState } from "react";
import type { DemoDraft, DemoGuideDestination } from "@ossie/shared";
import { Field } from "@ossie/ui/components/field";
import { Input } from "@ossie/ui/components/input";
import { RadioGroup, RadioGroupItem } from "@ossie/ui/components/radio-group";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@ossie/ui/components/select";
import { demoCtaDestinationLabels, demoDestinationLabels } from "./demo-guide-destination-description";
export type CtaDestinationProposal={type:DemoGuideDestination["type"];target:string};
export function DemoCtaDestinationInput({draft,value,disabled,error,onChange,kind="CTA",compact=false}:{compact?:boolean;kind?:"Guide"|"CTA";draft:DemoDraft;value:CtaDestinationProposal;disabled:boolean;error:string;onChange:(value:CtaDestinationProposal)=>void}){
  const labels=kind === "Guide" ? demoDestinationLabels : demoCtaDestinationLabels;
  const dropdown=kind==="Guide"||compact;
  const prefix=kind === "Guide" ? "demo-new-guide" : "demo-new-cta";
  const typeError = error && value.type !== "url" && value.type !== "screen" && value.type !== "chapter";
  const [query,setQuery]=useState("");
  const options=value.type==="chapter"?draft.chapters.map(chapter=>({id:chapter.id,label:chapter.title,disabled:!chapter.screens.length})):draft.chapters.flatMap(chapter=>chapter.screens.map(screen=>({id:screen.id,label:`${chapter.title} · ${screen.title}`,disabled:false})));
  const matches=options.filter(option=>option.label.toLocaleLowerCase().includes(query.trim().toLocaleLowerCase()));
  return <fieldset disabled={disabled}><legend>{dropdown ? "On click" : "Action destination"}</legend>
    {dropdown ? <DemoGuideDestinationSelect button={kind==="CTA"} value={value.type} disabled={disabled}
      id={`${prefix}-action`} errorId={typeError ? `${prefix}-action-error` : undefined}
      onChange={type => {setQuery(""); onChange({type,target:""});}} /> : <RadioGroup aria-label={`${kind} destination`} className="demo-destination-options" value={value.type} onValueChange={type=>{setQuery("");onChange({type:type as CtaDestinationProposal["type"],target:""});}}>
      {(Object.keys(labels) as (keyof typeof labels)[]).map(type=><label key={type} className="demo-destination-option" data-selected={value.type===type}><RadioGroupItem value={type} disabled={disabled}/><span>{labels[type]}</span></label>)}
    </RadioGroup>}
    {value.type==="url"&&<Field id={`${prefix}-url`} label="External URL" help="Absolute HTTPS URL; HTTP is supported on localhost for testing." error={error}>
      <Input id={`${prefix}-url`} type="url" value={value.target} disabled={disabled} aria-invalid={!!error} aria-describedby={`${prefix}-url-help${error?` ${prefix}-url-error`:""}`} onChange={event=>onChange({...value,target:event.target.value})}/></Field>}
    {(value.type==="screen"||value.type==="chapter")&&<Field id={`${prefix}-target`} label={value.type==="screen"?"Target Screen":"Target Chapter"} error={error}>
      <div className="demo-cta-target-results"><Input aria-label={value.type==="screen"?"Search target Screens":"Search target Chapters"} placeholder="Search targets" value={query} disabled={disabled} onChange={event=>setQuery(event.target.value)}/>
      <Select items={options.map(option=>({value:option.id,label:option.label}))} value={value.target} onValueChange={target=>onChange({...value,target:target??""})} disabled={disabled}>
        <SelectTrigger id={`${prefix}-target`} aria-invalid={!!error} aria-describedby={error?`${prefix}-target-error`:undefined}><SelectValue placeholder="Choose a target"/></SelectTrigger>
        <SelectContent>{matches.map(option=><SelectItem key={option.id} value={option.id} disabled={option.disabled}>{option.label}{option.disabled?" · No Screens":""}</SelectItem>)}{!matches.length&&<p role="status">No matching targets. Change your search.</p>}</SelectContent>
      </Select></div></Field>}
    {typeError && <p id={`${prefix}-action-error`} role="alert" className="form-error">{error}</p>}
  </fieldset>;
}
