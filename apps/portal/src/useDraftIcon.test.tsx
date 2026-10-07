import { expect, test } from 'bun:test';
import { useRef } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import * as Y from 'yjs';
import { ActorDraftUndo, buildBlankDraft, createId } from '@ossie/shared';
import { createDraftIconActions } from './draft-icon-actions';
import { useDraftIcon } from './useDraftIcon';
import { DraftIconEditor } from './DraftIconEditor';

function fixture() {
  const doc = new Y.Doc(); Y.applyUpdate(doc, buildBlankDraft('document', 'Icon test', '').state);
  const undo = new ActorDraftUndo(doc); let flushes = 0, ready = true;
  const room = { content: { id: createId(), generation: 1 }, doc, undo, denied: false, stale: false, history: { busy: false },
    nativeMetadataReady: () => ready, provider: { unsyncedChanges: 0, flushPendingUpdates() { flushes++; } },
    steps: { view: { pending: false, unknown: false, conflict: false, error: '' } } };
  const actions = createDraftIconActions(() => room);
  return { doc, undo, room, actions, flushes: () => flushes, setReady(value: boolean) { ready = value; }, close() { undo.destroy(); doc.destroy(); } };
}
function exercise(actions: ReturnType<typeof createDraftIconActions>, step: (hook: ReturnType<typeof useDraftIcon>) => void, settled?: (hook: ReturnType<typeof useDraftIcon>) => void) {
  function Harness() {
    const icon = useDraftIcon(actions), ran = useRef(false);
    if (!ran.current) { ran.current = true; step(icon); } else settled?.(icon);
    return <DraftIconEditor saved={actions.getIcon()} icon={icon} disabled={false} />;
  }
  return renderToStaticMarkup(<Harness />);
}
test('pasted compound emoji stays local until one explicit grouped Apply; Clear preserves native Undo', () => {
  const f = fixture(); try {
    exercise(f.actions, h => {
      h.change('👩🏽‍💻'); expect(f.actions.getIcon()!.value).toBeNull(); expect(f.flushes()).toBe(0);
      expect(h.apply()).toBe(true); expect(f.actions.getIcon()!.value).toBe('👩🏽‍💻');
    });
    expect(f.flushes()).toBe(1); expect(f.undo.manager.undoStack).toHaveLength(1);
    exercise(f.actions, h => { h.clear(); expect(f.actions.getIcon()!.value).toBe('👩🏽‍💻'); expect(h.apply()).toBe(true); });
    expect(f.actions.getIcon()!.value).toBeNull(); f.undo.undo(); expect(f.actions.getIcon()!.value).toBe('👩🏽‍💻');
  } finally { f.close(); }
});
test('invalid literal text, partial sequences and blank input are retained without trimming or clearing', () => {
  const f = fixture(); try {
    for (const raw of [' 🐙 ', '🐙🐙', 'project', '❤', '', '\uD800']) {
      const html = exercise(f.actions, h => { h.change(raw); expect(h.apply()).toBe(false); expect(h.hasProposals()).toBe(true); }, h => expect(h.proposal?.value).toBe(raw));
      expect(html).toContain('aria-invalid="true"'); expect(html).toContain('Use Clear icon for no icon');
      expect(f.actions.getIcon()!.value).toBeNull(); expect(f.flushes()).toBe(0);
    }
    exercise(f.actions, h => { h.change(' 🐙 '); h.change('🐙'); expect(h.apply()).toBe(true); });
    expect(f.actions.getIcon()!.value).toBe('🐙');
  } finally { f.close(); }
});
test('same-value peer ownership requires fresh review; independent peer prose survives Apply', () => {
  const f = fixture(), peer = new Y.Doc(); try {
    exercise(f.actions, h => {
      h.change('🇮🇳'); Y.applyUpdate(peer, Y.encodeStateAsUpdate(f.doc)); peer.getMap('draft').set('icon', null);
      (peer.getMap('draft').get('title') as Y.Text).insert(0, 'Peer '); Y.applyUpdate(f.doc, Y.encodeStateAsUpdate(peer), {});
      expect(h.apply()).toBe(false); expect(f.flushes()).toBe(0); h.reviewCurrent(); expect(h.apply()).toBe(true);
    });
    expect(f.actions.getIcon()!.value).toBe('🇮🇳'); expect((f.doc.getMap('draft').get('title') as Y.Text).toString()).toBe('Peer Icon test');
  } finally { peer.destroy(); f.close(); }
});
test('disconnected native readiness prevents Apply without losing the proposal', () => {
  const f = fixture(); try {
    exercise(f.actions, h => { h.change('1️⃣'); f.setReady(false); expect(h.apply()).toBe(false); expect(h.hasProposals()).toBe(true);
      expect(f.flushes()).toBe(0); f.setReady(true); expect(h.apply()).toBe(true); });
    expect(f.actions.getIcon()!.value).toBe('1️⃣');
  } finally { f.close(); }
});
for (const mode of ['content', 'actor', 'room'] as const) test(`${mode} retirement masks the old proposal synchronously`, () => {
  const f = fixture(), replacement = new Y.Doc(); let renders = 0;
  Y.applyUpdate(replacement, Y.encodeStateAsUpdate(f.doc));
  try {
    function Harness() {
      renders++; if (renders === 2) { if (mode === 'content') f.room.content.id = createId(); if (mode === 'room') f.room.doc = replacement; }
      const icon = useDraftIcon(f.actions, { scopeKey: mode === 'actor' && renders > 1 ? 'new actor' : 'original actor' }), ran = useRef(false);
      if (!ran.current) { ran.current = true; icon.change('🐙'); }
      if (renders > 1) { expect(icon.pending).toBe(false); expect(icon.proposal).toBeNull(); expect(icon.hasProposals()).toBe(false); }
      return <span>{icon.proposal?.value ?? 'No proposal'}</span>;
    }
    expect(renderToStaticMarkup(<Harness />)).toContain('No proposal'); expect(f.flushes()).toBe(0);
  } finally { replacement.destroy(); f.close(); }
});
test('generation rollover retains the proposal but cannot rebase or Apply it', () => {
  const f = fixture(); try {
    exercise(f.actions, h => { h.change('🐙'); f.room.content.generation++; h.reviewCurrent(); expect(h.apply()).toBe(false); expect(h.hasProposals()).toBe(true); });
    expect(f.actions.getIcon()!.value).toBeNull(); expect(f.flushes()).toBe(0);
  } finally { f.close(); }
});
test('unavailable authorized room hides current and proposed icon values and controls', () => {
  const f = fixture(); let renders = 0; try {
    function Harness() {
      renders++; if (renders > 1) f.room.denied = true;
      const icon = useDraftIcon(f.actions), ran = useRef(false); if (!ran.current) { ran.current = true; icon.change('🐙'); }
      return <DraftIconEditor saved={f.actions.getIcon()} icon={icon} disabled={false} />;
    }
    const html = renderToStaticMarkup(<Harness />); expect(html).toContain('unavailable until the authorized Draft is ready');
    expect(html).not.toContain('🐙'); expect(html).not.toContain('Apply icon'); expect(html).not.toContain('data-icon-control'); expect(f.flushes()).toBe(0);
  } finally { f.close(); }
});


test('returning to saved emoji or discarding invalid text leaves no proposal and sends no edit', () => {
  const f = fixture(); try {
    f.actions.editIcon(f.actions.getIcon()!, '🐙');
    exercise(f.actions, h => { h.change('📚'); expect(h.hasProposals()).toBe(true); h.change('🐙'); expect(h.hasProposals()).toBe(false); });
    exercise(f.actions, h => { h.change('invalid local text'); h.discard(); expect(h.hasProposals()).toBe(false); });
    expect(f.actions.getIcon()!.value).toBe('🐙'); expect(f.flushes()).toBe(1);
  } finally { f.close(); }
});

for (const mode of ['actor', 'project', 'content', 'room'] as const) test(`${mode} replacement refuses held icon callbacks and protects the replacement proposal`, () => {
 const f=fixture(),replacement=new Y.Doc();let renders=0,old:ReturnType<typeof useDraftIcon>|null=null;Y.applyUpdate(replacement,Y.encodeStateAsUpdate(f.doc));
 try{
  function Harness(){renders++;if(renders===2){if(mode==='content')f.room.content.id=createId();if(mode==='room')f.room.doc=replacement;}
   const icon=useDraftIcon(f.actions,{scopeKey:(mode==='actor'||mode==='project')&&renders>1?'replacement':'original'}),ran=useRef(false);
   if(!ran.current){ran.current=true;old=icon;icon.change('🐙');}
   if(renders===2){expect(icon.hasProposals()).toBe(false);old!.change('📚');old!.reviewCurrent();expect(icon.hasProposals()).toBe(false);
    icon.change('🇮🇳');expect(old!.apply()).toBe(false);old!.discard();expect(icon.hasProposals()).toBe(true);}
   return <span>{icon.proposal?.value}</span>;
  }expect(renderToStaticMarkup(<Harness/>)).toContain('🇮🇳');expect(f.flushes()).toBe(0);expect(f.actions.getIcon()!.value).toBeNull();
 }finally{replacement.destroy();f.close();}
});
test('room replacement before another render refuses held icon typing and Apply',()=>{
 const f=fixture(),replacement=new Y.Doc();Y.applyUpdate(replacement,Y.encodeStateAsUpdate(f.doc));
 try{exercise(f.actions,icon=>{f.room.doc=replacement;icon.change('🐙');expect(icon.hasProposals()).toBe(false);expect(icon.apply()).toBe(false);});expect(f.flushes()).toBe(0);}finally{replacement.destroy();f.close();}
});
test('a generation replacement retains the original icon until the current handler explicitly discards it',()=>{
 const f=fixture();let renders=0;try{
  function Harness(){renders++;if(renders===2)f.room.content.generation=2;const icon=useDraftIcon(f.actions),ran=useRef(false);
   if(!ran.current){ran.current=true;icon.change('🐙');}
   if(renders===2){expect(icon.proposal?.review.generation).toBe(1);icon.change('📚');icon.reviewCurrent();expect(icon.apply()).toBe(false);expect(icon.hasProposals()).toBe(true);icon.discard();expect(icon.hasProposals()).toBe(false);}
   return <span>{icon.proposal?.value??'No proposal'}</span>;
  }expect(renderToStaticMarkup(<Harness/>)).toContain('No proposal');expect(f.flushes()).toBe(0);
 }finally{f.close();}
});

test('held icon Discard cannot erase a newly created replacement actor proposal',()=>{
 const f=fixture();let renders=0,old:ReturnType<typeof useDraftIcon>|null=null;try{
  function Harness(){renders++;const icon=useDraftIcon(f.actions,{scopeKey:renders===1?'old actor':'new actor'}),ran=useRef(false);
   if(!ran.current){ran.current=true;old=icon;icon.change('🐙');}
   if(renders===2){icon.change('📚');old!.discard();expect(icon.hasProposals()).toBe(true);}
   return <span>{icon.proposal?.value}</span>;
  }expect(renderToStaticMarkup(<Harness/>)).toContain('📚');expect(f.flushes()).toBe(0);
 }finally{f.close();}
});
test('held icon Apply cannot commit a valid newly created replacement actor proposal',()=>{
 const f=fixture();let renders=0,old:ReturnType<typeof useDraftIcon>|null=null;try{
  function Harness(){renders++;const icon=useDraftIcon(f.actions,{scopeKey:renders===1?'old actor':'new actor'}),ran=useRef(false);
   if(!ran.current){ran.current=true;old=icon;icon.change('🐙');}
   if(renders===2){icon.change('📚');expect(old!.apply()).toBe(false);expect(icon.hasProposals()).toBe(true);}
   return <span>{icon.proposal?.value}</span>;
  }expect(renderToStaticMarkup(<Harness/>)).toContain('📚');expect(f.flushes()).toBe(0);
 }finally{f.close();}
});
