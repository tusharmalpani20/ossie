import {expect,test} from 'bun:test';
import * as Y from 'yjs';
import {ActorDraftUndo,buildBlankDraft,createId,initialDemoCard,createDemoCardNative,createDemoCardScreen,demoScreenRecords,demoChapterRecords,decodeDraft,type DemoCardInput} from '@ossie/shared';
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
for(const mode of ['kind-equal','kind-roundtrip','cta-rect-equal','cta-rect-roundtrip','cta-order-reinsert'] as const)test(`card ${mode} is a native causal effect and raw write is denied`,()=>{
 const f=fixture();try{const before=f.state();
  if(mode.startsWith('kind')){if(mode==='kind-roundtrip')f.screen.set('cardKind','finish');f.screen.set('cardKind','welcome');}
  if(mode.startsWith('cta-rect')){const rect=f.action.get('rect') as Y.Map<unknown>;if(mode==='cta-rect-roundtrip')rect.set('width',.5);rect.set('width',1);}
  if(mode==='cta-order-reinsert'){const order=f.screen.get('overlayOrder') as Y.Array<string>;order.delete(0,1);order.push([f.card.overlays[0].id]);}
  const after=f.state();expect(after.screens[0]!.screen).toEqual(before.screens[0]!.screen);expect(()=>assertRawDemoRecords(before,after)).toThrow();expect(changedDemoScreens(before,after)).toEqual([f.card.id]);
 }finally{f.doc.destroy();}
});
test.each(['prose','marks','body-roundtrip','format-roundtrip','paragraph'] as const)('live card safe %s edits retain its native body ownership',mode=>{
 const f=fixture();try{const before=f.state(),boundary=JSON.stringify(nativeDemoBoundary(f.doc)),body=f.screen.get('body') as Y.XmlFragment,paragraph=body.get(0) as Y.XmlElement,text=paragraph.get(0) as Y.XmlText;
 if(mode==='prose')text.insert(0,'Reviewed ');
 if(mode==='marks')text.format(0,4,{bold:{}});
 if(mode==='body-roundtrip'){text.insert(0,'Peer ');text.delete(0,5);}
 if(mode==='format-roundtrip'){text.format(0,4,{bold:{}});text.format(0,4,{bold:null});}
 if(mode==='paragraph'){const next=new Y.XmlElement('paragraph'),prose=new Y.XmlText();prose.insert(0,'A safe second paragraph.');next.insert(0,[prose]);body.insert(1,[next]);}
 const after=f.state();expect(()=>assertRawDemoRecords(before,after)).not.toThrow();expect(JSON.stringify(nativeDemoBoundary(f.doc))).toBe(boundary);expect(changedDemoScreens(before,after)).toEqual([f.card.id]);expect(f.screen.get('body')).toBe(body);
 }finally{f.doc.destroy();}
});
test('card body replacement and raw card insertion stay forbidden',()=>{
 const f=fixture();try{const before=f.state();f.screen.set('body',(f.screen.get('body') as Y.XmlFragment).clone());expect(()=>assertRawDemoRecords(before,f.state())).toThrow();
  const extra=initialDemoCard(createId(),createId(),{cardKind:'finish',title:'Extra',body:{type:'doc',content:[{type:'paragraph',content:[]}]},action:{title:'Finish',accessibleText:'Finish',style:'primary',destination:{type:'finish'}}}),native=createDemoCardNative(extra);
  (f.root.get('screens') as Y.Map<unknown>).set(extra.id,native.screen);(f.root.get('overlays') as Y.Map<unknown>).set(extra.overlays[0].id,native.action);(f.chapter.get('screenOrder') as Y.Array<string>).push([extra.id]);expect(()=>assertRawDemoRecords(before,f.state())).toThrow();
 }finally{f.doc.destroy();}
});
test.each(['root-delete-replace','root-away-back','lifecycle-equal'] as const)('card %s ownership cannot hide behind canonical equality',mode=>{
 const f=fixture();try{const before=f.state(),boundary=JSON.stringify(nativeDemoBoundary(f.doc)),body=f.screen.get('body') as Y.XmlFragment,copy=body.clone();
 if(mode==='root-delete-replace'){f.screen.delete('body');f.screen.set('body',copy);}
 if(mode==='root-away-back'){f.screen.set('body','temporary');f.screen.set('body',copy);}
 if(mode==='lifecycle-equal')f.screen.set('deleted',false);
 const after=f.state();expect(after.screens[0]!.screen).toEqual(before.screens[0]!.screen);expect(()=>assertRawDemoRecords(before,after)).toThrow();expect(JSON.stringify(nativeDemoBoundary(f.doc))).not.toBe(boundary);
 }finally{f.doc.destroy();}
});
test.each(['unsafe-link','attribute','empty','characters'] as const)('unsafe card %s never reaches native admission',mode=>{
 const f=fixture();try{const body=f.screen.get('body') as Y.XmlFragment,paragraph=body.get(0) as Y.XmlElement,text=paragraph.get(0) as Y.XmlText;
 if(mode==='unsafe-link')text.format(0,4,{link:{href:'javascript:alert(1)'}});
 if(mode==='attribute')paragraph.setAttribute('onclick','unsafe');
 if(mode==='empty')body.delete(0,body.length);
 if(mode==='characters')text.insert(0,'x'.repeat(100_000));
 expect(()=>f.state()).toThrow();expect(()=>nativeDemoBoundary(f.doc)).toThrow();
 }finally{f.doc.destroy();}
});
test('live card body actor Undo and Redo retain a peer edit and original body root',()=>{
 const f=fixture(),actor=new ActorDraftUndo(f.doc),peer=new Y.Doc({gc:false});try{
 const body=f.screen.get('body') as Y.XmlFragment,text=(body.get(0) as Y.XmlElement).get(0) as Y.XmlText;
 f.doc.transact(()=>text.insert(0,'Actor '),actor.origin);actor.stopCapturing();Y.applyUpdate(peer,Y.encodeStateAsUpdate(f.doc));
 const peerScreen=(peer.getMap('draft').get('screens') as Y.Map<Y.Map<unknown>>).get(f.card.id)!,peerText=((peerScreen.get('body') as Y.XmlFragment).get(0) as Y.XmlElement).get(0) as Y.XmlText;
 peerText.insert(peerText.length,' Peer');Y.applyUpdate(f.doc,Y.encodeStateAsUpdate(peer),{});
 const before=f.state();expect(preflightDraftNativeHistory(actor,actor.manager.undoStack.at(-1)!,'undo')).toBe(true);actor.undo();expect(text.toString()).toBe('Card body Peer');expect(f.screen.get('body')).toBe(body);expect(()=>assertRawDemoRecords(before,f.state())).not.toThrow();
 const undo=f.state();expect(preflightDraftNativeHistory(actor,actor.manager.redoStack.at(-1)!,'redo')).toBe(true);actor.redo();expect(text.toString()).toBe('Actor Card body Peer');expect(f.screen.get('body')).toBe(body);expect(()=>assertRawDemoRecords(undo,f.state())).not.toThrow();
 }finally{actor.destroy();peer.destroy();f.doc.destroy();}
});
test('safe individual card bodies cannot exceed the whole retained Draft budget',()=>{
 const f=fixture();try{
 const input:DemoCardInput={cardKind:'finish',title:'Finished',body:{type:'doc',content:[{type:'paragraph',content:[{type:'text',text:'x'.repeat(100_000)}]}]},action:{title:'Finish',accessibleText:'Finish',style:'primary',destination:{type:'finish'}}};
 for(let i=0;i<9;i++)createDemoCardScreen(f.doc,createId(),createId(),input,{chapterId:f.chapter.get('id') as string,previousScreenId:null,nextScreenId:(f.chapter.get('screenOrder') as Y.Array<string>).get(0)!},{});
 expect(()=>f.state()).not.toThrow();
 const text=((f.screen.get('body') as Y.XmlFragment).get(0) as Y.XmlElement).get(0) as Y.XmlText;text.delete(0,text.length);text.insert(0,'😀'.repeat(50_000));
 // Each body has at most 100,000 UTF-16 units; UTF-8 aggregate bytes still overflow.
 expect(text.length).toBe(100_000);expect(()=>f.state()).toThrow();expect(()=>decodeDraft(Y.encodeStateAsUpdate(f.doc))).toThrow();
 }finally{f.doc.destroy();}
});
test('independently hidden card body remains frozen through native Undo',()=>{
 const f=fixture(),actor=new ActorDraftUndo(f.doc);try{
 const order=f.chapter.get('screenOrder') as Y.Array<string>;order.delete(0,1);f.screen.set('deleted',true);
 const before=f.state(),body=f.screen.get('body') as Y.XmlFragment,text=(body.get(0) as Y.XmlElement).get(0) as Y.XmlText;
 f.doc.transact(()=>{text.insert(0,'Temporary ');text.delete(0,10);},actor.origin);actor.stopCapturing();
 expect(()=>assertRawDemoRecords(before,f.state())).toThrow();const item=actor.manager.undoStack.at(-1)!,bytes=Y.encodeStateAsUpdate(f.doc);expect(preflightDraftNativeHistory(actor,item,'undo')).toBe(false);expect(actor.manager.undoStack.at(-1)).toBe(item);expect(Y.encodeStateAsUpdate(f.doc)).toEqual(bytes);
 }finally{actor.destroy();f.doc.destroy();}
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
