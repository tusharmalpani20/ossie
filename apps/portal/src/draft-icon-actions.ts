import * as Y from 'yjs';
import {decodeDraft,validateDocumentIcon,type ActorDraftUndo} from '@ossie/shared';
import {draftActionsUnresolved,type DraftActionControllers} from './draft-actions-state';
export type DraftIconReview={contentId:string;kind:'document';generation:number;roomIdentity:number;
 value:string|null;identity:{client:number;clock:number}};
type Room=DraftActionControllers & {
 content:{id:string;generation:number};doc:Y.Doc;undo:ActorDraftUndo;history:{busy:boolean};
 provider:{unsyncedChanges:number;flushPendingUpdates:()=>void};nativeMetadataReady:()=>boolean;denied:boolean;stale:boolean;
};
const conflict=()=>new Error('The Document icon changed. Review its current emoji before applying.');
/** Keep this facade across renders so room and native winning-Item fences persist. */
export function createDraftIconActions(getRoom:()=>Room|null){
 const rooms=new WeakMap<Room,{doc:Y.Doc;identity:number}>();let sequence=0;
 function snapshot(room:Room):DraftIconReview{
  const draft=decodeDraft(Y.encodeStateAsUpdate(room.doc)),item=room.doc.getMap('draft')._map.get('icon');
  if(draft.kind!=='document'||!item)throw conflict();
  let owner=rooms.get(room);if(!owner||owner.doc!==room.doc){owner={doc:room.doc,identity:++sequence};rooms.set(room,owner);}
  return {contentId:room.content.id,kind:'document',generation:room.content.generation,roomIdentity:owner.identity,
   value:validateDocumentIcon(draft.icon),identity:{client:item.id.client,clock:item.id.clock}};
 }
 return {
  getIcon():DraftIconReview|null{const room=getRoom();if(!room||room.denied||room.stale)return null;try{return snapshot(room);}catch{return null;}},
  editIcon(review:DraftIconReview,value:string|null):boolean{
   const room=getRoom();
   if(!room||room.denied||room.stale||room.history.busy||draftActionsUnresolved(room)||!room.nativeMetadataReady()||room.provider.unsyncedChanges!==0)return false;
   if(!review)throw conflict();const current=snapshot(room);
   if(review.contentId!==current.contentId||review.kind!==current.kind||review.generation!==current.generation||review.roomIdentity!==current.roomIdentity||
    review.value!==current.value||review.identity?.client!==current.identity.client||review.identity?.clock!==current.identity.clock)throw conflict();
   const next=validateDocumentIcon(value),changed=room.undo.editIcon(current.value,next);
   if(changed)room.provider.flushPendingUpdates();return true;
  },
 };
}
