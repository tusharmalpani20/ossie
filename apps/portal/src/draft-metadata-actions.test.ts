import { expect, test } from 'bun:test';
import * as Y from 'yjs';
import { ActorDraftUndo, buildBlankDraft, createId } from '@ossie/shared';
import { createDraftMetadataActions } from './draft-metadata-actions';
function fixture() {
  const doc = new Y.Doc(); Y.applyUpdate(doc, buildBlankDraft('document', 'Guide', '').state);
  const undo = new ActorDraftUndo(doc); let flushes = 0, ready = true;
  const room = {content:{id:createId(), generation:1}, doc, undo, denied:false, stale:false, history:{busy:false},
    nativeMetadataReady:()=>ready, provider:{unsyncedChanges:0, flushPendingUpdates(){flushes++;}},
    steps:{view:{pending:false, unknown:false, conflict:false, error:''}}};
  let current:typeof room | null = room;
  return {doc, undo, room, actions:createDraftMetadataActions(()=>current), flushes:()=>flushes,
    setReady(value:boolean){ready=value;}, retire(){current=null;}, close(){undo.destroy();doc.destroy();}};
}

test('reviewed metadata Apply uses one actor group and does not stale on unrelated title edits', () => {
  const f = fixture();
  try {
    const review = f.actions.getMetadata()!;
    (f.doc.getMap('draft').get('title') as Y.Text).insert(0, 'Peer ');
    expect(f.actions.editMetadata(review, {locale:'hi-IN', tags:['प्रक्रिया']})).toBe(true);
    expect(f.undo.manager.undoStack).toHaveLength(1); expect(f.flushes()).toBe(1);
    const current = f.actions.getMetadata()!;
    expect(current.value).toEqual({locale:'hi-IN', tags:['प्रक्रिया']});
    expect(review.value).toEqual({locale:'en', tags:[]});
    expect(f.actions.editMetadata(current, current.value)).toBe(true);
    expect(f.undo.manager.undoStack).toHaveLength(1); expect(f.flushes()).toBe(1);
  } finally {f.close();}
});

for (const mode of ['locale-equal', 'locale-round-trip', 'tags-round-trip', 'tags-value']) test(`peer ${mode} rejects stale review without mutation or flush`, () => {
  const f = fixture(), peer = new Y.Doc();
  try {
    const review = f.actions.getMetadata()!;
    Y.applyUpdate(peer, Y.encodeStateAsUpdate(f.doc));
    const root = peer.getMap('draft'), tags = root.get('tags') as Y.Array<string>;
    if (mode === 'locale-equal') root.set('locale', 'en');
    else if (mode === 'locale-round-trip') {root.set('locale', 'fr'); root.set('locale', 'en');}
    else {tags.push(['Peer']); if (mode === 'tags-round-trip') tags.delete(0, 1);}
    Y.applyUpdate(f.doc, Y.encodeStateAsUpdate(peer), {});
    const before = Y.encodeStateAsUpdate(f.doc);
    expect(() => f.actions.editMetadata(review, {locale:'hi-IN', tags:['Own']})).toThrow('changed');
    expect(Y.encodeStateAsUpdate(f.doc)).toEqual(before);
    expect(f.flushes()).toBe(0); expect(f.undo.manager.undoStack).toHaveLength(0);
    expect(f.actions.editMetadata(f.actions.getMetadata()!, {locale:'hi-IN', tags:['Own']})).toBe(true);
  } finally {peer.destroy(); f.close();}
});

test('metadata Apply enforces room, generation, pending/unknown, native save and readiness gates', () => {
  const f = fixture();
  try {
    const review = f.actions.getMetadata()!, before = Y.encodeStateAsUpdate(f.doc);
    f.setReady(false); expect(f.actions.editMetadata(review, review.value)).toBe(false); f.setReady(true);
    for (const [target, field] of [[f.room, 'denied'], [f.room, 'stale'], [f.room.history, 'busy'], [f.room.steps.view, 'pending'], [f.room.steps.view, 'unknown']] as const) {
      (target as any)[field] = true; expect(f.actions.editMetadata(review, review.value)).toBe(false); (target as any)[field] = false;
    }
    f.room.provider.unsyncedChanges = 1; expect(f.actions.editMetadata(review, review.value)).toBe(false); f.room.provider.unsyncedChanges = 0;
    f.room.content.generation = 2; expect(() => f.actions.editMetadata(review, review.value)).toThrow('changed'); f.room.content.generation = 1;
    f.room.content.id = createId(); expect(() => f.actions.editMetadata(review, review.value)).toThrow('changed');
    f.retire(); expect(f.actions.getMetadata()).toBeNull(); expect(f.actions.editMetadata(review, review.value)).toBe(false);
    expect(Y.encodeStateAsUpdate(f.doc)).toEqual(before); expect(f.flushes()).toBe(0);
  } finally {f.close();}
});

test.each(['room','doc'] as const)('identical-byte replacement %s requires its own metadata review', mode => {
  const first=fixture();
  try {
    // A restored room can have exactly the same Content, generation and native Items.
    const replacement=new Y.Doc();Y.applyUpdate(replacement,Y.encodeStateAsUpdate(first.doc));
    const replacementUndo=new ActorDraftUndo(replacement);
    const other={...first.room,doc:replacement,undo:replacementUndo};
    let current=first.room;
    const actions=createDraftMetadataActions(()=>current),review=actions.getMetadata()!;
    if(mode==='room') current=other;
    else {current.doc=replacement;current.undo=replacementUndo;}
    const before=Y.encodeStateAsUpdate(replacement);
    try {
      expect(()=>actions.editMetadata(review,{locale:'hi-IN',tags:['Own']})).toThrow('changed');
      expect(Y.encodeStateAsUpdate(replacement)).toEqual(before);expect(first.flushes()).toBe(0);
      expect(replacementUndo.manager.undoStack).toHaveLength(0);
      expect(actions.editMetadata(actions.getMetadata()!,{locale:'hi-IN',tags:['Own']})).toBe(true);
    } finally {replacementUndo.destroy();replacement.destroy();}
  } finally {first.close();}
});
