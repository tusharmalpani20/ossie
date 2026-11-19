import { afterAll, beforeAll, expect, test } from 'bun:test';
import { mkdtemp, mkdir, rm } from 'node:fs/promises';
import { resolve } from 'node:path';
import { createHash } from 'node:crypto';
import sharp from 'sharp';
import * as Y from 'yjs';
import { buildCaptureDraft, createId, decodeDraft, createDemoChapter, editDraftGuideDestination, initialDemoCard, createDemoCardNative, type DemoDraft } from '@ossie/shared';
import { createHttpFixture } from './http-test-fixture';
import { createContent } from './content-store';
import { createApi } from './api';
import { portalShellHeaders } from './portal-shell-headers';
import { runFreshSourceProcess } from './fresh-source-process';
const enabled = Bun.env.OSSIE_BROWSER_ACCEPTANCE === '1', native = enabled ? test : test.skip, session = `ossie-public-image-${crypto.randomUUID().slice(0, 8)}`;
let root: string, evidence: string, fixture: ReturnType<typeof createHttpFixture>, server: ReturnType<typeof Bun.serve>, owner: any, org: string, project: any, contentId: string, linkId: string, path: string, apiPath: string, assetId: string, started = false, revoked = false;
let mode: 'ready' | 'metadata-held' | 'bytes-held' | 'metadata-failed' | 'bytes-failed' = 'ready';
const wide = Bun.env.OSSIE_SCREENSHOT_WIDE === '1', imageWidth = wide ? 2400 : 960, imageHeight = wide ? 180 : 600;
const wideNative = enabled && wide ? test : test.skip;
const held: Array<() => void> = [], reads: any[] = [];
const release = () => { for (const resolve of held.splice(0))
    resolve(); };
async function browser(...args: string[]) { started = true; const r = await runFreshSourceProcess({ command: ['agent-browser', '--session', session, ...args], cwd: resolve('.'), env: { PATH: Bun.env.PATH ?? '' }, deadlineMs: 30000, maxBytes: 1024 * 1024 }); if (r.exit)
    throw Error(args[0] + ' ' + (r.stderr || r.stdout)); return r.stdout.trim(); }
async function ev(code: string) { return JSON.parse(await browser('eval', '-b', Buffer.from(code).toString('base64'))); }
async function activate(name: string) { const snapshot = await browser('snapshot', '-i'), ref = snapshot.split('\n').find(row => row.includes(`- button "${name}"`) && !row.includes('[disabled'))?.match(/ref=(e\d+)/)?.[1]; expect(ref).toBeDefined(); await browser('focus', '@' + ref); await browser('press', 'Enter'); }
async function focusButton(name: string) { const snapshot = await browser('snapshot', '-i'), ref = snapshot.split('\n').find(row => row.includes(`- button "${name}"`) && !row.includes('[disabled'))?.match(/ref=(e\d+)/)?.[1]; expect(ref).toBeDefined(); await browser('focus', '@' + ref); }
async function visiblePending() { await browser('wait', '--fn', "document.querySelector('.demo-screenshot-status')?.getBoundingClientRect().height>0&&document.fonts.status==='loaded'&&!document.querySelector('.public-demo-playback').hidden"); }
async function imageReady() { await browser('wait', '--fn', "document.querySelector('.demo-screen-stage img')?.naturalWidth==="+imageWidth+"&&!document.querySelector('.demo-screenshot-status')&&[...document.querySelectorAll('button')].some(b=>(b.getAttribute('aria-label')||b.textContent).startsWith('Follow Guide:')&&!b.disabled)"); }
async function state() { return ev(`(()=>{const f=document.querySelector('.demo-screen-image').getBoundingClientRect(),n=document.querySelector('.demo-preview-navigation').getBoundingClientRect(),s=document.querySelector('.demo-screenshot-status');return{frame:{top:f.top+scrollY,left:f.left,width:f.width,height:f.height},navigationTop:n.top+scrollY,statusCount:document.querySelectorAll('.demo-screen-stage [role=status]').length,status:s?.textContent,guide:[...document.querySelectorAll('button')].find(b=>(b.getAttribute('aria-label')||b.textContent).startsWith('Follow Guide:'))?.disabled,skip:[...document.querySelectorAll('button')].find(b=>(b.getAttribute('aria-label')||b.textContent)==='Skip Screen')?.disabled,chapter:document.getElementById('demo-preview-chapter')?.getAttribute('aria-disabled'),focus:document.activeElement?.getAttribute('aria-label')||document.activeElement?.textContent.trim(),overflow:document.documentElement.scrollWidth>innerWidth}})()`); }
beforeAll(async () => {
    if (!enabled)
        return;
    root = await mkdtemp('/tmp/ossie-public-image-');
    evidence = await mkdtemp('/tmp/ossie-public-image-evidence-');
    await mkdir(root + '/media', { mode: 0o700 });
    fixture = createHttpFixture({ storageRoot: root + '/media' }, { schemaPrefix: 'ossie_public_image' });
    await fixture.setup();
    owner = await fixture.signup('screenshot-owner');
    org = await fixture.organization(owner.client, 'screenshot-org');
    project = (await fixture.request(`/api/organizations/${org}/projects`, owner.client, { name: 'Screenshot loading fixture', slug: 'screenshot-project' })).data.project;
    const bytes = await sharp({ create: { width: imageWidth, height: imageHeight, channels: 3, background: '#7865bc' } }).png().toBuffer(), upload = await fetch(fixture.origin + `/api/projects/${project.id}/media/uploads/${crypto.randomUUID()}?filename=synthetic.png`, { method: 'POST', headers: { cookie: owner.client.cookie, origin: fixture.origin, 'Content-Type': 'image/png' }, body: bytes });
    expect(upload.status).toBe(201);
    assetId = (await upload.json()).asset.id;
    const seed = buildCaptureDraft('demo', 'Synthetic loading Demo', 'Anonymous loading verification', [{ assetId, width: imageWidth, height: imageHeight, instruction: 'Continue through screenshot', altText: 'Synthetic purple screenshot', sourceUrl: null, click: { x: .25, y: .3 } }]);
    const doc = new Y.Doc();
    Y.applyUpdate(doc, seed.state);
    const first = (seed.canonical as DemoDraft).chapters[0]!, chapterId = createId();
    editDraftGuideDestination(doc, first.screens[0]!.overlays[0]!.id, { type: 'next' }, {});
    createDemoChapter(doc, chapterId, { title: 'Finish chapter' }, { previousChapterId: first.id, nextChapterId: null }, {});
    const card = initialDemoCard(createId(), createId(), { cardKind: 'finish', title: 'Synthetic Finish', body: { type: 'doc', content: [{ type: 'paragraph', content: [{ type: 'text', text: 'Synthetic completion.' }] }] }, action: { title: 'Finish', accessibleText: 'Finish this Demo', style: 'primary', destination: { type: 'finish' } } }), nativeCard = createDemoCardNative(card), draft = doc.getMap('draft');
    (draft.get('screens') as Y.Map<unknown>).set(card.id, nativeCard.screen);
    (draft.get('overlays') as Y.Map<unknown>).set(card.overlays[0].id, nativeCard.action);
    ((draft.get('chapters') as Y.Map<Y.Map<unknown>>).get(chapterId)!.get('screenOrder') as Y.Array<string>).push([card.id]);
    seed.state = Y.encodeStateAsUpdate(doc);
    seed.canonical = decodeDraft(seed.state);
    doc.destroy();
    const auth = (await fixture.db `SELECT s.id::text,user_id::text,u.name,u.email,active_organization_id::text FROM sessions s JOIN users u ON u.id=s.user_id WHERE user_id=${owner.userId}`)[0];
    const created = await fixture.db.begin(tx => createContent(tx, auth, { id: project.id, organizationId: org }, seed, 'capture', [assetId]));
    contentId = created.content.id as string;
    const publication = await fixture.request(`/api/contents/${contentId}/publication-operations/${crypto.randomUUID()}`, owner.client, { generation: 1, revision: 1, draftDigest: createHash('sha256').update(JSON.stringify(seed.canonical)).digest('hex') });
    expect(publication.status).toBe(200);
    const link = await fixture.request(`/api/contents/${contentId}/link-operations/${crypto.randomUUID()}`, owner.client, { publicationId: publication.data.operation.publication.id, name: 'Synthetic image verification', slug: 'screenshot-demo', expiresAt: null });
    expect(link.status).toBe(200);
    linkId = link.data.operation.link.id;
    path = '/screenshot-org/screenshot-project/share/screenshot-demo';
    apiPath = '/api/public/links/screenshot-org/screenshot-project/screenshot-demo';
    const dist = resolve('apps/portal/dist');
    server = Bun.serve({ hostname: '127.0.0.1', port: 0, async fetch(req) { const u = new URL(req.url); if (u.pathname.startsWith('/api/')) {
            const kind = u.pathname === apiPath + '/media/' + assetId ? 'metadata' : u.pathname === apiPath + '/media/' + assetId + '/original' ? 'bytes' : null;
            if (kind) {
                const entry:any={ kind, cookie: !!req.headers.get('cookie'), authorization: !!req.headers.get('authorization'), mode };
                reads.push(entry);
                if (mode === kind + '-failed')
                    return Response.json({ error: 'Synthetic screenshot unavailable.' }, { status: 503 });
                const response=await api(req);entry.status=response.status;
                if (mode === kind + '-held')
                    await new Promise<void>(resolve => held.push(resolve));
                return response;
            }
            return api(req);
        } if (u.pathname.startsWith('/assets/') || u.pathname.startsWith('/brand/'))
            return new Response(Bun.file(dist + u.pathname)); return new Response(Bun.file(dist + '/index.html'), { headers: portalShellHeaders(u.pathname) }); } });
    const api = createApi(fixture.db, server.url.origin, { storageRoot: root + '/media' });
}, 60000);
afterAll(async () => { if (!enabled)
    return; mode = 'ready'; release(); try {
    if (linkId && !revoked) {
        const result = await fixture.request(`/api/contents/${contentId}/link-revoke-operations/${crypto.randomUUID()}`, owner.client, { linkId, revision: 1 });
        revoked = result.status === 200;
    }
    if (started) {
        try {
            await Bun.write(evidence + '/last-ui.txt', await browser('snapshot', '-i'));
        }
        finally {
            await browser('close');
        }
    }
}
finally {
    server?.stop(true);
    await fixture?.teardown();
    if (root)
        await rm(root, { recursive: true, force: true });
} await Bun.write(evidence + '/reads.json', JSON.stringify({ reads, revoked }, null, 2)); console.log('Public screenshot evidence:', evidence); }, 30000);
const imageCases = [['ossie-pop', 1280, 800], ['ossie-pop', 768, 1024], ['ossie-pop', 1024, 768], ['midnight-signal', 768, 1024]] as const;
native('anonymous metadata and byte holds share one truthful static status without image-induced geometry/focus movement', async () => { const cases = imageCases.filter(([theme]) => !Bun.env.OSSIE_SCREENSHOT_THEME || theme === Bun.env.OSSIE_SCREENSHOT_THEME); expect(cases.length).toBeGreaterThan(0); for (const [theme, w, h] of cases) {
    await fixture.db `UPDATE organizations SET publication_theme=${theme},publication_font_pair=${theme} WHERE id=${org}`;
    await browser('set', 'viewport', String(w), String(h));
    await browser('set', 'media', theme === 'midnight-signal' ? 'dark' : 'light', ...(theme === 'midnight-signal' ? ['reduced-motion'] : []));
    mode = 'metadata-held';
    await browser('open', server.url.origin + path);
    await visiblePending();
    const before = await state();
    expect(before.statusCount).toBe(1);
    expect(before.status).toContain('Loading screenshot…');
    expect(before.guide).toBe(true);
    expect(before.skip).toBe(false);
    expect(before.chapter).not.toBe('true');
    const staticBars = await ev(`(()=>{const bars=[...document.querySelectorAll('.demo-screenshot-status .reading-loading-block')];return{count:bars.length,static:bars.every(e=>getComputedStyle(e).animationName==='none'&&getComputedStyle(e).transitionProperty==='none')}})()`);
    expect(staticBars.count).toBe(3);
    expect(staticBars.static).toBe(true);
    if (theme === 'midnight-signal')
        expect(await ev(`matchMedia('(prefers-reduced-motion: reduce)').matches`)).toBe(true);
    expect(before.overflow).toBe(false);
    await ev(`(()=>{window.__loadingStatus=document.querySelector('.demo-screenshot-status');window.__imageShifts=[];window.__shiftObserver=new PerformanceObserver(list=>window.__imageShifts.push(...list.getEntries().map(e=>({value:e.value,hadRecentInput:e.hadRecentInput}))));window.__shiftObserver.observe({type:'layout-shift',buffered:false});return true})()`);
    await browser('find', 'role', 'button', 'click', '--name', 'Skip Screen');
    await browser('wait', '--text', 'Synthetic Finish');
    expect(await ev(`!document.querySelector('.demo-screenshot-status')`)).toBe(true);
    await browser('find', 'role', 'button', 'click', '--name', 'Previous');
    await visiblePending();
    await focusButton('Skip Screen');
    await ev(`(()=>{window.__loadingStatus=document.querySelector('.demo-screenshot-status');window.__shiftObserver.disconnect();window.__imageShifts=[];window.__shiftObserver.observe({type:'layout-shift',buffered:false});return true})()`);
    const pending = await state();
    await browser('screenshot', evidence + '/' + theme + '-' + w + '-metadata.png');
    mode = 'bytes-held';
    release();
    await browser('wait', '--fn', "!!document.querySelector('.demo-screen-stage img')&&!document.querySelector('.demo-screen-stage img').naturalWidth");
    const byte = await state();
    expect(await ev('window.__loadingStatus===document.querySelector(".demo-screenshot-status")')).toBe(true);
    expect(byte.statusCount).toBe(1);
    expect(byte.guide).toBe(true);
    expect(byte.frame).toEqual(pending.frame);
    await browser('screenshot', evidence + '/' + theme + '-' + w + '-bytes.png');
    mode = 'ready';
    release();
    await imageReady();
    const ready = await state();
    expect(ready.frame).toEqual(pending.frame);
    expect(ready.navigationTop).toBe(pending.navigationTop);
    expect(ready.focus).toBe('Skip Screen');
    const dynamics = await ev(`(()=>{window.__shiftObserver.disconnect();return window.__imageShifts})()`);
    await Bun.write(evidence + '/' + theme + '-' + w + '-dynamic.json', JSON.stringify({ pending, byte, ready, shifts: dynamics }, null, 2));
    await browser('screenshot', evidence + '/' + theme + '-' + w + '-ready.png');
} expect(reads.every(r => !r.cookie && !r.authorization)).toBe(true); }, 120000);
// The oracle is actual retained-position activation, not zero layout movement.
wideNative('wide screenshot readiness preserves Skip under a stationary native pointer', async () => {
    const cases:any[]=[];
    for(const reduced of [false,true])for(const [width,height] of [[1440,1000],[1024,768],[768,1024]]){
        await browser('set','viewport',String(width),String(height));
        await browser('set','media','light',reduced?'reduced-motion':'no-preference');
        mode='bytes-held';await browser('open',server.url.origin+path);await visiblePending();
        expect(await ev("matchMedia('(prefers-reduced-motion: reduce)').matches")).toBe(reduced);
        const pending=await ev(`(()=>{const b=[...document.querySelectorAll('button')].find(b=>(b.getAttribute('aria-label')||b.textContent)==='Skip Screen'),r=b.getBoundingClientRect();window.__clicks=[];document.addEventListener('click',e=>window.__clicks.push({trusted:e.isTrusted,tag:e.target.tagName,button:e.target.closest('button')?.getAttribute('aria-label')||e.target.closest('button')?.textContent.trim()||'',x:e.clientX,y:e.clientY}),true);return {rect:r.toJSON(),x:Math.round(r.x+r.width/2),y:Math.round(r.y+r.height/2),enabled:!b.disabled,caption:document.querySelector('.demo-screen-stage figcaption').innerText};})()`);
        expect(pending.enabled).toBe(true);expect(pending.caption).not.toContain('Bubble adjusted');expect(pending.caption).not.toContain('Scroll the instruction');
        await browser('mouse','move',String(pending.x),String(pending.y));await browser('wait','300');
        expect(await ev(`document.elementFromPoint(${pending.x},${pending.y}).closest('button')?.getAttribute('aria-label')||document.elementFromPoint(${pending.x},${pending.y}).closest('button')?.textContent.trim()`)).toBe('Skip Screen');
        mode='ready';release();await imageReady();
        await browser('wait','--fn',"document.querySelector('.demo-screen-stage figcaption')?.innerText.includes('Bubble adjusted to fit this Screen.')");
        const ready=await ev(`(()=>{const b=[...document.querySelectorAll('button')].find(b=>(b.getAttribute('aria-label')||b.textContent)==='Skip Screen');return {rect:b.getBoundingClientRect().toJSON(),caption:document.querySelector('.demo-screen-stage figcaption').innerText};})()`);
        await browser('mouse','down','left');await browser('mouse','up','left');await browser('wait','300');
        const result=await ev(`({clicks:window.__clicks,screen:document.querySelector('.demo-preview-screen-heading h2,.demo-preview-screen-title')?.textContent,complete:document.body.innerText.includes('Demo complete')})`);
        cases.push({width,height,reduced,pending,ready,result});await Bun.write(evidence+'/stationary-pointer.json',JSON.stringify(cases,null,2));
        expect(result.clicks.at(-1)?.trusted).toBe(true);expect(result.clicks.at(-1)?.button).toBe('Skip Screen');
        expect(result.screen).toBe('Synthetic Finish');expect(result.complete).toBe(false);
    }
},90000);

// This case revokes the shared fixture Link, so run it after the playback checks.
native('failures retry explicitly, fast images need no artificial delay, and revoked Links do not expose screenshot content', async () => { mode = 'metadata-failed'; await browser('open', server.url.origin + path); await browser('wait', '--text', 'Screenshot unavailable'); expect(await ev(`!document.querySelector('.demo-screenshot-status')`)).toBe(true); const count = reads.filter(r => r.kind === 'metadata').length; mode = 'ready'; await activate('Retry screenshot'); await imageReady(); expect(reads.filter(r => r.kind === 'metadata').length).toBe(count + 1); mode = 'bytes-failed'; await browser('open', server.url.origin + path); await browser('wait', '--text', 'Screenshot unavailable'); mode = 'ready'; await activate('Retry screenshot'); await imageReady(); expect((await fixture.db `SELECT count(*)::int AS n FROM demo_link_events WHERE link_id=${linkId} AND kind='finish'`)[0].n).toBe(0); await activate('Follow Guide: Continue through screenshot'); await browser('wait', '--text', 'Synthetic Finish'); expect(await ev(`!document.body.innerText.includes('Demo complete')`)).toBe(true); const result = await fixture.request(`/api/contents/${contentId}/link-revoke-operations/${crypto.randomUUID()}`, owner.client, { linkId, revision: 1 }); expect(result.status).toBe(200); revoked = true; await browser('open', server.url.origin + path); await browser('wait', '--text', 'This shared page isn’t available'); expect(await ev(`!document.querySelector('.demo-screen-stage img')&&!document.querySelector('.demo-screenshot-status')`)).toBe(true); expect((await fetch(server.url.origin + apiPath + '/media/' + assetId)).status).toBe(404); }, 60000);
