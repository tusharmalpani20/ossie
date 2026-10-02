import type { TransactionSQL } from 'bun';
import * as Y from 'yjs';
import { documentHeaderRecords } from '@ossie/shared';
type Saved = {
    state: Uint8Array;
};
function ownership(type: Y.Text) {
    const runs: {
        client: number;
        clock: number;
        length: number;
    }[] = [];
    // Merge harmless splits and ignore temporary deleted characters; retain every
    // surviving title character's ownership, including canonical-equal rewrites.
    for (let item = type._start; item; item = item.right) {
        if (item.deleted || !item.countable)
            continue;
        const last = runs.at(-1);
        if (last && last.client === item.id.client && last.clock + last.length === item.id.clock)
            last.length += item.length;
        else
            runs.push({ client: item.id.client, clock: item.id.clock, length: item.length });
    }
    return runs;
}
function native(doc: Y.Doc, id: string) {
    const block = (doc.getMap('draft').get('blocks') as Y.Map<Y.Map<unknown>>).get(id)!;
    return JSON.stringify(ownership(block.get('title') as Y.Text));
}
export function changedManagedHeaders(previous: Saved, current: Saved) {
    const a = new Y.Doc(), b = new Y.Doc();
    try {
        Y.applyUpdate(a, previous.state);
        Y.applyUpdate(b, current.state);
        const old = new Map(documentHeaderRecords(a).map(r => [r.id, r]));
        return documentHeaderRecords(b).filter(next => {
            if (!next.managed)
                return false;
            const before = old.get(next.id);
            return !before || JSON.stringify(before.header) !== JSON.stringify(next.header) || before.deleted !== next.deleted || native(a, next.id) !== native(b, next.id);
        }).map(r => r.id);
    }
    finally {
        a.destroy();
        b.destroy();
    }
}
export async function persistHeaderCausality(tx: TransactionSQL, actorId: string, contentId: string, generation: number, previous: Saved, current: Saved) {
    for (const headerId of changedManagedHeaders(previous, current))
        await tx `INSERT INTO document_header_watermarks(content_id,generation,header_id,actor_id) VALUES(${contentId},${generation},${headerId},${actorId}) ON CONFLICT(content_id,generation,header_id,actor_id) DO UPDATE SET sequence=nextval('document_header_causal_sequence')`;
}
