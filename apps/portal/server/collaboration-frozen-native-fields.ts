import * as Y from 'yjs';
import {ApiError} from './core';
const invalid=()=>new ApiError(422,'This Draft update is invalid or changes unsupported structure.');

function identity(type: {_item: Y.Item | null}) {
    return type._item?.id;
}
function fieldSignature(value: unknown): unknown {
    if(value instanceof Y.Map || value instanceof Y.Text)return frozenNativeFieldSignature(value);
    if(value instanceof Y.AbstractType)throw invalid();
    return value;
}
/** Freeze native fields and surviving/deleted ownership outside explicitly mutable text.
 * Keeping deleted runs also rejects a raw temporary edit which returns to equal text.
 * Merge adjacent runs so a harmless encoded-state split does not become an edit.
 */
export function frozenNativeFieldSignature(type: Y.Map<unknown> | Y.Text, mutableTextKeys: readonly string[] = []): unknown {
    if (type instanceof Y.Map) {
        return {id:identity(type), fields:[...type._map].sort(([a],[b])=>a.localeCompare(b)).map(([key,item])=>({
            key, id:item.id, deleted:item.deleted,
            value:mutableTextKeys.includes(key) && type.get(key) instanceof Y.Text ? {id:identity(type.get(key) as Y.Text)} : fieldSignature(type.get(key)),
        }))};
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
