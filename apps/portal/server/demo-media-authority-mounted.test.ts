import { afterAll, beforeAll, expect, test } from 'bun:test';
import { resolve, join } from 'node:path';
import { mkdtemp, rm, rename, readFile } from 'node:fs/promises';
import sharp from 'sharp';
import { buildCaptureDraft, decodeDraft } from '@ossie/shared';
import { createContent } from './content-store';
import type { Session } from './core';
import { createHttpFixture } from './http-test-fixture';
import { createCollaboration } from './collaboration';
import { createApi } from './api';
// Explicit native client-lifetime acceptance. Controlled404 is not membership
// removal: original delivery, authenticated store and collaboration remain real.
// Actual DemoDraftEditor is mounted in a surviving test parent; App/ContentDraft
// routing and real membership removal are outside this controlled boundary.
// OSSIE_BROWSER_ACCEPTANCE=1 bun --env-file=.env.local test apps/portal/server/demo-media-authority-mounted.test.ts
const nativeTest = Bun.env.OSSIE_BROWSER_ACCEPTANCE === '1' ? test : test.skip;
const browserSession = `ossie-demo-media134-${crypto.randomUUID().slice(0, 8)}`;
let root: string, evidence: string, bundle: string, css: string, started = false;
let fixture: ReturnType<typeof createHttpFixture>, service: Awaited<ReturnType<typeof createCollaboration>>, server: ReturnType<typeof Bun.serve>;
let mount: {
    receipt: unknown;
    actorId: string;
    cookie: string;
};
const reads: Array<{
    path: string;
    status: number;
}> = [];
let held: {
    path: string;
    media: string;
    start: number;
    entered: boolean;
    complete: boolean;
    release: () => void;
    promise: Promise<void>;
} | null = null;
function hold(id: string, project: string, asset: string) {
    let release!: () => void;
    const promise = new Promise<void>(resolve => release = resolve);
    return held = { path: `/api/contents/${id}`, media: `/api/projects/${project}/media/${asset}/`, start: reads.length, entered: false, complete: false, release, promise };
}
function release() {
    held?.release();
    held = null;
}
async function browser(...args: string[]) {
    started = true;
    const child = Bun.spawn(['agent-browser', '--session', browserSession, ...args], { stdout: 'pipe', stderr: 'pipe' });
    const [out, err, code] = await Promise.all([new Response(child.stdout).text(), new Response(child.stderr).text(), child.exited]);
    if (code)
        throw Error(`Native134 ${args[0]}: ${err || out}`);
    return out;
}
async function evaluate(code: string) {
    return JSON.parse(await browser('eval', '-b', Buffer.from(code).toString('base64')));
}
async function wait(check: () => boolean, label: string) {
    const until = Date.now() + 7000;
    while (Date.now() < until) {
        if (check())
            return;
        await Bun.sleep(10);
    }
    throw Error(`Timed out: ${label}`);
}
async function click(name: string) {
    await browser('snapshot', '-i');
    await browser('find', 'role', 'button', 'click', '--name', name, '--exact');
}
async function selectScreen(width: number) {
    if (width < 700)
        await click('Choose Chapter & Screen');
    const scope = width < 700 ? '[role=dialog]' : '.demo-outline';
    const line = (await browser('snapshot', '-i', '-s', scope)).split('\n').find(line => line.includes('button "Screen ')), ref = line?.match(/\bref=(\w+)/)?.[1];
    if (!ref)
        throw Error('Actual captured Screen outline control is unavailable');
    await browser('click', `@${ref}`);
    if (width < 700) await closeDetails();
}
beforeAll(async () => {
    if (Bun.env.OSSIE_BROWSER_ACCEPTANCE !== '1')
        return;
    const target = new URL(Bun.env.DATABASE_URL ?? '');
    if (target.hostname !== '127.0.0.1' || target.port !== '5432' || target.pathname !== '/ossie_rebuild' || target.search)
        throw Error('Use approved local fixture DB.');
    root = await mkdtemp('/tmp/ossie-demo-media134-storage-');
    evidence = await mkdtemp('/tmp/ossie-demo-media134-evidence-');
    fixture = createHttpFixture({ storageRoot: root }, { schemaPrefix: 'ossie_demo_media134' });
    await fixture.setup();
    const entry = join(root, 'demo-media.ts'), repo = resolve('.');
    await Bun.write(entry, `import React from '${repo}/apps/portal/node_modules/react/index.js';import {createRoot} from '${repo}/apps/portal/node_modules/react-dom/client.js';import {DraftEditor} from '${repo}/apps/portal/src/DraftEditor.tsx';
const bootstrap=await(await fetch('/bootstrap')).json();function Parent(){const [editing,setEditing]=React.useState(true),[denied,setDenied]=React.useState(false),[epoch,setEpoch]=React.useState(0);return React.createElement(React.Fragment,null,React.createElement('nav',{'aria-label':'Controlled Demo editor lifetime fixture'},React.createElement('button',{onClick:()=>setEditing(false)},'Leave test editor'),React.createElement('button',{onClick:()=>{setDenied(false);setEpoch(value=>value+1);setEditing(true)}},'Reopen test editor')),denied?React.createElement('h1',null,'Project unavailable'):editing?React.createElement(DraftEditor,{key:epoch,receipt:bootstrap.receipt,actorUserId:bootstrap.actorId,onBack:()=>{},onHistory:()=>{},onAccessLost:()=>{window.media134Denied=true;setDenied(true)}}):null)}createRoot(document.getElementById('root')).render(React.createElement(Parent));`);
    const built = await Bun.build({ entrypoints: [entry], target: 'browser', define: { 'process.env.NODE_ENV': '"development"' } });
    if (!built.success)
        throw new AggregateError(built.logs, 'Native134 harness failed');
    bundle = await built.outputs.find(output => output.path.endsWith('.js'))!.text();
    css = [...new Bun.Glob('apps/portal/dist/assets/index-*.css').scanSync('.')][0]!;
    if (!css)
        throw Error('Build portal before acceptance.');
    let api: ReturnType<typeof createApi>;
    const websocket = { open: (...args: any[]) => (service.adapter.websocket.open as any)(...args), message: (...args: any[]) => (service.adapter.websocket.message as any)(...args), close: (...args: any[]) => (service.adapter.websocket.close as any)(...args) };
    server = Bun.serve({ hostname: '127.0.0.1', port: 0, websocket, fetch(req, listener) {
            const path = new URL(req.url).pathname;
            if (path === '/mount')
                return new Response('<!doctype html><meta name="viewport" content="width=device-width,initial-scale=1"><link rel="stylesheet" href="/mount.css"><body style="padding:24px"><main id="root"></main><script type="module" src="/mount.js"></script>', { headers: { 'Content-Type': 'text/html', 'Set-Cookie': mount.cookie } });
            if (path === '/bootstrap')
                return Response.json({ receipt: mount.receipt, actorId: mount.actorId });
            if (path === '/mount.js')
                return new Response(bundle, { headers: { 'Content-Type': 'text/javascript' } });
            if (path === '/mount.css')
                return Response.redirect(`/assets/${css.split('/').at(-1)}`, 302);
            if (/^\/assets\/[a-zA-Z0-9_.-]+$/.test(path))
                return new Response(Bun.file(resolve('apps/portal/dist', path.slice(1))));
            if (/^\/brand\/[a-zA-Z0-9_.-]+$/.test(path))
                return new Response(Bun.file(resolve('apps/portal/public', path.slice(1))));
            if (path.startsWith('/api/collaboration/'))
                return service.adapter.handleUpgrade(req, listener);
            return Promise.resolve(api(req)).then(async (response) => {
                const current = held;
                // Startup collaboration GETs pass normally. Hold one authority read
                // only after this owned asset actually fails delivery, then release
                // the controlled denial after its originating editor has retired.
                if (req.method === 'GET' && current?.path === path && !current.entered && reads.slice(current.start).some(read => read.path.startsWith(current.media) && read.status >= 400)) {
                    current.entered = true;
                    await current.promise;
                    current.complete = true;
                    return Response.json({ error: 'Controlled Demo authority denial' }, { status: 404 });
                }
                if (req.method === 'GET')
                    reads.push({ path, status: response.status });
                return response;
            });
        } });
    service = await createCollaboration(fixture.db, server.url.origin, { storageRoot: root });
    api = createApi(fixture.db, server.url.origin, { storageRoot: root }, service);
});
afterAll(async () => {
    if (Bun.env.OSSIE_BROWSER_ACCEPTANCE !== '1')
        return;
    release();
    try {
        if (started)
            await browser('close');
    }
    finally {
        try {
            await service?.close();
        }
        finally {
            server?.stop(true);
            try {
                await fixture?.teardown();
            }
            finally {
                if (root)
                    await rm(root, { recursive: true, force: true });
            }
        }
    }
    console.info('Closed native134 fixture', JSON.stringify({ schema: fixture?.schema, root, evidence }));
});
async function setup(label: string) {
    const actor = await fixture.signup(label), org = await fixture.organization(actor.client, label), project = (await fixture.request(`/api/organizations/${org}/projects`, actor.client, { name: label, slug: label })).data.project.id as string;
    const auth = (await fixture.db `SELECT s.id::text,user_id::text,u.name,u.email,active_organization_id::text FROM sessions s JOIN users u ON u.id=s.user_id WHERE user_id=${actor.userId} AND kind='portal'`)[0] as Session;
    const bytes = await sharp({ create: { width: 80, height: 48, channels: 4, background: 'purple' } }).png().toBuffer();
    const upload = await fetch(`${server.url.origin}/api/projects/${project}/media/uploads/${crypto.randomUUID()}?filename=synthetic134.png`, { method: 'POST', headers: { cookie: actor.client.cookie, origin: server.url.origin, 'content-type': 'image/png' }, body: bytes });
    expect(upload.status).toBe(201);
    const asset = (await upload.json()).asset.id as string, path = join(root, (await fixture.db `SELECT original_key FROM media_assets WHERE id=${asset}`)[0].original_key);
    const created = await fixture.db.begin(tx => createContent(tx, auth, { id: project, organizationId: org }, buildCaptureDraft('demo', 'Controlled Demo134', 'Saved summary', [{ assetId: asset, width: 80, height: 48, instruction: 'Captured Screen134', altText: 'Private captured image134', sourceUrl: null, click: { x: .2, y: .3 } }]), 'capture', [asset]));
    return { actor, project, id: created.content.id as string, asset, path, bytes };
}
async function pin(s: Awaited<ReturnType<typeof setup>>) {
    return {
        content: (await fixture.db `SELECT * FROM contents WHERE id=${s.id}`)[0],
        draft: (await fixture.db `SELECT * FROM content_drafts WHERE content_id=${s.id}`)[0],
        project: (await fixture.db `SELECT * FROM projects WHERE id=${s.project}`)[0],
        history: await fixture.db `SELECT * FROM content_history WHERE content_id=${s.id} ORDER BY revision`,
        audit: await fixture.db `SELECT * FROM audit_events WHERE target_id=${s.id} ORDER BY id`,
        media: await fixture.db `SELECT * FROM media_assets WHERE project_id=${s.project} ORDER BY id`,
        references: await fixture.db `SELECT * FROM media_references WHERE project_id=${s.project} ORDER BY asset_id,reference_kind,reference_id`,
        publications: await fixture.db `SELECT * FROM demo_publications WHERE content_id=${s.id} ORDER BY id`,
        links: await fixture.db `SELECT * FROM demo_links WHERE content_id=${s.id} ORDER BY id`,
        visits: await fixture.db `SELECT * FROM demo_link_visits WHERE content_id=${s.id} ORDER BY id`,
        events: await fixture.db `SELECT * FROM demo_link_events WHERE content_id=${s.id} ORDER BY id`
    };
}
async function open(s: Awaited<ReturnType<typeof setup>>, width: number) {
    mount = { receipt: (await fixture.request(`/api/contents/${s.id}`, s.actor.client)).data, actorId: s.actor.userId, cookie: s.actor.client.cookie };
    await browser('set', 'viewport', String(width), width < 700 ? '844' : '800');
    await browser('open', `${server.url.origin}/mount`);
    await browser('wait', '--text', 'All changes saved');
    await selectScreen(width);
}
async function failure() {
    console.info('Native134 controlled read statuses', JSON.stringify(reads.slice(held?.start ?? 0)));
    await browser('screenshot', `${evidence}/failure.png`);
    await Bun.write(`${evidence}/failure.snapshot.txt`, await browser('snapshot'));
}
nativeTest('controlled Demo media authority denial retires with editor lifetime while a current denial still clears private UI', async () => {
    for (const width of [1280, 390]) {
        const s = await setup(`retired-demo134-${width}`), before = await pin(s), hidden = s.path + '.held';
        let missing = false;
        try {
            const old = hold(s.id, s.project, s.asset);
            await rename(s.path, hidden);
            missing = true;
            await open(s, width);
            await wait(() => old.entered, 'failed Screen original starts held Content authority read');
            await browser('screenshot', `${evidence}/controlled-failure-${width}.png`);
            await click('Leave test editor');
            await browser('wait', '--fn', "!document.querySelector('.demo-draft-editor')");
            await rename(hidden, s.path);
            missing = false;
            await click('Reopen test editor');
            await browser('wait', '--text', 'All changes saved');
            await selectScreen(width);
            await browser('wait', '--fn', "(()=>{const image=document.querySelector('.demo-screen-image img');return !!image&&image.complete&&image.naturalWidth===80&&image.naturalHeight===48})()");
            expect(await evaluate("!!document.querySelector('.demo-draft-editor')&&!window.media134Denied")).toBe(true);
            old.release();
            await wait(() => old.complete, 'old controlled404 completed');
            await browser('snapshot', '-i');
            expect(await evaluate("!!document.querySelector('.demo-draft-editor')&&!window.media134Denied")).toBe(true);
            await browser('screenshot', `${evidence}/controlled-reopened-${width}.png`);
            if (width === 390)
                await click('Choose Chapter & Screen');
            await click('Draft details');
            await browser('wait', '--fn', "document.querySelector('[id^=demo-label-draft]')!==null");
            if (width === 390) {
                expect(await evaluate("document.querySelectorAll('[role=dialog]').length===1&&document.querySelector('[id^=demo-label-draft]').closest('[role=dialog]')!==null")).toBe(true);
                await click('Done editing');
            }
            expect(await pin(s)).toEqual(before);
        }
        catch (error) {
            await failure();
            throw error;
        }
        finally {
            release();
            if (missing)
                await rename(hidden, s.path);
            expect(await readFile(s.path)).toEqual(s.bytes);
        }
        const currentSource = await setup(`current-demo134-${width}`), currentBefore = await pin(currentSource), currentHidden = currentSource.path + '.held';
        await rename(currentSource.path, currentHidden);
        try {
            const current = hold(currentSource.id, currentSource.project, currentSource.asset);
            await open(currentSource, width);
            await wait(() => current.entered, 'current failed Screen starts held Content read');
            current.release();
            await wait(() => current.complete, 'current controlled404 completed');
            await browser('wait', '--text', 'Project unavailable');
            expect(await evaluate("window.media134Denied===true&&!document.querySelector('.demo-draft-editor,img,input,textarea,[contenteditable=true]')")).toBe(true);
            for (const literal of ['Controlled Demo134', 'Saved summary', 'Captured Screen134', 'Private captured image134'])
                expect(await evaluate('document.body.textContent')).not.toContain(literal);
            expect(await pin(currentSource)).toEqual(currentBefore);
            await browser('screenshot', `${evidence}/controlled-current-cleared-${width}.png`);
        }
        catch (error) {
            await failure();
            throw error;
        }
        finally {
            release();
            await rename(currentHidden, currentSource.path);
            expect(await readFile(currentSource.path)).toEqual(currentSource.bytes);
        }
    }
}, 45000);
nativeTest('Demo authored header composes save state presence and reachable actions without durable writes', async () => {
    const s = await setup('demo-header135'), before = await pin(s), title = decodeDraft(new Uint8Array(before.draft.encoded_state)).title;
    try {
        await open(s, 1280);
        expect(await evaluate("document.querySelector('.demo-draft-editor h1').textContent")).toBe(title);
        for (const [width, height] of [[1280, 800], [390, 844]]) {
            await browser('set', 'viewport', String(width), String(height));
            await browser('scroll', 'up', '10000');
            const header = await evaluate("(()=>{const h=document.querySelector('[aria-label=\"Demo editor header\"]');return h?{rect:h.getBoundingClientRect().toJSON(),heading:h.querySelector('h1')?.textContent,text:h.textContent,save:!!Array.from(h.querySelectorAll('[role=status]')).find(node=>node.textContent.includes('All changes saved')),buttons:Array.from(h.querySelectorAll('button')).map(button=>({name:button.textContent.trim(),rect:button.getBoundingClientRect().toJSON()}))}:null})()");
            expect(header).not.toBeNull();
            expect(header.heading).toBe(title);
            expect(header.save).toBe(true);
            expect(header.text).toContain('No other editors connected');
            await browser('snapshot', '-i');
            await browser('find', 'role', 'button', 'click', '--name', 'More Demo actions', '--exact');
            await browser('wait', '--fn', "Array.from(document.querySelectorAll('[role=menuitem]')).some(item=>item.textContent.trim()==='Demo history')");
            const historyHelp = await evaluate(`(() => {
                const item = Array.from(document.querySelectorAll('[role=menuitem]')).find(node => node.textContent.trim() === 'Demo history');
                return (item?.getAttribute('aria-describedby') ?? '').split(/\\s+/)
                    .map(id => document.getElementById(id)?.textContent ?? '').join(' ');
            })()`);
            expect(historyHelp).toContain('Undo session');
            expect(historyHelp).toContain('Saved changes remain available in history');
            await browser('press', 'Escape');
            await browser('wait', '--fn', "!document.querySelector('[role=menu]')&&document.activeElement?.getAttribute('aria-label')==='More Demo actions'");
            expect(header.buttons.map((button: any) => button.name)).toContain('Undo');
            expect(header.buttons.map((button: any) => button.name)).toContain('Redo');
            expect(header.rect.height <= (width === 1280 ? 260 : 420)).toBe(true);
            const names = ['Back to saved Draft', 'More', 'Preview Demo', 'Review & publish', 'Share Demo'], bounds = header.buttons.filter((button: any) => names.includes(button.name));
            expect(bounds).toHaveLength(5);
            for (const { rect } of bounds)
                expect(rect.height >= 44 && rect.width > 0 && rect.left >= 0 && rect.right <= width && rect.top >= 0 && rect.bottom <= height).toBe(true);
            for (let first = 0; first < bounds.length; first++)
                for (let second = first + 1; second < bounds.length; second++) {
                    const a = bounds[first].rect, b = bounds[second].rect;
                    expect(a.right <= b.left || b.right <= a.left || a.bottom <= b.top || b.bottom <= a.top).toBe(true);
                }
            expect(await evaluate("!Array.from(document.querySelectorAll('button')).some(button=>button.textContent.trim()==='Reconnect & check')")).toBe(true);
            expect(await evaluate('document.documentElement.scrollWidth<=innerWidth')).toBe(true);
            expect(await pin(s)).toEqual(before);
            await Bun.write(`${evidence}/demo-header135-${width}-layout.json`, JSON.stringify(header));
            await browser('screenshot', `${evidence}/demo-header135-${width}.png`);
        }
        expect(await readFile(s.path)).toEqual(s.bytes);
    }
    catch (error) {
        await failure();
        throw error;
    }
}, 30000);

async function closeDetails() {
    await browser('wait', '--fn', "Array.from(document.querySelectorAll('[role=dialog] button')).some(button=>{const r=button.getBoundingClientRect();return button.textContent.trim()==='Done editing'&&!button.disabled&&r.width>0&&document.elementFromPoint(r.left+r.width/2,r.top+r.height/2)?.closest('button')===button})");
    await click('Done editing');
    await browser('wait', '--fn', "!document.querySelector('[role=dialog]')");
}
async function selectContext(name: string, width: number) {
    if (width < 700) await click('Choose Chapter & Screen');
    await browser('snapshot', '-i', '-s', width < 700 ? '[role=dialog]' : '.demo-outline');
    await browser('find', 'role', 'button', 'click', '--name', name, '--exact');
    if (width < 700) await closeDetails();
}
async function stageMenu(name: 'Screen actions' | 'Chapter actions') {
    await browser('snapshot', '-i');
    await browser('focus', `[aria-label="${name}"]`); await browser('press', 'Enter');
    await browser('wait', '--fn', "document.querySelector('[role=menu]')&&Array.from(document.querySelectorAll('[role=menuitem]')).some(item=>!item.hasAttribute('aria-disabled')||item.getAttribute('aria-disabled')==='false')");
    await browser('wait', '--fn', "!document.querySelector('[role=menu]').hasAttribute('data-starting-style')&&document.querySelector('[role=menu]').getAnimations({subtree:true}).every(animation=>!animation.pending&&animation.playState!=='running')");
}
async function cancelStageReview(title: string) {
    await browser('wait', '--fn', "document.querySelectorAll('[role=dialog]').length===1&&!document.querySelector('[role=menu]')");
    await browser('wait', '--text', title);
    await browser('snapshot', '-i'); await browser('find', 'role', 'button', 'click', '--name', 'Cancel', '--exact');
    await browser('wait', '--fn', "!document.querySelector('[role=dialog]')&&document.activeElement?.id==='demo-selected-heading'");
    const focus = await evaluate('({rect:document.activeElement.getBoundingClientRect().toJSON(),height:innerHeight,text:document.activeElement.textContent})');
    expect(focus.rect.width > 0 && focus.rect.top >= 0 && focus.rect.bottom <= focus.height).toBe(true);
}
nativeTest('Demo selected stage secondary menu owns Screen and Chapter navigation without saved writes', async () => {
    const s = await setup('demo-stage-actions141'), before = await pin(s);
    try {
        for (const width of [1280, 390, 320]) {
            await open(s, width);
            await browser('wait', '--fn', "document.querySelector('.demo-screen-image img')?.naturalWidth===80");
            // This first guard intentionally fails while secondary tools remain direct.
            expect(await evaluate("!!document.querySelector('button[aria-label=\"Screen actions\"]')")).toBe(true);
            await stageMenu('Screen actions');
            const items = await evaluate("Array.from(document.querySelectorAll('[role=menuitem]')).map(item=>item.textContent.trim())");
            expect(items).toEqual(expect.arrayContaining(['Replace screenshot', 'Duplicate Screen', 'Move Screen', 'Delete Screen', 'Move Chapter', 'Delete Chapter']));
            await Bun.write(`${evidence}/stage-actions141-screen-${width}-first-item.json`, JSON.stringify(await evaluate(`(() => {
                const popup = document.querySelector('[role=menu]'), item = popup.querySelector('[role=menuitem]'), style = getComputedStyle(item);
                return {text: item.textContent.trim(), ariaDisabled: item.getAttribute('aria-disabled'), dataDisabled: item.getAttribute('data-disabled'), highlighted: item.getAttribute('data-highlighted'),
                    opacity: style.opacity, color: style.color, background: style.backgroundColor, focused: document.activeElement === item,
                    animations: popup.getAnimations({subtree:true}).map(animation => ({state: animation.playState, pending: animation.pending}))};
            })()`), null, 2));
            await browser('screenshot', `${evidence}/stage-actions141-screen-${width}.png`);
            await browser('press', 'Escape');
            await browser('wait', '--fn', "!document.querySelector('[role=menu]')&&document.activeElement?.getAttribute('aria-label')==='Screen actions'");
            expect(await pin(s)).toEqual(before);
            for (const [name, title] of [['Replace screenshot', 'Select Project media'], ['Duplicate Screen', 'Duplicate Screen?'], ['Move Screen', 'Move Screen'], ['Delete Screen', 'Delete this Screen?'], ['Move Chapter', 'Move Chapter'], ['Delete Chapter', 'Keep at least one Chapter']]) {
                await stageMenu('Screen actions'); await browser('snapshot', '-i');
                await browser('find', 'role', 'menuitem', 'click', '--name', name!, '--exact');
                await cancelStageReview(title!); expect(await pin(s)).toEqual(before);
            }
            await selectContext('Chapter: Workflow', width);
            expect(await evaluate("!!document.querySelector('button[aria-label=\"Chapter actions\"]')&&!document.querySelector('button[aria-label=\"Screen actions\"]')")).toBe(true);
            await stageMenu('Chapter actions');
            expect(await evaluate("Array.from(document.querySelectorAll('[role=menuitem]')).map(item=>item.textContent.trim())")).toEqual(['Move Chapter', 'Delete Chapter']);
            await browser('screenshot', `${evidence}/stage-actions141-chapter-${width}.png`);
            await browser('press', 'Escape');
            await browser('wait', '--fn', "!document.querySelector('[role=menu]')&&document.activeElement?.getAttribute('aria-label')==='Chapter actions'");
            for (const [name, title] of [['Move Chapter', 'Move Chapter'], ['Delete Chapter', 'Keep at least one Chapter']]) {
                await stageMenu('Chapter actions'); await browser('snapshot', '-i');
                await browser('find', 'role', 'menuitem', 'click', '--name', name!, '--exact');
                await cancelStageReview(title!); expect(await pin(s)).toEqual(before);
            }
            await selectContext('Draft details', width);
            expect(await evaluate("!document.querySelector('button[aria-label=\"Screen actions\"],button[aria-label=\"Chapter actions\"]')")).toBe(true);
            expect(await pin(s)).toEqual(before);
        }
        expect(await readFile(s.path)).toEqual(s.bytes);
    } catch (error) { await failure(); throw error; }
}, 120000);

nativeTest('cached Demo image Publication Fix reaches Screen actions when the saved original becomes unavailable', async () => {
    const s = await setup('demo-image-repair141'), before = await pin(s), hidden = s.path + '.repair-held';
    for (const width of [1280, 390, 320]) {
        let missing = false;
        try {
            await open(s, width);
            await browser('wait', '--fn', "document.querySelector('.demo-screen-image img')?.naturalWidth===80");
            // The existing protected image remains loaded; fresh publication
            // readiness checks the real owned original after its displacement.
            await rename(s.path, hidden); missing = true;
            const review = await fixture.request(`/api/contents/${s.id}/publication-review`, s.actor.client);
            expect(review.status).toBe(200);
            expect(review.data.readiness.issues).toEqual(expect.arrayContaining([expect.objectContaining({ code: 'media-unavailable' })]));
            expect(await evaluate("document.querySelector('.demo-screen-image img').naturalWidth")).toBe(80);
            await click('Review & publish');
            await browser('wait', '--fn', "Array.from(document.querySelectorAll('[role=dialog] button')).some(button=>button.textContent.trim()==='Fix Screen image'&&!button.disabled)");
            await browser('screenshot', `${evidence}/cached-image141-review-${width}.png`);
            await browser('snapshot', '-i');
            await browser('find', 'role', 'button', 'click', '--name', 'Fix Screen image');
            await browser('wait', '--fn', "!document.querySelector('[role=dialog]')&&document.activeElement?.getAttribute('aria-label')==='Screen actions'");
            const focus = await evaluate('({name:document.activeElement.getAttribute("aria-label"),text:document.activeElement.textContent,rect:document.activeElement.getBoundingClientRect().toJSON()})');
            await Bun.write(`${evidence}/cached-image141-focus-${width}.json`, JSON.stringify(focus, null, 2));
            expect(focus.name).toBe('Screen actions');
            expect(focus.rect.width > 0 && focus.rect.top >= 0 && focus.rect.bottom <= (width === 1280 ? 800 : 844)).toBe(true);
            await browser('press', 'Enter'); await browser('wait', '[role=menu]');
            await browser('snapshot', '-i'); await browser('find', 'role', 'menuitem', 'click', '--name', 'Replace screenshot', '--exact');
            await cancelStageReview('Select Project media');
            expect(await pin(s)).toEqual(before);
        } catch (error) { await failure(); throw error; }
        finally {
            if (missing) await rename(hidden, s.path);
            expect(await readFile(s.path)).toEqual(s.bytes);
            expect(await pin(s)).toEqual(before);
        }
    }
}, 60000);
