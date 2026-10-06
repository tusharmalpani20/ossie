import type { TransactionSQL } from 'bun';
import * as Y from 'yjs';
/** Destination and effective Guide lifecycle effects; peer point/label edits remain independent. */
export function changedDemoGuideDestinations(previous: {
    state: Uint8Array;
}, current: {
    state: Uint8Array;
}): string[] {
    const a = new Y.Doc(), b = new Y.Doc();
    try {
        Y.applyUpdate(a, previous.state);
        Y.applyUpdate(b, current.state);
        const old = a.getMap('draft').get('overlays'), next = b.getMap('draft').get('overlays');
        if (!(old instanceof Y.Map) || !(next instanceof Y.Map))
            return [];
        const signature = (guide: Y.Map<unknown>) => {
            const map = guide.get('destination') as Y.Map<unknown>;
            return JSON.stringify({
                // Absent and false both mean visible: adoption alone is harmless.
                hidden: guide.get('deleted') === true,
                map: map._item?.id,
                fields: [...map].sort(([a], [b]) => a.localeCompare(b))
                    .map(([key, value]) => ({ key, value, item: map._map.get(key)?.id }))
            });
        };
        return [...next].filter(([id, guide]) => guide.get('type') === 'guide' && (!old.has(id) || old.get(id).get('type') !== 'guide' || signature(old.get(id)) !== signature(guide))).map(([id]) => id);
    }
    finally {
        a.destroy();
        b.destroy();
    }
}
export async function persistDemoDestinationCausality(tx: TransactionSQL, actorId: string, contentId: string, generation: number, previous: {
    state: Uint8Array;
}, current: {
    state: Uint8Array;
}) {
    for (const id of changedDemoGuideDestinations(previous, current))
        await tx `INSERT INTO demo_guide_destination_watermarks(content_id,generation,guide_id,actor_id) VALUES(${contentId},${generation},${id},${actorId}) ON CONFLICT(content_id,generation,guide_id,actor_id) DO UPDATE SET sequence=nextval('demo_guide_destination_causal_sequence')`;
}
