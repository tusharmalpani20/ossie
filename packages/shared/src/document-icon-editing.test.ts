import {expect,test} from 'bun:test';
import * as Y from 'yjs';
import {buildBlankDraft,decodeDraft,DRAFT_MAX_STATE_BYTES} from './draft';
import {ActorDraftUndo} from './draft-editing';
import {editDocumentIcon} from './document-icon-editing';
function fixture(kind:'document'|'demo'='document'){const doc=new Y.Doc({gc:false});Y.applyUpdate(doc,buildBlankDraft(kind,'Guide','').state);return doc;}
test('reviewed icon command makes exactly one update, with literal value and unchanged no-op',()=>{
 const doc=fixture();try{let updates=0;doc.on('update',()=>updates++);const title=doc.getMap('draft').get('title');
  expect(editDocumentIcon(doc,null,'👩🏽‍💻',{})).toBe(true);expect(decodeDraft(Y.encodeStateAsUpdate(doc))).toMatchObject({icon:'👩🏽‍💻'});expect(doc.getMap('draft').get('title')).toBe(title);expect(updates).toBe(1);
  const before=Y.encodeStateAsUpdate(doc);expect(editDocumentIcon(doc,'👩🏽‍💻','👩🏽‍💻',{})).toBe(false);expect(Y.encodeStateAsUpdate(doc)).toEqual(before);expect(updates).toBe(1);
 }finally{doc.destroy();}
});
test('invalid proposals, expected-source mismatch and Demo refuse without live updates',()=>{
 for(const kind of ['document','demo'] as const){const doc=fixture(kind);try{const before=Y.encodeStateAsUpdate(doc);let updates=0;doc.on('update',()=>updates++);
  for(const value of ['', 'word','🐙🐙','❤',' 🐙',{},undefined])expect(()=>editDocumentIcon(doc,null,value as never,{})).toThrow();
  expect(()=>editDocumentIcon(doc,'🐙',null,{})).toThrow();expect(()=>editDocumentIcon(doc,null,'🐙',null as never)).toThrow();
  if(kind==='demo')expect(()=>editDocumentIcon(doc,null,'🐙',{})).toThrow();expect(updates).toBe(0);expect(Y.encodeStateAsUpdate(doc)).toEqual(before);
 }finally{doc.destroy();}}
});
test('retained aggregate-byte overflow refuses before mutation',()=>{
 const doc=fixture();try{const title=doc.getMap('draft').get('title') as Y.Text;
  const retained='x'.repeat(DRAFT_MAX_STATE_BYTES-Y.encodeStateAsUpdate(doc).byteLength-40);title.insert(0,retained);title.delete(0,retained.length);
  const before=Y.encodeStateAsUpdate(doc);expect(before.byteLength).toBeLessThanOrEqual(DRAFT_MAX_STATE_BYTES);expect(decodeDraft(before).kind).toBe('document');
  let updates=0;doc.on('update',()=>updates++);expect(()=>editDocumentIcon(doc,null,'👩🏿‍❤️‍💋‍👨🏿',{})).toThrow();expect(updates).toBe(0);expect(Y.encodeStateAsUpdate(doc)).toEqual(before);
 }finally{doc.destroy();}
});
test('actor icon Apply and Clear isolate history, and Undo/Redo preserve peer title',()=>{
 const doc=fixture(),actor=new ActorDraftUndo(doc),peer=new Y.Doc();try{
  expect(actor.editIcon(null,'🐙')).toBe(true);expect(actor.manager.undoStack).toHaveLength(1);expect(actor.editIcon('🐙','🐙')).toBe(false);expect(actor.manager.undoStack).toHaveLength(1);
  expect(actor.editIcon('🐙',null)).toBe(true);expect(actor.manager.undoStack).toHaveLength(2);
  Y.applyUpdate(peer,Y.encodeStateAsUpdate(doc));(peer.getMap('draft').get('title') as Y.Text).insert(0,'Peer ');Y.applyUpdate(doc,Y.encodeStateAsUpdate(peer),{});
  actor.undo();expect(decodeDraft(Y.encodeStateAsUpdate(doc))).toMatchObject({icon:'🐙',title:'Peer Guide'});actor.undo();expect(decodeDraft(Y.encodeStateAsUpdate(doc))).toMatchObject({icon:null,title:'Peer Guide'});
  actor.redo();actor.redo();expect(decodeDraft(Y.encodeStateAsUpdate(doc))).toMatchObject({icon:null,title:'Peer Guide'});
 }finally{actor.destroy();peer.destroy();doc.destroy();}
});
test('icon Apply never merges with adjacent actor title transactions',()=>{
 const doc=fixture(),actor=new ActorDraftUndo(doc);try{
  const title=doc.getMap('draft').get('title') as Y.Text;
  doc.transact(()=>title.insert(0,'Before '),actor.origin);actor.editIcon(null,'🐙');doc.transact(()=>title.insert(0,'After '),actor.origin);
  expect(actor.manager.undoStack).toHaveLength(3);actor.undo();expect(decodeDraft(Y.encodeStateAsUpdate(doc))).toMatchObject({icon:'🐙',title:'Before Guide'});
  actor.undo();expect(decodeDraft(Y.encodeStateAsUpdate(doc))).toMatchObject({icon:null,title:'Before Guide'});actor.undo();expect(decodeDraft(Y.encodeStateAsUpdate(doc))).toMatchObject({icon:null,title:'Guide'});
 }finally{actor.destroy();doc.destroy();}
});
