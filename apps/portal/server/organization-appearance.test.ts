import { afterAll, beforeAll, expect, test } from 'bun:test';
import { SQL } from 'bun';
import { createHash, randomBytes } from 'node:crypto';
import { readdir, mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import sharp from 'sharp';
import { newStorageKey, writeMediaFile, readMediaFile } from './media-storage';
import { canonicalAppearanceProposal, buildCaptureDraft, createId, validateAppearanceOperationReceipt } from '@ossie/shared';
import { createContent } from './content-store';
import { organizationAppearanceRoutes } from './organization-appearance-routes';
import type { Session } from './core';
import { createHttpFixture } from './http-test-fixture';

const storage={storageRoot:'',maxFileBytes:1024*1024},fixture=createHttpFixture(storage);
let admin: Awaited<ReturnType<typeof fixture.signup>>, member: Awaited<ReturnType<typeof fixture.signup>>, organizationId: string;
beforeAll(async () => {
  storage.storageRoot=await mkdtemp(join(tmpdir(),'ossie-appearance-080-'));
  await fixture.setup();
  admin = await fixture.signup('appearance-admin');
  member = await fixture.signup('appearance-member');
  organizationId = await fixture.organization(admin.client, 'appearance-test');
  await fixture.db`INSERT INTO organization_memberships(organization_id,user_id,role) VALUES(${organizationId},${member.userId},'member')`;
});
afterAll(async () => { await fixture.teardown(); if(storage.storageRoot)await rm(storage.storageRoot,{recursive:true,force:true}); });

for (const [role, canManage] of [['admin', true], ['member', false]] as const) {
  test(`Organization ${role} reads both saved appearance scopes independently of Project membership`, async () => {
    const actor = role === 'admin' ? admin : member;
    const response = await fixture.request(`/api/organizations/${organizationId}/appearance`, actor.client);
    expect(response.status).toBe(200);
    expect(response.data).toMatchObject({ organization: { id: organizationId, name: 'appearance-test', slug: 'appearance-test' },
      canManage, revision: 1, internal: { preset: 'ossie-pop', fontPair: 'ossie-pop' }, publication: { preset: 'ossie-pop', fontPair: 'ossie-pop' } });
    expect(response.data.internal.savedBy).toEqual({id:admin.userId,name:'appearance-admin'});
    expect(response.data.publication.savedBy).toEqual({id:admin.userId,name:'appearance-admin'});
    expect(response.data.internal.savedAt).toMatch(/^\d{4}-\d{2}-\d{2}T/);
    expect(response.data.publication.savedAt).toMatch(/^\d{4}-\d{2}-\d{2}T/);
    expect((await fixture.db`SELECT count(*)::int AS count FROM projects WHERE organization_id=${organizationId}`)[0].count).toBe(0);
  });
}

const digest=(value:string)=>createHash('sha256').update(value).digest('hex');
async function setup(label:string){
  const actor=await fixture.signup(label),organizationId=await fixture.organization(actor.client,label);
  const dto=(await fixture.request(`/api/organizations/${organizationId}/appearance`,actor.client)).data;
  const auth=(await fixture.db`SELECT s.id::text,user_id::text,u.name,u.email,active_organization_id::text FROM sessions s JOIN users u ON u.id=s.user_id WHERE user_id=${actor.userId} AND kind='portal'`)[0] as Session;
  return{actor,organizationId,dto,auth};
}
type Setup=Awaited<ReturnType<typeof setup>>;
const proposal=(s:Setup,internal=s.dto.internal,publication=s.dto.publication)=>({expectedRevision:s.dto.revision,
  internal:{preset:internal.preset,fontPair:internal.fontPair},publication:{preset:publication.preset,fontPair:publication.fontPair}});
const operationPath=(s:Setup,uuid:string)=>`/api/organizations/${s.organizationId}/appearance-operations/${uuid}`;
const save=(s:Setup,body:object=proposal(s),uuid=crypto.randomUUID(),client=s.actor.client)=>fixture.request(operationPath(s,uuid),client,body);
async function orgMember(s:Setup,label:string,role='member'){
  const actor=await fixture.signup(label);await fixture.db`INSERT INTO organization_memberships(organization_id,user_id,role) VALUES(${s.organizationId},${actor.userId},${role})`;return actor;
}

test('appearance change is atomic, attributed per scope, UUID replay exact, no-op receipt has no Audit and stale equality conflicts',async()=>{
  const s=await setup('appearance-change'),uuid=crypto.randomUUID(),body=proposal(s,{preset:'confetti',fontPair:'midnight-signal'});
  const beforeAudit=(await fixture.db`SELECT count(*)::int AS count FROM audit_events WHERE organization_id=${s.organizationId}`)[0].count;
  const changed=await save(s,body,uuid);expect(changed.status).toBe(200);
  expect(validateAppearanceOperationReceipt(changed.data.receipt)).not.toBeNull();
  expect(changed.data.receipt).toMatchObject({operationId:uuid,organizationId:s.organizationId,actor:{id:s.actor.userId,name:'appearance-change'},
    proposal:body,proposalDigest:digest(canonicalAppearanceProposal(body)),changed:true,revision:2,
    internal:{preset:'confetti',fontPair:'midnight-signal',savedBy:{id:s.actor.userId,name:'appearance-change'}}});
  expect(changed.data.receipt.internal.savedAt).toBe(changed.data.receipt.committedAt);expect(changed.data.receipt.publication).toEqual(s.dto.publication);
  expect((await save(s,body,uuid)).data).toEqual(changed.data);expect((await fixture.request(operationPath(s,uuid),s.actor.client)).data).toEqual(changed.data);
  expect((await fixture.request(operationPath(s,crypto.randomUUID()),s.actor.client)).data).toEqual({receipt:null});
  expect((await save(s,proposal(s),uuid)).status).toBe(409);
  expect((await fixture.db`SELECT count(*)::int AS count FROM organization_appearance_operations WHERE organization_id=${s.organizationId}`)[0].count).toBe(1);
  expect((await fixture.db`SELECT count(*)::int AS count FROM audit_events WHERE organization_id=${s.organizationId}`)[0].count).toBe(beforeAudit+1);
  const current=(await fixture.request(`/api/organizations/${s.organizationId}/appearance`,s.actor.client)).data;
  const noopBody={...body,expectedRevision:2},noop=await save(s,noopBody);expect(noop.status).toBe(200);
  expect(noop.data.receipt).toMatchObject({changed:false,auditId:null,revision:2,internal:current.internal,publication:current.publication});
  expect((await fixture.db`SELECT count(*)::int AS count FROM audit_events WHERE organization_id=${s.organizationId}`)[0].count).toBe(beforeAudit+1);
  expect((await save(s,{...noopBody,expectedRevision:1})).status).toBe(409);
  const final=(await fixture.request(`/api/organizations/${s.organizationId}/appearance`,s.actor.client)).data;expect(final).toEqual(current);
});

test('two Admins cannot overwrite the same reviewed appearance revision',async()=>{
  const s=await setup('appearance-concurrent'),second=await orgMember(s,'appearance-other-admin','admin');
  const results=await Promise.all([save(s,proposal(s,{preset:'atelier',fontPair:'atelier'})),save(s,proposal(s,{preset:'citrus-field',fontPair:'quiet-current'}),crypto.randomUUID(),second.client)]);
  expect(results.map(row=>row.status).sort()).toEqual([200,409]);
  expect((await fixture.db`SELECT appearance_revision::float8 AS revision FROM organizations WHERE id=${s.organizationId}`)[0].revision).toBe(2);
  expect((await fixture.db`SELECT count(*)::int AS count FROM organization_appearance_operations WHERE organization_id=${s.organizationId}`)[0].count).toBe(1);
  expect((await fixture.db`SELECT count(*)::int AS count FROM audit_events WHERE organization_id=${s.organizationId} AND operation='organization.appearance.changed'`)[0].count).toBe(1);
});

test('Project Owner cannot write Organization appearance; original actor Member may reconcile but foreign scope/actor never reveals receipt',async()=>{
  const s=await setup('appearance-authority'),reader=await orgMember(s,'appearance-project-owner'),outsider=await fixture.signup('appearance-outsider');
  expect((await fixture.request(`/api/organizations/${s.organizationId}/projects`,reader.client,{name:'Member-owned Project',slug:'member-owned'})).status).toBe(201);
  expect((await fixture.request(`/api/organizations/${s.organizationId}/appearance`,reader.client)).data.canManage).toBe(false);
  expect((await save(s,proposal(s),crypto.randomUUID(),reader.client)).status).toBe(403);
  expect((await fixture.request(`/api/organizations/${s.organizationId}/appearance`,outsider.client)).status).toBe(404);
  expect((await fixture.request(`/api/organizations/${s.organizationId}/appearance`,{cookie:''})).status).toBe(401);
  const uuid=crypto.randomUUID(),body=proposal(s,{preset:'midnight-signal',fontPair:'quiet-current'}),original=await save(s,body,uuid);expect(original.status).toBe(200);
  expect((await fixture.request(operationPath(s,uuid),reader.client)).data).toEqual({receipt:null});
  const otherOrg=await fixture.organization(s.actor.client,'appearance-other-org'),other={...s,organizationId:otherOrg};
  expect((await fixture.request(operationPath(other,uuid),s.actor.client)).data).toEqual({receipt:null});expect((await save(other,body,uuid)).status).toBe(409);
  await orgMember(s,'appearance-kept-admin','admin');
  expect((await fixture.request(`/api/organizations/${s.organizationId}/members/${s.actor.userId}/role`,s.actor.client,{role:'member',expectedRole:'admin'})).status).toBe(200);
  expect((await fixture.request(operationPath(s,uuid),s.actor.client)).data).toEqual(original.data);expect((await save(s,body,uuid)).data).toEqual(original.data);
  expect((await save(s,{...body,expectedRevision:2})).status).toBe(403);
  await fixture.db`DELETE FROM organization_memberships WHERE organization_id=${s.organizationId} AND user_id=${s.actor.userId}`;
  expect((await fixture.request(operationPath(s,uuid),s.actor.client)).status).toBe(404);
});

test('appearance rejects malformed choices, transport and maximum revision increment without changing settings',async()=>{
  const s=await setup('appearance-validation');
  for(const body of [{...proposal(s),extra:true},{...proposal(s),internal:{preset:'unknown',fontPair:'ossie-pop'}},{...proposal(s),publication:{preset:'ossie-pop',fontPair:'uploaded'}},{...proposal(s),expectedRevision:0}])expect((await save(s,body)).status).toBe(422);
  expect((await fixture.request(operationPath(s,crypto.randomUUID()),s.actor.client,proposal(s),{origin:'https://other.example'})).status).toBe(403);
  expect((await fixture.request(`/api/organizations/${s.organizationId}/appearance`,s.actor.client,{})).status).toBe(405);
  expect((await fixture.request(`/api/organizations/${s.organizationId}/appearance?extra=1`,s.actor.client)).status).toBe(422);
  expect((await fixture.request(operationPath(s,crypto.randomUUID().toUpperCase()),s.actor.client)).status).toBe(422);
  await fixture.db`UPDATE organizations SET appearance_revision=${Number.MAX_SAFE_INTEGER} WHERE id=${s.organizationId}`;
  expect((await save(s,{...proposal(s),expectedRevision:Number.MAX_SAFE_INTEGER,internal:{preset:'atelier',fontPair:'atelier'}})).status).toBe(422);
  expect((await save(s,{...proposal(s),expectedRevision:Number.MAX_SAFE_INTEGER})).data.receipt).toMatchObject({changed:false,revision:Number.MAX_SAFE_INTEGER,auditId:null});
  await fixture.db`UPDATE organizations SET internal_theme='malformed-configured-theme' WHERE id=${s.organizationId}`;
  expect((await fixture.request(`/api/organizations/${s.organizationId}/appearance`,s.actor.client)).status).toBe(503);
});

test('stored receipt hashes and changed Audit bindings fail closed on corruption',async()=>{
  const s=await setup('appearance-integrity'),uuid=crypto.randomUUID(),result=await save(s,proposal(s,{preset:'atelier',fontPair:'confetti'}),uuid);expect(result.status).toBe(200);
  const row=(await fixture.db`SELECT receipt_text,receipt_digest FROM organization_appearance_operations WHERE actor_id=${s.actor.userId} AND operation_id=${uuid}::uuid`)[0];
  await fixture.db`UPDATE organization_appearance_operations SET receipt_digest=${'0'.repeat(64)} WHERE actor_id=${s.actor.userId} AND operation_id=${uuid}::uuid`;
  expect((await fixture.request(operationPath(s,uuid),s.actor.client)).status).toBe(409);
  await fixture.db`UPDATE organization_appearance_operations SET receipt_digest=${row.receipt_digest} WHERE actor_id=${s.actor.userId} AND operation_id=${uuid}::uuid`;
  expect((await fixture.request(operationPath(s,uuid),s.actor.client)).status).toBe(200);
  await fixture.db`UPDATE audit_events SET summary=summary||'{"revision":999}'::jsonb WHERE id=${result.data.receipt.auditId}`;
  expect((await fixture.request(operationPath(s,uuid),s.actor.client)).status).toBe(409);
});

test('migration052 preserves legacy recognized themes with matching pairs and explicitly unattributed saved defaults',async()=>{
  const schema=`ossie_test_appearance_legacy_${crypto.randomUUID().replaceAll('-','')}`,admin=new SQL(Bun.env.DATABASE_URL!);await admin.unsafe(`CREATE SCHEMA ${schema}`);
  const url=new URL(Bun.env.DATABASE_URL!);url.searchParams.set('options',`-c search_path=${schema},public`);const db=new SQL(url.toString());
  try{const dir=new URL('./migrations/',import.meta.url);
    for(const name of (await readdir(dir)).filter(name=>/^\d+.*\.sql$/.test(name)&&name<'052').sort())await db.unsafe(await Bun.file(new URL(name,dir)).text());
    const org=(await db`INSERT INTO organizations(name,slug,internal_theme,publication_theme,created_at) VALUES('Legacy','legacy','confetti','atelier','2020-01-02T00:00:00Z') RETURNING id::text`)[0];
    await db.unsafe(await Bun.file(new URL('052-organization-appearance.sql',dir)).text());
    expect((await db`SELECT internal_theme,publication_theme,internal_font_pair,publication_font_pair,appearance_revision::float8 AS revision,
      internal_appearance_saved_at,publication_appearance_saved_at,internal_appearance_actor_id,publication_appearance_actor_id FROM organizations WHERE id=${org.id}`)[0]).toEqual({
      internal_theme:'confetti',publication_theme:'atelier',internal_font_pair:'confetti',publication_font_pair:'atelier',revision:1,
      internal_appearance_saved_at:new Date('2020-01-02T00:00:00Z'),publication_appearance_saved_at:new Date('2020-01-02T00:00:00Z'),internal_appearance_actor_id:null,publication_appearance_actor_id:null});
  }finally{await db.close();await admin.unsafe(`DROP SCHEMA ${schema} CASCADE`);expect((await admin`SELECT nspname FROM pg_namespace WHERE nspname=${schema}`).length).toBe(0);await admin.close();}
});


test('appearance saves leave actual Document, immutable Publication/Link, media claims and original bytes unchanged',async()=>{
  const s=await setup('appearance-source'),project=(await fixture.request(`/api/organizations/${s.organizationId}/projects`,s.actor.client,{name:'Source Project',slug:'source-project'})).data.project;
  const assetId=createId(),key=newStorageKey(),thumb=newStorageKey(),bytes=await sharp({create:{width:9,height:7,channels:4,background:'#ab79ed'}}).png().toBuffer();
  await writeMediaFile(storage,key,bytes);await writeMediaFile(storage,thumb,await sharp(bytes).webp().toBuffer());
  await fixture.db`INSERT INTO media_assets(id,project_id,creator_id,filename,title,mime_type,width,height,byte_size,sha256,original_key,thumbnail_key)
    VALUES(${assetId},${project.id},${s.actor.userId},'original.png','Original','image/png',9,7,${bytes.length},${createHash('sha256').update(bytes).digest('hex')},${key},${thumb})`;
  const seed=buildCaptureDraft('document','Appearance source','',[{assetId,width:9,height:7,instruction:'Source step',altText:'Purple square',sourceUrl:null,click:{x:.5,y:.5}}]);
  const created=await fixture.db.begin(tx=>createContent(tx,s.auth,{id:project.id,organizationId:s.organizationId},seed,'capture',[assetId])),id=created.content.id as string;
  const pub=await fixture.request(`/api/contents/${id}/publication-operations/${crypto.randomUUID()}`,s.actor.client,{generation:1,revision:1,draftDigest:digest(JSON.stringify(seed.canonical))});expect(pub.status).toBe(200);
  const linked=await fixture.request(`/api/contents/${id}/link-operations/${crypto.randomUUID()}`,s.actor.client,{publicationId:pub.data.operation.publication.id,name:'Stable source',slug:'stable-source',expiresAt:null});expect(linked.status).toBe(200);
  const snapshot=async()=>({
    content:await fixture.db`SELECT row_to_json(c) AS row FROM contents c WHERE project_id=${project.id} ORDER BY id`,
    draft:await fixture.db`SELECT row_to_json(d) AS row FROM content_drafts d WHERE project_id=${project.id} ORDER BY content_id`,
    history:await fixture.db`SELECT row_to_json(h) AS row FROM content_history h WHERE project_id=${project.id} ORDER BY id`,
    publication:await fixture.db`SELECT row_to_json(p) AS row FROM document_publications p WHERE project_id=${project.id} ORDER BY id`,
    links:await fixture.db`SELECT row_to_json(l) AS row FROM document_links l WHERE project_id=${project.id} ORDER BY id`,
    media:await fixture.db`SELECT row_to_json(m) AS row FROM media_assets m WHERE project_id=${project.id} ORDER BY id`,
    refs:await fixture.db`SELECT row_to_json(r) AS row FROM media_references r WHERE project_id=${project.id} ORDER BY asset_id,reference_kind,reference_id`,
    audit:await fixture.db`SELECT row_to_json(a) AS row FROM audit_events a WHERE project_id=${project.id} ORDER BY id`,
    visits:await fixture.db`SELECT row_to_json(v) AS row FROM document_link_visits v WHERE project_id=${project.id} ORDER BY id`});
  const before=await snapshot(),original=await readMediaFile(storage,key);
  const result=await save(s,proposal(s,{preset:'citrus-field',fontPair:'midnight-signal'},{preset:'confetti',fontPair:'quiet-current'}));expect(result.status).toBe(200);
  expect(result.data.receipt.internal.savedAt).toBe(result.data.receipt.publication.savedAt);expect(await snapshot()).toEqual(before);
  expect(await readMediaFile(storage,key)).toEqual(original);
});

test('appearance save session expiry during Organization lock wait denies commit atomically',async()=>{
  const s=await setup('appearance-session');let acquired!:()=>void,release!:()=>void,pid=0;
  const held=new Promise<void>(resolve=>{acquired=resolve}),resume=new Promise<void>(resolve=>{release=resolve});
  const blocker=fixture.db.begin(async tx=>{pid=(await tx`SELECT pg_backend_pid() AS pid`)[0].pid;
    await tx`SELECT id FROM organizations WHERE id=${s.organizationId} FOR UPDATE`;acquired();await resume;});await held;
  try{await fixture.db`UPDATE sessions SET expires_at=clock_timestamp()+interval '2 seconds' WHERE id=${s.auth.id}`;
    const pending=save(s,proposal(s,{preset:'atelier',fontPair:'atelier'}));let waiting=false;
    for(let attempt=0;attempt<40;attempt++){if((await fixture.db`SELECT count(*)::int AS count FROM pg_stat_activity WHERE ${pid}=ANY(pg_blocking_pids(pid))`)[0].count){waiting=true;break;}await Bun.sleep(25);}
    expect(waiting).toBe(true);await Bun.sleep(2100);release();await blocker;expect((await pending).status).toBe(401);
    expect((await fixture.db`SELECT appearance_revision::float8 AS revision FROM organizations WHERE id=${s.organizationId}`)[0].revision).toBe(1);
    expect((await fixture.db`SELECT count(*)::int AS count FROM organization_appearance_operations WHERE organization_id=${s.organizationId}`)[0].count).toBe(0);
  }finally{release();await blocker;}
});

test('appearance save cancellation during real Organization lock wait rolls back and permits retry',async()=>{
  const s=await setup('appearance-abort'),controller=new AbortController(),uuid=crypto.randomUUID();let acquired!:()=>void,release!:()=>void,pid=0;
  const held=new Promise<void>(resolve=>{acquired=resolve}),resume=new Promise<void>(resolve=>{release=resolve});
  const blocker=fixture.db.begin(async tx=>{pid=(await tx`SELECT pg_backend_pid() AS pid`)[0].pid;
    await tx`SELECT id FROM organizations WHERE id=${s.organizationId} FOR UPDATE`;acquired();await resume;});await held;
  try{const body=proposal(s,{preset:'atelier',fontPair:'confetti'}),request=new Request(`${fixture.origin}${operationPath(s,uuid)}`,{method:'POST',signal:controller.signal,
      headers:{origin:fixture.origin,'content-type':'application/json'},body:JSON.stringify(body)});
    const pending=organizationAppearanceRoutes(fixture.db,request,s.auth,fixture.origin);let waiting=false;
    for(let attempt=0;attempt<40;attempt++){if((await fixture.db`SELECT count(*)::int AS count FROM pg_stat_activity WHERE ${pid}=ANY(pg_blocking_pids(pid))`)[0].count){waiting=true;break;}await Bun.sleep(25);}
    expect(waiting).toBe(true);controller.abort();release();await blocker;expect((await pending)?.status).toBe(408);
    expect((await fixture.db`SELECT count(*)::int AS count FROM organization_appearance_operations WHERE organization_id=${s.organizationId}`)[0].count).toBe(0);
    expect((await save(s,body,uuid)).status).toBe(200);
  }finally{release();await blocker;}
});


test('late session expiry after appearance/Audit/receipt persistence rolls back the complete transaction',async()=>{
  const s=await setup('appearance-late-session'),body=proposal(s,{preset:'confetti',fontPair:'atelier'}),uuid=crypto.randomUUID();
  const before=(await fixture.request(`/api/organizations/${s.organizationId}/appearance`,s.actor.client)).data;
  await fixture.db.unsafe(`CREATE FUNCTION expire_appearance_session() RETURNS trigger LANGUAGE plpgsql AS $$
    BEGIN UPDATE sessions SET expires_at=clock_timestamp()-interval '1 second' WHERE id='${s.auth.id}'::ulid; RETURN NEW; END $$;
    CREATE TRIGGER expire_appearance_session BEFORE INSERT ON organization_appearance_operations FOR EACH ROW EXECUTE FUNCTION expire_appearance_session()`);
  try{expect((await save(s,body,uuid)).status).toBe(401);
    expect((await fixture.request(`/api/organizations/${s.organizationId}/appearance`,s.actor.client)).data).toEqual(before);
    expect((await fixture.db`SELECT count(*)::int AS count FROM organization_appearance_operations WHERE organization_id=${s.organizationId}`)[0].count).toBe(0);
    expect((await fixture.db`SELECT count(*)::int AS count FROM audit_events WHERE organization_id=${s.organizationId} AND operation='organization.appearance.changed'`)[0].count).toBe(0);
  }finally{await fixture.db.unsafe('DROP TRIGGER expire_appearance_session ON organization_appearance_operations; DROP FUNCTION expire_appearance_session()');}
  expect((await save(s,body,uuid)).status).toBe(200);
});

test('real extension bearer/cookie credentials cannot read or save portal appearance',async()=>{
  const s=await setup('appearance-extension'),instanceId=(await fixture.request('/.well-known/ossie')).data.instance.id;
  const proof=()=>randomBytes(32).toString('base64url');
  const code=proof(),verifier=proof(),credential=proof();
  expect((await fixture.request('/api/extension/authorizations',s.actor.client,{operationId:crypto.randomUUID(),instanceId,code,
    codeChallenge:createHash('sha256').update(verifier).digest('base64url'),credentialDigest:digest(credential)})).status).toBe(201);
  const exchange=await fetch(`${fixture.origin}/api/extension/session/exchange`,{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({instanceId,code,codeVerifier:verifier,credential})});expect(exchange.status).toBe(201);
  for(const path of [`/api/organizations/${s.organizationId}/appearance`,operationPath(s,crypto.randomUUID())]){
    expect((await fixture.request(path,{cookie:''},undefined,{authorization:`Bearer ${credential}`})).status).toBe(401);
    expect((await fixture.request(path,{cookie:`ossie_session=${credential}`})).status).toBe(401);}
  expect((await save(s,proposal(s),crypto.randomUUID(),{cookie:`ossie_session=${credential}`})).status).toBe(401);
});


test('one-scope save retains unchanged PostgreSQL savedAt microseconds exactly',async()=>{
  const s=await setup('appearance-microseconds');
  await fixture.db`UPDATE organizations SET publication_appearance_saved_at='2020-01-02T00:00:00.123456Z' WHERE id=${s.organizationId}`;
  const before=(await fixture.db`SELECT publication_appearance_saved_at::text AS at,publication_appearance_actor_id::text AS actor,publication_appearance_actor_name AS name FROM organizations WHERE id=${s.organizationId}`)[0];
  expect((await save(s,proposal(s,{preset:'confetti',fontPair:'confetti'}))).status).toBe(200);
  expect((await fixture.db`SELECT publication_appearance_saved_at::text AS at,publication_appearance_actor_id::text AS actor,publication_appearance_actor_name AS name FROM organizations WHERE id=${s.organizationId}`)[0]).toEqual(before);
});
