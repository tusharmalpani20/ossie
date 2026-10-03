import type { TransactionSQL } from 'bun';
import * as Y from 'yjs';
import { documentTextRecords } from '@ossie/shared';
type Saved = {
    state: Uint8Array;
};
function ownership(type: Y.XmlFragment | Y.XmlElement | Y.XmlText): unknown {
    const runs: {
        client: number;
        clock: number;
        length: number;
    }[] = [];
    // Pinned Yjs traversal merges harmless splits and ignores deleted temporary
    // characters while retaining surviving XML node/character ownership.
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
    return JSON.stringify(ownership(block.get('body') as Y.XmlFragment));
}
export function changedManagedTexts(previous: Saved, current: Saved) {
    const a = new Y.Doc(), b = new Y.Doc();
    try {
        Y.applyUpdate(a, previous.state);
        Y.applyUpdate(b, current.state);
        const old = new Map(documentTextRecords(a).map(record => [record.id, record]));
        return documentTextRecords(b).filter(next => {
            if (!next.managed)
                return false;
            const before = old.get(next.id);
            return !before || JSON.stringify(before.body) !== JSON.stringify(next.body) || before.deleted !== next.deleted || native(a, next.id) !== native(b, next.id);
        }).map(record => record.id);
    }
    finally {
        a.destroy();
        b.destroy();
    }
}
export async function persistTextCausality(tx: TransactionSQL, actorId: string, contentId: string, generation: number, previous: Saved, current: Saved) {
    for (const blockId of changedManagedTexts(previous, current))
        await tx `INSERT INTO document_text_watermarks(content_id,generation,block_id,actor_id)
          VALUES(${contentId},${generation},${blockId},${actorId}) ON CONFLICT(content_id,generation,block_id,actor_id)
          DO UPDATE SET sequence=nextval('document_text_causal_sequence')`;
}
