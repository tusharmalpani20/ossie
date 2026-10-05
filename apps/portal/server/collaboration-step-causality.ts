import type { TransactionSQL } from 'bun';
import * as Y from 'yjs';
import { documentStepRecords } from '@ossie/shared';
type Saved = {
    state: Uint8Array;
};
function ownership(type: Y.Text | Y.XmlFragment | Y.XmlElement | Y.XmlText): unknown {
    const runs: {
        client: number;
        clock: number;
        length: number;
    }[] = [];
    // Pinned Yjs traversal retains surviving character ownership without treating
    // splits or temporary inserted/deleted characters as target effects.
    for (let item = type._start; item; item = item.right) {
        if (item.deleted || !item.countable)
            continue;
        const last = runs.at(-1);
        if (last && last.client === item.id.client && last.clock + last.length === item.id.clock)
            last.length += item.length;
        else
            runs.push({ client: item.id.client, clock: item.id.clock, length: item.length });
    }
    if (type instanceof Y.XmlFragment || type instanceof Y.XmlElement)
        return { runs, children: type.toArray().map(child => child instanceof Y.XmlElement || child instanceof Y.XmlText ? ownership(child) : child) };
    return runs;
}
function native(doc: Y.Doc, id: string) {
    const block = (doc.getMap('draft').get('blocks') as Y.Map<Y.Map<unknown>>).get(id)!;
    // A scalar rewrite retains different winning map ownership even when its
    // URL projection is equal, including a peer's edit away and back.
    return JSON.stringify({ source: block._map.get('sourceUrl')?.id,
        fields: ['title', 'altText', 'body'].map(field => ownership(block.get(field) as Y.Text | Y.XmlFragment | Y.XmlElement | Y.XmlText)) });
}
export function changedManagedSteps(previous: Saved, current: Saved) {
    const a = new Y.Doc(), b = new Y.Doc();
    try {
        Y.applyUpdate(a, previous.state);
        Y.applyUpdate(b, current.state);
        const old = new Map(documentStepRecords(a).map(r => [r.id, r]));
        return documentStepRecords(b).filter(next => {
            if (!next.managed)
                return false;
            const before = old.get(next.id);
            return !before || JSON.stringify(before.step) !== JSON.stringify(next.step) || before.deleted !== next.deleted || native(a, next.id) !== native(b, next.id);
        }).map(r => r.id);
    }
    finally {
        a.destroy();
        b.destroy();
    }
}
export async function persistStepCausality(tx: TransactionSQL, actorId: string, contentId: string, generation: number, previous: Saved, current: Saved) {
    for (const stepId of changedManagedSteps(previous, current))
        await tx `INSERT INTO document_step_watermarks(content_id,generation,step_id,actor_id) VALUES(${contentId},${generation},${stepId},${actorId}) ON CONFLICT(content_id,generation,step_id,actor_id) DO UPDATE SET sequence=nextval('document_step_causal_sequence')`;
}
