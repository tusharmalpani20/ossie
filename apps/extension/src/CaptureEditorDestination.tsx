import {useEffect,useRef,useState} from 'react';
import type {CaptureDestination} from '@ossie/shared';
import {IconButton} from '@ossie/ui/components/icon-button';
import {Check, RefreshCw, X} from 'lucide-react';
import {CaptureEditorReviewClient} from './capture-editor-review';
import type {ConnectionState} from './extension-types';

/** The selected editor position survives popup closure as a proposal, never checked authority. */
export function CaptureEditorDestination({connection,disabled,onChecked,onAuthorityLost,kind='document'}:{kind?:'document'|'demo';connection:ConnectionState;disabled:boolean;
 onChecked(destination:Extract<CaptureDestination,{type:'existing'}>|null):void;onAuthorityLost():void}){
 const key=JSON.stringify({connection,kind}),keyNow=useRef(key);keyNow.current=key;
 const callback=useRef(onChecked);callback.current=onChecked;
 const lost=useRef(onAuthorityLost);lost.current=onAuthorityLost;
 const disabledNow=useRef(disabled);disabledNow.current=disabled;
 const [owner,setOwner]=useState<{key:string;client:CaptureEditorReviewClient}|null>(null);
 const [,redraw]=useState(0);
 useEffect(()=>{
  let active=true;
  const client=new CaptureEditorReviewClient(connection,()=>{
   if(!active||keyNow.current!==key)return;
   const checked=client.view.checked;
   callback.current(disabledNow.current||checked?.hint.destination.kind!==kind?null:checked.hint.destination);redraw(value=>value+1);
  },undefined,undefined,()=>{if(active&&keyNow.current===key)lost.current();},kind);
  setOwner({key,client});callback.current(null);
  if(!disabled)void client.read('captureEditorReview');
  return()=>{active=false;client.dispose();};
 },[key,disabled]);
 const client=owner?.key===key?owner.client:null,view=client?.view,checked=view?.checked?.hint.destination.kind===kind?view.checked:null;
 const busy=disabled||!client||!!view?.loading;
 return <div className="capture-destination-chooser">
  <p>Check the position chosen in Ossie before recording.</p>
  {view?.loading?<p role="status">Checking the editor position…</p>:checked?<div className="capture-scope" role="status">
   <h3>{checked.review.content.title}</h3>
   <p>{kind === 'demo' ? 'Chapter' : 'Section'}: {checked.review.gap.parent.title}</p>
   <p>{checked.review.gap.previous?`After ${checked.review.gap.previous.title??checked.review.gap.previous.type}`:'At the start'} · {checked.review.gap.next?`Before ${checked.review.gap.next.title??checked.review.gap.next.type}`:'At the end'}</p>
   <p>Position checked. Open Ossie from the recording tab to start.</p>
  </div>:!view?.error?<p>No editor position is prepared. In the {kind === 'demo' ? 'Demo' : 'Document'}, choose Capture at the required position, then check that editor tab here.</p>:null}
  {view?.error&&<p role="alert" className="field-error">{view.error}</p>}
  <div className="capture-destination-search-actions">
   <IconButton label="Check editor position" variant="neutral" disabled={busy} onClick={()=>void client?.read('captureEditorPrepare')}><Check aria-hidden="true" /></IconButton>
   {checked&&<IconButton label="Review saved position" variant="neutral" disabled={busy} onClick={()=>void client?.read('captureEditorReview')}><RefreshCw aria-hidden="true" /></IconButton>}
   {checked&&<IconButton label="Clear position" variant="neutral" disabled={busy} onClick={()=>void client?.read('captureEditorClear')}><X aria-hidden="true" /></IconButton>}
  </div>
 </div>;
}
