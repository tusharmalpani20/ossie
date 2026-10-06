import * as Y from 'yjs';
import type {TransactionSQL} from 'bun';
import {demoTextNoteRecords} from '@ossie/shared';
import {frozenNativeFieldSignature} from './collaboration-frozen-native-fields';
type Saved = {state: Uint8Array};

function fields(map: Y.Map<unknown>, keys: string[]): unknown {
  return keys.map(key => {
    const item = map._map.get(key), value = map.get(key);
    return {key, item: item?.id, deleted: item?.deleted, value: value instanceof Y.Map ? {map: value._item?.id, keys: fields(value, [...value._map.keys()].sort())} : value};
  });
}
function signature(doc: Y.Doc, id: string, screenId: string) {
  const root = doc.getMap('draft'), note = (root.get('overlays') as Y.Map<Y.Map<unknown>>).get(id)!;
  const screen = (root.get('screens') as Y.Map<Y.Map<unknown>>).get(screenId)!, order = screen.get('overlayOrder') as Y.Array<string>, index = order.toArray().indexOf(id);
  return JSON.stringify({
    // Contents are independent; field Items and original prose root ownership stay frozen.
    note: frozenNativeFieldSignature(note, ['title'], ['body']),
    // Track this Note's membership, without including unrelated sibling order runs.
    membership: index < 0 ? null : Y.createRelativePositionFromTypeIndex(order, index).item,
    parent: {map: screen._item?.id, order: order._item?.id, context: fields(screen, ['deleted', 'assetId', 'width', 'height', 'fit', 'crop'])},
  });
}
function chapterContexts(doc:Y.Doc,screenId:string){
    const root=doc.getMap('draft'),chapters=root.get('chapters') as Y.Map<Y.Map<unknown>>,order=root.get('chapterOrder') as Y.Array<string>;
    const owners=[...chapters].filter(([,chapter])=>(chapter.get('screenOrder') as Y.Array<string>).toArray().includes(screenId)).map(([id])=>id);
    const active=(id:string)=>order.toArray().includes(id)&&chapters.get(id)?.get('deleted')!==true;
    return {owners,visible:owners.some(active),lifecycle:(id:string)=>{
        const chapter=chapters.get(id);return chapter?JSON.stringify({map:chapter._item?.id,fields:fields(chapter,['deleted']),active:active(id)}):null;
    }};
}
function chapterChanged(a:Y.Doc,b:Y.Doc,oldScreenId:string,newScreenId:string){
    const before=chapterContexts(a,oldScreenId),after=chapterContexts(b,newScreenId);
    if(before.visible!==after.visible)return true;
    // Compare each actual parent's lifecycle against itself across snapshots. Comparing
    // different Chapter identities directly would incorrectly fence a harmless move.
    return [...new Set([...before.owners,...after.owners])].some(id=>{
        const old=before.lifecycle(id),next=after.lifecycle(id);
        return old!==null&&next!==null&&old!==next;
    });
}

/** Rectangle history ignores prose contents, but retains geometry, ownership and source barriers. */
export function changedDemoTextNoteSaves(previous: Saved, current: Saved) {
  const a = new Y.Doc(), b = new Y.Doc();
  try {
    Y.applyUpdate(a, previous.state); Y.applyUpdate(b, current.state);
    // Strict records validate rich grammar and hidden payloads even when prose is independent.
    const old = new Map(demoTextNoteRecords(a).map(record => [record.id, record])), next = new Map(demoTextNoteRecords(b).map(record => [record.id, record]));
    return [...new Set([...old.keys(), ...next.keys()])].sort().filter(id => {
      const before = old.get(id), after = next.get(id);
      return !before || !after || signature(a, id, before.screenId) !== signature(b, id, after.screenId) || chapterChanged(a, b, before.screenId, after.screenId);
    });
  } finally {a.destroy(); b.destroy();}
}
export async function persistDemoTextNoteSaveCausality(tx: TransactionSQL, actorId: string, contentId: string, generation: number, previous: Saved, current: Saved) {
  for (const id of changedDemoTextNoteSaves(previous, current))
    await tx`INSERT INTO demo_text_note_save_watermarks(content_id,generation,note_id,actor_id) VALUES(${contentId},${generation},${id},${actorId}) ON CONFLICT(content_id,generation,note_id,actor_id) DO UPDATE SET sequence=nextval('demo_text_note_save_causal_sequence')`;
}
