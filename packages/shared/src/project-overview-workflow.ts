import {validateRecentContents,type RecentContent} from './recent-content';

export type ProjectOverviewWork=RecentContent&{
 updatedBy:{id:string;name:string};
 publicationState:'unpublished'|'changes';
};
export type ProjectOverviewExpiringLink={
 id:string;contentId:string;kind:'document'|'demo';name:string;contentTitle:string;expiresAt:string;
};
export type ProjectOverviewPublishedGuide={
 contentId:string;publicationId:string;kind:"document"|"demo";title:string;publishedAt:string;
};
export type ProjectOverviewWorkflow={
 published?:ProjectOverviewPublishedGuide[];publishedGuides:number;asOf:string;work:ProjectOverviewWork[];expiringLinks:ProjectOverviewExpiringLink[];
};
const id=(v:unknown):v is string=>typeof v==='string'&&/^[0-7][0-9A-HJKMNP-TV-Z]{25}$/.test(v);
const text=(v:unknown,max:number):v is string=>typeof v==='string'&&!!v.trim()&&v.length<=max&&!v.includes('\0');
const instant=(v:unknown):v is string=>typeof v==='string'&&Number.isFinite(Date.parse(v))&&new Date(v).toISOString()===v;
function exact(v:unknown,keys:string[]):v is Record<string,unknown>{
 return !!v&&typeof v==='object'&&!Array.isArray(v)
  && Reflect.ownKeys(v).length===keys.length
  && Reflect.ownKeys(v).every(k=>typeof k==='string'&&keys.includes(k));
}

/** Work states describe saved content, not publication-readiness errors. */
export function validateProjectOverviewWorkflow(raw:unknown,projectId:string,total:number,activeLinks:number):ProjectOverviewWorkflow|null{
 if(!(exact(raw,['publishedGuides','asOf','work','expiringLinks'])||exact(raw,['publishedGuides','asOf','work','expiringLinks','published']))
  || !Number.isSafeInteger(raw.publishedGuides)||(raw.publishedGuides as number)<0||(raw.publishedGuides as number)>total
  || !instant(raw.asOf)||!Array.isArray(raw.work)||!Array.isArray(raw.expiringLinks)
  || raw.work.length>6||raw.work.length>total||raw.expiringLinks.length>Math.min(3,activeLinks))return null;
 const published:ProjectOverviewPublishedGuide[]=[],publishedIds=new Set<string>();
 if(raw.published!==undefined){
  if(!Array.isArray(raw.published)||raw.published.length!==Math.min(6,raw.publishedGuides as number))return null;
  for(const row of raw.published){
   if(!exact(row,['contentId','publicationId','kind','title','publishedAt'])||!id(row.contentId)||!id(row.publicationId)
    ||publishedIds.has(row.contentId)||!['document','demo'].includes(row.kind as string)||!text(row.title,255)||!instant(row.publishedAt))return null;
   const previous=published.at(-1);
   if(previous&&(previous.publishedAt<row.publishedAt||previous.publishedAt===row.publishedAt&&previous.publicationId<row.publicationId))return null;
   publishedIds.add(row.contentId);published.push({...row} as ProjectOverviewPublishedGuide);
  }
 }
 const work:ProjectOverviewWork[]=[];
 for(const item of raw.work){
  if(!item||typeof item!=='object'||Array.isArray(item))return null;
  const {updatedBy,publicationState,...recent}=item;
  if(!exact(updatedBy,['id','name'])||!id(updatedBy.id)||!text(updatedBy.name,255)
   || !['unpublished','changes'].includes(publicationState)
   || recent.hasPublication!==(publicationState==='changes'))return null;
  work.push({...recent,updatedBy:{id:updatedBy.id,name:updatedBy.name},publicationState} as ProjectOverviewWork);
 }
 if(!validateRecentContents({projectId,items:work.map(({updatedBy,publicationState,...recent})=>recent)},projectId))return null;
 const expiringLinks:ProjectOverviewExpiringLink[]=[],seen=new Set<string>();
 for(const item of raw.expiringLinks){
  if(!exact(item,['id','contentId','kind','name','contentTitle','expiresAt'])
   || !id(item.id)||seen.has(item.id)||!id(item.contentId)||!['document','demo'].includes(item.kind as string)
   || !text(item.name,120)||!text(item.contentTitle,255)||!instant(item.expiresAt)
   || Date.parse(item.expiresAt)<=Date.parse(raw.asOf)
   || Date.parse(item.expiresAt)>Date.parse(raw.asOf)+7*86400000)return null;
  const previous=expiringLinks.at(-1);
  if(previous&&(previous.expiresAt>item.expiresAt||previous.expiresAt===item.expiresAt&&previous.id>item.id))return null;
  seen.add(item.id);
  expiringLinks.push({...item} as ProjectOverviewExpiringLink);
 }
 return {publishedGuides:raw.publishedGuides as number,asOf:raw.asOf,work,expiringLinks,...(raw.published===undefined?{}:{published})};
}
