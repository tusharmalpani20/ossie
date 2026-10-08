import { useLayoutEffect, useRef, useState } from 'react';
import { useDocumentCaptureHandoff } from './useDocumentCaptureHandoff';
import { useStepScreenshotCapturePreparation } from './useStepScreenshotCapturePreparation';
import type { StepScreenshotCaptureIdentity } from './step-screenshot-capture-identity';
/** Workflow gap and one-shot Step preparation share exclusive modal ownership. */
export function useDraftCapturePreparation(options: Parameters<typeof useDocumentCaptureHandoff>[0] & {
  actorUserId:string;organizationId:string;activeId?:string;getIdentity:(id:string)=>StepScreenshotCaptureIdentity|null;
}) {
  const [owner,setOwner]=useState<'workflow'|'step'|null>(null), current=useRef(owner);
  const own=(kind:'workflow'|'step',open:boolean)=>{current.current=open?kind:null;setOwner(current.current);};
  useLayoutEffect(()=>{current.current=null;setOwner(null);},[options.scopeKey]);
  const workflow=useDocumentCaptureHandoff({...options,allowed:options.allowed && owner!=='step',
    canPrepare:()=>current.current!=='step' && options.canPrepare(),onOpenChange:open=>own('workflow',open)});
  const block=options.draft?.sections.flatMap(section=>section.blocks).find(block=>block.id===options.activeId);
  const step=useStepScreenshotCapturePreparation({scope:{...options.scope,actorUserId:options.actorUserId,organizationId:options.organizationId},
    scopeKey:options.scopeKey,step:block?.type==='step'?block:null,documentTitle:options.draft?.title ?? '',
    allowed:options.allowed && owner!=='workflow',canPrepare:()=>current.current!=='workflow' && options.canPrepare(),onOpenChange:open=>own('step',open),
    getIdentity:options.getIdentity,boundary:options.boundary,onAccessLost:options.onAccessLost});
  return {workflow,step};
}
