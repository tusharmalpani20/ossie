import * as Y from 'yjs';
import type {TransactionSQL} from 'bun';
import {demoHighlightRecords} from '@ossie/shared';
import {frozenNativeFieldSignature} from './collaboration-frozen-native-fields';
type Saved={state:Uint8Array};
function signature(doc:Y.Doc,id:string,screenId:string){
 const root=doc.getMap('draft'),highlight=(root.get('overlays') as Y.Map<Y.Map<unknown>>).get(id)!;
 const screen=(root.get('screens') as Y.Map<Y.Map<unknown>>).get(screenId)!,order=screen.get('overlayOrder') as Y.Array<string>,index=order.toArray().indexOf(id);
 return JSON.stringify({
  highlight:frozenNativeFieldSignature(highlight),
  // Track this retained order Item, not unrelated sibling insertions or reorder runs.
  membership:index<0?null:Y.createRelativePositionFromTypeIndex(order,index).item,
  parent:{map:screen._item?.id,order:order._item?.id,context:['deleted','assetId','width','height','fit','crop'].map(key=>({key,value:screen.get(key),item:screen._map.get(key)?.id}))},
 });
}
/** Visible and hidden Highlight effects fence later actor inverses, including equal native roundtrips. */
export function changedDemoHighlights(previous:Saved,current:Saved){
 const a=new Y.Doc(),b=new Y.Doc();
 try{
  Y.applyUpdate(a,previous.state);Y.applyUpdate(b,current.state);
  const old=new Map(demoHighlightRecords(a).map(record=>[record.id,record]));
  return demoHighlightRecords(b).filter(next=>{const before=old.get(next.id);return !before||JSON.stringify(before.highlight)!==JSON.stringify(next.highlight)||signature(a,next.id,before.screenId)!==signature(b,next.id,next.screenId);}).map(record=>record.id);
 }finally{a.destroy();b.destroy();}
}
export async function persistDemoHighlightCausality(tx:TransactionSQL,actorId:string,contentId:string,generation:number,previous:Saved,current:Saved){
 for(const id of changedDemoHighlights(previous,current))await tx`INSERT INTO demo_highlight_watermarks(content_id,generation,highlight_id,actor_id) VALUES(${contentId},${generation},${id},${actorId}) ON CONFLICT(content_id,generation,highlight_id,actor_id) DO UPDATE SET sequence=nextval('demo_highlight_causal_sequence')`;
}
