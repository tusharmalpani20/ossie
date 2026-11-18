import { IconButton } from "@ossie/ui/components/icon-button";
import { ArrowLeft as CaptureArrowLeftIcon, Camera as CaptureCameraIcon, RefreshCw as CaptureRefreshCwIcon, ExternalLink as CaptureExternalLinkIcon, Trash2 as CaptureTrash2Icon, Upload as CaptureUploadIcon } from "lucide-react";
import { useEffect, useRef, useState } from 'react';
import { Dialog, DialogContent, DialogTitle, DialogDescription, DialogFooter } from '@ossie/ui/components/dialog';
import { StepScreenshotCaptureClient, type StepScreenshotAction } from './step-screenshot-capture-client';
import type { ConnectionState } from './extension-types';
import './step-screenshot-capture.css';

export function StepScreenshotCaptureControls({connection,connectionDisabled,workflowBlocked,onBlocked,onHasRecord,onRefreshConnection}: {
  connection:ConnectionState|null;connectionDisabled:boolean;workflowBlocked:boolean;
  onBlocked:(blocked:boolean)=>void;onHasRecord:(hasRecord:boolean)=>void;onRefreshConnection:()=>void;
}) {
  const [,render]=useState(0),[discard,setDiscard]=useState(false),[expanded,setExpanded]=useState(false);
  const client=useRef<StepScreenshotCaptureClient|null>(null),heading=useRef<HTMLHeadingElement>(null),trigger=useRef<HTMLButtonElement|null>(null);
  const callbacks=useRef({onBlocked,onHasRecord,onRefreshConnection});callbacks.current={onBlocked,onHasRecord,onRefreshConnection};
  const context=JSON.stringify(connection);
  const owner=useRef('');
  const current=owner.current===context&&!connectionDisabled?client.current:null;
  const available=!!current?.available;
  const scopeUnavailable=!!current?.scopeUnavailable;
  const view=current?.view ?? {loading:false,error:'',capture:null},capture=view.capture;
  useEffect(()=>{
    owner.current=context;
    if (!connection || connectionDisabled) {callbacks.current.onBlocked(false);callbacks.current.onHasRecord(false);return;}
    const created=new StepScreenshotCaptureClient(connection,()=>render(value=>value+1),undefined,undefined,()=>callbacks.current.onRefreshConnection());
    client.current=created;setDiscard(false);setExpanded(false);void created.run('state');
    const focus=()=>void created.run('state');window.addEventListener('focus',focus);
    const expiry=Date.parse(connection.sessionExpiresAt??'');
    const timer=Number.isFinite(expiry)?window.setTimeout(()=>{created.dispose();render(value=>value+1);},Math.max(0,Math.min(2147483647,expiry-Date.now()+1))):undefined;
    return ()=>{created.dispose();if(client.current===created)client.current=null;window.removeEventListener('focus',focus);window.clearTimeout(timer);};
  },[context,connectionDisabled]);
  useEffect(()=>{
    if(expanded){
      heading.current?.focus();
      heading.current?.scrollIntoView({block:'start'});
    }
  },[expanded]);
  const blocks=view.loading||!!view.error||!!capture&&capture.phase!=='empty'&&capture.phase!=='confirmed';
  const hasRecord=!!capture&&capture.phase!=='empty';
  useEffect(()=>{callbacks.current.onBlocked(current ? available && blocks && !scopeUnavailable : !!connection?.user && !connectionDisabled);callbacks.current.onHasRecord(hasRecord);},[current,available,scopeUnavailable,blocks,hasRecord,connectionDisabled,!!connection?.user]);
  async function act(action:StepScreenshotAction){
    if (!current || view.loading || (action==='prepare'||action==='take')&&(workflowBlocked||scopeUnavailable)) return;
    await current.run(action);if(client.current===current){setDiscard(false);heading.current?.focus();}
  }
  if (!connection?.instance || !connection.user || !connection.project || !connection.organization || connectionDisabled) return null;
  const phase=capture?.phase??'empty',prepared=phase==='prepared',confirmed=phase==='confirmed';
  const recovery=['attempted','pending','retry-ready'].includes(phase);
  const unavailable=!!view.error&&prepared;
  if(phase==='empty' && workflowBlocked) return null;
  if(phase==='empty' && !expanded && !view.error) return <section className="step-screenshot-entry" aria-label="Screenshot attachment"><span>Attach screenshot</span><IconButton label="Attach a screenshot" variant="neutral" disabled={view.loading || !available} onClick={()=>setExpanded(true)}><CaptureCameraIcon aria-hidden="true" /></IconButton></section>;
  const title=confirmed?'Screenshot saved':unavailable?'Target unavailable':recovery?'Check screenshot':prepared?'Take one screenshot':'Attach screenshot';
  return <section className="step-screenshot-controls" aria-label="Screenshot attachment">
    <h2 ref={heading} tabIndex={-1}>{title}</h2>
    {hasRecord&&<div className="step-screenshot-target">
      <strong>{connection.instance.label} · {connection.project.name}</strong>
      <span>{connection.organization.name}</span>
      <strong>{unavailable?'Previous empty Step in Ossie':'Original empty Step in Ossie'}</strong>
    </div>}
    {view.error&&<p role="alert" className="field-error">{view.error}</p>}
    {view.loading&&<p role="status">Checking the original screenshot…</p>}
    {phase==='empty'&&<p>In an empty Document Step, choose Capture, then check the target here.</p>}
    {prepared&&!unavailable&&<>
      <p>Open Ossie on the tab you want to capture.</p>
      <div className="step-screenshot-warning"><strong>Screenshot uploads immediately</strong><p>Check the page for sensitive content first.</p></div>
    </>}
    {unavailable&&<p>Return to the empty Step and choose Capture again.</p>}
    {recovery&&<>
      <div className="step-screenshot-warning">{phase==='attempted'
        ? 'Check whether the screenshot saved. There’s no local copy to retry.'
        : 'Check whether the screenshot saved before retrying the same image.'}</div>
    </>}
    {confirmed&&<p>Saved to Project Media Library. Review and attach it in the Document editor.</p>}
    {workflowBlocked&&(phase==='empty'||prepared)&&<p>Finish or discard the current workflow capture before taking a screenshot.</p>}
    <div className="step-screenshot-actions">
      {hasRecord&&<IconButton variant="neutral" disabled={!available||view.loading} onClick={event=>{trigger.current=event.currentTarget;setDiscard(true);}} label={recovery?'Discard screenshot recovery':'Clear target'}><CaptureTrash2Icon aria-hidden="true" /></IconButton>}
      {phase==='empty'&&<IconButton disabled={!available||view.loading||workflowBlocked||scopeUnavailable} onClick={()=>void act('prepare')} label="Check empty Step from editor"><CaptureRefreshCwIcon aria-hidden="true" /></IconButton>}
      {prepared&&!unavailable&&<IconButton disabled={!available||view.loading||workflowBlocked||scopeUnavailable} onClick={()=>void act('take')} label="Take screenshot"><CaptureCameraIcon aria-hidden="true" /></IconButton>}
      {recovery&&<><IconButton disabled={!available||view.loading} onClick={()=>void act('check')} label="Check screenshot outcome"><CaptureRefreshCwIcon aria-hidden="true" /></IconButton><IconButton variant="neutral" disabled={!available||view.loading||phase!=='retry-ready'} onClick={()=>void act('retry')} label="Retry same screenshot"><CaptureUploadIcon aria-hidden="true" /></IconButton></>}
      {confirmed&&<IconButton disabled={!available||view.loading} onClick={()=>void act('return')} label="Review attachment in Ossie"><CaptureExternalLinkIcon aria-hidden="true" /></IconButton>}
      {view.error&&phase==='empty'&&<IconButton variant="neutral" disabled={!available||view.loading} onClick={()=>void act('state')} label="Check screenshot status"><CaptureRefreshCwIcon aria-hidden="true" /></IconButton>}
    </div>
    {discard&&hasRecord&&<Dialog open onOpenChange={open=>{if(!view.loading)setDiscard(open);}}>
      <DialogContent className="extension-dialog" initialFocus={()=>document.querySelector<HTMLButtonElement>("[aria-label='Cancel']")} finalFocus={()=>trigger.current?.isConnected?trigger.current:heading.current} showCloseButton={!view.loading}>
        <DialogTitle>{recovery?'Discard screenshot recovery?':'Clear screenshot target?'}</DialogTitle>
        <DialogDescription>{recovery?'This removes the local image and ends retry. Any uploaded image stays in the Project Media Library.':'This clears the local target. Any saved screenshot stays in the Project Media Library.'}</DialogDescription>
        <DialogFooter>
          <IconButton variant="neutral" disabled={view.loading} onClick={()=>setDiscard(false)} label="Cancel"><CaptureArrowLeftIcon aria-hidden="true" /></IconButton>
          <IconButton variant={recovery?'danger':'default'} disabled={view.loading} onClick={()=>void act(confirmed||recovery?'discard':'clear')} label={recovery?'Discard recovery':'Clear target'}><CaptureTrash2Icon aria-hidden="true" /></IconButton>
        </DialogFooter>
      </DialogContent>
    </Dialog>}
  </section>;
}
