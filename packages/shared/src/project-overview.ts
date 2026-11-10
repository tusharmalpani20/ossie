import {validateRecentContents,type RecentContent} from './recent-content';
import {validateProjectOverviewWorkflow,type ProjectOverviewWorkflow} from './project-overview-workflow';
export type {ProjectOverviewWork,ProjectOverviewExpiringLink,ProjectOverviewWorkflow} from './project-overview-workflow';
export type ProjectOverview={projectId:string;totals:{documents:number;demos:number;mediaAssets:number;activeLinks:number};recent:RecentContent[];workflow?:ProjectOverviewWorkflow};
function exact(v:unknown,keys:string[]):Record<string,unknown>|null{
 if(!v||typeof v!=='object'||Array.isArray(v))return null;const fields=Reflect.ownKeys(v);
 return fields.length===keys.length&&fields.every(k=>typeof k==='string'&&keys.includes(k))?v as Record<string,unknown>:null;
}
const count=(v:unknown):v is number=>typeof v==='number'&&Number.isSafeInteger(v)&&v>=0;
export function validateProjectOverview(raw:unknown,projectId:string):ProjectOverview|null{
 const hasWorkflow=!!raw&&typeof raw==='object'&&Object.hasOwn(raw,'workflow');
 const page=exact(raw,['projectId','totals','recent',...(hasWorkflow?['workflow']:[])]);if(!page||page.projectId!==projectId)return null;
 const totals=exact(page.totals,['documents','demos','mediaAssets','activeLinks']);if(!totals||!count(totals.documents)||!count(totals.demos)||!count(totals.mediaAssets)||!count(totals.activeLinks)||!Number.isSafeInteger(totals.documents+totals.demos))return null;
 if(totals.documents+totals.demos===0&&totals.activeLinks!==0)return null;
 const parsed=validateRecentContents({projectId,items:page.recent},projectId);if(!parsed||parsed.items.length!==Math.min(6,totals.documents+totals.demos))return null;
 if(parsed.items.filter(x=>x.kind==='document').length>totals.documents||parsed.items.filter(x=>x.kind==='demo').length>totals.demos)return null;
 const workflow=hasWorkflow?validateProjectOverviewWorkflow(page.workflow,projectId,totals.documents+totals.demos,totals.activeLinks):undefined;
 if(hasWorkflow&&!workflow)return null;
 return {projectId,...(workflow?{workflow}:{}),totals:{documents:totals.documents,demos:totals.demos,mediaAssets:totals.mediaAssets,activeLinks:totals.activeLinks},recent:parsed.items};
}
