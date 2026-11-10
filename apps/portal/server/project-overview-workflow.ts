import {decodeDraft,type ProjectOverviewWork,type ProjectOverviewWorkflow,type ProjectOverviewPublishedGuide,type ProjectOverviewExpiringLink} from '@ossie/shared';
import {isDeepStrictEqual} from 'node:util';
import type {TransactionSQL} from 'bun';
import {ApiError} from './core';
import {readStoredDocumentPublication} from './document-publications';
import {readStoredDemoPublication} from './demo-publications';
import {extensionDigest} from './extension-protocol';

type Candidate = {
 id:string;projectId:string;kind:'document'|'demo';title:string;updatedAt:string;
 updatedBy:{id:string;name:string};hasPublication:boolean;stepCount:number|null;screenCount:number|null;
 state:string;projection:unknown;publicationId:string|null;
};
type WorkflowRows = {published?:ProjectOverviewPublishedGuide[];publishedGuides:number;asOf:string;work:Candidate[];expiringLinks:ProjectOverviewExpiringLink[]};
const unavailable=()=>new ApiError(503,'This Project overview could not be checked. Try again.');
function instant(value:string) {
 try {return new Date(value).toISOString();} catch {throw unavailable();}
}

/** SQL bounds candidates before any authoritative Yjs or Publication is decoded. */
export async function overviewWorkflow(tx:TransactionSQL,projectId:string,value:unknown):Promise<ProjectOverviewWorkflow>{
 if(!value||typeof value!=='object'||Array.isArray(value))throw unavailable();
 const raw=value as WorkflowRows;
 if(!Array.isArray(raw.work)||raw.work.length>6||!Array.isArray(raw.expiringLinks)||raw.expiringLinks.length>3)throw unavailable();
 const work:ProjectOverviewWork[]=[];
 for(const item of raw.work){
  const {state,projection,publicationId,stepCount,screenCount,...row}=item;
  let draft;
  try {draft=decodeDraft(new Uint8Array(Buffer.from(state,'base64')));} catch {throw unavailable();}
  if(draft.kind!==row.kind||draft.title!==row.title||!isDeepStrictEqual(draft,projection))throw unavailable();
  if(publicationId){
   const scope={id:row.id,projectId};
   const copy=draft.kind==='document'
    ? await readStoredDocumentPublication(tx,scope,publicationId)
    : await readStoredDemoPublication(tx,scope,publicationId);
   // The reviewed source digest includes retained hidden records; the playable
   // Publication may omit them and must not be used as the freshness baseline.
   if(extensionDigest(JSON.stringify(draft))===copy.publication.source.draftDigest)throw unavailable();
  }
  const publicationState=publicationId?'changes':'unpublished';
  const common={...row,updatedAt:instant(row.updatedAt),publicationState} as const;
  if(draft.kind==='document'&&typeof stepCount==='number')work.push({...common,kind:'document',stepCount});
  else if(draft.kind==='demo'&&typeof screenCount==='number')work.push({...common,kind:'demo',screenCount});
  else throw unavailable();
 }
 return {
  publishedGuides:raw.publishedGuides,asOf:instant(raw.asOf),work,
  ...(raw.published===undefined?{}:{published:raw.published.map(row=>({...row,publishedAt:instant(row.publishedAt)}))}),
  expiringLinks:raw.expiringLinks.map(link=>({...link,expiresAt:instant(link.expiresAt)})),
 };
}
