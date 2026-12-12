import { captureId, operationId } from './capture-transport';
import { validateCaptureRetakeReview } from './capture-retake';
import type { CaptureRetakeRecovery } from './capture-types';
export type CaptureRetakeCommand =
 | { action:'captureArmRetake'; captureSessionId:string; sourceActionId:string; review:CaptureRetakeRecovery['review'] }
 | { action:'captureCancelRetake'; captureSessionId:string; operationId:string }
 | { action:'captureChooseRetake'; captureSessionId:string; operationId:string; choice:'original'|'candidate'; replacement?:{instruction:string;altText:string;includeSourceLink?:boolean} };
function invalid():never {throw new Error('Use the original capture and a valid retake review.');}
function fields(value:unknown,required:string[],optional:string[]=[]):asserts value is Record<string,unknown> {
 if(!value||typeof value!=='object'||Array.isArray(value))invalid();
 const proto=Object.getPrototypeOf(value),ds=Object.getOwnPropertyDescriptors(value);
 if(proto!==Object.prototype&&proto!==null||required.some(key=>!Object.hasOwn(ds,key)))invalid();
 for(const key of Reflect.ownKeys(ds)){
  if(typeof key!=='string'||!required.includes(key)&&!optional.includes(key))invalid();
  const d=ds[key]!;if(!d.enumerable||!('value' in d))invalid();
 }
}
/** Copy UI proposals synchronously. Actual kind, authority and receipts are checked by the broker/controller. */
export function captureRetakeCommand(value:unknown):CaptureRetakeCommand {
 // Inspect action through a descriptor so routing cannot execute an accessor.
 if(!value||typeof value!=='object')invalid();
 const action=Object.getOwnPropertyDescriptor(value,'action');if(!action?.enumerable||!('value' in action))invalid();
 const name=action.value;
 if(name==='captureArmRetake'){
  fields(value,['action','captureSessionId','sourceActionId','review']);
  if(!captureId(value.captureSessionId)||!captureId(value.sourceActionId))invalid();
  return {action:name,captureSessionId:value.captureSessionId,sourceActionId:value.sourceActionId,review:validateCaptureRetakeReview(value.review,'document')};
 }
 if(name==='captureCancelRetake'){
  fields(value,['action','captureSessionId','operationId']);
  if(!captureId(value.captureSessionId)||!operationId(value.operationId))invalid();
  return {action:name,captureSessionId:value.captureSessionId,operationId:value.operationId.toLowerCase()};
 }
 if(name==='captureChooseRetake'){
  fields(value,['action','captureSessionId','operationId','choice'],['replacement']);
  if(!captureId(value.captureSessionId)||!operationId(value.operationId)||value.choice!=='original'&&value.choice!=='candidate')invalid();
  if(value.choice==='candidate'&&!Object.hasOwn(value,'replacement')||value.choice==='original'&&Object.hasOwn(value,'replacement'))invalid();
  const parsed:Extract<CaptureRetakeCommand,{action:'captureChooseRetake'}>={action:name,captureSessionId:value.captureSessionId,operationId:value.operationId.toLowerCase(),choice:value.choice};
  if(Object.hasOwn(value,'replacement')){
   fields(value.replacement,['instruction','altText'],['includeSourceLink']);const replacement=value.replacement;
   if(![replacement.instruction,replacement.altText].every(v=>typeof v==='string'&&v.length<=1000&&!v.includes('\0')))invalid();
   parsed.replacement={instruction:replacement.instruction as string,altText:replacement.altText as string};
   if(Object.hasOwn(replacement,'includeSourceLink')){if(typeof replacement.includeSourceLink!=='boolean')invalid();parsed.replacement.includeSourceLink=replacement.includeSourceLink;}
  }
  return parsed;
 }
 return invalid();
}
