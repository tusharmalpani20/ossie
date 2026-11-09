import { afterAll, beforeAll, expect, test } from 'bun:test';
import { createHash, randomBytes } from 'node:crypto';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import * as Y from 'yjs';
import sharp from 'sharp';
import { buildBlankDraft, buildCaptureDraft, createDocumentHeader, createDemoGuide, createId, decodeDraft, type DemoDraft, type DocumentDraft } from '@ossie/shared';
import type { Session } from './core';
import { createContent } from './content-store';
import { commitCollaborationUpdate } from './collaboration-store';
import { readProjectAnalytics, readDemoAnalyticsSummary } from './project-analytics';
import { ApiError } from './core';
import { createHttpFixture } from './http-test-fixture';
import { newStorageKey, writeMediaFile, readMediaFile } from './media-storage';

const storage = { storageRoot: '', maxFileBytes: 1024 * 1024 }, fixture = createHttpFixture(storage);
const hash = (input: string | Uint8Array) => createHash('sha256').update(input).digest('hex');
const nonce = () => randomBytes(32).toString('hex');
const day = () => new Date().toISOString().slice(0, 10);
beforeAll(async () => { storage.storageRoot = await mkdtemp(join(tmpdir(), 'ossie-neutral-analytics-083-')); await fixture.setup(); });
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

async function addDemo(s:Setup) {
  const assetId=(await fixture.db`SELECT id::text FROM media_assets WHERE project_id=${s.projectId}`)[0].id as string;
  const seed=buildCaptureDraft('demo','Measured Demo','',[1,2].map(number=>({assetId,width:9,height:7,instruction:`Screen ${number}`,altText:'Blue reference',sourceUrl:null,click:{x:.2,y:.4}})));
  const doc=new Y.Doc();try {Y.applyUpdate(doc,seed.state);const first=(seed.canonical as DemoDraft).chapters[0]!.screens[0]!;
    createDemoGuide(doc,createId(),{title:'Finish here',accessibleText:'Finish the Demo',point:{x:.1,y:.1},destination:{type:'finish'}},
      {screenId:first.id,previousGuideId:first.overlays[0]!.id,nextGuideId:null},{});seed.state=Y.encodeStateAsUpdate(doc);seed.canonical=decodeDraft(seed.state);
  }finally {doc.destroy();}
  const created=await fixture.db.begin(tx=>createContent(tx,s.auth,{id:s.projectId,organizationId:s.organizationId},seed,'capture',[assetId]));
  const id=created.content.id as string,pub=await fixture.request(`/api/contents/${id}/publication-operations/${crypto.randomUUID()}`,s.actor.client,{generation:1,revision:1,draftDigest:hash(JSON.stringify(seed.canonical))});expect(pub.status).toBe(200);
  const linked=await fixture.request(`/api/contents/${id}/link-operations/${crypto.randomUUID()}`,s.actor.client,{publicationId:pub.data.operation.publication.id,name:'Demo report',slug:'demo-reader',expiresAt:null});expect(linked.status).toBe(200);
  return {...s,id,seed,publicationId:pub.data.operation.publication.id as string,linkId:linked.data.operation.link.id as string,
    screens:(seed.canonical as DemoDraft).chapters.flatMap(c=>c.screens),public:`/api/public/links/${(await fixture.db`SELECT slug FROM organizations WHERE id=${s.organizationId}`)[0].slug}/${(await fixture.db`SELECT slug FROM projects WHERE id=${s.projectId}`)[0].slug}/demo-reader`};
}
type DemoSetup=Awaited<ReturnType<typeof addDemo>>;
function neutral(s:Setup,kind='all',status='all',page=1,from=day(),to=day(),client=s.actor.client) {return fixture.request(`/api/projects/${s.projectId}/analytics?from=${from}&to=${to}&status=${status}&page=${page}&kind=${kind}`,client);}
async function pin(s:Setup) {return {
  contents:await fixture.db`SELECT * FROM contents WHERE project_id=${s.projectId} ORDER BY id`,
  drafts:await fixture.db`SELECT * FROM content_drafts WHERE project_id=${s.projectId} ORDER BY content_id`,
  history:await fixture.db`SELECT * FROM content_history WHERE project_id=${s.projectId} ORDER BY id`,
  docs:await fixture.db`SELECT * FROM document_publications WHERE project_id=${s.projectId} ORDER BY id`,
  demos:await fixture.db`SELECT * FROM demo_publications WHERE project_id=${s.projectId} ORDER BY id`,
  audit:await fixture.db`SELECT * FROM audit_events WHERE project_id=${s.projectId} ORDER BY id`,
  refs:await fixture.db`SELECT * FROM media_references WHERE project_id=${s.projectId} ORDER BY asset_id,reference_kind,reference_id`,
  project:await fixture.db`SELECT * FROM projects WHERE id=${s.projectId}`,original:hash(await readMediaFile(storage,s.key))};}

test('neutral Project analytics weights Document and explicit Demo Finish while summaries keep exact scope',async()=>{
  const s=await setup('neutral-analytics-mixed'),d=await addDemo(s);
  const native=new Y.Doc();let nextState!:Uint8Array;
  try {Y.applyUpdate(native,d.seed.state);const vector=Y.encodeStateVector(native),summary=native.getMap('draft').get('summary') as Y.Text;
    summary.insert(0,'Second immutable Demo copy');await commitCollaborationUpdate(fixture.db,d.auth,d.id,1,Y.encodeStateAsUpdate(native,vector),1);nextState=Y.encodeStateAsUpdate(native);
  }finally{native.destroy();}
  const next=await fixture.request(`/api/contents/${d.id}/publication-operations/${crypto.randomUUID()}`,s.actor.client,{generation:1,revision:2,draftDigest:hash(JSON.stringify(decodeDraft(nextState)))});expect(next.status).toBe(200);
  const zero=await link({...d,publicationId:next.data.operation.publication.id},'demo-zero');const before=await pin(s);
  for(let index=0;index<3;index++){const visitKey=nonce();expect((await ingest(s,{kind:'view',visitKey})).status).toBe(204);expect((await ingest(s,{kind:'reached',visitKey,stepId:s.steps[index?0:1]!.id})).status).toBe(204);}
  const key=nonce();expect((await ingest(d,{kind:'view',visitKey:key})).status).toBe(204);expect((await ingest(d,{kind:'reached',visitKey:key,screenId:d.screens[0]!.id})).status).toBe(204);
  expect((await ingest(d,{kind:'finish',visitKey:key,screenId:d.screens[0]!.id,guideId:d.screens[0]!.overlays.find(g=>g.type==='guide'&&g.destination.type==='finish')!.id})).status).toBe(204);
  const result=await neutral(s);expect(await pin(s)).toEqual(before);expect(result.status).toBe(200);
  expect(result.data).toMatchObject({kind:'all',totalLinks:3,activeLinks:3,linkedContents:2,views:4,started:4,completed:2,completionRate:.5});
  expect(result.data.links.find((row:{link:{id:string}})=>row.link.id===zero.linkId)).toMatchObject({link:{publicationId:next.data.operation.publication.id},views:0,started:0,completed:0,completionRate:null});
  expect((await summary(d)).data).toMatchObject({kind:'demo',content:{id:d.id,kind:'demo',title:'Measured Demo'},linkedContents:1,views:1,started:1,completed:1,completionRate:1});
  expect((await neutral(s,'document')).data).toMatchObject({kind:'document',totalLinks:1,linkedContents:1,views:3,started:3,completed:1,completionRate:1/3});
  expect((await neutral(s,'demo')).data).toMatchObject({kind:'demo',totalLinks:2,linkedContents:1,views:1,started:1,completed:1,completionRate:1});
  const incomplete=nonce();expect((await ingest(d,{kind:'view',visitKey:incomplete})).status).toBe(204);expect((await ingest(d,{kind:'reached',visitKey:incomplete,screenId:d.screens[1]!.id})).status).toBe(204);
  expect((await summary(d)).data).toMatchObject({views:2,started:2,completed:1,completionRate:.5});
  expect((await summary(s)).data.linkedDocuments).toBe(1);expect((await overview(s)).data.views).toBe(3);expect(await pin(s)).toEqual(before);expect(hash(s.seed.state)).toBe(hash(new Uint8Array(before.drafts.find((row:{content_id:string})=>row.content_id===s.id).encoded_state)));expect(hash(d.seed.state)).toBe(hash(new Uint8Array(before.history.find((row:{content_id:string;revision:number})=>row.content_id===d.id&&row.revision===1).encoded_state)));
},10000);

test('neutral status filters retain revoked history and UTC opening cohorts with previous zero-filled days',async()=>{
 const s=await setup('neutral-analytics-status'),d=await addDemo(s),deadline=new Date(Date.now()+1600).toISOString();
 const revoked=await link(s,'revoked-doc',deadline),expired=await link(d,'expired-demo',deadline),key=nonce();
 expect((await ingest(revoked,{kind:'view',visitKey:key})).status).toBe(204);expect((await ingest(revoked,{kind:'reached',visitKey:key,stepId:s.steps[1]!.id})).status).toBe(204);
 await fixture.db`UPDATE document_link_visits SET opened_at='2026-10-01T23:59:59Z',expires_at='2026-10-02T00:29:59Z' WHERE link_id=${revoked.linkId}`;
 expect((await fixture.request(`/api/contents/${s.id}/link-revoke-operations/${crypto.randomUUID()}`,s.actor.client,{linkId:revoked.linkId,revision:1})).status).toBe(200);await Bun.sleep(1650);
 const before=await pin(s),all=await neutral(s,'all','all',1,'2026-10-02','2026-10-03');
 expect(all.status).toBe(200);expect(all.data).toMatchObject({totalLinks:4,activeLinks:2,linkedContents:2,views:0,previousViews:1,dailyViews:[{date:'2026-10-02',views:0},{date:'2026-10-03',views:0}]});
 for(const [status,id,kind] of [['revoked',revoked.linkId,'document'],['expired',expired.linkId,'demo']]as const){const result=await neutral(s,'all',status);expect(result.data).toMatchObject({totalLinks:1,activeLinks:0,linkedContents:1});expect(result.data.links[0].link).toMatchObject({id,kind});}
 expect((await neutral(s,'document','revoked',1,'2026-10-01','2026-10-01')).data).toMatchObject({views:1,started:1,completed:1,completionRate:1});
 expect((await neutral(s,'demo','revoked')).data.totalLinks).toBe(0);
 expect((await summary(d,d.actor.client,'expired')).data).toMatchObject({kind:'demo',content:{id:d.id},totalLinks:1,activeLinks:0});expect(await pin(s)).toEqual(before);
},10000);

test('mixed pages have stable newest order while full totals and high-page emptiness stay independent',async()=>{
 const s=await setup('neutral-analytics-pages'),d=await addDemo(s);
 for(let index=0;index<26;index++)await link(index%2?d:s,`page-${index}`);
 const before=await pin(s),first=await neutral(s),second=await neutral(s,'all','all',2),high=await neutral(s,'all','all',1000000);
 for(const result of [first,second,high]){expect(result.status).toBe(200);expect(result.data).toMatchObject({totalLinks:28,linkedContents:2,activeLinks:28,views:0,started:0,completed:0,completionRate:null});}
 expect(first.data.links).toHaveLength(25);expect(second.data.links).toHaveLength(3);expect(high.data.links).toHaveLength(0);
 for(const size of [50,100]) {
  const response=await fixture.request(`/api/projects/${s.projectId}/analytics?from=${day()}&to=${day()}&status=all&page=1&kind=all&pageSize=${size}`,s.actor.client);
  expect(response.status).toBe(200);expect(response.data.pageSize).toBe(size);expect(response.data.links).toHaveLength(28);
  const next=await fixture.request(`/api/projects/${s.projectId}/analytics?from=${day()}&to=${day()}&status=all&page=2&kind=all&pageSize=${size}`,s.actor.client);
  expect(next.status).toBe(200);expect(next.data.links).toEqual([]);expect(next.data.totalLinks).toBe(28);
 }

 const rows=[...first.data.links,...second.data.links];expect(new Set(rows.map((r:{link:{id:string}})=>r.link.id)).size).toBe(28);
 const expected=await fixture.db`SELECT id::text FROM(SELECT id,created_at FROM document_links WHERE project_id=${s.projectId} UNION ALL SELECT id,created_at FROM demo_links WHERE project_id=${s.projectId})links ORDER BY created_at DESC,id DESC`;
 expect(rows.map((r:{link:{id:string}})=>r.link.id)).toEqual(expected.map((r:{id:string})=>r.id));
 expect((await neutral(s,'demo')).data.totalLinks).toBe(14);expect((await summary(d)).data.totalLinks).toBe(14);expect(await pin(s)).toEqual(before);
},10000);

test('current Member authority excludes deleted content and corrupt visible Audit fails safely',async()=>{
 const s=await setup('neutral-analytics-access'),d=await addDemo(s),reader=await member(s,'neutral-report-member'),outsider=await fixture.signup('neutral-report-outsider'),key=nonce();
 expect((await ingest(d,{kind:'view',visitKey:key})).status).toBe(204);expect((await neutral(s,'all','all',1,day(),day(),reader.client)).status).toBe(200);expect((await summary(d,reader.client)).data.content.id).toBe(d.id);
 expect((await neutral(s,'all','all',1,day(),day(),outsider.client)).status).toBe(404);
 await fixture.db`UPDATE contents SET deleted_at=clock_timestamp() WHERE id=${d.id}`;expect((await neutral(s)).data).toMatchObject({totalLinks:1,linkedContents:1,views:0});expect((await summary(d,reader.client)).status).toBe(404);
 await fixture.db`UPDATE contents SET deleted_at=NULL WHERE id=${d.id}`;expect((await neutral(s)).data).toMatchObject({totalLinks:2,linkedContents:2,views:1});
 const before=await pin(s),audit=(await fixture.db`SELECT a.id::text,a.summary FROM audit_events a JOIN demo_links l ON l.create_audit_id=a.id WHERE l.id=${d.linkId}`)[0];
 await fixture.db`UPDATE audit_events SET summary=jsonb_set(summary,'{name}','"Corrupt label"') WHERE id=${audit.id}`;const bad=await neutral(s);expect(bad.status).toBe(409);expect(bad.data.views).toBeUndefined();
 await fixture.db`UPDATE audit_events SET summary=${JSON.stringify(audit.summary)}::text::jsonb WHERE id=${audit.id}`;expect((await neutral(s)).status).toBe(200);expect(await pin(s)).toEqual(before);
 await fixture.db`DELETE FROM project_memberships WHERE project_id=${s.projectId} AND user_id=${reader.userId}`;expect((await summary(d,reader.client)).status).toBe(404);
},10000);

test('unpublished Demo summary has exact current metadata and measured zeros; strict query/extension gates remain',async()=>{
 const s=await setup('neutral-analytics-empty'),seed=buildBlankDraft('demo','Unpublished Demo','');
 const created=await fixture.db.begin(tx=>createContent(tx,s.auth,{id:s.projectId,organizationId:s.organizationId},seed,'blank',[]));
 const empty={...s,id:created.content.id as string},before=await pin(s),result=await summary(empty);expect(result.status).toBe(200);expect(result.data).toMatchObject({kind:'demo',content:{id:empty.id,projectId:s.projectId,kind:'demo',title:'Unpublished Demo'},totalLinks:0,activeLinks:0,linkedContents:0,views:0,started:0,completed:0,completionRate:null,links:[]});
 expect((await summary({...s,id:createId()})).status).toBe(404);
 await expect(readDemoAnalyticsSummary(fixture.db,s.auth,s.id,{from:day(),to:day(),status:'all',page:1},new AbortController().signal)).rejects.toMatchObject({status:404});
 const base=`/api/projects/${s.projectId}/analytics`,query=`from=${day()}&to=${day()}&status=all&page=1&kind=all`;
 for(const q of [query+'&extra=1',query+'&kind=demo',query.replace('kind=all','kind=other'),query.replace('page=1','page=0'),query.replace('page=1','page=1000001'),query.replace(`from=${day()}`,'from=2026-02-30')])expect((await fixture.request(`${base}?${q}`,s.actor.client)).status).toBe(422);
 expect((await fixture.request(`${base}?${query}`,s.actor.client,{})).status).toBe(405);expect((await fixture.request(`${base}?${query}`)).status).toBe(401);
 for(const date of ['1970-01-01','9999-12-31'])expect((await neutral(s,'all','all',1,date,date)).data.dailyViews).toEqual([{date,views:0}]);
 const authorization=(await fixture.db`INSERT INTO extension_authorizations(actor_id,operation_id,instance_id,origin,code_digest,code_challenge,credential_digest) SELECT ${s.actor.userId},${crypto.randomUUID()},id,${fixture.origin},${'a'.repeat(64)},${'A'.repeat(43)},${'b'.repeat(64)} FROM deployment_identity RETURNING id::text`)[0].id;
 await fixture.db`UPDATE sessions SET kind='extension',extension_authorization_id=${authorization} WHERE id=${s.auth.id}`;expect((await neutral(s)).status).toBe(401);expect((await summary(empty)).status).toBe(401);
 await fixture.db`UPDATE sessions SET kind='portal',extension_authorization_id=NULL WHERE id=${s.auth.id}`;expect(await pin(s)).toEqual(before);
},10000);

async function hold(s:Setup,scope:'project'|'demo') {
 let acquired!:()=>void,release!:()=>void,pid=0;const held=new Promise<void>(r=>acquired=r),resume=new Promise<void>(r=>release=r);
 const blocker=fixture.db.begin(async tx=>{pid=(await tx`SELECT pg_backend_pid() pid`)[0].pid;if(scope==='project')await tx`SELECT id FROM projects WHERE id=${s.projectId} FOR UPDATE`;else await tx`SELECT id FROM contents WHERE id=${s.id} FOR UPDATE`;acquired();await resume;});
 await held;return {pid,release,blocker};
}
async function observed(pid:number){for(let attempt=0;attempt<40;attempt++){if((await fixture.db`SELECT count(*)::int n FROM pg_stat_activity WHERE ${pid}=ANY(pg_blocking_pids(pid))`)[0].n)return true;await Bun.sleep(25);}return false;}

test('neutral Project and Demo summary deny HTTP session expiry after observed scope lock waits',async()=>{
 for(const scope of ['project','demo']as const){const s=await setup(`neutral-final-${scope}`),d=await addDemo(s),selected=scope==='demo'?d:s,before=await pin(s),lock=await hold(selected,scope);
  try {await fixture.db`UPDATE sessions SET expires_at=clock_timestamp()+interval '2 seconds' WHERE id=${s.auth.id}`;const pending=scope==='project'?neutral(s):summary(d);expect(await observed(lock.pid)).toBe(true);await Bun.sleep(2100);lock.release();await lock.blocker;expect((await pending).status).toBe(401);expect(await pin(s)).toEqual(before);}
  finally{lock.release();await lock.blocker;}
 }
},10000);

test('active Project and Demo read cancellation after lock waits yields no receipt and permits retry',async()=>{
 for(const scope of ['project','demo']as const){const s=await setup(`neutral-abort-${scope}`),d=await addDemo(s),selected=scope==='demo'?d:s,before=await pin(s),lock=await hold(selected,scope),abort=new AbortController();
  try {const pending=(scope==='project'?readProjectAnalytics(fixture.db,s.auth,s.projectId,{from:day(),to:day(),status:'all',page:1,kind:'all'},abort.signal):readDemoAnalyticsSummary(fixture.db,s.auth,d.id,{from:day(),to:day(),status:'all',page:1},abort.signal)).then(()=>0,error=>error instanceof ApiError?error.status:500);
   expect(await observed(lock.pid)).toBe(true);abort.abort();lock.release();await lock.blocker;expect(await pending).toBe(408);expect((await neutral(s)).status).toBe(200);expect((await summary(d)).status).toBe(200);expect(await pin(s)).toEqual(before);
  }finally{lock.release();await lock.blocker;}
 }
},10000);
