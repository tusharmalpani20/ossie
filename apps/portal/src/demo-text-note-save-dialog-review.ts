import {validateDemoTextNoteSave,type DemoDraft,type DemoTextNote,type DemoTextNoteSave} from '@ossie/shared';
import {textNoteContext} from './demo-text-note-dialog-review';
export type DemoTextNoteSavePreparation={draft:DemoDraft;note:DemoTextNote;before:DemoTextNoteSave;revision:number};
export const textNoteSaveReviewKey=(draft:DemoDraft)=>JSON.stringify(draft);
/** A position review copies caption context; only its rectangle is submitted. */
export function copyTextNoteSaveReview(value:DemoTextNoteSavePreparation,current:DemoDraft,noteId:string,screenId:string,generation:number){
 const target=textNoteContext(value.draft,noteId),before=validateDemoTextNoteSave(value.before);
 if(!Number.isSafeInteger(generation)||generation<1||generation>999999999||!Number.isSafeInteger(value.revision)||value.revision<1||value.revision>2147483646||
  !target.note||!target.screen||"cardKind" in target.screen||!target.chapter||target.screen.id!==screenId||value.note.id!==noteId||
  JSON.stringify(target.note)!==JSON.stringify(value.note)||JSON.stringify(before)!==JSON.stringify(validateDemoTextNoteSave({rect:target.note.rect}))||
  textNoteSaveReviewKey(value.draft)!==textNoteSaveReviewKey(current))throw Error('Review the current Text note position and screenshot before saving.');
 return structuredClone({draft:value.draft,note:value.note,before,revision:value.revision,generation,source:{
  chapterId:target.chapter.id,screenId:target.screen.id,assetId:target.screen.assetId,width:target.screen.width,height:target.screen.height,fit:target.screen.fit,
  ...(target.screen.crop?{crop:target.screen.crop}:{}),
 }});
}
export type DemoTextNoteSaveReview=ReturnType<typeof copyTextNoteSaveReview>;
