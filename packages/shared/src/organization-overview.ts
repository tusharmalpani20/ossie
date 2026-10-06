export type OrganizationOverviewRecent={id:string;projectId:string;projectName:string;kind:'document'|'demo';title:string;updatedAt:string};
export type OrganizationOverview={organizationId:string;totals:{projects:number;documents:number;demos:number;members:number};recent:OrganizationOverviewRecent[]};
const id=(v:unknown):v is string=>typeof v==='string'&&/^[0-7][0-9A-HJKMNP-TV-Z]{25}$/.test(v);
const count=(v:unknown):v is number=>typeof v==='number'&&Number.isSafeInteger(v)&&v>=0;
const text=(v:unknown,max:number):v is string=>typeof v==='string'&&v.length<=max&&!!v.trim()&&!v.includes('\0');
const instant=(v:unknown):v is string=>typeof v==='string'&&v.length<=40&&Number.isFinite(Date.parse(v))&&new Date(v).toISOString()===v;
function exact(v:unknown,keys:string[]):Record<string,unknown>|null{
 if(!v||typeof v!=='object'||Array.isArray(v))return null;const fields=Reflect.ownKeys(v);
 return fields.length===keys.length&&fields.every(k=>typeof k==='string'&&keys.includes(k))?v as Record<string,unknown>:null;
}
/** Counts and all recent entries share one authorized database statement snapshot. */
export function validateOrganizationOverview(raw:unknown,organizationId:string):OrganizationOverview|null{
 if(!id(organizationId))return null;const page=exact(raw,['organizationId','totals','recent']);if(!page||page.organizationId!==organizationId)return null;
 const totals=exact(page.totals,['projects','documents','demos','members']);if(!totals||!count(totals.projects)||!count(totals.documents)||!count(totals.demos)||!count(totals.members)||!Number.isSafeInteger(totals.documents+totals.demos)||!Array.isArray(page.recent)||page.recent.length!==Math.min(6,totals.documents+totals.demos))return null;
 if(totals.projects===0&&(totals.documents>0||totals.demos>0))return null;
 const recent:OrganizationOverviewRecent[]=[],seen=new Set<string>(),projects=new Set<string>();
 let documents=0,demos=0;
 for(const value of page.recent){const row=exact(value,['id','projectId','projectName','kind','title','updatedAt']);
  if(!row||!id(row.id)||seen.has(row.id)||!id(row.projectId)||!text(row.projectName,120)||!text(row.title,255)||(row.kind!=='document'&&row.kind!=='demo')||!instant(row.updatedAt))return null;
  const prev=recent.at(-1);if(prev&&(Date.parse(prev.updatedAt)<Date.parse(row.updatedAt)||(Date.parse(prev.updatedAt)===Date.parse(row.updatedAt)&&prev.id<=row.id)))return null;
  projects.add(row.projectId);if(row.kind==='document')documents++;else demos++;
  if(documents>totals.documents||demos>totals.demos||projects.size>totals.projects)return null;
  seen.add(row.id);recent.push({id:row.id,projectId:row.projectId,projectName:row.projectName,kind:row.kind,title:row.title,updatedAt:row.updatedAt});
 }
 return {organizationId,totals:{projects:totals.projects,documents:totals.documents,demos:totals.demos,members:totals.members},recent};
}
