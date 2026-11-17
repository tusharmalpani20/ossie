import {isDedicatedTestDatabasePath,isDedicatedTestDatabasePort} from './test-database-target';
import { afterAll, beforeAll, expect, test } from 'bun:test';
import { createHash, randomBytes } from 'node:crypto';
import { mkdtemp, rm } from 'node:fs/promises';
import sharp from 'sharp';
import { decodeDraft, type CaptureDestination, type Draft } from '@ossie/shared';
import { createHttpFixture, type Client } from './http-test-fixture';
import { createCollaboration } from './collaboration';
import { createApi } from './api';
import { readMediaFile } from './media-storage';

// Actual HTTP/SQL source-selection acceptance. Synthetic image input does not
// establish browser permission, trusted click collection or native extension UI.
let root: string, fixture: ReturnType<typeof createHttpFixture>;
let service: Awaited<ReturnType<typeof createCollaboration>>, server: ReturnType<typeof Bun.serve>;
beforeAll(async () => {
 const url = new URL(Bun.env.DATABASE_URL ?? '');
 if (url.hostname !== '127.0.0.1' || !isDedicatedTestDatabasePort(url.port) || !isDedicatedTestDatabasePath(url.pathname) || url.search) throw Error('Use the approved isolated local database fixture.');
 root = await mkdtemp('/tmp/ossie-retake-http-122-');
 fixture = createHttpFixture({storageRoot:root}, {schemaPrefix:'ossie_retake_122'});
 await fixture.setup(); service = await createCollaboration(fixture.db,fixture.origin,{storageRoot:root});
 const api = createApi(fixture.db,fixture.origin,{storageRoot:root},service);
 server = Bun.serve({hostname:'127.0.0.1',port:0,websocket:service.adapter.websocket,
  fetch(req, listener) { return new URL(req.url).pathname.startsWith('/api/collaboration/') ? service.adapter.handleUpgrade(req,listener) : api(req); }});
});
afterAll(async () => {
 try { await service?.close(); } finally { server?.stop(true); try { await fixture?.teardown(); } finally { if(root) await rm(root,{recursive:true,force:true}); } }
 console.info('Closed Retake HTTP fixture:',JSON.stringify({schema:fixture?.schema,storageRoot:root}));
});
async function extension(path:string,credential:string,body?:object) {
 const response=await fetch(`${server.url.origin}/api/extension${path}`,{method:body?'POST':'GET',headers:{Authorization:`Bearer ${credential}`,...(body?{'Content-Type':'application/json'}:{})},...(body?{body:JSON.stringify(body)}:{})});
 return {status:response.status,data:await response.json()};
}
async function login(client:Client) {
 const credential=randomBytes(32).toString('base64url'),verifier=randomBytes(32).toString('base64url'),code=randomBytes(32).toString('base64url');
 const instanceId=(await fixture.request('/.well-known/ossie')).data.instance.id;
 expect((await fixture.request('/api/extension/authorizations',client,{instanceId,operationId:crypto.randomUUID(),code,codeChallenge:createHash('sha256').update(verifier).digest('base64url'),credentialDigest:createHash('sha256').update(credential).digest('hex')})).status).toBe(201);
 expect((await extension('/session/exchange',credential,{instanceId,code,codeVerifier:verifier,credential})).status).toBe(201);return credential;
}
async function upload(sessionId:string,credential:string,color:string,point:{x:number;y:number},width:number,height:number) {
 const bytes=await sharp({create:{width,height,channels:4,background:color}}).png().toBuffer(),form=new FormData();
 form.set('screenshot',new File([new Uint8Array(bytes)],'synthetic.png',{type:'image/png'}));
 form.set('metadata',JSON.stringify({instruction:'Captured '+color,pageTitle:'Synthetic '+color,sourceUrl:'https://example.test/'+color,viewport:{width,height},click:point,target:{tag:'button',role:'button'},capturedAt:new Date().toISOString()}));
 const response=await fetch(`${server.url.origin}/api/extension/capture-sessions/${sessionId}/actions/${crypto.randomUUID()}`,{method:'POST',headers:{Authorization:`Bearer ${credential}`},body:form});
 expect(response.status).toBe(201);return {...await response.json(),bytes};
}
function units(draft:Draft) {return draft.kind==='document'?draft.sections.flatMap(section=>section.blocks):draft.chapters.flatMap(chapter=>chapter.screens);}
async function pins(projectId:string,contentId:string,sessionId:string) {
 return {actions:await fixture.db`SELECT * FROM capture_actions WHERE session_id=${sessionId} ORDER BY sequence`,assets:await fixture.db`SELECT * FROM media_assets WHERE project_id=${projectId} ORDER BY id`,
  audit:await fixture.db`SELECT * FROM audit_events WHERE project_id=${projectId} ORDER BY id`,history:await fixture.db`SELECT * FROM content_history WHERE content_id=${contentId} ORDER BY revision`,
  draft:await fixture.db`SELECT * FROM content_drafts WHERE content_id=${contentId}`,references:await fixture.db`SELECT * FROM media_references WHERE project_id=${projectId} ORDER BY asset_id,reference_kind,reference_id`};
}
for(const kind of ['document','demo'] as const) for(const mode of ['new','existing'] as const) for(const choice of ['candidate','original'] as const)
 test(`${kind}/${mode}: explicit ${choice} selects its own pixels at the reviewed position and exact Finish replay conserves history`,async()=>{
 const label=`retake-${kind}-${mode}-${choice}`,actor=await fixture.signup(label),org=await fixture.organization(actor.client,label);
 const projectId=(await fixture.request(`/api/organizations/${org}/projects`,actor.client,{name:label,slug:label})).data.project.id as string,credential=await login(actor.client);
 let destination:CaptureDestination={type:'new',kind},initial:Draft|null=null;
 if(mode==='existing') {
  const start=await extension(`/projects/${projectId}/capture-sessions`,credential,{operationId:crypto.randomUUID(),kind});expect(start.status).toBe(201);
  const source=await upload(start.data.captureSession.id,credential,'purple',{x:.1,y:.2},24,16);
  const created=await extension(`/capture-sessions/${start.data.captureSession.id}/finish`,credential,{operationId:crypto.randomUUID(),revision:2,destination:{type:'new',kind},title:'Existing title',summary:'Preserved summary',actions:[{actionId:source.action.id,instruction:'Existing first',altText:'Existing image'}]});expect(created.status).toBe(201);
  initial=(await fixture.request(`/api/contents/${created.data.content.id}`,actor.client)).data.draft as Draft;
  destination=initial.kind==='document'?{type:'existing',kind:'document',contentId:created.data.content.id,expectedGeneration:1,expectedRevision:1,placement:{sectionId:initial.sections[0]!.id,previousBlockId:units(initial)[0]!.id,nextBlockId:null}}
   :{type:'existing',kind:'demo',contentId:created.data.content.id,expectedGeneration:1,expectedRevision:1,placement:{chapterId:initial.chapters[0]!.id,previousScreenId:units(initial)[0]!.id,nextScreenId:null}};
 }
 const start=await extension(`/projects/${projectId}/capture-sessions`,credential,{operationId:crypto.randomUUID(),destination});expect(start.status).toBe(201);const sessionId=start.data.captureSession.id as string;
 const original=await upload(sessionId,credential,'orange',{x:.25,y:.75},32,20),following=await upload(sessionId,credential,'green',{x:.3,y:.6},40,24),candidate=await upload(sessionId,credential,'blue',{x:.7,y:.2},48,30);
 const beforeActions=await fixture.db`SELECT * FROM capture_actions WHERE session_id=${sessionId} ORDER BY sequence`,beforeAssets=await fixture.db`SELECT * FROM media_assets WHERE project_id=${projectId} ORDER BY id`;
 const selected=choice==='candidate'?candidate:original;
 const reviewed=[{actionId:selected.action.id,instruction:'Edited instruction retained',altText:'Reviewed selected screenshot',...(kind==='document'?{includeSourceLink:false,annotations:[]}:{})},{actionId:following.action.id,instruction:'Following action',altText:'Following screenshot'}];
 const proposal={operationId:crypto.randomUUID(),revision:4,destination,...(mode==='new'?{title:'Reviewed title',summary:'Reviewed summary'}:{}),actions:reviewed};
 const finished=await extension(`/capture-sessions/${sessionId}/finish`,credential,proposal);expect(finished.status).toBe(201);
 const contentId=finished.data.content.id as string,result=(await fixture.request(`/api/contents/${contentId}`,actor.client)).data.draft as Draft;
 const inserted=units(result).slice(mode==='existing'?1:0);expect(inserted).toHaveLength(2);expect(inserted.map(unit=>'assetId' in unit?unit.assetId:null)).toEqual([selected.asset.id,following.asset.id]);
 expect(inserted[0]).toMatchObject({title:'Edited instruction retained',altText:'Reviewed selected screenshot'});
 if(result.kind==='document') {
  expect(inserted[0]).toMatchObject({sourceUrl:null,annotations:[]});
  expect(inserted[1]).toMatchObject({sourceUrl:null});
 }
 else {const screen=inserted[0];if(!screen||!('overlays' in screen))throw Error('Screenshot required');expect(screen).toMatchObject({width:choice==='candidate'?48:32,height:choice==='candidate'?30:20});expect(screen.overlays[0]).toMatchObject({type:'guide',point:choice==='candidate'?{x:.7,y:.2}:{x:.25,y:.75},destination:{type:'next'}});}
 if(initial){expect(units(result)[0]).toEqual(units(initial)[0]);expect(result.title).toBe(initial.title);expect(result.summary).toBe(initial.summary);}
 const committed=await pins(projectId,contentId,sessionId);expect(committed.actions).toEqual(beforeActions);expect(committed.assets).toEqual(beforeAssets);
 expect(decodeDraft(new Uint8Array(committed.draft[0].encoded_state))).toEqual(result);expect(decodeDraft(new Uint8Array(committed.history.at(-1)!.encoded_state))).toEqual(result);
 for(const image of [original,following,candidate]){const row=beforeAssets.find((row:{id:string})=>row.id===image.asset.id)!;expect(await readMediaFile({storageRoot:root,maxFileBytes:100000},row.original_key)).toEqual(image.bytes);}
 expect(await fixture.db`SELECT * FROM media_references WHERE reference_kind='capture' AND reference_id=${sessionId}`).toHaveLength(0);
 const replay=await extension(`/capture-sessions/${sessionId}/finish`,credential,proposal);expect(replay.status).toBe(200);expect(replay.data.recovered).toBe(true);expect(await pins(projectId,contentId,sessionId)).toEqual(committed);
 },20000);
