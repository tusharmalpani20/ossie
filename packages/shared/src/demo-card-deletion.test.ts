import {expect,test} from 'bun:test';
import * as Y from 'yjs';
import {
 buildBlankDraft,createId,createDemoCardScreen,createDemoScreen,createDemoChapter,
 deleteDemoScreen,restoreDeletedDemoScreen,deleteDemoChapter,restoreDeletedDemoChapter,
 demoScreenRecords,demoChapterRecords,demoScreenPlacement,hiddenDemoChapterOwner,
 decodeDraft,demoPublicationReadiness,type DemoCardInput,type DemoCardKind,
} from './index';

function fixture(){
 const doc=new Y.Doc({gc:false});Y.applyUpdate(doc,buildBlankDraft('demo','Literal Demo','').state);
 const root=doc.getMap('draft'),chapters=root.get('chapters') as Y.Map<Y.Map<unknown>>;
 return {doc,root,chapters,chapterId:[...chapters.keys()][0]!,screens:root.get('screens') as Y.Map<Y.Map<unknown>>,actions:root.get('overlays') as Y.Map<Y.Map<unknown>>};
}
function draft(doc:Y.Doc){const value=decodeDraft(Y.encodeStateAsUpdate(doc));if(value.kind!=='demo')throw Error('Expected Demo');return value;}
function input(cardKind:DemoCardKind):DemoCardInput{return {
 cardKind,title:' Literal card 🐙 ',body:{type:'doc',content:[{type:'paragraph',content:[{type:'text',text:' Keep literal prose. ',marks:[{type:'bold'}]}]}]},
 action:{title:' Continue ',accessibleText:' Continue walkthrough ',style:'neutral',destination:cardKind==='finish'?{type:'finish'}:{type:'next'}},
};}
function nativeUnit(f:ReturnType<typeof fixture>,id:string,actionId:string){
 const screen=f.screens.get(id)!,action=f.actions.get(actionId)!;
 return {screen,action,parts:[screen.get('body'),screen.get('title'),screen.get('overlayOrder'),action.get('title'),action.get('accessibleText'),action.get('destination'),action.get('rect')],
  items:['body','title','overlayOrder'].map(key=>screen._map.get(key)?.id),actionItems:['title','accessibleText','destination','rect'].map(key=>action._map.get(key)?.id)};
}
function unchangedUnit(f:ReturnType<typeof fixture>,id:string,actionId:string,before:ReturnType<typeof nativeUnit>){
 const now=nativeUnit(f,id,actionId);expect(now.screen).toBe(before.screen);expect(now.action).toBe(before.action);
 for(const [index,value] of now.parts.entries())expect(value).toBe(before.parts[index]);
 expect(now.items).toEqual(before.items);expect(now.actionItems).toEqual(before.actionItems);
 expect(now.action.get('screenId')).toBe(id);expect(now.action.get('deleted')).toBe(false);
 for(const key of ['assetId','altText','width','height','fit','crop'])expect(now.screen.has(key)).toBe(false);
}

test.each(['welcome','finish'] as const)('ordinary %s Screen deletion restores literal content and exact owned native unit',cardKind=>{
 const f=fixture();try{
 const id=createId(),actionId=createId(),source=input(cardKind),placement={chapterId:f.chapterId,previousScreenId:null,nextScreenId:null};
 createDemoCardScreen(f.doc,id,actionId,source,placement,{});const original=draft(f.doc),unit=nativeUnit(f,id,actionId),actor={},updates:unknown[]=[];
 f.doc.on('update',(_update,origin)=>updates.push(origin));
 const deleted=deleteDemoScreen(f.doc,id,placement,actor);
 expect(deleted.screen).toEqual({id,title:' Literal card 🐙 ',cardKind,body:source.body,overlays:[{id:actionId,type:'cta',title:' Continue ',accessibleText:' Continue walkthrough ',rect:{x:0,y:0,width:1,height:1},trigger:'click',enabled:true,destination:cardKind==='finish'?{type:'finish'}:{type:'next'},style:'neutral'}]});
 expect(draft(f.doc).chapters[0]!.screens).toEqual([]);expect(demoScreenRecords(f.doc)).toEqual([{id,managed:true,deleted:true,screen:deleted.screen}]);unchangedUnit(f,id,actionId,unit);
 restoreDeletedDemoScreen(f.doc,id,placement,actor);expect(draft(f.doc)).toEqual(original);expect(f.screens.get(id)!.get('deleted')).toBe(false);unchangedUnit(f,id,actionId,unit);expect(updates).toEqual([actor,actor]);
 expect(demoPublicationReadiness(draft(f.doc)).assetIds).toEqual([]);
 }finally{f.doc.destroy();}
});

test('populated mixed Chapter deletion restores its ordered native cards and leaves an independently hidden card excluded',()=>{
 const f=fixture();try{
 const survivor=createId();createDemoChapter(f.doc,survivor,{title:'Survivor'},{previousChapterId:f.chapterId,nextChapterId:null},{});
 const imageId=createId(),assetId=createId(),welcomeId=createId(),welcomeAction=createId(),finishId=createId(),finishAction=createId(),hiddenId=createId(),hiddenAction=createId();
 createDemoScreen(f.doc,imageId,{assetId,title:'Screenshot',altText:'Purple workspace'},640,480,{chapterId:f.chapterId,previousScreenId:null,nextScreenId:null},{});
 createDemoCardScreen(f.doc,welcomeId,welcomeAction,input('welcome'),{chapterId:f.chapterId,previousScreenId:imageId,nextScreenId:null},{});
 createDemoCardScreen(f.doc,finishId,finishAction,input('finish'),{chapterId:f.chapterId,previousScreenId:welcomeId,nextScreenId:null},{});
 createDemoCardScreen(f.doc,hiddenId,hiddenAction,input('finish'),{chapterId:f.chapterId,previousScreenId:finishId,nextScreenId:null},{});
 deleteDemoScreen(f.doc,hiddenId,demoScreenPlacement(draft(f.doc),hiddenId),{});
 const original=draft(f.doc),chapter=f.chapters.get(f.chapterId)!,order=chapter.get('screenOrder') as Y.Array<string>,title=chapter.get('title'),image=f.screens.get(imageId)!,units=[[welcomeId,welcomeAction],[finishId,finishAction],[hiddenId,hiddenAction]].map(([id,actionId])=>nativeUnit(f,id!,actionId!)),hiddenPayload=demoScreenRecords(f.doc).find(record=>record.id===hiddenId)!.screen;
 const placement={previousChapterId:null,nextChapterId:survivor},actor={},updates:unknown[]=[];f.doc.on('update',(_update,origin)=>updates.push(origin));
 const deleted=deleteDemoChapter(f.doc,f.chapterId,placement,actor);expect(deleted.chapter.screens.map(screen=>screen.id)).toEqual([imageId,welcomeId,finishId]);expect(draft(f.doc).chapters.map(chapter=>chapter.id)).toEqual([survivor]);
 expect(demoChapterRecords(f.doc).find(record=>record.id===f.chapterId)).toMatchObject({deleted:true,chapter:{screens:deleted.chapter.screens}});expect(order.toArray()).toEqual([imageId,welcomeId,finishId]);
 for(const id of [imageId,welcomeId,finishId]){expect(f.screens.get(id)!.get('deleted')).toBe(true);expect(hiddenDemoChapterOwner(f.doc,id)).toBe(f.chapterId);}
 expect(hiddenDemoChapterOwner(f.doc,hiddenId)).toBe(null);
 const bytes=Y.encodeStateAsUpdate(f.doc);expect(()=>restoreDeletedDemoScreen(f.doc,welcomeId,{chapterId:survivor,previousScreenId:null,nextScreenId:null},{})).toThrow();expect(Y.encodeStateAsUpdate(f.doc)).toEqual(bytes);
 restoreDeletedDemoChapter(f.doc,f.chapterId,placement,actor);expect(draft(f.doc)).toEqual(original);expect(f.chapters.get(f.chapterId)).toBe(chapter);expect(chapter.get('screenOrder')).toBe(order);expect(chapter.get('title')).toBe(title);expect(f.screens.get(imageId)).toBe(image);
 for(const [index,[id,actionId]] of [[welcomeId,welcomeAction],[finishId,finishAction],[hiddenId,hiddenAction]].entries())unchangedUnit(f,id!,actionId!,units[index]!);
 expect(f.screens.get(hiddenId)!.get('deleted')).toBe(true);expect(demoScreenRecords(f.doc).find(record=>record.id===hiddenId)!.screen).toEqual(hiddenPayload);expect(order.toArray()).not.toContain(hiddenId);expect(updates).toEqual([actor,actor]);
 expect(demoPublicationReadiness(draft(f.doc)).assetIds).toEqual([assetId]);
 }finally{f.doc.destroy();}
});
