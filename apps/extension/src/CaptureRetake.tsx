import { IconButton } from "@ossie/ui/components/icon-button";
import { ArrowLeft as CaptureArrowLeftIcon, Camera as CaptureCameraIcon, Check as CaptureCheckIcon, RefreshCw as CaptureRefreshCwIcon, Play as CapturePlayIcon, Image as CaptureImageIcon } from "lucide-react";
import { useEffect, useRef, useState } from 'react';
import { ConnectionError, request } from './runtime-client';
import { connectionError, type ConnectionState } from './extension-types';
import type { CaptureRetakeRecovery } from './capture-types';
import type { CaptureAction, CaptureSelection, CaptureSnapshot } from './capture-ui-types';
import type { CaptureRetakeReviewView } from './capture-retake-review';
import { annotationImageMatchesSource } from '@ossie/ui/lib/annotation-geometry';
import './capture-retake.css';

type Props = {
 capture: CaptureSnapshot; connection: ConnectionState|null; disabled: boolean;
 active?: CaptureSelection; review?: CaptureRetakeRecovery['review'];
 comparison?: CaptureRetakeReviewView['unresolved'];
 onState: (state:CaptureSnapshot)=>void; onBack?:()=>void; onError:()=>void; onAccessLost?:()=>void;
};
function Preview({action,context,onReady,onAccessLost}:{action:CaptureAction;context:string;onReady:(id:string,ready:boolean)=>void;onAccessLost?:()=>void}) {
 const [image,setImage]=useState<{context:string;id:string;url:string;source:{width:number;height:number}}|null>(null);
 const [error,setError]=useState('');const [retry,setRetry]=useState(0);
 const [loaded,setLoaded]=useState('');
 useEffect(()=>{let current=true;setImage(null);setLoaded('');setError('');onReady(action.id,false);
  void request<{dataUrl:string;source?:{width:number;height:number}}>('capturePreview',{actionId:action.id}).then(value=>{
   if(!current)return;
   if(!value.source||!Number.isSafeInteger(value.source.width)||!Number.isSafeInteger(value.source.height)||value.source.width<=0||value.source.height<=0||!annotationImageMatchesSource(value.source.width>=action.viewport.width?value.source:action.viewport,value.source.width>=action.viewport.width?action.viewport:value.source,value.source.width>=action.viewport.width?action.viewport:value.source))throw new Error('This image does not match the confirmed viewport.');
   if(!/^data:image\/(png|webp|jpeg);base64,/.test(value.dataUrl)||value.dataUrl.length>2_000_000)throw new Error('This preview could not be safely displayed.');
   setImage({context,id:action.id,url:value.dataUrl,source:value.source});
  }).catch(failure=>{if(current){setError('Screenshot preview unavailable. Retry before choosing.');if(failure instanceof ConnectionError&&[401,403,404].includes(failure.status))onAccessLost?.();}});
  return()=>{current=false;};
 },[action.id,context,retry]);
 return <><div className="capture-preview-frame">{image?.context===context&&image.id===action.id?<>
  <img className="capture-preview" src={image.url} alt={action.pageTitle||'Captured page'} onLoad={event=>{const actual={width:event.currentTarget.naturalWidth,height:event.currentTarget.naturalHeight};if(!annotationImageMatchesSource(image.source,actual,actual)){onReady(action.id,false);setImage(null);setError('This image does not match the confirmed viewport. Retry before choosing.');return;}setLoaded(`${context}:${action.id}`);onReady(action.id,true);}} onError={()=>{onReady(action.id,false);setImage(null);setError('Screenshot preview unavailable. Retry before choosing.');}}/>
  <div className="capture-click-layer" aria-hidden="true">{loaded===`${context}:${action.id}`&&<span className="capture-click-marker" style={{left:`${action.click.x*100}%`,top:`${action.click.y*100}%`}}/>}</div>
 </>:<p role="status">{error||'Loading screenshot…'}</p>}</div>
 {error&&<IconButton variant="neutral" onClick={()=>setRetry(v=>v+1)} label="Retry preview"><CaptureRefreshCwIcon aria-hidden="true" /></IconButton>}
 <details className="capture-retake-details"><summary>Capture details</summary><p className="capture-retake-meta">{action.viewport.width} × {action.viewport.height} · Click {Math.round(action.click.x*action.viewport.width)}, {Math.round(action.click.y*action.viewport.height)}<br/>{new Intl.DateTimeFormat(undefined,{dateStyle:'medium',timeStyle:'short',timeZone:'UTC'}).format(new Date(action.capturedAt))} UTC</p></details>
 </>;
}
export function CaptureRetake({capture,connection,disabled,active,review,comparison,onState,onBack,onError,onAccessLost}:Props) {
 const [busy,setBusy]=useState(false),[error,setError]=useState('');
 const [ready,setReady]=useState<Record<string,string>>({});
 const context=JSON.stringify([capture.scope,capture.session?.id,connection?.instance?.id,connection?.instance?.origin,connection?.user?.id,connection?.sessionExpiresAt,connection?.pendingSignIn,connection?.exchangeUnknown,connection?.signoutUnknown]);
 function previewReady(id:string,loaded:boolean){setReady(old=>({...old,[id]:loaded?context:''}));}
 const current=useRef(context);current.current=context;const alive=useRef(false),locked=useRef(false);
 useEffect(()=>{alive.current=true;return()=>{alive.current=false;};},[]);
 const heading=useRef<HTMLHeadingElement>(null);useEffect(()=>{heading.current?.focus();},[]);
 const expired=!connection?.sessionExpiresAt||!(Date.parse(connection.sessionExpiresAt)>Date.now());
 const sameActor=connection?.instance?.id===capture.scope.instanceId&&connection?.instance?.origin===capture.scope.origin&&connection?.user?.id===capture.scope.actorId;
 const blocked=disabled||busy||expired||!sameActor||!!connection?.pendingSignIn||!!connection?.exchangeUnknown||!!connection?.signoutUnknown;
 async function act(action:string,args:Record<string,unknown>={}){
  if(blocked||locked.current||!capture.session?.id||current.current!==context||!(Date.parse(connection?.sessionExpiresAt??'')>Date.now()))return;
  if(action==='captureChooseRetake'&&args.choice==='candidate'&&comparison&&(ready[comparison.source.id]!==context||ready[comparison.candidate.id]!==context))return;
  locked.current=true;setBusy(true);setError('');
  try{
   const value=await request<CaptureSnapshot>(action,{captureSessionId:capture.session.id,...args});
   if(!alive.current||current.current!==context)return;
   if(value.session?.id!==capture.session.id||JSON.stringify(value.scope)!==JSON.stringify(capture.scope))throw new Error('Check access to the original capture.');
   onState(value);
  }catch(failure){if(alive.current&&current.current===context){setError(connectionError(failure));if(failure instanceof ConnectionError&&[401,403,404].includes(failure.status))onAccessLost?.();onError();}}
  finally{locked.current=false;if(alive.current)setBusy(false);}
 }
 const pending=!!capture.retake?.pending;
 const retained=pending&&capture.pending;
 const unsupported=!capture.canRetake&&!comparison&&!retained;
 const unit=capture.scope.kind==='document'?'step':'screen';
 const headingText=comparison?'Choose your screenshot':retained?'Confirming your retake':pending?(capture.error?'Retake could not be captured':'Ready for one retake click'):unsupported?'Retake needs the original tab':`Retake this ${unit}`;
 return <section className="capture-retake" aria-busy={busy}>
 <h2 ref={heading} tabIndex={-1}>{headingText}</h2>
 {comparison?<>
 <div className="capture-retake-comparison"><div><h3>Original capture</h3><Preview action={comparison.source} context={context} onReady={previewReady} onAccessLost={onAccessLost}/></div><div><h3>Retake candidate</h3><Preview action={comparison.candidate} context={context} onReady={previewReady} onAccessLost={onAccessLost}/></div></div>
 <div className="capture-retake-warning"><strong>Before replacing the screenshot</strong><p>The {unit} keeps its position and instruction. Annotations and redacted-copy selection reset. Review the new screenshot description before finishing. Both images stay saved.</p></div>
 </> : retained ? (
   <p>Check whether the retake saved before retrying. The original is still selected.</p>
 ) : pending ? <>
   <p>{unsupported
     ? 'Cancel the retake to return to your saved captures.'
     : 'Click once in the original tab, then return here to compare both screenshots.'}</p>
   {capture.error && <p role="alert">{capture.error}</p>}
 </> : unsupported ? (
   <p>Continue reviewing your saved captures, or start fresh on a supported tab.</p>
 ) : <>
   <p>For “{active?.instruction}”, return to the original tab and click the target once. Compare both images here.</p>
   <div className="capture-retake-warning">
     Using the retake resets annotations and redacted-copy selection. The original stays saved.
   </div>
 </>}
 {error && <p role="alert" className="field-error">{error}</p>}
 <div className="capture-retake-actions">
   {comparison ? <>
     <IconButton variant="neutral" disabled={blocked}
       onClick={() => void act('captureChooseRetake', {operationId:comparison.result.operationId,choice:'original'})}
       label="Keep original"><CaptureImageIcon aria-hidden="true" /></IconButton>
     <IconButton disabled={blocked || ready[comparison.source.id] !== context || ready[comparison.candidate.id] !== context}
       onClick={() => void act('captureChooseRetake', {
         operationId:comparison.result.operationId,
         choice:'candidate',
         replacement:{instruction:active?.instruction ?? '',altText:'',...(capture.scope.kind === 'document' ? {includeSourceLink:false} : {})},
       })}
       label="Use retake"><CaptureCheckIcon aria-hidden="true" /></IconButton>
   </> : retained ? (
     <IconButton disabled={blocked} onClick={() => void act('captureCheck')}
       label="Check retake outcome"><CaptureRefreshCwIcon aria-hidden="true" /></IconButton>
   ) : pending ? <>
     <IconButton variant={capture.error ? 'neutral' : 'default'} disabled={blocked}
       onClick={() => void act('captureCancelRetake')} label="Cancel retake"><CaptureArrowLeftIcon aria-hidden="true" /></IconButton>
     {capture.error && capture.canRetake && capture.status !== 'recording' &&
       <IconButton disabled={blocked} onClick={() => void act('captureResume')}
         label="Try retake again"><CaptureCameraIcon aria-hidden="true" /></IconButton>}
   </> : <>
     <IconButton variant="neutral" disabled={busy} onClick={onBack}
       label="Back to review"><CaptureArrowLeftIcon aria-hidden="true" /></IconButton>
     {!unsupported && <IconButton disabled={blocked || !active || !review}
       onClick={() => void act('captureArmRetake', {sourceActionId:active?.actionId,review})}
       label="Start retake"><CapturePlayIcon aria-hidden="true" /></IconButton>}
   </>}
 </div></section>;
}
