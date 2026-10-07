import {expect,test} from 'bun:test';
import * as Y from 'yjs';
import type {TransactionSQL} from 'bun';
import {createId,initialDemoCard,initialDemoScreen,buildBlankDraft,createDemoCardNative,replaceDemoScreenImage,restoreDemoScreenImage,type DemoDraft,type DemoScreenRecord} from '@ossie/shared';
import {retainedDraftAssets} from './draft-media-references';
import {duplicateMedia} from './content-duplication-source';
import {collaborationScratch} from './collaboration-store';
import {verifyDemoRestoreMedia} from './demo-restore-media';
import type {MediaStorage} from './media-storage';

const card=()=>initialDemoCard(createId(),createId(),{cardKind:'finish',title:'All done',body:{type:'doc',content:[{type:'paragraph',content:[{type:'text',text:'Your workspace is ready.'}]}]},action:{title:'Finish',accessibleText:'Finish this Demo',style:'primary',destination:{type:'finish'}}});
test('card-only Demo copying and retained history require no original image',()=>{
 const screen=card(),draft:DemoDraft={schemaVersion:1,kind:'demo',title:'Cards',summary:'',cover:null,chapters:[{id:createId(),title:'Chapter',screens:[screen]}]};
 const hidden:DemoScreenRecord={id:screen.id,managed:true,deleted:true,screen};
 expect(duplicateMedia(draft)).toEqual([]);
 expect(retainedDraftAssets({draft,gifs:[],steps:[],screens:[hidden]})).toEqual([]);
});
test('retained card-only Restore does not query original media and image replacement refuses cards',async()=>{
 const doc=new Y.Doc(),screen=card(),native=createDemoCardNative(screen);
 try {
  Y.applyUpdate(doc,buildBlankDraft('demo','Cards','').state);
  const root=doc.getMap('draft');
  (root.get('screens') as Y.Map<unknown>).set(screen.id,native.screen);
  (root.get('overlays') as Y.Map<unknown>).set(screen.overlays[0].id,native.action);
  const chapter=[...(root.get('chapters') as Y.Map<Y.Map<unknown>>).values()][0]!;
  (chapter.get('screenOrder') as Y.Array<string>).push([screen.id]);
  const before=Y.encodeStateAsUpdate(doc);
  const forbiddenQuery=(()=>{throw Error('A card has no original to verify');}) as unknown as TransactionSQL;
  expect(await verifyDemoRestoreMedia(forbiddenQuery,{} as MediaStorage,'project','history',collaborationScratch(before))).toEqual({required:0,available:0,missing:[]});
  const replacement={assetId:createId(),altText:'Image',width:800,height:600,fit:'contain' as const,keepGuides:true};
  expect(()=>replaceDemoScreenImage(doc,screen.id,screen,replacement,{})).toThrow();
  expect(()=>restoreDemoScreenImage(doc,screen.id,screen,screen,{})).toThrow();
  expect(Y.encodeStateAsUpdate(doc)).toEqual(before);
  (chapter.get('screenOrder') as Y.Array<string>).delete(0,1);native.screen.set('deleted',true);
  expect(await verifyDemoRestoreMedia(forbiddenQuery,{} as MediaStorage,'project','history',collaborationScratch(Y.encodeStateAsUpdate(doc)))).toEqual({required:0,available:0,missing:[]});
 } finally {doc.destroy();}
});
test('cards do not change cover, visible screenshot or hidden screenshot claims',()=>{
 const coverId=createId(),visibleId=createId(),hiddenId=createId(),screen=card();
 const image=initialDemoScreen(createId(),{assetId:visibleId,title:'Image',altText:'Workspace'},800,600);
 const hidden=initialDemoScreen(createId(),{assetId:hiddenId,title:'Hidden image',altText:'Earlier workspace'},900,600);
 const draft:DemoDraft={schemaVersion:1,kind:'demo',title:'Mixed',summary:'',cover:{assetId:coverId,altText:'Cover'},chapters:[{id:createId(),title:'Chapter',screens:[screen,image]}]};
 expect(duplicateMedia(draft)).toEqual([{id:coverId,gif:false,dimensions:[]},{id:visibleId,gif:false,dimensions:[{width:800,height:600}]}].sort((a,b)=>a.id.localeCompare(b.id)));
 expect(retainedDraftAssets({draft,gifs:[],steps:[],screens:[{id:screen.id,managed:true,deleted:true,screen},{id:hidden.id,managed:true,deleted:true,screen:hidden}]})).toEqual([coverId,visibleId,hiddenId].sort());
});
