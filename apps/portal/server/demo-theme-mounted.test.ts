import { afterAll, beforeAll, expect, test } from 'bun:test';
import { createHash } from 'node:crypto';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import sharp from 'sharp';
import * as Y from 'yjs';
import { buildCaptureDraft, createDemoCta, createDemoHighlight, createDemoTextNote, createId, decodeDraft, type AppearancePresetId } from '@ossie/shared';
import { appearanceFontPairs } from '@ossie/ui/lib/appearance';
import { createContent } from './content-store';
import { createHttpFixture } from './http-test-fixture';
import { createCollaboration } from './collaboration';
import { createApi } from './api';
import type { Session } from './core';

// Actual built App + authenticated HTTP/SQL/collaboration. Appearance writes
// are intentional Admin operations; public reader loads also emit view/reached
// analytics. This case makes no all-theme zoom/contrast/OS-IME claim.
const enabled = Bun.env.OSSIE_BROWSER_ACCEPTANCE === '1';
const native = enabled ? test : test.skip;
const session = `ossie-demo-theme149-${crypto.randomUUID().slice(0, 8)}`;
const themes: AppearancePresetId[] = ['confetti', 'midnight-signal', 'citrus-field', 'atelier', 'quiet-current', 'ossie-pop'];
let storage: string, evidence: string, browserStarted = false;
let fixture: ReturnType<typeof createHttpFixture>;
let service: Awaited<ReturnType<typeof createCollaboration>>, server: ReturnType<typeof Bun.serve>;
let owner: Awaited<ReturnType<typeof fixture.signup>>, org: string, project: string;
const analytics: Array<{ status: number; body: unknown }> = [];

async function browser(...args: string[]) {
  browserStarted = true;
  const child = Bun.spawn(['agent-browser', '--session', session, ...args], { stdout: 'pipe', stderr: 'pipe' });
  const [out, err, code] = await Promise.all([new Response(child.stdout).text(), new Response(child.stderr).text(), child.exited]);
  if (code) throw Error(`Theme149 ${args[0]}: ${err || out}`);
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
  storage = await mkdtemp('/tmp/ossie-demo-theme149-storage-');
  evidence = await mkdtemp('/tmp/ossie-demo-theme149-evidence-');
  fixture = createHttpFixture({ storageRoot: storage }, { schemaPrefix: 'ossie_demo_theme149' });
  await fixture.setup();
  owner = await fixture.signup('theme149-author'); org = await fixture.organization(owner.client, 'theme149-organization');
  project = (await fixture.request(`/api/organizations/${org}/projects`, owner.client,
    { name: 'Theme149 Project', slug: 'theme149-project' })).data.project.id;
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
  console.info('Closed theme149 fixture', JSON.stringify({ schema: fixture?.schema, storage, evidence, session }));
});

async function savedDemo() {
  const bytes = await sharp({ create: { width: 800, height: 600, channels: 4, background: '#6C4DF6' } }).png().toBuffer();
  const upload = await fetch(`${server.url.origin}/api/projects/${project}/media/uploads/${crypto.randomUUID()}?filename=theme149.png`, {
    method: 'POST', headers: { cookie: owner.client.cookie, origin: server.url.origin, 'content-type': 'image/png' }, body: bytes
  });
  expect(upload.status).toBe(201);
  const asset = (await upload.json()).asset.id as string;
  const bootstrap = buildCaptureDraft('demo', 'Six-theme Demo149', 'Same saved content in six themes', [{ assetId: asset,
    width: 800, height: 600, instruction: 'Theme149 captured Screen', altText: 'Synthetic purple screenshot149',
    sourceUrl: null, click: { x: .2, y: .3 } }]);
  // Seed valid authored rectangles before Content creation. Native assertions
  // concern presentation and guarded entry, rather than claiming creation proof.
  const doc = new Y.Doc(); Y.applyUpdate(doc, bootstrap.state);
  const draft = decodeDraft(bootstrap.state);
  if (draft.kind !== 'demo') throw Error('Expected Demo seed');
  const screen = draft.chapters[0]!.screens[0]!, cta = createId(), highlight = createId(), note = createId();
  createDemoCta(doc, cta, { title: 'Theme149 CTA', accessibleText: 'Theme149 CTA', rect: { x: .05, y: .65, width: .25, height: .2 },
    destination: { type: 'finish' }, style: 'primary' }, { screenId: screen.id, previousOverlayId: screen.overlays.at(-1)!.id, nextOverlayId: null }, {});
  createDemoHighlight(doc, highlight, { title: 'Theme149 Highlight', tooltip: 'Literal theme149 tooltip', rect: { x: .6, y: .1, width: .3, height: .25 },
    style: 'outline', intensity: 'medium', color: 'primary' }, { screenId: screen.id, previousOverlayId: cta, nextOverlayId: null }, {});
  createDemoTextNote(doc, note, { title: 'Theme149 Note', rect: { x: .6, y: .65, width: .3, height: .25 } },
    { screenId: screen.id, previousOverlayId: highlight, nextOverlayId: null }, {});
  const overlays = doc.getMap('draft').get('overlays') as Y.Map<Y.Map<unknown>>;
  const paragraph = (overlays.get(note)!.get('body') as Y.XmlFragment).get(0) as Y.XmlElement;
  const text = new Y.XmlText(); text.insert(0, 'Literal saved theme149 caption.'); paragraph.insert(0, [text]);
  const state = Y.encodeStateAsUpdate(doc), canonical = decodeDraft(state); doc.destroy();
  const auth = (await fixture.db`SELECT s.id::text,user_id::text,u.name,u.email,active_organization_id::text
    FROM sessions s JOIN users u ON u.id=s.user_id WHERE user_id=${owner.userId} AND kind='portal'`)[0] as Session;
  const created = await fixture.db.begin(tx => createContent(tx, auth, { id: project, organizationId: org }, { state, canonical }, 'capture', [asset]));
  const media = (await fixture.db`SELECT original_key,thumbnail_key FROM media_assets WHERE id=${asset}`)[0];
  return { id: created.content.id as string, asset, bytes, original: join(storage, media.original_key),
    thumbnail: join(storage, media.thumbnail_key), thumbnailBytes: await readFile(join(storage, media.thumbnail_key)) };
}
async function pin(id: string) {
  return {
    content: await fixture.db`SELECT * FROM contents WHERE id=${id}`,
    draft: await fixture.db`SELECT * FROM content_drafts WHERE content_id=${id}`,
    project: await fixture.db`SELECT * FROM projects WHERE id=${project}`,
    history: await fixture.db`SELECT * FROM content_history WHERE content_id=${id} ORDER BY revision`,
    audit: await fixture.db`SELECT * FROM audit_events WHERE target_id=${id} ORDER BY id`,
    media: await fixture.db`SELECT * FROM media_assets WHERE project_id=${project} ORDER BY id`,
    references: await fixture.db`SELECT * FROM media_references WHERE project_id=${project} ORDER BY asset_id,reference_kind,reference_id`,
    publications: await fixture.db`SELECT * FROM demo_publications WHERE content_id=${id} ORDER BY id`,
    links: await fixture.db`SELECT * FROM demo_links WHERE content_id=${id} ORDER BY id`
  };
}
async function appearance(scope: 'internal' | 'publication', preset: AppearancePresetId) {
  const current = await request(`/api/organizations/${org}/appearance`); expect(current.status).toBe(200);
  const choice = (value: { preset: string; fontPair: string }) => ({ preset: value.preset, fontPair: value.fontPair });
  const proposal = { expectedRevision: current.data.revision, internal: choice(current.data.internal), publication: choice(current.data.publication),
    [scope]: { preset, fontPair: preset } };
  const operationId = crypto.randomUUID();
  const result = await request(`/api/organizations/${org}/appearance-operations/${operationId}`, proposal);
  expect(result.status).toBe(200); expect(result.data.receipt.changed).toBe(true);
  expect(result.data.receipt.actor.id).toBe(owner.userId);
  expect(result.data.receipt.revision).toBe(current.data.revision + 1);
  expect(result.data.receipt[scope]).toMatchObject({ preset, fontPair: preset });
  expect(result.data.receipt[scope === 'internal' ? 'publication' : 'internal']).toEqual(current.data[scope === 'internal' ? 'publication' : 'internal']);
  return result.data.receipt;
}
async function fonts(preset: AppearancePresetId, scope: 'internal' | 'publication') {
  const pair = appearanceFontPairs[preset], selector = scope === 'internal' ? '.demo-draft-editor' : '[aria-label="Public shared Demo"]';
  await browser('wait', '--fn', `!!document.querySelector(${JSON.stringify(selector)})`);
  await browser('wait', '--fn', `document.fonts.status==='loaded'&&${JSON.stringify([pair.display.family, pair.body.family])}.every(family=>Array.from(document.fonts).some(face=>face.family.replace(/^["']|["']$/g,'')===family&&face.status==='loaded'))`);
  const result = await evaluate(`(()=>{const root=document.querySelector(${JSON.stringify(selector)}),heading=root.querySelector('h1,h2'),style=getComputedStyle(root);return {preset:root.closest('[data-ossie-theme]')?.dataset.ossieTheme||document.documentElement.dataset.ossieTheme,pair:root.closest('[data-ossie-font-pair]')?.dataset.ossieFontPair||document.documentElement.dataset.ossieFontPair,body:style.fontFamily,heading:getComputedStyle(heading).fontFamily,faces:Array.from(document.fonts).filter(face=>face.status==='loaded').map(face=>face.family)}})()`);
  expect(result.preset).toBe(preset); expect(result.pair).toBe(preset);
  expect(result.body).toContain(pair.body.family); expect(result.heading).toContain(pair.display.family);
  return result;
}
async function contrastDiagnostics(preset: AppearancePresetId, width: number, scope: string) {
  const colors = await evaluate(`(() => {
    const rgb = value => { const match=value.match(/^rgba?\\(([^)]+)\\)$/); if(!match)return null;
      const channels=match[1].split(',').map(Number);return channels.length===3||channels[3]===1?channels.slice(0,3):null; };
    const luminance = channels => channels.map(value=>{value/=255;return value<=.04045?value/12.92:Math.pow((value+.055)/1.055,2.4)}).reduce((sum,value,index)=>sum+value*[.2126,.7152,.0722][index],0);
    return Array.from(document.querySelectorAll('.demo-editor-tools button,.demo-cta-button,.demo-text-note-name,.demo-highlight-hit')).filter(button=>button.getBoundingClientRect().width>0).map(button=>{
      const style=getComputedStyle(button);let background=style.backgroundColor,node=button;
      while(!rgb(background)&&node.parentElement){node=node.parentElement;background=getComputedStyle(node).backgroundColor;}
      const foreground=rgb(style.color),ground=rgb(background);
      return {name:button.getAttribute('aria-label')||button.textContent.trim(),disabled:button.disabled,color:style.color,background,opacity:style.opacity,
        contrast:foreground&&ground?(Math.max(luminance(foreground),luminance(ground))+.05)/(Math.min(luminance(foreground),luminance(ground))+.05):null};
    });
  })()`);
  await Bun.write(join(evidence, `${scope}-${preset}-${width}-contrast.json`), JSON.stringify(colors,null,2));
}
async function responsiveGeometry() {
  await evaluate(`(() => { window.theme149Geometry=null; const image=document.querySelector('.demo-screen-image img');
    let prior=image.getBoundingClientRect().toJSON(),samples=0;const started=performance.now();
    const sample=()=>{const last=image.getBoundingClientRect().toJSON();samples++;
      const stable=['width','height','left','top'].every(key=>Math.abs(prior[key]-last[key])<.1);
      if(stable||performance.now()-started>=8000){window.theme149Geometry={first:prior,last,stable,samples};return;}
      prior=last;requestAnimationFrame(sample);
    };requestAnimationFrame(()=>requestAnimationFrame(sample));return true;})()`);
  await browser('wait','--fn', "window.theme149Geometry?.stable&&!document.querySelector('.demo-screen-image').getAnimations({subtree:true}).some(animation=>['running','pending'].includes(animation.playState))");
}
async function responsiveCta(preset: AppearancePresetId, width: number) {
  const before = await evaluate(`(()=>{const button=document.querySelector('.demo-screen-image [aria-label="Theme149 CTA"]'),r=button.getBoundingClientRect();return {width:innerWidth,height:innerHeight,scroll:scrollY,rect:r.toJSON(),hit:document.elementFromPoint(r.left+r.width/2,r.top+r.height/2)?.outerHTML}})()`);
  const snapshot=await browser('snapshot','-i','-s','.demo-screen-image');
  const ref=snapshot.split('\n').find(line=>line.includes('button "Theme149 CTA"'))?.match(/\bref=(\w+)/)?.[1];
  if(!ref)throw Error('Actual saved CTA unavailable after resize');
  // Native focus exposes an offscreen target; wait for real image/overlay
  // ResizeObserver geometry and the hit target before the native pointer click.
  await browser('focus','@'+ref); await responsiveGeometry();
  await browser('wait','--fn', `(()=>{const button=document.querySelector('.demo-screen-image [aria-label="Theme149 CTA"]'),r=button.getBoundingClientRect();return !button.disabled&&r.top>=0&&r.bottom<=innerHeight&&document.elementFromPoint(r.left+r.width/2,r.top+r.height/2)?.closest('button')===button})()`);
  const after=await evaluate(`(()=>{const button=document.querySelector('.demo-screen-image [aria-label="Theme149 CTA"]'),r=button.getBoundingClientRect();return {width:innerWidth,height:innerHeight,scroll:scrollY,rect:r.toJSON(),hit:document.elementFromPoint(r.left+r.width/2,r.top+r.height/2)?.outerHTML,geometry:window.theme149Geometry}})()`);
  await Bun.write(join(evidence,`editor-${preset}-${width}-responsive.json`),JSON.stringify({before,after},null,2));
}
async function editorTheme(preset: AppearancePresetId, id: string) {
  await browser('set', 'viewport', '1280', '800');
  await open(`/projects/${project}?view=demos&contentId=${id}&contentEdit=1`);
  await browser('wait', '--text', 'All changes saved');
  await browser('wait', '--fn', "document.querySelector('.demo-screen-image img')?.naturalWidth===800");
  const font = await fonts(preset, 'internal');
  for (const width of [1280, 390, 320]) {
    await browser('set', 'viewport', String(width), width < 700 ? '844' : '800');
    await responsiveCta(preset,width); await click('Theme149 CTA');
    expect(await evaluate("document.activeElement?.getAttribute('aria-pressed')")).toBe('true');
    await click('Edit CTA position');
    const snapshot = await browser('snapshot', '-i', '-s', '.demo-screen-image');
    const ref = snapshot.split('\n').find(line=>line.includes('button "Move proposed CTA rectangle"'))?.match(/\bref=(\w+)/)?.[1];
    if (!ref) throw Error('Actual theme CTA move handle unavailable');
    await browser('focus', '@' + ref); await browser('press', 'Tab'); await browser('press', 'Shift+Tab');
    const geometry = await evaluate(`(()=>{const buttons=Array.from(document.querySelectorAll('.demo-cta-placement-handle'));return {width:innerWidth,overflow:document.documentElement.scrollWidth>innerWidth,context:document.querySelector('.demo-tool-context')?.textContent,handles:buttons.map(button=>{const r=button.getBoundingClientRect();return {name:button.getAttribute('aria-label'),width:r.width,height:r.height,top:r.top,bottom:r.bottom,reachable:document.elementFromPoint(r.left+r.width/2,r.top+r.height/2)?.closest('button')===button}})}})()`);
    expect(geometry.overflow).toBe(false); expect(geometry.context).toContain('Editing CTA position');
    expect(geometry.handles.length).toBe(2);
    for (const handle of geometry.handles) {
      expect(handle.width).toBeGreaterThanOrEqual(44); expect(handle.height).toBeGreaterThanOrEqual(44);
      expect(handle.reachable).toBe(true);
    }
    await contrastDiagnostics(preset, width, 'editor');
    await Bun.write(join(evidence, `editor-${preset}-${width}.json`), JSON.stringify({ font, geometry }, null, 2));
    await browser('screenshot', join(evidence, `editor-${preset}-${width}.png`), '--full');
    await browser('press', 'Escape');
    await browser('wait', '--fn', "document.activeElement?.getAttribute('aria-label')==='Edit CTA position'");
    expect(await evaluate("(()=>{const r=document.activeElement.getBoundingClientRect(),footer=document.querySelector('.workspace-compact-bottom')?.getBoundingClientRect();return r.top>=0&&r.bottom<=Math.min(innerHeight,footer?.top||innerHeight)})()")).toBe(true);
  }
}
async function publicTheme(preset: AppearancePresetId, path: string) {
  await browser('set', 'viewport', '1280', '800'); await open(path);
  await browser('wait', '--fn', "document.querySelector('.demo-screen-image img')?.naturalWidth===800");
  const font = await fonts(preset, 'publication');
  for (const width of [1280, 390, 320]) {
    await browser('set', 'viewport', String(width), width < 700 ? '844' : '800');
    await responsiveGeometry();
    const geometry = await evaluate("(()=>{const root=document.querySelector('[aria-label=\"Public shared Demo\"]'),img=root.querySelector('.demo-screen-image img');return {width:innerWidth,overflow:document.documentElement.scrollWidth>innerWidth,image:img.getBoundingClientRect().toJSON(),natural:[img.naturalWidth,img.naturalHeight],cta:root.querySelector('[aria-label=\"Theme149 CTA\"]')?.getBoundingClientRect().toJSON(),caption:root.querySelector('[aria-label=\"Text note body: Theme149 Note\"]')?.textContent,editorTools:!!root.querySelector('.demo-editor-tools')}})()");
    expect(geometry.overflow).toBe(false); expect(geometry.natural).toEqual([800,600]);
    expect(geometry.image.width).toBeGreaterThan(0); expect(geometry.cta.width).toBeGreaterThanOrEqual(44);
    expect(geometry.caption).toContain('Literal saved theme149 caption.'); expect(geometry.editorTools).toBe(false);
    await contrastDiagnostics(preset, width, 'public');
    await Bun.write(join(evidence, `public-${preset}-${width}.json`), JSON.stringify({ font, geometry }, null, 2));
    await browser('screenshot', join(evidence, `public-${preset}-${width}.png`), '--full');
  }
}
native('six current Organization themes preserve Demo authoring and independently restyle one existing immutable public Link', async () => {
  try {
    const s = await savedDemo(), before = await pin(s.id);
    const initial = (await request(`/api/organizations/${org}/appearance`)).data;
    const appearanceAudit = await fixture.db`SELECT * FROM audit_events WHERE target_id=${org} AND operation='organization.appearance.changed' ORDER BY id`;
    const receipts = [];
    for (const preset of themes) {
      receipts.push(await appearance('internal', preset));
      await editorTheme(preset, s.id); expect(await pin(s.id)).toEqual(before);
      expect((await request(`/api/organizations/${org}/appearance`)).data.publication).toEqual(initial.publication);
    }
    const saved = decodeDraft(new Uint8Array(before.draft[0].encoded_state));
    const published = await request(`/api/contents/${s.id}/publication-operations/${crypto.randomUUID()}`,
      { generation: 1, revision: before.draft[0].revision, draftDigest: createHash('sha256').update(JSON.stringify(saved)).digest('hex') });
    expect(published.status).toBe(200);
    const publicationId = published.data.operation.publication.id;
    const linked = await request(`/api/contents/${s.id}/link-operations/${crypto.randomUUID()}`,
      { publicationId, name: 'Theme149 current Link', slug: 'theme149-demo', expiresAt: null });
    expect(linked.status).toBe(200);
    const immutable = await pin(s.id), internal = (await request(`/api/organizations/${org}/appearance`)).data.internal;
    const publicPath = '/theme149-organization/theme149-project/share/theme149-demo';
    for (const preset of themes) {
      receipts.push(await appearance('publication', preset));
      await publicTheme(preset, publicPath); expect(await pin(s.id)).toEqual(immutable);
      expect((await request(`/api/organizations/${org}/appearance`)).data.internal).toEqual(internal);
      const copy = await request('/api/public/links/theme149-organization/theme149-project/theme149-demo');
      expect(copy.status).toBe(200); expect(copy.data.draft).toEqual(saved);
      expect(copy.data.publicationTheme).toBe(preset); expect(copy.data.publicationFontPair).toBe(preset);
    }
    const final = (await request(`/api/organizations/${org}/appearance`)).data;
    expect(final.revision).toBe(initial.revision + 12);
    const audits = await fixture.db`SELECT * FROM audit_events WHERE target_id=${org} AND operation='organization.appearance.changed' ORDER BY id`;
    expect(audits.slice(0,appearanceAudit.length)).toEqual(appearanceAudit); expect(audits.length).toBe(appearanceAudit.length+12);
    expect(audits.slice(appearanceAudit.length).map((row:{actor_id:string})=>row.actor_id)).toEqual(Array(12).fill(owner.userId));
    const operations = await fixture.db`SELECT operation_id,audit_event_id FROM organization_appearance_operations WHERE organization_id=${org} ORDER BY operation_id`;
    expect(operations.length).toBe(12);
    expect(operations.map((row:{operation_id:string})=>row.operation_id).sort()).toEqual(receipts.map(receipt=>receipt.operationId).sort());
    expect(operations.map((row:{audit_event_id:string})=>row.audit_event_id).sort()).toEqual(receipts.map(receipt=>receipt.auditId).sort());
    // Each intentionally mounted public reader sends view + reached, never
    // Finish. Assert actual accepted transport payloads and durable visit/event
    // counts instead of calling reader navigation a read-only analytics path.
    const deadline = Date.now()+7000;
    while (analytics.length<12 && Date.now()<deadline) await Bun.sleep(20);
    expect(analytics.length).toBe(12); expect(analytics.map(row=>row.status)).toEqual(Array(12).fill(204));
    expect(analytics.filter((row:any)=>row.body.kind==='view').length).toBe(6);
    expect(analytics.filter((row:any)=>row.body.kind==='reached').length).toBe(6);
    expect((await fixture.db`SELECT * FROM demo_link_visits WHERE content_id=${s.id}`).length).toBe(6);
    expect((await fixture.db`SELECT * FROM demo_link_events WHERE content_id=${s.id}`).length).toBe(6);
    expect(await readFile(s.original)).toEqual(s.bytes); expect(await readFile(s.thumbnail)).toEqual(s.thumbnailBytes);
    await Bun.write(join(evidence, 'appearance-receipts.json'), JSON.stringify(receipts,null,2));
    await Bun.write(join(evidence, 'public-analytics.json'), JSON.stringify(analytics,null,2));
  } catch (error) {
    await Bun.write(join(evidence,'failure.geometry.json'),JSON.stringify(await evaluate("({width:innerWidth,height:innerHeight,scroll:scrollY,theme:document.documentElement.dataset.ossieTheme,active:document.activeElement?.outerHTML,geometry:window.theme149Geometry})"),null,2));
    await browser('screenshot',join(evidence,'failure.png'),'--full');
    await Bun.write(join(evidence,'failure.snapshot.txt'),await browser('snapshot'));
    throw error;
  }
}, 240000);
