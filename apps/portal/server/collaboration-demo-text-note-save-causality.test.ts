import {expect,test} from 'bun:test';
import * as Y from 'yjs';
import {buildBlankDraft,createId,decodeDraft,createDemoScreen,createDemoGuide,createDemoCta,createDemoHighlight,createDemoTextNote,createDemoChapter,deleteDemoChapter,restoreDeletedDemoChapter,editDraftLabel,editDraftGuidePoint,moveDemoScreen,moveDemoChapter} from '@ossie/shared';
import {changedDemoTextNoteSaves} from './collaboration-demo-text-note-save-causality';
const saved=(doc:Y.Doc)=>({state:Y.encodeStateAsUpdate(doc)});
function fixture(withNote=true){
 const doc=new Y.Doc({gc:false});Y.applyUpdate(doc,buildBlankDraft('demo','Demo','').state);
 const root=doc.getMap('draft'),chapterId=[...(root.get('chapters') as Y.Map<unknown>).keys()][0]!,screenId=createId(),guideId=createId(),ctaId=createId(),highlightId=createId(),id=createId();
 createDemoScreen(doc,screenId,{assetId:createId(),title:'Screen',altText:'Image'},640,480,{chapterId,previousScreenId:null,nextScreenId:null},{});
 createDemoGuide(doc,guideId,{title:'Guide',accessibleText:'Target',point:{x:.5,y:.5},destination:{type:'finish'}},{screenId,previousGuideId:null,nextGuideId:null},{});
 createDemoCta(doc,ctaId,{title:'CTA',accessibleText:'Finish',rect:{x:.2,y:.2,width:.3,height:.2},destination:{type:'finish'},style:'neutral'},{screenId,previousOverlayId:guideId,nextOverlayId:null},{});
 createDemoHighlight(doc,highlightId,{title:'Target',tooltip:'Plain text',rect:{x:.1,y:.1,width:.2,height:.2},style:'outline',intensity:'medium',color:'primary'},{screenId,previousOverlayId:ctaId,nextOverlayId:null},{});
 const placement={screenId,previousOverlayId:highlightId,nextOverlayId:null},add=()=>createDemoTextNote(doc,id,{title:'Project explanation',rect:{x:.2,y:.3,width:.4,height:.2}},placement,{});
 if(withNote)add();
 const overlays=root.get('overlays') as Y.Map<Y.Map<unknown>>,screen=(root.get('screens') as Y.Map<Y.Map<unknown>>).get(screenId)!,order=screen.get('overlayOrder') as Y.Array<string>;
 const note=()=>overlays.get(id)!;
 // These cases protect retained legacy XML formatting and native ownership, not new Markdown authoring.
 if(withNote){const body=note().get('body') as Y.XmlFragment,paragraph=new Y.XmlElement('paragraph'),text=new Y.XmlText();text.insert(0,'Read this project.',{bold:{}});paragraph.insert(0,[text]);body.delete(0,body.length);body.insert(0,[paragraph]);}
 const body=()=>note().get('body') as Y.XmlFragment,paragraph=()=>body().get(0) as Y.XmlElement,prose=()=>paragraph().get(0) as Y.XmlText;
 const hide=()=>{note().set('deleted',true);order.delete(order.toArray().indexOf(id),1);};
 const restore=()=>{note().set('deleted',false);order.push([id]);};
 return {doc,root,chapterId,screenId,guideId,ctaId,highlightId,id,placement,add,overlays,screen,order,note,body,paragraph,prose,hide,restore};
}

test('position causality ignores independently autosaved Name and rich-body effects',()=>{
 const f=fixture();try{const before=saved(f.doc);(f.note().get('title') as Y.Text).insert(0,'Peer ');f.prose().format(0,4,{italic:{}});f.prose().insert(f.prose().length,' Peer prose');expect(changedDemoTextNoteSaves(before,saved(f.doc))).toEqual([]);}finally{f.doc.destroy();}
});
test('canonical-equal coordinate Item changes remain a geometry effect',()=>{
 const f=fixture();try{const before=saved(f.doc),rect=f.note().get('rect') as Y.Map<number>;rect.set('x',.3);rect.set('x',.2);expect(decodeDraft(saved(f.doc).state)).toEqual(decodeDraft(before.state));expect(changedDemoTextNoteSaves(before,saved(f.doc))).toEqual([f.id]);}finally{f.doc.destroy();}
});
test.each(['prose','temporary-prose','marks','element-attributes','text-attributes','xml-text','xml-element','body','title','title-container','rect','rect-container','note-map','membership','screenId','deleted','id','type','enabled'])('canonical-equal Note %s ownership changes have explicit position causal boundaries',kind=>{
 const f=fixture();try{const before=saved(f.doc);
  f.doc.transact(()=>{
   if(kind==='prose'){const t=f.prose();t.delete(0,t.length);t.insert(0,'Read this project.',{bold:{}});}
   else if(kind==='temporary-prose'){const t=f.prose();t.insert(2,'temporary');t.delete(2,9);}
   else if(kind==='marks'){const t=f.prose();t.format(0,4,{italic:{}});t.format(0,4,{italic:null});}
   else if(kind==='element-attributes'){f.paragraph().setAttribute('temporary','raw');f.paragraph().removeAttribute('temporary');}
   else if(kind==='text-attributes'){f.prose().setAttribute('temporary','raw');f.prose().removeAttribute('temporary');}
   else if(kind==='xml-text'){const p=f.paragraph(),t=new Y.XmlText();t.insert(0,'Read this project.',{bold:{}});p.delete(0,1);p.insert(0,[t]);}
   else if(kind==='xml-element'){const p=f.paragraph().clone(),b=f.body();b.delete(0,1);b.insert(0,[p]);}
   else if(kind==='body')f.note().set('body',f.body().clone());
   else if(kind==='title'){const t=f.note().get('title') as Y.Text;t.insert(0,'temporary');t.delete(0,9);}
   else if(kind==='title-container')f.note().set('title',new Y.Text((f.note().get('title') as Y.Text).toString()));
   else if(kind==='rect'){const r=f.note().get('rect') as Y.Map<number>;r.set('x',.3);r.set('x',.2);}
   else if(kind==='rect-container')f.note().set('rect',(f.note().get('rect') as Y.Map<unknown>).clone());
   else if(kind==='note-map')f.overlays.set(f.id,f.note().clone());
   else if(kind==='membership'){const i=f.order.toArray().indexOf(f.id);f.order.delete(i,1);f.order.insert(i,[f.id]);}
   else f.note().set(kind,f.note().get(kind));
  });
  const after=saved(f.doc);expect(decodeDraft(after.state)).toEqual(decodeDraft(before.state));expect(changedDemoTextNoteSaves(before,after)).toEqual(['prose','temporary-prose','marks','element-attributes','text-attributes','xml-text','xml-element','title'].includes(kind) ? [] : [f.id]);
 }finally{f.doc.destroy();}
});

test.each(['assetId','width','height','fit','crop','deleted','order','screen-map'])('canonical-equal parent Screen %s native source effects fence position history',kind=>{
 const f=fixture();try{const before=saved(f.doc);
  if(kind==='crop'){f.screen.set('crop',{x:.1,y:.1,width:.8,height:.8});f.screen.delete('crop');}
  else if(kind==='deleted'){f.screen.set('deleted',true);f.screen.set('deleted',false);}
  else if(kind==='order')f.screen.set('overlayOrder',f.order.clone());
  else if(kind==='screen-map')(f.root.get('screens') as Y.Map<Y.Map<unknown>>).set(f.screenId,f.screen.clone());
  else f.screen.set(kind,f.screen.get(kind));
  const after=saved(f.doc);expect(decodeDraft(after.state)).toEqual(decodeDraft(before.state));expect(changedDemoTextNoteSaves(before,after)).toEqual([f.id]);
 }finally{f.doc.destroy();}
});

test('peer sibling prose/order, parent descriptions and Chapter/Screen movement remain harmless',()=>{
 const f=fixture();try{const other=createId();createDemoChapter(f.doc,other,{title:'Other'},{previousChapterId:f.chapterId,nextChapterId:null},{});const before=saved(f.doc);
  editDraftLabel(f.doc,{type:'screen',id:f.screenId,field:'title'},'Peer title',{});editDraftLabel(f.doc,{type:'screen',id:f.screenId,field:'altText'},'Peer image prose',{});editDraftLabel(f.doc,{type:'chapter',id:f.chapterId,field:'title'},'Peer Chapter prose',{});
  editDraftLabel(f.doc,{type:'guide',id:f.guideId,field:'body'},'Peer Guide body',{});editDraftGuidePoint(f.doc,f.guideId,{x:.8,y:.9},{});f.overlays.get(f.ctaId)!.set('style','neutral');f.overlays.get(f.highlightId)!.set('style','outline');
  f.order.delete(0,1);f.order.insert(1,[f.guideId]);
  moveDemoChapter(f.doc,{chapterId:f.chapterId,from:{previousChapterId:null,nextChapterId:other},to:{previousChapterId:other,nextChapterId:null}},{});
  moveDemoScreen(f.doc,{screenId:f.screenId,from:{chapterId:f.chapterId,previousScreenId:null,nextScreenId:null},to:{chapterId:other,previousScreenId:null,nextScreenId:null}},{});
  expect(changedDemoTextNoteSaves(before,saved(f.doc))).toEqual([]);
 }finally{f.doc.destroy();}
});

test('ordinary Document changes produce no Text note effect',()=>{
 const doc=new Y.Doc();try{Y.applyUpdate(doc,buildBlankDraft('document','Document','').state);const before=saved(doc);(doc.getMap('draft').get('title') as Y.Text).insert(0,'Peer ');expect(changedDemoTextNoteSaves(before,saved(doc))).toEqual([]);}finally{doc.destroy();}
});


test('creation and native lifecycle roundtrips fence retained position history',()=>{
 const f=fixture(false);try{let before=saved(f.doc);f.add();expect(changedDemoTextNoteSaves(before,saved(f.doc))).toEqual([f.id]);before=saved(f.doc);f.hide();f.restore();expect(decodeDraft(saved(f.doc).state)).toEqual(decodeDraft(before.state));expect(changedDemoTextNoteSaves(before,saved(f.doc))).toEqual([f.id]);}finally{f.doc.destroy();}
});
test.each(['deleted','chapter-map','hide-restore'])('owning Chapter %s retains lifecycle causality without fencing ordinary cross-Chapter movement',kind=>{
 const f=fixture();try{const other=createId();createDemoChapter(f.doc,other,{title:'Other'},{previousChapterId:f.chapterId,nextChapterId:null},{});const before=saved(f.doc),chapters=f.root.get('chapters') as Y.Map<Y.Map<unknown>>,chapter=chapters.get(f.chapterId)!;
 if(kind==='deleted')chapter.set('deleted',false);
 else if(kind==='chapter-map')chapters.set(f.chapterId,chapter.clone());
 else {deleteDemoChapter(f.doc,f.chapterId,{previousChapterId:null,nextChapterId:other},{});restoreDeletedDemoChapter(f.doc,f.chapterId,{previousChapterId:null,nextChapterId:other},{});}
 expect(decodeDraft(saved(f.doc).state)).toEqual(decodeDraft(before.state));expect(changedDemoTextNoteSaves(before,saved(f.doc))).toEqual([f.id]);
 }finally{f.doc.destroy();}
});
test('only changed sibling geometry is fenced, with peer prose independent even in a retained hidden Note',()=>{
 const f=fixture();try{const sibling=createId();createDemoTextNote(f.doc,sibling,{title:'Sibling',rect:{x:.1,y:.1,width:.2,height:.2}},{screenId:f.screenId,previousOverlayId:f.id,nextOverlayId:null},{});f.hide();const before=saved(f.doc);(f.note().get('title') as Y.Text).insert(0,'Peer ');f.prose().format(0,4,{italic:{}});(f.overlays.get(sibling)!.get('rect') as Y.Map<number>).set('x',.1);expect(changedDemoTextNoteSaves(before,saved(f.doc))).toEqual([sibling]);}finally{f.doc.destroy();}
});
test.each(['rect','body','owner'])('invalid retained %s cannot be classified as harmless independent prose',kind=>{
 const f=fixture();try{f.hide();const before=saved(f.doc);
 if(kind==='rect')(f.note().get('rect') as Y.Map<number>).set('width',0);
 else if(kind==='body'){f.prose().format(0,4,{link:{href:'javascript:alert(1)'}});}
 else f.note().set('screenId',createId());
 expect(()=>changedDemoTextNoteSaves(before,saved(f.doc))).toThrow();
 }finally{f.doc.destroy();}
});
test('tombstoned rectangle keys remain geometry effects despite equal canonical coordinates',()=>{
 const f=fixture();try{const before=saved(f.doc),rect=f.note().get('rect') as Y.Map<unknown>;rect.set('temporary',true);rect.delete('temporary');expect(decodeDraft(saved(f.doc).state)).toEqual(decodeDraft(before.state));expect(changedDemoTextNoteSaves(before,saved(f.doc))).toEqual([f.id]);}finally{f.doc.destroy();}
});

test('inserting an independent sibling shifts index without changing the original Note membership Item',()=>{
 const f=fixture();try{const before=saved(f.doc),sibling=createId();createDemoTextNote(f.doc,sibling,{title:'New sibling',rect:{x:.1,y:.1,width:.2,height:.2}},{screenId:f.screenId,previousOverlayId:f.highlightId,nextOverlayId:f.id},{});expect(changedDemoTextNoteSaves(before,saved(f.doc))).toEqual([sibling]);}finally{f.doc.destroy();}
});
