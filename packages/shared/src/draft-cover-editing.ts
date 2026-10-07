import * as Y from 'yjs';
import { decodeDraft } from './draft';
import type { DraftCover } from './draft-types';
import { invalidDraft, materializeDraft, validateDraftCover } from './draft-validation';

/** Reviewed values only; live callers must also fence native ownership and room authority. */
export function editDraftCover(doc:Y.Doc, expected:DraftCover|null, value:DraftCover|null, origin:object):boolean {
  const source=validateDraftCover(expected),next=validateDraftCover(value);
  if(!origin||typeof origin!=='object')return invalidDraft();
  const draft=materializeDraft(doc);
  if(JSON.stringify(draft.cover)!==JSON.stringify(source))return invalidDraft();
  if(JSON.stringify(draft.cover)===JSON.stringify(next))return false;
  // Preflight retained tombstones with the actor's native allocation identity.
  const candidate=new Y.Doc({gc:false});
  try {
    Y.applyUpdate(candidate,Y.encodeStateAsUpdate(doc));candidate.clientID=doc.clientID;
    candidate.transact(()=>candidate.getMap('draft').set('cover',next));
    decodeDraft(Y.encodeStateAsUpdate(candidate));
  }finally{candidate.destroy();}
  doc.transact(()=>doc.getMap('draft').set('cover',next),origin);
  return true;
}
