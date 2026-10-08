import { expect, test } from 'bun:test';
import { SQL } from 'bun';
import { lstat, mkdtemp, readdir, rm } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { createHttpFixture } from './http-test-fixture';

// Real entry and migration transaction, using an owned schema on the approved
// local database. No application schema or source migration is modified.
test('failed upgrade rolls back every pending migration and refuses to listen; repaired retry preserves saved content', async () => {
 const target=new URL(Bun.env.DATABASE_URL ?? '');
 if(target.hostname!=='127.0.0.1'||target.port!=='5432'||target.pathname!=='/ossie_rebuild'||target.search)throw Error('Use the approved local fixture target.');
 const migrations=(await readdir(new URL('./migrations/',import.meta.url))).filter(n=>/^\d{3}-.*\.sql$/.test(n)).sort();
 expect(migrations.at(-1)).toBe('072-demo-screen-crops.sql');
 const earlier=migrations.filter(name=>Number(name.slice(0,3))<=70);
 const root=await mkdtemp('/tmp/ossie-upgrade-rollback-123-'),mediaRoot=`${root}/media`;
 const fixture=createHttpFixture({storageRoot:mediaRoot},{schemaPrefix:'ossie_upgrade_123',migrationFiles:earlier});
 let child:Bun.Subprocess<"ignore","pipe","pipe">|undefined,stderr:Promise<string>|undefined,origin='';
 async function stop(){if(child){if(child.exitCode===null)child.kill('SIGKILL');await child.exited;await stderr;child=undefined;}}
 const url=new URL(target);url.searchParams.set('options',`-c search_path=${fixture.schema},public`);
 const entry=fileURLToPath(new URL('./index.ts',import.meta.url));
 function spawn(){child=Bun.spawn([process.execPath,entry],{cwd:root,env:{NODE_ENV:'production',DATABASE_URL:url.toString(),PUBLIC_BASE_URL:'https://upgrade.example.invalid',MEDIA_ROOT:mediaRoot,PORT:'0'},stdin:'ignore',stdout:'pipe',stderr:'pipe'});stderr=new Response(child.stderr).text();return child;}
 async function mediaSnapshot() {
  try {
   const value = await lstat(mediaRoot);
   return { device:value.dev, inode:value.ino, mode:value.mode, modifiedAt:value.mtimeMs, entries:await readdir(mediaRoot) };
  } catch (error) {
   if ((error as NodeJS.ErrnoException).code === 'ENOENT') return null;
   throw error;
  }
 }
 async function snapshot(){
  const tables=await fixture.db`SELECT tablename FROM pg_tables WHERE schemaname=${fixture.schema} ORDER BY tablename`;
  const rows:Record<string,unknown>={};
  for(const row of tables){if(!/^[a-z_]+$/.test(row.tablename))throw Error('Unexpected owned table identifier');rows[row.tablename]=await fixture.db.unsafe(`SELECT to_jsonb(t) AS row FROM ${row.tablename} t ORDER BY to_jsonb(t)::text`);}
  const indexes=await fixture.db`SELECT indexname,indexdef FROM pg_indexes WHERE schemaname=${fixture.schema} ORDER BY indexname`;
  return {tables,indexes,rows};
 }
 try {
  await fixture.setup();const actor=await fixture.signup('upgrade-123'),org=await fixture.organization(actor.client,'upgrade-123');
  const project=(await fixture.request(`/api/organizations/${org}/projects`,actor.client,{name:'Upgrade originals',slug:'upgrade-originals'})).data.project.id;
  const saved=[];
  for(const kind of ['document','demo'] as const){const created=await fixture.request(`/api/projects/${project}/contents`,actor.client,{operationId:crypto.randomUUID(),kind,title:`Saved ${kind}`,summary:'Preserved upgrade source'});expect(created.status).toBe(201);const value=await fixture.request(`/api/contents/${created.data.content.id}`,actor.client);expect(value.status).toBe(200);saved.push({id:created.data.content.id,draft:value.data.draft});}
  await fixture.db`CREATE TABLE upgrade_fault_control (id integer PRIMARY KEY)`;
  // Collision at the final072 statement, after071 and072 CREATE TABLE executed.
  await fixture.db`CREATE INDEX demo_screen_crop_latest ON upgrade_fault_control(id)`;
  const before=await snapshot();expect(Object.keys(before.rows).length).toBeGreaterThan(70);
  const beforeMedia=await mediaSnapshot();
  const refusing=spawn(),output=new Response(refusing.stdout).text(),timer=setTimeout(()=>refusing.kill('SIGKILL'),15000);
  let code:number;try{code=await refusing.exited;}finally{clearTimeout(timer);}
  const refused=await output,diagnostics=await stderr!;
  expect(code).not.toBe(0);expect(code).not.toBe(137);expect(refused).not.toContain('Ossie Bun server listening');
  expect(diagnostics).toContain('demo_screen_crop_latest');expect(diagnostics).toContain('already exists');
  if(diagnostics.includes(url.toString())||(target.password && diagnostics.includes(target.password))||refused.includes(url.toString()))throw Error('Private database configuration was disclosed.');
  expect(await snapshot()).toEqual(before);
  expect((await fixture.db`SELECT name FROM schema_migrations ORDER BY name`).map((r:{name:string})=>r.name)).toEqual(earlier);
  expect(await mediaSnapshot()).toEqual(beforeMedia);
  expect((await fixture.db`SELECT to_regclass(${fixture.schema+'.capture_redaction_operations'}) AS redaction,to_regclass(${fixture.schema+'.demo_screen_crop_operations'}) AS crop`)[0]).toEqual({redaction:null,crop:null});
  await stop();await fixture.db`DROP INDEX demo_screen_crop_latest`;await fixture.db`DROP TABLE upgrade_fault_control`;
  const baseline=await snapshot(),running=spawn(),reader=running.stdout.getReader();let stdout='';
  const deadline=setTimeout(()=>running.kill('SIGKILL'),15000);
  try{for(;;){const next=await reader.read();if(next.done)throw Error('Repaired entry exited before listening; diagnostics withheld.');stdout+=new TextDecoder().decode(next.value);const match=stdout.match(/Ossie Bun server listening on http:\/\/127\.0\.0\.1:(\d+)/);if(match){origin=`http://127.0.0.1:${match[1]}`;break;}}}finally{clearTimeout(deadline);reader.releaseLock();}
  const ready=await fetch(`${origin}/api/ready`,{signal:AbortSignal.timeout(4000)});expect(ready.status).toBe(200);expect(await ready.json()).toEqual({status:'ready'});
  const after=await snapshot();expect(after.rows.schema_migrations).toHaveLength(72);
  for(const [table,rows] of Object.entries(baseline.rows)){if(table!=='schema_migrations')expect(after.rows[table]).toEqual(rows);}
  expect(after.rows.capture_redaction_operations).toEqual([]);expect(after.rows.demo_screen_crop_operations).toEqual([]);
  for(const original of saved){const response=await fetch(`${origin}/api/contents/${original.id}`,{headers:{cookie:actor.client.cookie},signal:AbortSignal.timeout(2000)});expect(response.status).toBe(200);expect((await response.json()).draft).toEqual(original.draft);}
  await stop();expect(await fetch(`${origin}/api/health`,{signal:AbortSignal.timeout(500)}).then(()=>true,()=>false)).toBe(false);
  const observer=new SQL({url:url.toString(),max:1});try{expect((await observer`SELECT count(*)::int AS total FROM pg_locks WHERE locktype='advisory' AND classid=0 AND objid=752063402 AND granted`)[0].total).toBe(0);}finally{await observer.close();}
 }finally{try{await stop();}finally{try{await fixture.teardown();}finally{await rm(root,{recursive:true,force:true});}}console.info('Closed failed-upgrade fixture:',JSON.stringify({schema:fixture.schema,root}));}
},30000);
