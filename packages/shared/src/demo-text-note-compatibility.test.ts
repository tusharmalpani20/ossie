import {expect,test} from 'bun:test';
import * as Y from 'yjs';
import {buildCaptureDraft,buildDuplicateDraft,createId,decodeDraft} from './index';
import type {DemoDraft,DraftBody} from './draft-types';
import {createDemoCta} from './demo-cta-lifecycle';
import {createDemoHighlight} from './demo-highlight-model';
import {copiedDemoScreen,duplicateDemoScreen} from './demo-screen-duplication';
import {replaceDemoScreenImage,restoreDemoScreenImage} from './demo-screen-replacement';
import {removeDemoScreen,restoreDemoScreen,deleteDemoScreen,restoreDeletedDemoScreen} from './demo-screen-lifecycle';
import {createDemoChapter,deleteDemoChapter,restoreDeletedDemoChapter} from './demo-chapter-lifecycle';
import {demoNavigation,resolveDemoGuideDestination} from './demo-navigation';
import {demoPublicationReadiness} from './demo-publication-readiness';

const richBody:DraftBody={type:'doc',content:[
 {type:'heading',attrs:{level:2},content:[{type:'text',text:'Caption 🐙'}]},
 {type:'paragraph',content:[{type:'text',text:'<script>literal</script>',marks:[{type:'bold'}]},{type:'hardBreak'},{type:'text',text:'Read',marks:[{type:'italic'},{type:'link',attrs:{href:'https://example.test/source',target:'_blank',rel:'noopener noreferrer nofollow',class:null,title:null}}]}]},
 {type:'orderedList',attrs:{start:3},content:[{type:'listItem',content:[{type:'paragraph',content:[{type:'text',text:'Third item'}]}]}]},
]};
function element(name:string,children:(Y.XmlElement|Y.XmlText)[]=[],attrs:Record<string,unknown>={}){const e=new Y.XmlElement(name);for(const [k,v]of Object.entries(attrs))e.setAttribute(k,v as string);e.insert(0,children);return e;}
function text(value:string,attrs?:Record<string,unknown>){const t=new Y.XmlText();t.insert(0,value,attrs);return t;}
function fixture(){
 const doc=new Y.Doc();Y.applyUpdate(doc,buildCaptureDraft('demo','Mixed Notes','',[{assetId:createId(),width:800,height:600,instruction:'Legacy Guide',altText:'Source screenshot',sourceUrl:null,click:{x:.5,y:.5}}]).state);
 const read=()=>{const d=decodeDraft(Y.encodeStateAsUpdate(doc));if(d.kind!=='demo')throw Error('Demo required');return d;};
 const chapter=read().chapters[0]!,screenId=chapter.screens[0]!.id,cta=createId(),highlight=createId();
 createDemoCta(doc,cta,{title:'Finish',accessibleText:'Finish Demo',rect:{x:.2,y:.2,width:.3,height:.2},destination:{type:'finish'},style:'neutral'},{screenId,previousOverlayId:chapter.screens[0]!.overlays[0]!.id,nextOverlayId:null},{});
 createDemoHighlight(doc,highlight,{title:'Target',tooltip:'Plain tooltip',rect:{x:.1,y:.1,width:.2,height:.2},style:'outline',intensity:'medium',color:'highlight'},{screenId,previousOverlayId:cta,nextOverlayId:null},{});
 const baseline=read(),legacy=baseline.chapters[0]!.screens[0]!.overlays.map(o=>JSON.stringify(o));
 const root=doc.getMap('draft'),overlays=root.get('overlays') as Y.Map<Y.Map<unknown>>,screen=(root.get('screens') as Y.Map<Y.Map<unknown>>).get(screenId)!,order=screen.get('overlayOrder') as Y.Array<string>,id=createId();
 const body=new Y.XmlFragment();body.insert(0,[element('heading',[text('Caption 🐙')],{level:2}),element('paragraph',[text('<script>literal</script>',{bold:{}}),element('hardBreak'),text('Read',{italic:{},link:{href:'https://example.test/source'}})]),element('orderedList',[element('listItem',[element('paragraph',[text('Third item')])])],{start:3})]);
 const note={id,type:'text' as const,title:'  Caption name  ',body:structuredClone(richBody),rect:{x:.1,y:.2,width:.3,height:.4},enabled:true as const};
 const map=new Y.Map<unknown>([['id',id],['type','text'],['title',new Y.Text(note.title)],['body',body],['rect',new Y.Map(Object.entries(note.rect))],['enabled',true],['screenId',screenId],['deleted',false]]);overlays.set(id,map);order.push([id]);
 return {doc,read,chapterId:chapter.id,screenId,overlays,screen,order,id,map,body,note,baseline,legacy};
}
function noteOf(draft:DemoDraft,id:string){const n=draft.chapters.flatMap(c=>c.screens).flatMap(s=>s.overlays).find(o=>o.id===id);if(!n||n.type!=='text')throw Error('Note required');return n;}
function descendants(value:Y.XmlFragment):unknown[]{return [value,...value.toArray().flatMap(v=>v instanceof Y.XmlElement?[v,...descendants(v).slice(1)]:[v])];}

test('Screen copy preserves literal rich Note body with independent JSON and native XML descendants',()=>{
 const f=fixture();try{
  const source=f.read().chapters[0]!.screens[0]!;expect(noteOf(f.read(),f.id)).toEqual(f.note);
  const newId=createId(),ids=source.overlays.map(()=>createId()),copy=copiedDemoScreen(source,newId,ids),note=copy.overlays.at(-1)!;if(note.type!=='text')throw Error('Note required');
  expect(note).toEqual({...f.note,id:ids.at(-1)!});const originalNote=source.overlays.at(-1)!;if(originalNote.type!=='text')throw Error('Note required');expect(note.body).not.toBe(originalNote.body);
  note.body.content.splice(0,1);expect(originalNote.body).toEqual(richBody);expect(noteOf(f.read(),f.id).body).toEqual(richBody);
  duplicateDemoScreen(f.doc,newId,f.screenId,ids,{chapterId:f.chapterId,previousScreenId:f.screenId,nextScreenId:null},{});
  const cloned=f.overlays.get(ids.at(-1)!)!,xml=cloned.get('body') as Y.XmlFragment;
  expect(noteOf(f.read(),ids.at(-1)!)).toEqual({...f.note,id:ids.at(-1)!});expect(cloned.get('screenId')).toBe(newId);expect(cloned.get('deleted')).toBe(false);
  for(const key of ['title','body','rect'])expect(cloned.get(key)).not.toBe(f.map.get(key));
  const originalNodes=descendants(f.body),copiedNodes=descendants(xml);expect(copiedNodes.length).toBe(originalNodes.length);copiedNodes.forEach((node,i)=>expect(node).not.toBe(originalNodes[i]));
  ((xml.get(0) as Y.XmlElement).get(0) as Y.XmlText).insert(0,'Copied ');expect(noteOf(f.read(),f.id).body).toEqual(richBody);
  expect(f.read().chapters[0]!.screens[0]!.overlays.filter(o=>o.type!=='text').map(o=>JSON.stringify(o))).toEqual(f.legacy);
 }finally{f.doc.destroy();}
});

test('whole Draft copying preserves arbitrary Note XML and remaps only own identity/owner',()=>{
 const f=fixture(),copyDoc=new Y.Doc();try{
  const result=buildDuplicateDraft(Y.encodeStateAsUpdate(f.doc),'Independent Demo');if(result.canonical.kind!=='demo')throw Error('Demo required');Y.applyUpdate(copyDoc,result.state);
  const screen=result.canonical.chapters[0]!.screens[0]!,note=screen.overlays.at(-1)!;if(note.type!=='text')throw Error('Note required');
  expect(note).toEqual({...f.note,id:note.id});expect(note.id).not.toBe(f.id);
  const stored=(copyDoc.getMap('draft').get('overlays') as Y.Map<Y.Map<unknown>>).get(note.id)!;expect(stored.get('screenId')).toBe(screen.id);expect(stored.get('deleted')).toBe(false);
  for(const key of ['title','body','rect'])expect(stored.get(key)).not.toBe(f.map.get(key));
  const xml=stored.get('body') as Y.XmlFragment;((xml.get(0) as Y.XmlElement).get(0) as Y.XmlText).delete(0,1);
  expect(noteOf(f.read(),f.id)).toEqual(f.note);expect(f.read().chapters[0]!.screens[0]!.overlays.filter(o=>o.type!=='text').map(o=>JSON.stringify(o))).toEqual(f.legacy);
 }finally{copyDoc.destroy();f.doc.destroy();}
});

test('image and parent hide/restore retain Note fragment, rich descendants, labels and rectangle',()=>{
 const f=fixture();try{
  const body=f.body,nodes=descendants(body),title=f.map.get('title'),rect=f.map.get('rect'),before=f.read().chapters[0]!.screens[0]!;
  const replacement=replaceDemoScreenImage(f.doc,f.screenId,before,{assetId:createId(),altText:'Replacement',width:600,height:800,fit:'contain',keepGuides:false},{});
  expect(replacement.after.overlays).toEqual([]);expect(f.map.get('deleted')).toBe(true);
  restoreDemoScreenImage(f.doc,f.screenId,replacement.after,before,{});expect(noteOf(f.read(),f.id)).toEqual(f.note);
  const screenPlacement={chapterId:f.chapterId,previousScreenId:null,nextScreenId:null};deleteDemoScreen(f.doc,f.screenId,screenPlacement,{});expect(f.read().chapters[0]!.screens).toEqual([]);restoreDeletedDemoScreen(f.doc,f.screenId,screenPlacement,{});
  const other=createId();createDemoChapter(f.doc,other,{title:'Empty destination'},{previousChapterId:f.chapterId,nextChapterId:null},{});
  const chapterPlacement={previousChapterId:null,nextChapterId:other};deleteDemoChapter(f.doc,f.chapterId,chapterPlacement,{});expect(f.read().chapters.map(c=>c.id)).toEqual([other]);restoreDeletedDemoChapter(f.doc,f.chapterId,chapterPlacement,{});
  expect(noteOf(f.read(),f.id)).toEqual(f.note);expect(f.map.get('title')).toBe(title);expect(f.map.get('body')).toBe(body);expect(f.map.get('rect')).toBe(rect);descendants(body).forEach((node,i)=>expect(node).toBe(nodes[i]));
  expect(f.read().chapters[0]!.screens[0]!.overlays.filter(o=>o.type!=='text').map(o=>JSON.stringify(o))).toEqual(f.legacy);
 }finally{f.doc.destroy();}
});

test('Notes supply no navigation edge or Finish and readiness checks only their name',()=>{
 const f=fixture();try{
  expect(demoNavigation(f.read())).toEqual(demoNavigation(f.baseline));expect(()=>resolveDemoGuideDestination(f.read(),f.id)).toThrow('no destination');
  const noteOnly=f.read();noteOnly.chapters[0]!.screens[0]!.overlays=[noteOf(noteOnly,f.id)];
  expect(demoNavigation(noteOnly)).toMatchObject({next:[],destinations:[],reachableFinish:false});
  expect(demoPublicationReadiness(f.read()).issues).toEqual(demoPublicationReadiness(f.baseline).issues);
  const invalid=f.read();noteOf(invalid,f.id).title=' ';
  expect(demoPublicationReadiness(invalid).issues).toContainEqual({code:'text-title-required',location:{field:'title',chapterId:f.chapterId,screenId:f.screenId,overlayId:f.id}});
 }finally{f.doc.destroy();}
});

test('Screen insertion inverses ignore passive Notes when checking terminal Next constraints',()=>{
 const f=fixture();try{
  const source=f.read().chapters[0]!.screens[0]!,copyId=createId();duplicateDemoScreen(f.doc,copyId,f.screenId,source.overlays.map(()=>createId()),{chapterId:f.chapterId,previousScreenId:f.screenId,nextScreenId:null},{});
  const placement={chapterId:f.chapterId,previousScreenId:f.screenId,nextScreenId:null};
  removeDemoScreen(f.doc,copyId,placement,{});expect(f.read().chapters[0]!.screens.map(s=>s.id)).toEqual([f.screenId]);
  restoreDemoScreen(f.doc,copyId,placement,{});expect(f.read().chapters[0]!.screens.map(s=>s.id)).toEqual([f.screenId,copyId]);expect(noteOf(f.read(),f.id)).toEqual(f.note);
 }finally{f.doc.destroy();}
});
