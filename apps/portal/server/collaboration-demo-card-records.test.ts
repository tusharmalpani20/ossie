import {expect,test} from 'bun:test';
import * as Y from 'yjs';
import {ActorDraftUndo,buildBlankDraft,createId,initialDemoCard,createDemoCardNative,demoScreenRecords,demoChapterRecords,decodeDraft} from '@ossie/shared';
import {assertRawDemoRecords} from './collaboration-demo-records';
import {changedDemoScreens} from './collaboration-demo-screen-causality';
import {nativeDemoBoundary} from '../src/draft-demo-native-boundary';
import {preflightDraftNativeHistory} from '../src/draft-native-history-preflight';
function fixture(){
 const doc=new Y.Doc({gc:false});Y.applyUpdate(doc,buildBlankDraft('demo','Tour','').state);const root=doc.getMap('draft'),chapter=[...(root.get('chapters') as Y.Map<Y.Map<unknown>>).values()][0]!;
 const card=initialDemoCard(createId(),createId(),{cardKind:'welcome',title:'Card',body:{type:'doc',content:[{type:'paragraph',content:[{type:'text',text:'Card body'}]}]},action:{title:'Finish',accessibleText:'Finish tour',style:'primary',destination:{type:'finish'}}}),native=createDemoCardNative(card);
 (root.get('screens') as Y.Map<unknown>).set(card.id,native.screen);(root.get('overlays') as Y.Map<unknown>).set(card.overlays[0].id,native.action);(chapter.get('screenOrder') as Y.Array<string>).push([card.id]);
 const state=()=>({state:Y.encodeStateAsUpdate(doc),screens:demoScreenRecords(doc),chapters:demoChapterRecords(doc)});
 return {doc,root,chapter,card,...native,state};
}
test('unchanged valid native cards pass raw ownership and native history boundaries',()=>{
 const f=fixture();try{const before=f.state();expect(()=>assertRawDemoRecords(before,before)).not.toThrow();expect(changedDemoScreens(before,before)).toEqual([]);expect(()=>nativeDemoBoundary(f.doc)).not.toThrow();}finally{f.doc.destroy();}
});
for(const mode of ['kind-equal','kind-roundtrip','body-roundtrip','body-format-roundtrip','cta-rect-equal','cta-rect-roundtrip','cta-order-reinsert'] as const)test(`card ${mode} is a native causal effect and raw write is denied`,()=>{
 const f=fixture();try{const before=f.state();
  if(mode.startsWith('kind')){if(mode==='kind-roundtrip')f.screen.set('cardKind','finish');f.screen.set('cardKind','welcome');}
  const text=((f.screen.get('body') as Y.XmlFragment).get(0) as Y.XmlElement).get(0) as Y.XmlText;
  if(mode==='body-roundtrip'){text.insert(0,'Peer ');text.delete(0,5);}
  if(mode==='body-format-roundtrip'){text.format(0,4,{bold:{}});text.format(0,4,{bold:null});}
  if(mode.startsWith('cta-rect')){const rect=f.action.get('rect') as Y.Map<unknown>;if(mode==='cta-rect-roundtrip')rect.set('width',.5);rect.set('width',1);}
  if(mode==='cta-order-reinsert'){const order=f.screen.get('overlayOrder') as Y.Array<string>;order.delete(0,1);order.push([f.card.overlays[0].id]);}
  const after=f.state();expect(after.screens[0]!.screen).toEqual(before.screens[0]!.screen);expect(()=>assertRawDemoRecords(before,after)).toThrow();expect(changedDemoScreens(before,after)).toEqual([f.card.id]);
 }finally{f.doc.destroy();}
});
test('card body replacement and raw card insertion stay forbidden',()=>{
 const f=fixture();try{const before=f.state();f.screen.set('body',(f.screen.get('body') as Y.XmlFragment).clone());expect(()=>assertRawDemoRecords(before,f.state())).toThrow();
  const extra=initialDemoCard(createId(),createId(),{cardKind:'finish',title:'Extra',body:{type:'doc',content:[{type:'paragraph',content:[]}]},action:{title:'Finish',accessibleText:'Finish',style:'primary',destination:{type:'finish'}}}),native=createDemoCardNative(extra);
  (f.root.get('screens') as Y.Map<unknown>).set(extra.id,native.screen);(f.root.get('overlays') as Y.Map<unknown>).set(extra.overlays[0].id,native.action);(f.chapter.get('screenOrder') as Y.Array<string>).push([extra.id]);expect(()=>assertRawDemoRecords(before,f.state())).toThrow();
 }finally{f.doc.destroy();}
});
test('hidden Chapter card descendants freeze complete body and CTA ownership',()=>{
 const f=fixture();try{f.chapter.set('deleted',true);f.screen.set('deleted',true);const chapterId=createId(),chapter=new Y.Map<unknown>([['id',chapterId],['title',new Y.Text('Visible')],['screenOrder',new Y.Array<string>()],['deleted',false]]);
  (f.root.get('chapters') as Y.Map<unknown>).set(chapterId,chapter);const order=f.root.get('chapterOrder') as Y.Array<string>;order.delete(0,1);order.push([chapterId]);const before=f.state(),boundary=JSON.stringify(nativeDemoBoundary(f.doc));
  const text=((f.screen.get('body') as Y.XmlFragment).get(0) as Y.XmlElement).get(0) as Y.XmlText;text.insert(0,'Peer ');text.delete(0,5);
  expect(()=>assertRawDemoRecords(before,f.state())).toThrow();expect(changedDemoScreens(before,f.state())).toEqual([f.card.id]);expect(JSON.stringify(nativeDemoBoundary(f.doc))).not.toBe(boundary);
 }finally{f.doc.destroy();}
});
test('card title Undo keeps peer body while prohibited kind inverse refuses without consuming history',()=>{
 const f=fixture(),actor=new ActorDraftUndo(f.doc),peer=new Y.Doc({gc:false});try{actor.edit({type:'screen',id:f.card.id,field:'title'},'Edited');Y.applyUpdate(peer,Y.encodeStateAsUpdate(f.doc));
  const screen=(peer.getMap('draft').get('screens') as Y.Map<Y.Map<unknown>>).get(f.card.id)!,text=((screen.get('body') as Y.XmlFragment).get(0) as Y.XmlElement).get(0) as Y.XmlText;text.insert(0,'Peer ');Y.applyUpdate(f.doc,Y.encodeStateAsUpdate(peer),{});
  expect(preflightDraftNativeHistory(actor,actor.manager.undoStack.at(-1)!,'undo')).toBe(true);actor.undo();expect(decodeDraft(Y.encodeStateAsUpdate(f.doc))).toMatchObject({chapters:[{screens:[{title:'Card',body:{content:[{content:[{text:'Peer Card body'}]}]}}]}]});
  actor.stopCapturing();f.doc.transact(()=>f.screen.set('cardKind','finish'),actor.origin);const item=actor.manager.undoStack.at(-1)!,before=Y.encodeStateAsUpdate(f.doc);
  expect(preflightDraftNativeHistory(actor,item,'undo')).toBe(false);expect(Y.encodeStateAsUpdate(f.doc)).toEqual(before);expect(actor.manager.undoStack.at(-1)).toBe(item);
 }finally{actor.destroy();peer.destroy();f.doc.destroy();}
});
