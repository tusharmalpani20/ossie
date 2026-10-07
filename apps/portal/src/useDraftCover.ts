import { useEffect, useRef, useState } from 'react';
import { validateDraftCover, type DraftCover } from '@ossie/shared';
import type { DraftCoverReview } from './draft-cover-actions';
type Actions={getCover:()=>DraftCoverReview|null;editCover:(review:DraftCoverReview,value:DraftCover|null)=>boolean};
export type DraftCoverProposal={review:DraftCoverReview;value:DraftCover|null;error:string;notice:string};
export function sameCoverReview(a:DraftCoverReview,b:DraftCoverReview){
  return a.contentId===b.contentId&&a.kind===b.kind&&a.generation===b.generation&&a.roomIdentity===b.roomIdentity&&
    JSON.stringify(a.value)===JSON.stringify(b.value)&&a.identity.client===b.identity.client&&a.identity.clock===b.identity.clock;
}
/** Cover proposals are local. The parent supplies actor/Project scope and guards navigation. */
export function useDraftCover(actions:Actions,{scopeKey=''}:{scopeKey?:string}={}){
  const [stored,setStored]=useState<DraftCoverProposal|null>(null),current=useRef(stored),live=useRef(true),owner=useRef(scopeKey);
  const saved=actions.getCover();
  const retired=owner.current!==scopeKey||!!stored&&!!saved&&(stored.review.contentId!==saved.contentId||stored.review.kind!==saved.kind||
    stored.review.generation===saved.generation&&stored.review.roomIdentity!==saved.roomIdentity);
  if(retired)current.current=null;
  useEffect(()=>{if(retired){owner.current=scopeKey;setStored(null);}},[retired,scopeKey]);
  useEffect(()=>{live.current=true;return()=>{live.current=false;};},[]);
  function write(next:DraftCoverProposal|null){if(!live.current)return;current.current=next;setStored(next);}
  function propose(change:(value:DraftCover|null)=>DraftCover|null){
    const fresh=actions.getCover();if(!fresh||!live.current)return;
    const prior=current.current;
    if(prior&&(prior.review.contentId!==fresh.contentId||prior.review.kind!==fresh.kind||prior.review.generation!==fresh.generation||prior.review.roomIdentity!==fresh.roomIdentity))return;
    const review=prior?.review??fresh,value=change(prior?prior.value:fresh.value);
    if(JSON.stringify(value)===JSON.stringify(fresh.value)&&sameCoverReview(review,fresh)){write(null);return;}
    write({review,value,error:'',notice:''});
  }
  return {
    scopeKey,proposal:retired?null:stored,pending:!retired&&!!stored,hasProposals:()=>!!current.current,discard:()=>write(null),
    selectAsset(assetId:string){propose(value=>({assetId,altText:value?.altText??'',...(value?.decorative?{decorative:true as const}:{})}));},
    changeAltText(altText:string){propose(value=>value?{...value,altText}:null);},
    changeDecorative(decorative:boolean){propose(value=>value?{assetId:value.assetId,altText:value.altText,...(decorative?{decorative:true as const}:{})}:null);},
    clear(){propose(()=>null);},
    reviewCurrent(){const fresh=actions.getCover(),proposal=current.current;
      if(!fresh||!proposal||fresh.contentId!==proposal.review.contentId||fresh.kind!==proposal.review.kind||fresh.generation!==proposal.review.generation||fresh.roomIdentity!==proposal.review.roomIdentity)return;
      write({...proposal,review:fresh,error:'',notice:'Current cover reviewed. Apply replaces it with your local proposal.'});
    },
    apply(loadedAssetId?:string):boolean{
      const proposal=current.current,fresh=actions.getCover();if(!live.current||!proposal||!fresh)return false;
      if(!sameCoverReview(proposal.review,fresh)){write({...proposal,error:'',notice:'The cover changed. Review the current cover before applying your proposal.'});return false;}
      let value:DraftCover|null;
      try{value=validateDraftCover(proposal.value);}catch{write({...proposal,error:'Enter a description of 1–1,000 characters, or mark the cover decorative. Unsupported characters are not allowed.',notice:''});return false;}
      if(value&&loadedAssetId!==value.assetId){write({...proposal,error:'',notice:'Wait for the original cover image to load, or Retry before applying.'});return false;}
      try{if(!actions.editCover(proposal.review,value)){write({...proposal,error:'',notice:'Wait until the Draft is connected and saved and other actions are complete.'});return false;}
        write(null);return true;
      }catch(reason){write({...proposal,error:'',notice:reason instanceof Error?reason.message:'The cover could not be applied. Review the current Draft and try again.'});return false;}
    },
  };
}
