import { useState } from "react";
import type { DemoDraft, DemoGuideDestination } from "@ossie/shared";
import { Field } from "@ossie/ui/components/field";
import { Input } from "@ossie/ui/components/input";
import { RadioGroup, RadioGroupItem } from "@ossie/ui/components/radio-group";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@ossie/ui/components/select";
import { demoDestinationLabels } from "./demo-guide-destination-description";
export type CtaDestinationProposal={type:DemoGuideDestination["type"];target:string};
export function DemoCtaDestinationInput({draft,value,disabled,error,onChange}:{draft:DemoDraft;value:CtaDestinationProposal;disabled:boolean;error:string;onChange:(value:CtaDestinationProposal)=>void}){
  const [query,setQuery]=useState("");
  const options=value.type==="chapter"?draft.chapters.map(chapter=>({id:chapter.id,label:chapter.title,disabled:!chapter.screens.length})):draft.chapters.flatMap(chapter=>chapter.screens.map(screen=>({id:screen.id,label:`${chapter.title} · ${screen.title}`,disabled:false})));
  const matches=options.filter(option=>option.label.toLocaleLowerCase().includes(query.trim().toLocaleLowerCase()));
  return <fieldset disabled={disabled}><legend>Action destination</legend>
    <RadioGroup aria-label="CTA destination" value={value.type} onValueChange={type=>{setQuery("");onChange({type:type as CtaDestinationProposal["type"],target:""});}}>
      {(Object.keys(demoDestinationLabels) as CtaDestinationProposal["type"][]).map(type=><label key={type}><RadioGroupItem value={type} disabled={disabled}/>{demoDestinationLabels[type]}</label>)}
    </RadioGroup>
    {value.type==="url"&&<Field id="demo-new-cta-url" label="External URL" help="Absolute HTTPS URL; HTTP is supported on localhost for testing." error={error}>
      <Input id="demo-new-cta-url" type="url" value={value.target} disabled={disabled} aria-invalid={!!error} aria-describedby={`demo-new-cta-url-help${error?" demo-new-cta-url-error":""}`} onChange={event=>onChange({...value,target:event.target.value})}/></Field>}
    {(value.type==="screen"||value.type==="chapter")&&<Field id="demo-new-cta-target" label={value.type==="screen"?"Target Screen":"Target Chapter"} error={error}>
      <div className="demo-cta-target-results"><Input aria-label={value.type==="screen"?"Search target Screens":"Search target Chapters"} placeholder="Search targets" value={query} disabled={disabled} onChange={event=>setQuery(event.target.value)}/>
      <Select items={options.map(option=>({value:option.id,label:option.label}))} value={value.target} onValueChange={target=>onChange({...value,target:target??""})} disabled={disabled}>
        <SelectTrigger id="demo-new-cta-target" aria-invalid={!!error} aria-describedby={error?"demo-new-cta-target-error":undefined}><SelectValue placeholder="Choose a target"/></SelectTrigger>
        <SelectContent>{matches.map(option=><SelectItem key={option.id} value={option.id} disabled={option.disabled}>{option.label}{option.disabled?" · No Screens":""}</SelectItem>)}{!matches.length&&<p role="status">No matching targets. Change your search.</p>}</SelectContent>
      </Select></div></Field>}
    {error&&value.type!=="url"&&value.type!=="screen"&&value.type!=="chapter"&&<p role="alert" className="form-error">{error}</p>}
  </fieldset>;
}
