import type { TransactionSQL } from 'bun';
import * as Y from 'yjs';
import { changedDemoScreens } from './collaboration-demo-screen-causality';
import { demoChapterRecords } from '@ossie/shared';
type Saved = {
    state: Uint8Array;
};
function ownership(type: Y.Text | Y.Array<unknown>) {
    const runs: {
        client: number;
        clock: number;
        length: number;
    }[] = [];
    for (let item = type._start; item; item = item.right) {
        if (item.deleted || !item.countable)
            continue;
        const last = runs.at(-1);
        if (last && last.client === item.id.client && last.clock + last.length === item.id.clock)
            last.length += item.length;
        else
            runs.push({ client: item.id.client, clock: item.id.clock, length: item.length });
    }
    return { integrated: type._item?.id, runs };
}
function native(doc: Y.Doc, id: string) {
    const map = (doc.getMap('draft').get('chapters') as Y.Map<Y.Map<unknown>>).get(id)!;
    const order = doc.getMap('draft').get('chapterOrder') as Y.Array<string>, index = order.toArray().indexOf(id);
    const membership = index < 0 ? null : Y.createRelativePositionFromTypeIndex(order, index).item;
    return JSON.stringify({ membership, map: map._item?.id, title: ownership(map.get('title') as Y.Text), order: ownership(map.get('screenOrder') as Y.Array<unknown>) });
}
/** Full visible membership/payload plus surviving native IDs: foreign Screen round trips remain causal effects. */
export function changedManagedDemoChapters(previous: Saved, current: Saved) {
    const a = new Y.Doc(), b = new Y.Doc();
    try {
        Y.applyUpdate(a, previous.state);
        Y.applyUpdate(b, current.state);
        const changedChildren = new Set(changedDemoScreens(previous, current));
        const old = new Map(demoChapterRecords(a).map(r => [r.id, r]));
        return demoChapterRecords(b).filter(next => {
            if (!next.managed)
                return false;
            const before = old.get(next.id);
            return !before || before.deleted !== next.deleted || JSON.stringify(before.chapter) !== JSON.stringify(next.chapter) || next.chapter.screens.some(s => changedChildren.has(s.id)) || native(a, next.id) !== native(b, next.id);
        }).map(r => r.id);
    }
    finally {
        a.destroy();
        b.destroy();
    }
}
export async function persistDemoChapterCausality(tx: TransactionSQL, actorId: string, contentId: string, generation: number, previous: Saved, current: Saved) {
    for (const id of changedManagedDemoChapters(previous, current))
        await tx `INSERT INTO demo_chapter_watermarks(content_id,generation,chapter_id,actor_id) VALUES(${contentId},${generation},${id},${actorId}) ON CONFLICT(content_id,generation,chapter_id,actor_id) DO UPDATE SET sequence=nextval('demo_chapter_causal_sequence')`;
}
