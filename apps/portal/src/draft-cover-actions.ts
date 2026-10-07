import * as Y from 'yjs';
import { decodeDraft, validateDraftCover, type ActorDraftUndo, type DraftCover } from '@ossie/shared';
import { draftActionsUnresolved, type DraftActionControllers } from './draft-actions-state';
export type DraftCoverReview={
  contentId:string;kind:'document'|'demo';generation:number;roomIdentity:number;
  value:DraftCover|null;identity:{client:number;clock:number};
};
type Room=DraftActionControllers & {
  content:{id:string;generation:number};doc:Y.Doc;undo:ActorDraftUndo;
  history:{busy:boolean};provider:{unsyncedChanges:number;flushPendingUpdates:()=>void};
  nativeMetadataReady:()=>boolean;denied:boolean;stale:boolean;
};
const conflict=()=>new Error('The cover changed. Review its current image before applying.');
/** Reviewed native cover scope only; original-media verification remains server authoritative. */
export function createDraftCoverActions(getRoom:()=>Room|null){
  const rooms=new WeakMap<Room, {doc:Y.Doc;identity:number}>();let sequence=0;
  function snapshot(room:Room):DraftCoverReview {
    const draft=decodeDraft(Y.encodeStateAsUpdate(room.doc)),item=room.doc.getMap('draft')._map.get('cover');
    if(!item)throw conflict();
    let owner=rooms.get(room);if(!owner||owner.doc!==room.doc){owner={doc:room.doc,identity:++sequence};rooms.set(room,owner);}
    return {contentId:room.content.id,kind:draft.kind,generation:room.content.generation,roomIdentity:owner.identity,
      value:validateDraftCover(draft.cover),identity:{client:item.id.client,clock:item.id.clock}};
  }
  return {
    getCover():DraftCoverReview|null {const room=getRoom();if(!room||room.denied||room.stale)return null;try{return snapshot(room);}catch{return null;}},
    editCover(review:DraftCoverReview,value:DraftCover|null):boolean {
      const room=getRoom();
      if(!room||room.denied||room.stale||room.history.busy||draftActionsUnresolved(room)||!room.nativeMetadataReady()||room.provider.unsyncedChanges!==0)return false;
      if(!review)throw conflict();const current=snapshot(room);
      if(review.contentId!==current.contentId||review.kind!==current.kind||review.generation!==current.generation||review.roomIdentity!==current.roomIdentity||
        JSON.stringify(review.value)!==JSON.stringify(current.value)||JSON.stringify(review.identity)!==JSON.stringify(current.identity))throw conflict();
      const next=validateDraftCover(value),changed=room.undo.editCover(current.value,next);
      if(changed)room.provider.flushPendingUpdates();
      return true;
    },
  };
}
