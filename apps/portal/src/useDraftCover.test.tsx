import { expect, test } from 'bun:test';
import { useRef } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import * as Y from 'yjs';
import { ActorDraftUndo, buildBlankDraft, createId } from '@ossie/shared';
import { createDraftCoverActions } from './draft-cover-actions';
import { useDraftCover } from './useDraftCover';
import { DraftCoverEditor } from './DraftCoverEditor';
function fixture() {
  const doc=new Y.Doc(); Y.applyUpdate(doc,buildBlankDraft('document','Cover test','').state);
  const undo=new ActorDraftUndo(doc); let flushes=0;
  const room={content:{id:createId(),generation:1},doc,undo,denied:false,stale:false,history:{busy:false},nativeMetadataReady:()=>true,
    provider:{unsyncedChanges:0,flushPendingUpdates(){flushes++;}},steps:{view:{pending:false,unknown:false,conflict:false,error:''}}};
  const actions=createDraftCoverActions(()=>room);
  return {doc,undo,room,actions,flushes:()=>flushes,close(){undo.destroy();doc.destroy();}};
}
function exercise(actions: ReturnType<typeof createDraftCoverActions>, step:(hook:ReturnType<typeof useDraftCover>)=>void) {
  function Harness(){const hook=useDraftCover(actions),ran=useRef(false);if(!ran.current){ran.current=true;step(hook);}return <span>{hook.pending?'dirty':'clean'}</span>;}
  return renderToStaticMarkup(<Harness/>);
}
test('typing and choosing remain local; original image readiness fences Apply, then one grouped cover writes',()=>{
 const f=fixture(),id=createId();try{const html=exercise(f.actions,h=>{
   h.selectAsset(id);h.changeAltText('  Literal cover description  ');
   expect(f.actions.getCover()!.value).toBeNull();expect(f.flushes()).toBe(0);
   expect(h.apply()).toBe(false);expect(h.apply(createId())).toBe(false);expect(f.flushes()).toBe(0);
   expect(h.apply(id)).toBe(true);expect(f.actions.getCover()!.value).toEqual({assetId:id,altText:'  Literal cover description  '});
 });expect(html).toContain('clean');expect(f.flushes()).toBe(1);expect(f.undo.manager.undoStack).toHaveLength(1);}finally{f.close();}
});
test('Clear works without original image loading and inverse retains the original literal',()=>{
 const f=fixture(),saved={assetId:createId(),altText:'Saved description'};try{
  f.actions.editCover(f.actions.getCover()!,saved);
  exercise(f.actions,h=>{h.clear();expect(h.apply()).toBe(true);});
  expect(f.actions.getCover()!.value).toBeNull();f.undo.undo();expect(f.actions.getCover()!.value).toEqual(saved);
 }finally{f.close();}
});
test('equal peer ownership change requires fresh review and preserves the local proposal',()=>{
 const f=fixture(),id=createId(),peer=new Y.Doc();try{
  exercise(f.actions,h=>{h.selectAsset(id);h.changeAltText('My description');Y.applyUpdate(peer,Y.encodeStateAsUpdate(f.doc));peer.getMap('draft').set('cover',null);Y.applyUpdate(f.doc,Y.encodeStateAsUpdate(peer),{});
   expect(h.apply(id)).toBe(false);expect(f.flushes()).toBe(0);h.reviewCurrent();expect(h.apply(id)).toBe(true);
  });expect(f.actions.getCover()!.value).toEqual({assetId:id,altText:'My description'});
 }finally{peer.destroy();f.close();}
});
test('invalid informative description stays local; decorative keeps the literal and generation change cannot rebase',()=>{
 const f=fixture(),id=createId();try{exercise(f.actions,h=>{h.selectAsset(id);expect(h.apply(id)).toBe(false);h.changeDecorative(true);f.room.content.generation=2;h.reviewCurrent();expect(h.apply(id)).toBe(false);expect(f.flushes()).toBe(0);});}finally{f.close();}
});
for(const mode of ['content','actor','room'] as const)test(`${mode} retirement masks old proposal before effects or mutation`,()=>{
 const f=fixture(),id=createId();let renders=0;try{
  function Harness(){renders++;if(renders===2){if(mode==='content')f.room.content.id=createId();else if(mode==='room')f.room.doc=new Y.Doc();}
   const h=useDraftCover(f.actions,{scopeKey:mode==='actor'&&renders>1?'new actor':'original actor'});
   const done=useRef(false);if(!done.current){done.current=true;h.selectAsset(id);h.changeAltText('Private old proposal');}
   if(renders>1){expect(h.pending).toBe(false);expect(h.proposal).toBeNull();expect(h.hasProposals()).toBe(false);}
   return <span>{h.proposal?.value?.altText??'No proposal'}</span>;
  }
  if(mode==='room'){
   // Replace the retained room's native document with a valid new room, not malformed state.
   const replacement=new Y.Doc();Y.applyUpdate(replacement,Y.encodeStateAsUpdate(f.doc));
   const actions={...f.actions,getCover(){if(renders>=2&&f.room.doc!==replacement)f.room.doc=replacement;return f.actions.getCover();}};
   function RoomHarness(){renders++;const h=useDraftCover(actions),done=useRef(false);if(!done.current){done.current=true;h.selectAsset(id);h.changeAltText('Private old proposal');}
    if(renders>1){expect(h.pending).toBe(false);expect(h.proposal).toBeNull();expect(h.hasProposals()).toBe(false);}return <span>{h.proposal?.value?.altText??'No proposal'}</span>;}
   expect(renderToStaticMarkup(<RoomHarness/>)).toContain('No proposal');replacement.destroy();
  }else expect(renderToStaticMarkup(<Harness/>)).toContain('No proposal');
  expect(f.flushes()).toBe(0);
 }finally{f.close();}
});

test('decorative Apply accepts empty description without inventing Library text',()=>{
 const f=fixture(),id=createId();try{exercise(f.actions,h=>{h.selectAsset(id);h.changeDecorative(true);expect(h.apply(id)).toBe(true);});
  expect(f.actions.getCover()!.value).toEqual({assetId:id,altText:'',decorative:true});
 }finally{f.close();}
});
test('authorized form masks all private proposal controls when the room becomes unavailable',()=>{
 const f=fixture(),id=createId();let renders=0;try{
  function Harness(){renders++;if(renders>1)f.room.denied=true;
   const cover=useDraftCover(f.actions),done=useRef(false);if(!done.current){done.current=true;cover.selectAsset(id);cover.changeAltText('Private staged cover');}
   return <DraftCoverEditor saved={f.actions.getCover()} cover={cover} projectId={createId()} disabled={false} onFailure={async()=>false}/>;
  }
  const html=renderToStaticMarkup(<Harness/>);expect(html).toContain('unavailable until the authorized Draft is ready');expect(html).not.toContain('Private staged cover');expect(html).not.toContain('/api/projects/');expect(html).not.toContain('Apply cover');expect(f.flushes()).toBe(0);
 }finally{f.close();}
});

for (const mode of ['actor', 'project', 'content', 'room'] as const) test(`${mode} replacement refuses held cover callbacks and protects the replacement proposal`, () => {
 const f=fixture(),replacement=new Y.Doc(),oldAsset=createId(),newAsset=createId();let renders=0,old:ReturnType<typeof useDraftCover>|null=null;
 Y.applyUpdate(replacement,Y.encodeStateAsUpdate(f.doc));
 try {
  function Harness(){
   renders++;if(renders===2){if(mode==='content')f.room.content.id=createId();if(mode==='room')f.room.doc=replacement;}
   const cover=useDraftCover(f.actions,{scopeKey:(mode==='actor'||mode==='project')&&renders>1?'replacement':'original'}),ran=useRef(false);
   if(!ran.current){ran.current=true;old=cover;cover.selectAsset(oldAsset);cover.changeAltText('Private old description');}
   if(renders===2){
    expect(cover.hasProposals()).toBe(false);old!.selectAsset(oldAsset);old!.changeAltText('Old callback');old!.reviewCurrent();
    expect(cover.hasProposals()).toBe(false);
    cover.selectAsset(newAsset);cover.changeAltText('Replacement description');
    expect(old!.apply(newAsset)).toBe(false);old!.discard();expect(cover.hasProposals()).toBe(true);
   }
   return <span>{cover.proposal?.value?.altText}</span>;
  }
  expect(renderToStaticMarkup(<Harness/>)).toContain('Replacement description');expect(f.flushes()).toBe(0);expect(f.actions.getCover()!.value).toBeNull();
 }finally{replacement.destroy();f.close();}
});
test('room replacement before another render refuses an old cover picker selection and Apply',()=>{
 const f=fixture(),replacement=new Y.Doc(),id=createId();Y.applyUpdate(replacement,Y.encodeStateAsUpdate(f.doc));
 try{exercise(f.actions,cover=>{f.room.doc=replacement;cover.selectAsset(id);cover.changeAltText('Wrong room description');expect(cover.hasProposals()).toBe(false);expect(cover.apply(id)).toBe(false);});expect(f.flushes()).toBe(0);}finally{replacement.destroy();f.close();}
});
test('a generation replacement retains the original cover until the current handler explicitly discards it',()=>{
 const f=fixture(),id=createId();let renders=0;try{
  function Harness(){renders++;if(renders===2)f.room.content.generation=2;const cover=useDraftCover(f.actions),ran=useRef(false);
   if(!ran.current){ran.current=true;cover.selectAsset(id);cover.changeAltText('Original local description');}
   if(renders===2){expect(cover.proposal?.review.generation).toBe(1);cover.changeAltText('Rebased description');cover.reviewCurrent();expect(cover.apply(id)).toBe(false);expect(cover.hasProposals()).toBe(true);cover.discard();expect(cover.hasProposals()).toBe(false);}
   return <span>{cover.proposal?.value?.altText??'No proposal'}</span>;
  }expect(renderToStaticMarkup(<Harness/>)).toContain('No proposal');expect(f.flushes()).toBe(0);
 }finally{f.close();}
});

test('held cover Discard cannot erase a newly created replacement actor proposal',()=>{
 const f=fixture(),id=createId();let renders=0,old:ReturnType<typeof useDraftCover>|null=null;try{
  function Harness(){renders++;const cover=useDraftCover(f.actions,{scopeKey:renders===1?'old actor':'new actor'}),ran=useRef(false);
   if(!ran.current){ran.current=true;old=cover;cover.selectAsset(createId());cover.changeAltText('Private old');}
   if(renders===2){cover.selectAsset(id);cover.changeAltText('New actor description');old!.discard();expect(cover.hasProposals()).toBe(true);}
   return <span>{cover.proposal?.value?.altText}</span>;
  }expect(renderToStaticMarkup(<Harness/>)).toContain('New actor description');expect(f.flushes()).toBe(0);
 }finally{f.close();}
});
test('held cover Apply cannot commit a valid newly created replacement actor proposal',()=>{
 const f=fixture(),id=createId();let renders=0,old:ReturnType<typeof useDraftCover>|null=null;try{
  function Harness(){renders++;const cover=useDraftCover(f.actions,{scopeKey:renders===1?'old actor':'new actor'}),ran=useRef(false);
   if(!ran.current){ran.current=true;old=cover;cover.selectAsset(createId());cover.changeAltText('Private old');}
   if(renders===2){cover.selectAsset(id);cover.changeAltText('New actor description');expect(old!.apply(id)).toBe(false);expect(cover.hasProposals()).toBe(true);}
   return <span>{cover.proposal?.value?.altText}</span>;
  }expect(renderToStaticMarkup(<Harness/>)).toContain('New actor description');expect(f.flushes()).toBe(0);
 }finally{f.close();}
});
