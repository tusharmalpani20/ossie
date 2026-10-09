import { useEffect, useRef, useState } from 'react';
import { documentCropProjection, type DemoScreenshotScreen } from '@ossie/shared';
import { Button } from '@ossie/ui/components/button';
import { Dialog, DialogContent, DialogTitle, DialogDescription } from '@ossie/ui/components/dialog';
import { DemoCropDialog } from './DemoCropDialog';
import { DemoCropOverlays } from './DemoCropOverlays';
import { DemoCropConsequences } from './DemoCropConsequences';
import type { useDemoCropOwner } from './useDemoCropOwner';
import { api } from './api';
import type { DocumentCrop } from '@ossie/shared';
import type { DemoCropFields } from './demo-crop-candidate';
import type { MediaAsset } from './media-types';
import { demoDialogReturnFocus } from './demo-dialog-return-focus';
type Controller=ReturnType<typeof useDemoCropOwner>;
type Props={controller:Controller;currentScreen:DemoScreenshotScreen|null;stale:boolean;disabled:boolean;invoker:HTMLElement|null;onSaved:(id:string)=>void;};

/** Protected original loading and local proposal presentation belong to the Crop surface. */
export function DemoCropSurface({controller,currentScreen,stale,disabled,invoker,onSaved}:Props) {
  const {owner,view,isCurrent,isScopeCurrent,failed}=controller;
  const [attempt,setAttempt]=useState(0),[image,setImage]=useState<{owner:number;attempt:number;src:string;error:string}|null>(null);
  const [loaded,setLoaded]=useState<{key:string;ready:boolean}|null>(null);
  const imageAttempt=useRef(attempt);imageAttempt.current=attempt;
  const heading=useRef<HTMLHeadingElement>(null), proposalHeading=useRef<HTMLHeadingElement>(null);
  useEffect(()=>{if(view?.phase==='proposal'&&isCurrent(view.owner)){proposalHeading.current?.scrollIntoView({block:'center'});proposalHeading.current?.focus({preventScroll:true});}},[view?.owner,view?.phase]);
  const source=view?.review?.screen, token=view?.owner;
  useEffect(()=>{
    if(!source||token===undefined)return;
    let active=true;
    const currentAttempt=()=>active&&isCurrent(token)&&imageAttempt.current===attempt;
    const base=`/api/projects/${encodeURIComponent(view.review!.scope.projectId)}/media/${encodeURIComponent(source.assetId)}`;
    setImage(null);setLoaded(null);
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
  const close=()=>{if(owner.discard(view.owner)){setLoaded(null);if(view.phase==='proposal'&&isScopeCurrent(controller.scope))demoDialogReturnFocus(invoker)?.focus({preventScroll:true});}};
  const returnFocus=()=>isScopeCurrent(controller.scope)?owner.snapshot()?.phase==='proposal'?proposalHeading.current:demoDialogReturnFocus(invoker):null;
  const retry=()=>{if(isCurrent(view.owner)&&!disabled){setLoaded(null);imageAttempt.current++;setAttempt(imageAttempt.current);}};
  const refresh=(candidate?:DocumentCrop|null,fields?:DemoCropFields)=>{if(!disabled){if(view.review)void owner.reviewCurrent(view.owner,candidate,fields);else if(owner.discard(view.owner))void controller.open(view.screenId);}};
  const locked=disabled||view.saving||view.loading;
  if(view.loading||!source||!activeImage||activeImage.error)return <Dialog open onOpenChange={open=>{if(!open)close();}}><DialogContent initialFocus={heading} finalFocus={returnFocus}>
    <DialogTitle ref={heading} tabIndex={-1}>{view.error||activeImage?.error?'Crop source could not be reviewed':'Reviewing the original screenshot…'}</DialogTitle>
    <DialogDescription>{view.error||activeImage?.error||'Reading the saved Screen and its protected original. Nothing is applied.'}</DialogDescription>
    {(view.error||activeImage?.error)&&<Button variant="neutral" disabled={locked} onClick={()=>source?retry():refresh()}>Retry review</Button>}
    <Button variant="neutral" disabled={view.saving||controller.operation.unknown} onClick={close}>Cancel</Button>
  </DialogContent></Dialog>;
  const key=`${view.owner}:${attempt}`;
  if(view.phase==='review')return <DemoCropDialog key={key} screen={source} src={activeImage.src} initialCandidate={view.candidate} initialFields={view.fields} error={view.error}
    currentScreen={currentScreen??undefined} stale={stale} reviewRequired={view.reviewRequired} disabled={locked} finalFocus={returnFocus}
    onFailed={currentAttempt=>{if(isCurrent(view.owner))void failed(view.owner,new Error('The protected original could not be loaded.'),currentAttempt);}}
    onRetry={()=>{}} onReviewCurrent={refresh} onClose={close}
    onApply={candidate=>{if(owner.apply(view.owner,candidate,true))setLoaded(null);}}/>;
  const projection=view.candidate?documentCropProjection(source,view.candidate):null;
  const currentAttempt=()=>isCurrent(view.owner)&&imageAttempt.current===attempt;
  const imageKey=`${key}:${activeImage.src}`, ready=loaded?.key===imageKey&&loaded.ready;
  return <section className="demo-crop-proposal" aria-label="Unsaved Crop proposal">
    <h2 ref={proposalHeading} tabIndex={-1}>Unsaved {view.candidate?'crop':'full screenshot'} proposal</h2><p>The saved Screen above keeps its saved crop. Save crop commits only this reviewed candidate.</p>
    {stale&&<p role="status">The Draft changed. Review the current Screen before saving this retained candidate.</p>}
    {view.reviewRequired&&<p role="status">A fresh Screen review is required before another explicit crop. Your candidate is retained; nothing is retried automatically.</p>}
    <div className="demo-crop-proposal-viewport" style={{aspectRatio:projection?.aspectRatio??source.width/source.height}}>
      <div className="demo-crop-original-plane" style={projection?{width:projection.width,height:projection.height,left:projection.left,top:projection.top}:{inset:0}}>
        <img key={imageKey} src={activeImage.src} alt={source.altText} draggable={false} onLoad={event=>{
          if(!currentAttempt())return;
          const img=event.currentTarget;
          if(img.naturalWidth!==source.width||img.naturalHeight!==source.height){setLoaded({key:imageKey,ready:false});void failed(view.owner,Error('Original dimensions changed.'),currentAttempt);}
          else setLoaded({key:imageKey,ready:true});
        }} onError={()=>{if(currentAttempt()){setLoaded({key:imageKey,ready:false});void failed(view.owner,Error('The protected original could not be loaded.'),currentAttempt);}}}/>
        {ready&&<DemoCropOverlays screen={source} crop={view.candidate}/>}
      </div>
    </div>
    {!ready&&<p role="status">The original must load before Save. <Button variant="neutral" disabled={locked} onClick={retry}>Retry image</Button></p>}
    <DemoCropConsequences screen={source} crop={view.candidate}/>
    {view.error&&<p role="alert">{view.error}</p>}
    <div className="demo-crop-proposal-actions"><Button disabled={locked||stale||view.reviewRequired||!ready} onClick={()=>void owner.save(view.owner,ready).then(id=>{if(id&&isScopeCurrent(view.review!.scope)&&!owner.snapshot())onSaved(id);})}>Save crop</Button>
      {view.reviewRequired&&<Button variant="neutral" disabled={locked} onClick={()=>refresh()}>Review current Screen</Button>}
      <Button variant="neutral" disabled={locked} onClick={()=>owner.edit(view.owner)}>Edit proposal</Button>
      <Button variant="neutral" disabled={locked} onClick={close}>Discard proposal</Button>
    </div>
  </section>;
}
