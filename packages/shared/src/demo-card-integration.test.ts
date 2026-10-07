import {expect,test} from 'bun:test';
import * as Y from 'yjs';
import {buildBlankDraft,buildCaptureDraft,decodeDraft,DRAFT_MAX_STATE_BYTES} from './draft';
import {createId,buildDuplicateDraft,duplicateDemoScreen,demoScreenRecords,demoChapterRecords} from './index';
import {initialDemoCard,createDemoCardNative} from './demo-card-model';
import {demoPublicationReadiness} from './demo-publication-readiness';
import {DRAFT_BODY_MAX_CHARACTERS} from './draft-body-validation';
const body={type:'doc' as const,content:[{type:'paragraph' as const,content:[{type:'text' as const,text:' Literal research body <safe> ',marks:[{type:'bold' as const}]}]}]};
function cardFixture(captured=false){
 const doc=new Y.Doc({gc:false});const seed=captured?buildCaptureDraft('demo','Tour','',[{assetId:createId(),width:800,height:600,instruction:'Captured',altText:'Workspace',sourceUrl:null,click:{x:.5,y:.5}}]):buildBlankDraft('demo','Tour','');Y.applyUpdate(doc,seed.state);
 const root=doc.getMap('draft'),chapter=[...(root.get('chapters') as Y.Map<Y.Map<unknown>>).values()][0]!,order=chapter.get('screenOrder') as Y.Array<string>;
 function add(kind:'welcome'|'finish'){
  const id=createId(),actionId=createId(),card=initialDemoCard(id,actionId,{cardKind:kind,title:` ${kind} `,body,action:{title:' Continue ',accessibleText:' Continue tour ',style:'primary',destination:kind==='finish'?{type:'finish'}:{type:'next'}}}),native=createDemoCardNative(card);
  (root.get('screens') as Y.Map<unknown>).set(id,native.screen);(root.get('overlays') as Y.Map<unknown>).set(actionId,native.action);order.push([id]);return {card,...native};
 }
 return {doc,root,chapter,order,seed,add};
}
test('mixed Screens preserve legacy canonical bytes and card-only readiness has zero media',()=>{
 const mixed=cardFixture(true),cards=cardFixture();try{
  const legacy=(mixed.seed.canonical.kind==='demo'?mixed.seed.canonical.chapters[0]!.screens[0]:null),original=JSON.stringify(legacy);mixed.add('finish');
  const decoded=decodeDraft(Y.encodeStateAsUpdate(mixed.doc));if(decoded.kind!=='demo')throw Error();expect(JSON.stringify(decoded.chapters[0]!.screens[0])).toBe(original);expect(decoded.chapters[0]!.screens[0]).not.toHaveProperty('cardKind');
  const welcome=cards.add('welcome'),finish=cards.add('finish'),before=Y.encodeStateAsUpdate(cards.doc),draft=decodeDraft(before);if(draft.kind!=='demo')throw Error();
  expect(draft.chapters[0]!.screens).toEqual([welcome.card,finish.card]);expect(demoPublicationReadiness(draft)).toEqual({ready:true,issues:[],counts:{chapterCount:1,screenCount:2,overlayCount:2,mediaCount:0},assetIds:[]});expect(Y.encodeStateAsUpdate(cards.doc)).toEqual(before);
 }finally{mixed.doc.destroy();cards.doc.destroy();}
});
test('hidden cards and Chapter children retain body and owned action and reject malformed hidden payloads',()=>{
 const f=cardFixture();try{const hidden=f.add('welcome'),finish=f.add('finish');hidden.screen.set('deleted',true);f.order.delete(0,1);
  const draft=decodeDraft(Y.encodeStateAsUpdate(f.doc));if(draft.kind!=='demo')throw Error();expect(draft.chapters[0]!.screens).toEqual([finish.card]);expect(demoScreenRecords(f.doc).find(r=>r.id===hidden.card.id)).toMatchObject({deleted:true,screen:hidden.card});expect(hidden.action.get('deleted')).toBe(false);
  hidden.screen.set('assetId',null);expect(()=>decodeDraft(Y.encodeStateAsUpdate(f.doc))).toThrow();hidden.screen.delete('assetId');
  f.chapter.set('deleted',true);finish.screen.set('deleted',true);const otherId=createId(),other=new Y.Map<unknown>([['id',otherId],['title',new Y.Text('Visible')],['screenOrder',new Y.Array<string>()],['deleted',false]]);
  (f.root.get('chapters') as Y.Map<unknown>).set(otherId,other);const chapterOrder=f.root.get('chapterOrder') as Y.Array<string>;chapterOrder.delete(0,1);chapterOrder.push([otherId]);
  expect(decodeDraft(Y.encodeStateAsUpdate(f.doc)).kind).toBe('demo');expect(demoChapterRecords(f.doc).find(r=>r.deleted)!.chapter.screens).toEqual([finish.card]);
  hidden.action.set('deleted',true);expect(()=>decodeDraft(Y.encodeStateAsUpdate(f.doc))).toThrow();
 }finally{f.doc.destroy();}
});
test('Screen and whole-Demo copying preserve literal independent card bodies and remap CTA targets',()=>{
 const f=cardFixture();try{const source=f.add('welcome');(source.action.get('destination') as Y.Map<unknown>).set('type','screen');(source.action.get('destination') as Y.Map<unknown>).set('screenId',source.card.id);
  const id=createId(),actionId=createId(),chapterId=f.chapter.get('id') as string;
  const duplicated=duplicateDemoScreen(f.doc,id,source.card.id,[actionId],{chapterId,previousScreenId:source.card.id,nextScreenId:null},{}).screen;
  expect(duplicated).toMatchObject({cardKind:'welcome',body,title:' welcome ',overlays:[{id:actionId,destination:{type:'screen',screenId:id}}]});expect(duplicated).not.toHaveProperty('assetId');
  const screens=f.root.get('screens') as Y.Map<Y.Map<unknown>>,copyBody=screens.get(id)!.get('body') as Y.XmlFragment,sourceBody=source.screen.get('body') as Y.XmlFragment;expect(copyBody).not.toBe(sourceBody);
  const before=Y.encodeStateAsUpdate(f.doc),whole=buildDuplicateDraft(before,'Copied');if(whole.canonical.kind!=='demo')throw Error();const copied=whole.canonical.chapters[0]!.screens;
  expect(copied).toHaveLength(2);for(const screen of copied){expect(screen).toMatchObject({cardKind:'welcome',body});expect(screen.id).not.toBe(source.card.id);expect(screen.overlays[0]).toMatchObject({destination:{type:'screen',screenId:screen.id}});}
  (copyBody.get(0) as Y.XmlElement).get(0) instanceof Y.XmlText && ((copyBody.get(0) as Y.XmlElement).get(0) as Y.XmlText).insert(0,'Copy only ');
  expect(demoScreenRecords(f.doc).find(r=>r.id===source.card.id)!.screen).toMatchObject({body});expect(Y.encodeStateAsUpdate(f.doc)).not.toEqual(before);
 }finally{f.doc.destroy();}
});
test('card rich-body budgets and sole action ownership apply in complete retained Draft decode',()=>{
 const f=cardFixture();try{const source=f.add('finish'),text=((source.screen.get('body') as Y.XmlFragment).get(0) as Y.XmlElement).get(0) as Y.XmlText;
  text.insert(0,'x'.repeat(DRAFT_BODY_MAX_CHARACTERS));expect(()=>decodeDraft(Y.encodeStateAsUpdate(f.doc))).toThrow();text.delete(0,DRAFT_BODY_MAX_CHARACTERS);
  source.action.set('screenId',createId());expect(()=>decodeDraft(Y.encodeStateAsUpdate(f.doc))).toThrow();source.action.set('screenId',source.card.id);
  (source.screen.get('overlayOrder') as Y.Array<string>).push([source.card.overlays[0].id]);expect(()=>decodeDraft(Y.encodeStateAsUpdate(f.doc))).toThrow();
 }finally{f.doc.destroy();}
});
test('retained card bodies count toward the complete canonical budget even when hidden',()=>{
 const f=cardFixture();try{
  for(let index=0;index<12;index++){
   const card=f.add('finish'),text=((card.screen.get('body') as Y.XmlFragment).get(0) as Y.XmlElement).get(0) as Y.XmlText;
   text.delete(0,text.length);text.insert(0,'x'.repeat(90_000));
   if(index<11){card.screen.set('deleted',true);f.order.delete(0,1);}
  }
  const state=Y.encodeStateAsUpdate(f.doc);expect(state.byteLength).toBeLessThan(DRAFT_MAX_STATE_BYTES);expect(()=>decodeDraft(state)).toThrow();
 }finally{f.doc.destroy();}
});
test('whole-Demo card copy remaps cross-Chapter targets and excludes retained hidden cards',()=>{
 const f=cardFixture();try{
  const welcome=f.add('welcome'),finish=f.add('finish'),hidden=f.add('finish');hidden.screen.set('deleted',true);f.order.delete(2,1);
  const otherId=createId(),other=new Y.Map<unknown>([['id',otherId],['title',new Y.Text('Later')],['screenOrder',new Y.Array<string>()],['deleted',false]]);
  (f.root.get('chapters') as Y.Map<unknown>).set(otherId,other);(f.root.get('chapterOrder') as Y.Array<string>).push([otherId]);f.order.delete(1,1);(other.get('screenOrder') as Y.Array<string>).push([finish.card.id]);
  const target=welcome.action.get('destination') as Y.Map<unknown>;target.set('type','screen');target.set('screenId',finish.card.id);
  const duplicate=buildDuplicateDraft(Y.encodeStateAsUpdate(f.doc),'Copy');if(duplicate.canonical.kind!=='demo')throw Error();
  const [first,later]=duplicate.canonical.chapters;expect(first!.screens).toHaveLength(1);expect(later!.screens).toHaveLength(1);expect(first!.screens[0]!.overlays[0]).toMatchObject({destination:{type:'screen',screenId:later!.screens[0]!.id}});
  const copied=new Y.Doc();try{Y.applyUpdate(copied,duplicate.state);expect(demoScreenRecords(copied)).toHaveLength(2);expect((copied.getMap('draft').get('overlays') as Y.Map<unknown>).size).toBe(2);}finally{copied.destroy();}
 }finally{f.doc.destroy();}
});
