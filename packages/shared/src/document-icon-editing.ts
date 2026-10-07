import * as Y from 'yjs';
import {decodeDraft} from './draft';
import {invalidDraft,materializeDraft,validateDocumentIcon} from './draft-validation';

/** Reviewed values only; live callers also fence native ownership and authority. */
export function editDocumentIcon(doc:Y.Doc,expected:string|null,value:string|null,origin:object):boolean{
 const source=validateDocumentIcon(expected),next=validateDocumentIcon(value);
 if(!origin||typeof origin!=='object')return invalidDraft();
 const draft=materializeDraft(doc);
 if(draft.kind!=='document'||draft.icon!==source)return invalidDraft();
 if(draft.icon===next)return false;
 // Retained tombstones count too; allocate with the actor's native identity.
 const candidate=new Y.Doc({gc:false});
 try{Y.applyUpdate(candidate,Y.encodeStateAsUpdate(doc));candidate.clientID=doc.clientID;
  candidate.transact(()=>candidate.getMap('draft').set('icon',next));decodeDraft(Y.encodeStateAsUpdate(candidate));
 }finally{candidate.destroy();}
 doc.transact(()=>doc.getMap('draft').set('icon',next),origin);return true;
}
