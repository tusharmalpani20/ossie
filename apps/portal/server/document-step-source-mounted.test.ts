import { afterAll, beforeAll, expect, test } from 'bun:test';
import { createHash } from 'node:crypto';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import sharp from 'sharp';
import * as Y from 'yjs';
import { buildCaptureDraft, decodeDraft } from '@ossie/shared';
import { HocuspocusProvider, HocuspocusProviderWebsocket } from '@hocuspocus/provider';
import { createContent } from './content-store';
import { createHttpFixture } from './http-test-fixture';
import { createCollaboration } from './collaboration';
import { createApi } from './api';
import type { Session } from './core';

// Current composed full App + real HTTP/SQL/Hocuspocus source scalar acceptance.
// A real old Publication is created before three explicit author edits; public
// reader navigation may emit analytics, rather than being called read-only.
const enabled = Bun.env.OSSIE_BROWSER_ACCEPTANCE === '1';
const native = enabled ? test : test.skip;
const session = `ossie-document-source150-${crypto.randomUUID().slice(0, 8)}`;
let storage: string, evidence: string, browserStarted = false;
let fixture: ReturnType<typeof createHttpFixture>;
let service: Awaited<ReturnType<typeof createCollaboration>>, server: ReturnType<typeof Bun.serve>;
let owner: Awaited<ReturnType<typeof fixture.signup>>, org: string, project: string;
const analytics: Array<{ status: number; body: unknown }> = [];

async function browser(...args: string[]) {
  browserStarted = true;
  const child = Bun.spawn(['agent-browser', '--session', session, ...args], { stdout: 'pipe', stderr: 'pipe' });
  const [out, err, code] = await Promise.all([new Response(child.stdout).text(), new Response(child.stderr).text(), child.exited]);
  if (code) throw Error(`Source150 ${args[0]}: ${err || out}`);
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
  if (target.hostname !== '127.0.0.1' || target.port !== '5432' || target.pathname !== '/ossie_rebuild' || target.search)
    throw Error('Use only the authorized local acceptance database.');
  storage = await mkdtemp('/tmp/ossie-document-source150-storage-');
  evidence = await mkdtemp('/tmp/ossie-document-source150-evidence-');
  fixture = createHttpFixture({ storageRoot: storage }, { schemaPrefix: 'ossie_document_source150' });
  await fixture.setup();
  owner = await fixture.signup('source150-author'); org = await fixture.organization(owner.client, 'source150-organization');
  project = (await fixture.request(`/api/organizations/${org}/projects`, owner.client,
    { name: 'Source150 Project', slug: 'source150-project' })).data.project.id;
  let api: ReturnType<typeof createApi>;
  const websocket = {
    open: (...args: any[]) => (service.adapter.websocket.open as any)(...args),
    message: (...args: any[]) => (service.adapter.websocket.message as any)(...args),
    close: (...args: any[]) => (service.adapter.websocket.close as any)(...args)
  };
  const dist = resolve('apps/portal/dist');
  server = Bun.serve({ hostname: '127.0.0.1', port: 0, websocket, async fetch(req, listener) {
    const path = new URL(req.url).pathname;
    if (path === '/__auth') return new Response('Synthetic session installed.',
      { headers: { 'Set-Cookie': `${owner.client.cookie}; Path=/; HttpOnly; SameSite=Lax` } });
    if (path.startsWith('/api/collaboration/')) return service.adapter.handleUpgrade(req, listener);
    if (path.startsWith('/api/')) {
      const body = req.method === 'POST' && path.endsWith('/analytics') ? await req.clone().json() : undefined;
      const response = await api(req);
      if (body) analytics.push({ body, status: response.status });
      return response;
    }
    if (/^\/(assets|brand)\/[a-zA-Z0-9_.-]+$/.test(path)) return new Response(Bun.file(dist + path));
    return new Response(Bun.file(join(dist, 'index.html')), { headers: { 'Content-Type': 'text/html' } });
  } });
  service = await createCollaboration(fixture.db, server.url.origin, { storageRoot: storage });
  api = createApi(fixture.db, server.url.origin, { storageRoot: storage }, service);
});
afterAll(async () => {
  if (!enabled) return;
  try { if (browserStarted) await browser('close'); } finally {
    try { await service?.close(); } finally {
      server?.stop(true);
      try { await fixture?.teardown(); } finally { if (storage) await rm(storage, { recursive: true, force: true }); }
    }
  }
  console.info('Closed source150 fixture', JSON.stringify({ schema: fixture?.schema, storage, evidence, session }));
});

async function capturedDocument() {
  const bytes = await sharp({ create: { width: 800, height: 600, channels: 4, background: '#6C4DF6' } }).png().toBuffer();
  const uploaded = await fetch(`${server.url.origin}/api/projects/${project}/media/uploads/${crypto.randomUUID()}?filename=source150.png`, {
    method: 'POST', headers: { cookie: owner.client.cookie, origin: server.url.origin, 'content-type': 'image/png' }, body: bytes
  });
  expect(uploaded.status).toBe(201); const asset = (await uploaded.json()).asset.id as string;
  const bootstrap = buildCaptureDraft('document', 'Current source Document150', 'Current inspector source acceptance', [
    { assetId: asset, width: 800, height: 600, instruction: 'Source Screen150', altText: 'Synthetic screenshot150',
      sourceUrl: 'https://example.test/original150', click: { x: .2, y: .3 } },
    { assetId: asset, width: 800, height: 600, instruction: 'Other Screen150', altText: 'Second screenshot150',
      sourceUrl: 'https://example.test/other150', click: { x: .4, y: .5 } }
  ]);
  const auth = (await fixture.db`SELECT s.id::text,user_id::text,u.name,u.email,active_organization_id::text
    FROM sessions s JOIN users u ON u.id=s.user_id WHERE user_id=${owner.userId} AND kind='portal'`)[0] as Session;
  const created = await fixture.db.begin(tx => createContent(tx, auth, { id: project, organizationId: org }, bootstrap, 'capture', [asset]));
  const media = (await fixture.db`SELECT original_key,thumbnail_key FROM media_assets WHERE id=${asset}`)[0];
  if (bootstrap.canonical.kind !== 'document') throw Error('Expected Document fixture');
  return { id: created.content.id as string, step: bootstrap.canonical.sections[0]!.blocks[0]!.id, asset, bytes,
    original: join(storage,media.original_key), thumbnail: join(storage,media.thumbnail_key),
    thumbnailBytes: await readFile(join(storage,media.thumbnail_key)) };
}
async function pin(id: string) {
  return {
    content: (await fixture.db`SELECT * FROM contents WHERE id=${id}`)[0],
    draft: (await fixture.db`SELECT * FROM content_drafts WHERE content_id=${id}`)[0],
    project: (await fixture.db`SELECT * FROM projects WHERE id=${project}`)[0],
    history: await fixture.db`SELECT * FROM content_history WHERE content_id=${id} ORDER BY revision`,
    audit: await fixture.db`SELECT * FROM audit_events WHERE target_id=${id} ORDER BY id`,
    media: await fixture.db`SELECT * FROM media_assets WHERE project_id=${project} ORDER BY id`,
    references: await fixture.db`SELECT * FROM media_references WHERE project_id=${project} ORDER BY asset_id,reference_kind,reference_id`,
    publications: await fixture.db`SELECT * FROM document_publications WHERE content_id=${id} ORDER BY id`,
    links: await fixture.db`SELECT * FROM document_links WHERE content_id=${id} ORDER BY id`
  };
}
function sourceValue(draft: ReturnType<typeof decodeDraft>, id: string) {
  if (draft.kind !== 'document') throw Error('Expected Document');
  const step = draft.sections.flatMap(section=>section.blocks).find(block=>block.id===id);
  if (step?.type !== 'step') throw Error('Expected visible captured Step');
  return step.sourceUrl;
}
async function until(check: () => boolean | Promise<boolean>, label: string) {
  const deadline=Date.now()+7000;
  while(!await check()) { if(Date.now()>deadline)throw Error(`Timed out: ${label}`); await Bun.sleep(15); }
}
function peerRoom(client: { cookie: string }, id: string) {
  const Socket=WebSocket as unknown as new(url:string,options:{headers:Record<string,string>})=>WebSocket;
  class AuthSocket extends Socket { constructor(url:string){super(url,{headers:{cookie:client.cookie,origin:server.url.origin}});} }
  const websocket=new HocuspocusProviderWebsocket({ url:`${server.url.origin.replace('http:','ws:')}/api/collaboration/${id}/1`,
    WebSocketPolyfill:AuthSocket,maxAttempts:1 });
  const doc=new Y.Doc(), provider=new HocuspocusProvider({websocketProvider:websocket,name:`draft:${id}:1`,document:doc,token:'',flushDelay:false});
  provider.attach();
  return {doc,async ready(){await until(()=>provider.isSynced&&!provider.hasUnsyncedChanges,'real peer room sync');},
    close(){provider.destroy();websocket.destroy();doc.destroy();}};
}
async function selectStep(step: string) {
  const snapshot=await browser('snapshot','-i','-s',`[data-document-block-id="${step}"]`);
  const ref=snapshot.split('\n').find(line=>line.includes('button "Edit Step '))?.match(/\bref=(\w+)/)?.[1];
  if(!ref)throw Error('Actual captured canvas Step is unavailable');
  await browser('click','@'+ref); await browser('wait','--text','Source link to apply');
}
async function fillSource(value: string) {
  await browser('snapshot','-i'); await browser('find','label','Source link to apply','fill',value);
}
async function done() {
  await browser('wait','--fn',"Array.from(document.querySelectorAll('[role=dialog] button')).some(button=>{const r=button.getBoundingClientRect();return button.textContent.trim()==='Done editing'&&!button.disabled&&document.elementFromPoint(r.left+r.width/2,r.top+r.height/2)?.closest('button')===button})");
  await click('Done editing'); await browser('wait','--fn',"!document.querySelector('[role=dialog]')");
}
async function sourceControls(phase: string, width: number) {
  const controls=await evaluate("Array.from(document.querySelectorAll('[role=dialog] .step-source-editor input,[role=dialog] .step-source-actions button')).map(node=>{const r=node.getBoundingClientRect();return {name:node.labels?.[0]?.textContent||node.textContent.trim(),value:node.value,disabled:node.disabled,invalid:node.getAttribute('aria-invalid'),rect:r.toJSON()}})");
  expect(controls.length).toBe(3);
  const snapshot=await browser('snapshot','-i');
  const ref=snapshot.split('\n').find(line=>line.includes('button "Clear source link"'))?.match(/\bref=(\w+)/)?.[1];
  if(!ref)throw Error('Clear source action is unavailable');
  await browser('focus','@'+ref);
  const focused=await evaluate("(()=>{const node=document.activeElement,r=node.getBoundingClientRect(),dialog=node.closest('[role=dialog]').getBoundingClientRect();return {name:node.textContent.trim(),rect:r.toJSON(),dialog:dialog.toJSON(),width:innerWidth,height:innerHeight}})()");
  expect(focused.name).toBe('Clear source link'); expect(focused.rect.top).toBeGreaterThanOrEqual(Math.max(0,focused.dialog.top));
  expect(focused.rect.bottom).toBeLessThanOrEqual(Math.min(focused.height,focused.dialog.bottom));
  expect(focused.rect.left).toBeGreaterThanOrEqual(0); expect(focused.rect.right).toBeLessThanOrEqual(width);
  await Bun.write(join(evidence,`${phase}-${width}-focus.json`),JSON.stringify(focused,null,2));
  for(const control of controls)expect(control.rect.height).toBeGreaterThanOrEqual(44);
  expect(await evaluate('document.documentElement.scrollWidth<=innerWidth')).toBe(true);
  await Bun.write(join(evidence,`${phase}-${width}.json`),JSON.stringify(controls,null,2));
  await browser('screenshot',join(evidence,`${phase}-${width}.png`));
}
async function savedSource(s: Awaited<ReturnType<typeof capturedDocument>>, revision: number, value: string | null, peer: ReturnType<typeof peerRoom>) {
  await until(async()=>{const state=await pin(s.id);return state.draft.revision===revision&&sourceValue(decodeDraft(new Uint8Array(state.draft.encoded_state)),s.step)===value;},'durable source revision');
  await until(()=>sourceValue(decodeDraft(Y.encodeStateAsUpdate(peer.doc)),s.step)===value,'real peer source projection');
  await browser('wait','--text','All changes saved');
  return pin(s.id);
}
async function readerLink(scope: string, value: string, phase: string) {
  const links=await evaluate(`Array.from(document.querySelectorAll(${JSON.stringify(scope+' .document-reader-source a')})).map(anchor=>({raw:anchor.getAttribute('href'),href:anchor.href,text:anchor.textContent,target:anchor.target,rel:anchor.rel}))`);
  const link=links.find((link:{raw:string})=>link.raw===value);
  expect(link).toBeDefined(); expect(link.href).toBe(new URL(value).href);
  expect(link.text).toContain(value); expect(link.target).toBe('_blank'); expect(link.rel).toContain('noopener');
  await Bun.write(join(evidence,`${phase}-links.json`),JSON.stringify(links,null,2));
  await browser('screenshot',join(evidence,`${phase}.png`),'--full');
}
native('current Document source candidate survives narrow details then native Apply Clear Undo preserve the old Publication',async()=>{
  let peer: ReturnType<typeof peerRoom> | undefined;
  try {
    const s=await capturedDocument(), member=await fixture.signup('source150-peer');
    await fixture.db`INSERT INTO organization_memberships(organization_id,user_id,role) VALUES(${org},${member.userId},'member')`;
    expect((await request(`/api/projects/${project}/members`,{userId:member.userId})).status).toBe(200);
    expect((await fixture.request('/api/organizations/select',member.client,{organizationId:org})).status).toBe(200);
    const initial=await pin(s.id), canonical=decodeDraft(new Uint8Array(initial.draft.encoded_state));
    if(canonical.kind!=='document')throw Error('Expected captured Document');
    const published=await request(`/api/contents/${s.id}/publication-operations/${crypto.randomUUID()}`,
      {generation:1,revision:initial.draft.revision,draftDigest:createHash('sha256').update(JSON.stringify(canonical)).digest('hex')});
    expect(published.status).toBe(200); const publicationId=published.data.operation.publication.id;
    expect((await request(`/api/contents/${s.id}/link-operations/${crypto.randomUUID()}`,
      {publicationId,name:'Original source150',slug:'original-source150',expiresAt:null})).status).toBe(200);
    peer=peerRoom(member.client,s.id); await peer.ready(); const before=await pin(s.id);
    await browser('set','viewport','390','844');
    await open(`/projects/${project}?view=documents&contentId=${s.id}&contentEdit=1`);
    await browser('wait','--text','All changes saved'); await selectStep(s.step);
    const invalid='https://example.test/invalid150?private=local';
    await fillSource(invalid); await browser('press','Tab');
    expect(await evaluate("document.querySelector('[role=dialog] .step-source-editor input').getAttribute('aria-invalid')")).toBe('true');
    expect(await evaluate("Array.from(document.querySelectorAll('[role=dialog] button')).find(button=>button.textContent.trim()==='Apply source link').disabled")).toBe(true);
    expect(await pin(s.id)).toEqual(before); expect(sourceValue(decodeDraft(Y.encodeStateAsUpdate(peer.doc)),s.step)).toBe('https://example.test/original150');
    await sourceControls('invalid-source150',390);
    const literal='  https://example.test/applied150  ';
    await fillSource(literal);
    for(const [width,close] of [[390,'Done editing'],[320,'Escape']] as const) {
      await browser('set','viewport',String(width),'844');
      if(close==='Escape')await browser('press','Escape'); else await done();
      await browser('wait','--fn',"!document.querySelector('[role=dialog]')&&document.activeElement?.id==='draft-selected-heading'");
      expect(await pin(s.id)).toEqual(before);
      await click('Edit details'); await browser('wait','--text','Source link to apply');
      expect(await evaluate("document.querySelector('[role=dialog] .step-source-editor input').value")).toBe(literal);
      await sourceControls('retained-source150',width);
    }
    await browser('wait','--fn',"Array.from(document.querySelectorAll('[role=dialog] button')).some(button=>button.textContent.trim()==='Apply source link'&&!button.disabled)");
    await click('Apply source link'); const applied=await savedSource(s,before.draft.revision+1,literal,peer);
    expect(await evaluate("document.querySelector('[role=dialog] .step-source-current span').textContent")).toBe(literal);
    await sourceControls('applied-source150',320);
    await click('Clear source link'); const cleared=await savedSource(s,before.draft.revision+2,null,peer);
    expect(await evaluate("document.querySelector('[role=dialog] .step-source-current span').textContent")).toBe('No source link');
    await done(); await click('Undo'); const undone=await savedSource(s,before.draft.revision+3,literal,peer);
    for(const [state,writes,url] of [[applied,1,literal],[cleared,2,null],[undone,3,literal]] as const) {
      const projected=decodeDraft(new Uint8Array(state.draft.encoded_state));
      if(projected.kind!=='document'||canonical.kind!=='document')throw Error('Expected Document projections');
      expect(projected).toEqual({...canonical,sections:canonical.sections.map(section=>({...section,blocks:section.blocks.map(block=>block.id===s.step?{...block,sourceUrl:url}:block)}))});
      expect(state.content.revision).toBe(before.content.revision+writes); expect(state.project.revision).toBe(before.project.revision+writes);
      expect(state.history.length).toBe(before.history.length+writes); expect(state.audit.length).toBe(before.audit.length+writes);
      expect(state.history.slice(0,before.history.length)).toEqual(before.history); expect(state.audit.slice(0,before.audit.length)).toEqual(before.audit);
      expect(state.audit.slice(before.audit.length).map((row:{actor_id:string})=>row.actor_id)).toEqual(Array(writes).fill(owner.userId));
      for(const key of ['media','publications','links'] as const)expect(state[key]).toEqual(before[key]);
      expect(state.references.filter((row:{reference_id:string})=>before.references.some((prior:{reference_id:string})=>prior.reference_id===row.reference_id))).toEqual(before.references);
      const historyIds:string[]=state.history.slice(before.history.length).map((row:{id:string})=>row.id);
      expect(state.references.filter((row:{reference_id:string})=>!before.references.some((prior:{reference_id:string})=>prior.reference_id===row.reference_id)))
        .toEqual(historyIds.map(id=>({asset_id:s.asset,project_id:project,reference_id:id,reference_kind:'history'})).sort((a,b)=>a.reference_id.localeCompare(b.reference_id)));
    }
    await click('Preview Document'); await browser('wait','--text','Private Draft preview');
    await readerLink('[role=dialog]',literal,'current-private-preview150'); await click('Back to editor');
    await click('Back to saved Draft'); await browser('wait','--fn',"!document.querySelector('.draft-editor')");
    await browser('wait','--fn',`document.querySelector('.content-draft .content-source')?.textContent===${JSON.stringify('Captured page: '+literal)}`);
    expect(await evaluate("document.querySelector('.content-draft .content-source').textContent")).toBe('Captured page: '+literal);
    await browser('screenshot',join(evidence,'current-saved-inspection150.png'),'--full');
    expect(await pin(s.id)).toEqual(undone);
    await open('/source150-organization/source150-project/share/original-source150');
    await browser('wait','--fn',"!!document.querySelector('.document-reader-source a')");
    await readerLink('.public-document-page','https://example.test/original150','old-public-reader150');
    expect(await pin(s.id)).toEqual(undone);
    const publicCopy=await request('/api/public/links/source150-organization/source150-project/original-source150');
    expect(publicCopy.status).toBe(200); expect(publicCopy.data.draft).toEqual(canonical);
    expect(await readFile(s.original)).toEqual(s.bytes); expect(await readFile(s.thumbnail)).toEqual(s.thumbnailBytes);
    // This reader emits genuine view/progress writes, counted separately from author edits.
    await until(()=>analytics.some(row=>(row.body as {kind:string}).kind==='view')&&analytics.some(row=>(row.body as {kind:string}).kind==='reached'),'accepted public view and progress');
    expect(analytics.every(row=>row.status===204)).toBe(true);
    const views=analytics.filter(row=>(row.body as {kind:string}).kind==='view');
    const reached=analytics.filter(row=>(row.body as {kind:string}).kind==='reached');
    const visits=await fixture.db`SELECT * FROM document_link_visits WHERE content_id=${s.id}`;
    const events=await fixture.db`SELECT * FROM document_link_events WHERE content_id=${s.id} ORDER BY position,kind`;
    expect(visits.length).toBe(new Set(views.map(row=>(row.body as {visitKey:string}).visitKey)).size);
    expect(events.filter((row:{kind:string})=>row.kind==='reached').map((row:{step_id:string})=>row.step_id).sort())
      .toEqual([...new Set(reached.map(row=>(row.body as {stepId:string}).stepId))].sort());
    expect(events.filter((row:{kind:string})=>row.kind==='completed').length).toBe(reached.some(row=>(row.body as {stepId:string}).stepId===canonical.sections.flatMap(section=>section.blocks).at(-1)?.id)?1:0);
    await Bun.write(join(evidence,'declared-public-analytics.json'),JSON.stringify({transport:analytics,visits,events},null,2));
  }catch(error){
    await browser('screenshot',join(evidence,'failure.png'),'--full');
    await Bun.write(join(evidence,'failure.snapshot.txt'),await browser('snapshot')); throw error;
  }finally{peer?.close();}
},120000);
