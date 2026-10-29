import { overlappingDemoCtas } from "./demo-cta-overlap";
import { DemoCtaOverlapNotice } from "./DemoCtaOverlapNotice";
import { ctaRectFields, ctaRectPercentages, parseCtaRectPercentages, type CtaRectField, type CtaRectInput } from "./demo-cta-save-input";
import "./demo-cta-dialog.css";
import { useEffect, useRef, useState } from "react";
import { createId, validateDemoCtaInput, validateDemoGuideDestination, type DemoCta, type DemoCtaInput, type DemoCtaPlacement, type DemoDraft, type DemoScreen } from "@ossie/shared";
import { Button } from "@ossie/ui/components/button";
import { Field } from "@ossie/ui/components/field";
import { Input } from "@ossie/ui/components/input";
import { Textarea } from "@ossie/ui/components/textarea";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@ossie/ui/components/select";
import { Dialog, DialogContent, DialogTitle, DialogDescription } from "@ossie/ui/components/dialog";
import type { StructureView } from "./draft-structure-controller";
import { DemoCtaDestinationInput, type CtaDestinationProposal } from "./DemoCtaDestinationInput";
import { demoCtaInsertionContext, describeNewDemoCta } from "./demo-cta-insertion-context";

export function DemoCtaInsertDialog({ draft, screenId, rect, state, stale, connected, onRect, onPrepare, onCreate, onCheck, onReview, onClose }: {
  draft:DemoDraft;screenId:string;rect:DemoCta["rect"];state:StructureView;stale:boolean;connected:boolean;
  onRect:(rect:DemoCta["rect"])=>void;
  onPrepare:(placement:DemoCtaPlacement)=>Promise<{draft:DemoDraft;screen:DemoScreen;placement:DemoCtaPlacement;revision:number}>;
  onCreate:(input:DemoCtaInput,placement:DemoCtaPlacement,revision:number)=>Promise<void>;
  onCheck:()=>void;onReview:()=>void;onClose:()=>void;
}) {
  const [snapshot,setSnapshot]=useState(()=>structuredClone(draft));
  const [placement,setPlacement]=useState(()=>demoCtaInsertionContext(draft,screenId).placement);
  const [revision,setRevision]=useState<number|null>(null);
  const [title,setTitle]=useState(""),[accessibleText,setAccessibleText]=useState("");
  const [style,setStyle]=useState<DemoCta["style"]>("primary");
  const [destination,setDestination]=useState<CtaDestinationProposal>(()=>({type:demoCtaInsertionContext(draft,screenId).destination.type,target:""}));
  const [numbers,setNumbers]=useState<CtaRectInput>(()=>ctaRectPercentages(rect));
  const baseRect=useRef({...rect});
  const parsed=parseCtaRectPercentages(numbers,baseRect.current);
  const [errors,setErrors]=useState<Partial<Record<"title"|"accessibleText"|"destination"|CtaRectField,string>>>({});
  const [error,setError]=useState(""),[working,setWorking]=useState(false);
  const alive=useRef(true),busy=useRef(false),confirmed=useRef(false),localId=useRef(createId());
  const connectionEpoch=useRef(0),isConnected=useRef(connected);isConnected.current=connected;
  const heading=useRef<HTMLHeadingElement>(null),titleInput=useRef<HTMLInputElement>(null),accessibleInput=useRef<HTMLTextAreaElement>(null);
  const trigger=useRef(document.activeElement as HTMLElement|null);
  const current=demoCtaInsertionContext(draft,screenId),reviewed=demoCtaInsertionContext(snapshot,screenId);
  const changed=JSON.stringify(snapshot)!==JSON.stringify(draft),locked=working||state.pending||state.unknown;
  let description:ReturnType<typeof describeNewDemoCta>|null=null,destinationError="";
  try {
    const value=validateDemoGuideDestination(destination.type==="screen"?{type:"screen",screenId:destination.target}:destination.type==="chapter"?{type:"chapter",chapterId:destination.target}:destination.type==="url"?{type:"url",url:destination.target}:{type:destination.type});
    description=describeNewDemoCta(snapshot,screenId,localId.current,rect,value);destinationError=description.error;
  }catch{destinationError=destination.type==="url"?"Use an absolute HTTPS URL, or HTTP on localhost, without credentials.":"Choose an available target with a Screen.";}
  async function prepare(){
    if(busy.current||state.pending||state.unknown||stale||!connected||!current.placement)return;
    const epoch=connectionEpoch.current;busy.current=true;setWorking(true);setError("");setRevision(null);
    try{
      const result=await onPrepare({...current.placement});
      if(!alive.current)return;
      if(!isConnected.current||epoch!==connectionEpoch.current){setError("Reconnect and review the current CTA position before adding.");return;}
      setSnapshot(structuredClone(result.draft));setPlacement({...result.placement});setRevision(result.revision);onReview();
    }catch(reason){if(alive.current)setError(reason instanceof Error?reason.message:"The CTA position could not be reviewed.");}
    finally{busy.current=false;if(alive.current)setWorking(false);}
  }
  useEffect(()=>{alive.current=true;void prepare();return()=>{alive.current=false;};},[]);
  useEffect(()=>{if(!connected){connectionEpoch.current++;if(!state.unknown&&!state.pending)setRevision(null);}},[connected,state.unknown,state.pending]);
  useEffect(()=>{if(locked)heading.current?.focus();},[locked]);
  function changeRect(key:CtaRectField,value:string){
    if(locked||stale)return;
    const next={...numbers,[key]:value};setNumbers(next);setErrors(previous=>({...previous,[key]:undefined}));
    const geometry=parseCtaRectPercentages(next,baseRect.current);
    if(geometry.rect)onRect(geometry.rect);
  }
  function submit(){
    if(locked||busy.current||stale||!connected||changed||state.conflict||!current.screen||!placement||revision===null)return;
    const valid=(text:string)=>!!text.trim()&&text.length<=1000&&!text.includes("\0")&&!/[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/u.test(text);
    const next={...parsed.errors,...(!valid(title)?{title:"Enter button text using 1–1,000 characters without unsupported characters."}:{}),...(!valid(accessibleText)?{accessibleText:"Enter an accessible name using 1–1,000 characters without unsupported characters."}:{}),...(destinationError?{destination:destinationError}:{})};
    setErrors(next);
    if(Object.keys(next).length){if(next.title)titleInput.current?.focus();else if(next.accessibleText)accessibleInput.current?.focus();else if(next.destination)document.getElementById(destination.type==="url"?"demo-new-cta-url":"demo-new-cta-target")?.focus();else document.getElementById(`demo-new-cta-${ctaRectFields.find(key=>next[key])}`)?.focus();return;}
    let input:DemoCtaInput;
    try{input=validateDemoCtaInput({title,accessibleText,rect:{...parsed.rect!},style,destination:description!.route.destination});}
    catch{setError("Review the CTA rectangle and fields before adding.");return;}
    busy.current=true;setWorking(true);setError("");
    void onCreate(input,{...placement},revision).then(()=>{if(alive.current){confirmed.current=true;onClose();}}).catch(reason=>{if(alive.current)setError(reason instanceof Error?reason.message:"The CTA could not be added.");}).finally(()=>{busy.current=false;if(alive.current)setWorking(false);});
  }
  const disabled=stale||locked;
  function gap(value:typeof current,label:string){const previous=value.screen?.overlays.find(overlay=>overlay.id===value.placement?.previousOverlayId);return <div className="demo-reviewed-gap"><strong>{label}</strong><p>{previous?`After “${previous.title}”`:"First Overlay"} · At the end of this Screen’s Overlays</p></div>;}
  return <Dialog open onOpenChange={open=>{if(!open&&!locked&&!busy.current)onClose();}}>
    <DialogContent className="demo-guide-insert-dialog demo-cta-dialog" initialFocus={heading} showCloseButton={!locked} finalFocus={()=>confirmed.current?false:trigger.current?.isConnected&&trigger.current.getClientRects().length?trigger.current:document.getElementById("demo-selected-heading")}>
      <div className="demo-ordering-heading"><DialogTitle ref={heading} tabIndex={-1}>{state.unknown?"CTA insertion not confirmed":revision===null&&working?"Review CTA position":"Add CTA"}</DialogTitle>
      <DialogDescription>{reviewed.screen?.title??"Unavailable Screen"}. Review the button, source rectangle and resolved action before adding.</DialogDescription></div>
      <div className="demo-ordering-review">
      <div className="demo-guide-insert-fields">
        <Field id="demo-new-cta-title" label="Button text (required)" help={`${title.length}/1,000 characters.`} error={errors.title}><Input id="demo-new-cta-title" ref={titleInput} required maxLength={1000} value={title} disabled={disabled} aria-invalid={!!errors.title} aria-describedby={`demo-new-cta-title-help${errors.title?" demo-new-cta-title-error":""}`} onChange={event=>{setTitle(event.target.value);setErrors(previous=>({...previous,title:undefined}));}}/></Field>
        <Field id="demo-new-cta-accessible" label="Accessible name (required)" help={`${accessibleText.length}/1,000 characters.`} error={errors.accessibleText}><Textarea id="demo-new-cta-accessible" ref={accessibleInput} required maxLength={1000} value={accessibleText} disabled={disabled} aria-invalid={!!errors.accessibleText} aria-describedby={`demo-new-cta-accessible-help${errors.accessibleText?" demo-new-cta-accessible-error":""}`} onChange={event=>{setAccessibleText(event.target.value);setErrors(previous=>({...previous,accessibleText:undefined}));}}/></Field>
        <label>Button style<Select items={[{value:"primary",label:"Primary"},{value:"neutral",label:"Neutral"}]} value={style} disabled={disabled} onValueChange={value=>{if(value==="primary"||value==="neutral")setStyle(value);}}><SelectTrigger aria-label="CTA button style"><SelectValue/></SelectTrigger><SelectContent><SelectItem value="primary">Primary</SelectItem><SelectItem value="neutral">Neutral</SelectItem></SelectContent></Select></label>
        <DemoCtaDestinationInput draft={snapshot} value={destination} disabled={disabled} error={errors.destination??(destination.target?destinationError:"")} onChange={value=>{setDestination(value);setErrors(previous=>({...previous,destination:undefined}));}}/>
      </div>
      <DemoCtaOverlapNotice overlaps={overlappingDemoCtas(current.screen?.overlays ?? [], rect)} />
      <div className="demo-cta-coordinate-fields">{ctaRectFields.map(key=><Field key={key} id={`demo-new-cta-${key}`} label={`${key==='x'?'X':key==='y'?'Y':key==='width'?'Width':'Height'} (%)`} help={key==='width'||key==='height'?'Greater than 0; keep the rectangle within the image.':'From 0 to 100.'} error={errors[key]}><Input id={`demo-new-cta-${key}`} inputMode="decimal" value={numbers[key]} disabled={disabled} aria-invalid={!!errors[key]} aria-describedby={`demo-new-cta-${key}-help${errors[key]?` demo-new-cta-${key}-error`:''}`} onChange={event=>changeRect(key,event.target.value)} /></Field>)}</div>
      <div className="demo-reviewed-gap"><strong>Proposed rectangle</strong><p>X {(rect.x*100).toFixed(1)}% · Y {(rect.y*100).toFixed(1)}% · Width {(rect.width*100).toFixed(1)}% · Height {(rect.height*100).toFixed(1)}%</p></div>
      {description&&<div className="demo-reviewed-gap"><strong>Resolved destination</strong><p>{description.choice} → {description.target}</p>{description.error&&<p className="form-error">{description.error}</p>}</div>}
      {gap(reviewed,changed?"Originally reviewed order":"Reviewed Overlay position")}
      {!current.screen&&<p role="alert" className="form-error">The owning Screen is unavailable. Cancel and choose a visible Screen.</p>}
      {stale&&<p role="status">This proposal belongs to an earlier Draft. Check any unconfirmed outcome before reopening.</p>}
      {!connected&&!state.unknown&&<p role="status">Reconnect and review the current order. Your text, rectangle, style and destination are retained.</p>}
      {!locked&&current.screen&&(changed||state.conflict||revision===null)&&<div className="form-error demo-move-stale-review" role="alert"><p>Review the current Draft before adding. Your proposed fields are retained.</p>{gap(current,"Current order for review")}<Button variant="neutral" disabled={stale||!connected} onClick={()=>void prepare()}>Review current position</Button></div>}
      {state.unknown&&<><p role="status">The outcome is unconfirmed. Check this exact attempt without sending another Add.</p><Button variant="neutral" disabled={state.pending} onClick={onCheck}>Check CTA outcome</Button></>}
      {(error||state.error)&&<p className="form-error" role="alert">{error||state.error}</p>}
      </div>
      <div className="demo-dialog-actions demo-ordering-actions"><Button variant="neutral" disabled={locked} onClick={onClose}>Cancel</Button><Button disabled={disabled||!connected||changed||state.conflict||!current.screen||revision===null} onClick={submit}>{working||state.pending?revision===null?"Reviewing position…":"Adding CTA…":"Add CTA"}</Button></div>

    </DialogContent>
  </Dialog>;
}
