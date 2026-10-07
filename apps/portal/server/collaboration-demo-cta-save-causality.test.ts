import { expect, test } from 'bun:test';
import * as Y from 'yjs';
import { buildBlankDraft, createId, decodeDraft, createDemoScreen, createDemoCardScreen, createDemoGuide, createDemoCta, removeDemoCta, restoreDemoCta, createDemoChapter, deleteDemoChapter, restoreDeletedDemoChapter, editDraftLabel, editDraftGuidePoint, moveDemoScreen, moveDemoChapter } from '@ossie/shared';
import { changedDemoCtaSaves } from './collaboration-demo-cta-save-causality';

const saved = (doc: Y.Doc) => ({ state: Y.encodeStateAsUpdate(doc) });
function cardFixture(){
 const doc=new Y.Doc({gc:false});Y.applyUpdate(doc,buildBlankDraft('demo','Demo','').state);const root=doc.getMap('draft'),chapterId=[...(root.get('chapters') as Y.Map<unknown>).keys()][0]!,screenId=createId(),id=createId();
 createDemoCardScreen(doc,screenId,id,{cardKind:'welcome',title:'Welcome',body:{type:'doc',content:[{type:'paragraph',content:[{type:'text',text:'Read the walkthrough.'}]}]},action:{title:'Finish',accessibleText:'Finish walkthrough',style:'primary',destination:{type:'finish'}}},{chapterId,previousScreenId:null,nextScreenId:null},{});
 return {doc,screen:(root.get('screens') as Y.Map<Y.Map<unknown>>).get(screenId)!,cta:(root.get('overlays') as Y.Map<Y.Map<unknown>>).get(id)!,id};
}
test.each(['equal','away-back'] as const)('card kind %s native ownership fences action Save',mode=>{
 const f=cardFixture();try{const before=saved(f.doc);if(mode==='away-back')f.screen.set('cardKind','finish');f.screen.set('cardKind','welcome');const after=saved(f.doc);
 expect(decodeDraft(after.state)).toEqual(decodeDraft(before.state));expect(changedDemoCtaSaves(before,after)).toEqual([f.id]);
 }finally{f.doc.destroy();}
});
test('card and action prose remain independent of CTA Save causality',()=>{
 const f=cardFixture();try{const before=saved(f.doc),body=f.screen.get('body') as Y.XmlFragment,text=(body.get(0) as Y.XmlElement).get(0) as Y.XmlText;
 text.insert(0,'Peer ');text.format(0,4,{bold:{}});(f.screen.get('title') as Y.Text).insert(0,'Peer ');(f.cta.get('title') as Y.Text).insert(0,'Peer ');(f.cta.get('accessibleText') as Y.Text).insert(0,'Peer ');
 expect(changedDemoCtaSaves(before,saved(f.doc))).toEqual([]);
 }finally{f.doc.destroy();}
});
function fixture(withCta = true) {
    const doc = new Y.Doc(); Y.applyUpdate(doc, buildBlankDraft('demo', 'Demo', '').state);
    const root = doc.getMap('draft'), chapterId = [...(root.get('chapters') as Y.Map<unknown>).keys()][0]!;
    const screenId = createId(), guideId = createId(), id = createId();
    createDemoScreen(doc, screenId, { assetId: createId(), title: 'Screen', altText: 'Image' }, 640, 480, { chapterId, previousScreenId: null, nextScreenId: null }, {});
    createDemoGuide(doc, guideId, { title: 'Guide', accessibleText: 'Target', point: { x: .5, y: .5 }, destination: { type: 'finish' } }, { screenId, previousGuideId: null, nextGuideId: null }, {});
    const placement = { screenId, previousOverlayId: guideId, nextOverlayId: null };
    const add = () => createDemoCta(doc, id, { title: 'Open invitation', accessibleText: 'Open invitation page', rect: { x: .2, y: .3, width: .4, height: .1 }, style: 'primary', destination: { type: 'finish' } }, placement, {});
    if (withCta) add();
    const overlays = root.get('overlays') as Y.Map<Y.Map<unknown>>, screen = (root.get('screens') as Y.Map<Y.Map<unknown>>).get(screenId)!;
    return { doc, root, chapterId, screenId, guideId, id, placement, add, overlays, screen, cta: () => overlays.get(id)! };
}
test('creation and same-value Save ownership affect only that CTA',()=>{
 const f=fixture(false);try{let before=saved(f.doc);f.add();expect(changedDemoCtaSaves(before,saved(f.doc))).toEqual([f.id]);before=saved(f.doc);f.cta().set('style','primary');expect(changedDemoCtaSaves(before,saved(f.doc))).toEqual([f.id]);}finally{f.doc.destroy();}
});
test.each(['title','accessibleText'])('peer %s contents and container replacement never fence Save',field=>{
 const f=fixture();try{const before=saved(f.doc),text=f.cta().get(field) as Y.Text;text.insert(0,'Peer ');f.cta().set(field,new Y.Text('Replaced label'));expect(changedDemoCtaSaves(before,saved(f.doc))).toEqual([]);}finally{f.doc.destroy();}
});
test.each(['id','type','screenId','deleted','trigger','enabled','style','rect','destination','cta-map','rect-map','destination-map'])('equal canonical %s ownership roundtrip fences Save',kind=>{
 const f=fixture();try{const before=saved(f.doc),cta=f.cta();
 if(kind==='rect'){const map=cta.get('rect') as Y.Map<number>;map.set('x',.4);map.set('x',.2);}
 else if(kind==='destination'){const map=cta.get('destination') as Y.Map<unknown>;map.set('type','screen');map.set('screenId',f.screenId);map.set('type','finish');map.delete('screenId');}
 else if(kind==='cta-map')f.overlays.set(f.id,cta.clone());
 else if(kind==='rect-map'||kind==='destination-map'){const key=kind==='rect-map'?'rect':'destination';cta.set(key,(cta.get(key) as Y.Map<unknown>).clone());}
 else cta.set(kind,cta.get(kind));
 const after=saved(f.doc);expect(decodeDraft(after.state)).toEqual(decodeDraft(before.state));expect(changedDemoCtaSaves(before,after)).toEqual([f.id]);
 }finally{f.doc.destroy();}
});
test.each(['assetId','width','height','fit','crop','deleted','screen-map'])('source Screen %s retained ownership fences Save',kind=>{
 const f=fixture();try{const before=saved(f.doc);
 if(kind==='crop'){f.screen.set('crop',{x:.1,y:.1,width:.8,height:.8});f.screen.delete('crop');}
 else if(kind==='deleted'){f.screen.set('deleted',true);f.screen.set('deleted',false);}
 else if(kind==='screen-map')(f.root.get('screens') as Y.Map<Y.Map<unknown>>).set(f.screenId,f.screen.clone());
 else f.screen.set(kind,f.screen.get(kind));
 expect(changedDemoCtaSaves(before,saved(f.doc))).toEqual([f.id]);
 }finally{f.doc.destroy();}
});
test('hidden CTA lifecycle and owning Chapter hide/restore fence even after equal visible state',()=>{
 const f=fixture();try{
 const other=createId();createDemoChapter(f.doc,other,{title:'Other'},{previousChapterId:f.chapterId,nextChapterId:null},{});
 let before=saved(f.doc);removeDemoCta(f.doc,f.id,f.placement,{});restoreDemoCta(f.doc,f.id,f.placement,{});expect(changedDemoCtaSaves(before,saved(f.doc))).toEqual([f.id]);
 removeDemoCta(f.doc,f.id,f.placement,{});before=saved(f.doc);
 deleteDemoChapter(f.doc,f.chapterId,{previousChapterId:null,nextChapterId:other},{});restoreDeletedDemoChapter(f.doc,f.chapterId,{previousChapterId:null,nextChapterId:other},{});
 expect(changedDemoCtaSaves(before,saved(f.doc))).toEqual([f.id]);
 }finally{f.doc.destroy();}
});
test('parent prose, Overlay ordering, Chapter reorder and cross-Chapter Screen move remain independent',()=>{
 const f=fixture();try{
 const other=createId();createDemoChapter(f.doc,other,{title:'Other'},{previousChapterId:f.chapterId,nextChapterId:null},{});const before=saved(f.doc);
 editDraftLabel(f.doc,{type:'screen',id:f.screenId,field:'title'},'Peer Screen',{});editDraftLabel(f.doc,{type:'chapter',id:f.chapterId,field:'title'},'Peer Chapter',{});
 editDraftGuidePoint(f.doc,f.guideId,{x:.7,y:.8},{});
 const order=f.screen.get('overlayOrder') as Y.Array<string>;order.delete(0,1);order.insert(1,[f.guideId]);
 moveDemoChapter(f.doc,{chapterId:f.chapterId,from:{previousChapterId:null,nextChapterId:other},to:{previousChapterId:other,nextChapterId:null}},{});
 moveDemoScreen(f.doc,{screenId:f.screenId,from:{chapterId:f.chapterId,previousScreenId:null,nextScreenId:null},to:{chapterId:other,previousScreenId:null,nextScreenId:null}},{});
 expect(changedDemoCtaSaves(before,saved(f.doc))).toEqual([]);
 }finally{f.doc.destroy();}
});
test('hidden malformed CTA and active malformed geometry cannot yield a harmless signature',()=>{
 const f=fixture();try{removeDemoCta(f.doc,f.id,f.placement,{});const before=saved(f.doc);(f.cta().get('rect') as Y.Map<unknown>).set('width',0);expect(()=>changedDemoCtaSaves(before,saved(f.doc))).toThrow();}finally{f.doc.destroy();}
});
test.each(['deleted','chapter-map'])('owning Chapter %s native ownership remains a barrier without visibility change',kind=>{
 const f=fixture();try{const before=saved(f.doc),chapters=f.root.get('chapters') as Y.Map<Y.Map<unknown>>,chapter=chapters.get(f.chapterId)!;
 if(kind==='deleted')chapter.set('deleted',false);else chapters.set(f.chapterId,chapter.clone());
 expect(decodeDraft(saved(f.doc).state)).toEqual(decodeDraft(before.state));expect(changedDemoCtaSaves(before,saved(f.doc))).toEqual([f.id]);
 }finally{f.doc.destroy();}
});
test.each(['rect','destination'])('tombstoned %s key shadows remain a native Save effect',key=>{
 const f=fixture();try{const before=saved(f.doc),map=f.cta().get(key) as Y.Map<unknown>;map.set('shadow','temporary');map.delete('shadow');
 expect(decodeDraft(saved(f.doc).state)).toEqual(decodeDraft(before.state));expect(changedDemoCtaSaves(before,saved(f.doc))).toEqual([f.id]);
 }finally{f.doc.destroy();}
});
test('only the changed sibling CTA is fenced, including while retained hidden',()=>{
 const f=fixture();try{const sibling=createId();createDemoCta(f.doc,sibling,{title:'Sibling',accessibleText:'Sibling',rect:{x:.1,y:.1,width:.2,height:.1},destination:{type:'finish'},style:'neutral'},{screenId:f.screenId,previousOverlayId:f.id,nextOverlayId:null},{});
 removeDemoCta(f.doc,f.id,{...f.placement,nextOverlayId:sibling},{});const before=saved(f.doc);(f.cta().get('title') as Y.Text).insert(0,'Peer ');f.overlays.get(sibling)!.set('style','neutral');
 expect(changedDemoCtaSaves(before,saved(f.doc))).toEqual([sibling]);
 }finally{f.doc.destroy();}
});
test('Document prose has no CTA Save effects',()=>{
 const doc=new Y.Doc();try{Y.applyUpdate(doc,buildBlankDraft('document','Document','').state);const before=saved(doc);(doc.getMap('draft').get('title') as Y.Text).insert(0,'Peer ');expect(changedDemoCtaSaves(before,saved(doc))).toEqual([]);}finally{doc.destroy();}
});
