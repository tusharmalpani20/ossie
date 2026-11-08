import { afterAll, beforeAll, expect, test } from 'bun:test';
import { mkdtemp, mkdir, rm } from 'node:fs/promises';
import { resolve } from 'node:path';
import * as Y from 'yjs';
import { buildBlankDraft, createId, decodeDraft, initialDemoCard, createDemoCardNative, type DemoDraft, type DemoGuideDestination } from '@ossie/shared';
import { createHttpFixture } from './http-test-fixture';
import { createContent } from './content-store';
import { createApi } from './api';
import { createCollaboration } from './collaboration';
import { portalShellHeaders } from './portal-shell-headers';
import { runFreshSourceProcess } from './fresh-source-process';
const enabled = Bun.env.OSSIE_BROWSER_ACCEPTANCE === '1', native = enabled ? test : test.skip;
const sessions = { owner: `ossie-demo-connect-${crypto.randomUUID().slice(0, 8)}` };
const active = 'owner';
let root: string, fixture: ReturnType<typeof createHttpFixture>, service: Awaited<ReturnType<typeof createCollaboration>>, server: ReturnType<typeof Bun.serve>, owner: any, project: any, evidence: string;
const contents: any[] = [], started = new Set<string>();
let mode: 'ready' | 'held' | 'failed' = 'ready', ignoreMessages = false, upgrades = 0;
const held: Array<() => void> = [], sockets = new Set<any>();
async function browser(...args: string[]) { started.add(sessions[active]); const r = await runFreshSourceProcess({ command: ['agent-browser', '--session', sessions[active], ...args], cwd: resolve('.'), env: { PATH: Bun.env.PATH ?? '' }, deadlineMs: 30000, maxBytes: 1024 * 1024 }); if (r.exit)
    throw Error(args.join(' ') + ' ' + (r.stderr || r.stdout)); return r.stdout.trim(); }
async function ev(code: string) { return JSON.parse(await browser('eval', '-b', Buffer.from(code).toString('base64'))); }
async function activate(name: string) { const snapshot = await browser('snapshot', '-i'), ref = snapshot.split('\n').find(line => line.includes(`button "${name}`) && !line.includes('[disabled'))?.match(/ref=(\w+)/)?.[1]; expect(ref).toBeDefined(); await browser('focus', '@' + ref); await browser('press', 'Enter'); }
beforeAll(async () => {
    if (!enabled)
        return;
    root = await mkdtemp('/tmp/ossie-demo-connect-');
    evidence = await mkdtemp('/tmp/ossie-demo-connect-evidence-');
    await mkdir(root + '/media', { mode: 0o700 });
    fixture = createHttpFixture({ storageRoot: root + '/media' }, { schemaPrefix: 'ossie_demo_connect' });
    await fixture.setup();
    owner = await fixture.signup('demo-empty-owner');
    const org = await fixture.organization(owner.client, 'demo-empty-org');
    project = (await fixture.request(`/api/organizations/${org}/projects`, owner.client, { name: 'Publication blockers fixture', slug: 'publication-blockers' })).data.project;
    const auth = (await fixture.db `SELECT s.id::text,user_id::text,u.name,u.email,active_organization_id::text FROM sessions s JOIN users u ON u.id=s.user_id WHERE user_id=${owner.userId}`)[0];
    for (const kind of ['reachable']) {
        const seed = buildBlankDraft('demo', `Review ${kind}`, 'Private source retained'), doc = new Y.Doc();
        Y.applyUpdate(doc, seed.state);
        const r = doc.getMap('draft'), chapter = [...(r.get('chapters') as Y.Map<Y.Map<unknown>>).values()][0]!, startId = createId();
        function card(id: string, title: string, destination: DemoGuideDestination, finish = false) { const value = initialDemoCard(id, createId(), { cardKind: finish ? 'finish' : 'welcome', title, body: { type: 'doc', content: [{ type: 'paragraph', content: [{ type: 'text', text: 'Private synthetic card instructions.' }] }] }, action: { title: finish ? 'Finish' : 'Continue', accessibleText: finish ? 'Finish this Demo' : 'Continue this Demo', style: 'primary', destination } }), native = createDemoCardNative(value); (r.get('screens') as Y.Map<unknown>).set(id, native.screen); (r.get('overlays') as Y.Map<unknown>).set(value.overlays[0].id, native.action); (chapter.get('screenOrder') as Y.Array<string>).push([id]); }
        card(startId, 'Start reachable', { type: 'next' });
        card(createId(), 'Reachable Finish', { type: 'finish' }, true);
        seed.state = Y.encodeStateAsUpdate(doc);
        seed.canonical = decodeDraft(seed.state);
        doc.destroy();
        const c = await fixture.db.begin(tx => createContent(tx, auth, { id: project.id, organizationId: org }, seed, 'blank'));
        contents.push({ kind, id: c.content.id, draft: seed.canonical as DemoDraft });
    }
    const dist = resolve('apps/portal/dist');
    server = Bun.serve({ hostname: '127.0.0.1', port: 0, idleTimeout: 60, websocket: { open(ws: any) { sockets.add(ws); service.adapter.websocket.open?.(ws); }, message(ws: any, msg) { if (!ignoreMessages)
                service.adapter.websocket.message?.(ws, msg); }, close(ws: any, code, reason) { sockets.delete(ws); service.adapter.websocket.close?.(ws, code, reason); } }, async fetch(req, listener) { const u = new URL(req.url); if (u.pathname === '/__auth')
            return new Response('Synthetic session installed.', { headers: { 'Set-Cookie': `${owner.client.cookie}; Path=/; HttpOnly; SameSite=Lax` } }); if (req.headers.get('upgrade')) {
            upgrades++;
            if (mode === 'held')
                await new Promise<void>(resolve => held.push(resolve));
            if (mode === 'failed')
                return new Response('Synthetic transport unavailable', { status: 503 });
            return service.adapter.handleUpgrade(req, listener);
        } if (u.pathname.startsWith('/api/'))
            return api(req); if (u.pathname.startsWith('/assets/') || u.pathname.startsWith('/brand/'))
            return new Response(Bun.file(dist + u.pathname)); return new Response(Bun.file(dist + '/index.html'), { headers: portalShellHeaders(u.pathname) }); } });
    service = await createCollaboration(fixture.db, server.url.origin, { storageRoot: root + '/media' });
    const api = createApi(fixture.db, server.url.origin, { storageRoot: root + '/media' }, service);
    await browser('open', server.url.origin + '/__auth');
}, 60000);
afterAll(async () => { if (!enabled)
    return; for (const resolve of held.splice(0))
    resolve(); try {
    if (started.size)
        await browser('close');
}
finally {
    await service?.close();
    server?.stop(true);
    await fixture?.teardown();
    if (root)
        await rm(root, { recursive: true, force: true });
    console.log('Demo connection evidence:', evidence);
} }, 30000);
const connecting = 'Connecting to the shared Draft…', failed = "Couldn't connect to the shared Draft. Check your connection and try again.";
const editorPath = () => `/projects/${project.id}?view=demos&contentId=${contents[0].id}&contentEdit=1`;
const release = () => { for (const resolve of held.splice(0))
    resolve(); };
async function ready() { await browser('wait', '--fn', "document.body.innerText.includes('All changes saved')&&[...document.querySelectorAll('button')].some(b=>(b.ariaLabel||b.textContent.trim())==='Preview Demo'&&!b.disabled)"); }
async function guarded(checkLayout = true) { const value = await ev(`({preview:[...document.querySelectorAll('button')].find(b=>(b.ariaLabel||b.textContent.trim())==='Preview Demo')?.disabled,publish:[...document.querySelectorAll('button')].find(b=>(b.ariaLabel||b.textContent.trim())==='Publish')?.disabled,overflow:document.documentElement.scrollWidth>innerWidth,text:document.body.innerText,status:[...document.querySelectorAll('[role=status]')].map(e=>e.textContent)})`); expect(value.preview).toBe(true); expect(value.publish).toBe(true); if(checkLayout)expect(value.overflow).toBe(false); return value; }
native('held first Demo handshake stays truthful and guarded then fast sync confirms the editor at desktop/tablets', async () => {
    for (const [theme, w, h] of [['ossie-pop', 1280, 800], ['ossie-pop', 768, 1024], ['ossie-pop', 1024, 768], ['midnight-signal', 768, 1024]] as const) {
        await fixture.db `UPDATE organizations SET internal_theme=${theme},internal_font_pair=${theme} WHERE id=${(await fixture.db `SELECT organization_id FROM projects WHERE id=${project.id}`)[0].organization_id}`;
        mode = 'held';
        await browser('set', 'viewport', String(w), String(h));
        await browser('open', server.url.origin + editorPath());
        await browser('wait', '--text', connecting);
        await browser('wait', '--fn', `document.documentElement.dataset.ossieTheme===${JSON.stringify(theme)}`);
        const pending = await guarded();
        expect(upgrades).toBeGreaterThan(0);
        expect(held.length).toBeGreaterThan(0);
        expect(pending.text).not.toContain('Connection lost');
        expect(pending.text).not.toContain('Changes in this page');
        expect(pending.text).not.toContain('Sync unconfirmed');
        expect(pending.status.some((text: string) => text.includes(connecting))).toBe(true);
        await browser('screenshot', evidence + '/' + theme + '-' + w + '-held.png');
        mode = 'ready';
        release();
        await ready();
        await browser('screenshot', evidence + '/' + theme + '-' + w + '-ready.png');
        expect(await ev(`document.body.innerText.includes(${JSON.stringify(failed)})`)).toBe(false);
    }
}, 90000);
native('first failure and repeated keyboard Retry recover without claiming local changes', async () => {
    mode = 'failed';
    await browser('open', server.url.origin + editorPath());
    await browser('wait', '--text', failed);
    const failure = await guarded();
    expect(failure.text).not.toContain('Connection lost');
    expect(failure.text).not.toContain('Your local changes');
    await browser('screenshot', evidence + '/initial-failed.png');
    mode = 'held';
    await activate('Retry connection');
    await browser('wait', '--text', connecting);
    await guarded();
    mode = 'failed';
    release();
    await browser('wait', '--text', failed);
    mode = 'ready';
    await activate('Retry connection');
    await ready();
    await browser('wait', '--fn', "document.activeElement?.matches('.draft-editor-header h1')");
    expect(await ev(`document.body.innerText.includes('Start reachable')`)).toBe(true);
}, 45000);
native('later connection loss distinguishes a retained confirmed Draft from real unacknowledged edits', async () => {
    // Establish this case independently; focused runs must not depend on the preceding Retry test.
    mode = 'ready'; ignoreMessages = false; release();
    await browser('set', 'viewport', '768', '1024');
    await browser('open', server.url.origin + editorPath());
    await ready();
    mode = 'held';
    for (const ws of sockets)
        ws.close(1001, 'Synthetic connection loss');
    await browser('wait', '--text', 'Connection lost. Reconnect to confirm the shared Draft.');
    const loss = await guarded(false);
    if(loss.overflow)await Bun.write(evidence+'/later-loss-overflow.json',JSON.stringify(await ev(`({width:innerWidth,scroll:document.documentElement.scrollWidth,nodes:[...document.querySelectorAll('body *')].map(node=>({tag:node.tagName,class:node.className,rect:node.getBoundingClientRect().toJSON()})).filter(row=>row.rect.right>innerWidth+1)})`),null,2));
    expect(loss.text).not.toContain('Changes in this page need server confirmation.');
    expect(loss.text).toContain('Start reachable');
    await browser('screenshot', evidence + '/later-loss-confirmed.png');
    mode = 'ready';
    release();
    await activate('Reconnect & check');
    await ready();
    await activate('Demo details');
    ignoreMessages = true;
    await browser('find', 'label', 'Description (optional)', 'fill', 'Retained synthetic local edit');
    await browser('wait', '--text', 'Saving…');
    mode = 'held';
    for (const ws of sockets)
        ws.close(1001, 'Synthetic unconfirmed loss');
    await browser('wait', '--text', 'Connection lost. Changes in this page need server confirmation.');
    expect(await ev(`document.querySelector('#demo-label-draft--summary')?.value`)).toBe('Retained synthetic local edit');
    await browser('screenshot', evidence + '/later-loss-pending.png');
    // Current details are modal: close them before using the reconnect control.
    await browser('press', 'Escape');
    await browser('wait', '--fn', "!document.querySelector('[role=dialog]')");
    ignoreMessages = false;
    mode = 'ready';
    release();
    await activate('Reconnect & check');
    await ready();
    const value = await ev(`fetch('/api/contents/${contents[0].id}').then(r=>r.json())`);
    expect(value.draft.summary).toBe('Retained synthetic local edit');
    // Assert layout after recovery checks so it cannot mask their evidence.
    expect(loss.overflow).toBe(false);
    expect((await fixture.db `SELECT count(*)::int AS n FROM demo_publications`)[0].n).toBe(0);
}, 60000);
