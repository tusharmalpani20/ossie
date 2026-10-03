import type { TransactionSQL } from 'bun';
import * as Y from 'yjs';
import { demoScreenRecords } from '@ossie/shared';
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
    return JSON.stringify({ map: screen._item?.id, title: ownership(screen.get('title') as Y.Text), alt: ownership(screen.get('altText') as Y.Text), order: ownership(order), overlays: order.toArray().map(id => {
            const overlay = overlays.get(id as string)!;
            return { map: overlay._item?.id, title: ownership(overlay.get('title') as Y.Text), accessible: ownership(overlay.get('accessibleText') as Y.Text), point: (overlay.get('point') as Y.Map<unknown>)._item?.id, destination: (overlay.get('destination') as Y.Map<unknown>)._item?.id };
        }) });
}
export function changedManagedDemoScreens(previous: Saved, current: Saved) {
    const a = new Y.Doc(), b = new Y.Doc();
    try {
        Y.applyUpdate(a, previous.state);
        Y.applyUpdate(b, current.state);
        const old = new Map(demoScreenRecords(a).map(r => [r.id, r]));
        return demoScreenRecords(b).filter(next => {
            if (!next.managed)
                return false;
            const before = old.get(next.id);
            return !before || before.deleted !== next.deleted || JSON.stringify(before.screen) !== JSON.stringify(next.screen) || native(a, next.id) !== native(b, next.id);
        }).map(r => r.id);
    }
    finally {
        a.destroy();
        b.destroy();
    }
}
export async function persistDemoScreenCausality(tx: TransactionSQL, actorId: string, contentId: string, generation: number, previous: Saved, current: Saved) {
    for (const id of changedManagedDemoScreens(previous, current))
        await tx `INSERT INTO demo_screen_watermarks(content_id,generation,screen_id,actor_id) VALUES(${contentId},${generation},${id},${actorId}) ON CONFLICT(content_id,generation,screen_id,actor_id) DO UPDATE SET sequence=nextval('demo_screen_causal_sequence')`;
}
