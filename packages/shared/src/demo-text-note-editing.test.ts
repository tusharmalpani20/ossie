import {expect,test} from 'bun:test';
import * as Y from 'yjs';
import {ActorDraftUndo,buildCaptureDraft,createId,createDemoCta,createDemoTextNote,decodeDraft,editDraftLabel,getDraftLabel,materializeDraftBody} from './index';
import {getDemoTextNoteBody} from './demo-text-note-editing';
function fixture(){
 const doc=new Y.Doc({gc:false});Y.applyUpdate(doc,buildCaptureDraft('demo','Demo','',[{assetId:createId(),width:800,height:600,instruction:'Guide',altText:'Image',sourceUrl:null,click:{x:.5,y:.5}}]).state);
 const draft=decodeDraft(Y.encodeStateAsUpdate(doc));if(draft.kind!=='demo')throw Error();
 const chapter=draft.chapters[0]!,screen=chapter.screens[0]!,guideId=screen.overlays[0]!.id,ctaId=createId(),id=createId();
 createDemoCta(doc,ctaId,{title:'Continue',accessibleText:'Continue reading',rect:{x:.1,y:.2,width:.3,height:.1},destination:{type:'finish'},style:'primary'},{screenId:screen.id,previousOverlayId:guideId,nextOverlayId:null},{});
 createDemoTextNote(doc,id,{title:'Project',rect:{x:.2,y:.3,width:.4,height:.2}},{screenId:screen.id,previousOverlayId:ctaId,nextOverlayId:null},{});
 const root=doc.getMap('draft'),overlays=root.get('overlays') as Y.Map<Y.Map<unknown>>,screens=root.get('screens') as Y.Map<Y.Map<unknown>>,chapters=root.get('chapters') as Y.Map<Y.Map<unknown>>,map=overlays.get(id)!,nativeScreen=screens.get(screen.id)!,nativeChapter=chapters.get(chapter.id)!;
 return {doc,id,ctaId,guideId,root,overlays,screens,chapters,map,screen:nativeScreen,chapter:nativeChapter,screenId:screen.id,chapterId:chapter.id,path:{type:'text-note',id,field:'title'} as const};
}
test('Note labels and body retain native containers and literal Unicode, with no Guide/CTA aliases',()=>{
 const f=fixture();try{const title=f.map.get('title'),body=f.map.get('body');if(!(title instanceof Y.Text)||!(body instanceof Y.XmlFragment))throw Error('Invalid fixture');expect(getDraftLabel(f.doc,f.path)).toBe(title);expect(getDemoTextNoteBody(f.doc,f.id)).toBe(body);
  editDraftLabel(f.doc,f.path,'  Project 🐙  ',{});expect(title.toString()).toBe('  Project 🐙  ');expect(getDraftLabel(f.doc,f.path)).toBe(title);
  for(const value of ['', ' ', 'x'.repeat(1001),'\uD800'])expect(()=>editDraftLabel(f.doc,f.path,value,{})).toThrow();
  for(const id of [f.guideId,f.ctaId,createId()]){expect(()=>getDraftLabel(f.doc,{...f.path,id})).toThrow();expect(()=>getDemoTextNoteBody(f.doc,id)).toThrow();}
  expect(()=>getDraftLabel(f.doc,{type:'guide',id:f.id,field:'title'})).toThrow();expect(()=>getDraftLabel(f.doc,{type:'cta',id:f.id,field:'title'})).toThrow();
  expect(()=>getDraftLabel(f.doc,{...f.path,field:'body'} as never)).toThrow();
 }finally{f.doc.destroy();}
});
test.each(['note-hidden','screen-hidden','chapter-hidden','orphan-note','orphan-screen','orphan-chapter','duplicate-note','duplicate-screen','duplicate-chapter','foreign-screen','foreign-chapter','wrong-owner','wrong-note-id','wrong-screen-id','wrong-chapter-id'])('native Note access rejects %s membership without mutating state',kind=>{
 const f=fixture();try{
  const overlayOrder=f.screen.get('overlayOrder') as Y.Array<string>,screenOrder=f.chapter.get('screenOrder') as Y.Array<string>,chapterOrder=f.root.get('chapterOrder') as Y.Array<string>;
  if(kind==='note-hidden')f.map.set('deleted',true);else if(kind==='screen-hidden')f.screen.set('deleted',true);else if(kind==='chapter-hidden')f.chapter.set('deleted',true);
  else if(kind==='orphan-note')overlayOrder.delete(overlayOrder.toArray().indexOf(f.id),1);else if(kind==='orphan-screen')screenOrder.delete(0,1);else if(kind==='orphan-chapter')chapterOrder.delete(0,1);
  else if(kind==='duplicate-note')overlayOrder.push([f.id]);else if(kind==='duplicate-screen')screenOrder.push([f.screenId]);else if(kind==='duplicate-chapter')chapterOrder.push([f.chapterId]);
  else if(kind==='foreign-screen'){const id=createId();f.screens.set(id,new Y.Map<unknown>([['id',id],['deleted',false],['overlayOrder',new Y.Array<string>()]]));(f.screens.get(id)!.get('overlayOrder') as Y.Array<string>).push([f.id]);}
  else if(kind==='foreign-chapter'){const id=createId(),order=new Y.Array<string>();order.push([f.screenId]);f.chapters.set(id,new Y.Map<unknown>([['id',id],['deleted',false],['screenOrder',order]]));chapterOrder.push([id]);}
  else if(kind==='wrong-owner')f.map.set('screenId',createId());else if(kind==='wrong-note-id')f.map.set('id',createId());else if(kind==='wrong-screen-id')f.screen.set('id',createId());else f.chapter.set('id',createId());
  const before=Y.encodeStateAsUpdate(f.doc);expect(()=>getDraftLabel(f.doc,f.path)).toThrow();expect(()=>getDemoTextNoteBody(f.doc,f.id)).toThrow();expect(Y.encodeStateAsUpdate(f.doc)).toEqual(before);
 }finally{f.doc.destroy();}
});
test('Note access rejects XML title and element body containers',()=>{
 const f=fixture();try{f.map.set('title',new Y.XmlText('Project'));expect(()=>getDraftLabel(f.doc,f.path)).toThrow();f.map.set('title',new Y.Text('Project'));f.map.set('body',new Y.XmlElement('paragraph'));expect(()=>getDemoTextNoteBody(f.doc,f.id)).toThrow();}finally{f.doc.destroy();}
});
test('Note title scalar limit accepts 1000 octopuses and actor Undo preserves complete surrogate pairs',()=>{
 const f=fixture(),actor=new ActorDraftUndo(f.doc);try{
  const title=getDraftLabel(f.doc,f.path),thousand='🐙'.repeat(1000);
  expect(actor.edit(f.path,thousand)).toBe(true);expect(title.toString()).toBe(thousand);actor.stopCapturing();
  expect(()=>actor.edit(f.path,'🐙'.repeat(1001))).toThrow();expect(title.toString()).toBe(thousand);
  // These emoji share a high surrogate; the minimal edit must retain the complete pair.
  const changed=thousand.slice(0,998)+'🐚'+thousand.slice(1000);expect(actor.edit(f.path,changed)).toBe(true);expect(title.toString()).toBe(changed);
  actor.undo();expect(title.toString()).toBe(thousand);actor.redo();expect(title.toString()).toBe(changed);actor.undo();actor.undo();expect(title.toString()).toBe('Project');
  actor.redo();expect(title.toString()).toBe(thousand);expect(getDraftLabel(f.doc,f.path)).toBe(title);
 }finally{actor.destroy();f.doc.destroy();}
});
test('corrective title Undo and native rich body binding work despite temporarily invalid visible text',()=>{
 const f=fixture(),actor=new ActorDraftUndo(f.doc);try{const title=f.map.get('title') as Y.Text,body=getDemoTextNoteBody(f.doc,f.id),paragraph=body.get(0) as Y.XmlElement;
  f.doc.transact(()=>title.delete(0,title.length),actor.origin);expect(()=>decodeDraft(Y.encodeStateAsUpdate(f.doc))).toThrow();expect(getDraftLabel(f.doc,f.path)).toBe(title);expect(getDemoTextNoteBody(f.doc,f.id)).toBe(body);actor.undo();expect(title.toString()).toBe('Project');
  f.doc.transact(()=>paragraph.setAttribute('invalid','raw'),actor.origin);expect(()=>decodeDraft(Y.encodeStateAsUpdate(f.doc))).toThrow();expect(getDemoTextNoteBody(f.doc,f.id)).toBe(body);actor.undo();expect(materializeDraftBody(body)).toEqual({type:'doc',content:[{type:'markdown',text:''}]});
 }finally{actor.destroy();f.doc.destroy();}
});
test('actor title and XML Undo retain peer prose and marks in the same original native containers',()=>{
 const f=fixture(),peer=new Y.Doc(),actor=new ActorDraftUndo(f.doc);try{
  const body=getDemoTextNoteBody(f.doc,f.id),paragraph=new Y.XmlElement('paragraph'),text=new Y.XmlText();
  // This case specifically protects historical rich-body marks and ownership.
  f.doc.transact(()=>{body.delete(0,body.length);body.insert(0,[paragraph]);},{});
  text.insert(0,'Read project.',{bold:{}});paragraph.insert(0,[text]);Y.applyUpdate(peer,Y.encodeStateAsUpdate(f.doc));
  const peerBody=getDemoTextNoteBody(peer,f.id),peerText=(peerBody.get(0) as Y.XmlElement).get(0) as Y.XmlText,title=getDraftLabel(f.doc,f.path);
  actor.edit(f.path,'My Project');editDraftLabel(peer,f.path,'Project today',{});Y.applyUpdate(f.doc,Y.encodeStateAsUpdate(peer),{});actor.undo();expect(title.toString()).toBe('Project today');actor.redo();expect(title.toString()).toBe('My Project today');
  actor.stopCapturing();f.doc.transact(()=>text.insert(0,'Own ',{bold:{}}),actor.origin);peer.transact(()=>peerText.insert(peerText.length,' Peer',{italic:{}}),{});Y.applyUpdate(f.doc,Y.encodeStateAsUpdate(peer),{});
  actor.undo();expect(materializeDraftBody(body)).toEqual({type:'doc',content:[{type:'paragraph',content:[{type:'text',text:'Read project.',marks:[{type:'bold'}]},{type:'text',text:' Peer',marks:[{type:'italic'}]}]}]});
  actor.redo();expect(materializeDraftBody(body)).toEqual({type:'doc',content:[{type:'paragraph',content:[{type:'text',text:'Own Read project.',marks:[{type:'bold'}]},{type:'text',text:' Peer',marks:[{type:'italic'}]}]}]});
  expect(getDemoTextNoteBody(f.doc,f.id)).toBe(body);expect(body.get(0)).toBe(paragraph);expect(paragraph.get(0)).toBe(text);expect(getDraftLabel(f.doc,f.path)).toBe(title);
 }finally{actor.destroy();peer.destroy();f.doc.destroy();}
});
