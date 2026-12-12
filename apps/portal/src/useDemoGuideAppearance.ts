import { useEffect, useRef, useState } from 'react';
import type { DemoGuideAppearance } from '@ossie/shared';
import type { DraftGuideAppearanceReview } from './draft-guide-appearance-actions';
import { editDemoGuideAppearanceProposal, type DemoGuideAppearanceProposal } from './demo-guide-appearance-proposal';
type Props={guideId:string|null;generation:number;connected:boolean;savedAppearance:DemoGuideAppearance;disabled:boolean;review:(id:string)=>DraftGuideAppearanceReview|null;apply:(id:string,review:DraftGuideAppearanceReview,next:DemoGuideAppearance)=>boolean};
const same=(a:unknown,b:unknown)=>JSON.stringify(a)===JSON.stringify(b);
/** Local proposals retain their own field anchors; independent peer fields remain current. */
export function useDemoGuideAppearance(props:Props){
  const [proposal,setProposal]=useState<DemoGuideAppearanceProposal|null>(null);
  const [error,setError]=useState(''),[needsReview,setNeedsReview]=useState(false);
  const previous=useRef({id:props.guideId,generation:props.generation,connected:props.connected});
  const current=props.guideId?props.review(props.guideId):null;
  const touched=proposal?{placement:proposal.next.placement!==proposal.review.appearance.placement,pointerVisible:proposal.next.pointerVisible!==proposal.review.appearance.pointerVisible}:null;
  const stale=!!proposal&&!!current&&(!same(proposal.review.guideMapId,current.guideMapId)||(['placement','pointerVisible'] as const).some(key=>touched?.[key]&&(!same(proposal.review.items[key],current.items[key])||proposal.review.appearance[key]!==current.appearance[key])));
  useEffect(()=>{
    if(previous.current.id!==props.guideId||previous.current.generation!==props.generation){setProposal(null);setNeedsReview(false);setError('');}
    else if(proposal&&previous.current.connected&&!props.connected)setNeedsReview(true);
    previous.current={id:props.guideId,generation:props.generation,connected:props.connected};
  },[props.guideId,props.generation,props.connected,proposal]);
  const values=proposal?{placement:touched?.placement?proposal.next.placement:current?.appearance.placement??proposal.next.placement,pointerVisible:touched?.pointerVisible?proposal.next.pointerVisible:current?.appearance.pointerVisible??proposal.next.pointerVisible}:current?.appearance??props.savedAppearance;
  function edit<K extends keyof DemoGuideAppearance>(key:K,value:DemoGuideAppearance[K]){
    if(props.disabled)return;
    const changed=editDemoGuideAppearanceProposal(proposal,current,key,value,props.connected,needsReview);
    if(!changed)return;
    setProposal(changed.proposal);setNeedsReview(changed.needsReview);setError('');
  }
  function discard(){setProposal(null);setNeedsReview(false);setError('');}
  function reviewCurrent(){if(!current||!proposal||!props.connected||props.disabled)return;setProposal({review:current,next:{...values}});setNeedsReview(false);setError('');}
  function apply(){
    if(!proposal||!props.guideId||props.disabled||!props.connected||stale||needsReview)return;
    try{props.apply(props.guideId,proposal.review,proposal.next);discard();}
    catch(reason){setError(reason instanceof Error?reason.message:'The appearance could not be applied.');setNeedsReview(true);}
  }
  // A drag captures this closure at pointer-down. The same field-level review
  // as the inspector prevents a stale drop from overwriting a peer's choice.
  function place(placement: DemoGuideAppearance['placement']) {
    if (!props.guideId || !props.connected || props.disabled || proposal || !current) return;
    try {
      props.apply(props.guideId, current, { ...current.appearance, placement });
      setError('');
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Unable to move the instruction. Try again.');
    }
  }
  return {values,place,current:current?.appearance??props.savedAppearance,dirty:!!proposal,stale,needsReview,error,edit,discard,reviewCurrent,apply};
}
