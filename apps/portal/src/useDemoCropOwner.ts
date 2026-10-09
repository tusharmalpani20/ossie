import { useLayoutEffect, useReducer, useRef, useState } from 'react';
import type { useDraftCollaboration } from './useDraftCollaboration';
import { DemoCropOwner } from './demo-crop-owner';
import { api, ApiError } from './api';
import type { DemoScreenCropScope } from './draft-demo-screen-crop-actions';
import type { ContentReceipt } from './content-types';
type Collaboration=ReturnType<typeof useDraftCollaboration>;

/** One local Crop owner survives inspector layout changes; actor/route/room changes retire it. */
export function useDemoCropOwner(collaboration:Collaboration,actor:string,route:string,onAccessLost:()=>void) {
  const [,render]=useReducer(value=>value+1,0), live=useRef(true);
  const current=useRef({collaboration,actor,route,onAccessLost});
  current.current={collaboration,actor,route,onAccessLost};
  const [owner]=useState(()=>new DemoCropOwner({
    scope:()=>({actor:current.current.actor,route:current.current.route,source:live.current?current.current.collaboration.getDemoScreenCropScope():null}),
    operation:()=>{
      const collaboration=current.current.collaboration, live=collaboration.getDemoScreenCropOperation();
      // A retained earlier-generation summary may keep work blocked, but its
      // conflict is never authority for a new room's local proposal.
      return live??{pending:collaboration.demoScreenCrop.pending,unknown:collaboration.demoScreenCrop.unknown,conflict:false};
    },
    review:id=>current.current.collaboration.reviewDemoScreenCrop(id),
    save:(...args)=>current.current.collaboration.saveDemoScreenCrop(...args),
    changed:()=>{if(live.current)render();},
  }));
  useLayoutEffect(()=>{live.current=true;return()=>{live.current=false;owner.retire(false);};},[owner]);
  const view=owner.snapshot();
  const isCurrent=(token:number)=>live.current&&owner.snapshot()?.owner===token;
  const scope=collaboration.getDemoScreenCropScope();
  const isScopeCurrent=(source:DemoScreenCropScope|null)=>live.current&&current.current.actor===actor&&current.current.route===route&&!!source&&JSON.stringify(current.current.collaboration.getDemoScreenCropScope())===JSON.stringify(source);
  const open=(id:string,clear=false)=>isScopeCurrent(scope)?owner.open(id,clear):Promise.resolve(false);
  async function failed(token:number,reason:unknown,currentAttempt:()=>boolean=()=>true) {
    const permitted=()=>isCurrent(token)&&currentAttempt();
    if(!permitted())return;
    if(reason instanceof ApiError && reason.status===401){current.current.onAccessLost();return;}
    const contentId=owner.snapshot()!.review?.scope.contentId;
    if(!contentId)return;
    try {await api<ContentReceipt>(`/api/contents/${encodeURIComponent(contentId)}`);}
    catch(authority){if(permitted()&&authority instanceof ApiError&&[401,403,404,410].includes(authority.status))current.current.onAccessLost();}
  }
  return {owner,view,scope,isCurrent,isScopeCurrent,open,failed,operation:collaboration.demoScreenCrop};
}
