import {expect,test} from 'bun:test';
import * as Y from 'yjs';
import {getSchema} from '@tiptap/core';
import {EditorState} from '@tiptap/pm/state';
import type {EditorView} from '@tiptap/pm/view';
import {ySyncPlugin,ySyncPluginKey,yXmlFragmentToProseMirrorRootNode} from '@tiptap/y-tiptap';
import {ActorDraftUndo,buildBlankDraft,createDemoCardScreen,createId,getDemoBody,decodeDraft} from '@ossie/shared';
import {documentBodyExtensions} from './document-body-schema';
import {borrowedBodyUndo} from './document-body-undo';

test('the real card body binding retains its root, action and peer prose across disposal and actor Undo',()=>{
 const doc=new Y.Doc({gc:false}),peer=new Y.Doc({gc:false}),blank=buildBlankDraft('demo','Demo','');Y.applyUpdate(doc,blank.state);
 if(blank.canonical.kind!=='demo')throw Error('Expected Demo');
 const id=createId(),actionId=createId();createDemoCardScreen(doc,id,actionId,{cardKind:'finish',title:'Finished',body:{type:'doc',content:[{type:'paragraph',content:[{type:'text',text:'Original'}]}]},action:{title:'Done',accessibleText:'Finish walkthrough',style:'primary',destination:{type:'finish'}}},{chapterId:blank.canonical.chapters[0]!.id,previousScreenId:null,nextScreenId:null},{});
 const body=getDemoBody(doc,id),actor=new ActorDraftUndo(doc),schema=getSchema(documentBodyExtensions());actor.manager.addTrackedOrigin(ySyncPluginKey);
 const sync=ySyncPlugin(body),undo=borrowedBodyUndo(actor.manager);
 let state=EditorState.create({schema,doc:yXmlFragmentToProseMirrorRootNode(body,schema),plugins:[sync,undo]});
 const view={get state(){return state;},hasFocus:()=>false,dispatch(transaction:Parameters<EditorState['apply']>[0]){state=state.apply(transaction);}} as unknown as EditorView;
 const binding=ySyncPluginKey.getState(state).binding;binding.initView(view);const borrowed=undo.spec.view!(view);
 try{
  state=state.apply(state.tr.insertText('Author ',1));binding._prosemirrorChanged(state.doc);actor.stopCapturing();
  expect(actor.manager.undoStack).toHaveLength(1);expect(getDemoBody(doc,id)).toBe(body);
  Y.applyUpdate(peer,Y.encodeStateAsUpdate(doc));const peerBody=getDemoBody(peer,id),peerText=(peerBody.get(0) as Y.XmlElement).get(0) as Y.XmlText;
  peerText.format(peerText.length-8,8,{bold:{}});peerText.insert(peerText.length,' peer',{italic:{}});Y.applyUpdate(doc,Y.encodeStateAsUpdate(peer),{});
  borrowed.destroy?.();binding.destroy();
  for(const item of actor.manager.undoStack)expect(item.meta.has(binding)).toBe(false);
  actor.undo();expect(yXmlFragmentToProseMirrorRootNode(body,schema).textContent).toBe('Original peer');
  const draft=decodeDraft(Y.encodeStateAsUpdate(doc));if(draft.kind!=='demo')throw Error('Expected Demo');const card=draft.chapters[0]!.screens[0]!;if(!('cardKind' in card))throw Error('Expected card');
  expect(card.body).toMatchObject({content:[{content:[{text:'Original',marks:[{type:'bold'}]},{text:' peer',marks:[{type:'italic'}]}]}]});
  expect(card.overlays[0].id).toBe(actionId);expect(card.overlays[0].title).toBe('Done');expect(getDemoBody(doc,id)).toBe(body);
  actor.redo();expect(yXmlFragmentToProseMirrorRootNode(body,schema).textContent).toBe('Author Original peer');
 }finally{borrowed.destroy?.();binding.destroy();actor.destroy();peer.destroy();doc.destroy();}
});
