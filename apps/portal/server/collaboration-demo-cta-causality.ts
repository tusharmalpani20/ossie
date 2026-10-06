import * as Y from 'yjs';
import type { TransactionSQL } from 'bun';
import { demoCtaRecords } from '@ossie/shared';
type Saved = { state: Uint8Array };

function ownership(text: Y.Text) {
    const runs: { client: number; clock: number; length: number }[] = [];
    for (let item = text._start; item; item = item.right) {
        if (item.deleted || !item.countable) continue;
        const last = runs.at(-1);
        if (last && last.client === item.id.client && last.clock + last.length === item.id.clock) last.length += item.length;
        else runs.push({ client: item.id.client, clock: item.id.clock, length: item.length });
    }
    return { integrated: text._item?.id, runs };
}
function signature(doc: Y.Doc, id: string, screenId: string) {
    const root = doc.getMap('draft'), cta = (root.get('overlays') as Y.Map<Y.Map<unknown>>).get(id)!;
    const screen = (root.get('screens') as Y.Map<Y.Map<unknown>>).get(screenId)!;
    const order = screen.get('overlayOrder') as Y.Array<string>, index = order.toArray().indexOf(id);
    const rect = cta.get('rect') as Y.Map<number>, destination = cta.get('destination') as Y.Map<unknown>;
    const scalar = <T,>(map: Y.Map<T>, keys: string[]) => keys.map(key => ({ key, value: map.get(key), item: map._map.get(key)?.id }));
    return JSON.stringify({
        map: cta._item?.id,
        fields: scalar(cta, ['id', 'type', 'screenId', 'deleted', 'trigger', 'enabled', 'style']),
        title: ownership(cta.get('title') as Y.Text), accessible: ownership(cta.get('accessibleText') as Y.Text),
        // Retain tombstoned keys: a destination/rect roundtrip is still a native effect.
        rect: { map: rect._item?.id, keys: scalar(rect, [...rect._map.keys()].sort()) },
        destination: { map: destination._item?.id, keys: scalar(destination, [...destination._map.keys()].sort()) },
        membership: index < 0 ? null : Y.createRelativePositionFromTypeIndex(order, index).item,
        // Match the Guide source-image boundary; parent prose/position are independent.
        parent: { map: screen._item?.id, order: order._item?.id, context: scalar(screen, ['deleted', 'assetId', 'width', 'height', 'fit', 'crop']) }
    });
}
/** Includes hidden retained CTAs, whose native ownership still fences later inverses. */
export function changedDemoCtas(previous: Saved, current: Saved) {
    const a = new Y.Doc(), b = new Y.Doc();
    try {
        Y.applyUpdate(a, previous.state); Y.applyUpdate(b, current.state);
        const old = new Map(demoCtaRecords(a).map(record => [record.id, record]));
        return demoCtaRecords(b).filter(next => {
            const before = old.get(next.id);
            return !before || JSON.stringify(before.cta) !== JSON.stringify(next.cta) || signature(a, next.id, before.screenId) !== signature(b, next.id, next.screenId);
        }).map(record => record.id);
    } finally { a.destroy(); b.destroy(); }
}
export async function persistDemoCtaCausality(tx: TransactionSQL, actorId: string, contentId: string, generation: number, previous: Saved, current: Saved) {
    for (const id of changedDemoCtas(previous, current))
        await tx`INSERT INTO demo_cta_watermarks(content_id,generation,cta_id,actor_id) VALUES(${contentId},${generation},${id},${actorId}) ON CONFLICT(content_id,generation,cta_id,actor_id) DO UPDATE SET sequence=nextval('demo_cta_causal_sequence')`;
}
