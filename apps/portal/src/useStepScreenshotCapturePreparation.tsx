import { useLayoutEffect, useRef, useState, type RefObject } from 'react';
import type { StepScreenshotPreparationScope } from './step-screenshot-capture-read';
import { StepScreenshotCapturePreparation, type StepScreenshotPreparationView } from './step-screenshot-capture-preparation';
import { StepScreenshotCapturePreparationDialog } from './StepScreenshotCapturePreparationDialog';
const empty:StepScreenshotPreparationView={pending:false,hint:null,error:''};
/** Native target tokens own the shown hint independently of equal canonical values. */
export function useStepScreenshotCapturePreparation({scope,scopeKey,step,documentTitle,allowed,canPrepare,getIdentity,boundary,onAccessLost,onOpenChange}: {
  scope:Omit<StepScreenshotPreparationScope,'stepId'>;scopeKey:string;step:{id:string;title:string;assetId:string|null}|null;
  documentTitle:string;allowed:boolean;canPrepare:()=>boolean;getIdentity:(id:string)=>object|null;boundary:()=>void;onAccessLost:()=>void;onOpenChange?:(open:boolean)=>void;
}) {
  const [intent,setIntent]=useState<{owner:string;stepId:string;stepTitle:string;documentTitle:string}|null>(null), [view,setView]=useState(empty);
  const trigger=useRef<HTMLButtonElement>(null), controller=useRef<StepScreenshotCapturePreparation|null>(null);
  const confirmed=allowed && canPrepare() && !!step && step.assetId===null && (!intent || intent.owner!==scopeKey || intent.stepId===step.id);
  const latest=useRef({scopeKey,step,confirmed,canPrepare,getIdentity,onAccessLost});latest.current={scopeKey,step,confirmed,canPrepare,getIdentity,onAccessLost};
  const mounted=useRef<string|null>(scopeKey);
  useLayoutEffect(()=>{mounted.current=scopeKey;return()=>{mounted.current=null;controller.current?.dispose();controller.current=null;};},[scopeKey]);
  const nativeCurrent=controller.current?.matchesIdentity() ?? true;
  useLayoutEffect(()=>{if(!confirmed || !nativeCurrent)controller.current?.retire();},[confirmed,nativeCurrent]);
  const valid=(owner:string,id:string)=>mounted.current===owner && latest.current.scopeKey===owner && latest.current.confirmed
    && latest.current.canPrepare() && latest.current.step?.id===id && latest.current.step.assetId===null && latest.current.getIdentity(id)!==null;
  const close=()=>{controller.current?.dispose();controller.current=null;setIntent(null);setView(empty);onOpenChange?.(false);};
  return {
    trigger:trigger as RefObject<HTMLButtonElement|null>, canOpen:confirmed && !controller.current,
    isOpen:!!intent && intent.owner===scopeKey,
    open() {
      boundary();if(!step || controller.current || !valid(scopeKey,step.id))return;
      const id=step.id, owner=scopeKey;
      const current=new StepScreenshotCapturePreparation({...scope,stepId:id},()=>valid(owner,id),()=>latest.current.getIdentity(id),
        ()=>{if(controller.current===current && mounted.current===owner)setView({...current.view});},
        ()=>{if(valid(owner,id))latest.current.onAccessLost();});
      controller.current=current;setIntent({owner,stepId:id,stepTitle:step.title,documentTitle});onOpenChange?.(true);void current.check();
    },
    dialog:intent && intent.owner===scopeKey ? <StepScreenshotCapturePreparationDialog
      hint={confirmed && nativeCurrent?view.hint:null} pending={confirmed && view.pending} error={view.error}
      stepTitle={intent.stepTitle} documentTitle={intent.documentTitle} disabled={!confirmed}
      onRefresh={()=>{if(valid(intent.owner,intent.stepId))void controller.current?.check();}} onClose={close}
      returnFocus={()=>{const target=trigger.current;return target?.isConnected && !target.disabled && target.getClientRects().length?target:document.getElementById('draft-selected-heading');}}/>:null,
  };
}
