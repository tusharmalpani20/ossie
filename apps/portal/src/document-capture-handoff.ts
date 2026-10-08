import { validateCaptureEditorHint, type CaptureEditorHint, type DocumentBlockPlacement } from '@ossie/shared';
export type DocumentCaptureHandoffScope = { origin:string; projectId:string; contentId:string; generation:number };
const unavailable=()=>new Error('The saved capture position changed. Review this Document and choose Capture again.');
const id=(value:unknown):value is string=>typeof value==='string'&&/^[0-7][0-9A-HJKMNP-TV-Z]{25}$/.test(value);
const object=(value:unknown):value is Record<string,unknown>=>!!value&&typeof value==='object'&&!Array.isArray(value);

/** Use the freshly read saved revision, but never relocate the editor's original gap. */
export function prepareDocumentCaptureHint(scope:DocumentCaptureHandoffScope,placement:DocumentBlockPlacement,saved:unknown):CaptureEditorHint {
 if(!object(saved)||!object(saved.content)||!object(saved.draft))throw unavailable();
 const {content,draft}=saved;
 if(content.id!==scope.contentId||content.projectId!==scope.projectId||content.kind!=='document'
  ||content.generation!==scope.generation||draft.kind!=='document'||!Array.isArray(draft.sections))throw unavailable();
 const hint=validateCaptureEditorHint({version:1,origin:scope.origin,projectId:scope.projectId,destination:{
  type:'existing',kind:'document',contentId:scope.contentId,expectedGeneration:content.generation,
  expectedRevision:content.revision,placement}},scope);
 if(!hint)throw unavailable();
 const sections=draft.sections;
 if(sections.some(row=>!object(row)||!id(row.id))||new Set(sections.map(row=>row.id)).size!==sections.length)throw unavailable();
 const section=sections.find(row=>row.id===hint.destination.placement.sectionId);
 if(!section||!Array.isArray(section.blocks)||section.blocks.some((row:unknown)=>!object(row)||!id(row.id)))throw unavailable();
 const ids=section.blocks.map((row:Record<string,unknown>)=>row.id);
 if(new Set(ids).size!==ids.length)throw unavailable();
 const {previousBlockId,nextBlockId}=hint.destination.placement;
 const index=nextBlockId===null?ids.length:ids.indexOf(nextBlockId);
 if(index<0||(ids[index-1]??null)!==previousBlockId||(ids[index]??null)!==nextBlockId)throw unavailable();
 return hint;
}
