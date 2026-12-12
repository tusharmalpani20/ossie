import { Button } from "@ossie/ui/components/button";
import { IconButton } from "@ossie/ui/components/icon-button";
import { ArrowLeft as CaptureArrowLeftIcon, RefreshCw as CaptureRefreshCwIcon, Play as CapturePlayIcon, Trash2 } from "lucide-react";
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
 onDiscard?: (trigger: HTMLButtonElement) => void;
 onState: (state:CaptureSnapshot)=>void; onBack?:()=>void; onError:()=>void; onAccessLost?:()=>void;
};
function Preview({action,context,onReady,onAccessLost}:{action:CaptureAction;context:string;onReady:(id:string,ready:boolean)=>void;onAccessLost?:()=>void}) {
 const [image,setImage]=useState<{context:string;id:string;url:string;source:{width:number;height:number}}|null>(null);
 const [error,setError]=useState('');const [retry,setRetry]=useState(0);
 const [loaded,setLoaded]=useState('');
 useEffect(()=>{let current=true;setImage(null);setLoaded('');setError('');onReady(action.id,false);
  void request<{dataUrl:string;source?:{width:number;height:number}}>('capturePreview',{actionId:action.id}).then(value=>{
   if(!current)return;
   if(!value.source||!Number.isSafeInteger(value.source.width)||!Number.isSafeInteger(value.source.height)||value.source.width<=0||value.source.height<=0||!annotationImageMatchesSource(value.source.width>=action.viewport.width?value.source:action.viewport,value.source.width>=action.viewport.width?action.viewport:value.source,value.source.width>=action.viewport.width?action.viewport:value.source))throw new Error('This screenshot couldn’t be verified.');
   if(!/^data:image\/(png|webp|jpeg);base64,/.test(value.dataUrl)||value.dataUrl.length>2_000_000)throw new Error('This preview could not be safely displayed.');
   setImage({context,id:action.id,url:value.dataUrl,source:value.source});
  }).catch(failure=>{if(current){setError('Screenshot preview unavailable. Retry before choosing.');if(failure instanceof ConnectionError&&[401,403,404].includes(failure.status))onAccessLost?.();}});
  return()=>{current=false;};
 },[action.id,context,retry]);
 return <><div className="capture-preview-frame">{image?.context===context&&image.id===action.id?<>
  <img className="capture-preview" src={image.url} alt={action.pageTitle||'Captured page'} onLoad={event=>{const actual={width:event.currentTarget.naturalWidth,height:event.currentTarget.naturalHeight};if(!annotationImageMatchesSource(image.source,actual,actual)){onReady(action.id,false);setImage(null);setError('This screenshot couldn’t be verified. Try loading it again.');return;}setLoaded(`${context}:${action.id}`);onReady(action.id,true);}} onError={()=>{onReady(action.id,false);setImage(null);setError('Screenshot preview unavailable. Retry before choosing.');}}/>
  <div className="capture-click-layer" aria-hidden="true">{loaded===`${context}:${action.id}`&&<span className="capture-click-marker" style={{left:`${action.click.x*100}%`,top:`${action.click.y*100}%`}}/>}</div>
 </>:<p role="status">{error||'Loading screenshot…'}</p>}</div>
 {error&&<IconButton variant="neutral" onClick={()=>setRetry(v=>v+1)} label="Retry preview"><CaptureRefreshCwIcon aria-hidden="true" /></IconButton>}
 <details className="capture-retake-details"><summary>Capture details</summary><p className="capture-retake-meta">Captured {new Date(action.capturedAt).toLocaleString()}</p></details>
 </>;
}
export function CaptureRetake({capture,connection,disabled,active,review,comparison,onState,onBack,onError,onAccessLost,onDiscard}:Props) {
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
 const uploading = retained && capture.retakeUploading;
 const unsupported = !capture.canRetake && !comparison && !retained;
 const wrongTab = capture.activeOriginalTab === false;
 const paused = pending && capture.status !== 'recording';
 const unit=capture.scope.kind==='document'?'step':'screen';
 const headingText = comparison ? 'Choose your screenshot'
   : uploading ? 'Saving retake…'
   : retained ? 'Confirming your retake'
   : unsupported || wrongTab ? 'Retake needs the original tab'
   : paused ? 'Retake paused'
   : pending ? 'Ready for one retake click'
   : `Retake this ${unit}`;
 return <section className="capture-retake" aria-busy={busy}>
 <h2 ref={heading} tabIndex={-1}>{headingText}</h2>
 {comparison?<>
 <div className="capture-retake-comparison"><div><h3>Original</h3><Preview action={comparison.source} context={context} onReady={previewReady} onAccessLost={onAccessLost}/></div><div><h3>Retake</h3><Preview action={comparison.candidate} context={context} onReady={previewReady} onAccessLost={onAccessLost}/></div></div>
 <div className="capture-retake-warning"><p>Both images stay saved. The retake keeps your instruction and position. Add any marks, redactions and description again.</p></div>
 </> : uploading ? (
   <p role="status">Wait for the new screenshot to finish uploading.</p>
 ) : retained ? (
   <p>Check whether the retake saved before retrying. The original is still selected.</p>
 ) : unsupported ? (
   <p>{pending ? 'Cancel the retake to return to your saved captures.' : 'Continue reviewing your saved captures, or start fresh on a supported tab.'}</p>
 ) : wrongTab ? (
   <p>Return to the original tab and reopen Ossie to continue.</p>
 ) : paused ? (
   <p>Resume the retake to capture one click, or cancel to keep the original.</p>
 ) : pending ? (
   <p>Click once in the original tab, then return here to compare both screenshots.</p>
 ) : <>
   <p>Start the retake, then click the target once in the original tab. Return here to compare.</p>
   <div className="capture-retake-warning">
     The original stays saved. Choosing the retake resets marks and redacted-copy selection.
   </div>
 </>}
 {pending && capture.error && <p role="alert">{capture.error}</p>}
 {error && <p role="alert" className="field-error">{error}</p>}
 {!uploading && <div className="capture-retake-actions">
   {onDiscard && (retained || (error && (comparison || pending))) &&
     <IconButton variant="neutral" disabled={busy || disabled}
       onClick={event => onDiscard(event.currentTarget)} label="Discard capture"><Trash2 aria-hidden="true" /></IconButton>}
   {comparison ? <>
     <Button variant="neutral" disabled={blocked}
       onClick={() => void act('captureChooseRetake', {operationId:comparison.result.operationId,choice:'original'})}>
       Keep original
     </Button>
     <Button aria-label="Use retake" disabled={blocked || ready[comparison.source.id] !== context || ready[comparison.candidate.id] !== context}
       onClick={() => void act('captureChooseRetake', {
         operationId:comparison.result.operationId,
         choice:'candidate',
         replacement:{instruction:active?.instruction ?? '',altText:'',...(capture.scope.kind === 'document' ? {includeSourceLink:false} : {})},
       })}
       >Use retake</Button>
   </> : retained ? (
     <IconButton disabled={blocked} onClick={() => void act('captureCheck')}
       label="Check retake outcome"><CaptureRefreshCwIcon aria-hidden="true" /></IconButton>
   ) : pending ? <>
     <IconButton variant={paused ? 'neutral' : 'default'} disabled={blocked}
       onClick={() => void act('captureCancelRetake', {operationId:capture.retake?.pending?.operationId})} label="Cancel retake"><CaptureArrowLeftIcon aria-hidden="true" /></IconButton>
     {paused && !wrongTab && !unsupported &&
       <IconButton disabled={blocked} onClick={() => void act('captureResume', {retakeOperationId:capture.retake?.pending?.operationId})}
         label="Resume retake"><CapturePlayIcon aria-hidden="true" /></IconButton>}
   </> : <>
     <IconButton variant="neutral" disabled={busy} onClick={onBack}
       label="Back to review"><CaptureArrowLeftIcon aria-hidden="true" /></IconButton>
     {!unsupported && !wrongTab && <Button disabled={blocked || !active || !review}
       onClick={() => void act('captureArmRetake', {sourceActionId:active?.actionId,review})}
       ><CapturePlayIcon aria-hidden="true" />Start retake</Button>}
   </>}
 </div>}</section>;
}
