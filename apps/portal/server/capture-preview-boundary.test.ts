import { expect, test } from 'bun:test';
import type { SQL, TransactionSQL } from 'bun';
import { mkdtemp, rm } from 'node:fs/promises';
import sharp from 'sharp';
import { ApiError, type Session } from './core';
import { capturePreviewRoutes } from './capture-preview';
import { mediaStorageConfig, newStorageKey, writeMediaFile } from './media-storage';

const id=(n:number)=>'01M42KX1QWGDZ4426A3X'+String(n).padStart(6,'0');
const auth={id:id(1),user_id:id(2)} as Session,sessionId=id(3),projectId=id(4),instanceId=id(5),origin='http://localhost:3000';
async function fixture(){
 const root=await mkdtemp('/tmp/ossie-preview-source-110-'),storage=mediaStorageConfig({storageRoot:root});
 const bytes=await sharp({create:{width:480,height:270,channels:4,background:'purple'}}).webp().toBuffer(),key=newStorageKey();
 await writeMediaFile(storage,key,bytes);
 const row={thumbnail_key:key,width:1600 as unknown,height:900 as unknown};
 const control={actor:auth.user_id,live:true,action:true,session:true,afterRead:false};
 const raw=async(strings:TemplateStringsArray,...values:unknown[])=>{
  const sql=strings.join('?');if(/^(INSERT|UPDATE|DELETE)\b/.test(sql))throw Error('Unexpected mutation');
  if(sql.includes('FROM sessions'))return control.session?[{id:auth.id}]:[];
  if(sql.includes('FROM capture_actions')){
   expect(values).toEqual([id(6),sessionId,projectId]);
   if(control.afterRead)control.session=false;
   return control.action?[{...row}]:[];
  }
  if(sql.includes('FROM organizations'))return [{id:id(7)}];
  if(sql.includes('FROM organization_memberships')||sql.includes('FROM project_memberships'))return [{role:'member'}];
  if(sql.includes('FROM projects'))return sql.includes('owner_id')?[{owner_id:auth.user_id,deleted_at:null}]:[{organization_id:id(7)}];
  if(sql.includes('FROM capture_sessions')){
   if(sql.includes('state NOT IN'))return control.live?[{id:sessionId}]:[];
   if(sql.includes('frozen_destination AS'))return [{id:sessionId,kind:'document',state:'paused',destinationType:'new',frozenDestination:null}];
   return [{project_id:projectId,actor_id:control.actor,instance_id:instanceId,origin}];
  }
  throw Error('Unexpected read');
 };
 const tx=Object.assign(raw,{unsafe:async()=>[{id:projectId,organizationId:id(7)}]}) as unknown as TransactionSQL;
 const db={begin:async(work:(tx:TransactionSQL)=>Promise<unknown>)=>work(tx)} as unknown as SQL;
 const request=()=>new Request(`${origin}/api/extension/capture-sessions/${sessionId}/actions/${id(6)}/thumbnail`);
 return {root,storage,bytes,row,control,read:()=>capturePreviewRoutes(db,storage,request(),auth,instanceId,origin),close:()=>rm(root,{recursive:true,force:true})};
}
async function refusal(read:()=>Promise<unknown>,status:number){
 try{await read();throw Error('Expected refusal');}catch(error){expect(error).toBeInstanceOf(ApiError);expect((error as ApiError).status).toBe(status);expect((error as ApiError).data).toBeUndefined();expect(String(error)).not.toMatch(/ossie-preview-source|thumbnail_key/);}
}
test('authorized binary preview carries original geometry while retaining actual resized WebP and private headers',async()=>{
 const f=await fixture();try{
  const response=await f.read();expect(response?.status).toBe(200);
  expect(await response!.arrayBuffer()).toEqual(f.bytes.buffer.slice(f.bytes.byteOffset,f.bytes.byteOffset+f.bytes.byteLength));
  expect(response!.headers.get('X-Ossie-Source-Width')).toBe('1600');expect(response!.headers.get('X-Ossie-Source-Height')).toBe('900');
  expect(response!.headers.get('Content-Type')).toBe('image/webp');expect(response!.headers.get('Cache-Control')).toBe('no-store');
  expect(response!.headers.get('X-Content-Type-Options')).toBe('nosniff');expect(response!.headers.get('X-Frame-Options')).toBe('DENY');
 }finally{await f.close();}
});
test('invalid source metadata and unavailable capture authority withhold both bytes and dimensions',async()=>{
 const f=await fixture();try{
  for(const width of [null,undefined,0,-1,1.5,'1600',32769,Infinity]){f.row.width=width;await refusal(f.read,503);}
  f.row.width=1600;f.control.actor=id(99);await refusal(f.read,404);f.control.actor=auth.user_id;
  f.control.action=false;await refusal(f.read,404);f.control.action=true;
  f.control.live=false;await refusal(f.read,410);f.control.live=true;
  f.control.afterRead=true;await refusal(f.read,401);
 }finally{await f.close();}
});
