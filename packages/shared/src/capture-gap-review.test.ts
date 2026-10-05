import { expect, test } from 'bun:test';
import * as Y from 'yjs';
import { ulid } from 'ulid';
import { buildBlankDraft, buildCaptureDraft, decodeDraft } from './draft';
import type { CaptureDraftInput } from './draft-types';
import { DraftValidationError } from './draft-validation';
import { DocumentMoveConflict } from './document-ordering';
import { createDocumentSection, removeDocumentSection } from './document-section-lifecycle';
import { describeCaptureGap } from './capture-gap-review';
const action = (instruction: string): CaptureDraftInput => ({ assetId: ulid(), width: 800, height: 600, instruction,
  altText: 'Source image', sourceUrl: 'https://example.test/source', click: { x: .5, y: .5 } });

test('one Document gap review retains exact native titles and numbering while excluding private payloads', () => {
  const base = buildCaptureDraft('document','Source title','Private summary',[action('Before'),action('After')]);
  const doc = new Y.Doc(); Y.applyUpdate(doc,base.state);
  try {
    const draft = decodeDraft(base.state); if (draft.kind !== 'document') throw Error('Expected Document');
    const section = draft.sections[0]!, [previous,next] = section.blocks;
    const blocks = doc.getMap('draft').get('blocks') as Y.Map<Y.Map<unknown>>;
    const title = blocks.get(previous!.id)!.get('title') as Y.Text; title.delete(0,title.length); title.insert(0,'  Native padded title  ');
    const state = Y.encodeStateAsUpdate(doc), snapshot = new Uint8Array(state);
    const review = describeCaptureGap(state,'document',{sectionId:section.id,previousBlockId:previous!.id,nextBlockId:next!.id});
    expect(review).toEqual({ kind:'document', parent:{id:section.id,title:'Workflow',position:1},position:2,
      previous:{id:previous!.id,type:'step',title:'  Native padded title  ',position:1,ordinal:1},
      next:{id:next!.id,type:'step',title:'After',position:2,ordinal:2} });
    expect(JSON.stringify(review)).not.toContain('Private summary'); expect(JSON.stringify(review)).not.toContain('assetId');
    expect(JSON.stringify(review)).not.toContain('sourceUrl'); expect(state).toEqual(snapshot);
    expect(blocks.get(previous!.id)!.get('title')).toBe(title);
  } finally { doc.destroy(); }
});

test('both kinds describe exact empty, beginning and end gaps without adding fallback targets', () => {
  for (const kind of ['document','demo'] as const) {
    for (const actions of [[],[action('First'),action('Last')]]) {
      const base = actions.length ? buildCaptureDraft(kind,'Target','',actions) : buildBlankDraft(kind,'Target','');
      const draft = decodeDraft(base.state);
      const parent = draft.kind === 'document' ? draft.sections[0]! : draft.chapters[0]!;
      const ids = draft.kind === 'document' ? draft.sections[0]!.blocks.map(b=>b.id) : draft.chapters[0]!.screens.map(s=>s.id);
      for (const index of [0,ids.length]) {
        const previous = ids[index-1] ?? null, next = ids[index] ?? null;
        const placement = kind === 'document' ? {sectionId:parent.id,previousBlockId:previous,nextBlockId:next} : {chapterId:parent.id,previousScreenId:previous,nextScreenId:next};
        const review = describeCaptureGap(base.state,kind,placement);
        expect(review.parent.id).toBe(parent.id); expect(review.position).toBe(index+1);
        expect(review.previous?.id ?? null).toBe(previous); expect(review.next?.id ?? null).toBe(next);
        if (ids.length) expect(review.previous?.ordinal ?? review.next?.ordinal).toBe(index === 0 ? 1 : 2);
      }
    }
  }
});

test('Demo middle review copies Screen labels only and never changes existing Guide destinations', () => {
  const base = buildCaptureDraft('demo','Demo target','',[action('One'),action('Two')]);
  const draft = decodeDraft(base.state); if (draft.kind !== 'demo') throw Error('Expected Demo');
  const chapter = draft.chapters[0]!, [previous,next] = chapter.screens, before = JSON.stringify(draft);
  expect(describeCaptureGap(base.state,'demo',{chapterId:chapter.id,previousScreenId:previous!.id,nextScreenId:next!.id})).toEqual({kind:'demo',parent:{id:chapter.id,title:'Workflow',position:1},position:2,
    previous:{id:previous!.id,type:'screen',title:'One',position:1,ordinal:1},next:{id:next!.id,type:'screen',title:'Two',position:2,ordinal:2}});
  expect(JSON.stringify(decodeDraft(base.state))).toBe(before);
});

test('wrong-kind, malformed and stale parent/neighbor gaps reject instead of describing a different position', () => {
  const base = buildCaptureDraft('document','Target','',[action('First'),action('Second')]);
  const draft = decodeDraft(base.state); if (draft.kind !== 'document') throw Error('Expected Document');
  const section=draft.sections[0]!, [previous,next]=section.blocks;
  const placement={sectionId:section.id,previousBlockId:previous!.id,nextBlockId:next!.id};
  expect(()=>describeCaptureGap(base.state,'demo',{chapterId:section.id,previousScreenId:previous!.id,nextScreenId:next!.id})).toThrow(DraftValidationError);
  expect(()=>describeCaptureGap(base.state,'document',{...placement,fallback:'append'})).toThrow(DraftValidationError);
  for(const bad of [{...placement,sectionId:ulid()},{...placement,previousBlockId:null},{...placement,nextBlockId:ulid()}])
    expect(()=>describeCaptureGap(base.state,'document',bad)).toThrow(DocumentMoveConflict);
  const doc=new Y.Doc();Y.applyUpdate(doc,base.state);
  try {
    const parent=(doc.getMap('draft').get('sections') as Y.Map<Y.Map<unknown>>).get(section.id)!;
    const order=parent.get('blockOrder') as Y.Array<string>;
    (doc.getMap('draft').get('blocks') as Y.Map<Y.Map<unknown>>).get(previous!.id)!.set('deleted',true);order.delete(0,1);
    expect(()=>describeCaptureGap(Y.encodeStateAsUpdate(doc),'document',placement)).toThrow(DocumentMoveConflict);
    const remaining=ulid();createDocumentSection(doc,remaining,'Remaining',{previousSectionId:section.id,nextSectionId:null},{});
    removeDocumentSection(doc,section.id,{previousSectionId:null,nextSectionId:remaining},{});
    expect(()=>describeCaptureGap(Y.encodeStateAsUpdate(doc),'document',{...placement,previousBlockId:null})).toThrow(DocumentMoveConflict);
  } finally {doc.destroy();}
});

test('global Step numbering crosses Sections while untitled structural neighbors keep their own block positions', () => {
  const base=buildCaptureDraft('document','Target','',[action('One'),action('Two'),action('Three')]);
  const doc=new Y.Doc();Y.applyUpdate(doc,base.state);
  try {
    const draft=decodeDraft(base.state);if(draft.kind!=='document')throw Error('Expected Document');
    const first=draft.sections[0]!, third=first.blocks[2]!, secondId=ulid(), dividerId=ulid();
    createDocumentSection(doc,secondId,'  Second Section  ',{previousSectionId:first.id,nextSectionId:null},{});
    const root=doc.getMap('draft'), sections=root.get('sections') as Y.Map<Y.Map<unknown>>, blocks=root.get('blocks') as Y.Map<Y.Map<unknown>>;
    const firstOrder=sections.get(first.id)!.get('blockOrder') as Y.Array<string>, secondOrder=sections.get(secondId)!.get('blockOrder') as Y.Array<string>;
    doc.transact(()=>{
      firstOrder.delete(2,1);
      blocks.set(dividerId,new Y.Map<unknown>([['id',dividerId],['type','divider'],['deleted',false]]));
      secondOrder.push([dividerId,third.id]);
    },{});
    const state=Y.encodeStateAsUpdate(doc);
    const review=describeCaptureGap(state,'document',{sectionId:secondId,previousBlockId:dividerId,nextBlockId:third.id});
    expect(review).toEqual({kind:'document',parent:{id:secondId,title:'Second Section',position:2},position:2,
      previous:{id:dividerId,type:'divider',title:null,position:1,ordinal:null},next:{id:third.id,type:'step',title:'Three',position:2,ordinal:3}});
    expect(Y.encodeStateAsUpdate(doc)).toEqual(state);
  } finally {doc.destroy();}
});
