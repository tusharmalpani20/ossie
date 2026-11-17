import {isDedicatedTestDatabasePath,isDedicatedTestDatabasePort} from './test-database-target';
import { afterAll, beforeAll, expect, test } from 'bun:test';
import { createHash } from 'node:crypto';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import sharp from 'sharp';
import * as Y from 'yjs';
import { buildCaptureDraft, createDemoCta, createDemoTextNote, createId, decodeDraft } from '@ossie/shared';
import { createContent } from './content-store';
import { createHttpFixture } from './http-test-fixture';
import { createCollaboration } from './collaboration';
import { createApi } from './api';
import type { Session } from './core';

// Actual built App/private Preview and immutable public reader acceptance.
// Fixture creation/publication precede conserved pins; public analytics are
// separately declared. No external link navigation or OS/device coverage claim.
const enabled = Bun.env.OSSIE_BROWSER_ACCEPTANCE === '1';
const native = enabled ? test : test.skip;
const session = `ossie-demo-caption152-${crypto.randomUUID().slice(0, 8)}`;
let storage: string, evidence: string, browserStarted = false;
let fixture: ReturnType<typeof createHttpFixture>;
let service: Awaited<ReturnType<typeof createCollaboration>>, server: ReturnType<typeof Bun.serve>;
let owner: Awaited<ReturnType<typeof fixture.signup>>, org: string, project: string;
const analytics: Array<{ status: number; body: unknown }> = [];
// Controlled transport-only image refusal; actual metadata/authority reads still use createApi.
let refusedOriginal: string | null = null;
let heldOriginal: { asset: string; promise: Promise<void>; release: () => void; requests: number } | null = null;
const refusedImageReads: string[] = [];
function releaseHeldOriginal() { const held=heldOriginal;heldOriginal=null;held?.release(); }

async function browser(...args: string[]) {
  browserStarted = true;
  const child = Bun.spawn(['agent-browser', '--session', session, ...args], { stdout: 'pipe', stderr: 'pipe' });
  const [out, err, code] = await Promise.all([new Response(child.stdout).text(), new Response(child.stderr).text(), child.exited]);
  if (code) throw Error(`Caption152 ${args[0]}: ${err || out}`);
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
  storage = await mkdtemp('/tmp/ossie-demo-caption152-storage-');
  evidence = await mkdtemp('/tmp/ossie-demo-caption152-evidence-');
  fixture = createHttpFixture({ storageRoot: storage }, { schemaPrefix: 'ossie_demo_caption152' });
  await fixture.setup();
  owner = await fixture.signup('caption152-author'); org = await fixture.organization(owner.client, 'caption152-organization');
  project = (await fixture.request(`/api/organizations/${org}/projects`, owner.client,
    { name: 'Caption152 Project', slug: 'caption152-project' })).data.project.id;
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
    if (heldOriginal && path === `/api/projects/${project}/media/${heldOriginal.asset}/original`) {
      heldOriginal.requests++; await heldOriginal.promise;
    }
    if (refusedOriginal && path === `/api/projects/${project}/media/${refusedOriginal}/original`) {
      refusedImageReads.push(path); return Response.json({ error: 'Synthetic image delivery refusal.' }, { status: 503, headers: { 'Cache-Control': 'no-store' } });
    }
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
  console.info('Closed caption152 fixture', JSON.stringify({ schema: fixture?.schema, storage, evidence, session }));
});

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

async function capturedDemo() {
  const bytes = await sharp({ create: { width: 800, height: 600, channels: 4, background: '#6C4DF6' } }).png().toBuffer();
  const upload = await fetch(`${server.url.origin}/api/projects/${project}/media/uploads/${crypto.randomUUID()}?filename=caption152.png`, {
    method: 'POST', headers: { cookie: owner.client.cookie, origin: server.url.origin, 'content-type': 'image/png' }, body: bytes
  });
  expect(upload.status).toBe(201); const asset = (await upload.json()).asset.id as string;
  const bootstrap = buildCaptureDraft('demo', 'Complete captions152', 'Both saved Overlay orders retain passive rich prose.',
    ['Note before CTA152', 'Note after CTA152'].map(instruction => ({ assetId: asset, width: 800, height: 600,
      instruction, altText: 'Synthetic purple screenshot152', sourceUrl: null, click: { x: .5, y: .7 } })));
  const draft = bootstrap.canonical;
  if (draft.kind !== 'demo') throw Error('Expected captured Demo');
  const doc = new Y.Doc(); Y.applyUpdate(doc, bootstrap.state);
  const notes: string[] = [], ctas: string[] = [];
  for (const [index, screen] of draft.chapters[0]!.screens.entries()) {
    const note = createId(), cta = createId(); notes.push(note); ctas.push(cta);
    let previous = screen.overlays.at(-1)!.id;
    for (const kind of index ? ['cta', 'note'] : ['note', 'cta']) {
      if (kind === 'cta') {
        createDemoCta(doc, cta, { title: `Finish CTA${index + 1}`, accessibleText: `Finish CTA${index + 1}`,
          rect: { x: .1, y: .65, width: .2, height: .2 }, destination: { type: 'finish' }, style: 'primary' },
          { screenId: screen.id, previousOverlayId: previous, nextOverlayId: null }, {}); previous = cta;
      } else {
        createDemoTextNote(doc, note, { title: `Complete note${index + 1}`, rect: { x: .4, y: .65, width: .2, height: .25 } },
          { screenId: screen.id, previousOverlayId: previous, nextOverlayId: null }, {}); previous = note;
      }
    }
    const overlays = doc.getMap('draft').get('overlays') as Y.Map<Y.Map<unknown>>;
    const body = overlays.get(note)!.get('body') as Y.XmlFragment;
    // Explicit retained rich body: this fixture tests complete legacy reading.
    body.delete(0, body.length);
    const paragraph = new Y.XmlElement('paragraph');
    body.insert(0, [paragraph]);
    const bold = new Y.XmlText(); bold.insert(0, `Literal <caption${index + 1}> & bold.`, { bold: {} });
    const link = new Y.XmlText(); link.insert(0, `Safe note link${index + 1}`, { link: {
      href: `https://example.test/caption${index + 1}`, target: '_blank', rel: 'noopener noreferrer nofollow', class: null, title: null
    } });
    paragraph.insert(0, [bold, link]);
    const list = new Y.XmlElement('bulletList'); body.insert(body.length, [list]);
    for (const text of ['First complete list item', 'Last complete list item']) {
      const item = new Y.XmlElement('listItem'), prose = new Y.XmlElement('paragraph'), value = new Y.XmlText();
      value.insert(0, text==='Last complete list item'?text+' — '+('Complete passive reading remains available. '.repeat(12)):text); prose.insert(0, [value]); item.insert(0, [prose]); list.insert(list.length, [item]);
    }
    const tail=new Y.XmlElement('paragraph'),emphasis=new Y.XmlText(),tailLink=new Y.XmlText();
    emphasis.insert(0,`End complete note${index+1}. `,{italic:{}});
    tailLink.insert(0,`Tail safe note link${index+1}`,{link:{href:`https://example.test/caption${index+1}`,target:'_blank',rel:'noopener noreferrer nofollow',class:null,title:null}});
    tail.insert(0,[emphasis,tailLink]);body.insert(body.length,[tail]);
    createDemoTextNote(doc, createId(), { title: `Empty note${index + 1}`, rect: { x: .75, y: .05, width: .2, height: .2 } },
      { screenId: screen.id, previousOverlayId: previous, nextOverlayId: null }, {});
  }
  const state = Y.encodeStateAsUpdate(doc), canonical = decodeDraft(state); doc.destroy();
  const auth = (await fixture.db`SELECT s.id::text,user_id::text,u.name,u.email,active_organization_id::text
    FROM sessions s JOIN users u ON u.id=s.user_id WHERE user_id=${owner.userId} AND kind='portal'`)[0] as Session;
  const created = await fixture.db.begin(tx => createContent(tx, auth, { id: project, organizationId: org }, { state, canonical }, 'capture', [asset]));
  const media = (await fixture.db`SELECT original_key,thumbnail_key FROM media_assets WHERE id=${asset}`)[0];
  return { id: created.content.id as string, asset, bytes, canonical, notes, ctas,
    original: join(storage, media.original_key), thumbnail: join(storage, media.thumbnail_key),
    thumbnailBytes: await readFile(join(storage, media.thumbnail_key)) };
}
async function focusStage(name: string) {
  const snapshot = await browser('snapshot', '-i', '-s', '.demo-screen-image');
  const ref = snapshot.split('\n').find(line => line.includes(`"${name}"`))?.match(/\bref=(\w+)/)?.[1];
  if (!ref) throw Error(`Actual stage control is unavailable: ${name}`);
  await browser('focus', '@' + ref);
}
async function stageDiagnostic(index: number, phase: string) {
  await browser('scrollintoview',`.demo-screen-image [aria-label="Finish CTA${index + 1}"]`);
  await focusStage(`Finish CTA${index + 1}`);
  await browser('wait', '--fn', `(()=>{const node=document.querySelector('.demo-screen-image [aria-label="Finish CTA${index + 1}"]'),r=node.getBoundingClientRect();return r.top>=0&&r.bottom<=innerHeight})()`);
  const inspect = `(()=>{const cta=document.querySelector('.demo-screen-image [aria-label="Finish CTA${index + 1}"]'),note=document.querySelector('.demo-text-note-caption'),r=cta.getBoundingClientRect();return {width:innerWidth,height:innerHeight,cta:r.toJSON(),note:note.getBoundingClientRect().toJSON(),hit:document.elementFromPoint(r.left+r.width/2,r.top+r.height/2)?.outerHTML,ctaHit:document.elementFromPoint(r.left+r.width/2,r.top+r.height/2)?.closest('button')===cta,captionZ:getComputedStyle(note).zIndex,ctaZ:getComputedStyle(cta).zIndex,guideHit:(()=>{const guide=document.querySelector('.demo-screen-image .demo-guide-target'),rect=guide.getBoundingClientRect();return document.elementFromPoint(rect.left+rect.width/2,rect.top+rect.height/2)?.closest('button')===guide})(),stageText:document.querySelector('.demo-screen-image').textContent,screen:document.querySelector('.demo-preview-screen-title').textContent}})()`;
  const before = await evaluate(inspect);
  const snapshot = await browser('snapshot', '-i', '-s', '.demo-screen-image');
  const ref = snapshot.split('\n').find(line => line.includes(`region "Text note body: Complete note${index + 1}"`))?.match(/\bref=(\w+)/)?.[1];
  if (!ref) throw Error('Actual passive caption body is unavailable');
  await browser('focus', '@' + ref);
  const after = await evaluate(inspect);
  expect(after.screen).toBe(index ? 'Note after CTA152' : 'Note before CTA152');
  expect(await evaluate("!!document.querySelector('.demo-preview-complete')")).toBe(false);
  await Bun.write(join(evidence, `${phase}-order${index + 1}.json`), JSON.stringify({ before, after }, null, 2));
  await browser('screenshot', join(evidence, `${phase}-order${index + 1}.png`), '--full');
  return { before, after };
}
async function waitScreen(index: number) {
  await browser('wait', '--fn', `document.querySelector('.demo-preview-screen-title')?.textContent===${JSON.stringify(index?'Note after CTA152':'Note before CTA152')}&&document.querySelector('.demo-screen-image img')?.naturalWidth===800`);
}
async function completeNotes(index: number, phase: string) {
  if (await evaluate("!!document.querySelector('.demo-preview-notes-disclosure:not([open])')")) {
    await browser('scrollintoview','.demo-preview-notes-disclosure > summary');
    await browser('focus','.demo-preview-notes-disclosure > summary');await browser('press','Enter');
    await browser('wait','--fn',"document.querySelector('.demo-preview-notes-disclosure').open");
  }
  const snapshot=await browser('snapshot','-i','-s','.demo-preview-text-notes');
  expect(snapshot).toContain('region "Text notes"');
  const prose=await evaluate("(()=>{const region=document.querySelector('.demo-preview-text-notes'),stage=document.querySelector('.demo-screen-stage');return {text:region.textContent,headings:Array.from(region.querySelectorAll('h3,h4')).map(node=>node.textContent).filter(text=>text!=='Text notes'),strong:region.querySelector('strong')?.textContent,italic:region.querySelector('em')?.textContent,list:Array.from(region.querySelectorAll('li')).map(node=>node.textContent),links:Array.from(region.querySelectorAll('a')).map(node=>({raw:node.getAttribute('href'),href:node.href,target:node.target,rel:node.rel})),insideStage:!!region.closest('.demo-screen-stage'),overflow:document.documentElement.scrollWidth>innerWidth}})()");
  expect(prose.insideStage).toBe(false);expect(prose.overflow).toBe(false);
  expect(prose.headings).toEqual([`Complete note${index+1}`,`Empty note${index+1}`]);
  expect(prose.strong).toBe(`Literal <caption${index+1}> & bold.`);
  expect(prose.list.length).toBe(2);expect(prose.list[1]).toContain('Complete passive reading remains available.');
  expect(prose.italic).toBe(`End complete note${index+1}. `);
  expect(prose.links).toEqual(Array(2).fill({raw:`https://example.test/caption${index+1}`,href:`https://example.test/caption${index+1}`,target:'_blank',rel:'noopener noreferrer nofollow'}));
  const ref=snapshot.split('\n').find(line=>line.includes(`link "Tail safe note link${index+1}"`))?.match(/\bref=(\w+)/)?.[1];
  if(!ref)throw Error('Complete note safe link is unavailable');
  await browser('focus','@'+ref);await browser('press','PageDown');await browser('press','Shift+Tab');await browser('press','Tab');
  await browser('wait','--fn',`(()=>{const node=document.activeElement,r=node.getBoundingClientRect(),footer=document.querySelector('.workspace-compact-bottom')?.getBoundingClientRect();return (node.ariaLabel||node.textContent.trim())==='Tail safe note link${index+1}'&&r.top>=0&&r.bottom<=Math.min(innerHeight,footer&&footer.height>0?footer.top:innerHeight)})()`);
  expect(await evaluate("!!document.querySelector('.demo-preview-complete')")).toBe(false);
  expect(await evaluate("document.querySelector('.demo-preview-screen-title').textContent")).toBe(index?'Note after CTA152':'Note before CTA152');
  await Bun.write(join(evidence,`${phase}-complete${index+1}.json`),JSON.stringify({prose,focus:await evaluate("({active:document.activeElement.outerHTML,rect:document.activeElement.getBoundingClientRect().toJSON(),width:innerWidth,height:innerHeight})")},null,2));
  await browser('screenshot',join(evidence,`${phase}-complete${index+1}.png`),'--full');
}
async function finishCta(index:number) {
  await focusStage(`Finish CTA${index+1}`);
  const snapshot=await browser('snapshot','-i','-s','.demo-screen-image');
  const ref=snapshot.split('\n').find(line=>line.includes(`button "Finish CTA${index+1}"`))?.match(/\bref=(\w+)/)?.[1];
  if(!ref)throw Error('Saved stage CTA unavailable');await browser('click','@'+ref);
  await browser('wait','--fn',"!!document.querySelector('.demo-preview-complete')");
  expect(await evaluate("!!document.querySelector('.demo-preview-text-notes')")).toBe(false);
  await click('Restart Demo');await waitScreen(0);
}
native('complete passive Text notes remain readable without obscuring CTA actions in either saved Overlay order', async () => {
  try {
    const s = await capturedDemo(), before = await pin(s.id);
    const publication = await request(`/api/contents/${s.id}/publication-operations/${crypto.randomUUID()}`,
      { generation: 1, revision: before.draft[0].revision, draftDigest: createHash('sha256').update(JSON.stringify(s.canonical)).digest('hex') });
    expect(publication.status).toBe(200);
    expect((await request(`/api/contents/${s.id}/link-operations/${crypto.randomUUID()}`, {
      publicationId: publication.data.operation.publication.id, name: 'Complete captions152', slug: 'complete-captions152', expiresAt: null
    })).status).toBe(200);
    const immutable = await pin(s.id);
    await browser('set', 'viewport', '320', '844');
    await open(`/projects/${project}?view=demos&contentId=${s.id}&contentEdit=1`);
    await browser('wait', '--text', 'All changes saved'); await click('Preview Demo');
    await browser('wait', '--fn', "document.querySelector('.demo-screen-image img')?.naturalWidth===800");
    await stageDiagnostic(0, 'private-baseline320'); await click('Skip Screen');
    await browser('wait', '--fn', "document.querySelector('.demo-preview-screen-title')?.textContent==='Note after CTA152'&&document.querySelector('.demo-screen-image img')?.naturalWidth===800");
    await stageDiagnostic(1, 'private-baseline320'); expect(await pin(s.id)).toEqual(immutable);
    // A normal-flow body is required because the fitted on-stage caption can be
    // covered or clipped; focusing a caption alone cannot provide complete reading.
    expect(await evaluate("!!document.querySelector('.demo-preview-text-notes')")).toBe(true);
    await click('Back to editor');
    for(const context of ['private','public'] as const)for(const width of [1280,390,320]) {
      await browser('set','viewport',String(width),width<700?'844':'800');
      if(context==='private') {
        await open(`/projects/${project}?view=demos&contentId=${s.id}&contentEdit=1`);
        await browser('wait','--text','All changes saved');await click('Preview Demo');
      } else await open('/caption152-organization/caption152-project/share/complete-captions152');
      await waitScreen(0);
      for(const index of [0,1]) {
        if(index){await click('Skip Screen');await waitScreen(1);}
        const diagnostic=await stageDiagnostic(index,`${context}-${width}`);
        expect(diagnostic.before.ctaHit).toBe(true);expect(diagnostic.after.ctaHit).toBe(true);
        expect(diagnostic.before.guideHit).toBe(true);expect(diagnostic.after.guideHit).toBe(true);
        await completeNotes(index,`${context}-${width}`);expect(await pin(s.id)).toEqual(immutable);
        await finishCta(index);expect(await pin(s.id)).toEqual(immutable);
        if(index===0)expect(await evaluate("document.querySelector('.demo-preview-text-notes').textContent.includes('Complete note2')")).toBe(false);
      }
      if(context==='private')await click('Back to editor');
    }
    const deadline=Date.now()+7000;
    while((analytics.filter((row:any)=>row.body.kind==='view').length<3||analytics.filter((row:any)=>row.body.kind==='reached').length<6||analytics.filter((row:any)=>row.body.kind==='finish').length<3)&&Date.now()<deadline)await Bun.sleep(20);
    expect(analytics.filter((row:any)=>row.body.kind==='view').length).toBe(3);
    expect(analytics.filter((row:any)=>row.body.kind==='reached').length).toBe(6);
    expect(analytics.filter((row:any)=>row.body.kind==='finish').length).toBe(3);
    expect(analytics.every(row=>row.status===204)).toBe(true);
    const visits=await fixture.db`SELECT * FROM demo_link_visits WHERE content_id=${s.id}`;
    const events=await fixture.db`SELECT * FROM demo_link_events WHERE content_id=${s.id}`;
    expect(visits.length).toBe(3);expect(events.filter((row:any)=>row.kind==='reached').length).toBe(6);
    expect(events.filter((row:any)=>row.kind==='completed').length).toBe(3);
    await Bun.write(join(evidence,'declared-public-analytics.json'),JSON.stringify({transport:analytics,visits,events},null,2));
    // Delivery refusal is controlled transport, not a membership-denial claim.
    refusedOriginal=s.asset;await browser('set','viewport','320','844');
    await open(`/projects/${project}?view=demos&contentId=${s.id}&contentEdit=1`);
    await browser('wait','--text','All changes saved');await click('Preview Demo');
    await browser('wait','--text','Retry screenshot');expect(refusedImageReads.length).toBeGreaterThan(0);
    await completeNotes(0,'private-image-error320');expect(await pin(s.id)).toEqual(immutable);
    refusedOriginal=null;await click('Retry screenshot');await waitScreen(0);
    expect(await readFile(s.original)).toEqual(s.bytes);expect(await readFile(s.thumbnail)).toEqual(s.thumbnailBytes);
    expect(await pin(s.id)).toEqual(immutable);
    await click('Back to editor');
    let release!:()=>void;const promise=new Promise<void>(resolve=>{release=resolve;});
    const gate={asset:s.asset,promise,release,requests:0};heldOriginal=gate;
    await click('Preview Demo');
    await browser('wait','--fn',"(()=>{const image=document.querySelector('.demo-screen-image img');return !!image&&!image.complete&&image.naturalWidth===0})()");
    await completeNotes(0,'private-image-loading320');expect(gate.requests).toBeGreaterThan(0);
    releaseHeldOriginal();await waitScreen(0);expect(await pin(s.id)).toEqual(immutable);

  } catch (error) {
    await Bun.write(join(evidence,'failure.focus.json'),JSON.stringify(await evaluate("({active:document.activeElement?.outerHTML,rect:document.activeElement?.getBoundingClientRect().toJSON(),width:innerWidth,height:innerHeight,scroll:scrollY,footer:document.querySelector('.workspace-compact-bottom')?.getBoundingClientRect().toJSON()})"),null,2));
    await browser('screenshot', join(evidence, 'failure.png'), '--full');
    await Bun.write(join(evidence, 'failure.snapshot.txt'), await browser('snapshot')); throw error;
  } finally { refusedOriginal=null;releaseHeldOriginal();
  }
}, 180000);
