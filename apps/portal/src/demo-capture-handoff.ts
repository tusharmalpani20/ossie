import { validateDemoCaptureEditorHint, type DemoCaptureEditorHint, type DemoScreenPlacement } from '@ossie/shared';
export type DemoCaptureHandoffScope = { origin:string; projectId:string; contentId:string; generation:number };
const unavailable=()=>new Error('The saved capture position changed. Review this Demo and choose Capture again.');
const id=(value:unknown):value is string=>typeof value==='string'&&/^[0-7][0-9A-HJKMNP-TV-Z]{25}$/.test(value);
const object=(value:unknown):value is Record<string,unknown>=>!!value&&typeof value==='object'&&!Array.isArray(value);

/** Use the freshly read saved revision, but never relocate the editor's original gap. */
export function prepareDemoCaptureHint(scope:DemoCaptureHandoffScope,placement:DemoScreenPlacement,saved:unknown):DemoCaptureEditorHint {
 if(!object(saved)||!object(saved.content)||!object(saved.draft))throw unavailable();
 const {content,draft}=saved;
 if(content.id!==scope.contentId||content.projectId!==scope.projectId||content.kind!=='demo'
  ||content.generation!==scope.generation||draft.kind!=='demo'||!Array.isArray(draft.chapters))throw unavailable();
 const hint=validateDemoCaptureEditorHint({version:1,origin:scope.origin,projectId:scope.projectId,destination:{
  type:'existing',kind:'demo',contentId:scope.contentId,expectedGeneration:content.generation,
  expectedRevision:content.revision,placement}},scope);
 if(!hint)throw unavailable();
 const chapters=draft.chapters;
 if(chapters.some(row=>!object(row)||!id(row.id))||new Set(chapters.map(row=>row.id)).size!==chapters.length)throw unavailable();
 const chapter=chapters.find(row=>row.id===hint.destination.placement.chapterId);
 if(!chapter||!Array.isArray(chapter.screens)||chapter.screens.some((row:unknown)=>!object(row)||!id(row.id)))throw unavailable();
 const ids=chapter.screens.map((row:Record<string,unknown>)=>row.id);
 if(new Set(ids).size!==ids.length)throw unavailable();
 const {previousScreenId,nextScreenId}=hint.destination.placement;
 const index=nextScreenId===null?ids.length:ids.indexOf(nextScreenId);
 if(index<0||(ids[index-1]??null)!==previousScreenId||(ids[index]??null)!==nextScreenId)throw unavailable();
 return hint;
}
