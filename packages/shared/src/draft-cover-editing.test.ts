import { expect,test } from 'bun:test';
import * as Y from 'yjs';
import { buildBlankDraft,decodeDraft,DRAFT_MAX_STATE_BYTES } from './draft';
import { createId } from './index';
import { ActorDraftUndo } from './draft-editing';
import { editDraftCover } from './draft-cover-editing';
const cover={assetId:createId(),altText:'आवरण <literal>'};
function fixture(kind:'document'|'demo') {const doc=new Y.Doc({gc:false});Y.applyUpdate(doc,buildBlankDraft(kind,'Guide','').state);return doc;}
for(const kind of ['document','demo'] as const){
 test(`${kind} cover Apply copies values into one isolated actor group with unchanged no-op and clear Undo/Redo`,()=>{
  const doc=fixture(kind),actor=new ActorDraftUndo(doc);
  try {
   const root=doc.getMap('draft'),title=root.get('title'),container=root.get(kind==='document'?'sections':'chapters');
   let updates=0;doc.on('update',()=>updates++);
   const proposed={...cover};expect(actor.editCover(null,proposed)).toBe(true);proposed.altText='later';
   expect(decodeDraft(Y.encodeStateAsUpdate(doc)).cover).toEqual(cover);expect(root.get('title')).toBe(title);expect(root.get(kind==='document'?'sections':'chapters')).toBe(container);
   expect(updates).toBe(1);expect(actor.manager.undoStack).toHaveLength(1);
   const before=Y.encodeStateAsUpdate(doc);expect(actor.editCover(cover,{...cover})).toBe(false);expect(Y.encodeStateAsUpdate(doc)).toEqual(before);expect(updates).toBe(1);
   expect(actor.editCover(cover,null)).toBe(true);expect(actor.manager.undoStack).toHaveLength(2);
   actor.undo();expect(decodeDraft(Y.encodeStateAsUpdate(doc)).cover).toEqual(cover);actor.undo();expect(decodeDraft(Y.encodeStateAsUpdate(doc)).cover).toBeNull();
   actor.redo();expect(decodeDraft(Y.encodeStateAsUpdate(doc)).cover).toEqual(cover);actor.redo();expect(decodeDraft(Y.encodeStateAsUpdate(doc)).cover).toBeNull();
  }finally{actor.destroy();doc.destroy();}
 });
 test(`${kind} invalid/stale covers and retained aggregate overflow refuse before any live update`,()=>{
  const doc=fixture(kind);
  try{
   let updates=0;doc.on('update',()=>updates++);
   for(const value of [{...cover,altText:' '},{...cover,assetId:'bad'},{...cover,extra:true},{...cover,decorative:false}]){
    const before=Y.encodeStateAsUpdate(doc);expect(()=>editDraftCover(doc,null,value as never,{})).toThrow();expect(Y.encodeStateAsUpdate(doc)).toEqual(before);
   }
   expect(()=>editDraftCover(doc,cover,null,{})).toThrow();expect(updates).toBe(0);
   const title=doc.getMap('draft').get('title') as Y.Text,retained='x'.repeat(DRAFT_MAX_STATE_BYTES-Y.encodeStateAsUpdate(doc).byteLength-128);
   title.insert(0,retained);title.delete(0,retained.length);const before=Y.encodeStateAsUpdate(doc),events=updates;
   expect(decodeDraft(before).cover).toBeNull();expect(()=>editDraftCover(doc,null,{...cover,altText:'a'.repeat(1000)},{})).toThrow();expect(Y.encodeStateAsUpdate(doc)).toEqual(before);expect(updates).toBe(events);
  }finally{doc.destroy();}
 });
 test(`${kind} actual cover Undo/Redo preserves later unrelated peer title work`,()=>{
  const doc=fixture(kind),peer=new Y.Doc(),actor=new ActorDraftUndo(doc);
  try{actor.editCover(null,cover);Y.applyUpdate(peer,Y.encodeStateAsUpdate(doc));(peer.getMap('draft').get('title') as Y.Text).insert(0,'Peer ');Y.applyUpdate(doc,Y.encodeStateAsUpdate(peer),{});
   actor.undo();expect(decodeDraft(Y.encodeStateAsUpdate(doc))).toMatchObject({cover:null,title:'Peer Guide'});actor.redo();expect(decodeDraft(Y.encodeStateAsUpdate(doc))).toMatchObject({cover,title:'Peer Guide'});
  }finally{actor.destroy();peer.destroy();doc.destroy();}
 });
}
