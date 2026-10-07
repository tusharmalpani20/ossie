import { decodeDraft, validateDocumentMetadata, type ActorDraftUndo, type DocumentMetadata } from '@ossie/shared';
import * as Y from 'yjs';
import { draftActionsUnresolved, type DraftActionControllers } from './draft-actions-state';

type ItemId = {client:number; clock:number};
type Run = ItemId & {length:number; deleted:boolean};
export type DraftMetadataReview = {
  contentId:string; generation:number; roomIdentity:number; value:DocumentMetadata;
  identity:{locale:ItemId; tagsField:ItemId; tagsContainer:ItemId; runs:Run[]};
};
type Room = DraftActionControllers & {
  content:{id:string; generation:number}; doc:Y.Doc; undo:ActorDraftUndo;
  history:{busy:boolean}; provider:{unsyncedChanges:number; flushPendingUpdates:()=>void};
  nativeMetadataReady:()=>boolean; denied:boolean; stale:boolean;
};
const conflict = () => new Error('Document metadata changed. Review its current language and tags before applying.');
function copiedId(id:ItemId | undefined):ItemId {
  if (!id) throw conflict();
  return {client:id.client, clock:id.clock};
}
function snapshot(room:Room, roomIdentity:number):DraftMetadataReview {
  const draft = decodeDraft(Y.encodeStateAsUpdate(room.doc));
  if (draft.kind !== 'document') throw conflict();
  const root = room.doc.getMap('draft'), tags = root.get('tags') as Y.Array<string>;
  const runs:Run[] = [];
  // Deleted runs detect peer edit-away/back even when the saved value is equal;
  // contiguous same-client runs normalize harmless Yjs splitting.
  for (let item = tags._start; item; item = item.right) {
    const last = runs.at(-1);
    if (last && last.client === item.id.client && last.clock + last.length === item.id.clock && last.deleted === item.deleted) last.length += item.length;
    else runs.push({client:item.id.client, clock:item.id.clock, length:item.length, deleted:item.deleted});
  }
  return {contentId:room.content.id, generation:room.content.generation, roomIdentity, value:{locale:draft.locale, tags:[...draft.tags]},
    identity:{locale:copiedId(root._map.get('locale')?.id), tagsField:copiedId(root._map.get('tags')?.id), tagsContainer:copiedId(tags._item?.id), runs}};
}

/** Apply only a freshly reviewed native metadata scope, through existing actor history. */
export function createDraftMetadataActions(getRoom:()=>Room | null) {
  const rooms=new WeakMap<Room,{doc:Y.Doc;identity:number}>();let sequence=0;
  function reviewFor(room:Room) {
    let owner=rooms.get(room);
    if(!owner||owner.doc!==room.doc){owner={doc:room.doc,identity:++sequence};rooms.set(room,owner);}
    return snapshot(room,owner.identity);
  }
  return {
    getMetadata():DraftMetadataReview | null {
      const room = getRoom();
      if (!room || room.denied || room.stale) return null;
      try {return reviewFor(room);} catch {return null;}
    },
    editMetadata(review:DraftMetadataReview, value:DocumentMetadata):boolean {
      const room = getRoom();
      if (!room || room.denied || room.stale || room.history.busy || draftActionsUnresolved(room) || !room.nativeMetadataReady() || room.provider.unsyncedChanges !== 0) return false;
      if (!review) throw conflict();
      const current = reviewFor(room);
      if (review.contentId !== current.contentId || review.generation !== current.generation || review.roomIdentity !== current.roomIdentity || JSON.stringify(review.value) !== JSON.stringify(current.value) || JSON.stringify(review.identity) !== JSON.stringify(current.identity)) throw conflict();
      const next = validateDocumentMetadata(value);
      const changed=room.undo.editDocumentMetadata(current.value, next);
      if(changed)room.provider.flushPendingUpdates();
      return true;
    },
  };
}
