import * as Y from 'yjs';
import {draftId,invalidDraft} from './draft-validation';

/** Native membership checks deliberately avoid decoding prose that corrective Undo may repair. */
export function getVisibleDemoTextNote(doc:Y.Doc,id:string):Y.Map<unknown>{
 const root=doc.getMap('draft'),overlays=root.get('overlays'),screens=root.get('screens'),chapters=root.get('chapters'),chapterOrder=root.get('chapterOrder');
 if(root.get('kind')!=='demo'||!(overlays instanceof Y.Map)||!(screens instanceof Y.Map)||!(chapters instanceof Y.Map)||!(chapterOrder instanceof Y.Array))return invalidDraft();
 const note=overlays.get(draftId(id));
 if(!(note instanceof Y.Map)||note.get('id')!==id||note.get('type')!=='text'||note.get('deleted')!==false)return invalidDraft();
 const screenId=draftId(note.get('screenId')),screen=screens.get(screenId);
 if(!(screen instanceof Y.Map)||screen.get('id')!==screenId||screen.has('deleted')&&screen.get('deleted')!==false)return invalidDraft();
 const overlayOrder=screen.get('overlayOrder');
 if(!(overlayOrder instanceof Y.Array)||overlayOrder.toArray().filter(value=>value===id).length!==1)return invalidDraft();
 // A managed Note has one permanent Screen owner, including retained hidden records.
 for(const [otherId,other] of screens){
  if(otherId===screenId)continue;
  const order=other instanceof Y.Map?other.get('overlayOrder'):null;
  if(order instanceof Y.Array&&order.toArray().includes(id))return invalidDraft();
 }
 let ownerId:string|null=null;
 for(const [chapterId,chapter] of chapters){
  if(!(chapter instanceof Y.Map))continue;
  const order=chapter.get('screenOrder');
  if(!(order instanceof Y.Array))continue;
  const count=order.toArray().filter(value=>value===screenId).length;
  if(!count)continue;
  if(count!==1||ownerId!==null||chapter.get('id')!==chapterId||chapter.has('deleted')&&chapter.get('deleted')!==false)return invalidDraft();
  ownerId=draftId(chapterId);
 }
 if(ownerId===null||chapterOrder.toArray().filter(value=>value===ownerId).length!==1)return invalidDraft();
 return note;
}

/** Bind the retained fragment directly; labels and rich-body grammar may be temporarily invalid while typing. */
export function getDemoTextNoteBody(doc:Y.Doc,id:string):Y.XmlFragment{
 const body=getVisibleDemoTextNote(doc,id).get('body');
 if(!(body instanceof Y.XmlFragment)||body instanceof Y.XmlElement)return invalidDraft();
 return body;
}
