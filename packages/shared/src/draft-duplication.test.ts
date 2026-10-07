import { requireGuide } from './test-demo-guide';
import { expect, test } from 'bun:test';
import * as Y from 'yjs';
import { buildDuplicateDraft } from './draft-duplication';
import { buildBlankDraft, buildCaptureDraft, decodeDraft } from './draft';
import { createId, createDocumentText, createDocumentCallout, createDocumentHeader, createDocumentDivider,
  createDocumentGif, createDocumentSection, removeDocumentSection, createDocumentStep, createDemoChapter, createDemoGuide,
  deleteDemoScreen, deleteDemoGuide, demoScreenPlacement } from './index';
import { DRAFT_MAX_CANONICAL_BYTES, DRAFT_MAX_STATE_BYTES, DraftValidationError } from './draft-validation';
import type { DemoDraft, DemoGuideDestination, DocumentDraft } from './draft-types';

function write(map:Y.Map<unknown>,key:string,value:string){const text=map.get(key) as Y.Text;text.delete(0,text.length);text.insert(0,value);}
function rich(body:Y.XmlFragment,plain?:string){
  body.delete(0,body.length);const p=new Y.XmlElement('paragraph'),text=new Y.XmlText();
  text.insert(0,plain??'  Bold 🐙  ',plain?undefined:{bold:{}});p.insert(0,[text]);
  if(plain===undefined){const link=new Y.XmlText();link.insert(0,' Link ',{link:{href:'https://example.test/path?q=1',target:'_blank',rel:'noopener noreferrer nofollow',class:null,title:null}});p.insert(1,[new Y.XmlElement('hardBreak'),link]);const list=new Y.XmlElement('orderedList');list.setAttribute('start',3 as unknown as string);const item=new Y.XmlElement('listItem'),line=new Y.XmlElement('paragraph'),italic=new Y.XmlText();italic.insert(0,' List ',{italic:{}});line.insert(0,[italic]);item.insert(0,[line]);list.insert(0,[item]);body.insert(0,[p,list]);}
  else body.insert(0,[p]);
}
const state=(doc:Y.Doc)=>Y.encodeStateAsUpdate(doc);
function documentFixture(){
  const doc=new Y.Doc();Y.applyUpdate(doc,buildCaptureDraft('document','Document','  Summary  ',[{assetId:createId(),width:800,height:600,instruction:'Step',altText:'Image',sourceUrl:'https://example.test/source',click:{x:.2,y:.3}}]).state);
  const root=doc.getMap('draft'),blocks=root.get('blocks') as Y.Map<Y.Map<unknown>>;
  const draft=()=>decodeDraft(state(doc)) as DocumentDraft,sectionId=draft().sections[0]!.id,stepId=draft().sections[0]!.blocks[0]!.id;
  const step=blocks.get(stepId)!;write(step,'title','  Saved Step 🐙  ');write(step,'altText','  Image  ');rich(step.get('body') as Y.XmlFragment);step.set('deleted',false);step.set('decorative',true);step.set('crop',{x:.1,y:.2,width:.8,height:.6});
  (step.get('annotations') as Y.Array<unknown>).push([{id:createId(),type:'arrow',x:.1,y:.2,endX:.8,endY:.7,label:'  Arrow  '}]);
  const gap=()=>({sectionId,previousBlockId:draft().sections[0]!.blocks.at(-1)!.id,nextBlockId:null});
  for(const kind of ['text','tip','alert','header','divider','gif'] as const){const id=createId();if(kind==='text')createDocumentText(doc,id,gap(),{});else if(kind==='tip'||kind==='alert')createDocumentCallout(doc,id,kind,gap(),{});else if(kind==='header'){createDocumentHeader(doc,id,'Header',gap(),{});write(blocks.get(id)!,'title','  Header  ');}else if(kind==='divider')createDocumentDivider(doc,id,gap(),{});else createDocumentGif(doc,id,{assetId:createId(),altText:'',decorative:true},gap(),{});if(['text','tip','alert'].includes(kind))rich(blocks.get(id)!.get('body') as Y.XmlFragment);}
  const emptyId=createId();createDocumentSection(doc,emptyId,'Empty',{previousSectionId:sectionId,nextSectionId:null},{});
  const hiddenId=createId();createDocumentSection(doc,hiddenId,'Hidden',{previousSectionId:emptyId,nextSectionId:null},{});removeDocumentSection(doc,hiddenId,{previousSectionId:emptyId,nextSectionId:null},{});
  return {doc,root,blocks,draft,sectionId,stepId,hiddenId};
}

test('whole Document clone preserves all seven payload kinds and rich native values with independent identities',()=>{
  const f=documentFixture(),copyDoc=new Y.Doc();
  try{
    const source=state(f.doc),before=f.root.toJSON(),original=f.draft();const copy=buildDuplicateDraft(source,'  New Document  ');Y.applyUpdate(copyDoc,copy.state);
    expect(copy.canonical.kind).toBe('document');if(copy.canonical.kind!=='document')throw Error('Wrong kind');
    expect(copy.canonical.title).toBe('New Document');expect(copy.canonical.summary).toBe('  Summary  ');expect(copy.canonical.sections).toHaveLength(2);expect(copy.canonical.sections[1]!.blocks).toEqual([]);
    expect(copy.canonical.sections[0]!.blocks.map(block=>block.type)).toEqual(['step','text','tip','alert','header','divider','gif']);
    const newRoot=copyDoc.getMap('draft'),newBlocks=newRoot.get('blocks') as Y.Map<Y.Map<unknown>>;expect(newRoot.get('sections')).not.toBe(f.root.get('sections'));
    for(let i=0;i<original.sections[0]!.blocks.length;i++){
      const old=original.sections[0]!.blocks[i]!,fresh=copy.canonical.sections[0]!.blocks[i]!;expect(fresh.id).not.toBe(old.id);
      const expected=structuredClone(old);expected.id=fresh.id;
      if(expected.type==='step'&&fresh.type==='step'){expect(fresh.annotations[0]!.id).not.toBe(expected.annotations[0]!.id);expected.annotations[0]!.id=fresh.annotations[0]!.id;}
      expect(fresh).toEqual(expected);const oldMap=f.blocks.get(old.id)!,newMap=newBlocks.get(fresh.id)!;expect(newMap.has('deleted')).toBe(false);
      for(const key of oldMap.keys())if(oldMap.get(key) instanceof Y.AbstractType){expect(newMap.get(key)).not.toBe(oldMap.get(key));}
      if(newMap.has('body'))expect((newMap.get('body') as Y.XmlFragment).toJSON()).toEqual((oldMap.get('body') as Y.XmlFragment).toJSON());
    }
    expect((newRoot.get('sections') as Y.Map<unknown>).has(f.hiddenId)).toBe(false);
    const newStep=newBlocks.get(copy.canonical.sections[0]!.blocks[0]!.id)!;write(newStep,'title','Copy edit');rich(newStep.get('body') as Y.XmlFragment,'Changed copy');
    expect(f.root.toJSON()).toEqual(before);expect(state(f.doc)).toEqual(source);expect(source).toEqual(state(f.doc));
    expect(decodeDraft(copy.state)).toEqual(copy.canonical); // Caller edits cannot mutate returned bytes/projection.
  }finally{f.doc.destroy();copyDoc.destroy();}
});

function demoFixture(){
  const doc=new Y.Doc();Y.applyUpdate(doc,buildCaptureDraft('demo','Demo','Summary',[0,1,2].map(i=>({assetId:createId(),width:800,height:600,instruction:`Screen ${i}`,altText:'Image',sourceUrl:null,click:{x:.2,y:.3}}))).state);
  const root=doc.getMap('draft'),screens=root.get('screens') as Y.Map<Y.Map<unknown>>,guides=root.get('overlays') as Y.Map<Y.Map<unknown>>,chapters=root.get('chapters') as Y.Map<Y.Map<unknown>>;
  const draft=()=>decodeDraft(state(doc)) as DemoDraft,initial=draft(),firstChapter=initial.chapters[0]!.id,[first,second,hidden]=initial.chapters[0]!.screens;
  const later=createId();createDemoChapter(doc,later,{title:'Later'},{previousChapterId:firstChapter,nextChapterId:null},{});
  const empty=createId();createDemoChapter(doc,empty,{title:'Empty'},{previousChapterId:later,nextChapterId:null},{});
  const firstOrder=chapters.get(firstChapter)!.get('screenOrder') as Y.Array<string>;firstOrder.delete(1,1);(chapters.get(later)!.get('screenOrder') as Y.Array<string>).push([second!.id]);
  deleteDemoScreen(doc,hidden!.id,demoScreenPlacement(draft(),hidden!.id),{});
  const missingScreen=createId(),missingChapter=createId();
  const destinations:DemoGuideDestination[]=[{type:'screen',screenId:first!.id},{type:'screen',screenId:second!.id},{type:'chapter',chapterId:later},{type:'chapter',chapterId:firstChapter},{type:'screen',screenId:hidden!.id},{type:'screen',screenId:missingScreen},{type:'chapter',chapterId:missingChapter},{type:'url',url:'https://example.test/path?q=1#x'},{type:'next'},{type:'finish'}];
  const firstGuide=requireGuide(first!.overlays[0]!).id;guides.get(firstGuide)!.set('destination',new Y.Map(Object.entries(destinations[0]!)));write(guides.get(firstGuide)!,'title','  Guide  ');guides.get(firstGuide)!.set('body',new Y.Text('  Guide body\n🐙  '));guides.get(firstGuide)!.set('bubblePlacement','left');guides.get(firstGuide)!.set('pointerVisible',false);
  let previous=firstGuide;for(const destination of destinations.slice(1)){const id=createId();createDemoGuide(doc,id,{title:'Guide',accessibleText:'Read',point:{x:.2,y:.3},destination},{screenId:first!.id,previousGuideId:previous,nextGuideId:null},{});previous=id;}
  const hiddenGuide=createId();createDemoGuide(doc,hiddenGuide,{title:'Hidden',accessibleText:'Hidden',point:{x:.1,y:.1},destination:{type:'finish'}},{screenId:first!.id,previousGuideId:previous,nextGuideId:null},{});deleteDemoGuide(doc,hiddenGuide,{screenId:first!.id,previousGuideId:previous,nextGuideId:null},{});
  screens.get(first!.id)!.set('crop',{x:.1,y:.2,width:.8,height:.6});write(screens.get(first!.id)!,'title','  Screen  ');write(chapters.get(firstChapter)!,'title','  Chapter  ');
  return {doc,root,draft,first:first!.id,second:second!.id,hidden:hidden!.id,hiddenGuide,missingScreen,missingChapter};
}
test('whole Demo remaps self, cross-Chapter and Chapter jumps globally without repairing hidden/missing targets',()=>{
  const f=demoFixture(),copyDoc=new Y.Doc();
  try{
    const source=state(f.doc),before=f.root.toJSON(),original=f.draft();const result=buildDuplicateDraft(source,'Copy');Y.applyUpdate(copyDoc,result.state);if(result.canonical.kind!=='demo')throw Error('Wrong kind');
    const copy=result.canonical,[firstChapter,later,empty]=copy.chapters,[first]=firstChapter!.screens,[second]=later!.screens;
    const originalFirst=original.chapters[0]!.screens[0]!;
    if(!first||'cardKind' in first||'cardKind' in originalFirst)throw Error('Expected screenshots');
    expect(empty!.screens).toEqual([]);expect(first.title).toBe('  Screen  ');expect(firstChapter!.title).toBe('  Chapter  ');expect(first.crop).toEqual(originalFirst.crop);expect(first.assetId).toBe(originalFirst.assetId);
    expect(first!.overlays.map(guide=>{if(guide.type!=="guide")throw Error("Guide required");return guide.destination;})).toEqual([{type:'screen',screenId:first!.id},{type:'screen',screenId:second!.id},{type:'chapter',chapterId:later!.id},{type:'chapter',chapterId:firstChapter!.id},{type:'screen',screenId:f.hidden},{type:'screen',screenId:f.missingScreen},{type:'chapter',chapterId:f.missingChapter},{type:'url',url:'https://example.test/path?q=1#x'},{type:'next'},{type:'finish'}]);
    const root=copyDoc.getMap('draft'),guides=root.get('overlays') as Y.Map<Y.Map<unknown>>;
    expect((root.get('screens') as Y.Map<unknown>).size).toBe(2);expect(guides.size).toBe(11);expect(guides.has(f.hiddenGuide)).toBe(false);
    for(const [id,guide] of guides){expect(guide.has('screenId')).toBe(false);expect(guide.has('deleted')).toBe(false);expect((f.root.get('overlays') as Y.Map<unknown>).has(id)).toBe(false);}
    expect(requireGuide(first!.overlays[0]!).appearance).toEqual({placement:'left',pointerVisible:false});expect(requireGuide(first!.overlays[1]!).appearance).toBeUndefined();expect(requireGuide(first!.overlays[0]!).body).toBe('  Guide body\n🐙  ');
    write(guides.get(requireGuide(first!.overlays[0]!).id)!,'body','Copy-only prose');expect(f.root.toJSON()).toEqual(before);expect(state(f.doc)).toEqual(source);
  }finally{f.doc.destroy();copyDoc.destroy();}
});

test('allocator rejects old visible, hidden, annotation and missing-target IDs and repeated or invalid IDs atomically',()=>{
  const d=documentFixture(),demo=demoFixture();try{
    for(const id of [d.sectionId,d.stepId,d.hiddenId,(d.draft().sections[0]!.blocks[0] as {annotations:{id:string}[]}).annotations[0]!.id,demo.hidden,demo.hiddenGuide,demo.missingScreen,demo.missingChapter]){
      const source=state(id===d.sectionId||id===d.stepId||id===d.hiddenId||id===(d.draft().sections[0]!.blocks[0] as {annotations:{id:string}[]}).annotations[0]!.id?d.doc:demo.doc),before=source.slice();expect(()=>buildDuplicateDraft(source,'Copy',()=>id)).toThrow(DraftValidationError);expect(source).toEqual(before);
    }
    for(const allocator of [()=>'',()=> '8'+'0'.repeat(25),()=> '0000000000000000000000000a',(()=>{const id=createId();return ()=>id;})()])expect(()=>buildDuplicateDraft(state(d.doc),'Copy',allocator)).toThrow(DraftValidationError);
  }finally{d.doc.destroy();demo.doc.destroy();}
});
test('blank copies retain one independent empty Section/Chapter and validate new title exactly like blank creation',()=>{
  for(const kind of ['document','demo'] as const){const original=buildBlankDraft(kind,'Original','');const copy=buildDuplicateDraft(original.state,'  Copy  ');expect(copy.canonical.title).toBe('Copy');if(copy.canonical.kind==='document')expect(copy.canonical.sections[0]!.blocks).toEqual([]);else expect(copy.canonical.chapters[0]!.screens).toEqual([]);for(const title of ['', '   ','x'.repeat(256),'bad\0title'])expect(()=>buildDuplicateDraft(original.state,title)).toThrow(DraftValidationError);}
});
test('full hidden native source validation precedes allocation and malformed/oversize bytes cannot clone',()=>{
  const f=documentFixture();try{
    const sections=f.root.get('sections') as Y.Map<Y.Map<unknown>>;sections.get(f.hiddenId)!.set('unexpected','secret');let allocated=0;
    expect(()=>buildDuplicateDraft(state(f.doc),'Copy',()=>{allocated++;return createId();})).toThrow(DraftValidationError);expect(allocated).toBe(0);
    for(const source of [new Uint8Array(),new Uint8Array([1,2,3]),new Uint8Array(DRAFT_MAX_STATE_BYTES+1)])expect(()=>buildDuplicateDraft(source,'Copy')).toThrow(DraftValidationError);
  }finally{f.doc.destroy();}
});
test('larger new title cannot bypass the final canonical byte budget',()=>{
  const doc=new Y.Doc();Y.applyUpdate(doc,buildBlankDraft('document','A','').state);
  try{
    const root=doc.getMap('draft'),blocks=root.get('blocks') as Y.Map<Y.Map<unknown>>,sectionId=(decodeDraft(state(doc)) as DocumentDraft).sections[0]!.id;let previous:string|null=null;const ids:string[]=[];
    for(let i=0;i<11;i++){const id=createId();createDocumentText(doc,id,{sectionId,previousBlockId:previous,nextBlockId:null},{});previous=id;ids.push(id);}
    for(const id of ids.slice(0,10))rich(blocks.get(id)!.get('body') as Y.XmlFragment,'x'.repeat(100000));
    const remaining=DRAFT_MAX_CANONICAL_BYTES-50-new TextEncoder().encode(JSON.stringify(decodeDraft(state(doc)))).length;rich(blocks.get(ids[10]!)!.get('body') as Y.XmlFragment,'y'.repeat(remaining));
    const source=state(doc);expect(()=>decodeDraft(source)).not.toThrow();expect(()=>buildDuplicateDraft(source,'z'.repeat(255))).toThrow(DraftValidationError);expect(state(doc)).toEqual(source);
  }finally{doc.destroy();}
});

test('a Screen reference to a visible Chapter remains literal missing rather than becoming a different wrong-kind target',()=>{
  const f=demoFixture();try{
    const original=f.draft(),chapterId=original.chapters[0]!.id,guideId=requireGuide(original.chapters[0]!.screens[0]!.overlays[0]!).id;
    const guides=f.root.get('overlays') as Y.Map<Y.Map<unknown>>;
    guides.get(guideId)!.set('destination',new Y.Map([['type','screen'],['screenId',chapterId]]));
    const result=buildDuplicateDraft(state(f.doc),'Copy');if(result.canonical.kind!=='demo')throw Error('Wrong kind');
    expect(requireGuide(result.canonical.chapters[0]!.screens[0]!.overlays[0]!).destination).toEqual({type:'screen',screenId:chapterId});
  }finally{f.doc.destroy();}
});

test('hidden populated Sections and their annotation IDs are validated/reserved but never copied',()=>{
  const f=documentFixture();try{
    const parent=f.draft().sections[1]!.id,hiddenStep=createId(),hiddenMark=createId();
    createDocumentStep(f.doc,hiddenStep,'Hidden Step',{sectionId:parent,previousBlockId:null,nextBlockId:null},{});
    const node=f.blocks.get(hiddenStep)!;node.set('assetId',createId());write(node,'altText','Hidden image');
    (node.get('annotations') as Y.Array<unknown>).push([{id:hiddenMark,type:'box',x:.1,y:.1,width:.2,height:.2,label:'Hidden box'}]);
    removeDocumentSection(f.doc,parent,{previousSectionId:f.sectionId,nextSectionId:null},{});
    const source=state(f.doc),before=f.root.toJSON();
    for(const id of [hiddenStep,hiddenMark])expect(()=>buildDuplicateDraft(source,'Copy',()=>id)).toThrow(DraftValidationError);
    const copy=buildDuplicateDraft(source,'Copy');if(copy.canonical.kind!=='document')throw Error('Wrong kind');
    expect(copy.canonical.sections).toHaveLength(1);expect(copy.canonical.sections[0]!.blocks).toHaveLength(7);expect(f.root.toJSON()).toEqual(before);expect(state(f.doc)).toEqual(source);
    (node.get('annotations') as Y.Array<unknown>).push([{id:createId(),type:'box',x:2,y:0,width:.2,height:.2,label:'Invalid hidden geometry'}]);
    expect(()=>buildDuplicateDraft(state(f.doc),'Copy')).toThrow(DraftValidationError);
  }finally{f.doc.destroy();}
});

test.each(['structs','delete-set'] as const)('otherwise valid Draft bytes with unresolved Yjs %s dependencies cannot clone',(kind)=>{
  const base=buildBlankDraft('document','Original','').state;
    const writer=new Y.Doc(),probe=new Y.Doc();
    try{
      Y.applyUpdate(writer,base);
      const title=writer.getMap('draft').get('title') as Y.Text;
      title.insert(0,'First dependency ');
      const vector=Y.encodeStateVector(writer);
      if(kind==='structs')title.insert(0,'Later dependent ');
      else title.delete(0,'First dependency '.length);
      // The inserted writer struct is deliberately absent. This is a real Yjs
      // dependent delta, not malformed bytes or a mock of the decoder/store.
      const incomplete=Y.mergeUpdates([base,Y.encodeStateAsUpdate(writer,vector)]);
      Y.applyUpdate(probe,incomplete);
      expect(kind==='structs'?probe.store.pendingStructs:probe.store.pendingDs).not.toBeNull();
      expect(decodeDraft(incomplete)).toEqual(decodeDraft(base));
      expect(()=>buildDuplicateDraft(incomplete,'Copy')).toThrow(DraftValidationError);
    }finally{writer.destroy();probe.destroy();}
});
