import type {ComponentProps} from 'react';
import {DraftSelectedBodyEditor} from './DraftSelectedBodyEditor';
type EditorProps=ComponentProps<typeof DraftSelectedBodyEditor>;

export function DemoCardBodyEditor({body,screenId,connected,stale,disabled=false,onBoundary,onFocus,onUndo,onRedo,onViewInteractionChange}:{
 body:EditorProps['body'];screenId:string;connected:boolean;stale:boolean;disabled?:boolean;
 onBoundary:()=>void;onFocus:(focused:boolean)=>void;onUndo:()=>void;onRedo:()=>void;
 onViewInteractionChange?:EditorProps['onViewInteractionChange'];
}){
 const blocked=stale||disabled;
 return <>
  <DraftSelectedBodyEditor body={body} blockId={screenId} accessibleLabel="Card body"
   disabled={blocked} caretsEnabled={connected&&!blocked} focusInitially={false}
   onBoundary={onBoundary} onFocus={focused=>onFocus(focused&&!blocked)}
   onViewInteractionChange={onViewInteractionChange}
   onUndo={()=>{if(!blocked)onUndo();}} onRedo={()=>{if(!blocked)onRedo();}} />
  {!connected&&!blocked&&<small role="status">Body changes stay local until reconnection.</small>}
 </>;
}
