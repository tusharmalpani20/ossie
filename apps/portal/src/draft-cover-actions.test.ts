import {expect,test} from 'bun:test';
import * as Y from 'yjs';
import {ActorDraftUndo,buildBlankDraft,createId} from '@ossie/shared';
import {preflightDraftNativeHistory} from './draft-native-history-preflight';
import {createDraftCoverActions} from './draft-cover-actions';
const cover={assetId:createId(),altText:'Cover'};
function fixture(kind:'document'|'demo'){
 const doc=new Y.Doc();Y.applyUpdate(doc,buildBlankDraft(kind,'Guide','').state);const undo=new ActorDraftUndo(doc);let flushes=0,ready=true;
 const room={content:{id:createId(),generation:1},doc,undo,denied:false,stale:false,history:{busy:false},nativeMetadataReady:()=>ready,
  provider:{unsyncedChanges:0,flushPendingUpdates(){flushes++;}},steps:{view:{pending:false,unknown:false,conflict:false,error:''}}};
 let current:typeof room|null=room;
 return {doc,undo,room,actions:createDraftCoverActions(()=>current),setRoom(value:typeof room|null){current=value;},setReady(value:boolean){ready=value;},flushes:()=>flushes,close(){undo.destroy();doc.destroy();}};
}
for(const kind of ['document','demo'] as const){
 test(`${kind} reviewed cover Apply isolates one group and copies review values, with no-op not flushing`,()=>{
  const f=fixture(kind);try{
   const review=f.actions.getCover()!;(f.doc.getMap('draft').get('title') as Y.Text).insert(0,'Peer ');
   expect(f.actions.editCover(review,cover)).toBe(true);expect(f.flushes()).toBe(1);expect(f.undo.manager.undoStack).toHaveLength(1);expect(review.value).toBeNull();
   const saved=f.actions.getCover()!;expect(saved.value).toEqual(cover);expect(f.actions.editCover(saved,saved.value)).toBe(true);expect(f.flushes()).toBe(1);
   saved.value!.altText='later';expect(f.actions.getCover()!.value).toEqual(cover);
  }finally{f.close();}
 });
 for(const mode of ['equal','roundtrip','value'])test(`${kind} peer cover ${mode} refuses stale ownership before mutation or flush`,()=>{
  const f=fixture(kind),peer=new Y.Doc();try{
   const review=f.actions.getCover()!;Y.applyUpdate(peer,Y.encodeStateAsUpdate(f.doc));const root=peer.getMap('draft');
   if(mode==='equal')root.set('cover',null);else{root.set('cover',cover);if(mode==='roundtrip')root.set('cover',null);}
   Y.applyUpdate(f.doc,Y.encodeStateAsUpdate(peer),{});const before=Y.encodeStateAsUpdate(f.doc);
   expect(()=>f.actions.editCover(review,cover)).toThrow('changed');expect(Y.encodeStateAsUpdate(f.doc)).toEqual(before);expect(f.flushes()).toBe(0);expect(f.undo.manager.undoStack).toHaveLength(0);
   expect(f.actions.editCover(f.actions.getCover()!,cover)).toBe(true);
  }finally{peer.destroy();f.close();}
 });
 test(`${kind} cover applies only in current ready room, Content, kind and generation`,()=>{
  const f=fixture(kind);try{
   const review=f.actions.getCover()!,before=Y.encodeStateAsUpdate(f.doc);
   f.setReady(false);expect(f.actions.editCover(review,cover)).toBe(false);f.setReady(true);
   for(const [target,field] of [[f.room,'denied'],[f.room,'stale'],[f.room.history,'busy'],[f.room.steps.view,'pending'],[f.room.steps.view,'unknown']] as const){(target as any)[field]=true;expect(f.actions.editCover(review,cover)).toBe(false);(target as any)[field]=false;}
   f.room.provider.unsyncedChanges=1;expect(f.actions.editCover(review,cover)).toBe(false);f.room.provider.unsyncedChanges=0;
   f.room.content.generation++;expect(()=>f.actions.editCover(review,cover)).toThrow('changed');f.room.content.generation--;
   expect(()=>f.actions.editCover({...review,kind:kind==='demo'?'document':'demo'},cover)).toThrow('changed');
   f.room.content.id=createId();expect(()=>f.actions.editCover(review,cover)).toThrow('changed');f.room.content.id=review.contentId;
   f.setRoom({...f.room});expect(()=>f.actions.editCover(review,cover)).toThrow('changed');f.setRoom(null);expect(f.actions.getCover()).toBeNull();expect(f.actions.editCover(review,cover)).toBe(false);
   expect(Y.encodeStateAsUpdate(f.doc)).toEqual(before);expect(f.flushes()).toBe(0);
  }finally{f.close();}
 });
}

for(const kind of ['document','demo'] as const)for(const peerMode of ['different','equal','roundtrip'])test(`${kind} ${peerMode} cover inverse preflight preserves unrelated peer text but refuses peer cover supersession without consuming history`,()=>{
 const f=fixture(kind),peer=new Y.Doc();try{
  f.undo.editCover(null,cover);Y.applyUpdate(peer,Y.encodeStateAsUpdate(f.doc));
  (peer.getMap('draft').get('title') as Y.Text).insert(0,'Peer ');Y.applyUpdate(f.doc,Y.encodeStateAsUpdate(peer),{});
  const item=f.undo.manager.undoStack.at(-1)!;
  expect(preflightDraftNativeHistory(f.undo,item,'undo')).toBe(true);
  f.undo.undo();expect(f.actions.getCover()!.value).toBeNull();expect((f.doc.getMap('draft').get('title') as Y.Text).toString()).toBe('Peer Guide');
  expect(preflightDraftNativeHistory(f.undo,f.undo.manager.redoStack.at(-1)!,'redo')).toBe(true);f.undo.redo();
  Y.applyUpdate(peer,Y.encodeStateAsUpdate(f.doc));
  const root=peer.getMap('draft');if(peerMode!=='equal')root.set('cover',{assetId:createId(),altText:'Peer cover'});if(peerMode!=='different')root.set('cover',{...cover});Y.applyUpdate(f.doc,Y.encodeStateAsUpdate(peer),{});
  const before=Y.encodeStateAsUpdate(f.doc),current=f.undo.manager.undoStack.at(-1)!;
  expect(preflightDraftNativeHistory(f.undo,current,'undo')).toBe(false);expect(Y.encodeStateAsUpdate(f.doc)).toEqual(before);
  expect(f.undo.manager.undoStack.at(-1)).toBe(current);expect(f.undo.manager.redoStack).toHaveLength(0);expect(f.actions.getCover()!.value!.altText).toBe(peerMode==='different'?'Peer cover':cover.altText);
 }finally{peer.destroy();f.close();}
});
