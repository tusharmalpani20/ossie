import {isDedicatedTestDatabasePath,isDedicatedTestDatabasePort} from './test-database-target';
import { afterAll, beforeAll, expect, test } from 'bun:test';
import { createHash } from 'node:crypto';
import { mkdtemp, readFile, lstat, statfs, readdir, open as openFile, unlink, readlink } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import sharp from 'sharp';
import { buildCaptureDraft, decodeDraft } from '@ossie/shared';
import { createContent } from './content-store';
import { createHttpFixture } from './http-test-fixture';
import { createApi } from './api';
import type { Session } from './core';
import { cleanupMediaFiles, mediaStorageConfig } from './media-storage';

// Real full App upload recovery against an owned, exhausted 8MiB tmpfs.
// This opt-in fixture must run through the reviewed private namespace driver;
// existing protected media and immutable publication bytes are conserved.
const enabled = Bun.env.OSSIE_MEDIA_CAPACITY_ACCEPTANCE === '1';
const native = enabled ? test : test.skip;
const session = `ossie-media-capacity153-${crypto.randomUUID().slice(0, 8)}`;
let storage: string, evidence: string, browserStarted = false;
let fixture: ReturnType<typeof createHttpFixture>;
let server: ReturnType<typeof Bun.serve>;
let owner: Awaited<ReturnType<typeof fixture.signup>>, org: string, project: string;
const transport: Array<{method:string;operation:string;status:number;data:any}>=[];

async function browser(...args: string[]) {
  browserStarted = true;
  const child = Bun.spawn(['agent-browser', '--session', session, ...args], { stdout: 'pipe', stderr: 'pipe' });
  const [out, err, code] = await Promise.all([new Response(child.stdout).text(), new Response(child.stderr).text(), child.exited]);
  if (code) throw Error(`Capacity153 ${args[0]}: ${err || out}`);
  return out;
}
async function evaluate(code: string) { return JSON.parse(await browser('eval', '-b', Buffer.from(code).toString('base64'))); }
async function click(name: string) {
  await browser('snapshot', '-i');
  await browser('find', 'role', 'button', 'click', '--name', name, '--exact');
}
async function request(path: string, body?: object) {
  const response = await fetch(server.url.origin + path, {
    method: body ? 'POST' : 'GET', headers: { cookie: owner.client.cookie,
      ...(body ? { origin: server.url.origin, 'content-type': 'application/json' } : {}) },
    ...(body ? { body: JSON.stringify(body) } : {})
  });
  return { status: response.status, data: await response.json() };
}
async function open(path: string) {
  await browser('open', server.url.origin + '/__auth');
  await browser('open', server.url.origin + path);
}
beforeAll(async () => {
  if (!enabled) return;
  const target = new URL(Bun.env.DATABASE_URL ?? '');
  if (target.hostname !== '127.0.0.1' || !isDedicatedTestDatabasePort(target.port) || !isDedicatedTestDatabasePath(target.pathname) || target.search)
    throw Error('Use only the authorized local acceptance database.');
  await verifyMount();
  evidence = await mkdtemp('/tmp/ossie-media-capacity153-evidence-');
  await Bun.write(join(evidence, 'mount-proof.json'), await readFile(join(Bun.env.OSSIE_CAPACITY_OUTER_ROOT!, 'mount-proof.json')));
  fixture = createHttpFixture({ storageRoot: storage }, { schemaPrefix: 'ossie_media_capacity153' });
  await fixture.setup();
  owner = await fixture.signup('capacity153-author'); org = await fixture.organization(owner.client, 'capacity153-organization');
  project = (await fixture.request(`/api/organizations/${org}/projects`, owner.client,
    { name: 'Capacity153 Project', slug: 'capacity153-project' })).data.project.id;
  let api: ReturnType<typeof createApi>;
  const dist = resolve('apps/portal/dist');
  server = Bun.serve({ hostname: '127.0.0.1', port: 0, async fetch(req) {
    const path = new URL(req.url).pathname;
    if (path === '/__auth') return new Response('Synthetic session installed.',
      { headers: { 'Set-Cookie': `${owner.client.cookie}; Path=/; HttpOnly; SameSite=Lax` } });
    if (path.startsWith('/api/')) {
      const response = await api(req);
      const upload=path.match(/\/media\/uploads\/([^/]+)$/);
      if(upload)transport.push({method:req.method,operation:upload[1]!,status:response.status,data:await response.clone().json()});
      return response;
    }
    if (/^\/(assets|brand)\/[a-zA-Z0-9_.-]+$/.test(path)) return new Response(Bun.file(dist + path));
    return new Response(Bun.file(join(dist, 'index.html')), { headers: { 'Content-Type': 'text/html' } });
  } });
  api = createApi(fixture.db, server.url.origin, { storageRoot: storage });
});
afterAll(async()=>{
  if(!enabled)return;
  try { if(browserStarted)await browser('close'); } finally {
    server?.stop(true);await fixture?.teardown();
  }
  console.info('Closed capacity153 fixture',JSON.stringify({schema:fixture?.schema,storage,evidence,session}));
});

async function verifyMount() {
  storage = Bun.env.OSSIE_CAPACITY_MEDIA_ROOT ?? '';
  if (Bun.env.OSSIE_BROWSER_ACCEPTANCE !== '1' || !/^\/tmp\/ossie-media-capacity153-runtime-[a-zA-Z0-9]{6}\/media$/.test(storage))
    throw Error('Capacity acceptance requires the reviewed owned namespace driver.');
  const info = await lstat(storage);
  if (!info.isDirectory() || info.isSymbolicLink() || (info.mode & 0o777) !== 0o700) throw Error('Expected private media directory.');
  for (const [name, parent] of [['user', Bun.env.OSSIE_CAPACITY_PARENT_USER_NS], ['mnt', Bun.env.OSSIE_CAPACITY_PARENT_MOUNT_NS]]) {
    if (!parent || await readlink(`/proc/self/ns/${name}`) === parent) throw Error('Expected distinct private namespaces.');
  }
  const row = (await readFile('/proc/self/mountinfo', 'utf8')).split('\n').find(line => line.split(' ')[4] === storage);
  if (!row?.includes(' - tmpfs ') || !['nosuid', 'nodev', 'noexec'].every(flag => row.includes(flag)) || /\b(shared|master):/.test(row))
    throw Error('Expected exact private tmpfs mount.');
  const fs = await statfs(storage);
  if (fs.type !== 0x01021994 || fs.bsize * fs.blocks !== 8388608) throw Error('Expected bounded 8MiB tmpfs.');
}
async function upload(operation: string, bytes: Uint8Array, filename: string) {
  const response = await fetch(`${server.url.origin}/api/projects/${project}/media/uploads/${operation}?filename=${encodeURIComponent(filename)}`, {
    method: 'POST', headers: { cookie: owner.client.cookie, origin: server.url.origin, 'content-type': 'image/png' }, body: new Uint8Array(bytes)
  });
  return { status: response.status, data: await response.json() };
}
async function pin(id: string) {
  return {
    content: await fixture.db`SELECT * FROM contents WHERE id=${id}`,
    draft: await fixture.db`SELECT * FROM content_drafts WHERE content_id=${id}`,
    history: await fixture.db`SELECT * FROM content_history WHERE content_id=${id} ORDER BY revision`,
    contentAudit: await fixture.db`SELECT * FROM audit_events WHERE target_id=${id} ORDER BY id`,
    project: (await fixture.db`SELECT * FROM projects WHERE id=${project}`)[0],
    media: await fixture.db`SELECT * FROM media_assets WHERE project_id=${project} ORDER BY id`,
    operations: await fixture.db`SELECT * FROM media_upload_operations WHERE project_id=${project} ORDER BY operation_id`,
    mediaAudit: await fixture.db`SELECT * FROM audit_events WHERE operation='media.uploaded' AND target_id=${project} ORDER BY id`,
    references: await fixture.db`SELECT * FROM media_references WHERE project_id=${project} ORDER BY asset_id,reference_kind,reference_id`,
    publications: await fixture.db`SELECT * FROM document_publications WHERE content_id=${id}`,
    links: await fixture.db`SELECT * FROM document_links WHERE content_id=${id}`
  };
}
async function seed() {
  const bytes = await sharp({ create: { width: 240, height: 180, channels: 4, background: '#6C4DF6' } }).png().toBuffer();
  const result = await upload(crypto.randomUUID(), bytes, 'protected153.png');
  expect(result.status).toBe(201);
  const asset = result.data.asset.id as string;
  const bootstrap = buildCaptureDraft('document', 'Protected Document153', 'Capacity conservation', [
    { assetId: asset, width: 240, height: 180, instruction: 'Protected Step153', altText: 'Protected original153', sourceUrl: null, click: { x: .3, y: .4 } }
  ]);
  const auth = (await fixture.db`SELECT s.id::text,user_id::text,u.name,u.email,active_organization_id::text
    FROM sessions s JOIN users u ON u.id=s.user_id WHERE user_id=${owner.userId} AND kind='portal'`)[0] as Session;
  const created = await fixture.db.begin(tx => createContent(tx, auth, { id: project, organizationId: org }, bootstrap, 'capture', [asset]));
  const id = created.content.id as string;
  const initial = await pin(id), canonical = decodeDraft(new Uint8Array(initial.draft[0].encoded_state));
  const published = await request(`/api/contents/${id}/publication-operations/${crypto.randomUUID()}`, {
    generation: 1, revision: initial.draft[0].revision, draftDigest: createHash('sha256').update(JSON.stringify(canonical)).digest('hex')
  });
  expect(published.status).toBe(200);
  expect((await request(`/api/contents/${id}/link-operations/${crypto.randomUUID()}`, {
    publicationId: published.data.operation.publication.id, name: 'Protected153', slug: 'protected153', expiresAt: null
  })).status).toBe(200);
  return { id, asset, bytes, before: await pin(id) };
}
async function protectedBytes(asset: string, expected: Uint8Array) {
  for (const path of [`/api/projects/${project}/media/${asset}/original`,
    `/api/public/links/capacity153-organization/capacity153-project/protected153/media/${asset}/original`]) {
    const response = await fetch(server.url.origin + path, path.startsWith('/api/public/') ? {} : { headers: { cookie: owner.client.cookie } });
    expect(response.status).toBe(200);
    expect(Array.from(new Uint8Array(await response.arrayBuffer()))).toEqual(Array.from(expected));
  }
}
async function keyboard(name: string) {
  const snapshot = await browser('snapshot', '-i');
  const ref = snapshot.split('\n').find(line => line.includes(`button \"${name}\"`))?.match(/\bref=(\w+)/)?.[1];
  if (!ref) throw Error(`Missing native ${name}: ${snapshot}`);
  await browser('focus', `@${ref}`);
  const state = await evaluate(`(()=>{const b=document.activeElement,r=b.getBoundingClientRect(),hit=document.elementFromPoint(r.x+r.width/2,r.y+r.height/2);return {name:b.getAttribute('aria-label')||b.textContent.trim(),disabled:b.disabled,height:r.height,width:r.width,visible:r.top>=0&&r.bottom<=innerHeight&&r.left>=0&&r.right<=innerWidth,hit:b===hit||b.contains(hit)}})()`);
  expect(state).toMatchObject({ name, disabled: false, visible: true, hit: true });
  expect(state.height).toBeGreaterThanOrEqual(44);
  await Bun.write(join(evidence, `focus-${name.replaceAll(' ', '-')}.json`), JSON.stringify(state));
  await browser('press', 'Enter');
}
async function shot(name: string) {
  await browser('snapshot', '-i');
  await browser('screenshot', join(evidence, `${name}.png`));
}
native('real bounded ENOSPC retains upload and recovers exactly one asset with the same operation', async () => {
  const s = await seed(), filename = 'capacity153-new.png';
  transport.length = 0;
  const bytes = await sharp({ create: { width: 240, height: 180, channels: 4, background: '#098A76' } }).png().toBuffer();
  expect(createHash('sha256').update(bytes).digest('hex')).not.toBe(createHash('sha256').update(s.bytes).digest('hex'));
  const input = join(evidence, filename); await Bun.write(input, bytes);
  const live = await readdir(storage), baselineFiles = new Map(await Promise.all(live.map(async key => [key, await readFile(join(storage, key))] as const)));
  const filler = join(storage, '.owned-filler153');
  try {
    const file = await openFile(filler, 'wx', 0o600);
    let written = 0, code = '';
    try {
      // Page-sized writes exhaust residual space too; tiny PNGs must not fit after
      // a large-chunk ENOSPC. No writes can exceed the mount bound plus one page.
      while (written <= 8388608) {
        try { written += (await file.write(Buffer.alloc(4096))).bytesWritten; }
        catch (error) { code = (error as NodeJS.ErrnoException).code ?? ''; if (code !== 'ENOSPC') throw error; break; }
      }
    } finally { await file.close(); }
    expect(code).toBe('ENOSPC'); expect(written).toBeLessThanOrEqual(8388608);
    const exhausted = await statfs(storage); expect(exhausted.bavail).toBe(0);
    await Bun.write(join(evidence, 'capacity.json'), JSON.stringify({ code, written, exhausted }, null, 2));
    await protectedBytes(s.asset, s.bytes);
    await browser('set', 'viewport', '1280', '800');
    await open(`/projects/${project}?view=media`);
    await browser('wait', '--fn', `Array.from(document.querySelectorAll('button')).some(b=>b.getAttribute('aria-label')==='Upload files'&&!b.disabled)`);
    await click('Upload files');
    const snapshot = await browser('snapshot');
    const inputRef = snapshot.split('\n').find(line => line.includes('Choose images to upload'))?.match(/\bref=(\w+)/)?.[1];
    if (!inputRef) throw Error(`Missing native file input: ${snapshot}`);
    await browser('upload', `@${inputRef}`, input);
    await browser('wait', '--text', 'The result is unconfirmed. Check upload status before retrying.');
    await shot('unknown-1280');
    const failed = transport.find(row => row.method === 'POST' && row.status === 503)!;
    expect(failed.data).toEqual({ error: 'Ossie could not complete this request. Try again.' });
    expect(failed.operation).toMatch(/^[0-9a-f-]{36}$/);
    expect(await pin(s.id)).toEqual(s.before);
    const reserved = await fixture.db`SELECT storage_key FROM media_file_cleanup ORDER BY storage_key`;
    expect(reserved.length).toBe(2);
    const keys = reserved.map((row: {storage_key: string}) => row.storage_key);
    expect(keys.every((key: string) => !live.includes(key))).toBe(true);
    const partial = (await readdir(storage)).filter(key => key !== '.owned-filler153' && !live.includes(key));
    expect(partial.length).toBeLessThanOrEqual(2); expect(partial.every(key => keys.includes(key))).toBe(true);
    await Bun.write(join(evidence, 'failed-reservations.json'), JSON.stringify({ reserved, partial }));
    expect(await evaluate(`Array.from(document.querySelectorAll('[role=dialog] button')).find(b=>b.textContent.trim()==='Done').disabled`)).toBe(true);
    expect(await evaluate(`Array.from(document.querySelectorAll('[role=dialog] button')).some(b=>b.textContent.trim()==='Retry file')`)).toBe(false);
    await browser('press', 'Escape'); expect(await evaluate(`!!document.querySelector('[role=dialog]')`)).toBe(true);
    await browser('set', 'viewport', '390', '844');
    await browser('wait', '--fn', `(()=>{const d=document.querySelector('[role=dialog]');if(!d)return false;const r=d.getBoundingClientRect();return r.left>=0&&r.right<=390&&r.top>=0&&r.bottom<=844&&document.documentElement.scrollWidth<=390&&!d.getAnimations({subtree:true}).some(a=>a.playState==='running'||a.pending)})()`);
    await shot('unknown-390');
    expect(await evaluate(`document.querySelector('[role=dialog]').textContent.includes(${JSON.stringify(filename)})`)).toBe(true);
    await keyboard('Check upload status');
    await browser('wait', '--text', 'No upload was committed. You can retry this file with the same operation identity.');
    expect(transport.filter(row => row.method === 'GET').at(-1)).toMatchObject({ operation: failed.operation, status: 200, data: { asset: null } });
    expect(await fixture.db`SELECT storage_key FROM media_file_cleanup ORDER BY storage_key`).toEqual(reserved);
    expect(await pin(s.id)).toEqual(s.before); await shot('absence-390');
    await unlink(filler); expect((await statfs(storage)).bavail).toBeGreaterThan(0);
    await keyboard('Retry file'); await browser('wait', '--text', 'Added to Media Library');
    expect(transport.filter(row => row.method === 'POST' && row.operation === failed.operation && row.status === 503).length).toBe(1);
    expect(transport.filter(row => row.method === 'POST' && row.operation === failed.operation && row.status === 201).length).toBe(1);
    const successful = transport.find(row => row.method === 'POST' && row.operation === failed.operation && row.status === 201)!;
    expect(successful.operation).toBe(failed.operation); expect(successful.data.duplicate).toBe(false);
    const after = await pin(s.id);
    for (const key of ['content','draft','history','contentAudit','references','publications','links'] as const) expect(after[key]).toEqual(s.before[key]);
    expect(after.project.revision).toBe(s.before.project.revision + 1);
    expect({ ...after.project, revision: s.before.project.revision, updated_at: s.before.project.updated_at }).toEqual(s.before.project);
    expect(after.media.length).toBe(s.before.media.length + 1); expect(after.operations.length).toBe(s.before.operations.length + 1);
    expect(after.mediaAudit.length).toBe(s.before.mediaAudit.length + 1);
    for (const row of s.before.mediaAudit) expect(after.mediaAudit.find((item: {id: string}) => item.id === row.id)).toEqual(row);
    expect(after.mediaAudit.find((item: {id: string}) => !s.before.mediaAudit.some((old: {id: string}) => old.id === item.id))?.actor_id).toBe(owner.userId);
    expect(after.operations.find((item: {operation_id: string}) => item.operation_id === failed.operation)).toMatchObject({ actor_id: owner.userId, asset_id: successful.data.asset.id, duplicate: false });
    for (const row of s.before.media) expect(after.media.find((item: {id: string}) => item.id === row.id)).toEqual(row);
    for (const row of s.before.operations) expect(after.operations.find((item: {operation_id: string}) => item.operation_id === row.operation_id)).toEqual(row);
    const added = after.media.find((item: {id: string}) => item.id === successful.data.asset.id)!;
    expect(added.filename).toBe(filename);
    expect(added.sha256).toBe(createHash('sha256').update(bytes).digest('hex'));
    expect(Array.from(await readFile(join(storage, added.original_key)))).toEqual(Array.from(bytes));
    expect(await sharp(await readFile(join(storage, added.thumbnail_key))).metadata()).toMatchObject({ format: 'webp', width: 240, height: 180 });
    expect(await fixture.db`SELECT storage_key FROM media_file_cleanup ORDER BY storage_key`).toEqual(reserved);
    expect(await cleanupMediaFiles(fixture.db, mediaStorageConfig({ storageRoot: storage }))).toEqual({ removed: 2, failed: 0 });
    expect((await fixture.db`SELECT * FROM media_file_cleanup`).length).toBe(0);
    await protectedBytes(s.asset, s.bytes);
    for (const [key, original] of baselineFiles) expect(Array.from(await readFile(join(storage, key)))).toEqual(Array.from(original));
    expect((await readdir(storage)).sort()).toEqual([...live, added.original_key, added.thumbnail_key].sort());
    await shot('uploaded-390'); await keyboard('Done');
    for (let count = 0; count < 2; count++) expect((await request(`/api/projects/${project}/media/uploads/${failed.operation}`)).data.asset.id).toBe(added.id);
    expect(await upload(failed.operation, bytes, filename)).toMatchObject({ status: 200, data: { duplicate: false, asset: { id: added.id } } });
    expect(await pin(s.id)).toEqual(after); expect((await fixture.db`SELECT * FROM media_file_cleanup`).length).toBe(0);
    await Bun.write(join(evidence, 'transport.json'), JSON.stringify(transport, null, 2));
    await Bun.write(join(evidence, 'final-accounting.json'), JSON.stringify({ operation: failed.operation, asset: added.id, reservationsRemoved: 2, projectRevisionDelta: 1, mediaAuditDelta: 1, files: await readdir(storage) }, null, 2));
  } finally { await unlink(filler).catch(error => { if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error; }); }
}, 180_000);
