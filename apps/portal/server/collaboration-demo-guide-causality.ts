import * as Y from 'yjs';
import type { TransactionSQL } from 'bun';
import { demoGuideRecords } from '@ossie/shared';
type Saved = {
    state: Uint8Array;
};
function ownership(text: Y.Text) {
    const runs: {
        client: number;
        clock: number;
        length: number;
    }[] = [];
    for (let item = text._start; item; item = item.right) {
        if (item.deleted || !item.countable)
            continue;
        const last = runs.at(-1);
        if (last && last.client === item.id.client && last.clock + last.length === item.id.clock)
            last.length += item.length;
        else
            runs.push({ client: item.id.client, clock: item.id.clock, length: item.length });
    }
    return { integrated: text._item?.id, runs };
}
function signature(doc: Y.Doc, id: string, screenId: string) {
    const root = doc.getMap('draft');
    const guide = (root.get('overlays') as Y.Map<Y.Map<unknown>>).get(id)!;
    const screen = (root.get('screens') as Y.Map<Y.Map<unknown>>).get(screenId)!;
    const order = screen.get('overlayOrder') as Y.Array<string>;
    const index = order.toArray().indexOf(id);
    const point = guide.get('point') as Y.Map<number>;
    const destination = guide.get('destination') as Y.Map<unknown>;
    const scalar = <T,>(map: Y.Map<T>, keys: string[]) => keys.map(key => ({ key, value: map.get(key), item: map._map.get(key)?.id }));
    return JSON.stringify({
        map: guide._item?.id,
        flags: scalar(guide, ['screenId', 'deleted']),
        // Fixed keys include tombstoned Items after returning to implicit defaults.
        appearance: scalar(guide, ['bubblePlacement', 'pointerVisible']),
        title: ownership(guide.get('title') as Y.Text),
        accessible: ownership(guide.get('accessibleText') as Y.Text),
        body: ownership(guide.get('body') as Y.Text),
        point: { map: point._item?.id, keys: scalar(point, ['x', 'y']) },
        destination: { map: destination._item?.id, keys: scalar(destination, [...destination.keys()].sort()) },
        membership: index < 0 ? null : Y.createRelativePositionFromTypeIndex(order, index).item,
        // Position/prose do not change the Guide's source-image context.
        parent: { map: screen._item?.id, order: order._item?.id,
            context: scalar(screen, ['deleted', 'assetId', 'width', 'height', 'fit', 'crop']) }
    });
}
/** Guide effects only: sibling Guides, parent prose and parent moves remain harmless. */
export function changedManagedDemoGuides(previous: Saved, current: Saved) {
    const a = new Y.Doc(), b = new Y.Doc();
    try {
        Y.applyUpdate(a, previous.state);
        Y.applyUpdate(b, current.state);
        const old = new Map(demoGuideRecords(a).map(r => [r.id, r]));
        return demoGuideRecords(b).filter(next => {
            if (!next.managed)
                return false;
            const before = old.get(next.id);
            return !before || JSON.stringify(before.guide) !== JSON.stringify(next.guide) || signature(a, next.id, before.screenId) !== signature(b, next.id, next.screenId);
        }).map(r => r.id);
    }
    finally {
        a.destroy();
        b.destroy();
    }
}
export async function persistDemoGuideCausality(tx: TransactionSQL, actorId: string, contentId: string, generation: number, previous: Saved, current: Saved) {
    for (const id of changedManagedDemoGuides(previous, current))
        await tx `INSERT INTO demo_guide_watermarks(content_id,generation,guide_id,actor_id) VALUES(${contentId},${generation},${id},${actorId}) ON CONFLICT(content_id,generation,guide_id,actor_id) DO UPDATE SET sequence=nextval('demo_guide_causal_sequence')`;
}
