import { validateDocumentAnnotations } from '@ossie/shared';
import type { CaptureFinishAction, CaptureRecord, CaptureRetakeRecovery } from './capture-types';
export const CAPTURE_MAX_RETAKE_BYTES = 512 * 1024;
function invalid(): never { throw new Error('The saved retake review needs repair. Keep its original capture.'); }
const id = (value: unknown): value is string => typeof value === 'string' && /^[0-7][0-9A-HJKMNP-TV-Z]{25}$/.test(value);
const uuid = (value: unknown): value is string => typeof value === 'string' && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value);
const text = (value: unknown, max: number) => typeof value === 'string' && value.length <= max && !value.includes('\0');
function object(value: unknown, required: string[], optional: string[] = []): asserts value is Record<string, unknown> {
 if (!value || typeof value !== 'object' || Array.isArray(value)) invalid();
 const proto=Object.getPrototypeOf(value), descriptors=Object.getOwnPropertyDescriptors(value);
 if (proto!==Object.prototype && proto!==null || required.some(key=>!Object.hasOwn(descriptors,key))) invalid();
 for(const key of Reflect.ownKeys(descriptors)) {
  if(typeof key!=='string' || !required.includes(key)&&!optional.includes(key)) invalid();
  const descriptor=descriptors[key]!;if(!descriptor.enumerable || !('value' in descriptor)) invalid();
 }
}
function array(value: unknown, max=200): asserts value is unknown[] {
 if(!Array.isArray(value) || Object.getPrototypeOf(value)!==Array.prototype || value.length>max) invalid();
 const descriptors=Object.getOwnPropertyDescriptors(value);
 if(Reflect.ownKeys(descriptors).length!==value.length+1) invalid();
 for(let i=0;i<value.length;i++) {const d=descriptors[String(i)];if(!d?.enumerable || !('value' in d)) invalid();}
}
function annotationData(value: unknown) {
 array(value);
 for(const mark of value) {
  // Inspect descriptors before the shared validator reads values; getters never run.
  object(mark,['id','type','x','y','label'],['width','height','endX','endY']);
 }
 return validateDocumentAnnotations(value);
}
function action(value: unknown, kind: CaptureRecord['scope']['kind']): CaptureFinishAction {
 object(value,['actionId','instruction','altText'],['includeSourceLink','annotations','redactionOperationId']);
 if(!id(value.actionId) || !text(value.instruction,1000) || !text(value.altText,1000)) invalid();
 const result: CaptureFinishAction={actionId:value.actionId,instruction:value.instruction as string,altText:value.altText as string};
 if(Object.hasOwn(value,'includeSourceLink')) {if(kind!=='document' || typeof value.includeSourceLink!=='boolean') invalid();result.includeSourceLink=value.includeSourceLink;}
 if(Object.hasOwn(value,'annotations')) {if(kind!=='document') invalid();result.annotations=annotationData(value.annotations);}
 if(Object.hasOwn(value,'redactionOperationId')) {if(!uuid(value.redactionOperationId)) invalid();result.redactionOperationId=value.redactionOperationId;}
 return result;
}
/** Copies bounded unfinished edits, without validating server or recording authority. */
export function validateCaptureRetakeReview(value: unknown, kind: CaptureRecord['scope']['kind']): CaptureRetakeRecovery['review'] {
 object(value,['title','summary','actions','excluded','selectedActionId']);
 if(!text(value.title,255) || !text(value.summary,2000)) invalid();
 array(value.actions);array(value.excluded);
 if(value.actions.length+value.excluded.length>200) invalid();
 const actions=value.actions.map(v=>action(v,kind)), excluded=value.excluded.map(v=>action(v,kind));
 const ids=new Set<string>();for(const item of [...actions,...excluded]) {if(ids.has(item.actionId)) invalid();ids.add(item.actionId);}
 if(value.selectedActionId!==null && (!id(value.selectedActionId)||!actions.some(v=>v.actionId===value.selectedActionId))) invalid();
 const parsed={title:value.title as string,summary:value.summary as string,actions,excluded,selectedActionId:value.selectedActionId as string|null};
 if(new TextEncoder().encode(JSON.stringify(parsed)).byteLength>CAPTURE_MAX_RETAKE_BYTES) invalid();
 return parsed;
}
/** Parses private device recovery only. The controller must attest every action against the original server session. */
export function validateCaptureRetakeRecovery(value: unknown, record: CaptureRecord): CaptureRetakeRecovery {
 object(value,['review','pending','results']);
 const review=validateCaptureRetakeReview(value.review,record.scope.kind);
 const {actions,excluded}=review;array(value.results);
 const reviewIds=new Set([...actions,...excluded].map(v=>v.actionId));
 const results: CaptureRetakeRecovery['results']=[], candidates=new Set<string>(), operations=new Set<string>();let unresolved=0;
 for(const raw of value.results) {
  object(raw,['sourceActionId','candidateActionId','operationId','choice']);
  if(!id(raw.sourceActionId)||!id(raw.candidateActionId)||raw.sourceActionId===raw.candidateActionId||!uuid(raw.operationId)
   ||raw.choice!==null&&raw.choice!=='original'&&raw.choice!=='candidate'||candidates.has(raw.candidateActionId)||operations.has(raw.operationId)) invalid();
  candidates.add(raw.candidateActionId);operations.add(raw.operationId);if(raw.choice===null) unresolved++;
  results.push({sourceActionId:raw.sourceActionId,candidateActionId:raw.candidateActionId,operationId:raw.operationId,choice:raw.choice});
 }
 // Replay immutable associations in order. A candidate becomes a current action only after its explicit choice.
 const current=new Set([...reviewIds,...results.map(v=>v.sourceActionId)].filter(v=>!candidates.has(v)));
 let encounteredUnresolved=false;
 for(const result of results) {
  if(!current.has(result.sourceActionId) || encounteredUnresolved) invalid();
  encounteredUnresolved=result.choice===null;
  if(result.choice==='candidate') {current.delete(result.sourceActionId);current.add(result.candidateActionId);}
 }
 if(current.size!==reviewIds.size || [...current].some(v=>!reviewIds.has(v)) || unresolved>1) invalid();
 let pending: CaptureRetakeRecovery['pending']=null;
 if(value.pending!==null) {
  object(value.pending,['sourceActionId','operationId']);
  if(!id(value.pending.sourceActionId)||!uuid(value.pending.operationId)||!current.has(value.pending.sourceActionId)
   ||operations.has(value.pending.operationId)||unresolved||record.finish!==null||record.saved!==null||record.redaction?.pending
   ||!record.serverReceipt||!['active','paused'].includes(record.serverReceipt.state)
   ||!['recording','reviewing','paused','interrupted'].includes(record.localState)
   ||record.pendingAction && record.pendingAction.operationId!==value.pending.operationId) invalid();
  pending={sourceActionId:value.pending.sourceActionId,operationId:value.pending.operationId};
 }
 if(unresolved && (record.finish!==null||record.saved!==null||record.pendingAction!==null||record.redaction?.pending)) invalid();
 const parsed: CaptureRetakeRecovery={review,pending,results};
 if(new TextEncoder().encode(JSON.stringify(parsed)).byteLength>CAPTURE_MAX_RETAKE_BYTES) invalid();
 return parsed;
}
