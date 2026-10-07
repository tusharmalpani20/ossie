import {expect,test} from 'bun:test';
import * as Y from 'yjs';
import {ActorDraftUndo,buildBlankDraft,createId} from '@ossie/shared';
import {preflightDraftNativeHistory} from './draft-native-history-preflight';
import {createDraftIconActions} from './draft-icon-actions';
function fixture(kind:'document'|'demo'='document'){
 const doc=new Y.Doc();Y.applyUpdate(doc,buildBlankDraft(kind,'Guide','').state);const undo=new ActorDraftUndo(doc);let flushes=0,ready=true;
 const room={content:{id:createId(),generation:1},doc,undo,denied:false,stale:false,history:{busy:false},nativeMetadataReady:()=>ready,
  provider:{unsyncedChanges:0,flushPendingUpdates(){flushes++;}},steps:{view:{pending:false,unknown:false,conflict:false,error:''}}};
 let current:typeof room|null=room;
 return {doc,undo,room,actions:createDraftIconActions(()=>current),setRoom(value:typeof room|null){current=value;},setReady(value:boolean){ready=value;},flushes:()=>flushes,close(){undo.destroy();doc.destroy();}};
}
test('reviewed icon Apply preserves peer prose, isolates history, and no-op does not flush',()=>{
 const f=fixture();try{const review=f.actions.getIcon()!;(f.doc.getMap('draft').get('title') as Y.Text).insert(0,'Peer ');
  expect(f.actions.editIcon(review,'🐙')).toBe(true);expect(f.flushes()).toBe(1);expect(f.undo.manager.undoStack).toHaveLength(1);expect(review.value).toBeNull();
  const saved=f.actions.getIcon()!;expect(saved.value).toBe('🐙');const before=Y.encodeStateAsUpdate(f.doc);expect(f.actions.editIcon(saved,'🐙')).toBe(true);expect(f.flushes()).toBe(1);expect(Y.encodeStateAsUpdate(f.doc)).toEqual(before);
  expect(()=>f.actions.editIcon(saved,'invalid')).toThrow();expect(f.flushes()).toBe(1);expect(Y.encodeStateAsUpdate(f.doc)).toEqual(before);
 }finally{f.close();}
});
for(const mode of ['equal','roundtrip','different'])test(`peer ${mode} icon write invalidates exact reviewed winning Item`,()=>{
 const f=fixture(),peer=new Y.Doc();try{const review=f.actions.getIcon()!;Y.applyUpdate(peer,Y.encodeStateAsUpdate(f.doc));const root=peer.getMap('draft');
  if(mode!=='equal')root.set('icon','📚');if(mode!=='different')root.set('icon',null);Y.applyUpdate(f.doc,Y.encodeStateAsUpdate(peer),{});
  const before=Y.encodeStateAsUpdate(f.doc);expect(()=>f.actions.editIcon(review,'🐙')).toThrow('changed');expect(Y.encodeStateAsUpdate(f.doc)).toEqual(before);expect(f.flushes()).toBe(0);expect(f.undo.manager.undoStack).toHaveLength(0);
  expect(f.actions.editIcon(f.actions.getIcon()!,'🐙')).toBe(true);
 }finally{peer.destroy();f.close();}
});
test('icon Apply fences readiness, unresolved actions, source, Content, generation, room and Document kind',()=>{
 const f=fixture();try{const review=f.actions.getIcon()!,before=Y.encodeStateAsUpdate(f.doc);
  f.setReady(false);expect(f.actions.editIcon(review,'🐙')).toBe(false);f.setReady(true);
  for(const [target,field] of [[f.room,'denied'],[f.room,'stale'],[f.room.history,'busy'],[f.room.steps.view,'pending'],[f.room.steps.view,'unknown']] as const){(target as any)[field]=true;expect(f.actions.editIcon(review,'🐙')).toBe(false);(target as any)[field]=false;}
  f.room.provider.unsyncedChanges=1;expect(f.actions.editIcon(review,'🐙')).toBe(false);f.room.provider.unsyncedChanges=0;
  for(const changed of [{...review,kind:'demo'},{...review,value:'📚'},{...review,identity:{...review.identity,clock:review.identity.clock+1}}])expect(()=>f.actions.editIcon(changed as never,'🐙')).toThrow('changed');
  f.room.content.generation++;expect(()=>f.actions.editIcon(review,'🐙')).toThrow('changed');f.room.content.generation--;
  f.room.content.id=createId();expect(()=>f.actions.editIcon(review,'🐙')).toThrow('changed');f.room.content.id=review.contentId;
  f.setRoom({...f.room});expect(()=>f.actions.editIcon(review,'🐙')).toThrow('changed');f.setRoom(null);expect(f.actions.getIcon()).toBeNull();expect(f.actions.editIcon(review,'🐙')).toBe(false);
  expect(Y.encodeStateAsUpdate(f.doc)).toEqual(before);expect(f.flushes()).toBe(0);
 }finally{f.close();}
 const demo=fixture('demo');try{expect(demo.actions.getIcon()).toBeNull();expect(()=>demo.actions.editIcon({} as never,'🐙')).toThrow('changed');expect(demo.flushes()).toBe(0);}finally{demo.close();}
});
test('same room object with replacement native document invalidates review',()=>{
 const f=fixture(),replacement=new Y.Doc();try{const review=f.actions.getIcon()!;Y.applyUpdate(replacement,Y.encodeStateAsUpdate(f.doc));f.room.doc=replacement;
  const before=Y.encodeStateAsUpdate(replacement);expect(()=>f.actions.editIcon(review,'🐙')).toThrow('changed');expect(Y.encodeStateAsUpdate(replacement)).toEqual(before);expect(f.flushes()).toBe(0);
 }finally{replacement.destroy();f.close();}
});
for(const direction of ['undo','redo'] as const)for(const mode of ['different','equal','roundtrip'])test(`${direction} preflight refuses ${mode} peer icon supersession without consuming history`,()=>{
 const f=fixture(),peer=new Y.Doc();try{
  f.undo.editIcon(null,'🐙');Y.applyUpdate(peer,Y.encodeStateAsUpdate(f.doc));(peer.getMap('draft').get('title') as Y.Text).insert(0,'Peer ');Y.applyUpdate(f.doc,Y.encodeStateAsUpdate(peer),{});
  expect(preflightDraftNativeHistory(f.undo,f.undo.manager.undoStack.at(-1)!,'undo')).toBe(true);f.undo.undo();expect(f.actions.getIcon()!.value).toBeNull();
  expect(preflightDraftNativeHistory(f.undo,f.undo.manager.redoStack.at(-1)!,'redo')).toBe(true);f.undo.redo();expect(f.actions.getIcon()!.value).toBe('🐙');expect((f.doc.getMap('draft').get('title') as Y.Text).toString()).toBe('Peer Guide');
  if(direction==='redo')f.undo.undo();Y.applyUpdate(peer,Y.encodeStateAsUpdate(f.doc));const expected=direction==='undo'?'🐙':null;
  const root=peer.getMap('draft');if(mode!=='equal')root.set('icon','📚');if(mode!=='different')root.set('icon',expected);Y.applyUpdate(f.doc,Y.encodeStateAsUpdate(peer),{});
  const stack=direction==='undo'?f.undo.manager.undoStack:f.undo.manager.redoStack,current=stack.at(-1)!,before=Y.encodeStateAsUpdate(f.doc);
  expect(preflightDraftNativeHistory(f.undo,current,direction)).toBe(false);expect(Y.encodeStateAsUpdate(f.doc)).toEqual(before);expect(stack.at(-1)).toBe(current);expect(stack).toHaveLength(1);expect(f.actions.getIcon()!.value).toBe(mode==='different'?'📚':expected);
 }finally{peer.destroy();f.close();}
});
