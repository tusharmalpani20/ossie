import * as Y from 'yjs';
import type {TransactionSQL} from 'bun';
import {demoTextNoteRecords} from '@ossie/shared';
import {frozenNativeFieldSignature} from './collaboration-frozen-native-fields';
type Saved={state:Uint8Array};
function signature(doc:Y.Doc,id:string,screenId:string){
 const root=doc.getMap('draft'),note=(root.get('overlays') as Y.Map<Y.Map<unknown>>).get(id)!;
 const screen=(root.get('screens') as Y.Map<Y.Map<unknown>>).get(screenId)!,order=screen.get('overlayOrder') as Y.Array<string>,index=order.toArray().indexOf(id);
 return JSON.stringify({
  // XML text, formatting, attributes and descendant ownership can change without changing the canonical body.
  note:frozenNativeFieldSignature(note),
  // Fence this Note's own order Item while allowing unrelated sibling reorder runs.
  membership:index<0?null:Y.createRelativePositionFromTypeIndex(order,index).item,
  parent:{map:screen._item?.id,order:order._item?.id,context:['deleted','assetId','width','height','fit','crop'].map(key=>({key,value:screen.get(key),item:screen._map.get(key)?.id}))},
 });
}
/** Visible and retained hidden Note effects fence later inverses, including canonical-equal XML edits. */
export function changedDemoTextNotes(previous:Saved,current:Saved){
 const a=new Y.Doc(),b=new Y.Doc();try{
  Y.applyUpdate(a,previous.state);Y.applyUpdate(b,current.state);
  const old=new Map(demoTextNoteRecords(a).map(record=>[record.id,record]));
  return demoTextNoteRecords(b).filter(next=>{
   const before=old.get(next.id);
   return !before||JSON.stringify(before.note)!==JSON.stringify(next.note)||signature(a,next.id,before.screenId)!==signature(b,next.id,next.screenId);
  }).map(record=>record.id);
 }finally{a.destroy();b.destroy();}
}
export async function persistDemoTextNoteCausality(tx:TransactionSQL,actorId:string,contentId:string,generation:number,previous:Saved,current:Saved){
 for(const id of changedDemoTextNotes(previous,current))await tx`INSERT INTO demo_text_note_watermarks(content_id,generation,note_id,actor_id) VALUES(${contentId},${generation},${id},${actorId}) ON CONFLICT(content_id,generation,note_id,actor_id) DO UPDATE SET sequence=nextval('demo_text_note_causal_sequence')`;
}
