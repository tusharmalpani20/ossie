import {isDedicatedTestDatabasePath,isDedicatedTestDatabasePort} from './test-database-target';
import { beforeAll, afterAll, expect, test } from 'bun:test';
import { createHash } from 'node:crypto';
import { mkdtemp, readdir, rename, rm } from 'node:fs/promises';
import { resolve, join } from 'node:path';
import sharp from 'sharp';
import * as Y from 'yjs';
import { unzipSync, strFromU8 } from 'fflate';
import { buildCaptureDraft, createId, decodeDraft, editDraftCover, editDocumentIcon,
  editDocumentMetadata, getDraftLabel } from '@ossie/shared';
import { createHttpFixture, type Client } from './http-test-fixture';
import { createApi } from './api';
import { createContent } from './content-store';
import { commitCollaborationUpdate, loadCollaborationDraft } from './collaboration-store';
import { newStorageKey, writeMediaFile } from './media-storage';
import type { Session } from './core';

// Actual compiled App → Shared Links → Details → Share Export. No live editor
// room/lease. Opt-in; build portal first, then run with private .env.local.
const enabled = Bun.env.OSSIE_BROWSER_ACCEPTANCE === '1';
const native = enabled ? test : test.skip;
const storage = { storageRoot: '', maxFileBytes: 1024 * 1024 };
const fixture = createHttpFixture(storage, { schemaPrefix: 'ossie_share_mounted_121' });
const sha = (value: string | Uint8Array) => createHash('sha256').update(value).digest('hex');
const session = `ossie-document-share-${crypto.randomUUID().slice(0,8)}`;
let evidence: string, downloads: string, auth: Client, server: ReturnType<typeof Bun.serve>;
let owner: Awaited<ReturnType<typeof fixture.signup>>, member: typeof owner;
let projectId: string, contentId: string, publicationId: string;
let cover: { id: string; key: string; bytes: Uint8Array };
let holdDownloadCheck=false, downloadChecks=0;const heldDownloadChecks:Array<()=>void>=[];
async function browser(...args: string[]) {
  const child=Bun.spawn(['agent-browser','--session',session,'--download-path',downloads,...args],{stdout:'pipe',stderr:'pipe'});
  const [out,err,code]=await Promise.all([new Response(child.stdout).text(),new Response(child.stderr).text(),child.exited]);
  if(code){if(args[0]==='wait') {const diagnostic=Bun.spawn(['agent-browser','--session',session,'snapshot','-i'],{stdout:'pipe',stderr:'pipe'});await Bun.write(join(evidence,'wait-failure-snapshot.txt'),await new Response(diagnostic.stdout).text());await diagnostic.exited;}throw Error(`Browser ${args[0]} failed: ${err||out}`);}return out;
}
async function evaluate(code: string) { return JSON.parse(await browser('eval','-b',Buffer.from(code).toString('base64'))); }
async function ref(role: string,name: string) {
  const snapshot=await browser('snapshot','-i');
  const line=snapshot.split('\n').find(line=>line.includes(`${role} ${JSON.stringify(name)}`));
  const value=line?.match(/ref=(\w+)/)?.[1];if(!value)throw Error(`Missing ${role} ${name}: ${snapshot}`);return `@${value}`;
}
async function click(role: string,name: string) { await browser('click',await ref(role,name)); }
async function share(actor=owner.client) {
  auth=actor;await browser('open',`${server.url.origin}/__auth`);
  await browser('open',`${server.url.origin}/projects/${projectId}?view=links`);
  await browser('wait','--text','Private reporting label');await click('button',`${actor===owner.client?'Manage link':'Details'}: Private reporting label`);
  await browser('wait','--text','Share document');
  // Opening the shared dialog animates its controls; wait for the observed
  // tab to be enabled and settled before resolving its native click target.
  await browser('wait','--fn',`Array.from(document.querySelectorAll('[role=tab]')).some(e=>e.textContent==='Download'&&!e.disabled)`);
  await settled();await click('tab','Download');
  await browser('wait','.document-export-panel');
  await browser('wait','--fn',`!!document.querySelector('.document-export-panel [role=combobox]') && !document.querySelector('.document-export-panel [role=combobox]').disabled`);
}
async function settled() { await evaluate('Promise.all(document.getAnimations().filter(a=>a.effect?.getComputedTiming().iterations!==Infinity).map(a=>a.finished.catch(()=>{}))).then(()=>true)'); }
async function capture(label: string) {
  for(const width of [1280,390,320]) {
    await browser('set','viewport',String(width),'844');await settled();
    expect(await evaluate('document.documentElement.scrollWidth<=innerWidth')).toBe(true);
    await browser('screenshot',join(evidence,`${label}-${width}.png`));
    const structure=await evaluate(`(() => {const selectors={dialog:'.document-share-dialog',body:'.document-share-body',footer:'.document-share-footer'};return Object.fromEntries(Object.entries(selectors).map(([name,selector])=>{const e=document.querySelector(selector);if(!e)return[name,null];const c=getComputedStyle(e);return[name,{bounds:e.getBoundingClientRect().toJSON(),position:c.position,top:c.top,bottom:c.bottom,height:c.height,maxHeight:c.maxHeight,overflow:c.overflow,transform:c.transform,scrollTop:e.scrollTop,scrollHeight:e.scrollHeight,clientHeight:e.clientHeight}]}));})()`);
    await Bun.write(join(evidence,`${label}-${width}-structure.json`),JSON.stringify(structure,null,2));
    const target=await evaluate(`Array.from(document.querySelectorAll('.document-export-panel button')).find(e=>!e.disabled&&/^(Download|Prepare)/.test(e.textContent))?.textContent??Array.from(document.querySelectorAll('.document-export-panel button')).find(e=>!e.disabled&&e.textContent==='Try again')?.textContent??null`);
    if(target) {
      // Initialize at the observed modal heading; all traversal thereafter is
      // actual trusted native Tab input, with no scrolling or focus correction.
      await browser('focus','[role=dialog] [data-slot=dialog-title]');
      const sequence=[];let reached=false;
      for(let step=0;step<60;step++) {
        await browser('press','Tab');await settled();
        const current=await evaluate('(() => {const e=document.activeElement,b=e.getBoundingClientRect(),body=e.closest(".document-share-body")?.getBoundingClientRect(),footer=document.querySelector(".document-share-footer")?.getBoundingClientRect();return {bodyBounds:body?.toJSON(),footerBounds:footer?.toJSON(),withinBody:!!body&&b.left>=body.left&&b.right<=body.right&&b.top>=body.top&&b.bottom<=body.bottom&&(!footer||b.bottom<=footer.top),name:e.textContent,tag:e.tagName,role:e.getAttribute("role"),bounds:b.toJSON(),inDialog:!!e.closest("[role=dialog]"),visible:b.width>0&&b.height>0&&b.left>=0&&b.right<=innerWidth&&b.top>=0&&b.bottom<=innerHeight};})()');
        sequence.push(current);expect(current.inDialog).toBe(true);
        if(current.tag==='BUTTON'&&current.name===target){reached=true;await Bun.write(join(evidence,`${label}-${width}-native-tab.json`),JSON.stringify({target,reached,sequence},null,2));await browser('screenshot',join(evidence,`${label}-${width}-native-tab.png`));expect(current.visible).toBe(true);expect(current.withinBody).toBe(true);break;}
      }
      await Bun.write(join(evidence,`${label}-${width}-native-tab.json`),JSON.stringify({target,reached,sequence},null,2));expect(reached).toBe(true);
      await browser('screenshot',join(evidence,`${label}-${width}-native-tab.png`));
    }
  }
  await browser('set','viewport','1280','844');await settled();
}
async function inspect(args: string[]) {
  const child=Bun.spawn(args,{stdout:'pipe',stderr:'pipe'});
  const [out,err,code]=await Promise.all([new Response(child.stdout).text(),new Response(child.stderr).text(),child.exited]);
  if(code)throw Error(`Artifact inspection failed: ${err}`);return out;
}
async function pin() {
  const rows: Record<string,string>={};
  for(const {tablename} of await fixture.db`SELECT tablename FROM pg_tables WHERE schemaname=${fixture.schema} ORDER BY tablename`) {
    if(!/^[a-z0-9_]+$/.test(tablename))throw Error('Invalid owned table');
    const value=await fixture.db.unsafe(`SELECT coalesce(jsonb_agg(value ORDER BY value::text),'[]'::jsonb)::text AS value FROM (SELECT to_jsonb(t) AS value FROM "${tablename}" t) source`);rows[tablename]=sha(value[0].value);
  }
  const files:Record<string,string>={};
  for(const name of (await readdir(storage.storageRoot,{recursive:true})).sort()) {const file=Bun.file(join(storage.storageRoot,name));if(await file.exists())files[name]=sha(await file.bytes());}
  return {rows,files};
}
beforeAll(async()=>{
  if(!enabled)return;
  // Dedicated E2E databases and the legacy rebuild DB both use this suite's UUID schema.
  const target=new URL(Bun.env.DATABASE_URL??'http://missing');
  if(!['postgres:','postgresql:'].includes(target.protocol)||target.hostname!=='127.0.0.1'||!isDedicatedTestDatabasePort(target.port)||!isDedicatedTestDatabasePath(target.pathname)||target.search)throw Error('Use an approved loopback test database.');
  storage.storageRoot=await mkdtemp('/tmp/ossie-share-media-121-');
  evidence=await mkdtemp('/tmp/ossie-share-evidence-121-');downloads=await mkdtemp('/tmp/ossie-share-downloads-121-');await fixture.setup();
  owner = await fixture.signup('export-current-owner');
  const organizationId = await fixture.organization(owner.client, 'export-current-organization');
  const project = await fixture.request(`/api/organizations/${organizationId}/projects`, owner.client,
    { name: 'Current export sources', slug: 'export-current-project' });
  expect(project.status).toBe(201);
  projectId = project.data.project.id as string;
  const sessionAuth = (await fixture.db`SELECT s.id::text,s.user_id::text,u.name,u.email,s.active_organization_id::text
    FROM sessions s JOIN users u ON u.id=s.user_id WHERE s.user_id=${owner.userId} AND s.kind='portal'`)[0] as Session;
  async function asset(label: string, width: number, height: number, color: string) {
    const bytes = await sharp({ create: { width, height, channels: 3, background: color } }).png().toBuffer();
    const id = createId(), key = newStorageKey(), thumbnail = newStorageKey();
    await writeMediaFile(storage, key, bytes);
    await writeMediaFile(storage, thumbnail, await sharp(bytes).webp().toBuffer());
    await fixture.db`INSERT INTO media_assets(id,project_id,creator_id,filename,title,mime_type,width,height,byte_size,sha256,original_key,thumbnail_key)
      VALUES(${id},${projectId},${owner.userId},${`${label}.png`},${label},'image/png',${width},${height},${bytes.length},${sha(bytes)},${key},${thumbnail})`;
    return { id, key, bytes };
  }
  const image = await asset('Instruction original', 96, 48, '#225599');
  cover = await asset('Publication cover original', 120, 60, '#f753a4');
  const seed = buildCaptureDraft('document', 'Published procedure', 'Frozen published summary', [{ assetId: image.id,
    width: 96, height: 48, instruction: 'Inspect the blue control', altText: 'Blue instruction image',
    sourceUrl: 'https://example.test/literal', click: { x: .5, y: .5 } }]);
  const doc = new Y.Doc();
  try {
    Y.applyUpdate(doc, seed.state);
    expect(editDraftCover(doc, null, { assetId: cover.id, altText: 'Distinct published pink cover' }, {})).toBe(true);
    expect(editDocumentIcon(doc, null, '👩🏽‍💻', {})).toBe(true);
    expect(editDocumentMetadata(doc, { locale: 'en', tags: [] }, { locale: 'hi-IN', tags: ['Published tag'] }, {})).toBe(true);
    seed.state = Y.encodeStateAsUpdate(doc); seed.canonical = decodeDraft(seed.state);
  } finally { doc.destroy(); }
  const created = await fixture.db.begin(tx => createContent(tx, sessionAuth, { id: projectId, organizationId }, seed, 'capture', [image.id, cover.id]));
  contentId = created.content.id as string; const id = contentId, base = `/api/contents/${id}/exports`;
  const published = await fixture.request(`/api/contents/${id}/publication-operations/${crypto.randomUUID()}`, owner.client,
    { generation: 1, revision: 1, draftDigest: sha(JSON.stringify(seed.canonical)) });
  expect(published.status).toBe(200);
  publicationId = published.data.operation.publication.id as string;
  const current = await loadCollaborationDraft(fixture.db, sessionAuth, id, 1), update = new Y.Doc();
  try {
    Y.applyUpdate(update, current.state); const vector = Y.encodeStateVector(update);
    expect(editDraftCover(update, { assetId: cover.id, altText: 'Distinct published pink cover' }, null, {})).toBe(true);
    expect(editDocumentIcon(update, '👩🏽‍💻', '🐙', {})).toBe(true);
    expect(editDocumentMetadata(update, { locale: 'hi-IN', tags: ['Published tag'] }, { locale: 'fr', tags: ['Current tag'] }, {})).toBe(true);
    const title = getDraftLabel(update, { type: 'draft', field: 'title' });
    update.transact(() => { title.delete(0, title.length); title.insert(0, 'Current unpublished procedure'); }, {});
    const saved = await commitCollaborationUpdate(fixture.db, sessionAuth, id, 1, Y.encodeStateAsUpdate(update, vector), 1, undefined, storage);
    expect(saved.changed).toBe(true); expect(saved.revision).toBe(2);
  } finally { update.destroy(); }
  member = await fixture.signup('export-current-member');
  await fixture.db`INSERT INTO organization_memberships(organization_id,user_id,role) VALUES(${organizationId},${member.userId},'member')`;
  expect((await fixture.request(`/api/projects/${projectId}/members`, owner.client, { userId: member.userId })).status).toBe(200);
  const review = await fixture.request(`${base}/review`, member.client);
  expect(review.status).toBe(200); expect(review.data.publication.id).toBe(publicationId);
  expect(review.data.publication.title).toBe('Published procedure');
  expect(review.data.draft.title).toBe('Current unpublished procedure');
  expect(review.data.draft.source.revision).toBe(2);
  expect((await fixture.request(`/api/contents/${contentId}/link-operations/${crypto.randomUUID()}`,owner.client,
    {publicationId,name:'Private reporting label',slug:'portable-procedure',expiresAt:null})).status).toBe(200);
  expect((await fixture.request('/api/organizations/select',member.client,{organizationId})).status).toBe(200);
  const dist=resolve('apps/portal/dist');if(!await Bun.file(`${dist}/index.html`).exists())throw Error('Build portal first');
  let api:ReturnType<typeof createApi>;
  server=Bun.serve({hostname:'127.0.0.1',port:0,async fetch(req){const path=new URL(req.url).pathname;
    if(path==='/__auth')return new Response('Synthetic session installed.',{headers:{'Set-Cookie':`${auth.cookie}; Path=/; HttpOnly; SameSite=Lax`}});
    if(path.startsWith('/api/')){const response=await api(req);if(holdDownloadCheck&&req.method==='GET'&&path===`/api/contents/${contentId}/exports/review`){downloadChecks++;await new Promise<void>(resolve=>heldDownloadChecks.push(resolve));}return response;}
    if(/^\/(assets|brand)\/[a-zA-Z0-9_.-]+$/.test(path))return new Response(Bun.file(`${dist}${path}`));
    return new Response(Bun.file(`${dist}/index.html`),{headers:{'Content-Type':'text/html'}});
  }});api=createApi(fixture.db,server.url.origin,storage);
  console.info('Document Share mounted started',JSON.stringify({schema:fixture.schema,media:storage.storageRoot,evidence,downloads,session}));
},60000);
afterAll(async()=>{if(!enabled)return;holdDownloadCheck=false;for(const release of heldDownloadChecks.splice(0))release();try{await browser('close');}finally{server?.stop(true);try{await fixture.teardown();}finally{if(storage.storageRoot)await rm(storage.storageRoot,{recursive:true,force:true});if(downloads)await rm(downloads,{recursive:true,force:true});}}console.info('Document Share mounted closed',JSON.stringify({schema:fixture.schema,media:storage.storageRoot,evidence,downloads,session}));});
async function format(name: 'PDF'|'HTML'|'Markdown') {
  const snapshot=await browser('snapshot','-i');
  const line=snapshot.split('\n').find(line=>line.includes(`button "${name}"`));
  const target=line?.match(/ref=(\w+)/)?.[1];if(!target)throw Error(`Format missing: ${snapshot}`);
  await browser('click',`@${target}`);
  await browser('wait','--fn',`Array.from(document.querySelectorAll('.document-share-dialog button')).some(b=>b.getAttribute('aria-label')==='Download ${name==='PDF'?'PDF':name+' ZIP'}'&&!b.disabled)`);
}
async function sourceDraft() {
  await click('combobox','Version');await browser('wait','--text','Saved draft');await click('option','Saved draft');
  await browser('wait','--text','Includes saved changes only.');
}
async function prepare(name: 'PDF'|'HTML'|'Markdown') {
  const filename = `prepared-${crypto.randomUUID()}.${name==='PDF'?'pdf':'zip'}`, path = join(downloads, filename);
  // Keep native Enter downloads in the same owned directory after CLI interception.
  await browser('download',await ref('button',`Download ${name==='PDF'?'PDF':name+' ZIP'}`),path);
  await rename(path, join(evidence, filename));
  await browser('wait','--text',`Your ${name} file is ready`,'--timeout','60000');
  await browser('wait','--fn',`Array.from(document.querySelectorAll('.document-share-dialog button')).some(b=>b.getAttribute('aria-label')==='Download ${name==='PDF'?'PDF':name+' ZIP'}'&&!b.disabled)`);
}
async function artifact(path: string, retained: boolean, kind: 'pdf'|'html'|'markdown') {
  const bytes=await Bun.file(path).bytes(),title=retained?'Published procedure':'Current unpublished procedure';
  if(kind==='pdf') {
    expect(Buffer.from(bytes).toString('latin1')).toStartWith('%PDF-');
    const text=await inspect(['pdftotext',path,'-']);expect(text).toContain(title);expect(text).toContain(retained?'👩🏽‍💻':'🐙');expect(text).toContain('Inspect the blue control');
    expect(Buffer.from(bytes).toString('latin1')).toContain(`/Lang (${retained?'hi-IN':'fr'})`);
    const images=await inspect(['pdfimages','-list',path]);expect(images).toMatch(/image\s+96\s+48/);expect(/image\s+120\s+60/.test(images)).toBe(retained);
    await inspect(['pdftoppm','-scale-to','1000','-png',path,join(evidence,`${retained?'publication':'draft'}-pdf-page`)]);
  } else {
    const files=unzipSync(bytes),text=strFromU8(files[kind==='html'?'index.html':'guide.md']!);
    expect(text).toContain(title);expect(text).toContain(retained?'👩🏽‍💻':'🐙');expect(text).toContain(retained?'Publication published':'Unpublished saved Draft');
    expect(kind==='html'?text:strFromU8(files['README.txt']!)).toContain(retained?'hi-IN':'fr');
    const media=Object.entries(files).filter(([name])=>name.startsWith('media/'));expect(media.length).toBe(retained?2:1);
    expect(media.some(([,value])=>sha(value)===sha(cover.bytes))).toBe(retained);
  }
}
native('actual Member Share download preserves retained Publication and explicitly reviewed saved Draft; format selection never downloads',async()=>{
  await share(member.client);await capture('member-export-default');
  expect(await evaluate('document.querySelector(".document-export-panel [role=combobox]").textContent')).toStartWith('Latest · ');
  const baseline=await pin();let count=(await readdir(downloads)).length;
  // Observe actual anchor creation without changing the implementation or bytes.
  await evaluate(`(() => {window.shareDownloads=[];document.addEventListener('click',event=>{const a=event.target.closest?.('a[download]');if(a)window.shareDownloads.push({filename:a.download,href:a.href});},true);return true;})()`);
  for(const retained of [true,false]) {
    if(!retained)await sourceDraft();
    for(const [kind,name] of [['pdf','PDF'],['html','HTML'],['markdown','Markdown']] as const) {
      await format(name);
      expect((await readdir(downloads)).length).toBe(0);
      expect((await evaluate('window.shareDownloads')).length).toBe(count);
      const path=join(evidence,`${retained?'publication':'draft'}-${kind}.${kind==='pdf'?'pdf':'zip'}`);
      await browser('download',await ref('button',`Download ${name==='PDF'?'PDF':name+' ZIP'}`),path);
      await browser('wait','--text','Download requested. Check your browser’s downloads.');
      await capture(`${retained?'publication':'draft'}-${kind}-ready`);
      count++;expect((await evaluate('window.shareDownloads')).length).toBe(count);
      expect(await Bun.file(path).exists()).toBe(true);await artifact(path,retained,kind);
      // The dedicated download command saves the actual browser download to
      // evidence; the default directory must remain empty throughout.
      expect((await readdir(downloads)).length).toBe(0);
    }
  }
  expect(await pin()).toEqual(baseline);await Bun.write(join(evidence,'read-only-pins.json'),JSON.stringify(baseline,null,2));
},240000);
native('actual Owner Share missing retained cover refuses partial output and permits explicit repair/retry',async()=>{
  await share();await format('HTML');const baseline=await pin();
  const original=join(storage.storageRoot,cover.key),moved=original+'.fixture-missing';await rename(original,moved);
  try {
    await click('button','Download HTML ZIP');await browser('wait','--text','A referenced image is unavailable. Review the selected Document source and its media.');
    expect(await evaluate('!!document.querySelector(".document-export-artifact-info")')).toBe(false);
    expect((await readdir(downloads)).length).toBe(0);await capture('missing-cover-error');
  }finally{await rename(moved,original);}
  await click('button','Try again');await browser('wait','--fn','!document.querySelector(".document-export-error")');await prepare('HTML');
  await capture('repaired-cover-ready');expect((await readdir(downloads)).length).toBe(0);expect(await pin()).toEqual(baseline);
},120000);
native('actual prepared Member output rechecks removed membership at native Download and clears private Share details',async()=>{
  await share(member.client);await format('HTML');await prepare('HTML');
  await fixture.db`DELETE FROM project_memberships WHERE project_id=${projectId} AND user_id=${member.userId}`;
  await click('button','Download HTML ZIP');
  await browser('wait','--fn','!document.querySelector(".document-export-panel")');
  expect((await readdir(downloads)).length).toBe(0);
  expect(await evaluate('!!document.querySelector("a[download]")')).toBe(false);
  const text=await evaluate('document.body.innerText');expect(text).not.toContain('Your HTML file is ready');expect(text).not.toContain('Published');
  expect((await fixture.request(`/api/contents/${contentId}/exports/review`,member.client)).status).toBe(404);
  await capture('member-access-removed');
},120000);

native('small export size stays nonzero with exact binary labels across ready formats and desktop/tablets', async () => {
    await browser('set', 'viewport', '1280', '800');
    await share();
    await format('Markdown');
    await prepare('Markdown');
    expect(await evaluate(`document.querySelector('.document-export-artifact-info').textContent`)).not.toContain('0.00 MB');
    const path = join(evidence, 'small-size-markdown.zip');
    await browser('download', await ref('button', 'Download Markdown ZIP'), path);
    const bytes = await Bun.file(path).bytes();
    expect(bytes.byteLength).toBeGreaterThan(0);
    expect(bytes.byteLength).toBeLessThan(1048576);
    const expected = bytes.byteLength < 1024 ? `${bytes.byteLength} B` : `${(bytes.byteLength / 1024).toFixed(1)} KiB`;
    expect(await evaluate(`document.querySelector('.document-export-artifact-info').textContent`)).toContain(expected);
    expect(Object.keys(unzipSync(bytes))).toContain('guide.md');
    for (const [width, height] of [[1280, 800], [768, 1024], [1024, 768]]) {
        await browser('set', 'viewport', String(width), String(height));
        await settled();
        expect(await evaluate(`document.querySelector('.document-export-artifact-info').textContent`)).toContain(expected);
        expect(await evaluate('document.documentElement.scrollWidth<=innerWidth')).toBe(true);
        await browser('scrollintoview', '.document-export-artifact-info');
        const visible = await evaluate(`(()=>{const p=document.querySelector('.document-export-artifact-info'),r=p.getBoundingClientRect(),b=document.querySelector('.document-share-body').getBoundingClientRect();return{visible:r.top>=b.top&&r.bottom<=b.bottom&&r.left>=0&&r.right<=innerWidth,text:p.textContent}})()`);
        expect(visible.visible).toBe(true);
        expect(visible.text).toContain(expected);
        const snapshot = await browser('snapshot');
        expect(snapshot).toContain(expected);
        expect(snapshot).toContain('Download Markdown ZIP');
        await Bun.write(join(evidence, `small-export-${width}-tree.txt`), snapshot);
        await browser('focus', await ref('button', 'Download Markdown ZIP'));
        await browser('press', 'Tab');
        expect(await evaluate("document.activeElement.getAttribute('aria-label')||document.activeElement.textContent.trim()")).toBe('Close');
        await browser('press', 'Shift+Tab');
        expect(await evaluate('document.activeElement.getAttribute("aria-label")')).toBe('Download Markdown ZIP');
        await browser('screenshot', join(evidence, `small-export-${width}.png`));
    }
    const sizes: any[] = [{ format: 'markdown', bytes: bytes.byteLength, label: expected }];
    for (const [kind, name] of [['html', 'HTML'], ['pdf', 'PDF']] as const) {
        await format(name);
        await prepare(name);
        const file = join(evidence, `small-size-${kind}.${kind === 'pdf' ? 'pdf' : 'zip'}`);
        await browser('download', await ref('button', `Download ${name === 'PDF' ? 'PDF' : name + ' ZIP'}`), file);
        const output = await Bun.file(file).bytes(), text = await evaluate(`document.querySelector('.document-export-artifact-info').textContent`), match = text.match(/ · ([\d.]+) (B|KiB|MiB|GiB|TiB|PiB)$/);
        expect(match).not.toBeNull();
        const units: Record<string, number> = { B: 1, KiB: 1024, MiB: 1048576, GiB: 1073741824, TiB: 1099511627776, PiB: 1125899906842624 }, value = Number(match![1]), unit = units[match![2]]!;
        expect(value).toBeGreaterThan(0);
        expect(Math.abs(value * unit - output.byteLength)).toBeLessThanOrEqual(match![2] === 'B' ? 0 : unit * .05 + 1);
        expect(output.byteLength).toBeGreaterThan(0);
        if (kind === 'pdf')
            expect(Buffer.from(output).toString('latin1')).toStartWith('%PDF-');
        else
            expect(Object.keys(unzipSync(output))).toContain('index.html');
        sizes.push({ format: kind, bytes: output.byteLength, label: match![0].slice(3) });
    }
    await Bun.write(join(evidence, 'small-export-size.json'), JSON.stringify(sizes, null, 2));
}, 90000);

// Native Enter dispatches the browser download without a queued browser wait.
// File completion is observed independently so the focus sample is passive.
native('native Markdown download keeps dialog focus and preserves a deliberate pending move',async()=>{
  const baseline=await pin(),traces:any[]=[];
  async function completed(before:Set<string>){const until=Date.now()+10000;while(Date.now()<until){for(const name of await readdir(downloads)){if(before.has(name)||name.endsWith('.crdownload'))continue;const file=Bun.file(join(downloads,name));if(await file.exists()&&file.size>0)return{file:join(downloads,name),bytes:await file.bytes()};}await Bun.sleep(20);}throw Error('Native download did not complete within10s');}
  async function focusTrace(){return evaluate(`new Promise(resolve=>{const frames=[],start=performance.now();function sample(){const e=document.activeElement,d=document.querySelector('[role=dialog]'),r=e.getBoundingClientRect();frames.push({tag:e.tagName,name:e.tagName==='BODY'?'':e.getAttribute('aria-label')||e.textContent.trim(),inside:!!d?.contains(e),open:!!d,windowFocused:document.hasFocus(),visible:e.matches(':focus-visible'),within:r.top>=0&&r.bottom<=innerHeight&&r.left>=0&&r.right<=innerWidth,sameChosen:e===window.__downloadChosen});if(performance.now()-start<3100)requestAnimationFrame(sample);else resolve(frames);}sample();})`);}
  async function readyDownload(width:number,height:number){await browser('set','viewport',String(width),String(height));await share();await format('Markdown');await prepare('Markdown');await browser('focus',await ref('button','Download Markdown ZIP'));expect(await evaluate("document.hasFocus()&&document.activeElement.getAttribute('aria-label')==='Download Markdown ZIP'")).toBe(true);}
  for(const[width,height]of[[1440,1000],[1024,768],[768,1024]]){
    await readyDownload(width,height);const before=new Set(await readdir(downloads)),completion=completed(before);void completion.catch(()=>{});
    await browser('press','Enter');const output=await completion;
    const files=unzipSync(output.bytes);expect(output.bytes.length).toBeGreaterThan(0);expect(strFromU8(files['guide.md']!)).toContain('Published');expect(strFromU8(files['guide.md']!)).toContain('Inspect the blue control');
    await Bun.write(join(evidence,'native-focus-'+width+'.zip'),output.bytes);
    await browser('wait','--text','Download requested. Check your browser’s downloads.');const frames=await focusTrace();traces.push({width,height,bytes:output.bytes.length,sha256:sha(output.bytes),frames});await Bun.write(join(evidence,'native-download-focus.json'),JSON.stringify(traces,null,2));
    expect([...new Set(frames.map((s:any)=>s.tag))]).toEqual(['BUTTON']);expect(frames.every((s:any)=>s.open&&s.inside&&s.windowFocused&&s.visible&&s.within&&s.name==='Download Markdown ZIP')).toBe(true);
    expect(await pin()).toEqual(baseline);
    // A repeated export may reuse its filename. Retain the completed bytes in
    // evidence, then clear this owned staging file before observing the next.
    await rm(output.file);
  }
  await readyDownload(1024,768);holdDownloadCheck=true;const before=new Set(await readdir(downloads)),completion=completed(before);void completion.catch(()=>{});const checks=downloadChecks;
  await browser('press','Enter');const until=Date.now()+4000;while(!heldDownloadChecks.length&&Date.now()<until)await Bun.sleep(10);expect(heldDownloadChecks.length).toBe(1);
  expect(await evaluate("document.activeElement.getAttribute('aria-disabled')")).toBe('true');await browser('press','Enter');expect(downloadChecks).toBe(checks+1);expect(new Set(await readdir(downloads))).toEqual(before);
  for(let n=0;n<5&&!(await evaluate("(document.activeElement.getAttribute('aria-label')||document.activeElement.textContent.trim())==='Close'"));n++)await browser('press','Tab');
  expect(await evaluate(`(()=>{window.__downloadChosen=document.activeElement;return (document.activeElement.getAttribute('aria-label')||document.activeElement.textContent.trim())==='Close'&&!!document.activeElement.closest('[role=dialog]')})()`)).toBe(true);
  holdDownloadCheck=false;for(const release of heldDownloadChecks.splice(0))release();const output=await completion;expect(Object.keys(unzipSync(output.bytes))).toContain('guide.md');await Bun.write(join(evidence,'native-focus-deliberate.zip'),output.bytes);
  const frames=await focusTrace();traces.push({case:'deliberate-pending-move',bytes:output.bytes.length,frames});await Bun.write(join(evidence,'native-download-focus.json'),JSON.stringify(traces,null,2));expect(frames.every((s:any)=>s.sameChosen&&s.inside&&s.windowFocused&&s.visible&&s.within)).toBe(true);expect(downloadChecks).toBe(checks+1);expect(await pin()).toEqual(baseline);
},90000);
