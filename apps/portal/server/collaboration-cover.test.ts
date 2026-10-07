import {expect,test} from 'bun:test';
import * as Y from 'yjs';
import type {SQL,TransactionSQL} from 'bun';
import {buildBlankDraft,historyOperationInfo} from '@ossie/shared';
import {collaborationScratch,commitCollaborationUpdate} from './collaboration-store';
import {supportedCollaborationChange,collaborationChanges} from './collaboration-differences';
import {assertRawDraftRecords} from './collaboration-records';
import type {Session} from './core';
import {mediaStorageConfig,newStorageKey,writeMediaFile,type MediaStorage} from './media-storage';
import {mkdtemp,rm} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import sharp from 'sharp';
const contentId='01ARZ3NDEKTSV4RRFFQ69G5FAV',projectId='01ARZ3NDEKTSV4RRFFQ69G5FAW',assetId='01ARZ3NDEKTSV4RRFFQ69G5FAX';
function seed(kind:'document'|'demo'){
 const initial=buildBlankDraft(kind,'Guide',''),doc=new Y.Doc();Y.applyUpdate(doc,initial.state);const vector=Y.encodeStateVector(doc);
 doc.getMap('draft').set('cover',{assetId,altText:'Private literal cover description'});
 const after=collaborationScratch(Y.encodeStateAsUpdate(doc)),update=Y.encodeStateAsUpdate(doc,vector);doc.destroy();
 return {initial,after,update};
}
for(const kind of ['document','demo'] as const)test(`${kind} strict cover metadata admission keeps structure and private Audit fields bounded`,()=>{
 const {initial,after}=seed(kind),before=collaborationScratch(initial.state);
 expect(supportedCollaborationChange(before.draft,after.draft)).toBe(true);expect(()=>assertRawDraftRecords(before,after)).not.toThrow();
 const changes=collaborationChanges(before.draft,after.draft);expect(changes).toMatchObject({cover:true});
 expect(historyOperationInfo('content.draft.edited',{changes}).summary).toBe('Cover image edited.');
 expect(JSON.stringify(changes)).not.toContain(assetId);expect(JSON.stringify(changes)).not.toContain('Private literal');
 const invalid=structuredClone(after.draft);(invalid as any).cover={assetId,altText:''};expect(supportedCollaborationChange(before.draft,invalid)).toBe(false);
});
function modeledDb(kind:'document'|'demo',state:Uint8Array,mediaRow?:object){
 const calls:{sql:string;parameters:unknown[]}[]=[];
 const tx=Object.assign(async(parts:TemplateStringsArray,...parameters:unknown[])=>{
  const sql=parts.join('?');calls.push({sql,parameters});
  if(sql.includes('FROM sessions'))return sql.includes('SELECT kind')?[{kind:'portal'}]:[{id:'session'}];
  if(sql.includes('SELECT project_id::text FROM contents'))return [{project_id:projectId}];
  if(sql.includes('SELECT organization_id::text FROM projects'))return [{organization_id:'organization'}];
  if(sql.includes('FROM organizations'))return [{id:'organization'}];
  if(sql.includes('FROM organization_memberships'))return [{role:'admin'}];
  if(sql.includes('FROM projects'))return [{owner_id:'actor',deleted_at:null}];
  if(sql.includes('FROM project_memberships'))return [{role:'owner'}];
  if(sql.includes('JOIN content_drafts'))return [{organization_id:'organization',project_id:projectId,kind,generation:1,revision:1,encoded_state:state,schema_version:1,draft_generation:1,draft_revision:1}];
  if(sql.includes('FROM media_assets')){
   if(sql.includes('original_key'))return mediaRow?[mediaRow]:[];
   throw Error('Verified original reached retained-reference validation');
  }
  throw Error(`Unexpected modeled query: ${sql}`);
 },{unsafe:async()=>[{id:contentId,kind}]}) as unknown as TransactionSQL;
 return {calls,db:{begin:async(work:(tx:TransactionSQL)=>Promise<unknown>)=>work(tx)} as SQL};
}
for(const kind of ['document','demo'] as const)test(`${kind} native cover save requires configured storage and same-Project verified original before persistence`,async()=>{
 const {initial,update}=seed(kind),auth={id:'session',user_id:'actor'} as Session;
 const absent=modeledDb(kind,initial.state);
 await expect(commitCollaborationUpdate(absent.db,auth,contentId,1,update,1)).rejects.toThrow('Cover image could not be verified');
 expect(absent.calls.some(c=>c.sql.includes('FROM media_assets'))).toBe(false);
 const foreign=modeledDb(kind,initial.state);
 // Storage is intentionally unused because the exact scoped Library lookup has no row.
 await expect(commitCollaborationUpdate(foreign.db,auth,contentId,1,update,1,undefined,{} as MediaStorage)).rejects.toThrow('Cover image could not be verified');
 const media=foreign.calls.filter(c=>c.sql.includes('FROM media_assets'));expect(media).toHaveLength(1);expect(media[0]!.parameters).toEqual([projectId,assetId]);
 expect(foreign.calls.some(c=>/INSERT|UPDATE (content|audit)|DELETE/.test(c.sql))).toBe(false);
});

for(const kind of ['document','demo'] as const)test(`${kind} native cover checks retained original hash and decoded dimensions before reference persistence`,async()=>{
 const root=await mkdtemp('/tmp/ossie-cover-native-original-108-');
 try {
  const storage=mediaStorageConfig({storageRoot:root,maxFileBytes:1}),key=newStorageKey();
  const bytes=await sharp({create:{width:20,height:12,channels:3,background:'#8755d7'}}).png().toBuffer();
  await writeMediaFile(storage,key,bytes);
  const asset={id:assetId,title:'Cover',altText:'Library description',mimeType:'image/png',width:20,height:12,
   filename:'cover.png',original_key:key,size:bytes.length,sha256:createHash('sha256').update(bytes).digest('hex')};
  const {initial,update}=seed(kind),auth={id:'session',user_id:'actor'} as Session;
  for(const damaged of [{...asset,sha256:'0'.repeat(64)},{...asset,width:21},{...asset,size:bytes.length-1}]){
   const fixture=modeledDb(kind,initial.state,damaged);
   await expect(commitCollaborationUpdate(fixture.db,auth,contentId,1,update,1,undefined,storage)).rejects.toThrow('Cover image could not be verified');
   expect(fixture.calls.some(c=>/INSERT|UPDATE (content|audit)|DELETE/.test(c.sql))).toBe(false);
  }
  const valid=modeledDb(kind,initial.state,asset);
  // Stop at the next real admission boundary; this proves original verification, not SQL persistence.
  await expect(commitCollaborationUpdate(valid.db,auth,contentId,1,update,1,undefined,storage)).rejects.toThrow('Verified original reached retained-reference validation');
  expect(valid.calls.filter(c=>c.sql.includes('FROM media_assets'))).toHaveLength(2);
 }finally{await rm(root,{recursive:true,force:true});}
});
