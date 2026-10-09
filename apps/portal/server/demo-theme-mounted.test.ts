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
import { HocuspocusProviderWebsocket } from '@hocuspocus/provider';
import { LocalAwarenessProvider } from '../src/local-awareness-provider';
import { runFreshSourceProcess } from './fresh-source-process';
import { observeBrowserZoomProfile, retireBrowserZoomProfile, setBrowserPageZoom, measureBrowserZoom, type BrowserProcessIdentity } from './browser-zoom-fixture';
import { assertDialogTitleClearance, dialogTitleClearanceExpression } from './dialog-title-clearance-fixture';
import { croppedStageSeed, cropStagePattern, stageCrop183, cropStageGeometryExpression, cropStageFocusExpression } from './demo-crop-stage-fixture';
import { assertRichBodyLinkInvalid, richBodyLinkGeometry, richBodyWithLink } from './rich-body-link-fixture';

// Actual built App + authenticated HTTP/SQL/collaboration. Appearance writes
// are intentional Admin operations; public reader loads also emit view/reached
// analytics. This case makes no all-theme zoom/contrast/OS-IME claim.
const enabled = Bun.env.OSSIE_BROWSER_ACCEPTANCE === '1';
const native = enabled ? test : test.skip;
const session = `ossie-demo-theme149-${crypto.randomUUID().slice(0, 8)}`;
const zoomSession = `ossie-demo-zoom177-${crypto.randomUUID().slice(0, 8)}`;
let activeSession = session, zoomProfile: string | null = null, zoomIdentities: BrowserProcessIdentity[] = [];
let zoomReceiptLabel='zoom177';
const themes: AppearancePresetId[] = ['confetti', 'midnight-signal', 'citrus-field', 'atelier', 'quiet-current', 'ossie-pop'];
let storage: string, evidence: string, browserStarted = false;
let fixture: ReturnType<typeof createHttpFixture>;
let service: Awaited<ReturnType<typeof createCollaboration>>, server: ReturnType<typeof Bun.serve>;
let owner: Awaited<ReturnType<typeof fixture.signup>>, org: string, project: string;
const analytics: Array<{ status: number; body: unknown }> = [];

async function browser(...args: string[]) {
  browserStarted = true;
  const result = await runFreshSourceProcess({ command: ['agent-browser', '--session', activeSession, ...args], cwd: process.cwd(),
    env: { PATH: Bun.env.PATH! }, deadlineMs: 30_000, maxBytes: 2 * 1024 * 1024 });
  if (result.exit) throw Error(`Theme149 ${args[0]}: ${result.stderr || result.stdout}`);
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
  try { if (browserStarted) await browser('close');
    if (zoomProfile) { await retireBrowserZoomProfile(zoomProfile, zoomIdentities, evidence, zoomReceiptLabel); await rm(zoomProfile, { recursive: true }); }
  } finally {
    try { await service?.close(); } finally {
      server?.stop(true);
      try { await fixture?.teardown(); } finally { if (storage) await rm(storage, { recursive: true, force: true }); }
    }
  }
  console.info('Closed theme149 fixture', JSON.stringify({ schema: fixture?.schema, storage, evidence, session: activeSession }));
});

async function savedDemo(family = 149) {
  const bytes = await sharp({ create: { width: 800, height: 600, channels: 4, background: family === 149 ? '#6C4DF6' : family === 180 ? '#1C7654' : family === 181 ? '#1D7654' : '#1B7654' } }).png().toBuffer();
  const upload = await fetch(`${server.url.origin}/api/projects/${project}/media/uploads/${crypto.randomUUID()}?filename=theme${family}.png`, {
    method: 'POST', headers: { cookie: owner.client.cookie, origin: server.url.origin, 'content-type': 'image/png' }, body: bytes
  });
  expect(upload.status).toBe(201);
  const asset = (await upload.json()).asset.id as string;
  const bootstrap = buildCaptureDraft('demo', `Six-theme Demo${family}`, 'Same saved content in six themes', [{ assetId: asset,
    width: 800, height: 600, instruction: `Theme${family} captured Screen`, altText: `Synthetic ${family === 149 ? "purple" : "green"} screenshot${family}`,
    sourceUrl: null, click: { x: .2, y: .3 } }]);
  // Seed valid authored rectangles before Content creation. Native assertions
  // concern presentation and guarded entry, rather than claiming creation proof.
  const doc = new Y.Doc(); Y.applyUpdate(doc, bootstrap.state);
  const draft = decodeDraft(bootstrap.state);
  if (draft.kind !== 'demo') throw Error('Expected Demo seed');
  const screen = draft.chapters[0]!.screens[0]!, cta = createId(), highlight = createId(), note = createId();
  createDemoCta(doc, cta, { title: `Theme${family} CTA`, accessibleText: `Theme${family} CTA`, rect: { x: .05, y: .65, width: .25, height: .2 },
    destination: { type: 'finish' }, style: 'primary' }, { screenId: screen.id, previousOverlayId: screen.overlays.at(-1)!.id, nextOverlayId: null }, {});
  createDemoHighlight(doc, highlight, { title: `Theme${family} Highlight`, tooltip: `Literal theme${family} tooltip`, rect: { x: .6, y: .1, width: .3, height: .25 },
    style: 'outline', intensity: 'medium', color: 'primary' }, { screenId: screen.id, previousOverlayId: cta, nextOverlayId: null }, {});
  createDemoTextNote(doc, note, { title: `Theme${family} Note`, rect: { x: .6, y: .65, width: .3, height: .25 } },
    { screenId: screen.id, previousOverlayId: highlight, nextOverlayId: null }, {});
  const overlays = doc.getMap('draft').get('overlays') as Y.Map<Y.Map<unknown>>;
  const paragraph = (overlays.get(note)!.get('body') as Y.XmlFragment).get(0) as Y.XmlElement;
  const text = new Y.XmlText(); text.insert(0, `Literal saved theme${family} caption.`); paragraph.insert(0, [text]);
  const state = Y.encodeStateAsUpdate(doc), canonical = decodeDraft(state); doc.destroy();
  const auth = (await fixture.db`SELECT s.id::text,user_id::text,u.name,u.email,active_organization_id::text
    FROM sessions s JOIN users u ON u.id=s.user_id WHERE user_id=${owner.userId} AND kind='portal'`)[0] as Session;
  const created = await fixture.db.begin(tx => createContent(tx, auth, { id: project, organizationId: org }, { state, canonical }, 'capture', [asset]));
  const media = (await fixture.db`SELECT original_key,thumbnail_key FROM media_assets WHERE id=${asset}`)[0];
  return { id: created.content.id as string, asset, bytes, screen: screen.id, guide: screen.overlays[0]!.id, original: join(storage, media.original_key),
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

async function focusedZoomAction(name: string, label: string) {
  const value = await evaluate(`(() => {const b=document.activeElement,r=b.getBoundingClientRect(),modal=b.closest('[role=dialog]'),footer=document.querySelector('.workspace-compact-bottom')?.getBoundingClientRect();
    const hit=(x,y)=>document.elementFromPoint(x,y)?.closest('button')===b;
    return {name:b.getAttribute('aria-label')||b.textContent.trim(),disabled:b.disabled,rect:r.toJSON(),modal:modal?.getBoundingClientRect().toJSON(),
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
  const exposure = await evaluate(`(() => {const b=document.activeElement,r=b.getBoundingClientRect();const footer=document.querySelector('.workspace-compact-bottom')?.getBoundingClientRect();const ancestors=[];for(let node=b.parentElement;node;node=node.parentElement){const style=getComputedStyle(node);ancestors.push({tag:node.tagName,className:node.className,overflowY:style.overflowY,scrollBehavior:style.scrollBehavior,scrollTop:node.scrollTop,clientHeight:node.clientHeight,scrollHeight:node.scrollHeight,rect:node.getBoundingClientRect().toJSON()});}return {name:b.getAttribute('aria-label')||b.textContent.trim(),modal:!!b.closest('[role=dialog]'),rect:r.toJSON(),scrollY,windowMaxScroll:document.scrollingElement.scrollHeight-innerHeight,ancestors,viewport:{width:innerWidth,height:innerHeight},limit:Math.min(innerHeight,footer?.height>0?footer.top:innerHeight)}})()`);
  let scrolls = 0, after = exposure; const settlements=[];
  // Native vertical scrolling is allowed at 200%; retain the strict full-target
  // oracle after native/protocol focus exposes a fractional clipped edge.
  while (!after.modal && (after.rect.top < 0 || after.rect.bottom > after.limit) && scrolls < 4) {
    expect(after.name).toBe(name); const beforeKey=after;
    await browser('press', after.rect.top < 0 ? 'ArrowUp' : 'ArrowDown'); scrolls++;
    // Native keyboard scrolling can continue after the protocol key dispatch.
    // Observe motion and two stable frames; the deadline is diagnostic only,
    // and the full target oracle below still decides whether exposure succeeded.
    const settlement=await evaluate(`new Promise(resolve=>{const before=${JSON.stringify(beforeKey)},node=document.activeElement;let frame,timer,prior,moved=false,stable=0,frames=0;
      const initial=JSON.stringify({top:before.rect.top,bottom:before.rect.bottom,scroll:before.ancestors.map(owner=>owner.scrollTop)});
      const finish=(timedOut,focusLost=false)=>{clearTimeout(timer);cancelAnimationFrame(frame);resolve({timedOut,focusLost,moved,stable,frames});};
      const sample=()=>{if(!node.isConnected||document.activeElement!==node||(node.getAttribute('aria-label')||node.textContent.trim())!==before.name){finish(false,true);return;}
        const rect=node.getBoundingClientRect(),scroll=[];for(let owner=node.parentElement;owner;owner=owner.parentElement)scroll.push(owner.scrollTop);
        const current=JSON.stringify({top:rect.top,bottom:rect.bottom,scroll});frames++;moved=moved||current!==initial;stable=moved&&current===prior?stable+1:0;prior=current;
        if(moved&&stable>=2){finish(false);return;}frame=requestAnimationFrame(sample);};
      timer=setTimeout(()=>finish(true),1000);frame=requestAnimationFrame(sample);})`);
    settlements.push(settlement);expect(settlement.focusLost).toBe(false);
    after = await evaluate(`(() => {const b=document.activeElement,r=b.getBoundingClientRect();const footer=document.querySelector('.workspace-compact-bottom')?.getBoundingClientRect();const ancestors=[];for(let node=b.parentElement;node;node=node.parentElement){const style=getComputedStyle(node);ancestors.push({tag:node.tagName,className:node.className,overflowY:style.overflowY,scrollBehavior:style.scrollBehavior,scrollTop:node.scrollTop,clientHeight:node.clientHeight,scrollHeight:node.scrollHeight,rect:node.getBoundingClientRect().toJSON()});}return {name:b.getAttribute('aria-label')||b.textContent.trim(),modal:!!b.closest('[role=dialog]'),rect:r.toJSON(),scrollY,windowMaxScroll:document.scrollingElement.scrollHeight-innerHeight,ancestors,viewport:{width:innerWidth,height:innerHeight},limit:Math.min(innerHeight,footer?.height>0?footer.top:innerHeight)}})()`);
    expect(after.name).toBe(name);
  }
  await Bun.write(join(evidence, `${label}-native-scroll.json`), JSON.stringify({ before: exposure, after, scrolls, settlements }, null, 2));
  await focusedZoomAction(name, label); await browser('press', 'Enter');
}

async function until(check: () => boolean | Promise<boolean>, label: string) {
  const deadline = Date.now() + 7000;
  while (!await check()) { if (Date.now() > deadline) throw Error(`Timed out: ${label}`); await Bun.sleep(15); }
}
function pointPeer(client: { cookie: string }, id: string, generation: number) {
  const Socket = WebSocket as unknown as new (url: string, options: { headers: Record<string, string> }) => WebSocket;
  class AuthSocket extends Socket { constructor(url: string) { super(url, { headers: { cookie: client.cookie, origin: server.url.origin } }); } }
  const websocket = new HocuspocusProviderWebsocket({ url: `${server.url.origin.replace('http:', 'ws:')}/api/collaboration/${id}/${generation}`, WebSocketPolyfill: AuthSocket, maxAttempts: 1 });
  const doc = new Y.Doc(); let status = 'initial';
  const provider = new LocalAwarenessProvider({ websocketProvider: websocket, name: `draft:${id}:${generation}`, document: doc, token: '', flushDelay: false, onStatus: value => { status = value.status; } });
  provider.attach();
  return { doc, async ready() { await until(() => provider.isSynced && !provider.hasUnsyncedChanges, 'authorized point peer sync'); },
    diagnostics: () => ({ status, synced: provider.isSynced, unsynced: provider.hasUnsyncedChanges }),
    close() { provider.destroy(); websocket.destroy(); doc.destroy(); } };
}
function guidePoint(draft: ReturnType<typeof decodeDraft>, id: string) {
  if (draft.kind !== 'demo') throw Error('Expected Demo');
  const guide = draft.chapters.flatMap(chapter => chapter.screens.flatMap(screen => screen.overlays)).find(overlay => overlay.id === id);
  if (guide?.type !== 'guide') throw Error('Expected captured Guide'); return guide.point;
}
async function savedPoint(s: Awaited<ReturnType<typeof savedDemo>>, revision: number, point: { x: number; y: number }, peer: ReturnType<typeof pointPeer>) {
  await browser('wait', '--text', 'All changes saved');
  await until(async () => (await pin(s.id)).draft[0].revision === revision, 'saved point revision');
  await until(() => JSON.stringify(guidePoint(decodeDraft(Y.encodeStateAsUpdate(peer.doc)), s.guide)) === JSON.stringify(point), 'live peer point projection');
  expect(peer.diagnostics()).toEqual({ status: 'connected', synced: true, unsynced: false }); return pin(s.id);
}
async function assertPointTransition(s: Awaited<ReturnType<typeof savedDemo>>, before: Awaited<ReturnType<typeof pin>>, state: Awaited<ReturnType<typeof pin>>, writes: number, point: { x: number; y: number }) {
  const original = decodeDraft(new Uint8Array(before.draft[0].encoded_state)); if (original.kind !== 'demo') throw Error('Expected Demo');
  const expected = { ...original, chapters: original.chapters.map(chapter => ({ ...chapter, screens: chapter.screens.map(screen => 'cardKind' in screen ? screen : ({ ...screen,
    overlays: screen.overlays.map(overlay => overlay.id === s.guide && overlay.type === 'guide' ? { ...overlay, point } : overlay) })) })) };
  expect(decodeDraft(new Uint8Array(state.draft[0].encoded_state))).toEqual(expected); expect(state.draft[0].projection).toEqual(expected);
  for (const key of ['content', 'draft', 'project'] as const) expect(state[key][0].revision).toBe(before[key][0].revision + writes);
  const stable = (row: Record<string, any>, keys: string[]) => Object.fromEntries(Object.entries(row).filter(([key]) => !keys.includes(key)));
  for (const key of ['content', 'project'] as const) expect(stable(state[key][0], ['revision','updated_at'])).toEqual(stable(before[key][0], ['revision','updated_at']));
  expect(stable(state.draft[0], ['revision','encoded_state','projection'])).toEqual(stable(before.draft[0], ['revision','encoded_state','projection']));
  expect(state.history.length).toBe(before.history.length + writes); expect(state.audit.length).toBe(before.audit.length + writes);
  expect(state.history.slice(0, before.history.length)).toEqual(before.history); expect(state.audit.slice(0, before.audit.length)).toEqual(before.audit);
  const added = state.history.slice(before.history.length);
  for (const row of added) {
    const audit = state.audit.find((audit: any) => audit.id === row.audit_event_id);
    expect(row.actor_id).toBe(owner.userId); expect(audit).toMatchObject({ actor_id: owner.userId, operation: 'content.draft.edited', target_id: s.id });
    expect(audit.summary.changes.guidePositions).toBe(1); expect(decodeDraft(new Uint8Array(row.encoded_state))).toEqual(row.projection);
  }
  expect(added.at(-1)?.projection).toEqual(expected);
  for (const key of ['media', 'publications', 'links'] as const) expect(state[key]).toEqual(before[key]);
  const identity = (row: any) => `${row.asset_id}:${row.reference_kind}:${row.reference_id}`;
  expect(state.references.filter((row: any) => before.references.some((old: any) => identity(old) === identity(row)))).toEqual(before.references);
  expect(state.references.filter((row: any) => !before.references.some((old: any) => identity(old) === identity(row))))
    .toEqual(added.map((row: any) => ({ asset_id: s.asset, project_id: project, reference_id: row.id, reference_kind: 'history' })).sort((a: any, b: any) => a.reference_id.localeCompare(b.reference_id)));
  expect(await readFile(s.original)).toEqual(s.bytes); expect(await readFile(s.thumbnail)).toEqual(s.thumbnailBytes);
}
async function coordinates(x: string, y: string) {
  await browser('snapshot', '-i'); await browser('find', 'label', 'X position (%)', 'fill', x);
  await browser('find', 'label', 'Y position (%)', 'fill', y);
}
async function selectedGuide(label: string) {
  await browser('wait', '--fn', `!document.querySelector('[role=dialog]')&&document.activeElement?.id==='demo-selected-heading'`);
  const value = await evaluate(`(() => {const node=document.activeElement,r=node.getBoundingClientRect(),footer=document.querySelector('.workspace-compact-bottom')?.getBoundingClientRect();return {name:node.textContent,rect:r.toJSON(),footer:footer?.height>0?footer.top:innerHeight,height:innerHeight}})()`);
  await Bun.write(join(evidence, `${label}-selected.json`), JSON.stringify(value,null,2));
  expect(value.name).toContain('Theme177 captured Screen'); expect(value.rect.top).toBeGreaterThanOrEqual(0); expect(value.rect.bottom).toBeLessThanOrEqual(Math.min(value.footer,value.height));
}
async function previewPoint(point: { x: number; y: number }, label: string) {
  await browser('wait', '--fn', `document.querySelector('.demo-private-preview .demo-screen-image img')?.naturalWidth===800`);
  await responsiveGeometry();
  const value = await evaluate(`(() => {const root=document.querySelector('.demo-private-preview'),img=root.querySelector('.demo-screen-image img'),r=img.getBoundingClientRect(),p=root.querySelector('.demo-guide-target .demo-guide-point')||root.querySelector('.demo-guide-point'),pr=p.getBoundingClientRect();return {image:r.toJSON(),point:pr.toJSON(),left:p.style.left,top:p.style.top,note:root.querySelector('[aria-label="Text note body: Theme177 Note"]')?.textContent,overflow:document.documentElement.scrollWidth>innerWidth}})()`);
  await Bun.write(join(evidence, `${label}-point.json`),JSON.stringify(value,null,2));
  expect(value.left).toBe(`${point.x*100}%`); expect(value.top).toBe(`${point.y*100}%`);
  // The point span is the source-relative anchor inside the larger hit target.
  expect(Math.abs(value.point.left + value.point.width/2 - value.image.left - point.x*value.image.width)).toBeLessThan(2);
  expect(Math.abs(value.point.top + value.point.height/2 - value.image.top - point.y*value.image.height)).toBeLessThan(2);
  expect(value.note).toContain('Literal saved theme177 caption.'); expect(value.overflow).toBe(false);
  await browser('screenshot',join(evidence,`${label}.png`),'--full');
}

async function invalidCoordinateVisibility(first: 'x' | 'y', invalidFields: ('x' | 'y')[], values: {x:string;y:string}, label: string, modal = true) {
  await browser('wait', '--fn', `document.activeElement?.id==='demo-guide-${first}'&&document.getElementById('demo-guide-${first}-error')&&document.getAnimations().every(a=>a.playState!=='running'&&!a.pending)`);
  const value = await evaluate(`(() => {const input=document.getElementById('demo-guide-${first}'),owner=input.closest('.document-editor-inspector-fields')||input.closest('.document-editor-inspector'),r=owner.getBoundingClientRect();
    const bounds={left:Math.max(0,r.left+owner.clientLeft),right:Math.min(innerWidth,r.left+owner.clientLeft+owner.clientWidth),top:Math.max(0,r.top+owner.clientTop),bottom:Math.min(innerHeight,r.top+owner.clientTop+owner.clientHeight)};
    const hit=node=>{const q=node.getBoundingClientRect(),at=document.elementFromPoint(q.left+q.width/2,q.top+q.height/2);return at===node||node.contains(at)};
    return {active:document.activeElement.id,modal:!!input.closest('[role=dialog]'),bounds,owner:r.toJSON(),scrollTop:owner.scrollTop,overflow:document.documentElement.scrollWidth>innerWidth,
      fields:['x','y'].map(field=>{const control=document.getElementById('demo-guide-'+field),wrapper=control.closest('.draft-label-field'),name=wrapper.querySelector('label'),error=document.getElementById('demo-guide-'+field+'-error');
        return {field,value:control.value,invalid:control.getAttribute('aria-invalid'),associated:!error||control.getAttribute('aria-describedby').split(' ').includes(error.id),label:name.textContent,error:error?.textContent,
          rects:{group:wrapper.getBoundingClientRect().toJSON(),label:name.getBoundingClientRect().toJSON(),input:control.getBoundingClientRect().toJSON(),error:error?.getBoundingClientRect().toJSON()},hits:{label:hit(name),input:hit(control),error:error?hit(error):null}}}),
      disabled:Array.from(owner.querySelectorAll('button')).find(b=>b.textContent.trim()==='Apply position').disabled};})()`);
  await Bun.write(join(evidence,`${label}-field-visibility.json`),JSON.stringify(value,null,2));
  await browser('screenshot',join(evidence,`${label}-field-visibility.png`));
  expect(value.active).toBe(`demo-guide-${first}`);expect(value.modal).toBe(modal);expect(value.overflow).toBe(false);expect(value.disabled).toBe(true);
  for(const field of value.fields){expect(field.value).toBe(values[field.field as 'x'|'y']);expect(field.label).toBe(`${field.field.toUpperCase()} position (%)`);expect(field.associated).toBe(true);expect(field.invalid).toBe(String(invalidFields.includes(field.field)));
    if(invalidFields.includes(field.field))expect(field.error).toBe('Use a number from 0 to 100.');}
  for(const field of value.fields.filter((field:any)=>invalidFields.includes(field.field))) {
    expect(field.rects.input.width).toBeGreaterThanOrEqual(44);expect(field.rects.input.height).toBeGreaterThanOrEqual(44);
    for(const rect of Object.values(field.rects) as {left:number;right:number;top:number;bottom:number}[]){expect(rect.left).toBeGreaterThanOrEqual(value.bounds.left);expect(rect.right).toBeLessThanOrEqual(value.bounds.right);expect(rect.top).toBeGreaterThanOrEqual(value.bounds.top);expect(rect.bottom).toBeLessThanOrEqual(value.bounds.bottom);}
    expect(field.hits).toEqual({label:true,input:true,error:true});
  }
}
async function coordinateValidationCases(s: Awaited<ReturnType<typeof savedDemo>>, peer: ReturnType<typeof pointPeer>, before: Awaited<ReturnType<typeof pin>>, label: string, modal = true) {
  const prior=guidePoint(decodeDraft(new Uint8Array(before.draft[0].encoded_state)),s.guide);
  for(const sample of [{x:'101',y:'30',first:'x',invalid:['x']},{x:'30',y:'-1',first:'y',invalid:['y']},{x:'101',y:'-1',first:'x',invalid:['x','y']}] as const){
    await coordinates(sample.x,sample.y);await nativeZoomAction('Apply position',`${label}-invalid-${sample.first}-${sample.invalid.length}-apply`,true);
    expect(await pin(s.id)).toEqual(before);expect(guidePoint(decodeDraft(Y.encodeStateAsUpdate(peer.doc)),s.guide)).toEqual(prior);
    await invalidCoordinateVisibility(sample.first,[...sample.invalid],sample,`${label}-invalid-${sample.first}-${sample.invalid.length}`,modal);
  }
}

async function narrowCoordinateAlignment(s: Awaited<ReturnType<typeof savedDemo>>, peer: ReturnType<typeof pointPeer>, before: Awaited<ReturnType<typeof pin>>, preset: AppearancePresetId) {
  const canonical=decodeDraft(new Uint8Array(before.draft[0].encoded_state));
  if(canonical.kind!=='demo')throw Error('Expected saved Demo');
  const guide=canonical.chapters.flatMap(chapter=>chapter.screens.flatMap(screen=>screen.overlays)).find(overlay=>overlay.id===s.guide);
  if(guide?.type!=='guide')throw Error('Expected saved Guide title');
  for(const [width,height] of [[390,844],[320,568]]) {
    // Browser zoom stays 200%; physical viewport doubles the intended CSS size.
    await browser('set','viewport',String(width!*2),String(height!*2));
    await browser('wait','--fn',`innerWidth===${width}&&innerHeight===${height}`);
    const metrics=await evaluate(`({width:innerWidth,height:innerHeight,dpr:devicePixelRatio,scale:visualViewport.scale})`);
    expect(metrics).toEqual({width,height,dpr:2,scale:1});
    await coordinates('30','30');await coordinates('101','-1');await nativeZoomAction('Apply position',`${preset}-zoom178-${width}-invalid-apply`,true);
    expect(await pin(s.id)).toEqual(before);expect(guidePoint(decodeDraft(Y.encodeStateAsUpdate(peer.doc)),s.guide)).toEqual(guidePoint(decodeDraft(new Uint8Array(before.draft[0].encoded_state)),s.guide));
    await invalidCoordinateVisibility('x',['x','y'],{x:'101',y:'-1'},`${preset}-zoom178-${width}`);
    const clearance=await evaluate(dialogTitleClearanceExpression(`document.getElementById('demo-guide-x').closest('[role=dialog]')`));
    await Bun.write(join(evidence,`${preset}-zoom179-${width}-title-clearance.json`),JSON.stringify(clearance,null,2));
    await browser('screenshot',join(evidence,`${preset}-zoom179-${width}-title-clearance.png`));
    // The preceding SQL/peer pins and field oracle remain intact; this adds a
    // separate title-glyph/Close regression using the literal saved Guide title.
    assertDialogTitleClearance(clearance,`Guide: ${guide.title}`);
    const fields=await evaluate(`['x','y'].map(field=>{const node=document.getElementById('demo-guide-'+field),name=node.labels[0];return {field,label:name.textContent,input:node.getBoundingClientRect().toJSON(),labelRect:name.getBoundingClientRect().toJSON()}})`);
    await Bun.write(join(evidence,`${preset}-zoom178-${width}-alignment.json`),JSON.stringify({metrics,fields},null,2));
    expect(fields[0].input.top).toBe(fields[1].input.top);expect(fields[0].labelRect.top).toBe(fields[1].labelRect.top);
    // Native Tab leaves the invalid X field. A retained error must not refocus it.
    await browser('press','Tab');expect(await evaluate('document.activeElement.id')).toBe('demo-guide-y');
    await browser('find','label','Y position (%)','fill','-2');
    const retained=await evaluate(`({active:document.activeElement.id,xInvalid:document.getElementById('demo-guide-x').getAttribute('aria-invalid'),y:document.getElementById('demo-guide-y').value})`);
    expect(retained).toEqual({active:'demo-guide-y',xInvalid:'true',y:'-2'});expect(await pin(s.id)).toEqual(before);
    await Bun.write(join(evidence,`${preset}-zoom178-${width}-retained-focus.json`),JSON.stringify(retained,null,2));
  }
  await browser('set','viewport','1280','800');await measureBrowserZoom({browser,evaluate},evidence,`${preset}-zoom178-restored-editing`,640);
}

native('six-theme Demo Guide point Apply Undo Redo remain usable at actual 200% browser zoom', async () => {
  let peer: ReturnType<typeof pointPeer> | undefined, changedZoom = false, seed: Awaited<ReturnType<typeof savedDemo>> | undefined;
  let primaryFailure: unknown;
  const appearances = [], transitions = [];
  try {
    const s = await savedDemo(177); seed = s;
    const member = await fixture.signup('zoom177-peer');
    // Isolated fixture membership setup; the Project grant and selection use real APIs.
    await fixture.db`INSERT INTO organization_memberships(organization_id,user_id,role) VALUES(${org},${member.userId},'member')`;
    expect((await request(`/api/projects/${project}/members`, { userId: member.userId })).status).toBe(200);
    expect((await fixture.request('/api/organizations/select',member.client,{organizationId:org})).status).toBe(200);
    const initial = await pin(s.id), original = decodeDraft(new Uint8Array(initial.draft[0].encoded_state));
    const published = await request(`/api/contents/${s.id}/publication-operations/${crypto.randomUUID()}`, {generation:initial.draft[0].generation,revision:initial.draft[0].revision,draftDigest:createHash('sha256').update(JSON.stringify(original)).digest('hex')});
    expect(published.status).toBe(200);
    expect((await request(`/api/contents/${s.id}/link-operations/${crypto.randomUUID()}`,{publicationId:published.data.operation.publication.id,name:'Original point177',slug:'original-point177',expiresAt:null})).status).toBe(200);
    peer=pointPeer(member.client,s.id,initial.draft[0].generation); await peer.ready(); const before=await pin(s.id);
    const visits=await fixture.db`SELECT * FROM demo_link_visits WHERE content_id=${s.id}`, events=await fixture.db`SELECT * FROM demo_link_events WHERE content_id=${s.id}`;
    const orgBefore=(await fixture.db`SELECT * FROM organizations WHERE id=${org}`)[0];
    if(browserStarted)await browser('close');activeSession=zoomSession;zoomProfile=await mkdtemp('/tmp/ossie-demo-zoom177-profile-');
    await browser('--profile',zoomProfile,'open',server.url.origin+'/__auth');zoomIdentities=await observeBrowserZoomProfile(zoomProfile,evidence,'zoom177');
    await browser('set','viewport','1280','800');const route=`/projects/${project}?view=demos&contentId=${s.id}&contentEdit=1`;
    await open(route);await browser('wait','--text','All changes saved');const baselineZoom=await measureBrowserZoom({browser,evaluate},evidence,'zoom177-baseline100',1280);
    await browser('wait','--fn',`document.querySelector('.demo-screen-image img')?.naturalWidth===800`);
    if(original.kind!=='demo')throw Error('Expected Demo');const baselineGuide=original.chapters.flatMap(c=>c.screens.flatMap(screen=>screen.overlays)).find(overlay=>overlay.id===s.guide);if(baselineGuide?.type!=='guide')throw Error('Expected Guide');
    await nativeZoomAction(`Guide 1: ${baselineGuide.accessibleText}`,'zoom178-desktop-guide');await browser('wait','--text','X position (%)');
    await coordinateValidationCases(s,peer,before,'zoom178-desktop',false);
    await nativeZoomAction('Cancel position proposal','zoom178-desktop-cancel',true);expect(await pin(s.id)).toEqual(before);
    await setBrowserPageZoom({browser,evaluate},evidence,'zoom177',200);changedZoom=true;
    const presets: AppearancePresetId[]=['midnight-signal','atelier','quiet-current','confetti','citrus-field','ossie-pop'];
    for(const [index,preset] of presets.entries()) {
      appearances.push(await appearance('internal',preset));await open(route);await browser('wait','--text','All changes saved');await fonts(preset,'internal');
      const metrics=await measureBrowserZoom({browser,evaluate},evidence,`${preset}-zoom177-editor`,640);expect(metrics.outerHeight).toBe(baselineZoom.outerHeight);
      await browser('wait','--fn',`document.querySelector('.demo-screen-image img')?.naturalWidth===800`);
      const canonical=decodeDraft(new Uint8Array((await pin(s.id)).draft[0].encoded_state));if(canonical.kind!=='demo')throw Error('Expected Demo');
      const guide=canonical.chapters.flatMap(chapter=>chapter.screens.flatMap(screen=>screen.overlays)).find(overlay=>overlay.id===s.guide);if(guide?.type!=='guide')throw Error('Expected captured Guide');
      await nativeZoomAction(`Guide 1: ${guide.accessibleText}`,`${preset}-zoom177-guide`);await browser('wait','--text','X position (%)');
      const themeBefore=await pin(s.id),prior=guidePoint(canonical,s.guide);
      await coordinateValidationCases(s,peer,themeBefore,`${preset}-zoom177`);
      await narrowCoordinateAlignment(s,peer,themeBefore,preset);
      const literal={x:` ${35+index*3} `,y:` ${40+index*2} `},point={x:(35+index*3)/100,y:(40+index*2)/100};await coordinates(literal.x,literal.y);
      await browser('press','Escape');await selectedGuide(`${preset}-zoom177-candidate-closed`);expect(await pin(s.id)).toEqual(themeBefore);
      await nativeZoomAction('Edit details',`${preset}-zoom177-reopen`,true);await browser('wait','--text','X position (%)');
      expect(await evaluate(`({x:document.querySelector('[role=dialog] #demo-guide-x').value,y:document.querySelector('[role=dialog] #demo-guide-y').value})`)).toEqual(literal);expect(await pin(s.id)).toEqual(themeBefore);
      await nativeZoomAction('Apply position',`${preset}-zoom177-apply`,true);const applied=await savedPoint(s,before.draft[0].revision+index*3+1,point,peer);await assertPointTransition(s,before,applied,index*3+1,point);
      await nativeZoomAction('Done editing',`${preset}-zoom177-done`,true);await selectedGuide(`${preset}-zoom177-applied`);
      await nativeZoomAction('Undo',`${preset}-zoom177-undo`);const undone=await savedPoint(s,before.draft[0].revision+index*3+2,prior,peer);await assertPointTransition(s,before,undone,index*3+2,prior);
      await nativeZoomAction('Redo',`${preset}-zoom177-redo`);const redone=await savedPoint(s,before.draft[0].revision+index*3+3,point,peer);await assertPointTransition(s,before,redone,index*3+3,point);transitions.push({preset,point,revision:redone.draft[0].revision});
      await nativeZoomAction('Preview Demo',`${preset}-zoom177-preview`);await browser('wait','--text','Saved Draft preview');await measureBrowserZoom({browser,evaluate},evidence,`${preset}-zoom177-preview`,640);await previewPoint(point,`${preset}-zoom177-preview`);
      await nativeZoomAction('Back to editor',`${preset}-zoom177-back`,true);await browser('wait','--text','All changes saved');expect(await pin(s.id)).toEqual(redone);
      expect(await evaluate(`document.querySelector('#demo-selected-heading')?.textContent`)).toContain('Theme177 captured Screen');
      const old=await request('/api/public/links/theme149-organization/theme149-project/original-point177');expect(old.status).toBe(200);expect(old.data.draft).toEqual(original);
      expect(await fixture.db`SELECT * FROM demo_link_visits WHERE content_id=${s.id}`).toEqual(visits);expect(await fixture.db`SELECT * FROM demo_link_events WHERE content_id=${s.id}`).toEqual(events);
    }
    const organization=(await fixture.db`SELECT * FROM organizations WHERE id=${org}`)[0],keys=['internal_theme','internal_font_pair','internal_appearance_saved_at','internal_appearance_actor_id','internal_appearance_actor_name','appearance_revision'];
    const unchanged=(row:Record<string,any>)=>Object.fromEntries(Object.entries(row).filter(([key])=>!keys.includes(key)));
    expect(unchanged(organization)).toEqual(unchanged(orgBefore));expect(Number(organization.appearance_revision)).toBe(Number(orgBefore.appearance_revision)+6);
    const audits=await fixture.db`SELECT * FROM audit_events WHERE target_id=${org} AND operation='organization.appearance.changed' ORDER BY id`;
    for(const receipt of appearances)expect(audits.find((row:any)=>row.id===receipt.auditId)).toMatchObject({actor_id:owner.userId,organization_id:org});
    await Bun.write(join(evidence,'proof177.json'),JSON.stringify({contentId:s.id,assetId:s.asset,baselineZoom,appearances,transitions,expectedAuthorTransitions:18,peer:peer.diagnostics(),scope:'Actual App/HTTP/SQL/Hocuspocus/Settings200%; synthetic seed screenshots; no public browser navigation, capture permissions, Crop, touch or IME'},null,2));
  }catch(error){
    primaryFailure=error;
    if(seed)await Bun.write(join(evidence,'failure177-state.json'),JSON.stringify({current:await pin(seed.id),peer:peer?.diagnostics(),peerCanonical:peer?decodeDraft(Y.encodeStateAsUpdate(peer.doc)):null},null,2));
    await Bun.write(join(evidence,'failure177-snapshot.txt'),await browser('snapshot','-i').catch(()=>'Unavailable'));await browser('screenshot',join(evidence,'failure177.png'),'--full').catch(()=>{});throw error;
  }finally{peer?.close();if(changedZoom){try{
    await browser('set','viewport','1280','800');
    await setBrowserPageZoom({browser,evaluate},evidence,'zoom177',100);await open('/?tab=projects');await measureBrowserZoom({browser,evaluate},evidence,'zoom177-restored100',1280);
  }catch(error){if(primaryFailure)throw new AggregateError([primaryFailure,error],'Demo native assertion and browser restoration failed');throw error;}}}
},600000);

native('full App Text note invalid Link Apply focuses the retained address without saving',async()=>{
  let peer:ReturnType<typeof pointPeer>|undefined,seed:Awaited<ReturnType<typeof savedDemo>>|undefined;
  try{
    const s=await savedDemo(180);seed=s;const initial=await pin(s.id),canonical=decodeDraft(new Uint8Array(initial.draft[0].encoded_state));
    if(canonical.kind!=='demo')throw Error('Expected rich Note Demo');
    const note=canonical.chapters.flatMap(chapter=>chapter.screens.flatMap(screen=>screen.overlays)).find(overlay=>overlay.type==='text');
    if(note?.type!=='text')throw Error('Expected saved rich Note');
    const published=await request(`/api/contents/${s.id}/publication-operations/${crypto.randomUUID()}`,{generation:initial.draft[0].generation,revision:initial.draft[0].revision,draftDigest:createHash('sha256').update(JSON.stringify(canonical)).digest('hex')});expect(published.status).toBe(200);
    expect((await request(`/api/contents/${s.id}/link-operations/${crypto.randomUUID()}`,{publicationId:published.data.operation.publication.id,name:'Original rich180',slug:'original-rich180',expiresAt:null})).status).toBe(200);
    const member=await fixture.signup('rich180-peer');
    // Membership is fixture setup; admission uses the actual Project API.
    await fixture.db`INSERT INTO organization_memberships(organization_id,user_id,role) VALUES(${org},${member.userId},'member')`;
    expect((await request(`/api/projects/${project}/members`,{userId:member.userId})).status).toBe(200);
    expect((await fixture.request('/api/organizations/select',member.client,{organizationId:org})).status).toBe(200);
    peer=pointPeer(member.client,s.id,initial.draft[0].generation);await peer.ready();const before=await pin(s.id);
    const nativeOverlays=peer.doc.getMap('draft').get('overlays') as Y.Map<Y.Map<unknown>>,nativeNote=nativeOverlays.get(note.id)!,nativeBody=nativeNote.get('body') as Y.XmlFragment,nativeParagraph=nativeBody.get(0);
    const peerBefore=decodeDraft(Y.encodeStateAsUpdate(peer.doc));
    if(browserStarted)await browser('close');
    if(zoomProfile){await retireBrowserZoomProfile(zoomProfile,zoomIdentities,evidence,zoomReceiptLabel);await rm(zoomProfile,{recursive:true});zoomProfile=null;}
    activeSession=`ossie-demo-rich180-${crypto.randomUUID().slice(0,8)}`;zoomReceiptLabel='rich180';zoomProfile=await mkdtemp('/tmp/ossie-demo-rich180-profile-');
    await browser('--profile',zoomProfile,'open',server.url.origin+'/__auth');zoomIdentities=await observeBrowserZoomProfile(zoomProfile,evidence,'rich180');
    await browser('set','viewport','1280','800');await open(`/projects/${project}?view=demos&contentId=${s.id}&contentEdit=1`);
    await browser('wait','--text','All changes saved');await measureBrowserZoom({browser,evaluate},evidence,'rich180-desktop100',1280);
    await nativeZoomAction(`Select Text note: ${note.title}`,'rich180-select-note');
    await browser('wait','--fn',`document.querySelector('[contenteditable=true][aria-label="Text note body"]')?.textContent==='Literal saved theme180 caption.'`);
    // Mount/readiness cannot manufacture an author edit or replace native XML.
    expect(await pin(s.id)).toEqual(before);expect(decodeDraft(Y.encodeStateAsUpdate(peer.doc))).toEqual(peerBefore);
    expect(nativeOverlays.get(note.id)).toBe(nativeNote);expect(nativeNote.get('body')).toBe(nativeBody);expect(nativeBody.get(0)).toBe(nativeParagraph);
    const line=(await browser('snapshot','-i')).split('\n').find(row=>row.includes('textbox "Text note body"')),ref=line?.match(/ref=(e\d+)/)?.[1];if(!ref)throw Error('Actual rich Note body unavailable');
    await browser('focus',`@${ref}`);await browser('press','Control+a');
    const selection=await evaluate(`(()=>{const body=document.querySelector('[contenteditable=true][aria-label="Text note body"]'),selection=getSelection();return {text:selection.toString(),anchorInside:body.contains(selection.anchorNode),focusInside:body.contains(selection.focusNode),body:body.textContent}})()`);
    await Bun.write(join(evidence,'rich180-native-selection.json'),JSON.stringify(selection,null,2));expect(selection).toEqual({text:'Literal saved theme180 caption.',anchorInside:true,focusInside:true,body:'Literal saved theme180 caption.'});
    await nativeZoomAction('Link','rich180-toolbar-link',false,'.document-body-toolbar');
    const literal='javascript:alert(180)';await browser('find','label','Link address','fill',literal);
    await nativeZoomAction('Apply link','rich180-invalid-apply',true,'[role=dialog]:has(#document-body-link)');
    await browser('wait','--fn',`!!document.getElementById('document-body-link-error')&&document.getAnimations().every(animation=>!animation.pending&&animation.playState!=='running')`);
    const geometry=await evaluate(richBodyLinkGeometry);
    await Bun.write(join(evidence,'rich180-invalid-link.json'),JSON.stringify(geometry,null,2));await browser('screenshot',join(evidence,'rich180-invalid-link.png'));
    const current=await pin(s.id),peerAfter=decodeDraft(Y.encodeStateAsUpdate(peer.doc));
    await Bun.write(join(evidence,'rich180-invalid-conservation.json'),JSON.stringify({unchanged:JSON.stringify(current)===JSON.stringify(before),peerUnchanged:JSON.stringify(peerAfter)===JSON.stringify(peerBefore),peer:peer.diagnostics()},null,2));
    expect(current).toEqual(before);expect(peerAfter).toEqual(peerBefore);expect(peer.diagnostics()).toEqual({status:'connected',synced:true,unsynced:false});
    expect(nativeNote.get('body')).toBe(nativeBody);expect(nativeBody.get(0)).toBe(nativeParagraph);
    assertRichBodyLinkInvalid(geometry,literal);
    // The same rejected value/error must create a fresh focus request.
    await nativeZoomAction('Apply link','rich180-repeated-invalid-apply',true,'[role=dialog]:has(#document-body-link)');
    await browser('wait','--fn',`document.activeElement?.id==='document-body-link'`);
    const repeated=await evaluate(richBodyLinkGeometry);
    await Bun.write(join(evidence,'rich180-repeated-invalid-link.json'),JSON.stringify(repeated,null,2));
    expect(await pin(s.id)).toEqual(before);expect(decodeDraft(Y.encodeStateAsUpdate(peer.doc))).toEqual(peerBefore);
    assertRichBodyLinkInvalid(repeated,literal);
    // Correcting the proposal is local; retained validation must not pull focus
    // back after the user moves naturally to the Apply action.
    const correction='https://example.com/rich180-correction';
    await browser('find','label','Link address','fill',correction);await browser('press','End');
    expect(await evaluate(`document.activeElement?.id`)).toBe('document-body-link');
    await browser('press','Tab');
    const retained=await evaluate(`new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(()=>{const input=document.getElementById('document-body-link'),active=document.activeElement;resolve({value:input.value,error:document.getElementById('document-body-link-error')?.textContent,name:active.textContent.trim(),inside:active.closest('[role=dialog]')===input.closest('[role=dialog]')})})))`);
    await Bun.write(join(evidence,'rich180-correction-focus.json'),JSON.stringify(retained,null,2));
    expect(retained).toEqual({value:correction,error:'Enter a complete http or https address.',name:'Apply link',inside:true});
    await focusedZoomAction('Apply link','rich180-correction-retained-action');
    await nativeZoomAction('Cancel','rich180-cancel',true,'[role=dialog]:has(#document-body-link)');
    await browser('wait','--fn',`!document.getElementById('document-body-link')&&document.getAnimations().every(animation=>!animation.pending&&animation.playState!=='running')`);
    const returned=await evaluate(`(()=>{const active=document.activeElement;return {name:active.textContent.trim(),toolbar:!!active.closest('.document-body-toolbar'),dialog:!!active.closest('[role=dialog]')}})()`);
    await Bun.write(join(evidence,'rich180-cancel-focus.json'),JSON.stringify(returned,null,2));
    expect(returned).toEqual({name:'Link',toolbar:true,dialog:false});await focusedZoomAction('Link','rich180-cancel-return');
    expect(await pin(s.id)).toEqual(before);expect(decodeDraft(Y.encodeStateAsUpdate(peer.doc))).toEqual(peerBefore);
    expect(nativeNote.get('body')).toBe(nativeBody);expect(nativeBody.get(0)).toBe(nativeParagraph);
    expect(peer.diagnostics()).toEqual({status:'connected',synced:true,unsynced:false});
  }catch(error){
    if(seed)await Bun.write(join(evidence,'failure180-state.json'),JSON.stringify({current:await pin(seed.id),peer:peer?.diagnostics(),peerCanonical:peer?decodeDraft(Y.encodeStateAsUpdate(peer.doc)):null},null,2));
    await Bun.write(join(evidence,'failure180-snapshot.txt'),await browser('snapshot','-i').catch(()=> 'Unavailable'));await browser('screenshot',join(evidence,'failure180.png'),'--full').catch(()=>{});throw error;
  }finally{peer?.close();}
},180000);

function richNote(draft: ReturnType<typeof decodeDraft>, id: string) {
  if(draft.kind!=='demo')throw Error('Expected rich Demo');
  const note=draft.chapters.flatMap(chapter=>chapter.screens.flatMap(screen=>screen.overlays)).find(overlay=>overlay.id===id);
  if(note?.type!=='text')throw Error('Expected rich Text note');return note;
}
async function richTransition(s: Awaited<ReturnType<typeof savedDemo>>,noteId:string,before:Awaited<ReturnType<typeof pin>>,writes:number,body:ReturnType<typeof richNote>['body'],peer:ReturnType<typeof pointPeer>){
  await browser('wait','--text','All changes saved');
  await until(async()=>(await pin(s.id)).draft[0].revision===before.draft[0].revision+writes,'saved rich-body revision');
  await until(()=>JSON.stringify(richNote(decodeDraft(Y.encodeStateAsUpdate(peer.doc)),noteId).body)===JSON.stringify(body),'rich-body peer convergence');
  expect(peer.diagnostics()).toEqual({status:'connected',synced:true,unsynced:false});
  const state=await pin(s.id),original=decodeDraft(new Uint8Array(before.draft[0].encoded_state));if(original.kind!=='demo')throw Error('Expected Demo');
  const expected={...original,chapters:original.chapters.map(chapter=>({...chapter,screens:chapter.screens.map(screen=>'cardKind' in screen?screen:({...screen,overlays:screen.overlays.map(overlay=>overlay.id===noteId&&overlay.type==='text'?{...overlay,body}:overlay)}))}))};
  expect(decodeDraft(new Uint8Array(state.draft[0].encoded_state))).toEqual(expected);expect(state.draft[0].projection).toEqual(expected);
  const stable=(row:Record<string,any>,keys:string[])=>Object.fromEntries(Object.entries(row).filter(([key])=>!keys.includes(key)));
  for(const key of ['content','draft','project'] as const)expect(state[key][0].revision).toBe(before[key][0].revision+writes);
  for(const key of ['content','project'] as const)expect(stable(state[key][0],['revision','updated_at'])).toEqual(stable(before[key][0],['revision','updated_at']));
  expect(stable(state.draft[0],['revision','encoded_state','projection'])).toEqual(stable(before.draft[0],['revision','encoded_state','projection']));
  expect(state.history.slice(0,before.history.length)).toEqual(before.history);expect(state.audit.slice(0,before.audit.length)).toEqual(before.audit);
  expect(state.history.length).toBe(before.history.length+writes);expect(state.audit.length).toBe(before.audit.length+writes);
  const added=state.history.slice(before.history.length);
  for(const row of added){const audit=state.audit.find((audit:any)=>audit.id===row.audit_event_id);expect(row.actor_id).toBe(owner.userId);expect(audit).toMatchObject({actor_id:owner.userId,operation:'content.draft.edited',target_id:s.id});expect(audit.summary.changes.textNoteBodies).toBe(1);expect(audit.summary.changes.bodies).toBe(0);expect(decodeDraft(new Uint8Array(row.encoded_state))).toEqual(row.projection);}
  expect(added.at(-1)?.projection).toEqual(expected);
  for(const key of ['media','publications','links'] as const)expect(state[key]).toEqual(before[key]);
  const identity=(row:any)=>`${row.asset_id}:${row.reference_kind}:${row.reference_id}`;
  expect(state.references.filter((row:any)=>before.references.some((old:any)=>identity(old)===identity(row)))).toEqual(before.references);
  expect(state.references.filter((row:any)=>!before.references.some((old:any)=>identity(old)===identity(row))))
    .toEqual(added.map((row:any)=>({asset_id:s.asset,project_id:project,reference_id:row.id,reference_kind:'history'})).sort((a:any,b:any)=>a.reference_id.localeCompare(b.reference_id)));
  expect(await readFile(s.original)).toEqual(s.bytes);expect(await readFile(s.thumbnail)).toEqual(s.thumbnailBytes);return state;
}
async function selectRichBody(text:string,label:string){
  await browser('wait','--fn',`(()=>{const body=document.querySelector('[role=dialog] [contenteditable=true][aria-label=\"Text note body\"]');return !!body&&body.checkVisibility()&&body.textContent===${JSON.stringify(text)}})()`);
  const line=(await browser('snapshot','-i')).split('\n').find(row=>row.includes('textbox "Text note body"')),ref=line?.match(/ref=(e\d+)/)?.[1];if(!ref)throw Error('Actual rich body unavailable');
  await browser('focus',`@${ref}`);await browser('press','Control+a');
  const selected=await evaluate(`(()=>{const body=document.querySelector('[contenteditable=true][aria-label="Text note body"]'),selection=getSelection();return {text:selection.toString(),anchorInside:body.contains(selection.anchorNode),focusInside:body.contains(selection.focusNode),body:body.textContent}})()`);
  await Bun.write(join(evidence,`${label}-selection.json`),JSON.stringify(selected,null,2));expect(selected).toEqual({text,anchorInside:true,focusInside:true,body:text});
}

native('six-theme Text note Link Apply Undo Redo remain usable at actual 200% browser zoom',async()=>{
  let peer:ReturnType<typeof pointPeer>|undefined,seed:Awaited<ReturnType<typeof savedDemo>>|undefined,changedZoom=false,primaryFailure:unknown;
  const appearances=[],transitions=[];
  try{
    const s=await savedDemo(181);seed=s;const initial=await pin(s.id),original=decodeDraft(new Uint8Array(initial.draft[0].encoded_state));if(original.kind!=='demo')throw Error('Expected rich Demo');
    const note=original.chapters.flatMap(chapter=>chapter.screens.flatMap(screen=>screen.overlays)).find(overlay=>overlay.type==='text');if(note?.type!=='text')throw Error('Expected rich Note');
    const publication=await request(`/api/contents/${s.id}/publication-operations/${crypto.randomUUID()}`,{generation:initial.draft[0].generation,revision:initial.draft[0].revision,draftDigest:createHash('sha256').update(JSON.stringify(original)).digest('hex')});expect(publication.status).toBe(200);
    expect((await request(`/api/contents/${s.id}/link-operations/${crypto.randomUUID()}`,{publicationId:publication.data.operation.publication.id,name:'Original rich zoom180',slug:'original-rich-zoom180',expiresAt:null})).status).toBe(200);
    const member=await fixture.signup('rich180-zoom-peer');
    // Isolated membership setup precedes real Project admission and baseline.
    await fixture.db`INSERT INTO organization_memberships(organization_id,user_id,role) VALUES(${org},${member.userId},'member')`;
    expect((await request(`/api/projects/${project}/members`,{userId:member.userId})).status).toBe(200);expect((await fixture.request('/api/organizations/select',member.client,{organizationId:org})).status).toBe(200);
    peer=pointPeer(member.client,s.id,initial.draft[0].generation);await peer.ready();const before=await pin(s.id),orgBefore=(await fixture.db`SELECT * FROM organizations WHERE id=${org}`)[0];
    const visits=await fixture.db`SELECT * FROM demo_link_visits WHERE content_id=${s.id}`,events=await fixture.db`SELECT * FROM demo_link_events WHERE content_id=${s.id}`;
    const overlays=peer.doc.getMap('draft').get('overlays') as Y.Map<Y.Map<unknown>>,nativeNote=overlays.get(note.id)!,nativeBody=nativeNote.get('body') as Y.XmlFragment,paragraph=nativeBody.get(0);
    if(browserStarted)await browser('close');if(zoomProfile){await retireBrowserZoomProfile(zoomProfile,zoomIdentities,evidence,zoomReceiptLabel);await rm(zoomProfile,{recursive:true});}
    activeSession=`ossie-demo-rich-zoom180-${crypto.randomUUID().slice(0,8)}`;zoomReceiptLabel='richZoom180';zoomProfile=await mkdtemp('/tmp/ossie-demo-rich-zoom180-profile-');
    await browser('--profile',zoomProfile,'open',server.url.origin+'/__auth');zoomIdentities=await observeBrowserZoomProfile(zoomProfile,evidence,'richZoom180');await browser('set','viewport','1280','800');
    const route=`/projects/${project}?view=demos&contentId=${s.id}&contentEdit=1`;await open(route);await browser('wait','--text','All changes saved');const baselineZoom=await measureBrowserZoom({browser,evaluate},evidence,'richZoom180-baseline100',1280);
    expect(await pin(s.id)).toEqual(before);expect(decodeDraft(Y.encodeStateAsUpdate(peer.doc))).toEqual(original);
    await setBrowserPageZoom({browser,evaluate},evidence,'richZoom180',200);changedZoom=true;
    for(const [index,preset] of (['midnight-signal','atelier','quiet-current','confetti','citrus-field','ossie-pop'] as AppearancePresetId[]).entries()){
      appearances.push(await appearance('internal',preset));await open(route);await browser('wait','--text','All changes saved');await fonts(preset,'internal');
      const metrics=await measureBrowserZoom({browser,evaluate},evidence,`${preset}-rich180-editor`,640);expect(metrics.outerHeight).toBe(baselineZoom.outerHeight);
      const themeBefore=await pin(s.id),prior=richNote(decodeDraft(new Uint8Array(themeBefore.draft[0].encoded_state)),note.id).body,text='Literal saved theme181 caption.';
      await nativeZoomAction(`Select Text note: ${note.title}`,`${preset}-rich180-select-note`);await nativeZoomAction('Edit details',`${preset}-rich180-open-details`,true);await browser('wait','--fn',`(()=>{const body=document.querySelector('[role=dialog] [contenteditable=true][aria-label="Text note body"]');return !!body&&body.checkVisibility()&&body.textContent===${JSON.stringify(text)}})()`);
      expect(await pin(s.id)).toEqual(themeBefore);expect(decodeDraft(Y.encodeStateAsUpdate(peer.doc))).toEqual(decodeDraft(new Uint8Array(themeBefore.draft[0].encoded_state)));expect(peer.diagnostics()).toEqual({status:'connected',synced:true,unsynced:false});expect(overlays.get(note.id)).toBe(nativeNote);expect(nativeNote.get('body')).toBe(nativeBody);expect(nativeBody.get(0)).toBe(paragraph);
      await selectRichBody(text,`${preset}-rich180`);await nativeZoomAction('Link',`${preset}-rich180-toolbar-link`,false,'.document-body-toolbar');
      const literal='javascript:alert(180)';await browser('find','label','Link address','fill',literal);await nativeZoomAction('Apply link',`${preset}-rich180-invalid-apply`,true,'[role=dialog]:has(#document-body-link)');
      await browser('wait','--fn',`document.activeElement?.id==='document-body-link'&&document.getAnimations().every(animation=>!animation.pending&&animation.playState!=='running')`);
      const invalid=await evaluate(richBodyLinkGeometry);await Bun.write(join(evidence,`${preset}-rich180-invalid.json`),JSON.stringify(invalid,null,2));await browser('screenshot',join(evidence,`${preset}-rich180-invalid.png`));
      expect(await pin(s.id)).toEqual(themeBefore);expect(decodeDraft(Y.encodeStateAsUpdate(peer.doc))).toEqual(decodeDraft(new Uint8Array(themeBefore.draft[0].encoded_state)));expect(peer.diagnostics()).toEqual({status:'connected',synced:true,unsynced:false});expect(overlays.get(note.id)).toBe(nativeNote);expect(nativeNote.get('body')).toBe(nativeBody);expect(nativeBody.get(0)).toBe(paragraph);assertRichBodyLinkInvalid(invalid,literal);
      const title=await evaluate(dialogTitleClearanceExpression(`document.getElementById('document-body-link').closest('[role=dialog]')`));await Bun.write(join(evidence,`${preset}-rich180-title.json`),JSON.stringify(title,null,2));assertDialogTitleClearance(title,'Add a link');
      const href=`https://example.com/rich180/${preset}`;await browser('find','label','Link address','fill',href);
      await nativeZoomAction('Apply link',`${preset}-rich180-valid-apply`,true,'[role=dialog]:has(#document-body-link)');
      const body=richBodyWithLink(text,href),applied=await richTransition(s,note.id,before,index*3+1,body,peer);
      await browser('wait','--fn',`!document.getElementById('document-body-link')`);await nativeZoomAction('Done editing',`${preset}-rich180-done`,true);
      await nativeZoomAction('Undo',`${preset}-rich180-undo`);await richTransition(s,note.id,before,index*3+2,prior,peer);
      await nativeZoomAction('Redo',`${preset}-rich180-redo`);const redone=await richTransition(s,note.id,before,index*3+3,body,peer);transitions.push({preset,href,revision:redone.draft[0].revision});
      expect(nativeNote.get('body')).toBe(nativeBody);expect(nativeBody.get(0)).toBe(paragraph);
      await nativeZoomAction('Preview Demo',`${preset}-rich180-preview`);await browser('wait','--text','Saved Draft preview');await measureBrowserZoom({browser,evaluate},evidence,`${preset}-rich180-preview`,640);
      await browser('wait','--fn',`Array.from(document.querySelectorAll('.demo-preview-text-notes a')).some(anchor=>anchor.getAttribute('href')===${JSON.stringify(href)})`);
      const anchor=await evaluate(`(()=>{const a=Array.from(document.querySelectorAll('.demo-preview-text-notes a')).find(a=>a.getAttribute('href')===${JSON.stringify(href)});return {href:a.getAttribute('href'),normalized:a.href,text:a.textContent,target:a.target,rel:a.rel}})()`);
      await Bun.write(join(evidence,`${preset}-rich180-preview-anchor.json`),JSON.stringify(anchor,null,2));await browser('screenshot',join(evidence,`${preset}-rich180-preview.png`));expect(anchor).toEqual({href,normalized:href,text,target:'_blank',rel:'noopener noreferrer nofollow'});
      await nativeZoomAction('Back to editor',`${preset}-rich180-back`,true);await browser('wait','--text','All changes saved');expect(await pin(s.id)).toEqual(redone);
      await nativeZoomAction(`Select Text note: ${note.title}`,`${preset}-rich180-reopen-note`);await nativeZoomAction('Edit details',`${preset}-rich180-reopen-details`,true);await browser('wait','--fn',`(()=>{const body=document.querySelector('[role=dialog] [contenteditable=true][aria-label="Text note body"]');return !!body&&body.checkVisibility()&&body.textContent===${JSON.stringify(text)}})()`);expect(await pin(s.id)).toEqual(redone);
      expect(nativeNote.get('body')).toBe(nativeBody);expect(nativeBody.get(0)).toBe(paragraph);await nativeZoomAction('Done editing',`${preset}-rich180-reopened-done`,true);
      const old=await request('/api/public/links/theme149-organization/theme149-project/original-rich-zoom180');expect(old.status).toBe(200);expect(old.data.draft).toEqual(original);
      expect(await fixture.db`SELECT * FROM demo_link_visits WHERE content_id=${s.id}`).toEqual(visits);expect(await fixture.db`SELECT * FROM demo_link_events WHERE content_id=${s.id}`).toEqual(events);
    }
    const organization=(await fixture.db`SELECT * FROM organizations WHERE id=${org}`)[0],keys=['internal_theme','internal_font_pair','internal_appearance_saved_at','internal_appearance_actor_id','internal_appearance_actor_name','appearance_revision'];
    const stable=(row:Record<string,any>)=>Object.fromEntries(Object.entries(row).filter(([key])=>!keys.includes(key)));expect(stable(organization)).toEqual(stable(orgBefore));expect(Number(organization.appearance_revision)).toBe(Number(orgBefore.appearance_revision)+6);
    const audits=await fixture.db`SELECT * FROM audit_events WHERE target_id=${org} AND operation='organization.appearance.changed' ORDER BY id`;for(const receipt of appearances)expect(audits.find((row:any)=>row.id===receipt.auditId)).toMatchObject({actor_id:owner.userId,organization_id:org});
    await Bun.write(join(evidence,'proof-rich180-zoom.json'),JSON.stringify({contentId:s.id,assetId:s.asset,baselineZoom,appearances,transitions,expectedBodyTransitions:18,peer:peer.diagnostics(),scope:'Actual App/HTTP/SQL/Hocuspocus/Chrome Settings200; synthetic seed PNG; safe anchors inspected without external navigation; no painted-caption readability, touch/IME, capture permission or Crop claim'},null,2));
  }catch(error){primaryFailure=error;if(seed)await Bun.write(join(evidence,'failure-rich180-zoom-state.json'),JSON.stringify({current:await pin(seed.id),peer:peer?.diagnostics(),canonical:peer?decodeDraft(Y.encodeStateAsUpdate(peer.doc)):null},null,2));await Bun.write(join(evidence,'failure-rich180-zoom-snapshot.txt'),await browser('snapshot','-i').catch(()=>'Unavailable'));await browser('screenshot',join(evidence,'failure-rich180-zoom.png'),'--full').catch(()=>{});throw error;
  }finally{peer?.close();if(changedZoom){try{await browser('set','viewport','1280','800');await setBrowserPageZoom({browser,evaluate},evidence,'richZoom180',100);await open('/?tab=projects');await measureBrowserZoom({browser,evaluate},evidence,'richZoom180-restored100',1280);}catch(error){if(primaryFailure)throw new AggregateError([primaryFailure,error],'Rich-body assertion and browser restoration failed');throw error;}}}
},600000);


native('actual App cropped Screen keeps its source plane, clipped rectangles and keyboard link geometry',async()=>{
  let seedId:string|undefined,peer:ReturnType<typeof pointPeer>|undefined;
  let hiddenLinkChecks=0,restoredLinkChecks=0;
  try {
    if(browserStarted)await browser('close');
    if(zoomProfile){await retireBrowserZoomProfile(zoomProfile,zoomIdentities,evidence,zoomReceiptLabel);await rm(zoomProfile,{recursive:true});zoomProfile=null;zoomIdentities=[];}
    activeSession=`ossie-demo-crop-stage183-${crypto.randomUUID().slice(0,8)}`;zoomProfile=await mkdtemp('/tmp/ossie-demo-crop-stage183-profile-');zoomReceiptLabel='cropStage183';
    await browser('--profile',zoomProfile,'open',server.url.origin+'/__auth');zoomIdentities=await observeBrowserZoomProfile(zoomProfile,evidence,zoomReceiptLabel);
    for(const [sourceWidth,sourceHeight] of [[800,600],[600,900]] as const){
      const bytes=await sharp(Buffer.from(cropStagePattern(sourceWidth,sourceHeight))).png().toBuffer();
      const upload=await fetch(`${server.url.origin}/api/projects/${project}/media/uploads/${crypto.randomUUID()}?filename=crop183-${sourceWidth}.png`,{method:'POST',headers:{cookie:owner.client.cookie,origin:server.url.origin,'content-type':'image/png'},body:new Uint8Array(bytes)});expect(upload.status).toBe(201);const asset=(await upload.json()).asset.id as string;
      const seed=croppedStageSeed(asset,sourceWidth,sourceHeight);
      const auth=(await fixture.db`SELECT s.id::text,user_id::text,u.name,u.email,active_organization_id::text FROM sessions s JOIN users u ON u.id=s.user_id WHERE user_id=${owner.userId} AND kind='portal'`)[0] as Session;
      const created=await fixture.db.begin(tx=>createContent(tx,auth,{id:project,organizationId:org},{state:seed.state,canonical:seed.canonical},'capture',[asset]));const id=created.content.id as string;seedId=id;
      const before=await pin(id),media=before.media.find((row:any)=>row.id===asset);if(!media)throw Error('Expected original media');const originalPath=join(storage,media.original_key),thumbnailPath=join(storage,media.thumbnail_key),thumbnail=await readFile(thumbnailPath);
      peer=pointPeer(owner.client,id,before.draft[0].generation);await peer.ready();
      const conserved=async()=>{expect(await pin(id)).toEqual(before);expect(decodeDraft(Y.encodeStateAsUpdate(peer!.doc))).toEqual(seed.canonical);expect(peer!.diagnostics()).toEqual({status:'connected',synced:true,unsynced:false});expect(await readFile(originalPath)).toEqual(bytes);expect(await readFile(thumbnailPath)).toEqual(thumbnail);};
      for(const width of [1280,390]){
        const label=`crop183-${sourceWidth}-${width}`;await browser('set','viewport',String(width),width===390?'844':'800');await open(`/projects/${project}?view=demos&contentId=${id}&contentEdit=1`);await browser('wait','--text','All changes saved');
        await browser('wait','--fn',`document.querySelector('.demo-screen-image img')?.naturalWidth===${sourceWidth}`);await evaluate('document.fonts.ready.then(()=>true)');await responsiveGeometry();await conserved();
        const capture=async(suffix:string)=>{const value=await evaluate(cropStageGeometryExpression());await Bun.write(join(evidence,`${label}-${suffix}.json`),JSON.stringify(value,null,2));await browser('screenshot',join(evidence,`${label}-${suffix}.png`),'--full');return value;};
        const geometry=await capture('fit');
        // Expectations derive from the literal source/crop, never the production projection helper.
        expect(geometry.natural).toEqual({width:sourceWidth,height:sourceHeight});expect(geometry.pageOverflow).toBe(false);expect(geometry.clip).toEqual({x:'clip',y:'clip'});
        // Chromium lays out CSS dimensions in 1/64px units; compare the literal
        // expected height within one unit rather than amplify rounding as a ratio.
        expect(Math.abs(geometry.viewport.height-geometry.viewport.width*sourceHeight*stageCrop183.height/(sourceWidth*stageCrop183.width))).toBeLessThanOrEqual(1/64);
        expect(geometry.image.width).toBeCloseTo(geometry.viewport.width/stageCrop183.width,1);expect(geometry.image.height).toBeCloseTo(geometry.viewport.height/stageCrop183.height,1);
        expect(geometry.image.left).toBeCloseTo(geometry.viewport.left-geometry.image.width*stageCrop183.x,1);expect(geometry.image.top).toBeCloseTo(geometry.viewport.top-geometry.image.height*stageCrop183.y,1);
        expect(geometry.guide).toBeTruthy();expect((geometry.guide.left+geometry.guide.width/2-geometry.viewport.left)/geometry.viewport.width).toBeCloseTo((.4-stageCrop183.x)/stageCrop183.width,3);expect((geometry.guide.top+geometry.guide.height/2-geometry.viewport.top)/geometry.viewport.height).toBeCloseTo((.6-stageCrop183.y)/stageCrop183.height,3);
        const snapshot=await browser('snapshot','-i','-s','.demo-screen-image');expect(snapshot).toContain('partial Crop183 CTA');expect(snapshot).not.toContain('outside Crop183 CTA');expect(snapshot).not.toContain('edge Crop183 CTA');
        expect(geometry.rectangles.filter((row:any)=>row.text.includes('outside')||row.text.includes('edge'))).toEqual([]);
        for(const rect of Object.values(geometry.partial) as any[]){expect(rect).toBeTruthy();expect(Math.min(rect.right,geometry.viewport.right)-Math.max(rect.left,geometry.viewport.left)).toBeGreaterThan(0);expect(Math.min(rect.bottom,geometry.viewport.bottom)-Math.max(rect.top,geometry.viewport.top)).toBeGreaterThan(0);}
        expect(geometry.partial.cta.left).toBeLessThan(geometry.viewport.left);expect(geometry.partial.highlight.right).toBeGreaterThan(geometry.viewport.right);expect(geometry.partial.note.bottom).toBeGreaterThan(geometry.viewport.bottom);
        const focusStates:unknown[]=[];
        const focusState=async(step:string)=>{
          const state={step,...await evaluate(cropStageFocusExpression(step==='before'))};
          focusStates.push(state);
          await Bun.write(join(evidence,`${label}-native-focus-states.json`),JSON.stringify({scopedSnapshot:snapshot,states:focusStates},null,2));
          return state;
        };
        const nativeNoteFocus=async(prefix:string,visible:boolean)=>{
          const currentSnapshot=await browser('snapshot','-i','-s','.demo-screen-image');
          const row=currentSnapshot.split('\n').find(row=>row.includes(visible?'link "partial complete Crop183 prose. Read original source."':'button "Select Text note: partial Crop183 Note"'));
          const ref=row?.match(/ref=(e\d+)/)?.[1];if(!ref)throw Error('Original note focus target unavailable');
          await browser('focus',`@${ref}`);await focusState(`${prefix}-focus`);await browser('press','Tab');const next=await focusState(`${prefix}-Tab`);
          expect(next.active.label).toBe('Guide 2: Visible Crop183 target');await browser('press','Shift+Tab');const returned=await focusState(`${prefix}-Shift+Tab`);
          expect(visible?returned.activeIsLink:returned.activeIsName).toBe(true);expect(returned.active.inSourcePlane).toBe(true);
          if(visible)expect(returned.active.href).toBe('https://example.com/crop183/partial');
          else {expect(returned.link.tabindex).toBe('-1');expect(returned.body.tabindex).toBe('-1');}
          expect(returned.cropScroll).toEqual({left:0,top:0});expect(returned.bodyScroll).toEqual({left:0,top:0});
        };
        const initialFocus=await focusState('before'),initialHidden=!initialFocus.linkVisible;
        if(initialHidden){hiddenLinkChecks++;expect(initialFocus.link.tabIndex).toBe(-1);expect(initialFocus.body.tabIndex).toBe(-1);}
        await nativeNoteFocus('fit',!initialHidden);
        // Composition capture is a separate browser operation from native focus.
        const after=await capture('note-link-focus');await focusState('after-screenshot');
        expect(after.image.width).toBe(geometry.image.width);expect(after.image.height).toBe(geometry.image.height);expect(after.image.left-after.viewport.left).toBeCloseTo(geometry.image.left-geometry.viewport.left,1);expect(after.image.top-after.viewport.top).toBeCloseTo(geometry.image.top-geometry.viewport.top,1);expect(after.scroll).toEqual({left:0,top:0});await conserved();
        for(const zoom of [100,200]){
          await browser('find','role','combobox','click','--name','Stage zoom','--exact');await browser('find','role','option','click','--name',`${zoom}%`,'--exact');await responsiveGeometry();
          const exposed=await focusState(`zoom-${zoom}-before`);expect(exposed.linkIsOriginal).toBe(true);
          if(initialHidden&&exposed.linkVisible){restoredLinkChecks++;expect(exposed.link.tabindex).toBe(null);expect(exposed.link.tabIndex).toBe(0);await nativeNoteFocus(`zoom-${zoom}`,true);}
          const scaled=await capture(`zoom-${zoom}`);expect(scaled.viewport.width).toBeCloseTo(sourceWidth*stageCrop183.width*zoom/100,1);expect(scaled.viewport.height).toBeCloseTo(sourceHeight*stageCrop183.height*zoom/100,1);expect(scaled.image.width).toBeCloseTo(sourceWidth*zoom/100,1);expect(scaled.image.left-scaled.viewport.left).toBeCloseTo(-sourceWidth*stageCrop183.x*zoom/100,1);await conserved();
        }
        const canonical=seed.canonical;if(canonical.kind!=='demo')throw Error('Expected Demo');const excluded=canonical.chapters[0]!.screens[0]!.overlays.find(overlay=>overlay.id===seed.excludedGuide);if(excluded?.type!=='guide')throw Error('Expected excluded Guide');
        if(width===390)await nativeZoomAction('Choose Chapter & Screen',`${label}-contents`);await nativeZoomAction(`Guide: ${excluded.title}`,`${label}-excluded-guide`);
        if(!await evaluate(`!!Array.from(document.querySelectorAll('input')).find(input=>input.id==='demo-guide-x'&&input.checkVisibility())`))await nativeZoomAction('Edit details',`${label}-excluded-details`);
        await browser('wait','--text','X position (%)');expect(await evaluate(`({x:document.getElementById('demo-guide-x').value,y:document.getElementById('demo-guide-y').value})`)).toEqual({x:'10',y:'10'});await conserved();await browser('screenshot',join(evidence,`${label}-excluded-guide-repair.png`),'--full');if(width===390)await nativeZoomAction('Done editing',`${label}-excluded-done`,true);
        await nativeZoomAction('Preview Demo',`${label}-preview`);await browser('wait','--text','Saved Draft preview');await browser('wait','--fn',`!!document.querySelector('.demo-screen-image img')&&document.querySelector('.demo-screen-image img').naturalWidth===${sourceWidth}`);await capture('private-preview');
        const preview=await browser('snapshot','-i');expect(preview).toContain('partial Crop183 CTA');expect(preview).not.toContain('outside Crop183 CTA');expect(preview).not.toContain('edge Crop183 CTA');expect(preview).toContain('partial complete Crop183 prose. Read original source.');expect(preview).not.toContain('outside complete Crop183 prose.');expect(preview).not.toContain('edge complete Crop183 prose.');
        // A clipped inline caption link may be partially exposed; only focus/no-drift
        // is measured there. Complete safe prose belongs to this readable fallback.
        expect(await evaluate(`(()=>{const notes=document.querySelector('.demo-preview-text-notes');return {text:notes?.textContent,links:Array.from(notes?.querySelectorAll('a')??[]).map(link=>({href:link.getAttribute('href'),text:link.textContent}))}})()`)).toEqual({text:'Text notespartial Crop183 Notepartial complete Crop183 prose. Read original source.',links:[{href:'https://example.com/crop183/partial',text:'partial complete Crop183 prose. Read original source.'}]});await conserved();
        await nativeZoomAction('Back to editor',`${label}-back`,true);await browser('wait','--text','All changes saved');await conserved();
      }
      peer.close();peer=undefined;
    }
    expect(hiddenLinkChecks).toBeGreaterThan(0);expect(restoredLinkChecks).toBeGreaterThan(0);
    await Bun.write(join(evidence,'proof183-stage.json'),JSON.stringify({hiddenLinkChecks,restoredLinkChecks,scope:'Actual App with initially saved crop; two patterned source aspect ratios, editor/private playback, native visible link focus, wholly clipped descendant Tab exclusion/restoration and stage zoom; no UI Crop Save, existing Publication or public reading claim'},null,2));
  }catch(error){if(seedId)await Bun.write(join(evidence,'failure183-stage-state.json'),JSON.stringify({current:await pin(seedId),peer:peer?.diagnostics()},null,2));await Bun.write(join(evidence,'failure183-stage-snapshot.txt'),await browser('snapshot','-i').catch(()=>'Unavailable'));await browser('screenshot',join(evidence,'failure183-stage.png'),'--full').catch(()=>{});throw error;
  }finally{peer?.close();}
},300000);
