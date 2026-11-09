import { afterAll, beforeAll, expect, test } from 'bun:test';
import { createHash, randomBytes } from 'node:crypto';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import * as Y from 'yjs';
import sharp from 'sharp';
import { buildBlankDraft, buildCaptureDraft, createDocumentHeader, createId, decodeDraft, type DocumentDraft } from '@ossie/shared';
import type { Session } from './core';
import { createContent } from './content-store';
import { commitCollaborationUpdate } from './collaboration-store';
import { documentAnalyticsSummaryRoutes } from './project-document-analytics-routes';
import { createHttpFixture } from './http-test-fixture';
import { newStorageKey, writeMediaFile, readMediaFile } from './media-storage';

const storage = { storageRoot: '', maxFileBytes: 1024 * 1024 }, fixture = createHttpFixture(storage);
const hash = (input: string | Uint8Array) => createHash('sha256').update(input).digest('hex');
const nonce = () => randomBytes(32).toString('hex');
const day = () => new Date().toISOString().slice(0, 10);
beforeAll(async () => { storage.storageRoot = await mkdtemp(join(tmpdir(), 'ossie-project-analytics-078-')); await fixture.setup(); });
afterAll(async () => { await fixture.teardown(); if (storage.storageRoot) await rm(storage.storageRoot, { recursive: true, force: true }); });
async function setup(label: string, expiresAt: string | null = null) {
  const actor = await fixture.signup(label), organizationId = await fixture.organization(actor.client, label);
  const project = await fixture.request(`/api/organizations/${organizationId}/projects`, actor.client, { name: label, slug: label });
  expect(project.status).toBe(201); const projectId = project.data.project.id as string;
  const auth = (await fixture.db`SELECT s.id::text,user_id::text,u.name,u.email,active_organization_id::text FROM sessions s
    JOIN users u ON u.id=s.user_id WHERE user_id=${actor.userId} AND kind='portal'`)[0] as Session;
  const assetId = createId(), key = newStorageKey(), thumbnail = newStorageKey();
  const bytes = await sharp({ create: { width: 9, height: 7, channels: 4, background: { r: 53, g: 86, b: 190, alpha: 1 } } }).png().toBuffer();
  await writeMediaFile(storage, key, bytes); await writeMediaFile(storage, thumbnail, await sharp(bytes).webp().toBuffer());
  await fixture.db`INSERT INTO media_assets(id,project_id,creator_id,filename,title,mime_type,width,height,byte_size,sha256,original_key,thumbnail_key)
    VALUES(${assetId},${projectId},${actor.userId},'private.png','Private image label','image/png',9,7,${bytes.length},${hash(bytes)},${key},${thumbnail})`;
  const seed = buildCaptureDraft('document', 'Measured instructions', '', [1, 2].map(number => ({ assetId, width: 9, height: 7,
    instruction: `Instruction ${number}`, altText: 'A blue square', sourceUrl: null, click: { x: .2, y: .4 } })));
  const doc = new Y.Doc(), headerId = createId();
  try { Y.applyUpdate(doc, seed.state); const draft = decodeDraft(seed.state) as DocumentDraft;
    createDocumentHeader(doc, headerId, 'Read this first', { sectionId: draft.sections[0]!.id, previousBlockId: null, nextBlockId: draft.sections[0]!.blocks[0]!.id }, {});
    seed.state = Y.encodeStateAsUpdate(doc); seed.canonical = decodeDraft(seed.state);
  } finally { doc.destroy(); }
  const created = await fixture.db.begin(tx => createContent(tx, auth, { id: projectId, organizationId }, seed, 'capture', [assetId]));
  const id = created.content.id as string;
  const published = await fixture.request(`/api/contents/${id}/publication-operations/${crypto.randomUUID()}`, actor.client,
    { generation: 1, revision: 1, draftDigest: hash(JSON.stringify(seed.canonical)) });
  expect(published.status).toBe(200); const publicationId = published.data.operation.publication.id as string;
  const linked = await fixture.request(`/api/contents/${id}/link-operations/${crypto.randomUUID()}`, actor.client,
    { publicationId, name: 'Reporting label', slug: 'reader', expiresAt });
  expect(linked.status).toBe(200); const linkId = linked.data.operation.link.id as string;
  const steps = (seed.canonical as DocumentDraft).sections.flatMap(section => section.blocks).filter(block => block.type === 'step');
  return { actor, auth, organizationId, projectId, id, publicationId, linkId, headerId, steps, seed, bytes, key,
    public: `/api/public/documents/${label}/${label}/reader`, private: `/api/contents/${id}/links/${linkId}/analytics` };
}
type Setup = Awaited<ReturnType<typeof setup>>;
function ingest(s: Setup, body: object, extra: Record<string, string> = {}) {
  return fetch(`${fixture.origin}${s.public}/analytics`, { method: 'POST', headers: { 'content-type': 'application/json', origin: fixture.origin,
    'sec-fetch-site': 'same-origin', 'sec-fetch-mode': 'cors', 'sec-fetch-dest': 'empty', 'user-agent': 'Ossie browser test', ...extra }, body: JSON.stringify(body) });
}
function metrics(s: Setup, client = s.actor.client, from = day(), to = day()) { return fixture.request(`${s.private}?from=${from}&to=${to}`, client); }
async function member(s: Setup, label: string) {
  const actor = await fixture.signup(label);
  await fixture.db`INSERT INTO organization_memberships(organization_id,user_id,role) VALUES(${s.organizationId},${actor.userId},'member')`;
  expect((await fixture.request(`/api/projects/${s.projectId}/members`, s.actor.client, { userId: actor.userId })).status).toBe(200); return actor;
}


function overview(s: Setup, client = s.actor.client, status = 'all', page = 1, from = day(), to = day()) {
  return fixture.request(`/api/projects/${s.projectId}/document-analytics?from=${from}&to=${to}&status=${status}&page=${page}`, client);
}
function summary(s: Setup, client=s.actor.client,status='all',page=1,from=day(),to=day()) {
  return fixture.request(`/api/contents/${s.id}/analytics?from=${from}&to=${to}&status=${status}&page=${page}`,client);
}
async function anotherDocument(s: Setup) {
  const assets = await fixture.db`SELECT id::text FROM media_assets WHERE project_id=${s.projectId}`;
  const created = await fixture.db.begin(tx => createContent(tx, s.auth, {id:s.projectId,organizationId:s.organizationId}, s.seed, 'capture', assets.map((row: {id:string}) => row.id)));
  const id = created.content.id as string;
  const pub = await fixture.request(`/api/contents/${id}/publication-operations/${crypto.randomUUID()}`,s.actor.client,
    {generation:1,revision:1,draftDigest:hash(JSON.stringify(s.seed.canonical))}); expect(pub.status).toBe(200);
  return {...s,id,publicationId:pub.data.operation.publication.id as string};
}
async function link(s: Setup, slug: string, expiresAt: string | null = null) {
  const created=await fixture.request(`/api/contents/${s.id}/link-operations/${crypto.randomUUID()}`,s.actor.client,
    {publicationId:s.publicationId,name:slug,slug,expiresAt}); expect(created.status).toBe(200);
  return {...s,linkId:created.data.operation.link.id as string,public:s.public.replace('/reader',`/${slug}`)};
}
test('Project overview counts independent Links with weighted completions, zero Links and read-only source', async () => {
  const s = await setup('project-analytics-counts'), key = nonce();
  const other = await link(await anotherDocument(s), 'second');
  const doc=new Y.Doc(); let state!:Uint8Array;
  try { Y.applyUpdate(doc,s.seed.state); const vector=Y.encodeStateVector(doc),summary=doc.getMap('draft').get('summary') as Y.Text;
    summary.insert(0,'Second immutable snapshot');
    await commitCollaborationUpdate(fixture.db,s.auth,s.id,1,Y.encodeStateAsUpdate(doc,vector),1);state=Y.encodeStateAsUpdate(doc);
  }finally{doc.destroy();}
  const next=await fixture.request(`/api/contents/${s.id}/publication-operations/${crypto.randomUUID()}`,s.actor.client,
    {generation:1,revision:2,draftDigest:hash(JSON.stringify(decodeDraft(state)))});expect(next.status).toBe(200);
  const zero=await link({...s,publicationId:next.data.operation.publication.id},'zero');
  await fixture.db`UPDATE contents SET title='Current renamed Document' WHERE id=${other.id}`;
  const originalHash=hash(await readMediaFile(storage,s.key));
  const before = { drafts: await fixture.db`SELECT encoded_state,generation,revision FROM content_drafts WHERE project_id=${s.projectId}`,
    history:await fixture.db`SELECT id::text,encoded_state FROM content_history WHERE project_id=${s.projectId} ORDER BY id`,
    publications:await fixture.db`SELECT id::text,canonical_text,draft_digest FROM document_publications WHERE project_id=${s.projectId} ORDER BY id`,
    media:await fixture.db`SELECT id::text,sha256,original_key FROM media_assets WHERE project_id=${s.projectId} ORDER BY id`,
    refs:await fixture.db`SELECT asset_id::text,reference_kind,reference_id::text FROM media_references WHERE project_id=${s.projectId} ORDER BY asset_id,reference_kind,reference_id`,
    audits: (await fixture.db`SELECT count(*)::int AS count FROM audit_events WHERE project_id=${s.projectId}`)[0].count };
  expect((await ingest(s, {kind:'view',visitKey:key})).status).toBe(204);
  expect((await ingest(s, {kind:'reached',visitKey:key,stepId:s.steps[1]!.id})).status).toBe(204);
  for (const step of [s.steps[0]!, s.steps[0]!]) { const visitKey=nonce();
    expect((await ingest(s,{kind:'view',visitKey})).status).toBe(204);
    expect((await ingest(s,{kind:'reached',visitKey,stepId:step.id})).status).toBe(204); }
  const otherVisit=nonce();expect((await ingest(other,{kind:'view',visitKey:otherVisit})).status).toBe(204);
  expect((await ingest(other,{kind:'reached',visitKey:otherVisit,stepId:other.steps[1]!.id})).status).toBe(204);
  const result = await overview(s); expect(result.status).toBe(200);
  expect(result.data).toMatchObject({projectId:s.projectId,totalLinks:3,activeLinks:3,linkedDocuments:2,views:4,started:4,completed:2,
    completionRate:.5,previousViews:0,page:1,pageSize:25,dailyViews:[{date:day(),views:4}]});
  expect(result.data.links.find((row: {link:{id:string}}) => row.link.id===s.linkId)).toMatchObject({link:{id:s.linkId,contentId:s.id,publicationId:s.publicationId},documentTitle:'Measured instructions',views:3,started:3,completed:1,completionRate:1/3});
  expect(result.data.links.find((row: {link:{id:string}})=>row.link.id===other.linkId)).toMatchObject({documentTitle:'Current renamed Document',views:1,started:1,completed:1,completionRate:1});
  expect(result.data.links.find((row: {link:{id:string}})=>row.link.id===zero.linkId)).toMatchObject({views:0,started:0,completed:0,completionRate:null});
  expect(result.data.links.find((row:{link:{id:string}})=>row.link.id===zero.linkId).link.publicationId).toBe(next.data.operation.publication.id);
  expect(new Set(result.data.links.map((row:{link:{publicationId:string}})=>row.link.publicationId)).size).toBe(3);
  expect(result.data.asOf).toMatch(/^\d{4}-/); expect(result.data.links[0].publishedAt).toMatch(/^\d{4}-/);
  const selected=await summary(s),otherSelected=await summary(other);expect(selected.status).toBe(200);expect(otherSelected.status).toBe(200);
  expect(selected.data).toMatchObject({content:{id:s.id,projectId:s.projectId,kind:'document',title:'Measured instructions'},
    totalLinks:2,activeLinks:2,linkedDocuments:1,views:3,started:3,completed:1,completionRate:1/3,dailyViews:[{date:day(),views:3}]});
  expect(otherSelected.data).toMatchObject({content:{id:other.id,projectId:s.projectId,kind:'document',title:'Current renamed Document'},
    totalLinks:1,linkedDocuments:1,views:1,started:1,completed:1,completionRate:1,dailyViews:[{date:day(),views:1}]});
  expect(selected.data.links.every((row:{link:{contentId:string}})=>row.link.contentId===s.id)).toBe(true);
  expect(otherSelected.data.links[0].link.id).toBe(other.linkId);
  expect(hash(await readMediaFile(storage,s.key))).toBe(originalHash);
  expect(await fixture.db`SELECT encoded_state,generation,revision FROM content_drafts WHERE project_id=${s.projectId}`).toEqual(before.drafts);
  expect(await fixture.db`SELECT id::text,encoded_state FROM content_history WHERE project_id=${s.projectId} ORDER BY id`).toEqual(before.history);
  expect(await fixture.db`SELECT id::text,canonical_text,draft_digest FROM document_publications WHERE project_id=${s.projectId} ORDER BY id`).toEqual(before.publications);
  expect(await fixture.db`SELECT id::text,sha256,original_key FROM media_assets WHERE project_id=${s.projectId} ORDER BY id`).toEqual(before.media);
  expect(await fixture.db`SELECT asset_id::text,reference_kind,reference_id::text FROM media_references WHERE project_id=${s.projectId} ORDER BY asset_id,reference_kind,reference_id`).toEqual(before.refs);
  expect((await fixture.db`SELECT count(*)::int AS count FROM audit_events WHERE project_id=${s.projectId}`)[0].count).toBe(before.audits);
});


test('Project status and UTC cohorts are current, historical, zero-filled and independent of pagination', async () => {
  const s=await setup('project-analytics-status'), revoked=await link(s,'revoked',new Date(Date.now()+1100).toISOString()), expired=await link(s,'expired',new Date(Date.now()+1100).toISOString());
  const key=nonce(); expect((await ingest(revoked,{kind:'view',visitKey:key})).status).toBe(204);
  expect((await ingest(revoked,{kind:'reached',visitKey:key,stepId:s.steps[1]!.id})).status).toBe(204);
  await fixture.db`UPDATE document_link_visits SET opened_at=opened_at-interval '1 day',expires_at=expires_at-interval '1 day' WHERE link_id=${revoked.linkId}`;
  expect((await fixture.request(`/api/contents/${s.id}/link-revoke-operations/${crypto.randomUUID()}`,s.actor.client,{linkId:revoked.linkId,revision:1})).status).toBe(200);
  await Bun.sleep(1150);
  const all=await overview(s); expect(all.data).toMatchObject({totalLinks:3,activeLinks:1,linkedDocuments:1,views:0,previousViews:1,dailyViews:[{date:day(),views:0}]});
  for(const [status,id,activeLinks] of [['active',s.linkId,1],['revoked',revoked.linkId,0],['expired',expired.linkId,0]] as const) {
    const result=await overview(s,s.actor.client,status); expect(result.status).toBe(200);
    expect(result.data).toMatchObject({totalLinks:1,activeLinks,linkedDocuments:1}); expect(result.data.links[0].link.id).toBe(id);
    const selected=await summary(s,s.actor.client,status);expect(selected.status).toBe(200);
    expect(selected.data).toMatchObject({content:{id:s.id},totalLinks:1,activeLinks,linkedDocuments:1});expect(selected.data.links[0].link.id).toBe(id); }
  const yesterday=new Date(Date.now()-86400000).toISOString().slice(0,10), historical=await overview(s,s.actor.client,'revoked',1,yesterday,yesterday);
  expect(historical.data).toMatchObject({views:1,started:1,completed:1,completionRate:1});
  expect((await summary(s,s.actor.client,'revoked',1,yesterday,yesterday)).data).toMatchObject({views:1,started:1,completed:1,completionRate:1});
  for(const boundary of ['1970-01-01','9999-12-31']) expect((await overview(s,s.actor.client,'all',1,boundary,boundary)).status).toBe(200);
  const high=await overview(s,s.actor.client,'all',1000000); expect(high.status).toBe(200); expect(high.data).toMatchObject({totalLinks:3,activeLinks:1,linkedDocuments:1,previousViews:1,links:[]});
  for(const suffix of ['&x=1','&page=2','&status=active']) expect((await fixture.request(`/api/projects/${s.projectId}/document-analytics?from=${day()}&to=${day()}&status=all&page=1${suffix}`,s.actor.client)).status).toBe(422);
  for(const page of ['0','01','1000001','1.5']) expect((await fixture.request(`/api/projects/${s.projectId}/document-analytics?from=${day()}&to=${day()}&status=all&page=${page}`,s.actor.client)).status).toBe(422);
});

test('Project overview paginates stable newest Links while totals count every zero-view Link', async()=>{
  const s=await setup('project-analytics-pages');
  for(let index=0;index<26;index++) await link(s,`link-${index}`);
  const first=await overview(s),repeat=await overview(s),second=await overview(s,s.actor.client,'all',2);
  expect(first.status).toBe(200); expect(second.status).toBe(200);
  expect(first.data).toMatchObject({totalLinks:27,activeLinks:27,linkedDocuments:1,views:0,started:0,completed:0,completionRate:null});
  expect(first.data.links.length).toBe(25); expect(second.data.links.length).toBe(2);
  const larger=await fixture.request(`/api/projects/${s.projectId}/document-analytics?from=${day()}&to=${day()}&status=all&page=1&pageSize=50`,s.actor.client);
  expect(larger.status).toBe(200);expect(larger.data.pageSize).toBe(50);expect(larger.data.links).toHaveLength(27);

  const ids=(response:typeof first)=>response.data.links.map((row:{link:{id:string}})=>row.link.id);
  expect(ids(first)).toEqual(ids(repeat)); expect(new Set([...ids(first),...ids(second)]).size).toBe(27);
  expect(second.data.totalLinks).toBe(27); expect(second.data.views).toBe(0);
  const selected=await summary(s,s.actor.client,'all',2);expect(selected.status).toBe(200);
  expect(selected.data).toMatchObject({content:{id:s.id},totalLinks:27,linkedDocuments:1,views:0});expect(ids(selected)).toEqual(ids(second));
  expect((await summary(s,s.actor.client,'all',1000000)).data).toMatchObject({totalLinks:27,links:[]});
});

test('Project analytics uses current Member authority, excludes deleted Documents and rejects corrupt visible Link Audits',async()=>{
  const s=await setup('project-analytics-private'), reader=await member(s,'project-reader'), outsider=await fixture.signup('project-outsider');
  expect((await ingest(s,{kind:'view',visitKey:nonce()})).status).toBe(204);
  expect((await summary(s,reader.client)).status).toBe(200);expect((await summary(s,outsider.client)).status).toBe(404);
  expect((await overview(s,reader.client)).status).toBe(200); expect((await overview(s,{cookie:''})).status).toBe(401);
  expect((await overview(s,outsider.client)).status).toBe(404);
  await fixture.db`UPDATE contents SET deleted_at=clock_timestamp() WHERE id=${s.id}`;
  expect((await summary(s,reader.client)).status).toBe(404);
  expect((await overview(s,reader.client)).data).toMatchObject({totalLinks:0,activeLinks:0,linkedDocuments:0,views:0,links:[]});
  expect((await fixture.db`SELECT count(*)::int AS count FROM document_link_visits WHERE content_id=${s.id}`)[0].count).toBe(1);
  await fixture.db`UPDATE contents SET deleted_at=NULL WHERE id=${s.id}`;
  expect((await overview(s,reader.client)).data.views).toBe(1);expect((await summary(s,reader.client)).data.views).toBe(1);
  await fixture.db`DELETE FROM project_memberships WHERE project_id=${s.projectId} AND user_id=${reader.userId}`;
  expect((await overview(s,reader.client)).status).toBe(404);expect((await summary(s,reader.client)).status).toBe(404);
  await fixture.db`UPDATE audit_events SET summary=summary||'{"name":"corrupted"}'::jsonb WHERE id=(SELECT create_audit_id FROM document_links WHERE id=${s.linkId})`;
  const failed=await overview(s); expect(failed.status).toBe(409); expect(failed.data).toEqual({error:'This Link operation changed. Check its exact outcome.'});
});

test('Project analytics rejects a session that expires during a real Project authority lock wait',async()=>{
  const s=await setup('project-analytics-session'); let acquired!:()=>void,release!:()=>void,pid=0;
  const held=new Promise<void>(resolve=>{acquired=resolve}),resume=new Promise<void>(resolve=>{release=resolve});
  const blocker=fixture.db.begin(async tx=>{pid=(await tx`SELECT pg_backend_pid() AS pid`)[0].pid;
    await tx`SELECT id FROM projects WHERE id=${s.projectId} FOR UPDATE`;acquired();await resume;}); await held;
  try { await fixture.db`UPDATE sessions SET expires_at=clock_timestamp()+interval '2 seconds' WHERE id=${s.auth.id}`;
    const pending=overview(s);let waiting=false;
    for(let attempt=0;attempt<40;attempt++){if((await fixture.db`SELECT count(*)::int AS count FROM pg_stat_activity WHERE ${pid}=ANY(pg_blocking_pids(pid))`)[0].count){waiting=true;break;} await Bun.sleep(25);}
    expect(waiting).toBe(true);await Bun.sleep(2100);release();await blocker;expect((await pending).status).toBe(401);
  } finally{release();await blocker;}
});


test('real extension credentials and wrong HTTP methods cannot access Project analytics',async()=>{
  const s=await setup('project-analytics-extension'),instanceId=(await fixture.request('/.well-known/ossie')).data.instance.id;
  const code=randomBytes(32).toString('base64url'),verifier=randomBytes(32).toString('base64url'),credential=randomBytes(32).toString('base64url');
  expect((await fixture.request('/api/extension/authorizations',s.actor.client,{operationId:crypto.randomUUID(),instanceId,code,
    codeChallenge:createHash('sha256').update(verifier).digest('base64url'),credentialDigest:hash(credential)})).status).toBe(201);
  const exchanged=await fetch(`${fixture.origin}/api/extension/session/exchange`,{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({instanceId,code,codeVerifier:verifier,credential})});
  expect(exchanged.status).toBe(201);
  const path=`/api/projects/${s.projectId}/document-analytics?from=${day()}&to=${day()}&status=all&page=1`;
  expect((await fixture.request(path,{cookie:''},undefined,{authorization:`Bearer ${credential}`})).status).toBe(401);
  expect((await fixture.request(path,{cookie:`ossie_session=${credential}`})).status).toBe(401);
  expect((await fixture.request(path,s.actor.client,{})).status).toBe(405);
  const selected=`/api/contents/${s.id}/analytics?from=${day()}&to=${day()}&status=all&page=1`;
  expect((await fixture.request(selected,{cookie:''},undefined,{authorization:`Bearer ${credential}`})).status).toBe(401);
  expect((await fixture.request(selected,{cookie:`ossie_session=${credential}`})).status).toBe(401);
  expect((await fixture.request(selected,s.actor.client,{})).status).toBe(405);
  for(const suffix of ['&x=1','&status=active','&page=2'])expect((await fixture.request(`${selected}${suffix}`,s.actor.client)).status).toBe(422);
});


test('unpublished Document summary keeps its DTO while Demo dispatch returns its fixed-kind zero summary',async()=>{
  const s=await setup('document-summary-empty'), reader=await member(s,'document-summary-reader');
  const blank=await fixture.db.begin(tx=>createContent(tx,s.auth,{id:s.projectId,organizationId:s.organizationId},buildBlankDraft('document','Unpublished title',''),'blank',[]));
  const selected={...s,id:blank.content.id as string};
  const result=await summary(selected,reader.client);expect(result.status).toBe(200);
  expect(result.data).toMatchObject({content:{id:selected.id,projectId:s.projectId,kind:'document',title:'Unpublished title'},
    totalLinks:0,activeLinks:0,linkedDocuments:0,views:0,started:0,completed:0,completionRate:null,previousViews:0,links:[],dailyViews:[{date:day(),views:0}]});
  expect((await fixture.db`SELECT count(*)::int AS count FROM document_publications WHERE content_id=${selected.id}`)[0].count).toBe(0);
  const demo=await fixture.db.begin(tx=>createContent(tx,s.auth,{id:s.projectId,organizationId:s.organizationId},buildBlankDraft('demo','Unpublished Demo',''),'blank',[]));
  const demoSummary=await summary({...s,id:demo.content.id as string},reader.client);expect(demoSummary.status).toBe(200);
  expect(demoSummary.data).toMatchObject({kind:'demo',content:{id:demo.content.id,kind:'demo',title:'Unpublished Demo'},linkedContents:0,views:0,links:[]});
  expect(demoSummary.data.linkedDocuments).toBeUndefined();
  expect((await summary({...s,id:createId()},reader.client)).status).toBe(404);
});

test('Document summary final session check denies expiry during a dependent Content lock wait',async()=>{
  const s=await setup('document-summary-session');let acquired!:()=>void,release!:()=>void,pid=0;
  const held=new Promise<void>(resolve=>{acquired=resolve}),resume=new Promise<void>(resolve=>{release=resolve});
  const blocker=fixture.db.begin(async tx=>{pid=(await tx`SELECT pg_backend_pid() AS pid`)[0].pid;
    await tx`SELECT id FROM contents WHERE id=${s.id} FOR UPDATE`;acquired();await resume;});await held;
  try{await fixture.db`UPDATE sessions SET expires_at=clock_timestamp()+interval '2 seconds' WHERE id=${s.auth.id}`;
    const pending=summary(s);let waiting=false;
    for(let attempt=0;attempt<40;attempt++){if((await fixture.db`SELECT count(*)::int AS count FROM pg_stat_activity WHERE ${pid}=ANY(pg_blocking_pids(pid))`)[0].count){waiting=true;break;}await Bun.sleep(25);}
    expect(waiting).toBe(true);await Bun.sleep(2100);release();await blocker;expect((await pending).status).toBe(401);
  }finally{release();await blocker;}
});


test('Document summary abort during Content lock wait withholds its receipt and permits a fresh retry',async()=>{
  const s=await setup('document-summary-abort'),controller=new AbortController();let acquired!:()=>void,release!:()=>void,pid=0;
  const held=new Promise<void>(resolve=>{acquired=resolve}),resume=new Promise<void>(resolve=>{release=resolve});
  const blocker=fixture.db.begin(async tx=>{pid=(await tx`SELECT pg_backend_pid() AS pid`)[0].pid;
    await tx`SELECT id FROM contents WHERE id=${s.id} FOR UPDATE`;acquired();await resume;});await held;
  try{const request=new Request(`${fixture.origin}/api/contents/${s.id}/analytics?from=${day()}&to=${day()}&status=all&page=1`,{signal:controller.signal});
    const pending=documentAnalyticsSummaryRoutes(fixture.db,request,s.auth);let waiting=false;
    for(let attempt=0;attempt<40;attempt++){if((await fixture.db`SELECT count(*)::int AS count FROM pg_stat_activity WHERE ${pid}=ANY(pg_blocking_pids(pid))`)[0].count){waiting=true;break;}await Bun.sleep(25);}
    expect(waiting).toBe(true);controller.abort();release();await blocker;
    const response=await pending;expect(response?.status).toBe(408);expect(await response?.json()).toEqual({error:'The viewing event was interrupted.'});
    expect((await summary(s)).status).toBe(200);
  }finally{release();await blocker;}
});
