import * as Y from 'yjs';
import { ApiError } from './core';
import {frozenNativeFieldSignature} from './collaboration-frozen-native-fields';

type Saved = {state: Uint8Array};
const invalid = () => new ApiError(422, 'This Draft update is invalid or changes unsupported structure.');

function visible(doc:Y.Doc,id:string,map:Y.Map<unknown>){
  const root=doc.getMap('draft'),chapters=root.get('chapters'),screens=root.get('screens'),order=root.get('chapterOrder');
  if(map.get('deleted')!==false||!(chapters instanceof Y.Map)||!(screens instanceof Y.Map)||!(order instanceof Y.Array))return false;
  const screenId=map.get('screenId');if(typeof screenId!=='string')return false;
  const screen=screens.get(screenId);
  if(!(screen instanceof Y.Map)||screen.get('deleted')===true||!(screen.get('overlayOrder') instanceof Y.Array)||!(screen.get('overlayOrder') as Y.Array<string>).toArray().includes(id))return false;
  return order.toArray().some(chapterId=>{const chapter=chapters.get(chapterId);return chapter instanceof Y.Map&&chapter.get('deleted')!==true&&chapter.get('screenOrder') instanceof Y.Array&&(chapter.get('screenOrder') as Y.Array<string>).toArray().includes(map.get('screenId') as string);});
}
/** Only visible CTA labels are native; all other field/container ownership stays frozen. */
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
            if(!target||target.get('type')!=='cta'||JSON.stringify(frozenNativeFieldSignature(value,visible(a,id,value)?['title','accessibleText']:[]))!==JSON.stringify(frozenNativeFieldSignature(target,visible(b,id,target)?['title','accessibleText']:[])))throw invalid();
        }
    } finally {a.destroy();b.destroy();}
}
