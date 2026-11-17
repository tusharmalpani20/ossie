import { IconButton } from "@ossie/ui/components/icon-button";
import { RefreshCw as CaptureRefreshCwIcon } from "lucide-react";
import {useEffect,useRef,useState} from 'react';
import {Check} from 'lucide-react';
import type {CaptureGapNeighbor,CaptureFinishDestinationReview} from '@ossie/shared';
import type {CaptureSnapshot} from './capture-ui-types';
import type {ConnectionState} from './extension-types';
import {CaptureFinishReviewClient,type CaptureFinishReviewView} from './capture-finish-review-client';
function neighborLabel(neighbor:CaptureGapNeighbor){
 if(neighbor.type==='screen'&&neighbor.title!==null)return `Screen ${neighbor.ordinal} · ${neighbor.title}`;
 if(neighbor.title!==null)return neighbor.title;
 if(neighbor.type==='step')return `Step ${neighbor.ordinal}`;
 if(neighbor.type==='screen')return `Screen ${neighbor.ordinal}`;
 return {header:'Header',text:'Text',tip:'Tip',alert:'Alert',divider:'Divider',gif:'GIF'}[neighbor.type];
}
const unavailable:CaptureFinishReviewView={status:'unavailable',review:null,error:''};
export function CaptureFinishDestination({connection,capture,disabled,onAccessLost,onChecked}: {
 connection:ConnectionState|null;capture:CaptureSnapshot;disabled:boolean;onAccessLost:()=>void;onChecked:(review:CaptureFinishDestinationReview|null)=>void;
}){
 const key=JSON.stringify([connection,capture]);
 const [bound,setBound]=useState<{key:string;client:CaptureFinishReviewClient}|null>(null);
 const [,redraw]=useState(0);
 const callback=useRef(onAccessLost);callback.current=onAccessLost;
 const checked=useRef(onChecked);checked.current=onChecked;
 const currentKey=useRef(key);currentKey.current=key;
 useEffect(()=>{
  checked.current(null);
  if(!connection)return;
  let retired=false;
  const client=new CaptureFinishReviewClient(connection,capture,()=>{if(!retired&&currentKey.current===key){const view=client.view;checked.current(view.status==='ready'?view.review:null);redraw(value=>value+1);}},()=>callback.current());
  setBound({key,client});void client.check();
  const expires=Date.parse(connection.sessionExpiresAt??'');
  let timer:number;
  function expire(){const remaining=expires-Date.now();if(remaining<=0){checked.current(null);redraw(value=>value+1);}else timer=window.setTimeout(expire,Math.min(2147483647,remaining+1));}
  if(Number.isFinite(expires))expire();
  return()=>{retired=true;window.clearTimeout(timer);checked.current(null);client.dispose();};
  // A new render must withhold previous context before effects run; value identity
  // avoids restarting checks on the parent's unchanged polling snapshots.
 },[key]);
 const view=bound?.key===key?bound.client.view:unavailable;
 const review=view.review?.review,kind=capture.scope.kind;
 const loading=view.status==='loading'||(!bound&&!!connection);
 const heading=review?'Current destination':'Check the original destination';
 function check(){if(!disabled&&currentKey.current===key&&bound?.key===key)void bound.client.check();}
 return <section className="capture-finish-destination" aria-labelledby="capture-finish-destination-heading" aria-busy={loading}>
  <h3 id="capture-finish-destination-heading">{heading}</h3>
  {review?<>
   <h4 className="capture-destination-title">{review.content.title}</h4>
   <dl>
    <div><dt>{kind==='document'?'Section':'Chapter'}</dt><dd>{review.gap.parent.title}</dd></div>
    <div><dt>Fixed insertion gap</dt><dd>
     {review.gap.previous&&<span>After “{neighborLabel(review.gap.previous)}”</span>}
     {review.gap.next&&<span>Before “{neighborLabel(review.gap.next)}”</span>}
     {!review.gap.previous&&!review.gap.next&&<span>At the start of this empty {kind==='document'?'Section':'Chapter'}</span>}
     {!review.gap.previous&&review.gap.next&&<span>At the start of this {kind==='document'?'Section':'Chapter'}</span>}
     {review.gap.previous&&!review.gap.next&&<span>At the end of this {kind==='document'?'Section':'Chapter'}</span>}
    </dd></div>
   </dl>
   <p className="capture-destination-checked" role="status"><Check aria-hidden="true"/>Current destination checked</p>
   <p>The selected {kind==='document'?'Section':'Chapter'} and gap are available.</p>
  </>:loading?<p role="status">Checking the original destination…</p>:<p role={view.error?'alert':'status'}>
   {view.error||'Check capture recovery at the original instance before reviewing its destination.'}
  </p>}
  <IconButton variant="neutral" disabled={disabled||loading||view.status==='unavailable'} onClick={check} label={review?'Check destination again':view.status==='error'?'Retry destination check':'Check destination again'}><CaptureRefreshCwIcon aria-hidden="true" /></IconButton>
 </section>;
}
