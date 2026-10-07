import * as Y from 'yjs';
import {draftId,invalidDraft} from './draft-validation';
import {getDemoTextNoteBody} from './demo-text-note-editing';

/** Bind visible native prose without decoding temporarily incomplete editor
 * content: corrective Undo must keep access to the original fragment. */
export function getDemoBody(doc:Y.Doc,id:string):Y.XmlFragment{
 draftId(id);
 const root=doc.getMap('draft'),screens=root.get('screens');
 if(!(screens instanceof Y.Map)||!screens.has(id))return getDemoTextNoteBody(doc,id);
 const screen=screens.get(id),chapters=root.get('chapters'),chapterOrder=root.get('chapterOrder'),overlays=root.get('overlays');
 if(root.get('kind')!=='demo'||!(screen instanceof Y.Map)||screen.get('id')!==id||screen.get('deleted')!==false||
   !['welcome','finish'].includes(screen.get('cardKind') as string)||!(chapters instanceof Y.Map)||!(chapterOrder instanceof Y.Array)||!(overlays instanceof Y.Map))return invalidDraft();
 const order=screen.get('overlayOrder');
 if(!(order instanceof Y.Array)||order.length!==1)return invalidDraft();
 const actionId=draftId(order.get(0)),action=overlays.get(actionId);
 if(actionId===id||!(action instanceof Y.Map)||action.get('id')!==actionId||action.get('type')!=='cta'||action.get('screenId')!==id||action.get('deleted')!==false)return invalidDraft();
 for(const [otherId,other] of screens){
  const otherOrder=other instanceof Y.Map?other.get('overlayOrder'):null;
  if(otherId!==id&&otherOrder instanceof Y.Array&&otherOrder.toArray().includes(actionId))return invalidDraft();
 }
 let ownerId:string|null=null;
 for(const [chapterId,chapter] of chapters){
  const screenOrder=chapter instanceof Y.Map?chapter.get('screenOrder'):null;
  if(!(screenOrder instanceof Y.Array))continue;
  const count=screenOrder.toArray().filter(value=>value===id).length;
  if(!count)continue;
  if(count!==1||ownerId!==null||chapter.get('id')!==chapterId||chapter.has('deleted')&&chapter.get('deleted')!==false)return invalidDraft();
  ownerId=draftId(chapterId);
 }
 if(ownerId===null||chapterOrder.toArray().filter(value=>value===ownerId).length!==1)return invalidDraft();
 const body=screen.get('body');
 if(!(body instanceof Y.XmlFragment)||body instanceof Y.XmlElement)return invalidDraft();
 return body;
}
