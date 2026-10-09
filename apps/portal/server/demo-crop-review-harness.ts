import { join } from 'node:path';

/** Controlled host only: no shipped App Crop entry or Save operation is mounted. */
export function demoCropReviewHarness(repo: string) {
  return `import React from '${join(repo,'apps/portal/node_modules/react/index.js')}';
import {createRoot} from '${join(repo,'apps/portal/node_modules/react-dom/client.js')}';
import {Button} from '${join(repo,'packages/ui/src/components/ui/button.tsx')}';
import {DemoCropDialog} from '${join(repo,'apps/portal/src/DemoCropDialog.tsx')}';
import {useDraftCollaboration} from '${join(repo,'apps/portal/src/useDraftCollaboration.ts')}';
const bootstrap=await(await fetch('/bootstrap')).json();
function Review({receipt,outcome}){
 const collaboration=useDraftCollaboration(receipt,()=>outcome({type:'denied'}),bootstrap.actorId);
 const [review,setReview]=React.useState(null),[pending,setPending]=React.useState(false),[epoch,setEpoch]=React.useState(0);
 const alive=React.useRef(true);React.useEffect(()=>()=>{alive.current=false},[]);
 async function prepare(){setPending(true);try{
  const result=await collaboration.reviewDemoScreenCrop(bootstrap.screenId);
  // Observe the production promise before any test-host lifetime guard.
  outcome({type:'resolved',screen:result.screen,revision:result.revision});
  if(alive.current){setReview(result);setEpoch(value=>value+1)}
 }catch(error){outcome({type:'rejected',message:error instanceof Error?error.message:'Unknown review failure'})}
 finally{if(alive.current)setPending(false)}}
 // Render the synced view, as the production editor does; review owns fresh native reads.
 const current=collaboration.draft,screen=current?.kind==='demo'?current.chapters.flatMap(chapter=>chapter.screens).find(screen=>screen.id===bootstrap.screenId):null;
 return React.createElement(React.Fragment,null,
  React.createElement('p',{role:'status'},collaboration.sourceReady?'Current room ready':'Checking current room'),
  React.createElement(Button,{disabled:!collaboration.sourceReady||pending,onClick:prepare},'Review Screen crop'),
  review&&React.createElement(DemoCropDialog,{key:epoch,screen:review.screen,currentScreen:screen,
   src:'/api/projects/'+receipt.content.projectId+'/media/'+review.screen.assetId+'/original',
   disabled:!collaboration.sourceReady,stale:!screen||JSON.stringify(screen)!==JSON.stringify(review.screen),
   onFailed:()=>{outcome({type:'image-failed'});void collaboration.prepareAnnotations().catch(error=>outcome({type:'authority-error',message:error.message}))},
   onRetry:()=>{outcome({type:'image-retry'});void collaboration.prepareAnnotations().catch(error=>outcome({type:'authority-error',message:error.message}))},
   onReviewCurrent:prepare,onClose:()=>setReview(null),onApply:candidate=>outcome({type:'unexpected-apply',candidate})}));
}
function Host(){const [receipt,setReceipt]=React.useState(bootstrap.receipt),[mounted,setMounted]=React.useState(true),[outcomes,setOutcomes]=React.useState([]),[epoch,setEpoch]=React.useState(0);
 const outcome=React.useCallback(value=>setOutcomes(old=>[...old,value]),[]);
 async function reopen(){const response=await fetch('/api/contents/'+bootstrap.receipt.content.id);if(!response.ok)throw Error('Fresh receipt unavailable');setReceipt(await response.json());setEpoch(value=>value+1);setMounted(true)}
 return React.createElement(React.Fragment,null,
  React.createElement('h1',null,'Controlled protected Crop review'),
  React.createElement('nav',{'aria-label':'Controlled host lifetime'},React.createElement(Button,{onClick:()=>setMounted(false)},'Leave controlled review'),React.createElement(Button,{onClick:reopen},'Reopen controlled review')),
  React.createElement('output',{id:'review-outcomes',hidden:true},JSON.stringify(outcomes)),
  mounted?React.createElement(Review,{key:epoch,receipt,outcome}):React.createElement('p',null,'Controlled review retired'))}
createRoot(document.getElementById('root')).render(React.createElement(Host));`;
}
