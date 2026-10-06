import * as Y from 'yjs';
import { ApiError } from './core';

type Saved = {state: Uint8Array};
const invalid = () => new ApiError(422, 'This Draft update is invalid or changes unsupported structure.');

function identity(type: {_item: Y.Item | null}) {
    return type._item?.id;
}
function fieldSignature(value: unknown): unknown {
    if(value instanceof Y.Map || value instanceof Y.Text)return signature(value);
    if(value instanceof Y.AbstractType)throw invalid();
    return value;
}
/** Freeze CTA fields and surviving/deleted native ownership during schema preparation.
 * Keeping deleted runs also rejects a raw temporary edit which returns to equal text.
 * Merge adjacent runs so a harmless encoded-state split does not become an edit.
 */
function signature(type: Y.Map<unknown> | Y.Text): unknown {
    if (type instanceof Y.Map) {
        return {id:identity(type), fields:[...type._map].sort(([a],[b])=>a.localeCompare(b)).map(([key,item])=>({
            key, id:item.id, deleted:item.deleted,
            value:fieldSignature(type.get(key)),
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
/** No CTA authoring route exists yet; decode support never authorizes raw writes. */
export function assertFrozenDemoCtas(previous: Saved, current: Saved) {
    const a=new Y.Doc(), b=new Y.Doc();
    try {
        Y.applyUpdate(a,previous.state);Y.applyUpdate(b,current.state);
        if(a.getMap('draft').get('kind')!=='demo')return;
        const old=a.getMap('draft').get('overlays') as Y.Map<Y.Map<unknown>>,next=b.getMap('draft').get('overlays') as Y.Map<Y.Map<unknown>>;
        const before=[...old].filter(([,value])=>value.get('type')==='cta'),after=[...next].filter(([,value])=>value.get('type')==='cta');
        if(before.length!==after.length)throw invalid();
        for(const [id,value] of before){
            const target=next.get(id);
            if(!target||target.get('type')!=='cta'||JSON.stringify(signature(value))!==JSON.stringify(signature(target)))throw invalid();
        }
    } finally {a.destroy();b.destroy();}
}
