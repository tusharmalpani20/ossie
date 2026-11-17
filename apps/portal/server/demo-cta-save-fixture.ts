import {isDedicatedTestDatabasePath,isDedicatedTestDatabasePort} from './test-database-target';
import {expect} from 'bun:test';
import {mkdir, mkdtemp, rm, writeFile} from 'node:fs/promises';
import {join} from 'node:path';
import {createHash} from 'node:crypto';
import sharp from 'sharp';
import * as Y from 'yjs';
import {HocuspocusProvider,HocuspocusProviderWebsocket} from '@hocuspocus/provider';
import {buildCaptureDraft,createDemoCta,createId,decodeDraft,type DemoCtaSaveProposal} from '@ossie/shared';
import {createHttpFixture,type Client} from './http-test-fixture';
import {createApi} from './api';
import {createCollaboration} from './collaboration';
import {createContent} from './content-store';
import type {Session} from './core';

// Deliberately literal: this suite must never discover or execute 057/058.
export const CTA_SAVE_MIGRATIONS = [
    '001-entry.sql',
    '002-projects.sql',
    '003-invitation-operations.sql',
    '004-project-lifecycle.sql',
    '005-project-media.sql',
    '006-extension-auth.sql',
    '007-capture.sql',
    '008-drafts.sql',
    '009-document-moves.sql',
    '010-text-operations.sql',
    '011-section-moves.sql',
    '012-section-operations.sql',
    '013-document-history.sql',
    '014-document-restore.sql',
    '015-document-annotations.sql',
    '016-document-redactions.sql',
    '017-document-replacements.sql',
    '018-document-removals.sql',
    '019-document-attachments.sql',
    '020-document-annotation-history.sql',
    '021-document-replacement-history.sql',
    '022-document-removal-history.sql',
    '023-document-attachment-history.sql',
    '024-document-redaction-history.sql',
    '025-document-step-operations.sql',
    '026-document-callout-operations.sql',
    '027-document-header-operations.sql',
    '028-document-divider-operations.sql',
    '029-document-gif-operations.sql',
    '030-document-divider-deletion.sql',
    '031-document-gif-deletion.sql',
    '032-document-header-deletion.sql',
    '033-document-callout-deletion.sql',
    '034-document-text-deletion.sql',
    '035-document-step-deletion.sql',
    '036-document-section-deletion.sql',
    '037-demo-screen-operations.sql',
    '038-demo-chapter-operations.sql',
    '039-demo-screen-moves.sql',
    '040-demo-chapter-moves.sql',
    '041-demo-screen-deletion.sql',
    '042-demo-chapter-deletion.sql',
    '043-demo-guide-destinations.sql',
    '044-demo-guide-operations.sql',
    '045-demo-guide-deletion.sql',
    '046-demo-screen-duplication.sql',
    '047-demo-screen-replacements.sql',
    '048-demo-screen-replacement-crops.sql',
    '049-document-publications.sql',
    '050-document-links.sql',
    '051-document-link-analytics.sql',
    '052-organization-appearance.sql',
    '053-demo-publications.sql',
    '054-demo-links.sql',
    '055-demo-link-analytics.sql',
    '056-shared-link-rename.sql',
    '059-document-block-duplication.sql',
    '060-content-duplication.sql',
    '061-demo-cta-operations.sql',
    '062-demo-cta-saves.sql',
] as const;
export const CTA_SAVE_MAX_MS=10*60*1000;
export const canonical=(doc:Y.Doc)=>{
 const draft=decodeDraft(Y.encodeStateAsUpdate(doc));
 if(draft.kind!=='demo')throw Error('Expected fixture Demo');
 return draft;
};
export const hash=(bytes:Uint8Array|string)=>createHash('sha256').update(bytes).digest('hex');
export function inverse(p:DemoCtaSaveProposal,source:string,latest:string,action:'undo'|'redo'):DemoCtaSaveProposal{
 return {...p,before:action==='undo'?p.after:p.before,after:action==='undo'?p.before:p.after,expectedRevision:null,sourceOperationId:source,expectedOperationId:latest,action};
}
export function ctaSaveFixture(){
 let storageRoot='',artifactsRoot='',startedAt=0,deadline=0,expired=false,mediaCreated=false,setupEntered=false,generatedRoot=false;
 let closing:Promise<void>|undefined;
 const stop=()=>{expired=true;void close().finally(()=>process.exit(1));};
 let timer:ReturnType<typeof setTimeout>|undefined,server:ReturnType<typeof Bun.serve>|undefined,service:Awaited<ReturnType<typeof createCollaboration>>|undefined;
 const http=createHttpFixture(undefined,{schemaPrefix:'ossie_cta_save_107',migrationFiles:CTA_SAVE_MIGRATIONS});
 const connections=new Set<ReturnType<typeof connect>>();
 function active(){if(expired||Date.now()>=deadline)throw Error('CTA Save fixture ten-minute lifetime ended');}
 async function wait(check:()=>boolean|Promise<boolean>,label:string){
  const until=Math.min(deadline,Date.now()+6000);
  while(Date.now()<until){active();if(await check())return;await Bun.sleep(15);}
  throw Error(`Timed out: ${label}`);
 }
 async function setup(){
  startedAt=Date.now();
  const configuredScope=process.env.OSSIE_CTA_SAVE_ACCEPTANCE_107_DIR,configuredDeadline=process.env.OSSIE_CTA_SAVE_ACCEPTANCE_107_DEADLINE;
  const acceptance=configuredScope!==undefined||configuredDeadline!==undefined;
  if(acceptance&&(configuredScope!=='/tmp/ossie-cta-save-107-run'||!configuredDeadline||!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/.test(configuredDeadline)))throw Error('Require the reviewed CTA107 scope and fixed deadline');
  // Ordinary suite runs own a unique private root and a bounded lifetime; an
  // explicitly configured acceptance run keeps its fixed harness deadline.
  const expires=configuredDeadline??new Date(startedAt+CTA_SAVE_MAX_MS).toISOString();
  deadline=Date.parse(expires);
  if(!Number.isFinite(deadline)||deadline<=startedAt||deadline-startedAt>CTA_SAVE_MAX_MS)throw Error('CTA107 deadline must be future and within ten minutes');
  let database:URL;try{database=new URL(process.env.DATABASE_URL??'');}catch{throw Error('Require reviewed local CTA107 database');}
  if(!['postgres:','postgresql:'].includes(database.protocol)||database.hostname!=='127.0.0.1'||!isDedicatedTestDatabasePort(database.port)||!isDedicatedTestDatabasePath(database.pathname))throw Error('Require reviewed local CTA107 database');
  artifactsRoot=configuredScope??await mkdtemp('/tmp/ossie-cta-save-107-suite-');generatedRoot=!configuredScope;storageRoot=join(artifactsRoot,'media');await mkdir(storageRoot,{mode:0o700});mediaCreated=true;
  await writeFile(join(artifactsRoot,'fixture-identity.json'),JSON.stringify({pid:process.pid,schema:http.schema,schemaPrefix:'ossie_cta_save_107',selectedMigrationFiles:CTA_SAVE_MIGRATIONS,storageRoot,startedAt:new Date(startedAt).toISOString(),deadline:expires},null,2),{flag:'wx',mode:0o600});
  process.once('SIGTERM',stop);process.once('SIGINT',stop);
  // Never extend the root harness deadline; cleanup is restricted to this exact cohort.
  timer=setTimeout(stop,Math.max(1,deadline-Date.now()));setupEntered=true;
  await http.setup();active();
  service=await createCollaboration(http.db,http.origin,{storageRoot});
  const api=createApi(http.db,http.origin,{storageRoot},service);
  server=Bun.serve({hostname:'127.0.0.1',port:0,websocket:service.adapter.websocket,fetch(req,s){return req.headers.get('upgrade')?service!.adapter.handleUpgrade(req,s):api(req);}});
 }
 async function close(){
  if(closing)return closing;
  closing=(async()=>{
   if(timer)clearTimeout(timer);process.removeListener('SIGTERM',stop);process.removeListener('SIGINT',stop);
   const failures:string[]=[];let schemaCleanup=false,mediaCleanup=false,closedListen=false;
   for(const connection of [...connections])try{await connection.close();}catch{failures.push('provider close');}
   try{await service?.close();}catch{failures.push('collaboration close');}
   try{server?.stop(true);closedListen=true;}catch{failures.push('HTTP close');}
   if(setupEntered)try{await http.teardown();schemaCleanup=true;}catch{failures.push('owned schema/base HTTP close');closedListen=false;}
   // Preserve reports; remove only the exact media directory created by this fixture.
   if(mediaCreated)try{await rm(storageRoot,{recursive:true,force:true});mediaCleanup=true;}catch{failures.push('owned media close');}
   if(artifactsRoot)await writeFile(join(artifactsRoot,'fixture-terminal.json'),JSON.stringify({pid:process.pid,schema:http.schema,deadline:new Date(deadline).toISOString(),closedAt:new Date().toISOString(),expired,schemaCleanup,mediaCleanup,closedListen,failures},null,2),{flag:'wx',mode:0o600});
   // Ordinary runs remove their own entire temporary root; acceptance reports remain.
   if(generatedRoot)try{await rm(artifactsRoot,{recursive:true,force:true});}catch{failures.push('owned artifact root close');}
   if(failures.length)throw Error(`CTA107 cleanup incomplete: ${failures.join(', ')}`);
  })();return closing;
 }

 async function session(userId:string){return (await http.db`SELECT s.id::text,user_id::text,u.name,u.email,active_organization_id::text FROM sessions s JOIN users u ON u.id=s.user_id WHERE user_id=${userId} AND kind='portal'`)[0] as Session;}
 function connect(client:Client,id:string){
  active();
  const Socket=WebSocket as unknown as new(url:string,options:{headers:Record<string,string>})=>WebSocket;
  class AuthSocket extends Socket{constructor(url:string){super(url,{headers:{cookie:client.cookie,origin:http.origin}});}}
  const websocket=new HocuspocusProviderWebsocket({url:`${server!.url.origin.replace('http:','ws:')}/api/collaboration/${id}/1`,WebSocketPolyfill:AuthSocket,maxAttempts:1,delay:10,minDelay:10,jitter:false});
  const doc=new Y.Doc(),provider=new HocuspocusProvider({websocketProvider:websocket,name:`draft:${id}:1`,document:doc,token:'',flushDelay:false});provider.attach();
  let closed=false;
  const connection={doc,provider,websocket,async ready(){await wait(()=>provider.isSynced&&!provider.hasUnsyncedChanges,'authenticated provider synced');},async close(){if(closed)return;closed=true;provider.destroy();websocket.destroy();doc.destroy();connections.delete(connection);await Bun.sleep(20);}};
  connections.add(connection);return connection;
 }
 async function post(id:string,operationId:string,client:Client,body?:object,kind='demo-cta-save-operations',generation=1){
  active();const response=await fetch(`${server!.url.origin}/api/contents/${id}/${kind}/${operationId}${body?'':`?generation=${generation}`}`,{method:body?'POST':'GET',headers:{cookie:client.cookie,...(body?{origin:http.origin,'content-type':'application/json'}:{})},...(body?{body:JSON.stringify(body)}:{})});
  return {status:response.status,data:await response.json()};
 }
 async function captured(label:string){
  active();const owner=await http.signup(label),org=await http.organization(owner.client,label);
  const project=await http.request(`/api/organizations/${org}/projects`,owner.client,{name:label,slug:label});expect(project.status).toBe(201);const projectId=project.data.project.id as string;
  const member=await http.signup(`${label}-member`);
  await http.db`INSERT INTO organization_memberships(organization_id,user_id,role) VALUES(${org},${member.userId},'member')`;
  expect((await http.request(`/api/projects/${projectId}/members`,owner.client,{userId:member.userId})).status).toBe(200);
  const bytes=await sharp({create:{width:90,height:70,channels:4,background:'#8956c9'}}).png().toBuffer(),uploadId=crypto.randomUUID();
  const upload=await fetch(`${server!.url.origin}/api/projects/${projectId}/media/uploads/${uploadId}?filename=screen.png`,{method:'POST',headers:{cookie:owner.client.cookie,origin:http.origin,'content-type':'image/png'},body:bytes});expect(upload.status).toBe(201);
  const asset=(await upload.json()).asset,assetId=asset.id as string;
  const auth=await session(owner.userId),memberAuth=await session(member.userId);
  const bootstrap=buildCaptureDraft('demo','CTA Save','',[{assetId,width:90,height:70,instruction:'Existing Guide',altText:'Fixture screenshot',sourceUrl:null,click:{x:.5,y:.5}}]);
  const draft=decodeDraft(bootstrap.state);if(draft.kind!=='demo')throw Error('Expected Demo seed');
  const screen=draft.chapters[0]!.screens[0]!,guide=screen.overlays[0]!,placement={screenId:screen.id,previousOverlayId:guide.id,nextOverlayId:null};
  let seededCtaId:string|null=null;
  {
   const seedDoc=new Y.Doc();try{Y.applyUpdate(seedDoc,bootstrap.state);seededCtaId=createId();createDemoCta(seedDoc,seededCtaId,{title:'CTA',accessibleText:'CTA action',rect:{x:.1,y:.2,width:.3,height:.15},destination:{type:'finish'},style:'neutral'},placement,{});
    const map=(seedDoc.getMap('draft').get('overlays') as Y.Map<Y.Map<unknown>>).get(seededCtaId)!;
    seedDoc.transact(()=>{for(const [field,value] of [['title','  Exact 🐙 label  '],['accessibleText','  Exact action accessibility  ']]){const text=map.get(field!) as Y.Text;text.delete(0,text.length);text.insert(0,value!);}});
    bootstrap.state=Y.encodeStateAsUpdate(seedDoc);bootstrap.canonical=canonical(seedDoc);
   }finally{seedDoc.destroy();}
  }
  const created=await http.db.begin(tx=>createContent(tx,auth,{id:projectId,organizationId:org},bootstrap,'capture',[assetId])),id=created.content.id as string;
  const a=connect(member.client,id),b=connect(owner.client,id);await a.ready();await b.ready();
  const p:DemoCtaSaveProposal={generation:1,action:'change',ctaId:seededCtaId!,before:{rect:{x:.1,y:.2,width:.3,height:.15},destination:{type:'finish'},style:'neutral'},after:{rect:{x:.2,y:.3,width:.4,height:.2},destination:{type:'url',url:'https://example.com/continue'},style:'primary'},expectedRevision:1,sourceOperationId:null,expectedOperationId:null};
  return {owner,member,auth,memberAuth,org,projectId,id,a,b,p,screen,guide,assetId,uploadId,bytes,seededCtaId,async close(){await a.close();await b.close();}};
 }
 async function counts(id:string){return (await http.db`SELECT c.revision,(SELECT count(*)::int FROM content_history WHERE content_id=c.id) AS history,(SELECT count(*)::int FROM audit_events WHERE target_id=c.id) AS audit,(SELECT count(*)::int FROM demo_cta_save_operations WHERE content_id=c.id) AS receipts,(SELECT count(*)::int FROM demo_cta_operations WHERE content_id=c.id) AS lifecycle_receipts,(SELECT count(*)::int FROM media_references WHERE reference_id=c.id AND reference_kind='draft') AS draft_claims,(SELECT count(*)::int FROM media_references m JOIN content_history h ON m.reference_id=h.id WHERE h.content_id=c.id AND m.reference_kind='history') AS history_claims FROM contents c WHERE id=${id}`)[0]!;}
 async function snapshot(id:string,projectId:string){
  return {contents:await http.db`SELECT id::text,title,summary,revision,generation,editor_id::text,updated_at FROM contents WHERE id=${id}`,
   draft:await http.db`SELECT encoded_state,projection,revision,generation FROM content_drafts WHERE content_id=${id}`,
   history:await http.db`SELECT id::text,actor_id::text,audit_event_id::text,revision,generation,encoded_state,projection FROM content_history WHERE content_id=${id} ORDER BY revision`,
   audit:await http.db`SELECT id::text,actor_id::text,operation,summary FROM audit_events WHERE target_id=${id} ORDER BY id`,
   receipts:await http.db`SELECT * FROM demo_cta_save_operations WHERE content_id=${id} ORDER BY revision`,
   lifecycleReceipts:await http.db`SELECT * FROM demo_cta_operations WHERE content_id=${id} ORDER BY revision`,
   saveMarks:await http.db`SELECT cta_id::text,actor_id::text,sequence::text FROM demo_cta_save_watermarks WHERE content_id=${id} ORDER BY cta_id,actor_id`,
   marks:await http.db`SELECT cta_id::text,actor_id::text,sequence::text FROM demo_cta_watermarks WHERE content_id=${id} ORDER BY cta_id,actor_id`,
   screenMarks:await http.db`SELECT screen_id::text,actor_id::text,sequence::text FROM demo_screen_watermarks WHERE content_id=${id} ORDER BY screen_id,actor_id`,
   chapterMarks:await http.db`SELECT chapter_id::text,actor_id::text,sequence::text FROM demo_chapter_watermarks WHERE content_id=${id} ORDER BY chapter_id,actor_id`,
   guideMarks:await http.db`SELECT guide_id::text,actor_id::text,sequence::text FROM demo_guide_watermarks WHERE content_id=${id} ORDER BY guide_id,actor_id`,
   destinationMarks:await http.db`SELECT guide_id::text,actor_id::text,sequence::text FROM demo_guide_destination_watermarks WHERE content_id=${id} ORDER BY guide_id,actor_id`,
   claims:await http.db`SELECT asset_id::text,reference_kind,reference_id FROM media_references WHERE project_id=${projectId} ORDER BY reference_kind,reference_id`,
   project:await http.db`SELECT revision,updated_at FROM projects WHERE id=${projectId}`};
 }
 async function original(s:Awaited<ReturnType<typeof captured>>){
  const row=(await http.db`SELECT id::text,sha256,byte_size,width,height,mime_type,original_key,thumbnail_key FROM media_assets WHERE id=${s.assetId}`)[0]!;
  return {row,hash:hash(new Uint8Array(await Bun.file(join(storageRoot,row.original_key)).arrayBuffer())),thumbnailHash:hash(new Uint8Array(await Bun.file(join(storageRoot,row.thumbnail_key)).arrayBuffer()))};
 }
 async function assertHistory(id:string){
  const rows=await http.db`SELECT h.revision,h.generation,h.encoded_state,h.projection,h.actor_id::text AS history_actor,a.actor_id::text,a.summary,a.operation,(SELECT count(*)::int FROM media_references m WHERE m.reference_kind='history' AND m.reference_id=h.id) AS claims FROM content_history h JOIN audit_events a ON a.id=h.audit_event_id AND a.target_id=h.content_id WHERE h.content_id=${id} ORDER BY h.revision`;
  for(const [index,row] of rows.entries()){expect(row.revision).toBe(index+1);expect(row.generation).toBe(1);expect(decodeDraft(new Uint8Array(row.encoded_state))).toEqual(row.projection);expect(row.summary.revision).toBe(row.revision);expect(row.claims).toBe(1);expect(row.history_actor).toBe(row.actor_id);}
 }
 return {http,setup,close,captured,post,counts,snapshot,original,assertHistory,wait,session,get service(){return service!;},get artifactsRoot(){return artifactsRoot;}};
}
export type CtaSaveFixture=ReturnType<typeof ctaSaveFixture>;
export type CtaSaveScenario=Awaited<ReturnType<CtaSaveFixture['captured']>>;
export function nativeCta(doc:Y.Doc,id:string){
 const map=(doc.getMap('draft').get('overlays') as Y.Map<Y.Map<unknown>>).get(id);if(!map||map.get('type')!=='cta')throw Error('Expected native CTA');
 const identity=(value:{_item:Y.Item|null})=>value._item?.id;
 return {map,identities:()=>[identity(map),...['title','accessibleText','rect','destination'].map(key=>identity(map.get(key) as Y.Map<unknown>|Y.Text))]};
}
