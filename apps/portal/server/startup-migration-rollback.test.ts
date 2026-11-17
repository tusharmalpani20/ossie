import {isDedicatedTestDatabasePath,isDedicatedTestDatabasePort} from './test-database-target';
import { expect, test } from 'bun:test';
import { SQL } from 'bun';
import { lstat, mkdtemp, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { createHttpFixture } from './http-test-fixture';

// Real entry and migration transaction, using an owned schema on the approved
// local database. No application schema or source migration is modified.
test('failed upgrade rolls back every pending migration and refuses to listen; repaired retry preserves saved content', async () => {
 const target=new URL(Bun.env.DATABASE_URL ?? '');
 if(target.hostname!=='127.0.0.1'||!isDedicatedTestDatabasePort(target.port)||!isDedicatedTestDatabasePath(target.pathname)||target.search||target.hash)throw Error('Use the approved local fixture target.');
 const migrations=(await readdir(new URL('./migrations/',import.meta.url))).filter(n=>/^\d+.*\.sql$/.test(n)).sort();
 expect(migrations).toContain('071-capture-redactions.sql');expect(migrations).toContain('072-demo-screen-crops.sql');
 const earlier=migrations.filter(name=>Number.parseInt(name,10)<=70);expect(migrations.length).toBeGreaterThan(earlier.length);
 const root=await mkdtemp('/tmp/ossie-upgrade-rollback-123-'),mediaRoot=`${root}/media`,evidence=await mkdtemp('/tmp/ossie-release186-evidence-');
 const fixture=createHttpFixture({storageRoot:mediaRoot},{schemaPrefix:'ossie_upgrade_123',migrationFiles:earlier});
 type Identity={pid:number;start:string;phase:string;retired:boolean};
 type OwnedEntry={process:Bun.Subprocess<"ignore","pipe","pipe">;stdout:string;stderr:string;completion:Promise<number>;identity:Identity;outputFailure:boolean};
 let child:OwnedEntry|undefined,origin='';const identities:Identity[]=[],proof:Record<string,unknown>={migrations,baseline:earlier,schema:fixture.schema,root};
 async function bounded<T>(task:Promise<T>,milliseconds:number){let timer:ReturnType<typeof setTimeout>|undefined;try{return await Promise.race([task,new Promise<never>((_,reject)=>{timer=setTimeout(()=>{if(child?.process.exitCode===null)child.process.kill('SIGKILL');reject(Error('Owned entry deadline exceeded; diagnostics withheld.'));},milliseconds);})]);}finally{clearTimeout(timer);}}
 async function processStart(pid:number){try{const value=await readFile(`/proc/${pid}/stat`,'utf8');return value.slice(value.lastIndexOf(')')+2).split(' ')[19]??null;}catch(error){if((error as NodeJS.ErrnoException).code==='ENOENT')return null;throw error;}}
 async function stop(){if(!child)return;const owned=child;if(owned.process.exitCode===null)owned.process.kill('SIGKILL');const settled=await bounded(Promise.allSettled([owned.process.exited,owned.completion]),3000);owned.identity.retired=await processStart(owned.identity.pid)!==owned.identity.start;if(!owned.identity.retired)throw Error('Owned entry retirement unverified.');child=undefined;const clean=!owned.outputFailure&&settled.every(result=>result.status==='fulfilled');proof.pipeSettlementClean=proof.pipeSettlementClean!==false&&clean;if(!clean)throw Error('Owned entry pipe settlement failed; diagnostics withheld.');}
 const url=new URL(target);url.searchParams.set('options',`-c search_path=${fixture.schema},public`);
 const entry=fileURLToPath(new URL('./index.ts',import.meta.url)),entryExecutable=process.execPath;
 async function spawn(phase:string){
  const process=Bun.spawn([entryExecutable,entry],{cwd:root,env:{NODE_ENV:'production',DATABASE_URL:url.toString(),PUBLIC_BASE_URL:'https://upgrade.example.invalid',MEDIA_ROOT:mediaRoot,PORT:'0'},stdin:'ignore',stdout:'pipe',stderr:'pipe'});
  const identity={pid:process.pid,start:await processStart(process.pid)??'',phase,retired:false};if(!Number.isSafeInteger(identity.pid)||identity.pid<=0||!/^\d+$/.test(identity.start)){process.kill('SIGKILL');await process.exited;throw Error('Owned entry process identity unavailable.');}identities.push(identity);
  const owned:OwnedEntry={process,stdout:'',stderr:'',completion:Promise.resolve(0),identity,outputFailure:false};child=owned;
  // Drain both pipes through startup and retirement; a released live reader can
  // leave a child blocked or let diagnostics grow beyond this fixture's bound.
  async function drain(stream:ReadableStream<Uint8Array>,field:'stdout'|'stderr'){const reader=stream.getReader();let bytes=0;try{for(;;){const next=await reader.read();if(next.done)return;bytes+=next.value.byteLength;if(bytes>2*1024*1024){owned.outputFailure=true;process.kill('SIGKILL');throw Error('Owned entry diagnostic byte bound exceeded.');}owned[field]+=Buffer.from(next.value).toString();}}finally{reader.releaseLock();}}
  owned.completion=Promise.allSettled([process.exited,drain(process.stdout,'stdout'),drain(process.stderr,'stderr')] as const).then(outcomes=>{const exit=outcomes[0];if(exit.status!=='fulfilled'||outcomes.some(result=>result.status==='rejected'))throw Error('Owned entry pipe settlement failed; diagnostics withheld.');return exit.value;});void owned.completion.catch(()=>{});return owned;
 }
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
  const refusing=await spawn('refusal'),code=await bounded(refusing.completion,15000),refused=refusing.stdout,diagnostics=refusing.stderr;
  if([url.toString(),target.password,decodeURIComponent(target.password)].filter(Boolean).some(value=>diagnostics.includes(value)||refused.includes(value)))throw Error('Private database configuration was disclosed.');
  expect(code).not.toBe(0);expect(code).not.toBe(137);expect(refused).not.toContain('Ossie Bun server listening');
  expect(diagnostics).toContain('demo_screen_crop_latest');expect(diagnostics).toContain('already exists');
  expect(await snapshot()).toEqual(before);
  expect((await fixture.db`SELECT name FROM schema_migrations ORDER BY name`).map((r:{name:string})=>r.name)).toEqual(earlier);
  expect(await mediaSnapshot()).toEqual(beforeMedia);
  expect((await fixture.db`SELECT to_regclass(${fixture.schema+'.capture_redaction_operations'}) AS redaction,to_regclass(${fixture.schema+'.demo_screen_crop_operations'}) AS crop`)[0]).toEqual({redaction:null,crop:null});
  proof.refusal={exit:code,noListeningAnnouncement:true,collision:'demo_screen_crop_latest',rollbackConserved:true,mediaConserved:true};
  await stop();await fixture.db`DROP INDEX demo_screen_crop_latest`;await fixture.db`DROP TABLE upgrade_fault_control`;
  const baseline=await snapshot(),running=await spawn('repaired');
  await bounded((async()=>{for(;;){const match=running.stdout.match(/Ossie Bun server listening on http:\/\/127\.0\.0\.1:(\d+)/);if(match){origin=`http://127.0.0.1:${match[1]}`;return;}if(running.process.exitCode!==null||running.outputFailure)throw Error('Repaired entry exited before listening; diagnostics withheld.');await Bun.sleep(10);}})(),15000);
  const ready=await fetch(`${origin}/api/ready`,{signal:AbortSignal.timeout(4000)});expect(ready.status).toBe(200);expect(await ready.json()).toEqual({status:'ready'});
  const after=await snapshot();expect((await fixture.db`SELECT name FROM schema_migrations ORDER BY name`).map((r:{name:string})=>r.name)).toEqual(migrations);
  for(const [table,rows] of Object.entries(baseline.rows)){if(table!=='schema_migrations')expect(after.rows[table]).toEqual(rows);}
  expect(after.rows.capture_redaction_operations).toEqual([]);expect(after.rows.demo_screen_crop_operations).toEqual([]);
  for(const original of saved){const response=await fetch(`${origin}/api/contents/${original.id}`,{headers:{cookie:actor.client.cookie},signal:AbortSignal.timeout(2000)});expect(response.status).toBe(200);expect((await response.json()).draft).toEqual(original.draft);}
  await stop();expect(await fetch(`${origin}/api/health`,{signal:AbortSignal.timeout(500)}).then(()=>true,()=>false)).toBe(false);
  // Other databases may have a live collaboration owner throughout this test.
  const observer=new SQL({url:url.toString(),max:1});try{expect((await observer`SELECT count(*)::int AS total FROM pg_locks WHERE database=(SELECT oid FROM pg_database WHERE datname=current_database()) AND locktype='advisory' AND classid=0 AND objid=752063402 AND granted`)[0].total).toBe(0);}finally{await observer.close();}
  proof.repaired={origin,ready:200,ledger:migrations,savedContentConserved:true,listenerRetired:true,leaseRetired:true};
 }finally{try{await stop();}finally{const retired=!child&&identities.every(identity=>identity.retired);proof.processRetirementVerified=retired;try{if(retired){try{await fixture.teardown();proof.schemaDropped=true;}finally{await rm(root,{recursive:true,force:true});proof.rootRemoved=true;}}}finally{await writeFile(`${evidence}/proof.json`,JSON.stringify({...proof,identities},null,2),{mode:0o600});}}console.info('Closed failed-upgrade fixture:',JSON.stringify({schema:fixture.schema,root,evidence,identities}));}
},30000);
