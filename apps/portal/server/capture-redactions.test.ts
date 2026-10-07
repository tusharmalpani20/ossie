import {afterAll,beforeAll,expect,test} from 'bun:test';
import {createHash,randomBytes} from 'node:crypto';
import {mkdtemp,rm,readdir,unlink} from 'node:fs/promises';
import sharp from 'sharp';
import {canonicalCaptureRedactionProposal,decodeDraft} from '@ossie/shared';
import {createApi} from './api';
import {createHttpFixture,type Client} from './http-test-fixture';
import {readMediaFile,cleanupMediaFiles,mediaStorageConfig} from './media-storage';
import {cleanupExpiredCaptures} from './capture-maintenance';
// Real authenticated HTTP/SQL acceptance. Run with bun --env-file=.env.local test
// apps/portal/server/capture-redactions.test.ts; all rows and images are disposable.
let fixture:ReturnType<typeof createHttpFixture>,root:string;
beforeAll(async()=>{root=await mkdtemp('/tmp/ossie-capture-redactions-111-');fixture=createHttpFixture({storageRoot:root},{schemaPrefix:'ossie_capture_redact'});await fixture.setup();});
afterAll(async()=>{try{await fixture?.teardown();}finally{if(root)await rm(root,{recursive:true,force:true});}console.info('Closed redaction fixture:',JSON.stringify({schema:fixture?.schema,storageRoot:root}));});
const digest=(value:string|Uint8Array)=>createHash('sha256').update(value).digest('hex');
async function extension(path:string,credential:string,body?:object){const response=await fetch(`${fixture.origin}/api/extension${path}`,{method:body?'POST':'GET',headers:{Authorization:`Bearer ${credential}`,...(body?{'Content-Type':'application/json'}:{})},...(body?{body:JSON.stringify(body)}:{})});return{status:response.status,data:await response.json()};}
async function login(client:Client){const credential=randomBytes(32).toString('base64url'),verifier=randomBytes(32).toString('base64url'),code=randomBytes(32).toString('base64url');const instanceId=(await fixture.request('/.well-known/ossie')).data.instance.id;
 expect((await fixture.request('/api/extension/authorizations',client,{instanceId,operationId:crypto.randomUUID(),code,codeChallenge:createHash('sha256').update(verifier).digest('base64url'),credentialDigest:digest(credential)})).status).toBe(201);
 expect((await extension('/session/exchange',credential,{instanceId,code,codeVerifier:verifier,credential})).status).toBe(201);return credential;
}
async function setup(label:string,kind='document'){
 const actor=await fixture.signup(label),org=await fixture.organization(actor.client,`${label}-org`);
 const project=(await fixture.request(`/api/organizations/${org}/projects`,actor.client,{name:label,slug:label})).data.project.id as string,credential=await login(actor.client);
 const start=await extension(`/projects/${project}/capture-sessions`,credential,{operationId:crypto.randomUUID(),kind});expect(start.status).toBe(201);const sessionId=start.data.captureSession.id;
 // Every source pixel is independently known; no derivative output forms the oracle.
 const pixels=Buffer.alloc(8*8*4);for(let y=0;y<8;y++)for(let x=0;x<8;x++){const at=(y*8+x)*4;pixels.set([40+x*20,60+y*15,150,255],at);}
 const bytes=await sharp(pixels,{raw:{width:8,height:8,channels:4}}).png().toBuffer(),form=new FormData();
 form.set('metadata',JSON.stringify({instruction:'Open synthetic button',pageTitle:'Synthetic capture',sourceUrl:'https://example.test/capture',viewport:{width:800,height:600},click:{x:.25,y:.75},target:{tag:'button',role:'button'},capturedAt:new Date().toISOString()}));form.set('screenshot',new File([new Uint8Array(bytes)],'capture.png',{type:'image/png'}));
 const response=await fetch(`${fixture.origin}/api/extension/capture-sessions/${sessionId}/actions/${crypto.randomUUID()}`,{method:'POST',headers:{Authorization:`Bearer ${credential}`},body:form});expect(response.status).toBe(201);const saved=await response.json();
 const body={actionId:saved.action.id,sourceAssetId:saved.asset.id,region:{x:.25,y:.25,width:.5,height:.5},confirmation:true as const};
 return{actor,org,project,credential,sessionId,action:saved.action,asset:saved.asset,body,bytes,pixels};
}
function path(sessionId:string,operationId:string){return `/capture-sessions/${sessionId}/redactions/${operationId}`;}
function statusPath(sessionId:string,operationId:string,body:{actionId:string;sourceAssetId:string},proposalDigest:string){return `${path(sessionId,operationId)}?${new URLSearchParams({actionId:body.actionId,sourceAssetId:body.sourceAssetId,proposalDigest})}`;}
async function snapshot(project:string){return{assets:await fixture.db`SELECT id,sha256,original_key FROM media_assets WHERE project_id=${project} ORDER BY id`,audit:await fixture.db`SELECT id,operation,summary FROM audit_events WHERE project_id=${project} ORDER BY id`,references:await fixture.db`SELECT asset_id,reference_kind,reference_id FROM media_references WHERE project_id=${project} ORDER BY asset_id,reference_kind,reference_id`};}
test('capture True Redaction commits once under concurrent actor logins; exact checks are read-only and pixels leave source unchanged',async()=>{
 const s=await setup('capture-redact-exact'),second=await login(s.actor.client),operationId=crypto.randomUUID();
 const projectRevision=(await fixture.db`SELECT revision FROM projects WHERE id=${s.project}`)[0].revision;const originalSession=(await fixture.db`SELECT revision,confirmed_count,state FROM capture_sessions WHERE id=${s.sessionId}`)[0];
 const originalAction=(await fixture.db`SELECT * FROM capture_actions WHERE id=${s.action.id}`)[0];
 const originalAsset=(await fixture.db`SELECT * FROM media_assets WHERE id=${s.asset.id}`)[0];
 const results=await Promise.all([s.credential,second].map(token=>extension(path(s.sessionId,operationId),token,s.body)));
 expect(results.map(result=>result.status).sort()).toEqual([200,201]);expect(results.map(r=>r.data.recovered).sort()).toEqual([false,true]);
 const receipt=results[0]!.data.operation;expect(results[1]!.data.operation).toEqual(receipt);
 expect(receipt).toMatchObject({operationId,captureSessionId:s.sessionId,actionId:s.action.id,sourceAssetId:s.asset.id,width:8,height:8});expect(receipt.assetId).not.toBe(s.asset.id);expect(Object.keys(receipt).sort()).toEqual(['operationId','captureSessionId','actionId','sourceAssetId','assetId','proposalDigest','width','height','createdAt'].sort());expect(receipt.proposalDigest).toBe(digest(JSON.stringify({captureSessionId:s.sessionId,...s.body})));expect(Number.isFinite(Date.parse(receipt.createdAt))).toBe(true);
 const derived=(await fixture.db`SELECT * FROM media_assets WHERE id=${receipt.assetId}`)[0];expect(derived).toMatchObject({project_id:s.project,source_asset_id:s.asset.id,source_type:'derivative',width:8,height:8});
 const derivedBytes=await readMediaFile({storageRoot:root,maxFileBytes:100000},derived.original_key),pixels=await sharp(derivedBytes).ensureAlpha().raw().toBuffer();
 expect(digest(derivedBytes)).toBe(derived.sha256);
 for(let y=0;y<8;y++)for(let x=0;x<8;x++){const at=(y*8+x)*4;expect([...pixels.subarray(at,at+4)]).toEqual(x>=2&&x<6&&y>=2&&y<6?[0,0,0,255]:[...s.pixels.subarray(at,at+4)]);}
 expect(await readMediaFile({storageRoot:root,maxFileBytes:100000},originalAsset.original_key)).toEqual(s.bytes);expect((await fixture.db`SELECT * FROM capture_actions WHERE id=${s.action.id}`)[0]).toEqual(originalAction);expect((await fixture.db`SELECT * FROM media_assets WHERE id=${s.asset.id}`)[0]).toEqual(originalAsset);
 expect(await fixture.db`SELECT id FROM capture_redaction_operations WHERE session_id=${s.sessionId}`).toHaveLength(1);const associations=await fixture.db`SELECT asset_id::text FROM capture_derivative_assets WHERE session_id=${s.sessionId}`;expect(associations.map((row:{asset_id:string})=>row.asset_id)).toEqual([receipt.assetId]);
 expect((await fixture.db`SELECT revision FROM projects WHERE id=${s.project}`)[0].revision).toBe(projectRevision+1);expect((await fixture.db`SELECT revision,confirmed_count,state FROM capture_sessions WHERE id=${s.sessionId}`)[0]).toEqual(originalSession);expect(await fixture.db`SELECT id FROM audit_events WHERE project_id=${s.project} AND operation='capture.image.redacted'`).toHaveLength(1);
 const before=await snapshot(s.project);const thumbnail=await fetch(`${fixture.origin}/api/extension/capture-sessions/${s.sessionId}/actions/${s.action.id}/redactions/${operationId}/thumbnail`,{headers:{Authorization:`Bearer ${second}`}});expect(thumbnail.status).toBe(200);expect(thumbnail.headers.get('Content-Type')).toBe('image/webp');expect(thumbnail.headers.get('Cache-Control')).toBe('no-store');expect(thumbnail.headers.get('X-Content-Type-Options')).toBe('nosniff');expect(thumbnail.headers.get('X-Ossie-Source-Width')).toBe('8');expect(thumbnail.headers.get('X-Ossie-Source-Height')).toBe('8');const thumbnailBytes=Buffer.from(await thumbnail.arrayBuffer());expect(thumbnailBytes).toEqual(await readMediaFile({storageRoot:root,maxFileBytes:100000},derived.thumbnail_key));const thumbPixels=await sharp(thumbnailBytes).ensureAlpha().raw().toBuffer();expect([...thumbPixels.subarray((3*8+3)*4,(3*8+3)*4+3)].every(value=>value<25)).toBe(true);expect((await fetch(`${fixture.origin}/api/extension/capture-sessions/${s.sessionId}/actions/${s.action.id}/redactions/${crypto.randomUUID()}/thumbnail`,{headers:{Authorization:`Bearer ${second}`}})).status).toBe(404);
 const check=await extension(statusPath(s.sessionId,operationId,s.body,receipt.proposalDigest),second);expect(check.status).toBe(200);expect(check.data.operation).toEqual(receipt);expect(check.data).not.toHaveProperty('recovered');expect(await snapshot(s.project)).toEqual(before);
 expect((await extension(statusPath(s.sessionId,crypto.randomUUID(),s.body,receipt.proposalDigest),second)).data).toEqual({operation:null});
 const replay=await extension(path(s.sessionId,operationId),second,s.body);expect(replay.status).toBe(200);expect(replay.data).toEqual({operation:receipt,recovered:true});
 expect((await extension(path(s.sessionId,operationId),s.credential,{...s.body,region:{...s.body.region,x:.125}})).status).toBe(409);
 expect((await extension(statusPath(s.sessionId,operationId,s.body,'0'.repeat(64)),second)).status).toBe(409);expect(await snapshot(s.project)).toEqual(before);await fixture.db`UPDATE sessions SET expires_at=clock_timestamp()-interval '1 second' WHERE credential_digest=${digest(s.credential)}`;expect((await extension(statusPath(s.sessionId,operationId,s.body,receipt.proposalDigest),s.credential)).status).toBe(401);expect((await extension(statusPath(s.sessionId,operationId,s.body,receipt.proposalDigest),second)).data).toEqual({operation:receipt});
});
test('capture redaction refuses other actors and invalid source/region/confirmation without derivatives or audit',async()=>{
 const s=await setup('capture-redact-authority','demo'),member=await fixture.signup('capture-redact-member');await fixture.db`INSERT INTO organization_memberships(organization_id,user_id,role) VALUES(${s.org},${member.userId},'member')`;
 expect((await fixture.request(`/api/projects/${s.project}/members`,s.actor.client,{userId:member.userId})).status).toBe(200);const token=await login(member.client),operationId=crypto.randomUUID(),before=await snapshot(s.project);
 expect([403,404]).toContain((await extension(path(s.sessionId,operationId),token,s.body)).status);
 expect([403,404]).toContain((await extension(statusPath(s.sessionId,operationId,s.body,'0'.repeat(64)),token)).status);
 for(const body of [{...s.body,confirmation:false},{...s.body,region:{x:0,y:0,width:0,height:1}},{...s.body,region:{x:.8,y:0,width:.5,height:1}},{...s.body,region:{...s.body.region,extra:true}},{...s.body,assetId:s.asset.id}])expect((await extension(path(s.sessionId,crypto.randomUUID()),s.credential,body)).status).toBe(422);
 expect(await snapshot(s.project)).toEqual(before);expect(await fixture.db`SELECT id FROM capture_redaction_operations WHERE session_id=${s.sessionId}`).toHaveLength(0);
});
test('paused review permits a derivative; Discard releases its capture claim and blocks new redactions',async()=>{
 const s=await setup('capture-redact-paused');expect((await extension(`/capture-sessions/${s.sessionId}/pause`,s.credential,{revision:2})).status).toBe(200);
 const operationId=crypto.randomUUID(),saved=await extension(path(s.sessionId,operationId),s.credential,s.body);expect(saved.status).toBe(201);const receipt=saved.data.operation;expect((await fixture.db`SELECT revision FROM capture_sessions WHERE id=${s.sessionId}`)[0].revision).toBe(3);
 expect(await fixture.db`SELECT asset_id FROM media_references WHERE reference_kind='capture' AND reference_id=${s.sessionId} AND asset_id=${receipt.assetId}`).toHaveLength(1);
 expect((await extension(`/capture-sessions/${s.sessionId}/discard`,s.credential,{revision:3})).status).toBe(200);
 expect(await fixture.db`SELECT asset_id FROM media_references WHERE reference_kind='capture' AND reference_id=${s.sessionId}`).toHaveLength(0);expect(await fixture.db`SELECT id FROM media_assets WHERE id=${receipt.assetId}`).toHaveLength(1);
 expect((await extension(path(s.sessionId,crypto.randomUUID()),s.credential,s.body)).status).toBe(409);const before=await snapshot(s.project);expect((await extension(path(s.sessionId,operationId),s.credential,s.body)).data).toEqual({operation:receipt,recovered:true});expect((await extension(statusPath(s.sessionId,operationId,s.body,receipt.proposalDigest),s.credential)).data).toEqual({operation:receipt});expect(await snapshot(s.project)).toEqual(before);
});
async function expire(sessionId:string){await fixture.db`UPDATE capture_sessions SET recovery_deadline=clock_timestamp()-interval '1 second' WHERE id=${sessionId}`;}
async function tombstone(operationId:string){const row=(await fixture.db`SELECT project_id,session_id,action_id,source_asset_id,asset_id,proposal_digest,width,height FROM capture_redaction_operations WHERE operation_id=${operationId}::uuid`)[0];expect(row).toEqual({project_id:null,session_id:null,action_id:null,source_asset_id:null,asset_id:null,proposal_digest:null,width:null,height:null});}
test('expiry cleans more than one bounded derivative batch and scrubs private receipts before retry',async()=>{
 const s=await setup('capture-redact-expiry'),operations:string[]=[],assetIds:string[]=[];
 for(let i=0;i<26;i++){const operationId=crypto.randomUUID(),saved=await extension(path(s.sessionId,operationId),s.credential,s.body);expect(saved.status).toBe(201);operations.push(operationId);assetIds.push(saved.data.operation.assetId);}
 expect(new Set(assetIds).size).toBe(26);const keys=(await fixture.db`SELECT original_key,thumbnail_key FROM media_assets WHERE project_id=${s.project}`).flatMap((row:{original_key:string;thumbnail_key:string})=>[row.original_key,row.thumbnail_key]);
 expect((await extension(`/capture-sessions/${s.sessionId}/discard`,s.credential,{revision:2})).status).toBe(200);await expire(s.sessionId);
 expect(await cleanupExpiredCaptures(fixture.db,1)).toEqual({expired:1,removedAssets:25,failed:0});
 expect(await fixture.db`SELECT id FROM capture_sessions WHERE id=${s.sessionId}`).toHaveLength(1);expect(await fixture.db`SELECT id FROM media_assets WHERE project_id=${s.project}`).toHaveLength(2);
 for(const operationId of operations)await tombstone(operationId);
 expect(await cleanupExpiredCaptures(fixture.db,1)).toEqual({expired:0,removedAssets:2,failed:0});
 expect(await fixture.db`SELECT id FROM capture_sessions WHERE id=${s.sessionId}`).toHaveLength(0);expect(await fixture.db`SELECT id FROM capture_actions WHERE session_id=${s.sessionId}`).toHaveLength(0);expect(await fixture.db`SELECT asset_id FROM capture_derivative_assets WHERE session_id=${s.sessionId}`).toHaveLength(0);expect(await fixture.db`SELECT id FROM media_assets WHERE project_id=${s.project}`).toHaveLength(0);
 for(let attempt=0;attempt<10;attempt++){await cleanupMediaFiles(fixture.db,mediaStorageConfig({storageRoot:root}));if(!(await fixture.db`SELECT storage_key FROM media_file_cleanup`).length)break;}
 expect(await fixture.db`SELECT storage_key FROM media_file_cleanup`).toHaveLength(0);for(const key of keys)expect(await Bun.file(`${root}/${key}`).exists()).toBe(false);
});
test('expiry preserves an independently retained Draft derivative and detaches staging identities',async()=>{
 const s=await setup('capture-redact-retained'),operationId=crypto.randomUUID(),saved=await extension(path(s.sessionId,operationId),s.credential,s.body);expect(saved.status).toBe(201);const assetId=saved.data.operation.assetId;
 const content=await fixture.request(`/api/projects/${s.project}/contents`,s.actor.client,{operationId:crypto.randomUUID(),kind:'document',title:'Retained derivative',summary:''});expect(content.status).toBe(201);
 // Isolated ledger setup: exercise cleanup protection independently of Finish,
 // which is a separate acceptance path. The content itself is created by HTTP.
 await fixture.db`INSERT INTO media_references(project_id,asset_id,reference_kind,reference_id) VALUES(${s.project},${assetId},'draft',${content.data.content.id})`;
 expect((await extension(`/capture-sessions/${s.sessionId}/discard`,s.credential,{revision:2})).status).toBe(200);await expire(s.sessionId);expect(await cleanupExpiredCaptures(fixture.db,1)).toEqual({expired:1,removedAssets:1,failed:0});
 await tombstone(operationId);expect(await fixture.db`SELECT id FROM media_assets WHERE id=${assetId}`).toHaveLength(1);expect(await fixture.db`SELECT asset_id FROM media_references WHERE asset_id=${assetId} AND reference_kind='draft'`).toHaveLength(1);expect(await fixture.db`SELECT asset_id FROM capture_derivative_assets WHERE session_id=${s.sessionId}`).toHaveLength(0);expect(await fixture.db`SELECT id FROM capture_sessions WHERE id=${s.sessionId}`).toHaveLength(0);
 expect((await fixture.request(`/api/projects/${s.project}/media/${assetId}/delete`,s.actor.client,{revision:1})).status).toBe(409);
});
test('explicit Library deletion of a discarded derivative scrubs its receipt and association, preserving original action',async()=>{
 const s=await setup('capture-redact-delete'),operationId=crypto.randomUUID(),saved=await extension(path(s.sessionId,operationId),s.credential,s.body);expect(saved.status).toBe(201);const assetId=saved.data.operation.assetId;
 const original=(await fixture.db`SELECT * FROM capture_actions WHERE id=${s.action.id}`)[0];expect((await extension(`/capture-sessions/${s.sessionId}/discard`,s.credential,{revision:2})).status).toBe(200);
 expect((await fixture.request(`/api/projects/${s.project}/media/${assetId}/delete`,s.actor.client,{revision:1})).status).toBe(200);await tombstone(operationId);
 expect(await fixture.db`SELECT asset_id FROM capture_derivative_assets WHERE asset_id=${assetId}`).toHaveLength(0);expect(await fixture.db`SELECT id FROM media_assets WHERE id=${assetId}`).toHaveLength(0);expect((await fixture.db`SELECT * FROM capture_actions WHERE id=${s.action.id}`)[0]).toEqual(original);expect(await fixture.db`SELECT id FROM media_assets WHERE id=${s.asset.id}`).toHaveLength(1);
});
async function appendAction(sessionId:string,credential:string,bytes:Buffer){
 const form=new FormData();form.set('metadata',JSON.stringify({instruction:'Legacy original',pageTitle:'Synthetic capture',sourceUrl:'https://example.test/original',viewport:{width:800,height:600},click:{x:.25,y:.75},target:{tag:'button',role:'button'},capturedAt:new Date().toISOString()}));form.set('screenshot',new File([new Uint8Array(bytes)],'capture.png',{type:'image/png'}));
 const response=await fetch(`${fixture.origin}/api/extension/capture-sessions/${sessionId}/actions/${crypto.randomUUID()}`,{method:'POST',headers:{Authorization:`Bearer ${credential}`},body:form});expect(response.status).toBe(201);return(await response.json()).action;
}
for(const kind of ['document','demo'] as const)test(`new ${kind} Finish resolves an exact actor redaction receipt and leaves legacy original selection intact`,async()=>{
 const s=await setup(`capture-redact-finish-${kind}`,kind),operationId=crypto.randomUUID(),redacted=await extension(path(s.sessionId,operationId),s.credential,s.body);expect(redacted.status).toBe(201);const derivativeId=redacted.data.operation.assetId;
 const second=await appendAction(s.sessionId,s.credential,s.bytes);
 const actions=[{actionId:s.action.id,instruction:'Reviewed redacted step',altText:'Removed sensitive pixels',redactionOperationId:operationId},{actionId:second.id,instruction:'Legacy original step',altText:'Original retained pixels'}];
 const proposal={operationId:crypto.randomUUID(),revision:3,destination:{type:'new',kind},title:'Reviewed capture redaction',summary:'Private',actions};
 const foreign=await setup(`capture-redact-foreign-${kind}`,kind),foreignId=crypto.randomUUID();expect((await extension(path(foreign.sessionId,foreignId),foreign.credential,foreign.body)).status).toBe(201);
 const otherCapture=await extension(`/projects/${s.project}/capture-sessions`,s.credential,{operationId:crypto.randomUUID(),kind});expect(otherCapture.status).toBe(201);const otherSession=otherCapture.data.captureSession.id,otherAction=await appendAction(otherSession,s.credential,s.bytes),otherOperation=crypto.randomUUID();expect((await extension(path(otherSession,otherOperation),s.credential,{...s.body,actionId:otherAction.id})).status).toBe(201);
 const before=await snapshot(s.project);for(const redactionOperationId of [foreignId,otherOperation])expect((await extension(`/capture-sessions/${s.sessionId}/finish`,s.credential,{...proposal,actions:[{...actions[0],redactionOperationId},actions[1]]})).status).toBe(422);
 expect((await extension(`/capture-sessions/${s.sessionId}/finish`,s.credential,{...proposal,actions:[{...actions[0],redactionOperationId:crypto.randomUUID()},actions[1]]})).status).toBe(422);
 expect((await extension(`/capture-sessions/${s.sessionId}/finish`,s.credential,{...proposal,actions:[{actionId:s.action.id,instruction:'First',altText:'First'}, {...actions[1],redactionOperationId:operationId}]})).status).toBe(422);
 expect((await extension(`/capture-sessions/${s.sessionId}/finish`,s.credential,{...proposal,actions:[{...actions[0],assetId:s.asset.id},actions[1]]})).status).toBe(422);expect(await snapshot(s.project)).toEqual(before);expect(await fixture.db`SELECT id FROM contents WHERE project_id=${s.project}`).toHaveLength(0);
 const finished=await extension(`/capture-sessions/${s.sessionId}/finish`,s.credential,proposal);expect(finished.status).toBe(201);const contentId=finished.data.content.id;
 const row=(await fixture.db`SELECT encoded_state,projection FROM content_drafts WHERE content_id=${contentId}`)[0];const draft=decodeDraft(new Uint8Array(row.encoded_state));expect(draft.kind).toBe(kind);expect(draft).toEqual(row.projection);
 const entries=draft.kind==='document'?draft.sections.flatMap(section=>section.blocks):draft.chapters.flatMap(chapter=>chapter.screens);expect(entries.map(entry=>'assetId' in entry?entry.assetId:null)).toEqual([derivativeId,s.asset.id]);
 expect((await fixture.request(`/api/contents/${contentId}`,s.actor.client)).data.draft).toEqual(draft);expect(await fixture.db`SELECT asset_id FROM media_references WHERE reference_kind='capture' AND reference_id=${s.sessionId}`).toHaveLength(0);
 const after=await snapshot(s.project),replayed=await extension(`/capture-sessions/${s.sessionId}/finish`,s.credential,proposal);expect(replayed.status).toBe(200);expect(replayed.data.content.id).toBe(contentId);expect(replayed.data.recovered).toBe(true);expect(await snapshot(s.project)).toEqual(after);expect((await fixture.db`SELECT encoded_state FROM content_drafts WHERE content_id=${contentId}`)[0].encoded_state).toEqual(row.encoded_state);
 const actionRows=await fixture.db`SELECT asset_id::text FROM capture_actions WHERE session_id=${s.sessionId} ORDER BY sequence`;expect(actionRows.map((entry:{asset_id:string})=>entry.asset_id)).toEqual([s.asset.id,s.asset.id]);
});
test('audit rejection after derivative writes rolls back all rows and leaves durable reservations for file cleanup',async()=>{
 const s=await setup('capture-redact-rollback');for(let i=0;i<5;i++)await cleanupMediaFiles(fixture.db,mediaStorageConfig({storageRoot:root}));
 const files=new Set(await readdir(root)),before=await snapshot(s.project),project=(await fixture.db`SELECT revision FROM projects WHERE id=${s.project}`)[0],session=(await fixture.db`SELECT * FROM capture_sessions WHERE id=${s.sessionId}`)[0],operationId=crypto.randomUUID();
 await fixture.db.unsafe(`CREATE FUNCTION ${fixture.schema}.reject_redaction_audit() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN IF NEW.operation='capture.image.redacted' THEN RAISE EXCEPTION 'owned fixture audit rejection'; END IF; RETURN NEW; END $$`);await fixture.db.unsafe(`CREATE TRIGGER reject_redaction_audit BEFORE INSERT ON audit_events FOR EACH ROW EXECUTE FUNCTION ${fixture.schema}.reject_redaction_audit()`);
 try{expect((await extension(path(s.sessionId,operationId),s.credential,s.body)).status).toBe(503);}finally{await fixture.db.unsafe('DROP TRIGGER reject_redaction_audit ON audit_events');}
 expect(await snapshot(s.project)).toEqual(before);expect((await fixture.db`SELECT revision FROM projects WHERE id=${s.project}`)[0]).toEqual(project);expect((await fixture.db`SELECT * FROM capture_sessions WHERE id=${s.sessionId}`)[0]).toEqual(session);expect(await fixture.db`SELECT id FROM capture_redaction_operations WHERE session_id=${s.sessionId}`).toHaveLength(0);expect(await fixture.db`SELECT asset_id FROM capture_derivative_assets WHERE session_id=${s.sessionId}`).toHaveLength(0);
 const orphanFiles=(await readdir(root)).filter(key=>!files.has(key));expect(orphanFiles).toHaveLength(2);for(const key of orphanFiles)expect(await fixture.db`SELECT storage_key FROM media_file_cleanup WHERE storage_key=${key}`).toHaveLength(1);
 const canonical=digest(JSON.stringify({captureSessionId:s.sessionId,...s.body}));expect((await extension(statusPath(s.sessionId,operationId,s.body,canonical),s.credential)).data).toEqual({operation:null});await cleanupMediaFiles(fixture.db,mediaStorageConfig({storageRoot:root}));for(const key of orphanFiles)expect(await Bun.file(`${root}/${key}`).exists()).toBe(false);expect(await fixture.db`SELECT storage_key FROM media_file_cleanup`).toHaveLength(0);
});
test('Finish with a missing selected derivative file refuses atomically and retains capture claims',async()=>{
 const s=await setup('capture-redact-missing'),operationId=crypto.randomUUID(),redacted=await extension(path(s.sessionId,operationId),s.credential,s.body);expect(redacted.status).toBe(201);const assetId=redacted.data.operation.assetId;
 const second=await appendAction(s.sessionId,s.credential,s.bytes),before=await snapshot(s.project),session=(await fixture.db`SELECT * FROM capture_sessions WHERE id=${s.sessionId}`)[0],key=(await fixture.db`SELECT original_key FROM media_assets WHERE id=${assetId}`)[0].original_key;
 // Deliberate owned fixture damage; source pixels and database rows stay intact.
 expect(key).toMatch(/^[0-9a-f]{48}$/);await unlink(`${root}/${key}`);
 const finish=await extension(`/capture-sessions/${s.sessionId}/finish`,s.credential,{operationId:crypto.randomUUID(),revision:3,destination:{type:'new',kind:'document'},title:'Missing derivative',summary:'',actions:[{actionId:s.action.id,instruction:'Redacted',altText:'Redacted',redactionOperationId:operationId},{actionId:second.id,instruction:'Original',altText:'Original'}]});expect(finish.status).toBe(409);
 expect(await snapshot(s.project)).toEqual(before);expect((await fixture.db`SELECT * FROM capture_sessions WHERE id=${s.sessionId}`)[0]).toEqual(session);expect(await fixture.db`SELECT id FROM contents WHERE project_id=${s.project}`).toHaveLength(0);expect(await fixture.db`SELECT operation_id FROM capture_finish_operations WHERE session_id=${s.sessionId}`).toHaveLength(0);expect(await fixture.db`SELECT asset_id FROM media_references WHERE reference_kind='capture' AND reference_id=${s.sessionId}`).toHaveLength(2);
});
test('explicit original deletion scrubs related receipt but retains the independent derivative cleanup identity',async()=>{
 const s=await setup('capture-redact-original-delete'),operationId=crypto.randomUUID(),saved=await extension(path(s.sessionId,operationId),s.credential,s.body);expect(saved.status).toBe(201);const assetId=saved.data.operation.assetId;
 expect((await extension(`/capture-sessions/${s.sessionId}/discard`,s.credential,{revision:2})).status).toBe(200);expect((await fixture.request(`/api/projects/${s.project}/media/${s.asset.id}/delete`,s.actor.client,{revision:1})).status).toBe(200);await tombstone(operationId);
 expect((await fixture.db`SELECT asset_id FROM capture_actions WHERE id=${s.action.id}`)[0].asset_id).toBeNull();expect(await fixture.db`SELECT asset_id FROM capture_derivative_assets WHERE session_id=${s.sessionId} AND asset_id=${assetId}`).toHaveLength(1);expect(await fixture.db`SELECT id FROM media_assets WHERE id=${assetId}`).toHaveLength(1);expect(await fixture.db`SELECT id FROM media_assets WHERE id=${s.asset.id}`).toHaveLength(0);
});

// Modeled Request streaming, real extension authority/route/SQL: an exact Check
// must serialize behind the original attempt even while its JSON is arriving.
test('exact redaction Check waits for the original streamed POST body across actor logins',async()=>{
 const s=await setup('capture-redact-stream'),second=await login(s.actor.client),operationId=crypto.randomUUID();
 const encoded=new TextEncoder().encode(JSON.stringify(s.body)),half=Math.floor(encoded.length/2);
 let sawBody!:()=>void,release!:()=>void;
 const bodyRead=new Promise<void>(resolve=>{sawBody=resolve;}),held=new Promise<void>(resolve=>{release=resolve;});
 let first=true;
 const body=new ReadableStream<Uint8Array>({
  async pull(controller){
   if(first){first=false;controller.enqueue(encoded.subarray(0,half));sawBody();return;}
   await held;controller.enqueue(encoded.subarray(half));controller.close();
  },
 },{highWaterMark:0});
 const api=createApi(fixture.db,fixture.origin,mediaStorageConfig({storageRoot:root}));
 const post=api(new Request(`${fixture.origin}/api/extension${path(s.sessionId,operationId)}`,{
  method:'POST',headers:{Authorization:`Bearer ${s.credential}`,'Content-Type':'application/json'},body,
 }));
 let check:ReturnType<typeof extension>|undefined,premature=false;
 try{
  await Promise.race([bodyRead,Bun.sleep(5000).then(()=>{throw Error('The actual API did not start reading the held body.');})]);
  const proposalDigest=digest(canonicalCaptureRedactionProposal({captureSessionId:s.sessionId,...s.body}));
  check=extension(statusPath(s.sessionId,operationId,s.body,proposalDigest),second);
  premature=await Promise.race([check.then(()=>true),Bun.sleep(100).then(()=>false)]);
 }finally{release();}
 const response=await post,result=await response.json(),status=await check;
 expect({premature,postStatus:response.status,checkStatus:status?.status,found:status?.data.operation!==null}).toEqual({premature:false,postStatus:201,checkStatus:200,found:true});
 expect(status?.data.operation).toEqual(result.operation);
 expect(await fixture.db`SELECT operation_id FROM capture_redaction_operations WHERE session_id=${s.sessionId}`).toHaveLength(1);
},15000);
