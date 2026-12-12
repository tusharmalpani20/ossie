import { interruptFirstScreenSave, reviewOrderedScreens } from './demo-screen-selection-test-fixture';
import { insertTools, checkComposerDismissal, checkSettingsDismissal, checkKeyboardPlacement } from './demo-overlay-composer-test-fixture';
import { buildMountedEditor } from './mounted-editor-build';
import {isDedicatedTestDatabasePath,isDedicatedTestDatabasePort} from './test-database-target';
import { afterAll, beforeAll, expect, test } from 'bun:test';
import { resolve, join } from 'node:path';
import { mkdtemp, rm, rename, readFile } from 'node:fs/promises';
import sharp from 'sharp';
import * as Y from 'yjs';
import { HocuspocusProvider, HocuspocusProviderWebsocket } from '@hocuspocus/provider';
import { buildCaptureDraft, decodeDraft, createDemoChapter, createId, moveDemoScreen, demoScreenPlacement, createDemoCta, createDemoHighlight, createDemoTextNote } from '@ossie/shared';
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
let screenResponse: ReturnType<typeof interruptFirstScreenSave> | undefined;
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
        throw Error(`Native134 ${args.join(' ')}: ${err || out}`);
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
    if(name==='Contents' && await evaluate("!!document.querySelector('.demo-contents-dialog[role=dialog]')")) return;
    // Compact stage selection can open its on-demand settings sheet. Close it
    // natively before activating a global tool outside that modal owner.
    const outside=await evaluate(`(()=>{const dialog=document.querySelector('.document-editor-inspector[role=dialog]');return !!dialog&&![...dialog.querySelectorAll('button')].some(button=>(button.ariaLabel||button.textContent).replace(/\\s+/g,'')===${JSON.stringify(name.replace(/\s+/g,''))})})()`);
    if(outside)await closeDetails();
    await browser('wait','--fn',"document.getAnimations().every(animation=>animation.playState!=='running'||!Number.isFinite(animation.effect?.getTiming().iterations))");
    await browser('wait','--fn',`Array.from(document.querySelectorAll('button')).some(button=>(button.getAttribute('aria-label')||button.textContent).replace(/\\s+/g,'')===${JSON.stringify(name.replace(/\s+/g,''))}&&!button.disabled&&button.getClientRects().length)`);
    const snapshot=await browser('snapshot','-i'),line=snapshot.split('\n').find(line=>line.includes(`button \"${name}\"`)),ref=line?.match(/\bref=(\w+)/)?.[1];
    if(!ref){await Bun.write(`${evidence}/missing-${name.replace(/[^a-z0-9]/gi,'-')}.snapshot.txt`,snapshot);throw Error(`Current Demo button missing: ${name}`);}
    await browser('click',`@${ref}`);
}
async function selectScreen(width: number) {
    await click('Contents');
    const scope = '[role=dialog]';
    const line = (await browser('snapshot', '-i', '-s', scope)).split('\n').find(line => line.includes('button "Screen ')), ref = line?.match(/\bref=(\w+)/)?.[1];
    if (!ref)
        throw Error('Actual captured Screen outline control is unavailable');
    // Thumbnail failure inserts a sibling Retry and changes virtual row heights.
    // Resolve the native selection only after its real center is unobscured.
    await browser('wait','--fn', `Array.from(document.querySelectorAll('${scope} button')).some(button=>{const r=button.getBoundingClientRect();return button.getAttribute('aria-label')==='Screen 1: Captured Screen134'&&!button.disabled&&r.width>0&&document.elementFromPoint(r.left+r.width/2,r.top+r.height/2)?.closest('button')===button})`);
    await browser('snapshot','-i','-s',scope);
    await browser('find','role','button','click','--name','Screen 1: Captured Screen134','--exact');
    if(await evaluate("!!document.querySelector('[role=dialog]')")) await closeDetails();
}
beforeAll(async () => {
    if (Bun.env.OSSIE_BROWSER_ACCEPTANCE !== '1')
        return;
    const target = new URL(Bun.env.DATABASE_URL ?? '');
    if (target.hostname !== '127.0.0.1' || !isDedicatedTestDatabasePort(target.port) || !isDedicatedTestDatabasePath(target.pathname) || target.search)
        throw Error('Use approved local fixture DB.');
    root = await mkdtemp('/tmp/ossie-demo-media134-storage-');
    evidence = await mkdtemp('/tmp/ossie-demo-media134-evidence-');
    fixture = createHttpFixture({ storageRoot: root }, { schemaPrefix: 'ossie_demo_media134' });
    await fixture.setup();
    const entry = join(root, 'demo-media.ts'), repo = resolve('.');
    await Bun.write(entry, `import React from '${repo}/apps/portal/node_modules/react/index.js';import {createRoot} from '${repo}/apps/portal/node_modules/react-dom/client.js';import {DraftEditor} from '${repo}/apps/portal/src/DraftEditor.tsx';
const bootstrap=await(await fetch('/bootstrap')).json();function Parent(){const [editing,setEditing]=React.useState(true),[denied,setDenied]=React.useState(false),[epoch,setEpoch]=React.useState(0);return React.createElement(React.Fragment,null,React.createElement('nav',{'aria-label':'Controlled Demo editor lifetime fixture'},React.createElement('button',{onClick:()=>setEditing(false)},'Leave test editor'),React.createElement('button',{onClick:()=>{setDenied(false);setEpoch(value=>value+1);setEditing(true)}},'Reopen test editor')),denied?React.createElement('h1',null,'Project unavailable'):editing?React.createElement(DraftEditor,{key:epoch,receipt:bootstrap.receipt,actorUserId:bootstrap.actorId,onBack:()=>{},onHistory:()=>{},onAccessLost:()=>{window.media134Denied=true;setDenied(true)}}):null)}createRoot(document.getElementById('root')).render(React.createElement(Parent));`);
    const built = await buildMountedEditor(entry);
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
                return screenResponse?.(req, response) ?? response;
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
async function setup(label: string, twoChapters = false, emptyChapter = false, rectangles = false) {
    const actor = await fixture.signup(label), org = await fixture.organization(actor.client, label), project = (await fixture.request(`/api/organizations/${org}/projects`, actor.client, { name: label, slug: label })).data.project.id as string;
    const auth = (await fixture.db `SELECT s.id::text,user_id::text,u.name,u.email,active_organization_id::text FROM sessions s JOIN users u ON u.id=s.user_id WHERE user_id=${actor.userId} AND kind='portal'`)[0] as Session;
    const bytes = await sharp({ create: { width: 80, height: 48, channels: 4, background: 'purple' } }).png().toBuffer();
    const upload = await fetch(`${server.url.origin}/api/projects/${project}/media/uploads/${crypto.randomUUID()}?filename=synthetic134.png`, { method: 'POST', headers: { cookie: actor.client.cookie, origin: server.url.origin, 'content-type': 'image/png' }, body: bytes });
    expect(upload.status).toBe(201);
    const asset = (await upload.json()).asset.id as string, path = join(root, (await fixture.db `SELECT original_key FROM media_assets WHERE id=${asset}`)[0].original_key);
    let bootstrap = buildCaptureDraft('demo', 'Controlled Demo134', 'Saved summary', [
        { assetId: asset, width: 80, height: 48, instruction: 'Captured Screen134', altText: 'Private captured image134', sourceUrl: null, click: { x: .2, y: .3 } },
        ...(twoChapters ? [{ assetId: asset, width: 80, height: 48, instruction: 'Later Screen142 with a deliberately long title for narrow navigation', altText: 'Second private image142', sourceUrl: null, click: { x: .4, y: .5 } }] : [])
    ]);
    if (twoChapters) {
        // Seed canonical ordering before the saved fixture exists; native tests
        // below verify navigation, not authoring Chapter/Screen move commands.
        const doc = new Y.Doc(); Y.applyUpdate(doc, bootstrap.state);
        const draft = decodeDraft(bootstrap.state);
        if (draft.kind !== 'demo') throw Error('Expected Demo seed');
        const chapter = createId(), second = draft.chapters[0]!.screens[1]!;
        createDemoChapter(doc, chapter, { title: 'Later Chapter142' }, { previousChapterId: draft.chapters[0]!.id, nextChapterId: null }, {});
        moveDemoScreen(doc, { screenId: second.id, from: demoScreenPlacement(draft, second.id), to: { chapterId: chapter, previousScreenId: null, nextScreenId: null } }, {});
        if(emptyChapter)createDemoChapter(doc,createId(),{title:'Empty Chapter143'},{previousChapterId:chapter,nextChapterId:null},{});
        const state = Y.encodeStateAsUpdate(doc); bootstrap = { state, canonical: decodeDraft(state) }; doc.destroy();
    }
    if (rectangles) {
        // Saved synthetic authored Overlays exist before this fixture is created;
        // the native case below exercises entry/navigation, not creation writes.
        const doc = new Y.Doc(); Y.applyUpdate(doc, bootstrap.state);
        const draft = decodeDraft(bootstrap.state);
        if (draft.kind !== 'demo') throw Error('Expected screenshot Demo seed');
        const screen = draft.chapters[0]!.screens[0]!;
        let previous = screen.overlays.at(-1)?.id ?? null;
        const cta = createId(), highlight = createId(), note = createId();
        createDemoCta(doc, cta, { title: 'Position CTA147', accessibleText: 'Position CTA147',
            rect: { x: .05, y: .65, width: .25, height: .2 }, destination: { type: 'finish' }, style: 'primary' },
            { screenId: screen.id, previousOverlayId: previous, nextOverlayId: null }, {});
        previous = cta;
        createDemoHighlight(doc, highlight, { title: 'Position Highlight147', tooltip: '',
            rect: { x: .6, y: .1, width: .3, height: .25 }, style: 'outline', intensity: 'medium', color: 'primary' },
            { screenId: screen.id, previousOverlayId: previous, nextOverlayId: null }, {});
        createDemoTextNote(doc, note, { title: 'Position Note147', rect: { x: .6, y: .65, width: .3, height: .25 } },
            { screenId: screen.id, previousOverlayId: highlight, nextOverlayId: null }, {});
        const state = Y.encodeStateAsUpdate(doc); bootstrap = { state, canonical: decodeDraft(state) }; doc.destroy();
    }
    const created = await fixture.db.begin(tx => createContent(tx, auth, { id: project, organizationId: org }, bootstrap, 'capture', [asset]));
    const thumbnail = join(root, (await fixture.db `SELECT thumbnail_key FROM media_assets WHERE id=${asset}`)[0].thumbnail_key);
    return { actor, org, project, id: created.content.id as string, asset, path, bytes, thumbnail, thumbnailBytes: await readFile(thumbnail) };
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
let failureSerial=0;
async function failure() {
    console.info('Native134 controlled read statuses', JSON.stringify(reads.slice(held?.start ?? 0)));
    const name=`failure-${++failureSerial}`;
    await browser('screenshot', `${evidence}/${name}.png`);
    await Bun.write(`${evidence}/${name}.snapshot.txt`, await browser('snapshot'));
    await Bun.write(`${evidence}/${name}.focus.json`,JSON.stringify(await evaluate("({active:document.activeElement?.outerHTML,dialogs:[...document.querySelectorAll('[role=dialog]')].map(node=>({text:node.textContent,visible:node.getClientRects().length>0}))})"),null,2));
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
            expect(await evaluate("Array.from(document.querySelectorAll('.demo-editor-tools button')).filter(button=>['Add Guide','Add Highlight','Add Text note','Add CTA'].includes(button.getAttribute('aria-label')||button.textContent.trim())).map(button=>button.disabled)")).toEqual([true,true,true,true]);
            expect(await evaluate("!!Array.from(document.querySelectorAll('.demo-editor-tools button')).find(button=>(button.getAttribute('aria-label')||button.textContent.trim())==='Add Screen'&&!button.disabled)")).toBe(true);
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
                await click('Contents');
            await click('Demo details');
            await browser('wait', '--fn', "document.querySelector('[id^=demo-label-draft]')!==null");
            if (width === 390) {
                expect(await evaluate("document.querySelectorAll('[role=dialog]').length===1&&document.querySelector('[id^=demo-label-draft]').closest('[role=dialog]')!==null")).toBe(true);
                await closeDetails();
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
            const header = await evaluate("(()=>{const h=document.querySelector('[aria-label=\"Demo editor header\"]');return h?{rect:h.getBoundingClientRect().toJSON(),heading:h.querySelector('h1')?.textContent,text:h.textContent,save:!!Array.from(document.querySelectorAll('.draft-editor-header-details [role=status]')).find(node=>node.textContent.includes('All changes saved')),context:document.querySelector('.draft-editor-header-details').textContent,buttons:Array.from(document.querySelectorAll('.draft-editor-header button,.draft-editor-header-details button')).map(button=>({name:button.getAttribute('aria-label')||button.textContent.trim(),rect:button.getBoundingClientRect().toJSON()}))}:null})()");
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
            const names = ['Back to saved Draft', 'More Demo actions', 'Preview Demo', 'Publish', 'Share Demo'], bounds = header.buttons.filter((button: any) => names.includes(button.name));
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
    if(!await evaluate("!!document.querySelector('[role=dialog]')")) return;
    // Initial settings review locks dismissal. Use its enabled native action
    // as readiness, rather than racing Escape against that protected read.
    await browser('wait','--fn',`(()=>{const dialog=document.querySelector('[role=dialog]');if(!dialog)return true;const actions=[...dialog.querySelectorAll('button')].filter(button=>/^Delete (CTA|Highlight|Text note)$/.test(button.ariaLabel||''));return actions.every(button=>!button.disabled&&button.getClientRects().length)&&dialog.getAnimations({subtree:true}).every(animation=>!Number.isFinite(animation.effect?.getTiming().iterations)||(!animation.pending&&animation.playState!=='running'));})()`);
    if(!await evaluate("!!document.querySelector('[role=dialog]')")) return;
    await browser('press','Escape');
    await browser('wait','--fn',"!document.querySelector('[role=dialog]')");
}

async function selectContext(name: string, width: number) {
    if(name.startsWith('Guide: ')){await browser('snapshot','-i','-s','.demo-screen-image');await browser('click','.demo-screen-image .demo-guide-target');return;}
    await click('Contents');
    await browser('snapshot', '-i', '-s', '[role=dialog]');
    await browser('find', 'role', 'button', 'click', '--name', name, '--exact');
    if(await evaluate("!!document.querySelector('[role=dialog]')")) await closeDetails();
}
async function stageMenu(name: 'Screen actions' | 'Chapter actions') {
    await browser('snapshot', '-i');
    await browser('focus', `[aria-label="${name}"]`); await browser('press', 'Enter');
    await browser('wait', '--fn', "document.querySelector('[role=menu]')&&Array.from(document.querySelectorAll('[role=menuitem]')).some(item=>!item.hasAttribute('aria-disabled')||item.getAttribute('aria-disabled')==='false')");
    await browser('wait', '--fn', "!document.querySelector('[role=menu]').hasAttribute('data-starting-style')&&document.querySelector('[role=menu]').getAnimations({subtree:true}).every(animation=>!animation.pending&&animation.playState!=='running')");
}
async function cancelStageReview(title: string, returnLabel?: string) {
    await browser('wait', '--fn', "document.querySelectorAll('[role=dialog]').length===1&&!document.querySelector('[role=menu]')");
    await browser('wait','--fn',`[...document.querySelectorAll('[role=dialog] h2')].some(heading=>heading.textContent.trim().toLocaleLowerCase()===${JSON.stringify(title.toLocaleLowerCase())})`);
    await click(title.toLocaleLowerCase().startsWith('duplicate')?'Cancel duplication':'Cancel');
    await browser('wait', '--fn', `!document.querySelector('[role=dialog]')&&${returnLabel?`document.activeElement?.getAttribute('aria-label')===${JSON.stringify(returnLabel)}`:"document.activeElement?.id==='demo-selected-heading'"}`);
    const focus = await evaluate('({rect:document.activeElement.getBoundingClientRect().toJSON(),height:innerHeight,text:document.activeElement.textContent})');
    expect(focus.rect.width > 0 && focus.rect.top >= 0 && focus.rect.bottom <= focus.height).toBe(true);
}
nativeTest('Demo selected stage secondary menu owns Screen and Chapter navigation without saved writes', async () => {
    const s = await setup('demo-stage-actions141', true), before = await pin(s);
    try {
        for (const width of [1280, 390, 320]) {
            await open(s, width);
            await browser('wait', '--fn', "document.querySelector('.demo-screen-image img')?.naturalWidth===80");
            // This first guard intentionally fails while secondary tools remain direct.
            expect(await evaluate("!!document.querySelector('button[aria-label=\"Screen actions\"]')")).toBe(true);
            await stageMenu('Screen actions');
            const items = await evaluate("Array.from(document.querySelectorAll('[role=menuitem]')).map(item=>item.textContent.trim())");
            expect(items).toEqual(expect.arrayContaining(['Move Screen', 'Delete Screen', 'Move Chapter', 'Delete Chapter']));
            expect(await evaluate("[...document.querySelectorAll('button')].some(button=>button.ariaLabel==='Replace screenshot'&&button.getClientRects().length)||[...document.querySelectorAll('[role=menuitem]')].some(item=>item.textContent.trim()==='Replace screenshot'&&item.getClientRects().length)")).toBe(true);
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
            for (const [name, title] of [['Replace screenshot', 'Select Project media'], ['Duplicate Screen', 'Duplicate screen?'], ['Move Screen', 'Move Screen'], ['Delete Screen', 'Delete this Screen?'], ['Move Chapter', 'Move Chapter'], ['Delete Chapter', 'Delete this Chapter?']]) {
                if(width>640&&['Replace screenshot','Duplicate Screen'].includes(name!))await click(name!);
                else {await stageMenu('Screen actions'); await browser('snapshot', '-i');
                await browser('find', 'role', 'menuitem', 'click', '--name', name!, '--exact');}
                await cancelStageReview(title!,width>640&&['Replace screenshot','Duplicate Screen'].includes(name!)?name:undefined); expect(await pin(s)).toEqual(before);
            }
            await selectContext('Chapter: Workflow', width);
            expect(await evaluate("!!document.querySelector('button[aria-label=\"Chapter actions\"]')&&!document.querySelector('button[aria-label=\"Screen actions\"]')")).toBe(true);
            await stageMenu('Chapter actions');
            expect(await evaluate("Array.from(document.querySelectorAll('[role=menuitem]')).map(item=>item.textContent.trim())")).toEqual(['Move Chapter', 'Delete Chapter']);
            await browser('screenshot', `${evidence}/stage-actions141-chapter-${width}.png`);
            await browser('press', 'Escape');
            await browser('wait', '--fn', "!document.querySelector('[role=menu]')&&document.activeElement?.getAttribute('aria-label')==='Chapter actions'");
            for (const [name, title] of [['Move Chapter', 'Move Chapter'], ['Delete Chapter', 'Delete this Chapter?']]) {
                await stageMenu('Chapter actions'); await browser('snapshot', '-i');
                await browser('find', 'role', 'menuitem', 'click', '--name', name!, '--exact');
                await cancelStageReview(title!); expect(await pin(s)).toEqual(before);
            }
            await selectContext('Demo details', width);
            // Closing Demo details restores the previously selected Chapter.
            expect(await evaluate("!!document.querySelector('button[aria-label=\"Chapter actions\"]')&&!document.querySelector('button[aria-label=\"Screen actions\"]')")).toBe(true);
            expect(await pin(s)).toEqual(before);
        }
        expect(await readFile(s.path)).toEqual(s.bytes);
    } catch (error) { await failure(); throw error; }
}, 120000);

nativeTest('cached Demo image Publication Fix reaches the current screenshot replacement owner when the saved original becomes unavailable', async () => {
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
            await click('Publish');
            await browser('wait', '--fn', "Array.from(document.querySelectorAll('[role=dialog] button')).some(button=>button.ariaLabel?.startsWith('Fix Screen image:')&&!button.disabled)");
            await browser('screenshot', `${evidence}/cached-image141-review-${width}.png`);
            const fix=(await browser('snapshot','-i')).split('\n').find(line=>line.includes('button \"Fix Screen image:'))?.match(/\bref=(\w+)/)?.[1];
            if(!fix)throw Error('Current Screen image publication repair unavailable');
            await browser('click',`@${fix}`);
            await browser('wait', '--fn', `!document.querySelector('[role=dialog]')&&document.activeElement?.getAttribute('aria-label')===${JSON.stringify(width>640?'Replace screenshot':'Screen actions')}`);
            const focus = await evaluate('({name:document.activeElement.getAttribute("aria-label"),text:document.activeElement.textContent,rect:document.activeElement.getBoundingClientRect().toJSON()})');
            await Bun.write(`${evidence}/cached-image141-focus-${width}.json`, JSON.stringify(focus, null, 2));
            expect(focus.name).toBe(width>640?'Replace screenshot':'Screen actions');
            expect(focus.rect.width > 0 && focus.rect.top >= 0 && focus.rect.bottom <= (width === 1280 ? 800 : 844)).toBe(true);
            if(width>640)await browser('press','Enter');
            else {await browser('press', 'Enter'); await browser('wait', '[role=menu]');
            await browser('snapshot', '-i'); await browser('find', 'role', 'menuitem', 'click', '--name', 'Replace screenshot', '--exact');}
            await cancelStageReview('Select Project media',width>640?'Replace screenshot':undefined);
            expect(await pin(s)).toEqual(before);
        } catch (error) { await failure(); throw error; }
        finally {
            if (missing) await rename(hidden, s.path);
            expect(await readFile(s.path)).toEqual(s.bytes);
            expect(await pin(s)).toEqual(before);
        }
    }
}, 60000);

nativeTest('Demo numbered Screen outline loads its protected thumbnail at desktop and both narrow widths', async () => {
    const s = await setup('demo-outline142', true), before = await pin(s);
    try {
        for (const width of [1280, 390, 320]) {
            await open(s, width);
            await browser('wait', '--fn', "document.querySelector('.demo-screen-image img')?.naturalWidth===80");
            await click('Contents');
            const scope = '[role=dialog]';
            expect(await evaluate(`!!document.querySelector('${scope} img[src*="${s.asset}/thumbnail"]')`)).toBe(true);
            await browser('wait', '--fn', `document.querySelector('${scope} img[src*="${s.asset}/thumbnail"]')?.naturalWidth===80`);
            const preview = await evaluate(`(() => {const image=document.querySelector('${scope} img[src*="${s.asset}/thumbnail"]');return {alt:image.alt,referrer:image.referrerPolicy,loading:image.loading,source:image.getAttribute('src'),rect:image.getBoundingClientRect().toJSON(),name:image.closest('button').getAttribute('aria-label')||image.closest('button').textContent.trim()}})()`);
            expect(preview.alt).toBe(''); expect(preview.referrer).toBe('no-referrer'); expect(preview.loading).toBe('lazy');
            expect(preview.name).toBe('Screen 1: Captured Screen134');
            expect(preview.rect.width > 0 && preview.rect.width <= 80 && preview.rect.height > 0).toBe(true);
            expect(await evaluate("Array.from(document.querySelectorAll('.demo-contents-dialog .demo-outline-screen-button')).every(row=>row.offsetHeight<=80&&row.scrollWidth<=row.clientWidth)")).toBe(true);
            const rows = await evaluate(`Array.from(document.querySelectorAll('${scope} [data-demo-outline-screen]')).map(row=>({name:row.querySelector('button').getAttribute('aria-label'),number:row.querySelector('.demo-outline-screen-number').textContent,current:row.getAttribute('data-current-screen'),width:row.getBoundingClientRect().width}))`);
            expect(rows.map((row: {name:string})=>row.name)).toEqual(['Screen 1: Captured Screen134', 'Screen 2: Later Screen142 with a deliberately long title for narrow navigation']);
            expect(rows.map((row: {number:string})=>row.number)).toEqual(['1','2']);
            expect(rows.every((row: {width:number})=>row.width<=width)).toBe(true);
            await browser('focus', `${scope} [data-demo-outline-screen] button`);
            await browser('press', 'End');
            await browser('wait','--fn',"(document.activeElement?.getAttribute('aria-label')||document.activeElement?.textContent.trim())==='Add Screen at end of Later Chapter142'");
            await browser('press', 'ArrowUp');
            await browser('wait', '--fn', "document.activeElement?.getAttribute('aria-label')==='Screen 2: Later Screen142 with a deliberately long title for narrow navigation'");
            await browser('press', 'Enter');
            if(await evaluate("!!document.querySelector('[role=dialog]')")) await closeDetails();
            await browser('wait', '--fn', "document.querySelector('#demo-selected-heading')?.textContent.includes('Later Screen142')");
            expect(await pin(s)).toEqual(before);
            await browser('click','.demo-screen-image .demo-guide-target');
            await click('Contents');
            const context=await evaluate(`(() => {const row=document.querySelector('${scope} [data-demo-outline-screen][data-current-screen="true"]');return {screen:row?.querySelector('button').getAttribute('aria-label'),screenActive:row?.querySelector('button').getAttribute('aria-current'),overlayActive:!!document.querySelector('.demo-screen-image .demo-guide-target[aria-pressed="true"]')}})()`);
            expect(context).toEqual({screen:'Screen 2: Later Screen142 with a deliberately long title for narrow navigation',screenActive:null,overlayActive:true});
            await Bun.write(`${evidence}/outline142-${width}-preview.json`, JSON.stringify(preview, null, 2));
            await browser('screenshot', `${evidence}/outline142-${width}.png`);
            await browser('press', 'Escape');
        }
        expect(await readFile(s.path)).toEqual(s.bytes);
    } catch (error) { await failure(); throw error; }
}, 45000);

nativeTest('Demo missing thumbnail retains healthy original and explicit keyboard Retry while real Member denial clears private context', async () => {
    for (const width of [1280, 390, 320]) {
        const s = await setup(`thumbnail-recovery142-${width}`), before = await pin(s), hidden = `${s.thumbnail}.owned142`;
        let missing = false;
        try {
            await rename(s.thumbnail, hidden); missing = true;
            const start = reads.length;
            await open(s, width);
            await browser('wait', '--fn', "document.querySelector('.demo-screen-image img')?.naturalWidth===80");
            await click('Contents');
            const scope = '[role=dialog]';
            const retry = 'Retry thumbnail for Captured Screen134';
            await browser('wait', '--fn', `Array.from(document.querySelectorAll('button')).some(button=>button.getAttribute('aria-label')==='${retry}'&&!button.disabled)`);
            await wait(() => reads.slice(start).some(read=>read.path.includes(`${s.asset}/thumbnail`) && read.status>=400), 'real missing thumbnail delivery');
            await wait(() => reads.slice(start).some(read=>read.path===`/api/contents/${s.id}` && read.status===200), 'permitted authority read');
            expect(await evaluate(`(() => {const row=document.querySelector('${scope} [data-demo-outline-screen]');return row.querySelector('button').contains(row.querySelector('.demo-outline-screen-error button'))})()`)).toBe(false);
            expect(await pin(s)).toEqual(before);
            await browser('screenshot', `${evidence}/thumbnail142-failed-${width}.png`);
            await rename(hidden, s.thumbnail); missing = false;
            await browser('focus', `${scope} [aria-label="${retry}"]`); await browser('press', 'Enter');
            await browser('wait', '--fn', `document.querySelector('${scope} [data-demo-outline-screen] img')?.naturalWidth===80`);
            expect(await evaluate("document.activeElement?.getAttribute('aria-label')")).toBe('Screen 1: Captured Screen134');
            await browser('screenshot', `${evidence}/thumbnail142-recovered-${width}.png`);
            expect(await pin(s)).toEqual(before);
            if (width < 700) await browser('press','Escape');
        } catch (error) { await failure(); throw error; }
        finally {
            if (missing) await rename(hidden, s.thumbnail);
            expect(await readFile(s.path)).toEqual(s.bytes);
            expect(await readFile(s.thumbnail)).toEqual(s.thumbnailBytes);
        }
    }
    // A separate real Project Member fixture tests server authority; the old
    // delayed-response test remains explicitly controlled transport acceptance.
    const s = await setup('thumbnail-member142'), member = await fixture.signup('thumbnail-member142-reader');
    await fixture.db `INSERT INTO organization_memberships(organization_id,user_id,role) VALUES(${s.org},${member.userId},'member')`;
    expect((await fixture.request(`/api/projects/${s.project}/members`,s.actor.client,{userId:member.userId})).status).toBe(200);
    const before = await pin(s), projectAudits = await fixture.db `SELECT * FROM audit_events WHERE target_id=${s.project} ORDER BY id`;
    const hidden = `${s.thumbnail}.member142`; let missing = false;
    try {
        await rename(s.thumbnail,hidden); missing = true;
        await open({...s,actor:member},390); await click('Contents');
        await browser('wait','--fn',"!!document.querySelector('[aria-label=\"Retry thumbnail for Captured Screen134\"]:not(:disabled)')");
        await rename(hidden,s.thumbnail); missing = false;
        const start = reads.length;
        expect((await fixture.request(`/api/projects/${s.project}/members/${member.userId}/remove`,s.actor.client,{})).status).toBe(200);
        let nativeRetry = false;
        if (await evaluate("!!document.querySelector('[aria-label=\"Retry thumbnail for Captured Screen134\"]:not(:disabled)')")) {
            try { await click('Retry thumbnail for Captured Screen134'); nativeRetry = true; }
            catch(error) { if (!await evaluate('window.media134Denied===true')) throw error; }
        }
        await browser('wait','--text','Project unavailable');
        const denied = await fetch(`${server.url.origin}/api/projects/${s.project}/media/${s.asset}/thumbnail`,{headers:{cookie:member.client.cookie}});
        expect(denied.status).toBe(404); await denied.arrayBuffer();
        expect((await fixture.request(`/api/contents/${s.id}`,member.client)).status).toBe(404);
        expect(await evaluate("!document.querySelector('.demo-draft-editor,[role=dialog],img,input,textarea,[contenteditable=true]')&&!['Controlled Demo134','Saved summary','Captured Screen134','Private captured image134'].some(value=>document.body.innerText.includes(value))")).toBe(true);
        console.info('Actual Member142 disposal',JSON.stringify({nativeRetry,reads:reads.slice(start)}));
        await browser('screenshot',`${evidence}/thumbnail142-member-cleared-390.png`);
        const after = await pin(s);
        // Real membership removal advances Project revision; no Content/media
        // write is attributable to thumbnail navigation or access disposal.
        expect(after.project.revision).toBe(before.project.revision+1);
        const {revision: oldRevision,updated_at: oldUpdated,...oldProject}=before.project;
        const {revision: newRevision,updated_at: newUpdated,...newProject}=after.project;
        expect(newProject).toEqual(oldProject);
        expect({...after,project:before.project}).toEqual(before);
        expect(await fixture.db `SELECT user_id FROM project_memberships WHERE project_id=${s.project} AND user_id=${member.userId}`).toHaveLength(0);
        const audited = await fixture.db `SELECT * FROM audit_events WHERE target_id=${s.project} ORDER BY id`;
        expect(audited.slice(0,-1)).toEqual(projectAudits);
        expect(audited.at(-1)).toMatchObject({operation:'project.member.removed',actor_id:s.actor.userId});
    } catch(error) { await failure(); throw error; }
    finally { if(missing)await rename(hidden,s.thumbnail); expect(await readFile(s.path)).toEqual(s.bytes); expect(await readFile(s.thumbnail)).toEqual(s.thumbnailBytes); }
}, 90000);

async function boundaryEntry(name:string,width:number) {
    await click('Contents');
    const scope='[role=dialog]';
    // End mounts every final virtual row without changing selected Screen.
    await browser('focus',`${scope} [role=list]`);await browser('press','End');
    await browser('screenshot',`${evidence}/boundaries143-rail-${width}-${name.includes('Demo')?'final':name.includes('Empty')?'empty':'chapter'}.png`);
    await browser('snapshot','-i');await browser('find','role','button','click','--name',name,'--exact');
    await browser('wait','--fn',"document.querySelectorAll('[role=dialog]').length===1&&document.querySelector('[role=dialog]')?.textContent.includes('Choose what to add')");
}
async function cancelBoundary(width:number) {
    const line=(await browser('snapshot','-i')).split('\n').find(line=>line.includes('button \"Cancel\"')),ref=line?.match(/ref=(\w+)/)?.[1];
    if(!ref)throw Error('Native type Cancel absent');await browser('focus',`@${ref}`);await browser('press','Enter');
    const expected='Contents';
    await browser('wait','--fn',`!document.querySelector('[role=dialog]')&&(document.activeElement?.getAttribute('aria-label')||document.activeElement?.textContent.trim())===${JSON.stringify(expected)}`);
    const focus=await evaluate('({name:document.activeElement.getAttribute("aria-label"),text:document.activeElement.textContent.trim(),rect:document.activeElement.getBoundingClientRect().toJSON(),height:innerHeight})');
    expect(focus.rect.top>=0&&focus.rect.bottom<=focus.height&&focus.rect.width>0).toBe(true);
}
nativeTest('Demo explicit Chapter and final Screen insertion boundaries retain literal reviewed gaps independently of selected Screen', async () => {
    const s=await setup('demo-boundaries143',true), before=await pin(s);
    try {
        for(const width of [1280,390,320]) {
            await open(s,width);
            await browser('wait','--fn',"document.querySelector('.demo-screen-image img')?.naturalWidth===80");
            for(const name of ['Add Screen at end of Later Chapter142','Add Screen at Demo end']) {
                await boundaryEntry(name,width);
                expect(await evaluate("document.querySelector('.demo-screen-type-body').scrollHeight<=document.querySelector('.demo-screen-type-body').clientHeight")).toBe(true);
                await browser('screenshot',`${evidence}/boundaries143-type-${width}-${name.includes('Demo')?'final':'chapter'}.png`);
                await click('Finish card Close your Demo with a message and a Finish button.');
                expect(await evaluate("document.querySelector('[role=dialog] .demo-card-position > span').textContent")).toBe('Later Chapter142 · After “Later Screen142 with a deliberately long title for narrow navigation”');
                expect(await pin(s)).toEqual(before);
                await browser('screenshot',`${evidence}/boundaries143-gap-${width}-${name.includes('Demo')?'final':'chapter'}.png`);
                await click('Cancel');
                await browser('wait','--fn',"!document.querySelector('[role=dialog]')");
                expect(await pin(s)).toEqual(before);
            }
            await boundaryEntry('Add Screen at end of Later Chapter142',width);await cancelBoundary(width);
        }
        const empty=await setup('demo-empty-boundary143',true,true), emptyPin=await pin(empty);
        await open(empty,320);await boundaryEntry('Add Screen at end of Empty Chapter143',320);await click('Finish card Close your Demo with a message and a Finish button.');
        expect(await evaluate("document.querySelector('[role=dialog] .demo-card-position > span').textContent")).toBe('Empty Chapter143 · First Screen in this Chapter');
        await browser('screenshot',`${evidence}/boundaries143-empty-320.png`);await click('Cancel');
        expect(await pin(empty)).toEqual(emptyPin);
        expect(await readFile(s.path)).toEqual(s.bytes);expect(await readFile(s.thumbnail)).toEqual(s.thumbnailBytes);
    } catch(error) {await failure();throw error;}
},60000);

function boundaryPeer(client:{cookie:string},id:string) {
    const Socket=WebSocket as unknown as new(url:string,options:{headers:Record<string,string>})=>WebSocket;
    class AuthSocket extends Socket {constructor(url:string){super(url,{headers:{cookie:client.cookie,origin:server.url.origin}});}}
    const websocket=new HocuspocusProviderWebsocket({url:`${server.url.origin.replace('http:','ws:')}/api/collaboration/${id}/1`,WebSocketPolyfill:AuthSocket,maxAttempts:1});
    const doc=new Y.Doc(),provider=new HocuspocusProvider({websocketProvider:websocket,name:`draft:${id}:1`,document:doc,token:'',flushDelay:false});provider.attach();
    return {doc,async ready(){await wait(()=>provider.isSynced&&!provider.hasUnsyncedChanges,'peer real room sync');},close(){provider.destroy();websocket.destroy();doc.destroy();}};
}
async function boundaryFill(label:string,value:string) {
    await browser('snapshot','-i');await browser('find','label',label,'fill',value);
}
async function boundarySaved(s:Awaited<ReturnType<typeof setup>>,revision:number) {
    await browser('wait','--text','All changes saved');
    const until=Date.now()+7000;
    while(Date.now()<until){if((await pin(s)).draft.revision===revision)return;await Bun.sleep(10);}
    throw Error('Expected atomic boundary revision did not settle');
}
nativeTest('Demo ordered screenshot selection saves only explicitly reviewed screens with individual descriptions', async () => {
    const s = await setup('demo-multi-screen', true);
    const before = await pin(s);
    try {
        await open(s, 320);
        await boundaryEntry('Add Screen at Demo end', 320);
        screenResponse = interruptFirstScreenSave(s.id);
        const second = await reviewOrderedScreens({
            browser, click, evaluate, evidence, origin:server.url.origin, cookie:s.actor.client.cookie, project:s.project, first:s.asset,
            onFirstSaved: async () => { expect((await pin(s)).draft.revision).toBe(before.draft.revision + 1); },
        });
        await boundarySaved(s,before.draft.revision+2);
        const final = decodeDraft(new Uint8Array((await pin(s)).draft.encoded_state));
        if (final.kind !== 'demo') throw Error('Expected Demo');
        expect(final.chapters.at(-1)!.screens.slice(-2)).toMatchObject([
            {assetId:s.asset,altText:'Describe first image'}, {assetId:second,altText:'Describe second image'},
        ]);
    } catch (error) { await failure(); throw error; } finally { screenResponse = undefined; }
}, 60000);
nativeTest('Demo explicit end insertion retains stale peer review then creates once with author Undo and conserved media',async()=>{
    const s=await setup('demo-boundary-write143',true), member=await fixture.signup('demo-boundary-peer143');
    await fixture.db `INSERT INTO organization_memberships(organization_id,user_id,role) VALUES(${s.org},${member.userId},'member')`;
    expect((await fixture.request(`/api/projects/${s.project}/members`,s.actor.client,{userId:member.userId})).status).toBe(200);
    const peer=boundaryPeer(member.client,s.id);
    try {
        await peer.ready();const before=await pin(s), baseline=decodeDraft(new Uint8Array(before.draft.encoded_state));
        if(baseline.kind!=='demo')throw Error('Expected Demo');
        await open(s,320);await boundaryEntry('Add Screen at Demo end',320);await click('Finish card Close your Demo with a message and a Finish button.');
        await boundaryFill('Card title (required)','Boundary Finish143');await boundaryFill('Button label (required)','Finish143');await click('Button settings');await boundaryFill('Screen reader label','Finish this explicit boundary143');
        await browser('snapshot','-i');await browser('find','role','group','click','--name','Edit Finish card body','--exact');await browser('find','role','textbox','fill','--name','Finish card body','Literal boundary prose143');
        await click('Review Finish card');await browser('wait','--fn',"!!Array.from(document.querySelectorAll('button')).find(button=>(button.getAttribute('aria-label')||button.textContent.trim())==='Add Finish card'&&!button.disabled)");
        const chapter=baseline.chapters[1]!;
        const peerResponse=await fetch(`${server.url.origin}/api/contents/${s.id}/demo-screen-operations/${crypto.randomUUID()}`,{method:'POST',headers:{cookie:member.client.cookie,origin:server.url.origin,'content-type':'application/json'},body:JSON.stringify({
            generation:1,action:'create',screenId:null,
            screen:{cardKind:'finish',title:'Peer final neighbor143',body:{type:'doc',content:[{type:'markdown',text:'Real peer insertion143'}]},action:{title:'Peer Finish',accessibleText:'Peer explicit Finish143',style:'primary',destination:{type:'finish'}}},
            placement:{chapterId:chapter.id,previousScreenId:chapter.screens.at(-1)!.id,nextScreenId:null},expectedRevision:before.draft.revision,sourceOperationId:null,expectedOperationId:null
        })});
        const added={status:peerResponse.status,data:await peerResponse.json()};
        if(added.status!==200)console.info('Actual peer insertion response',JSON.stringify(added));
        expect(added.status).toBe(200);
        await boundarySaved(s,before.draft.revision+1);
        await browser('wait','--text','The Demo changed. Your text is here.');
        expect(await evaluate("Array.from(document.querySelectorAll('button')).find(button=>(button.getAttribute('aria-label')||button.textContent.trim())==='Add Finish card').disabled")).toBe(true);
        expect(await evaluate("document.querySelector('#demo-card-title')?.value")).toBe('Boundary Finish143');
        const peerPin=await pin(s);
        expect(peerPin.history.length).toBe(before.history.length+1);expect(peerPin.audit.length).toBe(before.audit.length+1);
        expect(peerPin.audit.at(-1).actor_id).toBe(member.userId);
        await click('Review current position');await browser('wait','--fn',"!!Array.from(document.querySelectorAll('button')).find(button=>(button.getAttribute('aria-label')||button.textContent.trim())==='Add Finish card'&&!button.disabled)");
        expect(await evaluate("document.querySelector('[role=dialog] .demo-card-position > span').textContent")).toContain('Before “Peer final neighbor143”');
        await browser('screenshot',`${evidence}/boundaries143-fresh-review-320.png`);
        await click('Add Finish card');await boundarySaved(s,peerPin.draft.revision+1);
        const created=await pin(s), projection=decodeDraft(new Uint8Array(created.draft.encoded_state));
        if(projection.kind!=='demo')throw Error('Expected Demo');
        expect(projection.chapters[0]).toEqual(baseline.chapters[0]);
        const peerProjection=decodeDraft(new Uint8Array(peerPin.draft.encoded_state));if(peerProjection.kind!=='demo')throw Error('Expected peer Demo');
        expect(projection.chapters[1]!.screens.filter(screen=>screen.title!=='Boundary Finish143')).toEqual(peerProjection.chapters[1]!.screens);
        expect(projection.chapters[1]!.screens.at(-2)).toMatchObject({cardKind:'finish',title:'Boundary Finish143'});
        expect(projection.chapters[1]!.screens.at(-1)).toEqual(peerProjection.chapters[1]!.screens.at(-1));
        expect(created.history.length).toBe(peerPin.history.length+1);expect(created.audit.length).toBe(peerPin.audit.length+1);
        expect(created.audit.at(-1).actor_id).toBe(s.actor.userId);
        await closeDetails();await click('Undo');await boundarySaved(s,created.draft.revision+1);
        const undone=await pin(s);expect(decodeDraft(new Uint8Array(undone.draft.encoded_state))).toEqual(decodeDraft(new Uint8Array(peerPin.draft.encoded_state)));
        expect(undone.history.length).toBe(created.history.length+1);expect(undone.audit.length).toBe(created.audit.length+1);
        expect(undone.content.revision).toBe(before.content.revision+3);
        expect(undone.project.revision).toBe(before.project.revision+3);
        expect(undone.history.slice(0,before.history.length)).toEqual(before.history);
        expect(undone.audit.slice(0,before.audit.length)).toEqual(before.audit);
        expect(undone.audit.at(-1).actor_id).toBe(s.actor.userId);
        for(const state of [peerPin,created,undone]) {
            expect(state.media).toEqual(before.media);expect(state.publications).toEqual(before.publications);expect(state.links).toEqual(before.links);expect(state.visits).toEqual(before.visits);expect(state.events).toEqual(before.events);
            expect(state.references.filter((reference:{reference_id:string})=>before.references.some((prior:{reference_id:string})=>prior.reference_id===reference.reference_id))).toEqual(before.references);
            const newHistory:string[]=state.history.slice(before.history.length).map((history:{id:string})=>history.id);
            const expectedRefs=newHistory.map(id=>({asset_id:s.asset,project_id:s.project,reference_id:id,reference_kind:'history'})).sort((a,b)=>a.reference_id.localeCompare(b.reference_id));
            expect(state.references.filter((reference:{reference_id:string})=>!before.references.some((prior:{reference_id:string})=>prior.reference_id===reference.reference_id))).toEqual(expectedRefs);
        }
        expect(await readFile(s.path)).toEqual(s.bytes);expect(await readFile(s.thumbnail)).toEqual(s.thumbnailBytes);
    }catch(error){await failure();throw error;}finally{peer.close();}
},60000);

nativeTest('Demo contextual editing tools group preserves selected and placement context without saved writes',async()=>{
    const s=await setup('demo-tools145'),before=await pin(s);
    try {
        for(const width of [1280,390,320]) {
            await open(s,width);await browser('wait','--fn',"document.querySelector('.demo-screen-image img')?.naturalWidth===80");
            expect(await evaluate("!!document.querySelector('.demo-editor-tools[role=group][aria-label=\"Demo editing tools\"]')")).toBe(true);
            await evaluate("window.image145=document.querySelector('.demo-screen-image img');true");
            const tools=await evaluate("Array.from(document.querySelectorAll('.demo-editor-tools button')).map(button=>({name:button.getAttribute('aria-label')||button.textContent.trim(),rect:button.getBoundingClientRect().toJSON()}))");
            for(const name of ['Add Screen','Add Guide','Add Highlight','Add Text note','Add CTA']) {
                const tool=tools.find((tool:{name:string})=>tool.name===name);expect(tool).toBeDefined();
                expect(tool.rect.height>=44&&tool.rect.left>=0&&tool.rect.right<=width).toBe(true);
            }
            expect(await evaluate('document.documentElement.scrollWidth<=innerWidth')).toBe(true);
            await browser('snapshot','-i');await browser('find','role','combobox','click','--name','Stage zoom','--exact');
            await browser('wait','[role=option]');await browser('snapshot','-i');await browser('find','role','option','click','--name','100%','--exact');
            await browser('wait','--fn',"document.querySelector('.demo-screen-image figcaption')?.textContent.includes('100%')||Array.from(document.querySelectorAll('figcaption')).some(caption=>caption.textContent.includes('100%'))");
            await selectContext('Guide: Captured Screen134',width);
            expect(await evaluate("document.querySelector('.demo-tool-actions > .sr-only').textContent")).toBe('Selected Guide: Captured Screen134');
            expect(await evaluate("document.querySelector('.demo-screen-image img')===window.image145")).toBe(true);
            await browser('screenshot',`${evidence}/tools145-selected-${width}.png`);
            // Every picker is local, toggleable and replaceable before placement.
            for(const tool of insertTools) {
                await click(tool.name);
                await browser('wait','--fn',`document.querySelector('.demo-editor-tools button[aria-label=${JSON.stringify(tool.name)}]')?.getAttribute('aria-pressed')==='true'`);
                expect(await evaluate("document.querySelector('[role=dialog]')===null&&document.querySelector('[aria-label=\"Proposed Guide point\"]')===null&&document.querySelector('[aria-label^=\"Move proposed \"]')===null")).toBe(true);
                await click(tool.name);
                await browser('wait','--fn',"document.querySelectorAll('.demo-editor-tools button[aria-pressed=true]').length===0");
                expect(await evaluate("document.querySelector('[role=dialog]')===null")).toBe(true);
                expect(await pin(s)).toEqual(before);
            }
            for(const tool of insertTools) {
                await click(tool.name);
                await browser('wait','--fn',`document.activeElement?.getAttribute('aria-label')===${JSON.stringify(tool.capture)}`);
                expect(await evaluate("Array.from(document.querySelectorAll('.demo-editor-tools button[aria-pressed=true]')).map(button=>button.ariaLabel)")).toEqual([tool.name]);
                expect(await evaluate("document.querySelector('[role=dialog]')===null&&document.querySelector('[aria-label=\"Proposed Guide point\"]')===null&&document.querySelector('[aria-label^=\"Move proposed \"]')===null")).toBe(true);
            }
            await click('Add CTA');
            await browser('wait','--fn',"document.querySelectorAll('.demo-editor-tools button[aria-pressed=true]').length===0");
            expect(await pin(s)).toEqual(before);
            for(const tool of insertTools) {
                if (tool.kind !== 'Guide') await checkKeyboardPlacement(tool, browser);
                for(const cancel of ['button','escape']) {
                    await click(tool.name);
                    await browser('wait','--fn',`document.querySelector('.demo-tool-actions > .sr-only')?.textContent==='Placing ${tool.kind}'`);
                    expect(await evaluate("Array.from(document.querySelectorAll('.demo-editor-tools button[aria-pressed=true]')).map(button=>button.getAttribute('aria-label')||button.textContent.trim())")).toEqual([tool.name]);
                    expect(await evaluate("document.querySelector('.demo-screen-image img')===window.image145")).toBe(true);
                    expect(await evaluate("Array.from(document.querySelectorAll('figcaption')).some(caption=>caption.textContent.includes('100%'))")).toBe(true);
                    expect(await evaluate("document.querySelector('[role=dialog]')===null&&document.querySelector('[aria-label=\"Proposed Guide point\"]')===null&&document.querySelector('[aria-label^=\"Move proposed \"]')===null")).toBe(true);
                    await browser('wait','--fn',`document.querySelector('[aria-label=${JSON.stringify(tool.capture)}]')!==null`);
                    await browser('scrollintoview','.demo-screen-image');
                    const pick=await evaluate("document.querySelector('.demo-screen-image').getBoundingClientRect().toJSON()");
                    await browser('mouse','move',String(Math.round(pick.left+pick.width*.2)),String(Math.round(pick.top+pick.height*.2)));
                    await browser('mouse','down');
                    if(tool.kind!=='Guide') await browser('mouse','move',String(Math.round(pick.left+pick.width*.55)),String(Math.round(pick.top+pick.height*.45)));
                    await browser('mouse','up');
                    await browser('wait','--fn',`document.activeElement?.id===${JSON.stringify(tool.input)}&&document.activeElement.closest('[role=dialog]')!==null`);
                    expect(await evaluate("document.querySelectorAll('[role=dialog]').length")).toBe(1);
                    const panel = tool.kind === 'Guide' ? 'demo-guide-composer' : 'demo-overlay-composer';
                    expect(await evaluate(`document.querySelector('[role=dialog]').classList.contains('${panel}')`)).toBe(true);
                    await browser('wait','--fn',"!!document.querySelector('[role=dialog] button[aria-label=Cancel]:not(:disabled)')");
                    await browser('screenshot',`${evidence}/tools145-${tool.kind.replace(' ','-')}-${width}-${cancel}.png`);
                    if (width === 320 && cancel === 'escape') await checkComposerDismissal(tool, browser, click);
                    else if(cancel==='button')await click('Cancel');
                    else {await browser('snapshot','-i');await browser('focus',`#${tool.input}`);await browser('press','Escape');}
                    await browser('wait','--fn',`(document.activeElement?.getAttribute('aria-label')||document.activeElement?.textContent.trim())===${JSON.stringify(tool.name)}`);
                    expect(await evaluate("document.querySelectorAll('.demo-editor-tools button[aria-pressed=true]').length")).toBe(0);
                    const rect=await evaluate('document.activeElement.getBoundingClientRect().toJSON()');
                    expect(rect.top>=0&&rect.bottom<=(width===1280?800:844)).toBe(true);
                    expect(await pin(s)).toEqual(before);
                }
            }
            await click('Add Screen');await browser('wait','--fn',"document.querySelector('[role=dialog]')?.textContent.includes('Choose what to add')");
            await click('Finish card Close your Demo with a message and a Finish button.');
            expect(await evaluate("document.querySelector('[role=dialog] .demo-card-position > span').textContent")).toBe('Workflow · After “Captured Screen134”');
            await click('Cancel');await browser('wait','--fn',"!document.querySelector('[role=dialog]')&&(document.activeElement?.getAttribute('aria-label')||document.activeElement?.textContent.trim())==='Add Screen'");
            expect(await pin(s)).toEqual(before);
            await browser('screenshot',`${evidence}/tools145-${width}.png`);
        }
        const empty=await setup('demo-tools-empty145',true,true),emptyPin=await pin(empty);
        await open(empty,320);await click('Contents');
        await browser('focus','[role=dialog] [role=list]');await browser('press','End');
        await browser('wait','--fn',"(document.activeElement?.getAttribute('aria-label')||document.activeElement?.textContent.trim())==='Add Screen at end of Empty Chapter143'");await browser('press','ArrowUp');
        await browser('wait','--fn',"document.activeElement?.textContent.trim()==='Chapter: Empty Chapter143'");
        await browser('press','Enter');await closeDetails();
        expect(await evaluate("Array.from(document.querySelectorAll('.demo-editor-tools button')).map(button=>button.getAttribute('aria-label')||button.textContent.trim()).filter(name=>['Add Guide','Add Highlight','Add Text note','Add CTA'].includes(name))")).toEqual([]);
        expect(await evaluate("Array.from(document.querySelectorAll('.demo-editor-tools button')).some(button=>(button.ariaLabel||button.textContent.trim())==='Add Screen')")).toBe(true);
        expect(await pin(empty)).toEqual(emptyPin);await browser('screenshot',`${evidence}/tools145-empty-320.png`);
        expect(await readFile(s.path)).toEqual(s.bytes);expect(await readFile(s.thumbnail)).toEqual(s.thumbnailBytes);
    }catch(error){await failure();throw error;}
},90000);

async function stageRectangleTarget(name: string, action: 'click' | 'focus' | 'dblclick') {
    const snapshot = await browser('snapshot', '-i', '-s', '.demo-screen-image');
    if(action==='dblclick'&&name.startsWith('Select Text note: ')){
        await browser('dblclick',`.demo-screen-image [aria-label=${JSON.stringify('Text note body: '+name.slice('Select Text note: '.length))}]`);return;
    }
    const ref = snapshot.split('\n').find(line => line.includes(`button "${name}"`))?.match(/\bref=(\w+)/)?.[1];
    if (!ref) throw Error(`Saved stage target unavailable: ${name}`);
    await browser(action, '@' + ref);
}
async function positionHandle(kind: string) {
    const name = `Move proposed ${kind} rectangle`;
    await browser('wait', '--fn', `!!document.querySelector('[aria-label="${name}"]')`);
    const snapshot = await browser('snapshot', '-i', '-s', '.demo-screen-image');
    const ref = snapshot.split('\n').find(line => line.includes(`button "${name}"`))?.match(/\bref=(\w+)/)?.[1];
    if (!ref) throw Error(`Position handle unavailable: ${name}`);
    await browser('focus', '@' + ref);
}
async function rectanglePointerHandles(kind: string, width: number) {
    // Native Tab exposes the lower resize handle; Shift+Tab returns to move.
    // Both centers must be in the viewport before classifying overlap.
    await browser('press','Tab'); await browser('press','Shift+Tab');
    const handles = await evaluate(`Array.from(document.querySelectorAll('.demo-cta-placement-handle')).map(button=>{const r=button.getBoundingClientRect(),hit=document.elementFromPoint(r.left+r.width/2,r.top+r.height/2);return {name:button.getAttribute('aria-label'),rect:{top:r.top,bottom:r.bottom,left:r.left,right:r.right},visible:r.top>=0&&r.bottom<=innerHeight,hit:hit?.outerHTML,reachable:hit?.closest('button')===button}})`);
    await Bun.write(`${evidence}/position147-handles-${kind.replace(' ','-')}-${width}.json`,JSON.stringify(handles,null,2));
    expect(handles.length).toBe(2);
    expect(handles.map((handle:{visible:boolean})=>handle.visible)).toEqual([true,true]);
    expect(handles.map((handle:{reachable:boolean})=>handle.reachable)).toEqual([true,true]);
    const snapshot = await browser('snapshot','-i','-s','.demo-screen-image');
    const name = `Resize proposed ${kind} rectangle from bottom right`;
    const ref = snapshot.split('\n').find(line=>line.includes(`button "${name}"`))?.match(/\bref=(\w+)/)?.[1];
    if (!ref) throw Error('Actual resize handle is unavailable');
    await browser('click','@'+ref);
    expect(await evaluate("document.activeElement?.getAttribute('aria-label')")).toBe(name);
}
async function positionReturnFocus(name: string, tag='BUTTON') {
    await browser('wait', '--fn', `(document.activeElement?.getAttribute('aria-label')||document.activeElement?.textContent.trim())===${JSON.stringify(name)}`);
    const focus = await evaluate(`(()=>{const button=document.activeElement,r=button.getBoundingClientRect(),header=document.querySelector('[aria-label="Demo editor header"]')?.getBoundingClientRect();return {name:button.getAttribute('aria-label')||button.textContent.trim(),tag:button.tagName,disabled:button.disabled,rect:{top:r.top,bottom:r.bottom,left:r.left,right:r.right,width:r.width},width:innerWidth,height:innerHeight,headerBottom:header?.bottom||0}})()`);
    await Bun.write(`${evidence}/position147-return-${name.replace(/[^a-z0-9]/gi,'-')}-${focus.width}.json`, JSON.stringify(focus,null,2));
    expect(focus.tag===tag&&!focus.disabled&&focus.rect.width>0&&focus.rect.top>=Math.max(0,focus.width>=1050?focus.headerBottom:0)&&focus.rect.bottom<=focus.height).toBe(true);
}
nativeTest('selected rectangular Overlay position editing is reachable directly from the screenshot stage', async () => {
    const s = await setup('stage-position147', false, false, true), before = await pin(s);
    try {
        for (const width of [1280, 390, 320]) {
            await open(s, width);
            await browser('wait', '--fn', "document.querySelector('.demo-screen-image img')?.naturalWidth===80");
            for (const [kind, name] of [
                ['CTA', 'Position CTA147'], ['Highlight', 'Select Highlight: Position Highlight147'],
                ['Text note', 'Select Text note: Position Note147']
            ]) {
                await stageRectangleTarget(name!, 'click');
                expect(await evaluate("document.activeElement?.getAttribute('aria-pressed')")).toBe('true');
                expect(await evaluate("Array.from(document.querySelectorAll('[role=dialog]')).filter(element=>element.getBoundingClientRect().width>0).length")).toBe(0);
                const settings = `${kind} settings`;
                expect(await evaluate(`!!Array.from(document.querySelectorAll('.demo-editor-tools button')).find(button=>(button.getAttribute('aria-label')||button.textContent.trim())==='${settings}'&&!button.disabled)`)).toBe(true);
                await positionHandle(kind!);await rectanglePointerHandles(kind!,width);
                await browser('press','Escape');
                expect(await pin(s)).toEqual(before);
                // Both native settings entries preserve the saved rectangle.
                for(const entry of ['keyboard','pointer']){
                    await stageRectangleTarget(name!,entry==='keyboard'?'focus':'dblclick');
                    if(entry==='keyboard')await browser('press','F2');
                    await browser('wait','[role=dialog]');
                    // Current settings edit content; stage handles own geometry.
                    // F2 and double-click must reach the same named owner without writes.
                    expect(await evaluate("document.querySelector('[role=dialog] h2')?.textContent")).toBe(`${kind} settings`);
                    expect(await evaluate("document.querySelector('[role=dialog] input')?.value")).toBe(name!.replace(/^Select (Highlight|Text note): /,''));
                    expect(await pin(s)).toEqual(before);
                    if (entry === 'keyboard' && kind !== 'Text note') await checkSettingsDismissal(kind!, width, browser);
                    else await closeDetails();
                    const bodyInvoker=entry==='pointer'&&kind==='Text note';
                    await positionReturnFocus(bodyInvoker?'Text note body: '+name!.slice('Select Text note: '.length):name!,bodyInvoker?'DIV':'BUTTON');
                    expect(await pin(s)).toEqual(before);
                }

            }
        }
        // One real position Save plus actor Undo exercises persistence; the
        // remaining kinds above deliberately establish navigation/conservation.
        await stageRectangleTarget('Select Text note: Position Note147', 'focus');
        await positionHandle('Text note');
        await browser('press', 'ArrowRight');await boundarySaved(s, before.draft.revision + 1);
        const saved = await pin(s), baseline = decodeDraft(new Uint8Array(before.draft.encoded_state));
        const projected = decodeDraft(new Uint8Array(saved.draft.encoded_state));
        if (baseline.kind !== 'demo' || projected.kind !== 'demo') throw Error('Expected saved Demo projections');
        const priorNote = baseline.chapters[0]!.screens[0]!.overlays.find(overlay=>overlay.type==='text')!;
        const nextNote = projected.chapters[0]!.screens[0]!.overlays.find(overlay=>overlay.id===priorNote.id)!;
        if (priorNote.type !== 'text') throw Error('Expected saved Text note');
        expect(nextNote).toEqual({...priorNote, rect:{...priorNote.rect, x:.61}});
        expect(projected.chapters[0]!.screens[0]!.overlays.filter(overlay=>overlay.id!==priorNote.id)).toEqual(baseline.chapters[0]!.screens[0]!.overlays.filter(overlay=>overlay.id!==priorNote.id));
        expect(await evaluate("!!document.querySelector('[role=dialog]')")).toBe(false);
        const nudgeFocus=await evaluate("(()=>{const node=document.activeElement,r=node.getBoundingClientRect();return {label:node.getAttribute('aria-label'),tag:node.tagName,visible:r.width>0&&r.top>=0&&r.bottom<=innerHeight}})()");
        await Bun.write(`${evidence}/position147-after-nudge-focus.json`,JSON.stringify(nudgeFocus,null,2));
        await click('Undo'); await boundarySaved(s, saved.draft.revision + 1);
        const undone = await pin(s);
        expect(decodeDraft(new Uint8Array(undone.draft.encoded_state))).toEqual(baseline);
        for (const [state, writes] of [[saved, 1], [undone, 2]] as const) {
            expect(state.content.revision).toBe(before.content.revision + writes);
            expect(state.project.revision).toBe(before.project.revision + writes);
            expect(state.history.length).toBe(before.history.length + writes);
            expect(state.audit.length).toBe(before.audit.length + writes);
            expect(state.history.slice(0,before.history.length)).toEqual(before.history);
            expect(state.audit.slice(0,before.audit.length)).toEqual(before.audit);
            expect(state.audit.slice(before.audit.length).map((row:{actor_id:string})=>row.actor_id)).toEqual(Array(writes).fill(s.actor.userId));
            for (const key of ['media','publications','links','visits','events'] as const) expect(state[key]).toEqual(before[key]);
            expect(state.references.filter((row:{reference_id:string})=>before.references.some((prior:{reference_id:string})=>prior.reference_id===row.reference_id))).toEqual(before.references);
            const historyIds:string[] = state.history.slice(before.history.length).map((row:{id:string})=>row.id);
            expect(state.references.filter((row:{reference_id:string})=>!before.references.some((prior:{reference_id:string})=>prior.reference_id===row.reference_id)))
                .toEqual(historyIds.map(id=>({asset_id:s.asset,project_id:s.project,reference_id:id,reference_kind:'history'})).sort((a,b)=>a.reference_id.localeCompare(b.reference_id)));
        }
        expect(await readFile(s.path)).toEqual(s.bytes); expect(await readFile(s.thumbnail)).toEqual(s.thumbnailBytes);
        // Keep the actual lost-focus regression after semantic Save/Undo proofs.
        expect(nudgeFocus).toEqual({label:'Move proposed Text note rectangle',tag:'BUTTON',visible:true});
    } catch (error) { await failure(); throw error; }
}, 180000);

nativeTest('Demo redaction reviews a private copy, changes only one screen and supports Undo', async () => {
    const s = await setup('demo-redaction', true), before = await pin(s);
    const readDemo = (row: typeof before) => {
        const draft = decodeDraft(new Uint8Array(row.draft.encoded_state));
        if (draft.kind !== 'demo') throw Error('Expected a Demo');
        return draft;
    };
    try {
        await open(s, 1280);
        await click('Redact screenshot');
        await cancelStageReview('Redact screenshot', 'Redact screenshot');
        expect(await pin(s)).toEqual(before);
        await browser('set', 'viewport', '320', '800');
        await stageMenu('Screen actions');
        await browser('find', 'role', 'menuitem', 'click', '--name', 'Redact screenshot', '--exact');
        await click('Add area'); await browser('press', 'Escape'); await click('Keep editing');
        await click('Save redacted copy');
        await browser('wait', '#demo-replacement-alt:not(:disabled)');
        expect(await evaluate("document.querySelector('#demo-replacement-alt').value")).toBe('');
        expect(await evaluate("document.querySelector('.demo-replacement-body').scrollWidth <= innerWidth")).toBe(true);
        const review = await pin(s);
        expect(review.draft.revision).toBe(before.draft.revision);
        expect(review.media).toHaveLength(2);
        const copy = review.media.find((row: {source_asset_id: string}) => row.source_asset_id === s.asset);
        const pixel = await sharp(join(root, copy.original_key)).extract({left:40, top:24, width:1, height:1}).ensureAlpha().raw().toBuffer();
        expect([...pixel]).toEqual([0, 0, 0, 255]);
        await browser('fill', '#demo-replacement-alt', 'Transfer with contact hidden');
        await browser('press', 'Escape'); await click('Keep editing');
        expect(await evaluate("document.querySelector('#demo-replacement-alt').value")).toBe('Transfer with contact hidden');
        await click('Apply redaction'); await boundarySaved(s, before.draft.revision + 1);
        const expected = readDemo(before);
        Object.assign(expected.chapters[0]!.screens[0]!, {assetId: copy.id, altText: 'Transfer with contact hidden'});
        expect(readDemo(await pin(s))).toEqual(expected);
        expect(await readFile(s.path)).toEqual(s.bytes);
        await click('Undo'); await boundarySaved(s, before.draft.revision + 2);
        expect(readDemo(await pin(s))).toEqual(readDemo(before));
    } catch (error) { await failure(); throw error; }
}, 60000);
