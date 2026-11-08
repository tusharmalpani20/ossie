import type { TransactionSQL } from 'bun';
import * as Y from 'yjs';
import { demoScreenRecords } from '@ossie/shared';
import {frozenNativeFieldSignature} from './collaboration-frozen-native-fields';
type Saved = {
    state: Uint8Array;
};
/** Stable container IDs plus merged surviving runs ignore harmless text splitting. */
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
    const root = doc.getMap('draft'), screen = (root.get('screens') as Y.Map<Y.Map<unknown>>).get(id)!, overlays = root.get('overlays') as Y.Map<Y.Map<unknown>>;
    const order = screen.get('overlayOrder') as Y.Array<unknown>;
    const chapters = root.get('chapters') as Y.Map<Y.Map<unknown>>;
    let membership: unknown = null;
    for (const [chapterId, chapter] of chapters) {
        const order = chapter.get('screenOrder') as Y.Array<string>, index = order.toArray().indexOf(id);
        if (index >= 0) {
            membership = { chapterId, map: chapter._item?.id, order: order._item?.id, item: Y.createRelativePositionFromTypeIndex(order, index).item };
            break;
        }
    }
    // Equal-value image round trips remain effects on retained Screen history.
    const image = ['assetId', 'width', 'height', 'fit', 'crop'].map(key => ({ key, value: screen.get(key), item: screen._map.get(key)?.id }));
    const presentation = screen.has('cardKind') ? {
        cardKind: {value:screen.get('cardKind'),item:screen._map.get('cardKind')?.id},
        body: {item:screen._map.get('body')?.id,value:frozenNativeFieldSignature(screen.get('body') as Y.XmlFragment)},
    } : {image,alt:ownership(screen.get('altText') as Y.Text)};
    return JSON.stringify({ membership, ...presentation,
        // A crop may hide an overlay and later restore it through parent Undo.
        // Retain hidden native effects too, including equal-value peer round trips.
        hiddenOverlays: [...overlays].filter(([,overlay])=>overlay.get('screenId')===id&&overlay.get('deleted')===true).sort(([a],[b])=>a.localeCompare(b)).map(([id,overlay])=>({id,signature:frozenNativeFieldSignature(overlay)})),
        map: screen._item?.id, retainedGuideFlags: [...overlays].filter(([,g])=>g.get("screenId")===id).map(([id,g])=>({id,owner:g.get("screenId"),deleted:g.get("deleted"),items:["screenId","deleted"].map(k=>g._map.get(k)?.id)})).sort((a,b)=>a.id.localeCompare(b.id)), title: ownership(screen.get('title') as Y.Text), order: ownership(order), overlays: order.toArray().map(id => {
            const overlay = overlays.get(id as string)!;
            // Passive visual targets have no point/destination. Full retained
            // ownership still fences parent Undo after equal-value visual edits.
            if (overlay.get('type') === 'highlight' || overlay.get('type') === 'text') return frozenNativeFieldSignature(overlay);
            if (overlay.get('type') === 'cta') {
                const rect = overlay.get('rect') as Y.Map<number>, destination = overlay.get('destination') as Y.Map<unknown>;
                return { map: overlay._item?.id, type: 'cta', title: ownership(overlay.get('title') as Y.Text), accessible: ownership(overlay.get('accessibleText') as Y.Text),
                    rect: { integrated: rect._item?.id, fields: ['x', 'y', 'width', 'height'].map(key => ({key, value: rect.get(key), item: rect._map.get(key)?.id})) },
                    style: {value: overlay.get('style'), item: overlay._map.get('style')?.id},
                    destination: {integrated: destination._item?.id, keys: [...destination.keys()].sort().map(key => ({key, item: destination._map.get(key)?.id}))} };
            }
            const point = overlay.get('point') as Y.Map<number>;
            // Scalar ownership survives even when a peer returns to equal coordinates
            // within one native batch, without a canonical revision or audit.
            const coordinateItems = ['x', 'y'].map(key => point._map.get(key)?.id);
            // Absent defaults may still have tombstoned scalar ownership.
            const appearance = ['bubblePlacement', 'pointerVisible'].map(key => ({ key, value: overlay.get(key), item: overlay._map.get(key)?.id }));
            return { map: overlay._item?.id, appearance, body: overlay.get("body") instanceof Y.Text ? ownership(overlay.get("body") as Y.Text) : { legacy: true }, title: ownership(overlay.get('title') as Y.Text), accessible: ownership(overlay.get('accessibleText') as Y.Text), point: { integrated: point._item?.id, coordinateItems }, destination: {integrated:(overlay.get('destination') as Y.Map<unknown>)._item?.id, keys:[...(overlay.get('destination') as Y.Map<unknown>).keys()].sort().map(key=>({key,item:(overlay.get('destination') as Y.Map<unknown>)._map.get(key)?.id}))} };
        }) });
}
export function changedDemoScreens(previous: Saved, current: Saved) {
    const a = new Y.Doc(), b = new Y.Doc();
    try {
        Y.applyUpdate(a, previous.state);
        Y.applyUpdate(b, current.state);
        const old = new Map(demoScreenRecords(a).map(r => [r.id, r]));
        return demoScreenRecords(b).filter(next => {
            const before = old.get(next.id);
            return !before || before.deleted !== next.deleted || JSON.stringify(before.screen) !== JSON.stringify(next.screen) || native(a, next.id) !== native(b, next.id);
        }).map(r => r.id);
    }
    finally {
        a.destroy();
        b.destroy();
    }
}
/** Only parent lifecycle/container changes propagate: peer sibling order round trips stay harmless to Screens. */
function changedChapterLifecycles(previous: Saved, current: Saved): string[] {
    const a = new Y.Doc(), b = new Y.Doc();
    try {
        Y.applyUpdate(a, previous.state);
        Y.applyUpdate(b, current.state);
        if (a.getMap('draft').get('kind') !== 'demo')
            return [];
        const old = a.getMap('draft').get('chapters') as Y.Map<Y.Map<unknown>>, next = b.getMap('draft').get('chapters') as Y.Map<Y.Map<unknown>>;
        return [...old].filter(([id, before]) => {
            const after = next.get(id);
            return !after || before.get('deleted') !== after.get('deleted') || before._item?.id.client !== after._item?.id.client || before._item?.id.clock !== after._item?.id.clock || (before.get('screenOrder') as Y.Array<unknown>)._item?.id.client !== (after.get('screenOrder') as Y.Array<unknown>)._item?.id.client || (before.get('screenOrder') as Y.Array<unknown>)._item?.id.clock !== (after.get('screenOrder') as Y.Array<unknown>)._item?.id.clock;
        }).map(([id]) => id);
    }
    finally {
        a.destroy();
        b.destroy();
    }
}
export async function persistDemoScreenCausality(tx: TransactionSQL, actorId: string, contentId: string, generation: number, previous: Saved, current: Saved) {
    const changed = new Set(changedDemoScreens(previous, current));
    for (const chapterId of changedChapterLifecycles(previous, current)) {
        // A hidden Screen is no longer in screenOrder; its immutable original gap identifies its parent.
        const originals = await tx `SELECT screen_id::text FROM demo_screen_operations WHERE content_id=${contentId} AND generation=${generation} AND action IN('create','delete','duplicate') AND placement->>'chapterId'=${chapterId} UNION SELECT screen_id::text FROM demo_screen_move_operations WHERE content_id=${contentId} AND generation=${generation} AND action='move' AND (from_placement->>'chapterId'=${chapterId} OR to_placement->>'chapterId'=${chapterId})
          UNION SELECT jsonb_array_elements_text(batch_source->'insertedIds') AS screen_id FROM capture_finish_operations
          WHERE content_id=${contentId} AND batch_source->>'kind'='demo' AND batch_source->>'generation'=${String(generation)}
          AND batch_source->'placement'->>'chapterId'=${chapterId}`;
        for (const original of originals)
            changed.add(original.screen_id);
    }
    for (const id of changed)
        await tx `INSERT INTO demo_screen_watermarks(content_id,generation,screen_id,actor_id) VALUES(${contentId},${generation},${id},${actorId}) ON CONFLICT(content_id,generation,screen_id,actor_id) DO UPDATE SET sequence=nextval('demo_screen_causal_sequence')`;
}
