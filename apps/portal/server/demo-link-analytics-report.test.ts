import { afterAll, beforeAll, expect, test } from 'bun:test';
import { createHash, randomBytes } from 'node:crypto';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import sharp from 'sharp';
import * as Y from 'yjs';
import { buildCaptureDraft, createId, decodeDraft, createDemoGuide, type DemoDraft } from '@ossie/shared';
import { ApiError, type Session } from './core';
import { readDemoLinkAnalytics } from './demo-analytics-aggregate';
import { createContent } from './content-store';
import { createHttpFixture } from './http-test-fixture';
import { newStorageKey, readMediaFile, writeMediaFile } from './media-storage';

const storage = { storageRoot: '', maxFileBytes: 1024 * 1024 };
const fixture = createHttpFixture(storage);
const sha = (value: string | Uint8Array) => createHash('sha256').update(value).digest('hex');

beforeAll(async () => {
  storage.storageRoot = await mkdtemp(join(tmpdir(), 'ossie-demo-report-082-'));
  await fixture.setup();
});

afterAll(async () => {
  await fixture.teardown();
  if (storage.storageRoot) await rm(storage.storageRoot, { recursive: true, force: true });
});

async function setup(label: string, expiresAt: string | null = null) {
  const actor = await fixture.signup(label);
  const organizationId = await fixture.organization(actor.client, label);
  const project = await fixture.request(`/api/organizations/${organizationId}/projects`, actor.client,
    { name: 'Demo analytics source', slug: 'demo-analytics-source' });
  expect(project.status).toBe(201);
  const projectId = project.data.project.id as string;
  const auth = (await fixture.db`SELECT s.id::text,user_id::text,u.name,u.email,active_organization_id::text
    FROM sessions s JOIN users u ON u.id=s.user_id WHERE user_id=${actor.userId} AND kind='portal'`)[0] as Session;

  const original = await sharp({ create: { width: 9, height: 7, channels: 4,
    background: { r: 98, g: 61, b: 185, alpha: 1 } } }).png().toBuffer();
  const thumbnail = await sharp(original).webp().toBuffer();
  const assetId = createId(), originalKey = newStorageKey(), thumbnailKey = newStorageKey();
  const originalDigest = sha(original);
  await writeMediaFile(storage, originalKey, original);
  await writeMediaFile(storage, thumbnailKey, thumbnail);
  await fixture.db`INSERT INTO media_assets(id,project_id,creator_id,filename,title,mime_type,width,height,byte_size,sha256,original_key,thumbnail_key)
    VALUES(${assetId},${projectId},${actor.userId},'source.png','Protected Demo source','image/png',9,7,${original.length},${originalDigest},${originalKey},${thumbnailKey})`;

  // Two captured Screens distinguish reach from an explicit Finish Guide.
  const seed = buildCaptureDraft('demo', 'Public Demo instructions', 'Immutable Link source', [1, 2].map(number => ({
    assetId, width: 9, height: 7, instruction: `Reference Screen ${number}`, 
    altText: 'A purple reference image', sourceUrl: null, click: { x: .5, y: .5 },
  })));
  const native = new Y.Doc();
  try {
    Y.applyUpdate(native, seed.state);
    const draft = seed.canonical as DemoDraft, first = draft.chapters[0]!.screens[0]!;
    createDemoGuide(native, createId(), { title: 'Finish early', accessibleText: 'Finish the Demo here',
      point: { x: .1, y: .1 }, destination: { type: 'finish' } },
      { screenId: first.id, previousGuideId: first.overlays[0]!.id, nextGuideId: null }, {});
    seed.state = Y.encodeStateAsUpdate(native); seed.canonical = decodeDraft(seed.state);
  } finally { native.destroy(); }
  const created = await fixture.db.begin(tx => createContent(tx, auth,
    { id: projectId, organizationId }, seed, 'capture', [assetId]));
  const contentId = created.content.id as string;
  const published = await fixture.request(`/api/contents/${contentId}/publication-operations/${crypto.randomUUID()}`,
    actor.client, { generation: 1, revision: 1, draftDigest: sha(JSON.stringify(seed.canonical)) });
  expect(published.status).toBe(200);
  const publicationId = published.data.operation.publication.id as string;

  const linked = await fixture.request(`/api/contents/${contentId}/link-operations/${crypto.randomUUID()}`, actor.client,
    { publicationId, name: 'Private analytics label', slug: 'reader', expiresAt });
  expect(linked.status).toBe(200);
  const screens = (seed.canonical as DemoDraft).chapters.flatMap(chapter => chapter.screens);
  return { actor, auth, organizationId, projectId, contentId, publicationId, originalKey, originalDigest, seed, screens, publication: published.data.operation.publication,
    linkId: linked.data.operation.link.id as string, publicPath: `/api/public/links/${label}/demo-analytics-source/reader` };
}
type Setup = Awaited<ReturnType<typeof setup>>;

async function pinSource(s: Setup) {
  return {
    content: await fixture.db`SELECT * FROM contents WHERE id=${s.contentId}`,
    draft: await fixture.db`SELECT * FROM content_drafts WHERE content_id=${s.contentId}`,
    history: await fixture.db`SELECT * FROM content_history WHERE content_id=${s.contentId} ORDER BY id`,
    publication: await fixture.db`SELECT * FROM demo_publications WHERE id=${s.publicationId}`,
    originalSha256: sha(await readMediaFile(storage, s.originalKey)),
    audit: await fixture.db`SELECT * FROM audit_events WHERE project_id=${s.projectId} ORDER BY id`,
    project: await fixture.db`SELECT * FROM projects WHERE id=${s.projectId}`,
    references: await fixture.db`SELECT * FROM media_references WHERE project_id=${s.projectId} ORDER BY asset_id,reference_kind,reference_id`,
  };
}
async function assertSource(s: Setup, before: Awaited<ReturnType<typeof pinSource>>) {
  expect(await pinSource(s)).toEqual(before);
  expect(before.originalSha256).toBe(s.originalDigest);
  expect(new Uint8Array(before.draft[0].encoded_state)).toEqual(s.seed.state);
  expect(new Uint8Array(before.history[0].encoded_state)).toEqual(s.seed.state);
}
const visitKey = () => randomBytes(32).toString('hex');
function ingest(s: Setup, body: object, headers: Record<string, string> = {}) {
  return fetch(`${fixture.origin}${s.publicPath}/analytics`, { method: 'POST', headers: {
    'content-type': 'application/json', origin: fixture.origin,
    'sec-fetch-site': 'same-origin', 'sec-fetch-mode': 'cors', 'sec-fetch-dest': 'empty',
    'user-agent': 'Ossie synthetic browser test', ...headers,
  }, body: JSON.stringify(body) });
}

const day = () => new Date().toISOString().slice(0,10);
function metrics(s: Setup, client=s.actor.client, from=day(), to=day()) {
  return fixture.request(`/api/contents/${s.contentId}/links/${s.linkId}/analytics?from=${from}&to=${to}`, client);
}
async function event(s:Setup, body:object) {expect((await ingest(s,body)).status).toBe(204);}

test('Demo report counts explicit early Finish independently of last Screen and preserves source', async () => {
  const s=await setup('demo-report-finish'), before=await pinSource(s), visitKey=()=>randomBytes(32).toString('hex');
  const first=s.screens[0]!, last=s.screens[1]!, finish=first.overlays.find(g=>g.type==='guide'&&g.destination.type==='finish')!;
  const a=visitKey();
  await event(s,{kind:'view',visitKey:a});
  await event(s,{kind:'reached',visitKey:a,screenId:first.id});
  await event(s,{kind:'finish',visitKey:a,screenId:first.id,guideId:finish.id});
  const early=await metrics(s);
  await assertSource(s,before);
  expect(early.status).toBe(200);
  expect(early.data.publication).toEqual(s.publication);
  expect(early.data.publication.id).toBe(early.data.link.publicationId);
  expect(early.data).toMatchObject({views:1,started:1,completed:1,completionRate:1,previousViews:0,
    screens:[{id:first.id,position:1,reached:1},{id:last.id,position:2,reached:0}],dailyViews:[{date:day(),views:1}]});
  const b=visitKey();await event(s,{kind:'view',visitKey:b});await event(s,{kind:'reached',visitKey:b,screenId:last.id});
  const both=await metrics(s);expect(both.data).toMatchObject({views:2,started:2,completed:1,completionRate:.5,
    screens:[{id:first.id,position:1,reached:2},{id:last.id,position:2,reached:1}]});
  await assertSource(s,before);
},10000);

async function member(s:Setup,label:string) {
  const actor=await fixture.signup(label);
  await fixture.db`INSERT INTO organization_memberships(organization_id,user_id,role) VALUES(${s.organizationId},${actor.userId},'member')`;
  expect((await fixture.request(`/api/projects/${s.projectId}/members`,s.actor.client,{userId:actor.userId})).status).toBe(200);
  return actor;
}

test('private Member report preserves revoked/expired history and binds current Project access', async () => {
  const s=await setup('demo-report-member',new Date(Date.now()+2500).toISOString()), reader=await member(s,'demo-report-reader'), outsider=await fixture.signup('demo-report-outsider');
  const key=visitKey();await event(s,{kind:'view',visitKey:key});await event(s,{kind:'reached',visitKey:key,screenId:s.screens[1]!.id});
  expect((await metrics(s,reader.client)).data).toMatchObject({views:1,started:1,completed:0,completionRate:0});
  expect((await metrics(s,outsider.client)).status).toBe(404);
  const other=await setup('demo-report-foreign');
  expect((await fixture.request(`/api/contents/${s.contentId}/links/${other.linkId}/analytics?from=${day()}&to=${day()}`,s.actor.client)).status).toBe(404);
  await Bun.sleep(2600);
  expect((await metrics(s,reader.client)).data.views).toBe(1);
  expect((await fixture.request(`/api/contents/${s.contentId}/link-revoke-operations/${crypto.randomUUID()}`,s.actor.client,{linkId:s.linkId,revision:1})).status).toBe(200);
  const before=await pinSource(s);expect((await metrics(s,reader.client)).data.link.revokedAt).not.toBeNull();await assertSource(s,before);
  await fixture.db`UPDATE contents SET deleted_at=clock_timestamp() WHERE id=${s.contentId}`;
  expect((await metrics(s,reader.client)).status).toBe(404);
  await fixture.db`UPDATE contents SET deleted_at=NULL WHERE id=${s.contentId}`;
  expect((await metrics(s,reader.client)).data.views).toBe(1);
  await fixture.db`DELETE FROM project_memberships WHERE project_id=${s.projectId} AND user_id=${reader.userId}`;
  expect((await metrics(s,reader.client)).status).toBe(404);
},10000);

test('UTC opening cohorts include later progress, zero days, previous window and Link isolation', async () => {
  const s=await setup('demo-report-cohorts');
  const keys=[visitKey(),visitKey(),visitKey()];for(const key of keys)await event(s,{kind:'view',visitKey:key});
  await event(s,{kind:'reached',visitKey:keys[0]!,screenId:s.screens[1]!.id});
  const visits=await fixture.db`SELECT id::text FROM demo_link_visits WHERE link_id=${s.linkId} ORDER BY opened_at,id`;
  for(const [index,time] of ['2026-09-30T23:59:59Z','2026-10-01T00:00:00Z','2026-10-02T23:59:59Z'].entries())
    await fixture.db`UPDATE demo_link_visits SET opened_at=${time}::timestamptz,expires_at=${time}::timestamptz+interval '30 minutes' WHERE id=${visits[index]!.id}`;
  const before=await pinSource(s),result=await metrics(s,s.actor.client,'2026-10-01','2026-10-03');
  expect(result.status).toBe(200);expect(result.data).toMatchObject({views:2,started:0,completed:0,completionRate:null,previousViews:1,dailyViews:[{date:'2026-10-01',views:1},{date:'2026-10-02',views:1},{date:'2026-10-03',views:0}]});
  const prior=await metrics(s,s.actor.client,'2026-09-30','2026-09-30');expect(prior.data).toMatchObject({views:1,started:1,completed:0});
  expect(prior.data.screens.map((row:{reached:number})=>row.reached)).toEqual([1,1]);
  await assertSource(s,before);
  const second=await fixture.request(`/api/contents/${s.contentId}/link-operations/${crypto.randomUUID()}`,s.actor.client,{publicationId:s.publicationId,name:'Independent report',slug:'independent',expiresAt:null});
  expect(second.status).toBe(200);const afterCreation=await pinSource(s);expect((await metrics({...s,linkId:second.data.operation.link.id},s.actor.client,'2026-10-01','2026-10-03')).data.views).toBe(0);
  // Pin after the declared second-Link creation; the report itself is read-only.
  await assertSource(s,afterCreation);
  expect(before.originalSha256).toBe(s.originalDigest);
},10000);

test('report rejects malformed ranges/methods and corrupt immutable source without invented zero',async()=>{
  const s=await setup('demo-report-validation'), before=await pinSource(s),base=`/api/contents/${s.contentId}/links/${s.linkId}/analytics`;
  for(const query of ['from=2026-02-30&to=2026-03-01','from=2026-01-01&to=2027-01-02',`from=${day()}&to=${day()}&extra=1`,`from=${day()}&from=${day()}&to=${day()}`])expect((await fixture.request(`${base}?${query}`,s.actor.client)).status).toBe(422);
  expect((await fixture.request(`${base}?from=${day()}&to=${day()}`,s.actor.client,{})).status).toBe(405);
  for(const date of ['1970-01-01','9999-12-31'])expect((await metrics(s,s.actor.client,date,date)).data).toMatchObject({views:0,previousViews:0,dailyViews:[{date,views:0}]});
  await fixture.db`UPDATE demo_publications SET canonical_text=canonical_text||' ' WHERE id=${s.publicationId}`;
  const bad=await metrics(s);expect(bad.status).toBe(409);expect(bad.data.views).toBeUndefined();
  await fixture.db`UPDATE demo_publications SET canonical_text=${before.publication[0].canonical_text} WHERE id=${s.publicationId}`;
  expect((await metrics(s)).status).toBe(200);await assertSource(s,before);
},10000);

test('report denies an expired session after an observed dependent Link lock wait',async()=>{
  const s=await setup('demo-report-session'),before=await pinSource(s);
  let acquired!:()=>void,release!:()=>void,pid=0;const held=new Promise<void>(r=>acquired=r),resume=new Promise<void>(r=>release=r);
  const blocker=fixture.db.begin(async tx=>{pid=(await tx`SELECT pg_backend_pid() pid`)[0].pid;await tx`SELECT id FROM demo_links WHERE id=${s.linkId} FOR UPDATE`;acquired();await resume;});await held;
  try {
    await fixture.db`UPDATE sessions SET expires_at=clock_timestamp()+interval '2 seconds' WHERE id=${s.auth.id}`;
    const pending=metrics(s);let waiting=false;
    for(let attempt=0;attempt<40;attempt++){if((await fixture.db`SELECT count(*)::int n FROM pg_stat_activity WHERE ${pid}=ANY(pg_blocking_pids(pid))`)[0].n){waiting=true;break;}await Bun.sleep(25);}
    expect(waiting).toBe(true);await Bun.sleep(2100);release();await blocker;expect((await pending).status).toBe(401);await assertSource(s,before);
  } finally {release();await blocker;}
},10000);

test('portal-only report rejects extension credentials and aborts after an actual Link lock wait',async()=>{
  const s=await setup('demo-report-abort'),before=await pinSource(s);
  const authorization=(await fixture.db`INSERT INTO extension_authorizations(actor_id,operation_id,instance_id,origin,code_digest,code_challenge,credential_digest)
    SELECT ${s.actor.userId},${crypto.randomUUID()},id,${fixture.origin},${'a'.repeat(64)},${'A'.repeat(43)},${'b'.repeat(64)} FROM deployment_identity RETURNING id::text`)[0].id;
  await fixture.db`UPDATE sessions SET kind='extension',extension_authorization_id=${authorization} WHERE id=${s.auth.id}`;
  expect((await metrics(s)).status).toBe(401);
  await fixture.db`UPDATE sessions SET kind='portal',extension_authorization_id=NULL WHERE id=${s.auth.id}`;
  let acquired!:()=>void,release!:()=>void,pid=0;const held=new Promise<void>(r=>acquired=r),resume=new Promise<void>(r=>release=r);
  const blocker=fixture.db.begin(async tx=>{pid=(await tx`SELECT pg_backend_pid() pid`)[0].pid;await tx`SELECT id FROM demo_links WHERE id=${s.linkId} FOR UPDATE`;acquired();await resume;});await held;
  try {
    const abort=new AbortController(),pending=readDemoLinkAnalytics(fixture.db,s.auth,s.contentId,s.linkId,{from:day(),to:day()},abort.signal).then(()=>0,error=>error instanceof ApiError?error.status:500);
    let waiting=false;for(let attempt=0;attempt<40;attempt++){if((await fixture.db`SELECT count(*)::int n FROM pg_stat_activity WHERE ${pid}=ANY(pg_blocking_pids(pid))`)[0].n){waiting=true;break;}await Bun.sleep(25);}
    expect(waiting).toBe(true);abort.abort();release();await blocker;expect(await pending).toBe(408);await assertSource(s,before);
  }finally {release();await blocker;}
},10000);
