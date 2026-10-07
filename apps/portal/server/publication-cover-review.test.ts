import {expect,test} from 'bun:test';
import * as Y from 'yjs';
import type {SQL,TransactionSQL} from 'bun';
import {buildCaptureDraft,decodeDraft} from '@ossie/shared';
import {reviewDocumentPublication} from './document-publications';
import {reviewDemoPublication} from './demo-publications';
import {type Session} from './core';
import type {MediaStorage} from './media-storage';
const contentId='01ARZ3NDEKTSV4RRFFQ69G5FAV',projectId='01ARZ3NDEKTSV4RRFFQ69G5FAW',assetId='01ARZ3NDEKTSV4RRFFQ69G5FAX';
const auth={id:'session',user_id:'actor'} as Session;
function fixture(kind:'document'|'demo',options:{claim?:boolean;denied?:boolean;infrastructure?:boolean}={}) {
 const doc=new Y.Doc();Y.applyUpdate(doc,buildCaptureDraft(kind,'Example','',[{assetId,width:800,height:600,instruction:'Finish',altText:'Screenshot',sourceUrl:null,click:{x:.5,y:.5}}]).state);
 doc.getMap('draft').set('cover',{assetId,altText:'Cover image'});const state=Y.encodeStateAsUpdate(doc),draft=decodeDraft(state);doc.destroy();
 const calls:{sql:string;parameters:unknown[]}[]=[];
 const tx=Object.assign(async(parts:TemplateStringsArray,...parameters:unknown[])=>{
  const sql=parts.join('?');calls.push({sql,parameters});
  if(sql.includes('FROM sessions'))return sql.includes('SELECT kind')?[{kind:'portal'}]:[{id:'session'}];
  if(sql.includes('SELECT project_id::text FROM contents'))return [{project_id:projectId}];
  if(sql.includes('SELECT organization_id::text FROM projects'))return options.denied?[]:[{organization_id:'organization'}];
  if(sql.includes('FROM organizations'))return [{id:'organization'}];
  if(sql.includes('FROM organization_memberships'))return [{role:'admin'}];
  if(sql.includes('FROM projects'))return [{owner_id:'actor',deleted_at:null}];
  if(sql.includes('FROM project_memberships'))return [{role:'owner'}];
  if(sql.includes('JOIN content_drafts'))return [{id:contentId,projectId,organizationId:'organization',generation:1,revision:1,draftGeneration:1,draftRevision:1,schemaVersion:1,state}];
  if(sql.includes('FROM media_references')){if(options.infrastructure)throw new Error('Modeled infrastructure failure');return options.claim?[{asset_id:assetId}]:[];}
  if(sql.includes('FROM media_assets'))return [];
  if(sql.includes(`FROM ${kind}_publications`))return [];
  throw Error(`Unexpected modeled query: ${sql}`);
 },{unsafe:async()=>[{id:projectId,role:'admin'}]}) as unknown as TransactionSQL;
 const db={begin:async(work:(tx:TransactionSQL)=>Promise<unknown>)=>work(tx)} as SQL;
 return {calls,draft,review:()=>kind==='document'?reviewDocumentPublication(db,{} as MediaStorage,auth,contentId):reviewDemoPublication(db,{} as MediaStorage,auth,contentId)};
}
for(const kind of ['document','demo'] as const){
 test(`${kind} authorized review names unavailable reused cover and content image without aborting`,async()=>{
  for(const claim of [false,true]){
   const f=fixture(kind,{claim});const review=await f.review();
   expect(review.readiness.ready).toBe(false);expect(review.draft).toEqual(f.draft);
   expect(review.readiness.issues).toHaveLength(2);
   expect(review.readiness.issues[0]).toEqual({code:'media-unavailable',location:{field:'cover'},assetId});
   expect(review.readiness.issues[1]).toMatchObject({code:'media-unavailable',location:{field:'image'},assetId});
   const reads=f.calls.filter(c=>c.sql.includes('FROM media_references'));expect(reads).toHaveLength(1);expect(reads[0]!.parameters).toEqual([assetId,projectId,contentId]);
   expect(f.calls.filter(c=>c.sql.includes('FROM media_assets'))).toHaveLength(claim?1:0);
  }
 });
 test(`${kind} cover review preserves unavailable authorization and propagates infrastructure failure`,async()=>{
  const denied=fixture(kind,{denied:true});await expect(denied.review()).rejects.toMatchObject({status:404});
  expect(denied.calls.some(c=>c.sql.includes('FROM media_'))).toBe(false);
  const unavailable=fixture(kind,{infrastructure:true});await expect(unavailable.review()).rejects.toThrow('Modeled infrastructure failure');
 });
}
