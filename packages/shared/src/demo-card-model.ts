import * as Y from 'yjs';
import type {DemoCardKind,DemoCardScreen,DemoGuideDestination,DraftBody} from './draft-types';
import {draftId,draftString,invalidDraft,materializeDemoCta} from './draft-validation';
import {validateDemoCtaInput} from './demo-cta-lifecycle';
import {draftBodyToNative,validateCanonicalDraftBody} from './draft-body-canonical';
import {materializeDraftBody} from './draft-body-validation';

export type {DemoCardKind,DemoCardScreen} from './draft-types';
export type DemoCardActionInput={title:string;accessibleText:string;style:'primary'|'neutral';destination:DemoGuideDestination};
export type DemoCardInput={cardKind:DemoCardKind;title:string;body:DraftBody;action:DemoCardActionInput};
const rect={x:0,y:0,width:1,height:1} as const;
function plainData(value:unknown):Record<string,unknown>{
 if(!value||typeof value!=='object'||Array.isArray(value))return invalidDraft();
 const prototype=Object.getPrototypeOf(value);
 if(prototype!==Object.prototype&&prototype!==null)return invalidDraft();
 const fields=Object.getOwnPropertyDescriptors(value);
 if(Reflect.ownKeys(value).some(key=>typeof key!=='string'||!fields[key]?.enumerable||!('value' in fields[key]!)))return invalidDraft();
 return value as Record<string,unknown>;
}
function exact(value:unknown,keys:readonly string[]):Record<string,unknown>{
 plainData(value);
 const object=value as Record<string,unknown>;
 if(Object.keys(object).length!==keys.length||Object.keys(object).some(key=>!keys.includes(key)))return invalidDraft();
 return object;
}
function kind(value:unknown):DemoCardKind{if(value!=='welcome'&&value!=='finish')return invalidDraft();return value;}
function label(value:unknown):string{
 const text=draftString(value,1,1000);
 if(!text.trim()||/[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/u.test(text))return invalidDraft();
 return text;
}
function action(value:unknown,cardKind:DemoCardKind):DemoCardActionInput{
 const raw=exact(value,['title','accessibleText','style','destination']);
 plainData(raw.destination);
 const validated=validateDemoCtaInput({...raw,rect:{...rect}});
 if(cardKind==='finish'&&validated.destination.type!=='finish')return invalidDraft();
 // Existing CTA input validation checks labels; cards retain their literal text.
 return {title:label(raw.title),accessibleText:label(raw.accessibleText),style:validated.style,destination:validated.destination};
}
export function validateDemoCardInput(value:unknown):DemoCardInput{
 const raw=exact(value,['cardKind','title','body','action']),cardKind=kind(raw.cardKind);
 validateCanonicalDraftBody(raw.body);
 return {cardKind,title:label(raw.title),body:structuredClone(raw.body),action:action(raw.action,cardKind)};
}
export function initialDemoCard(id:string,actionId:string,input:DemoCardInput):DemoCardScreen{
 draftId(id);draftId(actionId);if(id===actionId)return invalidDraft();const value=validateDemoCardInput(input);
 return {id,title:value.title,cardKind:value.cardKind,body:value.body,overlays:[{id:actionId,type:'cta',title:value.action.title,accessibleText:value.action.accessibleText,rect:{...rect},trigger:'click',enabled:true,destination:value.action.destination,style:value.action.style}]};
}
/** Recovery uses the IDs saved by the original creation receipt, never new allocation. */
export function canonicalInitialDemoCard(id:string,actionId:string,input:DemoCardInput):string{return JSON.stringify(initialDemoCard(id,actionId,input));}
/** Detached native maps must be inserted together by a guarded semantic operation. */
export function createDemoCardNative(value:DemoCardScreen):{screen:Y.Map<unknown>;action:Y.Map<unknown>}{
 const raw=exact(value,['id','title','cardKind','body','overlays']);
 if(!Array.isArray(raw.overlays)||raw.overlays.length!==1)return invalidDraft();
 const cta=exact(raw.overlays[0],['id','type','title','accessibleText','rect','trigger','enabled','destination','style']);
 if(cta.type!=='cta'||cta.trigger!=='click'||cta.enabled!==true)return invalidDraft();
 const geometry=exact(cta.rect,['x','y','width','height']);
 if(geometry.x!==0||geometry.y!==0||geometry.width!==1||geometry.height!==1)return invalidDraft();
 const card=initialDemoCard(draftId(raw.id),draftId(cta.id),{cardKind:kind(raw.cardKind),title:label(raw.title),body:raw.body as DraftBody,action:{title:label(cta.title),accessibleText:label(cta.accessibleText),style:cta.style as DemoCardActionInput['style'],destination:cta.destination as DemoGuideDestination}}),chosen=card.overlays[0];
 const order=new Y.Array<string>();order.insert(0,[chosen.id]);
 return {screen:new Y.Map<unknown>([['id',card.id],['title',new Y.Text(card.title)],['cardKind',card.cardKind],['body',draftBodyToNative(card.body)],['overlayOrder',order],['deleted',false]]),
 action:new Y.Map<unknown>([['id',chosen.id],['type','cta'],['title',new Y.Text(chosen.title)],['accessibleText',new Y.Text(chosen.accessibleText)],['rect',new Y.Map(Object.entries(chosen.rect))],['trigger','click'],['enabled',true],['destination',new Y.Map(Object.entries(chosen.destination))],['style',chosen.style],['screenId',card.id],['deleted',false]])};
}
export function materializeDemoCardScreen(id:string,value:unknown,overlays:Y.Map<unknown>):DemoCardScreen{
 draftId(id);if(!(value instanceof Y.Map)||!(overlays instanceof Y.Map))return invalidDraft();
 const allowed=['id','title','cardKind','body','overlayOrder','deleted'];
 if(value.size!==allowed.length||[...value.keys()].some(key=>!allowed.includes(key))||value.get('id')!==id||typeof value.get('deleted')!=='boolean')return invalidDraft();
 const title=value.get('title'),order=value.get('overlayOrder');
 if(!(title instanceof Y.Text)||!(order instanceof Y.Array)||order.length!==1)return invalidDraft();
 const actionId=draftId(order.get(0)),record=overlays.get(actionId);
 if(!(record instanceof Y.Map)||record.get('screenId')!==id||record.get('deleted')!==false||actionId===id)return invalidDraft();
 const cta=materializeDemoCta(actionId,record),cardKind=kind(value.get('cardKind'));
 label(cta.title);label(cta.accessibleText);
 if(cta.rect.x!==0||cta.rect.y!==0||cta.rect.width!==1||cta.rect.height!==1||cardKind==='finish'&&cta.destination.type!=='finish')return invalidDraft();
 return {id,title:label(title.toString()),cardKind,body:materializeDraftBody(value.get('body')),overlays:[cta]};
}
