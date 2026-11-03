import { afterAll, beforeAll, expect, test } from 'bun:test';
import { createHash } from 'node:crypto';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import sharp from 'sharp';
import * as Y from 'yjs';
import { buildCaptureDraft, decodeDraft, type AppearancePresetId } from '@ossie/shared';
import { HocuspocusProviderWebsocket } from '@hocuspocus/provider';
import { LocalAwarenessProvider } from '../src/local-awareness-provider';
import { IncomingMessage } from '@hocuspocus/server';
import { createContent } from './content-store';
import { createHttpFixture } from './http-test-fixture';
import { createCollaboration } from './collaboration';
import { createApi } from './api';
import type { Session } from './core';
import { appearanceFontPairs } from '@ossie/ui/lib/appearance';
import { runFreshSourceProcess } from './fresh-source-process';
import { observeBrowserZoomProfile, retireBrowserZoomProfile, setBrowserPageZoom, measureBrowserZoom, type BrowserProcessIdentity } from './browser-zoom-fixture';

// Current composed full App + real HTTP/SQL/Hocuspocus source scalar acceptance.
// A real old Publication is created before three explicit author edits; public
// reader navigation may emit analytics, rather than being called read-only.
const enabled = Bun.env.OSSIE_BROWSER_ACCEPTANCE === '1';
const native = enabled ? test : test.skip;
const session = `ossie-document-source150-${crypto.randomUUID().slice(0, 8)}`;
const zoomSession = `ossie-document-zoom176-${crypto.randomUUID().slice(0, 8)}`;
let activeSession = session, zoomProfile: string | null = null, zoomIdentities: BrowserProcessIdentity[] = [], profileRetired = false;
let storage: string, evidence: string, browserStarted = false;
let fixture: ReturnType<typeof createHttpFixture>;
let service: Awaited<ReturnType<typeof createCollaboration>>, server: ReturnType<typeof Bun.serve>;
let owner: Awaited<ReturnType<typeof fixture.signup>>, org: string, project: string;
const analytics: Array<{ status: number; body: unknown }> = [];

async function browser(...args: string[]) {
  browserStarted = true;
  const result = await runFreshSourceProcess({ command: ['agent-browser', '--session', activeSession, ...args], cwd: process.cwd(),
    env: { PATH: Bun.env.PATH! }, deadlineMs: 30_000, maxBytes: 2 * 1024 * 1024 });
  if (result.exit) throw Error(`Source150 ${args[0]}: ${result.stderr || result.stdout}`);
  return result.stdout;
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
  try {
    if (browserStarted) await browser('close');
    if (zoomProfile) { await retireBrowserZoomProfile(zoomProfile, zoomIdentities, evidence, 'zoom176'); profileRetired = true; }
  } finally {
    try { await service?.close(); } finally {
      server?.stop(true);
      try { await fixture?.teardown(); } finally { if (storage) await rm(storage, { recursive: true, force: true }); if (zoomProfile && profileRetired) await rm(zoomProfile, { recursive: true, force: true }); }
    }
  }
  console.info('Closed source150 fixture', JSON.stringify({ schema: fixture?.schema, storage, evidence, session: activeSession }));
});

async function capturedDocument(family: 150 | 176 = 150) {
  const bytes = await sharp({ create: { width: 800, height: 600, channels: 4, background: family === 150 ? '#6C4DF6' : '#287f4d' } }).png().toBuffer();
  const uploaded = await fetch(`${server.url.origin}/api/projects/${project}/media/uploads/${crypto.randomUUID()}?filename=source${family}.png`, {
    method: 'POST', headers: { cookie: owner.client.cookie, origin: server.url.origin, 'content-type': 'image/png' }, body: bytes
  });
  expect(uploaded.status).toBe(201); const asset = (await uploaded.json()).asset.id as string;
  const bootstrap = buildCaptureDraft('document', `Current source Document${family}`, 'Current inspector source acceptance', [
    { assetId: asset, width: 800, height: 600, instruction: `Source Screen${family}`, altText: 'Synthetic screenshot150',
      sourceUrl: 'https://example.test/original150', click: { x: .2, y: .3 } },
    { assetId: asset, width: 800, height: 600, instruction: `Other Screen${family}`, altText: 'Second screenshot150',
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
function peerRoom(client: { cookie: string }, id: string, diagnostic = false) {
  const trace: Record<string, unknown>[] = [], started = Date.now(); let status = 'initial';
  const record = (event: Record<string, unknown>) => { if (diagnostic && trace.length < 512) trace.push({ elapsedMs: Date.now() - started, ...event }); };
  const packet = (direction: string, data: unknown) => {
    if (!diagnostic) return;
    try {
      const bytes = data instanceof Uint8Array ? data : data instanceof ArrayBuffer ? new Uint8Array(data) : null;
      if (!bytes) { record({ direction, binary: false }); return; }
      const incoming = new IncomingMessage(bytes); incoming.readVarString(); const type = incoming.readVarUint();
      if (type !== 1) { record({ direction, type, bytes: bytes.length }); return; }
      const awareness = new IncomingMessage(incoming.readVarUint8Array()), count = awareness.readVarUint(), clients = [];
      if (count > 128) { record({ direction, type, count, bounded: true }); return; }
      for (let index = 0; index < count; index++) {
        const clientId = awareness.readVarUint(), clock = awareness.readVarUint(), state = JSON.parse(awareness.readVarString());
        clients.push({ clientId, clock, stateKeys: state === null ? null : Object.keys(state) });
      }
      record({ direction, type, count, clients });
    } catch { record({ direction, unreadablePacket: true }); }
  };
  const Socket=WebSocket as unknown as new(url:string,options:{headers:Record<string,string>})=>WebSocket;
  class AuthSocket extends Socket {
    constructor(url: string) {
      super(url, { headers: { cookie: client.cookie, origin: server.url.origin } });
      if (diagnostic) {
        this.addEventListener('message', event => packet('incoming', event.data));
        this.addEventListener('close', event => record({ kind: 'socket-close', code: event.code, reason: event.reason.slice(0, 160) }));
      }
    }
    send(data: Parameters<WebSocket['send']>[0]) { packet('outgoing', data); return super.send(data); }
  }
  const websocket=new HocuspocusProviderWebsocket({ url:`${server.url.origin.replace('http:','ws:')}/api/collaboration/${id}/1`,
    WebSocketPolyfill:AuthSocket,maxAttempts:1 });
  const doc=new Y.Doc(), provider=new LocalAwarenessProvider({websocketProvider:websocket,name:`draft:${id}:1`,document:doc,token:'',flushDelay:false,
    onStatus: value => { status = value.status; record({ kind: 'provider-status', status }); },
    onAuthenticationFailed: () => record({ kind: 'authentication-failed' }) });
  provider.attach();
  return {doc,diagnostics: () => ({ status, synced: provider.isSynced, unsynced: provider.hasUnsyncedChanges, localClientId: doc.clientID, trace, truncated: trace.length === 512 }), checkpoint: (phase: string) => record({ kind: 'phase', phase }),async ready(){await until(()=>provider.isSynced&&!provider.hasUnsyncedChanges,'real peer room sync');},
    close(){provider.destroy();websocket.destroy();doc.destroy();}};
}
async function selectStep(step: string) {
  const snapshot=await browser('snapshot','-i','-s',`[data-document-block-id="${step}"]`);
  const ref=snapshot.split('\n').find(line=>line.includes('button "More actions for Step '))?.match(/\bref=(\w+)/)?.[1];
  if(!ref)throw Error('Actual captured Step settings menu is unavailable');
  await browser('click','@'+ref);await browser('snapshot','-i');
  await browser('find','role','menuitem','click','--name','Step settings','--exact');
  await browser('wait','--text','Source link to apply');
}
async function fillSource(value: string) {
  await browser('snapshot','-i'); await browser('find','label','Source link to apply','fill',value);
}
async function done() {
  const snapshot=await browser('snapshot','-i','-s','[role=dialog]');
  const ref=snapshot.split('\n').filter(line=>line.includes('button "Close"')).at(-1)?.match(/\bref=(\w+)/)?.[1];
  if(!ref)throw Error('Step settings footer Close is unavailable');
  await browser('click','@'+ref);await browser('wait','--fn',"!document.querySelector('[role=dialog]')");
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
    for(const [width,close] of [[390,'Close'],[320,'Escape']] as const) {
      await browser('set','viewport',String(width),'844');
      if(close==='Escape')await browser('press','Escape'); else await done();
      await browser('wait','--fn',"!document.querySelector('[role=dialog]')&&document.activeElement?.id==='draft-selected-heading'");
      expect(await pin(s.id)).toEqual(before);
      await selectStep(s.step);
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

const zoomThemes: AppearancePresetId[] = ['midnight-signal', 'atelier', 'quiet-current', 'confetti', 'citrus-field', 'ossie-pop'];
async function saveZoomTheme(preset: AppearancePresetId) {
  const current = await request(`/api/organizations/${org}/appearance`); expect(current.status).toBe(200);
  const operationId = crypto.randomUUID();
  const saved = await request(`/api/organizations/${org}/appearance-operations/${operationId}`, {
    expectedRevision: current.data.revision, internal: { preset, fontPair: preset },
    publication: { preset: current.data.publication.preset, fontPair: current.data.publication.fontPair } });
  expect(saved.status).toBe(200); const receipt = saved.data.receipt;
  const changed = current.data.internal.preset !== preset || current.data.internal.fontPair !== preset;
  expect(receipt.changed).toBe(changed); expect(receipt.revision).toBe(current.data.revision + Number(changed));
  expect(receipt.actor.id).toBe(owner.userId); expect(receipt.publication).toEqual(current.data.publication);
  return { operationId, preset, changed, auditId: receipt.auditId, revision: receipt.revision };
}
async function zoomFonts(preset: AppearancePresetId) {
  await browser('wait', '--fn', `document.documentElement.getAttribute('data-ossie-theme')===${JSON.stringify(preset)}`);
  await evaluate('document.fonts.ready.then(()=>true)'); const pair = appearanceFontPairs[preset];
  expect(await evaluate(`document.fonts.status==='loaded'&&document.fonts.check(${JSON.stringify(`16px "${pair.display.family}"`)})&&document.fonts.check(${JSON.stringify(`16px "${pair.body.family}"`)})`)).toBe(true);
}
async function focusedZoomAction(name: string, label: string, role = "button") {
  const value = await evaluate(`(() => {const b=document.activeElement,r=b.getBoundingClientRect(),modal=b.closest('[role=dialog]'),footer=document.querySelector('.workspace-compact-bottom')?.getBoundingClientRect();
    const hit=(x,y)=>document.elementFromPoint(x,y)?.closest(${JSON.stringify(role==='menuitem'?'[role=menuitem]':'button')})===b;
    return {name:b.getAttribute('aria-label')||b.textContent.trim(),disabled:!!b.disabled||b.getAttribute('aria-disabled')==='true',rect:r.toJSON(),modal:modal?.getBoundingClientRect().toJSON(),
      viewport:{width:innerWidth,height:innerHeight},footer:footer?.height>0?footer.top:innerHeight,scrollY,
      fieldScroll:document.querySelector('.document-editor-inspector-fields')?.scrollTop,
      hit:hit(r.left+r.width/2,r.top+r.height/2),edges:[hit(r.left+r.width/2,r.top+1),hit(r.left+r.width/2,r.bottom-1),hit(r.left+1,r.top+r.height/2),hit(r.right-1,r.top+r.height/2)],overflow:document.documentElement.scrollWidth>innerWidth};})()`);
  await Bun.write(join(evidence, `${label}-focus.json`), JSON.stringify(value, null, 2));
  expect(value.name).toBe(name); expect(value.disabled).toBe(false); expect(value.overflow).toBe(false);
  expect(value.rect.width).toBeGreaterThanOrEqual(44); expect(value.rect.height).toBeGreaterThanOrEqual(44);
  expect(value.rect.left).toBeGreaterThanOrEqual(0); expect(value.rect.right).toBeLessThanOrEqual(value.viewport.width);
  expect(value.rect.top).toBeGreaterThanOrEqual(Math.max(0, value.modal?.top ?? 0));
  expect(value.rect.bottom).toBeLessThanOrEqual(Math.min(value.viewport.height, value.modal?.bottom ?? value.footer));
  expect(value.hit).toBe(true); expect(value.edges).toEqual([true, true, true, true]);
  return value;
}
async function nativeZoomAction(name: string, label: string, tabs = false, scope?: string) {
  await browser('wait', '--fn', `Array.from(document.querySelectorAll(${JSON.stringify((scope ?? '') + ' button')})).some(button=>(button.getAttribute('aria-label')||button.textContent.trim())===${JSON.stringify(name)}&&!button.disabled)&&document.getAnimations().every(animation=>animation.playState!=='running'&&!animation.pending)`);
  if (tabs) {
    for (let count = 0; count < 45; count++) {
      if (await evaluate(`document.activeElement?.tagName==='BUTTON'&&(document.activeElement.getAttribute('aria-label')||document.activeElement.textContent.trim())===${JSON.stringify(name)}`)) break;
      await browser('press', 'Tab');
    }
  } else {
    const snapshot = await browser('snapshot', '-i', ...(scope ? ['-s', scope] : []));
    const ref = snapshot.split('\n').find(row => row.includes(`button ${JSON.stringify(name)} [`))?.match(/ref=(e\d+)/)?.[1];
    if (!ref) throw Error(`Native editor action unavailable: ${name}`); await browser('focus', `@${ref}`);
  }
  await focusedZoomAction(name, label); await browser('press', 'Enter');
}
async function zoomStepSettings(label:string) {
  await nativeZoomAction('More actions for Step 1',`${label}-menu`,true);
  const snapshot=await browser('snapshot','-i');
  const ref=snapshot.split('\n').find(row=>row.includes('menuitem "Step settings"'))?.match(/ref=(\w+)/)?.[1];
  if(!ref)throw Error('Native Step settings menuitem is unavailable');
  await browser('focus','@'+ref);await focusedZoomAction('Step settings',label,'menuitem');await browser('press','Enter');
  await browser('wait','--text','Source link to apply');
}
async function zoomCloseSettings(label:string) {
  const snapshot=await browser('snapshot','-i','-s','[role=dialog]');
  const ref=snapshot.split('\n').filter(row=>row.includes('button "Close"')).at(-1)?.match(/ref=(\w+)/)?.[1];
  if(!ref)throw Error('Native Step settings footer Close is unavailable');
  await browser('focus','@'+ref);await focusedZoomAction('Close',label);await browser('press','Enter');
}
async function selectedZoomStep(s: Awaited<ReturnType<typeof capturedDocument>>, label: string) {
  await browser('wait', '--fn', `!document.querySelector('[role=dialog]')&&document.activeElement?.id==='draft-selected-heading'`);
  const value = await evaluate(`(() => {const h=document.activeElement,r=h.getBoundingClientRect(),footer=document.querySelector('.workspace-compact-bottom')?.getBoundingClientRect();return {name:h.getAttribute('aria-label'),rect:r.toJSON(),footer:footer?.height>0?footer.top:innerHeight,viewport:{width:innerWidth,height:innerHeight},selected:document.querySelector('[data-document-block-id="${s.step}"]')?.getAttribute('data-canvas-selected')};})()`);
  await Bun.write(join(evidence, `${label}-selection.json`), JSON.stringify(value, null, 2));
  expect(value.name).toContain('Source Screen176'); expect(value.rect.top).toBeGreaterThanOrEqual(0);
  expect(value.rect.bottom).toBeLessThanOrEqual(Math.min(value.footer, value.viewport.height));
}
async function assertZoomTransition(s: Awaited<ReturnType<typeof capturedDocument>>, baseline: Awaited<ReturnType<typeof pin>>, state: Awaited<ReturnType<typeof pin>>, writes: number, url: string) {
  const canonical = decodeDraft(new Uint8Array(baseline.draft.encoded_state)); if (canonical.kind !== 'document') throw Error('Expected Document');
  const expected = { ...canonical, sections: canonical.sections.map(section => ({ ...section, blocks: section.blocks.map(block => block.id === s.step ? { ...block, sourceUrl: url } : block) })) };
  expect(decodeDraft(new Uint8Array(state.draft.encoded_state))).toEqual(expected);
  expect(state.draft.revision).toBe(baseline.draft.revision + writes); expect(state.content.revision).toBe(baseline.content.revision + writes); expect(state.project.revision).toBe(baseline.project.revision + writes);
  const stable = (row: Record<string, any>, keys: string[]) => Object.fromEntries(Object.entries(row).filter(([key]) => !keys.includes(key)));
  expect(stable(state.content, ['revision','updated_at'])).toEqual(stable(baseline.content, ['revision','updated_at']));
  expect(stable(state.project, ['revision','updated_at'])).toEqual(stable(baseline.project, ['revision','updated_at']));
  expect(stable(state.draft, ['revision','encoded_state','projection'])).toEqual(stable(baseline.draft, ['revision','encoded_state','projection']));
  expect(state.draft.projection).toEqual(expected);
  expect(state.history.length).toBe(baseline.history.length + writes); expect(state.audit.length).toBe(baseline.audit.length + writes);
  expect(state.history.slice(0, baseline.history.length)).toEqual(baseline.history); expect(state.audit.slice(0, baseline.audit.length)).toEqual(baseline.audit);
  const addedHistory = state.history.slice(baseline.history.length), addedAudits = state.audit.slice(baseline.audit.length);
  for (const row of addedHistory) {
    expect(row.actor_id).toBe(owner.userId); const audit = addedAudits.find((audit: any) => audit.id === row.audit_event_id);
    expect(audit).toMatchObject({ actor_id: owner.userId, operation: 'content.draft.edited', target_id: s.id });
    expect(audit.summary.changes.sourceLinks).toBe(1); expect(JSON.stringify(audit.summary)).not.toContain('https:');
    expect(decodeDraft(new Uint8Array(row.encoded_state))).toEqual(row.projection);
  }
  expect(addedHistory.at(-1)?.projection).toEqual(expected);
  for (const key of ['media', 'publications', 'links'] as const) expect(state[key]).toEqual(baseline[key]);
  const identity = (row: any) => `${row.asset_id}:${row.reference_kind}:${row.reference_id}`;
  expect(state.references.filter((row: any) => baseline.references.some((old: any) => identity(old) === identity(row)))).toEqual(baseline.references);
  expect(state.references.filter((row: any) => !baseline.references.some((old: any) => identity(old) === identity(row))))
    .toEqual(addedHistory.map((row: any) => ({ asset_id: s.asset, project_id: project, reference_id: row.id, reference_kind: 'history' })).sort((a: any, b: any) => a.reference_id.localeCompare(b.reference_id)));
  expect(await readFile(s.original)).toEqual(s.bytes); expect(await readFile(s.thumbnail)).toEqual(s.thumbnailBytes);
}

native('six-theme Document source Apply Undo Redo remain usable at actual 200% browser zoom', async () => {
  let peer: ReturnType<typeof peerRoom> | undefined, changedZoom = false, diagnosticSeed: Awaited<ReturnType<typeof capturedDocument>> | undefined;
  const appearances: Awaited<ReturnType<typeof saveZoomTheme>>[] = [], transitions: { preset: AppearancePresetId; revision: number; source: string }[] = [];
  try {
    const s = await capturedDocument(176), member = await fixture.signup('zoom176-peer');
    await fixture.db`INSERT INTO organization_memberships(organization_id,user_id,role) VALUES(${org},${member.userId},'member')`;
    expect((await request(`/api/projects/${project}/members`, { userId: member.userId })).status).toBe(200);
    expect((await fixture.request('/api/organizations/select', member.client, { organizationId: org })).status).toBe(200);
    const initial = await pin(s.id), canonical = decodeDraft(new Uint8Array(initial.draft.encoded_state));
    expect((await request(`/api/contents/${s.id}/publication-operations/${crypto.randomUUID()}`, {
      generation: initial.draft.generation, revision: initial.draft.revision, draftDigest: createHash('sha256').update(JSON.stringify(canonical)).digest('hex') })).status).toBe(200);
    const publication = (await pin(s.id)).publications.at(-1)!;
    expect((await request(`/api/contents/${s.id}/link-operations/${crypto.randomUUID()}`, { publicationId: publication.id, name: 'Original source176', slug: 'original-source176', expiresAt: null })).status).toBe(200);
    diagnosticSeed = s; peer = peerRoom(member.client, s.id, true); await peer.ready(); const before = await pin(s.id);
    const orgBefore = (await fixture.db`SELECT * FROM organizations WHERE id=${org}`)[0];
    const visitsBefore = await fixture.db`SELECT * FROM document_link_visits WHERE content_id=${s.id}`, eventsBefore = await fixture.db`SELECT * FROM document_link_events WHERE content_id=${s.id}`;
    if (browserStarted) await browser('close'); activeSession = zoomSession;
    zoomProfile = await mkdtemp('/tmp/ossie-document-zoom176-profile-');
    await browser('--profile', zoomProfile, 'open', server.url.origin + '/__auth'); zoomIdentities = await observeBrowserZoomProfile(zoomProfile, evidence, 'zoom176');
    await browser('set', 'viewport', '1280', '800');
    const route = `/projects/${project}?view=documents&contentId=${s.id}&contentEdit=1`;
    await open(route); await browser('wait', '--text', 'All changes saved');
    const baselineZoom = await measureBrowserZoom({ browser, evaluate }, evidence, 'zoom176-baseline100', 1280);
    await browser('screenshot', join(evidence, 'zoom176-baseline100.png'), '--full');
    await setBrowserPageZoom({ browser, evaluate }, evidence, 'zoom176', 200); changedZoom = true;
    for (const [index, preset] of zoomThemes.entries()) {
      peer.checkpoint(`${preset}-before-open`);
      appearances.push(await saveZoomTheme(preset)); await open(route); await browser('wait', '--text', 'All changes saved'); await zoomFonts(preset);
      const metrics = await measureBrowserZoom({ browser, evaluate }, evidence, `${preset}-zoom176-editor`, 640); expect(metrics.outerHeight).toBe(baselineZoom.outerHeight);
      const themeBefore = await pin(s.id), prior = sourceValue(decodeDraft(new Uint8Array(themeBefore.draft.encoded_state)), s.step)!;
      await nativeZoomAction('Contents', `${preset}-zoom176-contents`);
      await browser('wait', '--fn', `!!document.querySelector('[role=dialog] .content-outline-item')`);
      await nativeZoomAction('Step 1: Source Screen176', `${preset}-zoom176-outline-step`, false, '[role=dialog]');
      await browser('wait','--fn',"!document.querySelector('[role=dialog]')");
      await zoomStepSettings(`${preset}-zoom176-details`);
      await fillSource('https://example.test/invalid176?local=private'); await browser('press', 'Tab');
      await browser('wait', '--fn', `document.querySelector('[role=dialog] .step-source-editor input')?.getAttribute('aria-invalid')==='true'`);
      expect(await evaluate(`Array.from(document.querySelectorAll('[role=dialog] button')).find(button=>button.textContent.trim()==='Apply source link').disabled`)).toBe(true);
      expect(await pin(s.id)).toEqual(themeBefore); expect(sourceValue(decodeDraft(Y.encodeStateAsUpdate(peer.doc)), s.step)).toBe(prior);
      await browser('screenshot', join(evidence, `${preset}-zoom176-invalid.png`));
      const literal = `  https://example.test/zoom176/${index + 1}  `; await fillSource(literal);
      await browser('press', 'Escape'); await selectedZoomStep(s, `${preset}-zoom176-candidate-closed`); expect(await pin(s.id)).toEqual(themeBefore);
      await zoomStepSettings(`${preset}-zoom176-candidate-reopen`);
      expect(await evaluate(`document.querySelector('[role=dialog] .step-source-editor input').value`)).toBe(literal);
      peer.checkpoint(`${preset}-before-apply`);
      await nativeZoomAction('Apply source link', `${preset}-zoom176-apply`, true);
      const applied = await savedSource(s, before.draft.revision + index * 3 + 1, literal, peer);
      await assertZoomTransition(s, before, applied, index * 3 + 1, literal);
      await zoomCloseSettings(`${preset}-zoom176-done`); await selectedZoomStep(s, `${preset}-zoom176-applied`);
      await nativeZoomAction('Undo', `${preset}-zoom176-undo`); const undone = await savedSource(s, before.draft.revision + index * 3 + 2, prior, peer);
      await assertZoomTransition(s, before, undone, index * 3 + 2, prior);
      await nativeZoomAction('Redo', `${preset}-zoom176-redo`); const redone = await savedSource(s, before.draft.revision + index * 3 + 3, literal, peer);
      await assertZoomTransition(s, before, redone, index * 3 + 3, literal); transitions.push({ preset, revision: redone.draft.revision, source: literal });
      await nativeZoomAction('Preview Document', `${preset}-zoom176-preview`); await browser('wait', '--text', 'Private Draft preview');
      await measureBrowserZoom({ browser, evaluate }, evidence, `${preset}-zoom176-private-preview`, 640);
      await readerLink('[role=dialog]', literal, `${preset}-zoom176-private-preview`);
      await nativeZoomAction('Back to editor', `${preset}-zoom176-preview-back`, true); await browser('wait', '--text', 'All changes saved');
      expect(await evaluate(`document.querySelector('#draft-selected-heading')?.getAttribute('aria-label')`)).toContain('Source Screen176');
      expect(await pin(s.id)).toEqual(redone); peer.checkpoint(`${preset}-after-preview`);
      const immutable = await request('/api/public/links/source150-organization/source150-project/original-source176'); expect(immutable.status).toBe(200); expect(immutable.data.draft).toEqual(canonical);
      expect(await fixture.db`SELECT * FROM document_link_visits WHERE content_id=${s.id}`).toEqual(visitsBefore); expect(await fixture.db`SELECT * FROM document_link_events WHERE content_id=${s.id}`).toEqual(eventsBefore);
    }
    const organization = (await fixture.db`SELECT * FROM organizations WHERE id=${org}`)[0];
    const keys = ['internal_theme','internal_font_pair','internal_appearance_saved_at','internal_appearance_actor_id','internal_appearance_actor_name','appearance_revision'];
    const unchanged = (row: Record<string, any>) => Object.fromEntries(Object.entries(row).filter(([key]) => !keys.includes(key)));
    expect(unchanged(organization)).toEqual(unchanged(orgBefore)); expect(Number(organization.appearance_revision)).toBe(Number(orgBefore.appearance_revision) + appearances.filter(row => row.changed).length);
    const audits = await fixture.db`SELECT id::text,actor_id::text,organization_id::text FROM audit_events WHERE operation='organization.appearance.changed' ORDER BY id`;
    for (const appearance of appearances) expect(audits.find((row: any) => row.id === appearance.auditId)).toMatchObject({ actor_id: owner.userId, organization_id: org });
    await Bun.write(join(evidence, 'proof176.json'), JSON.stringify({ contentId: s.id, assetId: s.asset, baselineZoom, appearances, transitions, expectedAuthorTransitions: 18,
      peerDiagnostic: peer.diagnostics(), scope: 'Actual App/HTTP/SQL/Hocuspocus, Settings200% all six themes; synthetic screenshots; no public browser navigation, installed capture, touch or IME' }, null, 2));
  } catch (error) {
    if (diagnosticSeed) await Bun.write(join(evidence, 'failure176-collaboration.json'), JSON.stringify({ current: await pin(diagnosticSeed.id), peer: peer?.diagnostics(), peerCanonical: peer ? decodeDraft(Y.encodeStateAsUpdate(peer.doc)) : null }, null, 2));
    await Bun.write(join(evidence, 'failure176-snapshot.txt'), await browser('snapshot', '-i').catch(() => 'Snapshot unavailable'));
    await browser('screenshot', join(evidence, 'failure176.png'), '--full').catch(() => {}); throw error;
  } finally {
    peer?.close();
    if (changedZoom) { await setBrowserPageZoom({ browser, evaluate }, evidence, 'zoom176', 100); await open('/?tab=projects'); await measureBrowserZoom({ browser, evaluate }, evidence, 'zoom176-restored100', 1280); }
  }
}, 600_000);
