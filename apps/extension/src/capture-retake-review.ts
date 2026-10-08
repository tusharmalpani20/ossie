import { validateCaptureRetakeReview } from './capture-retake';
import type { CaptureRetakeRecovery } from './capture-types';
import type { CaptureAction, CaptureKind, CaptureSelection } from './capture-ui-types';
export type CaptureReviewedAction = CaptureSelection & { source: CaptureAction };
export type CaptureRetakeReviewView = {
 items: CaptureReviewedAction[]; removed: CaptureReviewedAction[]; selected: string|null; title: string; summary: string;
 unresolved: { result: CaptureRetakeRecovery['results'][number]; source: CaptureAction; candidate: CaptureAction } | null;
};
function invalid():never {throw new Error('The complete capture review could not be confirmed. Check its original recovery item.');}
const id=(value:unknown)=>typeof value==='string'&&/^[0-7][0-9A-HJKMNP-TV-Z]{25}$/.test(value);
const text=(value:unknown,max:number)=>typeof value==='string'&&value.length<=max&&!value.includes('\0');
function fields(value:unknown,keys:string[]):asserts value is Record<string,unknown> {
 if(!value||typeof value!=='object'||Array.isArray(value)) invalid();
 const proto=Object.getPrototypeOf(value),ds=Object.getOwnPropertyDescriptors(value);
 if(proto!==Object.prototype&&proto!==null||Reflect.ownKeys(ds).length!==keys.length) invalid();
 for(const key of keys){const d=ds[key];if(!d?.enumerable||!('value' in d)) invalid();}
}
function checkedSource(value:unknown,sequence:number):CaptureAction {
 fields(value,['capturedAt','id','sequence','instruction','pageTitle','sourceUrl','viewport','click','assetId']);
 if(!id(value.id)||!id(value.assetId)||value.sequence!==sequence||!text(value.instruction,1000)||!text(value.pageTitle,255)
  ||typeof value.capturedAt!=='string'||value.capturedAt.length>40||!Number.isFinite(Date.parse(value.capturedAt))||new Date(value.capturedAt).toISOString()!==value.capturedAt) invalid();
 fields(value.viewport,['width','height']);fields(value.click,['x','y']);
 if(![value.viewport.width,value.viewport.height].every(n=>typeof n==='number'&&Number.isSafeInteger(n)&&n>0&&n<=32768)
  ||![value.click.x,value.click.y].every(n=>typeof n==='number'&&Number.isFinite(n)&&n>=0&&n<=1)) invalid();
 if(value.sourceUrl!==null){
  if(!text(value.sourceUrl,2048)) invalid();
  try{const url=new URL(value.sourceUrl as string);if(!['http:','https:'].includes(url.protocol)||url.username||url.password||url.search||url.hash) invalid();}catch{invalid();}
 }
 return structuredClone(value) as CaptureAction;
}
/** Joins checked broker metadata with validated private recovery; never establishes receipt or page authority. */
export function captureRetakeReview(rows:CaptureAction[],options:{kind:CaptureKind;confirmedCount:number;retake?:CaptureRetakeRecovery}):CaptureRetakeReviewView {
 if(!Array.isArray(rows)||Object.getPrototypeOf(rows)!==Array.prototype||!Number.isSafeInteger(options.confirmedCount)
  ||options.confirmedCount<0||options.confirmedCount>200||rows.length!==options.confirmedCount) invalid();
 const descriptors=Object.getOwnPropertyDescriptors(rows);if(Reflect.ownKeys(descriptors).length!==rows.length+1) invalid();
 const sources=new Map<string,CaptureAction>();
 for(let i=0;i<rows.length;i++){
  const d=descriptors[String(i)];if(!d?.enumerable||!('value' in d)) invalid();
  const source=checkedSource(d.value,i+1);if(sources.has(source.id)) invalid();sources.set(source.id,source);
 }
 const defaults=(source:CaptureAction):CaptureReviewedAction=>({actionId:source.id,instruction:source.instruction,altText:'',source:structuredClone(source)});
 if(!options.retake){const items=[...sources.values()].map(defaults);return {items,removed:[],selected:items[0]?.actionId??null,title:'',summary:'',unresolved:null};}
 const recovery=options.retake,review=validateCaptureRetakeReview(recovery.review,options.kind);
 const join=(item:CaptureSelection):CaptureReviewedAction=>{
  const source=sources.get(item.actionId);if(!source) invalid();return {...item,source:structuredClone(source)};
 };
 const items=review.actions.map(join),removed=review.excluded.map(join),known=new Set([...items,...removed].map(v=>v.actionId));
 // Recheck choice coherence at the presentation boundary without inventing receipt authority.
 if(!Array.isArray(recovery.results)||recovery.results.length>200) invalid();
 const candidates=new Set(recovery.results.map(v=>v.candidateActionId)),operations=new Set(recovery.results.map(v=>v.operationId));
 if(candidates.size!==recovery.results.length||operations.size!==recovery.results.length) invalid();
 const current=new Set([...known,...recovery.results.map(v=>v.sourceActionId)].filter(v=>!candidates.has(v)));
 let hasUnresolved=false;
 for(const result of recovery.results){
  if(!current.has(result.sourceActionId)||hasUnresolved||result.choice!==null&&result.choice!=='original'&&result.choice!=='candidate') invalid();
  hasUnresolved=result.choice===null;
  if(result.choice==='candidate'){current.delete(result.sourceActionId);current.add(result.candidateActionId);}
 }
 if(current.size!==known.size||[...current].some(v=>!known.has(v))) invalid();
 let unresolved:CaptureRetakeReviewView['unresolved']=null;
 for(const result of recovery.results){
  const source=sources.get(result.sourceActionId),candidate=sources.get(result.candidateActionId);
  if(!source||!candidate||source.sequence>=candidate.sequence) invalid();
  known.add(result.sourceActionId);known.add(result.candidateActionId);
  if(result.choice===null){if(unresolved) invalid();unresolved={result:structuredClone(result),source:structuredClone(source),candidate:structuredClone(candidate)};}
 }
 if(recovery.pending&&!sources.has(recovery.pending.sourceActionId)) invalid();
 for(const source of sources.values())if(!known.has(source.id))items.push(defaults(source));
 return {items,removed,selected:review.selectedActionId??items[0]?.actionId??null,title:review.title,summary:review.summary,unresolved};
}
