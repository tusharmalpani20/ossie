import { overlappingDemoCtas } from "./demo-cta-overlap";
import { DemoCtaOverlapNotice } from "./DemoCtaOverlapNotice";
import { ctaRectFields, ctaRectPercentages, parseCtaRectPercentages, type CtaRectField } from "./demo-cta-save-input";
import "./demo-cta-dialog.css";
import { useEffect, useRef, useState } from "react";
import { createId, validateDemoCtaInput, validateDemoGuideDestination, type DemoCta, type DemoCtaInput, type DemoCtaPlacement, type DemoDraft, type DemoScreen } from "@ossie/shared";
import { IconButton } from "@ossie/ui/components/icon-button";
import { Plus, RefreshCw } from "lucide-react";
import { DemoOverlayComposer } from "./DemoOverlayComposer";
import { Field } from "@ossie/ui/components/field";
import { Input } from "@ossie/ui/components/input";
import { Textarea } from "@ossie/ui/components/textarea";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@ossie/ui/components/select";
import type { StructureView } from "./draft-structure-controller";
import { DemoCtaDestinationInput, type CtaDestinationProposal } from "./DemoCtaDestinationInput";
import { demoCtaInsertionContext, describeNewDemoCta } from "./demo-cta-insertion-context";

export function DemoCtaInsertDialog({ draft, screenId, rect, state, stale, connected, onPrepare, onCreate, onCheck, onReview, onClose, returnTarget }: {
  draft:DemoDraft;screenId:string;rect:DemoCta["rect"];state:StructureView;stale:boolean;connected:boolean;
  onRect:(rect:DemoCta["rect"])=>void;
  onPrepare:(placement:DemoCtaPlacement)=>Promise<{draft:DemoDraft;screen:DemoScreen;placement:DemoCtaPlacement;revision:number}>;
  onCreate:(input:DemoCtaInput,placement:DemoCtaPlacement,revision:number)=>Promise<void>;
  onCheck:()=>void;onReview:()=>void;onClose:()=>void;
  returnTarget?:HTMLElement|null;
}) {
  const [snapshot,setSnapshot]=useState(()=>structuredClone(draft));
  const [placement,setPlacement]=useState(()=>demoCtaInsertionContext(draft,screenId).placement);
  const [revision,setRevision]=useState<number|null>(null);
  const [title,setTitle]=useState(""),[accessibleText,setAccessibleText]=useState("");
  const [style,setStyle]=useState<DemoCta["style"]>("primary");
  const [defaultDestination] = useState(() => demoCtaInsertionContext(draft, screenId).destination.type);
  const [destination,setDestination]=useState<CtaDestinationProposal>({type:defaultDestination,target:""});
  const effectiveName = accessibleText.trim() ? accessibleText : title;
  const numbers=ctaRectPercentages(rect);
  const baseRect=useRef({...rect});
  const parsed=parseCtaRectPercentages(numbers,baseRect.current);
  const [errors,setErrors]=useState<Partial<Record<"title"|"accessibleText"|"destination"|CtaRectField,string>>>({});
  const [error,setError]=useState(""),[working,setWorking]=useState(false),[preparing,setPreparing]=useState(false);
  const alive=useRef(true),busy=useRef(false),confirmed=useRef(false),localId=useRef(createId());
  const connectionEpoch=useRef(0),isConnected=useRef(connected);isConnected.current=connected;
  const titleInput=useRef<HTMLInputElement>(null),accessibleInput=useRef<HTMLTextAreaElement>(null);
  const current=demoCtaInsertionContext(draft,screenId);
  const changed=JSON.stringify(snapshot)!==JSON.stringify(draft),locked=state.unknown||(!preparing&&(working||state.pending));
  let description:ReturnType<typeof describeNewDemoCta>|null=null,destinationError="";
  try {
    const value=validateDemoGuideDestination(destination.type==="screen"?{type:"screen",screenId:destination.target}:destination.type==="chapter"?{type:"chapter",chapterId:destination.target}:destination.type==="url"?{type:"url",url:destination.target}:{type:destination.type});
    description=describeNewDemoCta(snapshot,screenId,localId.current,rect,value);destinationError=description.error;
  }catch{destinationError=destination.type==="url"?"Use an absolute HTTPS URL, or HTTP on localhost, without credentials.":"Choose an available target with a Screen.";}
  async function prepare(){
    if(busy.current||state.pending||state.unknown||stale||!connected||!current.placement)return;
    const epoch=connectionEpoch.current;busy.current=true;setWorking(true);setPreparing(true);setError("");setRevision(null);
    try{
      const result=await onPrepare({...current.placement});
      if(!alive.current)return;
      if(!isConnected.current||epoch!==connectionEpoch.current){setError("Reconnect and review the current CTA position before adding.");return;}
      setSnapshot(structuredClone(result.draft));setPlacement({...result.placement});setRevision(result.revision);onReview();
    }catch(reason){if(alive.current)setError(reason instanceof Error?reason.message:"The CTA position could not be reviewed.");}
    finally{busy.current=false;if(alive.current){setWorking(false);setPreparing(false);}}
  }
  useEffect(()=>{alive.current=true;const mountedEpoch=connectionEpoch.current;queueMicrotask(()=>{if(alive.current&&mountedEpoch===connectionEpoch.current)void prepare();});return()=>{alive.current=false;connectionEpoch.current++;};},[]);
  useEffect(()=>{if(!connected){connectionEpoch.current++;if(!state.unknown&&!state.pending)setRevision(null);}},[connected,state.unknown,state.pending]);
  useEffect(()=>{if(locked)return;const frame=requestAnimationFrame(()=>{const active=document.activeElement;if(!titleInput.current?.disabled&&(!active?.closest('.document-editor-inspector')||active.matches('[data-slot=dialog-title]')))titleInput.current?.focus();});return()=>cancelAnimationFrame(frame);},[locked]);
  function submit(){
    if(locked||busy.current||stale||!connected||changed||state.conflict||!current.screen||!placement||revision===null)return;
    const valid=(text:string)=>!!text.trim()&&text.length<=1000&&!text.includes("\0")&&!/[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/u.test(text);
    const next={...parsed.errors,...(!valid(title)?{title:"Enter button text using 1–1,000 characters without unsupported characters."}:{}),...(!valid(effectiveName)&&valid(title)?{accessibleText:"Enter an accessible name using 1–1,000 characters without unsupported characters."}:{}),...(destinationError?{destination:destinationError}:{})};
    setErrors(next);
    if (Object.keys(next).length) {
      if (next.title) titleInput.current?.focus();
      else if (next.accessibleText) {
        const options = accessibleInput.current?.closest("details");
        if (options) options.open = true;
        requestAnimationFrame(() => accessibleInput.current?.focus());
      } else if (next.destination) {
        const field = destination.type === "url" ? "url"
          : destination.type === "screen" || destination.type === "chapter" ? "target" : "action";
        document.getElementById(`demo-new-cta-${field}`)?.focus();
      } else document.getElementById(`demo-new-cta-${ctaRectFields.find(key=>next[key])}`)?.focus();
      return;
    }
    let input:DemoCtaInput;
    try{input=validateDemoCtaInput({title,accessibleText:effectiveName,rect:{...parsed.rect!},style,destination:description!.route.destination});}
    catch{setError("Review the CTA rectangle and fields before adding.");return;}
    busy.current=true;setWorking(true);setError("");
    void onCreate(input,{...placement},revision).then(()=>{if(alive.current){confirmed.current=true;onClose();}}).catch(reason=>{if(alive.current)setError(reason instanceof Error?reason.message:"The CTA could not be added.");}).finally(()=>{busy.current=false;if(alive.current)setWorking(false);});
  }
  const disabled=stale||locked;
  const needsReview=changed||state.conflict||revision===null;
  return <DemoOverlayComposer confirmed={confirmed} returnTarget={returnTarget} locked={locked} onSubmit={submit}
    title={state.unknown ? "Save not confirmed" : "Add CTA"} initialFocus={() => titleInput.current}
    dirty={!!(title || accessibleText || destination.target || destination.type !== defaultDestination || style !== "primary")}
    onCancel={onClose}
    action={state.unknown?<IconButton label="Check CTA status" disabled={state.pending} onClick={onCheck}><RefreshCw/></IconButton>
        :needsReview?<IconButton label={working?'Checking…':'Refresh CTA'} disabled={disabled||preparing||!connected||!current.screen} onClick={()=>void prepare()}><RefreshCw/></IconButton>
        :<IconButton label={locked?'Adding CTA…':'Add CTA'} disabled={disabled||!connected||!current.screen} onClick={submit}><Plus/></IconButton>}>
    <div className="demo-overlay-settings">
      <Field id="demo-new-cta-title" label="Button text" error={errors.title}><Input id="demo-new-cta-title" placeholder="For example, Check the transfer" ref={titleInput} required maxLength={1000} value={title} disabled={disabled} aria-invalid={!!errors.title} aria-describedby={errors.title?'demo-new-cta-title-error':undefined} onChange={event=>{setTitle(event.target.value);setErrors(previous=>({...previous,title:undefined}));}}/></Field>
      <DemoCtaDestinationInput compact draft={snapshot} value={destination} disabled={disabled}
        error={errors.destination ?? (destination.target || destination.type === "next" ? destinationError : "")}
        onChange={value=>{setDestination(value);setErrors(previous=>({...previous,destination:undefined}));}}/>
      {description && !destinationError && destination.type === "next" && <small>{description.target}</small>}
      <details>
        <summary>Button options</summary>
        <div className="demo-overlay-settings">
          <label>Button style<Select items={[{value:'primary',label:'Primary'},{value:'neutral',label:'Neutral'}]} value={style} disabled={disabled} onValueChange={value=>{if(value==='primary'||value==='neutral')setStyle(value);}}><SelectTrigger aria-label="CTA button style"><SelectValue/></SelectTrigger><SelectContent><SelectItem value="primary">Primary</SelectItem><SelectItem value="neutral">Neutral</SelectItem></SelectContent></Select></label>
          <Field id="demo-new-cta-accessible" label="Screen-reader label" help="Leave empty to use the button text." error={errors.accessibleText}>
            <Textarea id="demo-new-cta-accessible" ref={accessibleInput} rows={1} maxLength={1000} value={accessibleText} disabled={disabled}
              aria-invalid={!!errors.accessibleText} aria-describedby={`demo-new-cta-accessible-help${errors.accessibleText ? " demo-new-cta-accessible-error" : ""}`}
              onChange={event => {setAccessibleText(event.target.value);setErrors(previous => ({...previous, accessibleText:undefined}));}}/>
          </Field>
        </div>
      </details>
      <DemoCtaOverlapNotice overlaps={overlappingDemoCtas(current.screen?.overlays??[],rect)}/>
      {!current.screen&&<p role="alert" className="form-error">This Screen is no longer available.</p>}
      {stale&&<p role="status">Reopen the CTA from the current draft.</p>}
      {!connected&&!state.unknown&&<p role="status">Reconnect to save. Your changes are kept here.</p>}
      {!locked&&changed&&<p role="status">The Screen changed. Refresh before adding.</p>}
      {state.unknown&&<p role="status">Check whether the CTA was added before continuing.</p>}
      {(error||state.error)&&<p className="form-error" role="alert">{error||state.error}</p>}
    </div>
  </DemoOverlayComposer>;

}
