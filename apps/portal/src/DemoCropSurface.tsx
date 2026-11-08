import { useEffect, useRef, useState } from 'react';
import { Button } from '@ossie/ui/components/button';
import { DemoCropEditor } from './DemoCropEditor';
import './demo-crop-dialog.css';
import type { useDemoCropOwner } from './useDemoCropOwner';
import { api } from './api';
import type { DocumentCrop } from '@ossie/shared';
import type { DemoCropFields } from './demo-crop-candidate';
import type { MediaAsset } from './media-types';
import { demoDialogReturnFocus } from './demo-dialog-return-focus';
type Controller=ReturnType<typeof useDemoCropOwner>;
type Props={controller:Controller;stale:boolean;disabled:boolean;invoker:HTMLElement|null;onSaved:(id:string)=>void;};

/** Protected original loading and local proposal presentation belong to the Crop surface. */
export function DemoCropSurface({controller,stale,disabled,invoker,onSaved}:Props) {
  const {owner,view,isCurrent,isScopeCurrent,failed}=controller;
  const [attempt,setAttempt]=useState(0),[image,setImage]=useState<{owner:number;attempt:number;src:string;error:string}|null>(null);
  const imageAttempt=useRef(attempt);imageAttempt.current=attempt;
  const source=view?.review?.screen, token=view?.owner;
  useEffect(()=>{
    if(!source||token===undefined)return;
    let active=true;
    const currentAttempt=()=>active&&isCurrent(token)&&imageAttempt.current===attempt;
    const base=`/api/projects/${encodeURIComponent(view.review!.scope.projectId)}/media/${encodeURIComponent(source.assetId)}`;
    setImage(null);
    void api<{asset:MediaAsset}>(base).then(({asset})=>{
      if(!currentAttempt())return;
      if(asset.id!==source.assetId||asset.projectId!==view.review!.scope.projectId||asset.width!==source.width||asset.height!==source.height)throw Error('The original screenshot dimensions and scope could not be confirmed.');
      setImage({owner:token,attempt,src:`${base}/original?cropRetry=${attempt}`,error:''});
    }).catch(reason=>{
      if(!currentAttempt())return;
      setImage({owner:token,attempt,src:'',error:reason instanceof Error?reason.message:'The protected original could not load.'});
      void failed(token,reason,currentAttempt);
    });
    return()=>{active=false;};
  },[token,source?.assetId,attempt]);
  if(!view)return null;
  const activeImage=image?.owner===view.owner&&image.attempt===attempt?image:null;
  const close=()=>{if(owner.discard(view.owner)&&isScopeCurrent(controller.scope))demoDialogReturnFocus(invoker)?.focus({preventScroll:true});};
  const retry=()=>{if(isCurrent(view.owner)&&!disabled){imageAttempt.current++;setAttempt(imageAttempt.current);}};
  const refresh=(candidate?:DocumentCrop|null,fields?:DemoCropFields)=>{if(!disabled){if(view.review)void owner.reviewCurrent(view.owner,candidate,fields);else if(owner.discard(view.owner))void controller.open(view.screenId);}};
  const locked=disabled||view.saving||view.loading;
  const dismissDisabled=view.saving||controller.operation.pending||controller.operation.unknown;
  if(view.loading||!source||!activeImage||activeImage.error)return <section className="demo-crop-editor" aria-label="Crop Screen">
    <h3>{view.error||activeImage?.error?'Crop source could not be reviewed':'Loading the original screenshot…'}</h3>
    <p role={view.error||activeImage?.error?'alert':'status'}>{view.error||activeImage?.error||'Nothing is saved until you choose Save crop.'}</p>
    {(view.error||activeImage?.error)&&<Button variant="neutral" disabled={locked} onClick={()=>source?retry():refresh()}>Retry review</Button>}
    <Button variant="neutral" disabled={dismissDisabled} onClick={close}>Cancel crop</Button>
  </section>;
  return <DemoCropEditor key={`${view.owner}:${attempt}`} screen={source} src={activeImage.src} initialCandidate={view.candidate}
    stale={stale} reviewRequired={view.reviewRequired} disabled={locked} dismissDisabled={dismissDisabled} error={view.error}
    onFailed={currentAttempt=>{if(isCurrent(view.owner))void failed(view.owner,new Error('The protected original could not be loaded.'),currentAttempt);}}
    onReviewCurrent={candidate=>refresh(candidate)} onClose={close}
    onSave={(candidate,removeOverlayIds)=>{
      // Apply updates the private owner synchronously. Only Save writes the reviewed candidate.
      if(owner.apply(view.owner,candidate,true))void owner.save(view.owner,true,removeOverlayIds).then(id=>{
        if(id&&isScopeCurrent(view.review!.scope)&&!owner.snapshot())onSaved(id);
      });
    }}/>;
}
