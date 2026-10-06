import * as Y from 'yjs';
import {ApiError} from './core';
const invalid=()=>new ApiError(422,'This Draft update is invalid or changes unsupported structure.');

function identity(type: {_item: Y.Item | null}) {
    return type._item?.id;
}
function fieldSignature(value: unknown): unknown {
    if(value instanceof Y.Map || value instanceof Y.Text || value instanceof Y.XmlFragment)return frozenNativeFieldSignature(value);
    if(value instanceof Y.AbstractType)throw invalid();
    return value;
}
/** Freeze native fields and surviving/deleted ownership outside explicitly mutable text.
 * Keeping deleted runs also rejects a raw temporary edit which returns to equal text.
 * Merge adjacent runs so a harmless encoded-state split does not become an edit.
 */
export function frozenNativeFieldSignature(type: Y.Map<unknown> | Y.Text | Y.XmlFragment, mutableTextKeys: readonly string[] = [], mutableXmlKeys: readonly string[] = []): unknown {
    if (type instanceof Y.Map) {
        return {id:identity(type), fields:[...type._map].sort(([a],[b])=>a.localeCompare(b)).map(([key,item])=>({
            key, id:item.id, deleted:item.deleted,
            // Mutable prose retains its owning field Item and root container.
            // Descendants may change through the validated rich-body grammar.
            value:mutableTextKeys.includes(key) && type.get(key) instanceof Y.Text || mutableXmlKeys.includes(key) && type.get(key) instanceof Y.XmlFragment
                ? {id:identity(type.get(key) as Y.AbstractType<unknown>)} : fieldSignature(type.get(key)),
        }))};
    }
    // XML attributes have native ownership too, including keys removed before
    // the batch completes. Surviving JSON alone cannot detect that round trip.
    if (type instanceof Y.XmlText || type instanceof Y.XmlFragment) {
        const attributes = type instanceof Y.XmlText || type instanceof Y.XmlElement
            ? [...type._map].sort(([a], [b]) => a.localeCompare(b)).map(([key, item]) => ({ key, id: item.id, deleted: item.deleted, value: fieldSignature(type.getAttribute(key)) }))
            : [];
        const runs: { client: number; clock: number; length: number; deleted: boolean; countable: boolean }[] = [];
        for (let item = type._start; item; item = item.right) {
            const last = runs.at(-1);
            if (last && last.client === item.id.client && last.clock + last.length === item.id.clock && last.deleted === item.deleted && last.countable === item.countable) last.length += item.length;
            else runs.push({ client: item.id.client, clock: item.id.clock, length: item.length, deleted: item.deleted, countable: item.countable });
        }
        return { id: identity(type), attributes, runs, ...(type instanceof Y.XmlText
            ? { value: type.toDelta() }
            : { ...(type instanceof Y.XmlElement ? { nodeName: type.nodeName } : {}), children: type.toArray().map(fieldSignature) }) };
    }
    if (type instanceof Y.Text) {
        const runs:{client:number;clock:number;length:number;deleted:boolean}[]=[];
        for(let item=type._start;item;item=item.right){
            const last=runs.at(-1);
            if(last&&last.client===item.id.client&&last.clock+last.length===item.id.clock&&last.deleted===item.deleted)last.length+=item.length;
            else runs.push({client:item.id.client,clock:item.id.clock,length:item.length,deleted:item.deleted});
        }
        return {id:identity(type), value:type.toDelta(), runs};
    }
    throw invalid();
}
