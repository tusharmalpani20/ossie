type CommonRecentContent={id:string;projectId:string;title:string;updatedAt:string;hasPublication:boolean};
export type RecentContent=CommonRecentContent&({kind:'document';stepCount:number}|{kind:'demo';screenCount:number});
export type RecentContents={projectId:string;items:RecentContent[]};
const id=(v:unknown):v is string=>typeof v==='string'&&/^[0-7][0-9A-HJKMNP-TV-Z]{25}$/.test(v);
function exact(v:unknown,keys:string[]):Record<string,unknown>|null{
 if(!v||typeof v!=='object'||Array.isArray(v))return null;
 const fields=Reflect.ownKeys(v);return fields.length===keys.length&&fields.every(k=>typeof k==='string'&&keys.includes(k))?v as Record<string,unknown>:null;
}
function instant(v:unknown):v is string{
 return typeof v==='string'&&v.length<=40&&Number.isFinite(Date.parse(v))&&new Date(v).toISOString()===v;
}
/** Minimal read DTO only; Project membership is checked by the authenticated reader. */
export function validateRecentContents(raw:unknown,projectId:string):RecentContents|null{
 if(!id(projectId))return null;
 const page=exact(raw,['projectId','items']);if(!page||page.projectId!==projectId||!Array.isArray(page.items)||page.items.length>6)return null;
 const items:RecentContent[]=[],seen=new Set<string>();
 for(const value of page.items){
  const kind=value&&typeof value==='object'?(value as Record<string,unknown>).kind:null;
  if(kind!=='document'&&kind!=='demo')return null;
  const countKey=kind==='document'?'stepCount':'screenCount',row=exact(value,['id','projectId','kind','title','updatedAt','hasPublication',countKey]);
  if(!row||!id(row.id)||seen.has(row.id)||row.projectId!==projectId||typeof row.title!=='string'||!row.title.trim()||row.title.length>255||row.title.includes('\0')||!instant(row.updatedAt)||typeof row.hasPublication!=='boolean'||typeof row[countKey]!=='number'||!Number.isSafeInteger(row[countKey])||(row[countKey] as number)<0)return null;
  const previous=items.at(-1);if(previous&&(Date.parse(previous.updatedAt)<Date.parse(row.updatedAt)||(Date.parse(previous.updatedAt)===Date.parse(row.updatedAt)&&previous.id<=row.id)))return null;
  seen.add(row.id);const common={id:row.id,projectId,title:row.title,updatedAt:row.updatedAt,hasPublication:row.hasPublication};
  items.push(kind==='document'?{...common,kind,stepCount:row.stepCount as number}:{...common,kind,screenCount:row.screenCount as number});
 }
 return {projectId,items};
}
