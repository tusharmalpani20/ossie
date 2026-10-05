import type { TransactionSQL } from 'bun';
import * as Y from 'yjs';
import { documentSectionRecords } from '@ossie/shared';
type Saved = {
    state: Uint8Array;
};
/** Merge harmless split runs while retaining surviving native node/item identity. */
function ownership(type: {
    _start: Y.Item | null;
    _item: Y.Item | null;
}): unknown {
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
    const id = type._item?.id;
    const integrated = id ? { client: id.client, clock: id.clock } : null;
    if (type instanceof Y.XmlFragment || type instanceof Y.XmlElement)
        return { integrated, runs, children: type.toArray().map(child => child instanceof Y.AbstractType ? ownership(child) : child) };
    return { integrated, runs };
}
function native(doc: Y.Doc, id: string) {
    const root = doc.getMap('draft'), section = (root.get('sections') as Y.Map<Y.Map<unknown>>).get(id)!, blocks = root.get('blocks') as Y.Map<Y.Map<unknown>>;
    const order = section.get('blockOrder') as Y.Array<string>;
    return JSON.stringify({ map: section._item?.id, title: ownership(section.get('title') as Y.Text), order: ownership(order), children: order.toArray().map(id => {
            const block = blocks.get(id)!;
            return { map: block._item?.id, source: block.get('type') === 'step' ? block._map.get('sourceUrl')?.id : undefined,
                fields: [...block].filter(([, value]) => value instanceof Y.AbstractType).map(([field, value]) => [field, ownership(value as {
                        _start: Y.Item | null;
                        _item: Y.Item | null;
                    })]) };
        }) });
}
export function changedManagedSections(previous: Saved, current: Saved) {
    const a = new Y.Doc(), b = new Y.Doc();
    try {
        Y.applyUpdate(a, previous.state);
        Y.applyUpdate(b, current.state);
        const old = new Map(documentSectionRecords(a).map(record => [record.id, record]));
        return documentSectionRecords(b).filter(next => {
            if (!next.managed)
                return false;
            const before = old.get(next.id);
            return !before || before.deleted !== next.deleted || JSON.stringify(before.section) !== JSON.stringify(next.section) || native(a, next.id) !== native(b, next.id);
        }).map(record => record.id);
    }
    finally {
        a.destroy();
        b.destroy();
    }
}
export async function persistSectionCausality(tx: TransactionSQL, actorId: string, contentId: string, generation: number, previous: Saved, current: Saved) {
    for (const sectionId of changedManagedSections(previous, current))
        await tx `INSERT INTO document_section_watermarks(content_id,generation,section_id,actor_id) VALUES(${contentId},${generation},${sectionId},${actorId})
      ON CONFLICT(content_id,generation,section_id,actor_id) DO UPDATE SET sequence=nextval('document_section_causal_sequence')`;
}
