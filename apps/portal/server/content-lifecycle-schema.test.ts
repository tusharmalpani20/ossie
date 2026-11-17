import {isDedicatedTestDatabasePath,isDedicatedTestDatabasePort} from './test-database-target';
import { afterAll, beforeAll, expect, test } from 'bun:test';
import { SQL } from 'bun';
import { createHash } from 'node:crypto';
import { access, mkdtemp, readdir, stat, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createApi } from './api';
import { migrate } from './database';

// Schema-only private fixture: no lifecycle API, Publish, public Links or purge.
// Exact owned schema/media/locator remain after closing listeners and SQL handles.
// A new owned schema per invocation keeps failed fixtures available for inspection.
const schema = `ossie_lifecycle_test_087_${crypto.randomUUID().replaceAll('-', '')}`;
const ownership = `/tmp/${schema}-ownership.json`;
let admin: SQL, db: SQL, server: ReturnType<typeof Bun.serve>, origin: string;
let storageRoot = '', cookie = '', actorId = '', organizationId = '', projectId = '';
let contentIds: string[] = [], baseline: Record<string, string>;
const hash = (value: string) => createHash('sha256').update(value).digest('hex');
async function request(path: string, body?: object) {
  const response = await fetch(origin + path, { method: body ? 'POST' : 'GET', headers: { cookie, ...(body ? { origin, 'content-type': 'application/json' } : {}) }, ...(body ? { body: JSON.stringify(body) } : {}) });
  const next = response.headers.get('set-cookie'); if (next) cookie = next.split(';')[0]!;
  return { status: response.status, data: await response.json() };
}
async function pin() {
  const result: Record<string, string> = {};
  for (const table of ['contents','content_drafts','content_history','content_create_operations','document_publications','demo_publications','media_assets','media_references']) {
    const rows = await db.unsafe(`SELECT ${table === 'contents' ? "to_jsonb(t)-'lifecycle_revision'-'recovery_deadline'-'lifecycle_audit_id'" : 'to_jsonb(t)'} row FROM ${table} t WHERE project_id=$1::ulid ORDER BY 1`, [projectId]);
    result[table] = hash(JSON.stringify(rows));
  }
  result.audit = hash(JSON.stringify(await db`SELECT to_jsonb(t) row FROM audit_events t WHERE project_id=${projectId} ORDER BY id`));
  return result;
}
beforeAll(async () => {
  if (!Bun.env.DATABASE_URL) throw Error('Configure disposable PostgreSQL through --env-file=.env.local.');
  const configured = new URL(Bun.env.DATABASE_URL);
  // Keep the fixture on the explicitly authorized local database target.
  if (!['postgres:', 'postgresql:'].includes(configured.protocol) || configured.hostname !== '127.0.0.1'
    || !isDedicatedTestDatabasePort(configured.port) || !isDedicatedTestDatabasePath(configured.pathname))
    throw Error('This retained schema fixture requires the reviewed local database target.');
  admin = new SQL(Bun.env.DATABASE_URL);
  await admin.unsafe(`CREATE SCHEMA ${schema}`);
  await writeFile(ownership,JSON.stringify({schema,pid:process.pid,qualification:'Owned private schema-only setup; retained pending cleanup authorization.'}),{mode:0o600});
  const url = new URL(configured); url.searchParams.set('options', `-c search_path=${schema},public`);
  db = new SQL({ url: url.toString(), max: 4 });
  const directory = new URL('./migrations/', import.meta.url);
  // Populate the real legacy schema first, then apply the production migrator.
  await db.begin(async tx => {
    await tx`CREATE TABLE schema_migrations(name text PRIMARY KEY,applied_at timestamptz NOT NULL DEFAULT now())`;
    for (const name of (await readdir(directory)).filter(name => /^\d+.*\.sql$/.test(name) && Number(name.slice(0,3)) <= 56).sort()) {
      await tx.unsafe(await Bun.file(new URL(name,directory)).text());
      await tx`INSERT INTO schema_migrations(name) VALUES(${name})`;
    }
  });
  storageRoot = await mkdtemp(join(tmpdir(), 'ossie-content-lifecycle-schema-087-'));
  server = Bun.serve({port:0,fetch:createApi(db,undefined,{storageRoot,maxFileBytes:1048576})}); origin=server.url.origin;
  await writeFile(ownership,JSON.stringify({schema,storageRoot,origin,pid:process.pid,qualification:'Private schema-only fixture; retained; no lifecycle API or Publish/public Links/purge.'},null,2),{mode:0o600});
  const signup = await request('/api/auth/signup',{name:'Schema owner',email:'schema-owner@example.test',password:'test-password-123',confirmation:'test-password-123'});
  expect(signup.status).toBe(201); actorId=signup.data.user.id;
  const org = await request('/api/organizations',{name:'Lifecycle schema fixture',slug:'lifecycle-schema-fixture'}); expect(org.status).toBe(201); organizationId=org.data.activeOrganizationId;
  const project = await request(`/api/organizations/${organizationId}/projects`,{name:'Schema source conservation',slug:'schema-source-conservation'});expect(project.status).toBe(201);projectId=project.data.project.id;
  for (const kind of ['document','demo']) {
    const result=await request(`/api/projects/${projectId}/contents`,{operationId:crypto.randomUUID(),kind,title:`Private ${kind} source`,summary:'Retained schema fixture.'});expect(result.status).toBe(201);contentIds.push(result.data.content.id);
  }
  // Legacy marker is deliberately unaudited and has sub-millisecond precision.
  await db`UPDATE contents SET deleted_at='2026-10-05T00:00:00.123456Z'::timestamptz WHERE id=${contentIds[1]}`;
  baseline=await pin(); await migrate(db);
  await writeFile(ownership,JSON.stringify({schema,storageRoot,origin,pid:process.pid,organizationId,projectId,contentIds,sourceDigests:baseline,qualification:'Private schema constraints only; direct marker; retained; no public Links/Publish/purge.'},null,2),{mode:0o600});
},20000);
afterAll(async () => {
  await server?.stop(true);await db?.close();await admin?.close();
  if(storageRoot)expect(await access(storageRoot).then(()=>true,()=>false)).toBe(true);
  if(await access(ownership).then(()=>true,()=>false))expect((await stat(ownership)).mode & 0o777).toBe(0o600);
  console.info('Retained owned schema fixture:',JSON.stringify({schema,storageRoot,ownership,projectId,contentIds}));
});

test('migration supplies independent lifecycle fences and sealed actor/UUID receipts without changing legacy source',async()=>{
  const columns=await db`SELECT column_name FROM information_schema.columns WHERE table_schema=${schema} AND table_name='contents' AND column_name IN('lifecycle_revision','recovery_deadline','lifecycle_audit_id') ORDER BY column_name`;
  expect(columns.map((row: {column_name:string})=>row.column_name)).toEqual(['lifecycle_audit_id','lifecycle_revision','recovery_deadline']);
  expect((await db`SELECT count(*)::int n FROM information_schema.tables WHERE table_schema=${schema} AND table_name='content_lifecycle_operations'`)[0].n).toBe(1);
  expect(await pin()).toEqual(baseline);
  const rows=await db`SELECT lifecycle_revision,recovery_deadline,lifecycle_audit_id,deleted_at FROM contents WHERE project_id=${projectId} ORDER BY id`;
  expect(rows.every((row: {lifecycle_revision:number;recovery_deadline:unknown;lifecycle_audit_id:unknown})=>row.lifecycle_revision===1&&row.recovery_deadline===null&&row.lifecycle_audit_id===null)).toBe(true);
  expect(rows.filter((row: {deleted_at:unknown})=>row.deleted_at!==null)).toHaveLength(1);
});

test('publication media bounds admit one distinct cover and reject additional or invalid counts', async () => {
  for (const kind of ['document', 'demo'] as const) {
    const contentId = contentIds[kind === 'document' ? 0 : 1]!;
    const historyId = (await db`SELECT id FROM content_history WHERE content_id=${contentId} ORDER BY id LIMIT 1`)[0].id;
    async function publication(tx: import('bun').TransactionSQL, mediaCount: number) {
      const pointer = await audit(tx);
      const canonical = JSON.stringify({ kind, schemaVersion: 1 });
      if (kind === 'document') {
        await tx`INSERT INTO document_publications(project_id,content_id,source_history_id,source_generation,source_revision,draft_digest,canonical_text,publisher_id,publisher_name,audit_event_id,section_count,block_count,step_count,media_count)
          VALUES(${projectId},${contentId},${historyId},1,1,${'a'.repeat(64)},${canonical},${actorId},'Fixture owner',${pointer},1,2,1,${mediaCount})`;
      } else {
        await tx`INSERT INTO demo_publications(project_id,content_id,source_history_id,source_generation,source_revision,draft_digest,canonical_text,publisher_id,publisher_name,audit_event_id,chapter_count,screen_count,overlay_count,media_count)
          VALUES(${projectId},${contentId},${historyId},1,1,${'a'.repeat(64)},${canonical},${actorId},'Fixture owner',${pointer},1,2,1,${mediaCount})`;
      }
    }
    await accepts(tx => publication(tx, 3));
    // Welcome/Finish card-only Demos, like text-only Documents, need no media.
    await accepts(tx => publication(tx, 0));
    if (kind === 'demo') await accepts(tx => publication(tx, 1));
    await rejects(tx => publication(tx, 4));
    await rejects(tx => publication(tx, -1));
  }
});

const rollback = new Error('Rollback this schema-only assertion.');
async function accepts(work: (tx: import('bun').TransactionSQL) => Promise<void>) {
  try { await db.begin(async tx => { await work(tx); throw rollback; }); }
  catch (error) { expect(error).toBe(rollback); }
  expect(await pin()).toEqual(baseline);
}
async function rejects(work: (tx: import('bun').TransactionSQL) => Promise<unknown>, code='23514') {
  let failure: unknown;
  try { await db.begin(async tx => { await work(tx); throw rollback; }); } catch(error) { failure=error; }
  expect(failure).not.toBe(rollback);
  expect((failure as {errno?:string})?.errno).toBe(code);
  expect(await pin()).toEqual(baseline);
}
async function audit(tx: import('bun').TransactionSQL) {
  // A constraint fixture event is not a validated lifecycle transition receipt.
  return (await tx`INSERT INTO audit_events(actor_id,organization_id,project_id,target_id,operation,summary)
    VALUES(${actorId},${organizationId},${projectId},${contentIds[0]},'fixture.lifecycle.constraint','{}'::jsonb) RETURNING id::text`)[0].id as string;
}
const deletedAt='2026-10-05T00:00:00.123Z', deadline='2026-11-04T00:00:00.123Z';
test('managed lifecycle states require independent bounded revision, Audit and exact millisecond 720-hour recovery',async()=>{
  await accepts(async tx=>{
    const pointer=await audit(tx);
    await tx`UPDATE contents SET lifecycle_revision=2,lifecycle_audit_id=${pointer},deleted_at=${deletedAt}::timestamptz,recovery_deadline=${deadline}::timestamptz WHERE id=${contentIds[0]}`;
    expect((await tx`SELECT generation,revision FROM contents WHERE id=${contentIds[0]}`)[0]).toEqual({generation:1,revision:1});
    await tx`UPDATE contents SET lifecycle_revision=3,deleted_at=NULL,recovery_deadline=NULL WHERE id=${contentIds[0]}`;
    expect((await tx`SELECT lifecycle_revision FROM contents WHERE id=${contentIds[0]}`)[0].lifecycle_revision).toBe(3);
  });
  for(const revision of [0,-1,1000000001])await rejects(tx=>tx`UPDATE contents SET lifecycle_revision=${revision} WHERE id=${contentIds[0]}`);
  await rejects(tx=>tx`UPDATE contents SET lifecycle_revision=2 WHERE id=${contentIds[0]}`);
  await rejects(tx=>tx`UPDATE contents SET recovery_deadline=${deadline}::timestamptz WHERE id=${contentIds[1]}`);
  await rejects(async tx=>{const pointer=await audit(tx);return tx`UPDATE contents SET lifecycle_audit_id=${pointer} WHERE id=${contentIds[0]}`;});
  for(const invalidDeadline of ['2026-11-04T00:00:00.124Z','2026-11-03T00:00:00.123Z'])await rejects(async tx=>{
    const pointer=await audit(tx);return tx`UPDATE contents SET lifecycle_revision=2,lifecycle_audit_id=${pointer},deleted_at=${deletedAt}::timestamptz,recovery_deadline=${invalidDeadline}::timestamptz WHERE id=${contentIds[0]}`;
  });
  await rejects(async tx=>{const pointer=await audit(tx);return tx`UPDATE contents SET lifecycle_revision=2,lifecycle_audit_id=${pointer},deleted_at=${deletedAt}::timestamptz WHERE id=${contentIds[0]}`;});
  await rejects(async tx=>{const pointer=await audit(tx);return tx`UPDATE contents SET lifecycle_revision=2,lifecycle_audit_id=${pointer},recovery_deadline=${deadline}::timestamptz WHERE id=${contentIds[0]}`;});
  await rejects(async tx=>{const pointer=await audit(tx);return tx`UPDATE contents SET lifecycle_revision=2,lifecycle_audit_id=${pointer},deleted_at='2026-10-05T00:00:00.123456Z'::timestamptz,recovery_deadline='2026-11-04T00:00:00.123456Z'::timestamptz WHERE id=${contentIds[0]}`;});
});

test('sealed operation tuple bounds receipts, enforces scoped references/actor UUID and permits only fully stripped tombstones',async()=>{
  const digest='a'.repeat(64), operationId=crypto.randomUUID();
  async function receipt(tx: import('bun').TransactionSQL, changes: Record<string,unknown>={}) {
    const values={projectId,contentId:contentIds[0],kind:'document',action:'delete',proposalDigest:digest,text:'{"schemaFixture":true}',receiptDigest:digest,auditId:await audit(tx),...changes};
    return tx`INSERT INTO content_lifecycle_operations(actor_id,operation_id,project_id,content_id,kind,action,proposal_digest,receipt_text,receipt_digest,audit_event_id)
      VALUES(${actorId},${operationId},${values.projectId as string},${values.contentId as string},${values.kind as string},${values.action as string},${values.proposalDigest as string},${values.text as string},${values.receiptDigest as string},${values.auditId as string})`;
  }
  await accepts(async tx=>{
    await receipt(tx,{text:'x'.repeat(16384)});
    expect((await tx`SELECT action,kind FROM content_lifecycle_operations WHERE actor_id=${actorId} AND operation_id=${operationId}`)[0]).toEqual({action:'delete',kind:'document'});
    // Exercise only the tuple transition, never execute Project or Content purge.
    await tx`UPDATE content_lifecycle_operations SET project_id=NULL,content_id=NULL,kind=NULL,action=NULL,proposal_digest=NULL,receipt_text=NULL,receipt_digest=NULL,audit_event_id=NULL WHERE actor_id=${actorId} AND operation_id=${operationId}`;
    const row=(await tx`SELECT actor_id::text,operation_id::text,project_id,receipt_text,audit_event_id FROM content_lifecycle_operations WHERE actor_id=${actorId} AND operation_id=${operationId}`)[0];
    expect(row).toEqual({actor_id:actorId,operation_id:operationId,project_id:null,receipt_text:null,audit_event_id:null});
  });
  await accepts(async tx=>{await receipt(tx,{contentId:contentIds[1],kind:'demo',action:'restore'});});
  for(const changed of [{kind:null},{kind:'pdf'},{action:'revoke'},{proposalDigest:'A'.repeat(64)},{receiptDigest:'invalid'},{text:''},{text:'é'.repeat(8193)},{auditId:null},{projectId:null}])await rejects(tx=>receipt(tx,changed));
  await rejects(tx=>receipt(tx,{contentId:'01K6M000000000000000000099'}),'23503');
  await rejects(tx=>receipt(tx,{auditId:'01K6M000000000000000000099'}),'23503');
  await rejects(async tx=>{await receipt(tx);return tx`UPDATE content_lifecycle_operations SET project_id=NULL,content_id=NULL WHERE actor_id=${actorId} AND operation_id=${operationId}`;});
  await rejects(async tx=>{await receipt(tx);return receipt(tx);},'23505');
});
