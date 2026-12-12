import { buildMountedEditor } from './mounted-editor-build';
import { afterAll, beforeAll, expect, test } from 'bun:test';
import { createHash } from 'node:crypto';
import { resolve } from 'node:path';
import { mkdtemp, rm } from 'node:fs/promises';
import * as Y from 'yjs';
import { HocuspocusProvider, HocuspocusProviderWebsocket } from '@hocuspocus/provider';
import { decodeDraft } from '@ossie/shared';
import { createHttpFixture, type Client } from './http-test-fixture';
import { createCollaboration } from './collaboration';
import { createApi } from './api';
// Explicit native acceptance: build the portal, then run with
// OSSIE_BROWSER_ACCEPTANCE=1 bun --env-file=.env.local test apps/portal/server/demo-cards-mounted.test.ts
// Requires agent-browser/Chromium and a disposable local PostgreSQL schema.
// Mounts the production editor and CSS; the surrounding App shell is excluded.
// Response loss is injected only after the real request commits; exact recovery stays real.
const browserAcceptance = Bun.env.OSSIE_BROWSER_ACCEPTANCE === '1';
const nativeTest = browserAcceptance ? test : test.skip;
let root: string, fixture: ReturnType<typeof createHttpFixture>;
let mount: {
    receipt: unknown;
    actorId: string;
    cookie: string;
} | null = null;
let publicSlugs: {
    orgSlug: string;
    projectSlug: string;
    linkSlug: string;
} | null = null;
let mediaReads = 0;
let browserBundle: string;
let stylePath: string;
let service: Awaited<ReturnType<typeof createCollaboration>>, server: ReturnType<typeof Bun.serve>;
const Socket = WebSocket as unknown as new (url: string, options: {
    headers: Record<string, string>;
}) => WebSocket;
async function openService() {
    let api: ReturnType<typeof createApi>;
    // Reserve the real browser origin before constructing its authenticated service.
    const websocket = { open: (...args: any[]) => (service.adapter.websocket.open as any)(...args),
        message: (...args: any[]) => (service.adapter.websocket.message as any)(...args),
        close: (...args: any[]) => (service.adapter.websocket.close as any)(...args) };
    server = Bun.serve({ hostname: '127.0.0.1', port: 0, websocket,
        fetch(req, listener) {
            const path = new URL(req.url).pathname;
            if (path.includes('/media/'))
                mediaReads++;
            if (path === '/mount')
                return new Response('<!doctype html><html><head><meta name="viewport" content="width=device-width, initial-scale=1"><link rel="stylesheet" href="/mount.css"></head><body><main id="root" style="padding:24px"></main><script type="module" src="/mount.js"></script></body></html>', { headers: { 'Content-Type': 'text/html', 'Set-Cookie': mount!.cookie } });
            if (path === '/mount.css')
                return Response.redirect(`/assets/${stylePath.split('/').at(-1)}`, 302);
            if (/^\/assets\/[a-zA-Z0-9_.-]+$/.test(path))
                return new Response(Bun.file(resolve('apps/portal/dist', path.slice(1))));
            if (/^\/brand\/[a-zA-Z0-9_.-]+$/.test(path))
                return new Response(Bun.file(resolve('apps/portal/public', path.slice(1))));
            if (path === '/mount.js')
                return new Response(browserBundle, { headers: { 'Content-Type': 'text/javascript' } });
            if (path === '/mount/bootstrap')
                return Response.json({ receipt: mount!.receipt, actorId: mount!.actorId, publicSlugs });
            return path.startsWith('/api/collaboration/')
                ? service.adapter.handleUpgrade(req, listener) : api(req);
        } });
    service = await createCollaboration(fixture.db, server.url.origin, { storageRoot: root });
    api = createApi(fixture.db, server.url.origin, { storageRoot: root }, service);
}
beforeAll(async () => {
    if (!browserAcceptance)
        return;
    root = await mkdtemp('/tmp/ossie-cards-mounted-109-');
    fixture = createHttpFixture({ storageRoot: root }, { schemaPrefix: 'ossie_cards_mount' });
    await fixture.setup();
    await buildHarness();
    await openService();
});
afterAll(async () => {
    if (!browserAcceptance)
        return;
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
    console.info('Closed card fixture:', JSON.stringify({ schema: fixture?.schema, storageRoot: root }));
});
async function waitFor(check: () => boolean, label: string) {
    const until = Date.now() + 5000;
    while (Date.now() < until) {
        if (check())
            return;
        await Bun.sleep(10);
    }
    throw new Error(`Timed out: ${label}`);
}
function connect(client: Client, id: string) {
    let disposing = false, prematureCloses = 0;
    const closed = () => {
        if (!disposing)
            prematureCloses++;
    };
    class AuthSocket extends Socket {
        constructor(url: string) { super(url, { headers: { cookie: client.cookie, origin: server.url.origin } }); }
    }
    const websocket = new HocuspocusProviderWebsocket({ url: `${server.url.origin.replace('http:', 'ws:')}/api/collaboration/${id}/1`,
        WebSocketPolyfill: AuthSocket, maxAttempts: 1, delay: 10, minDelay: 10, jitter: false, onClose: closed });
    const doc = new Y.Doc();
    const provider = new HocuspocusProvider({ websocketProvider: websocket, name: `draft:${id}:1`, document: doc, token: '', flushDelay: false, onClose: closed });
    provider.attach();
    return { doc, provider, prematureCloses: () => prematureCloses, async ready() { await waitFor(() => provider.isSynced && !provider.hasUnsyncedChanges, 'authenticated room sync'); },
        async close() {
            disposing = true;
            console.info('Intentional card provider disposal:', JSON.stringify({ contentId: id, clientId: doc.clientID }));
            provider.destroy();
            websocket.destroy();
            doc.destroy();
            await Bun.sleep(20);
        } };
}
function canonical(doc: Y.Doc) { return decodeDraft(Y.encodeStateAsUpdate(doc)); }
const browserSession = `ossie-cards-${crypto.randomUUID().slice(0, 8)}`;
async function browser(...args: string[]) {
    const process = Bun.spawn(['agent-browser', '--session', browserSession, ...args], { stdout: 'pipe', stderr: 'pipe' });
    const [stdout, stderr, code] = await Promise.all([new Response(process.stdout).text(), new Response(process.stderr).text(), process.exited]);
    if (code)
        throw new Error(`Mounted browser command failed: ${args.join(' ')}: ${stderr || stdout}`);
    return stdout;
}
async function evaluate(code: string) {
    const output = await browser('eval', '-b', Buffer.from(code).toString('base64'));
    return JSON.parse(output);
}
async function buildHarness() {
    const entry = `${root}/cards.ts`, repo = resolve('.');
    await Bun.write(entry, `import React from '${repo}/apps/portal/node_modules/react/index.js';
import {createRoot} from '${repo}/apps/portal/node_modules/react-dom/client.js';
import {DraftEditor} from '${repo}/apps/portal/src/DraftEditor.tsx';
import {PublicLinkReader} from '${repo}/apps/portal/src/PublicLinkReader.tsx';
const bootstrap=await(await fetch('/mount/bootstrap')).json();
const nativeFetch=window.fetch.bind(window);window.cardNetwork={lose:'',posts:0,gets:0};
window.fetch=async(input,init)=>{const path=String(input),tracked=path.includes('/demo-screen-operations/')||path.includes('/demo-cta-save-operations/');if(tracked){if(init?.method==='POST')window.cardNetwork.posts++;else window.cardNetwork.gets++;}const response=await nativeFetch(input,init);if(init?.method==='POST'&&window.cardNetwork.lose&&path.includes(window.cardNetwork.lose)&&response.ok){window.cardNetwork.lose='';throw new TypeError('Synthetic response loss after real commit');}return response;};
createRoot(document.getElementById('root')).render(bootstrap.publicSlugs?React.createElement(PublicLinkReader,bootstrap.publicSlugs):React.createElement(DraftEditor,{receipt:bootstrap.receipt,actorUserId:bootstrap.actorId,onBack:()=>{window.cardsLeft=true},onHistory:()=>{window.cardsHistory=true},onAccessLost:()=>{window.cardsDenied=true}}));`);
    const result = await buildMountedEditor(entry);
    if (!result.success)
        throw new AggregateError(result.logs, 'Card harness build failed');
    browserBundle = await result.outputs.find(o => o.path.endsWith('.js'))!.text();
    stylePath = [...new Bun.Glob('apps/portal/dist/assets/index-*.css').scanSync('.')][0]!;
    if (!stylePath)
        throw new Error('Build portal before mounted acceptance.');
}
async function setup() {
    const actor = await fixture.signup('cards-mounted'), org = await fixture.organization(actor.client, 'cards-mounted');
    const project = await fixture.request(`/api/organizations/${org}/projects`, actor.client, { name: 'Cards mounted', slug: 'cards-mounted' });
    expect(project.status).toBe(201);
    const projectId = project.data.project.id;
    const peer = await fixture.signup('cards-mounted-peer');
    await fixture.db`INSERT INTO organization_memberships(organization_id,user_id,role) VALUES(${org},${peer.userId},'member')`;
    expect((await fixture.request(`/api/projects/${projectId}/members`, actor.client, { userId: peer.userId })).status).toBe(200);
    const content = await fixture.request(`/api/projects/${projectId}/contents`, actor.client, { operationId: crypto.randomUUID(), kind: 'demo', title: 'Authored cards', summary: 'Original summary' });
    expect(content.status).toBe(201);
    return { actor, peer, projectId, id: content.data.content.id as string };
}
async function waitButton(name:string){await browser('wait','--fn',`Array.from(document.querySelectorAll('button')).some(b=>(b.ariaLabel||b.textContent.trim())===${JSON.stringify(name)}&&!b.disabled&&b.getClientRects().length)`);}
async function click(name: string) {
    const menuAction = ['Duplicate Screen', 'Move Screen', 'Delete Screen', 'Move Chapter', 'Delete Chapter'].includes(name);
    const direct = menuAction && await evaluate(`Array.from(document.querySelectorAll('button')).some(b=>(b.ariaLabel||b.textContent.trim())===${JSON.stringify(name)}&&!b.disabled&&b.getClientRects().length)`);
    if (menuAction && !direct) {
        await browser('snapshot', '-i');
        await browser('find', 'role', 'button', 'click', '--name', 'Screen actions', '--exact');
        await browser('wait', '--fn', `Array.from(document.querySelectorAll('[role=menuitem]')).some(item=>item.textContent.trim()===${JSON.stringify(name)}&&item.getAttribute('aria-disabled')!=='true')`);
        await browser('snapshot', '-i');
        await browser('find', 'role', 'menuitem', 'click', '--name', name, '--exact');
        return;
    }
    await waitButton(name);
    await browser('find', 'role', 'button', 'click', '--name', name, '--exact');
}
async function keyboardCancel(expected: string, selectedHeading = false, control = 'Cancel') {
    await waitButton(control);
    const line = (await browser('snapshot', '-i')).split('\n').find(line => line.includes(`button "${control}"`));
    const ref = line?.match(/\[ref=(\w+)\]/)?.[1];
    if (!ref) throw Error('Cancel is absent');
    await browser('focus', `@${ref}`); await browser('press', 'Enter');
    await browser('wait', '--fn', `(document.activeElement?.ariaLabel||document.activeElement?.textContent.trim())===${JSON.stringify(expected)}`);
    expect(await evaluate('(document.activeElement.ariaLabel||document.activeElement.textContent).trim()')).toBe(expected);
    if (selectedHeading) {
        const focus = await evaluate('({id:document.activeElement.id,height:innerHeight,rect:document.activeElement.getBoundingClientRect().toJSON()})');
        expect(focus.id).toBe('demo-selected-heading');
        expect(focus.rect.top >= 0 && focus.rect.bottom <= focus.height && focus.rect.width > 0).toBe(true);
    }
}
async function option(name: string) {
    await browser('wait', '[role="option"]');
    const line = (await browser('snapshot', '-i')).split('\n').find(line => line.includes(`option "${name}"`));
    const ref = line?.match(/\[ref=(\w+)\]/)?.[1];
    if (!ref)
        throw Error(`Current option missing: ${name}`);
    await browser('click', `@${ref}`);
}
async function fill(label: string, value: string) { await browser('snapshot', '-i'); await browser('find', 'label', label, 'fill', value); }
async function request(path: string, client: Client, body?: object) { const response = await fetch(`${server.url.origin}${path}`, { method: body ? 'POST' : 'GET', headers: { cookie: client.cookie, ...(body ? { origin: server.url.origin, 'Content-Type': 'application/json' } : {}) }, ...(body ? { body: JSON.stringify(body) } : {}) }); return { status: response.status, data: await response.json() }; }
async function waitSql(check: () => Promise<boolean>, label: string) {
    const end = Date.now() + 5000;
    while (Date.now() < end) {
        if (await check())
            return;
        await Bun.sleep(10);
    }
    throw Error(`SQL timeout: ${label}`);
}
let historyCheckpoint=0;
async function recordHistory(id:string,phase:string) {
    const rows=await fixture.db`SELECT h.revision,h.projection,a.operation,a.actor_id::text FROM content_history h JOIN audit_events a ON a.id=h.audit_event_id WHERE h.content_id=${id} ORDER BY h.revision`;
    await Bun.write(`/tmp/${browserSession}-history143-${++historyCheckpoint}-${phase}.json`,JSON.stringify(rows,null,2));
}
async function saved() { await browser('wait', '--text', 'All changes saved'); }

async function durable(id: string) { const row = (await fixture.db`SELECT encoded_state,projection,revision FROM content_drafts WHERE content_id=${id}`)[0]; return { draft: decodeDraft(new Uint8Array(row.encoded_state)), row }; }
function screens(doc: Y.Doc) {
    const d = canonical(doc);
    if (d.kind !== 'demo')
        throw Error('Expected Demo');
    return d.chapters.flatMap(c => c.screens);
}
const layoutFailures: Array<{ phase: string; width: number; scrollWidth: number }> = [];
async function widths(phase: string) {
    if (await evaluate("!!document.querySelector('[data-slot=dialog-content][data-open]')")) {
        const label = await evaluate("innerWidth<640?'narrow':'desktop'");
        await browser('screenshot', `/tmp/${browserSession}-${phase}-${label}.png`, '--full');
        const withinViewport = await evaluate('document.documentElement.scrollWidth<=innerWidth');
        if (!withinViewport) {
            const overflow = await evaluate(`(()=>{const describe=node=>{const r=node.getBoundingClientRect(),s=getComputedStyle(node);return {tag:node.tagName,id:node.id,class:node.className,rect:r.toJSON(),scrollWidth:node.scrollWidth,clientWidth:node.clientWidth,width:s.width,minWidth:s.minWidth,maxWidth:s.maxWidth,padding:s.padding,margin:s.margin,boxSizing:s.boxSizing,position:s.position,display:s.display,overflowX:s.overflowX,visibility:s.visibility,ariaHidden:!!node.closest('[aria-hidden="true"]'),inert:!!node.closest('[inert]'),style:node.getAttribute('style')}};return {viewport:{width:innerWidth,height:innerHeight,clientWidth:document.documentElement.clientWidth,visualWidth:visualViewport?.width,scrollX},html:describe(document.documentElement),body:describe(document.body),host:describe(document.getElementById('root')),dialog:describe(document.querySelector('[role=dialog]')),nodes:[...document.body.querySelectorAll('*')].filter(node=>{const r=node.getBoundingClientRect();return node.getClientRects().length&&r.width>0&&(r.right>innerWidth+.5||r.left<-.5)}).slice(0,80).map(describe)}})()`);
            await Bun.write(`/tmp/${browserSession}-${phase}-overflow.json`, JSON.stringify(overflow,null,2));
            layoutFailures.push({phase,width:overflow.viewport.width,scrollWidth:overflow.html.scrollWidth});
        }
        return;
    }
    for (const [w, h, name] of [[1280, 800, 'desktop'], [390, 844, 'narrow']] as const) {
        await browser('set', 'viewport', String(w), String(h));
        await browser('screenshot', `/tmp/${browserSession}-${phase}-${name}.png`, '--full');
        const bounds = await evaluate('({width:innerWidth,scrollWidth:document.documentElement.scrollWidth})');
        if(bounds.scrollWidth>bounds.width)layoutFailures.push({phase,...bounds});
    }
    await browser('set', 'viewport', '1280', '800');
}
async function cardFields(kind: 'welcome' | 'finish', title: string) {
    await click('Add Screen');
    await browser('find', 'role', 'button', 'click', '--name', kind === 'welcome' ? 'Welcome card' : 'Finish card');
    await fill('Card title (required)', title);
    // The pencil is part of the editable input, never a second action or a dead target.
    await browser('wait', '--fn', `(() => {
        const pencil = document.querySelector('.demo-card-button-input svg')?.getBoundingClientRect();
        return pencil?.width > 0 && document.elementFromPoint(pencil.x + pencil.width / 2, pencil.y + pencil.height / 2)?.id === 'demo-card-action';
    })()`);
    expect(await evaluate("document.querySelector('.demo-card-insert-actions > button').textContent.trim()")).toBe('Add');
    await fill('Button label (required)', kind === 'welcome' ? 'Continue' : 'Finish');
    await click("Button settings");
    await fill('Screen reader label', kind === 'welcome' ? 'Continue the card Demo' : 'Finish the card Demo');
    await browser('find', 'role', 'group', 'click', '--name', kind === 'welcome' ? 'Edit Welcome card body' : 'Edit Finish card body', '--exact');
    await browser('focus', `[contenteditable="true"][aria-label="${kind === 'welcome' ? 'Welcome' : 'Finish'} card body"]`);
    await browser('press', 'Control+a');
    await browser('keyboard', 'inserttext', `${title} original prose`);
    await browser('wait', '--fn', `document.querySelector('[contenteditable="true"][aria-label="${kind === 'welcome' ? 'Welcome' : 'Finish'} card body"]')?.textContent===${JSON.stringify(`${title} original prose`)}`);
    if (kind === 'welcome') {
        await browser('focus', '#demo-card-destination');
        await browser('press', 'Space');
        await option('Finish');
    }
}
nativeTest('authored cards: full authenticated editor creates, edits and retains media-free native history', async () => {
    layoutFailures.length = 0;
    const s = await setup();
    mount = { receipt: (await fixture.request(`/api/contents/${s.id}`, s.actor.client)).data, actorId: s.actor.userId, cookie: s.actor.client.cookie };
    const peer = connect(s.peer.client, s.id);
    try {
        await peer.ready();
        await browser('open', `${server.url.origin}/mount`);
        await saved();
        await cardFields('welcome', 'Private canceled card');
        expect(screens(peer.doc)).toHaveLength(0);
        expect((await durable(s.id)).row.revision).toBe(1);
        await widths('welcome-fields');
        await click('Cancel');
        await click('Discard changes');
        expect(screens(peer.doc)).toHaveLength(0);
        await click('Add Screen');
        await browser('find', 'role', 'button', 'click', '--name', 'Welcome card');
        await fill('Card title (required)', 'Welcome authors');
        await browser('wait', '--text', 'Add a screen after this card before publishing.');
        await widths('welcome-default');
        await click('Add Welcome card');
        await saved();
        await waitFor(() => screens(peer.doc).length === 1, 'Welcome create ACK');
        const welcome = screens(peer.doc)[0]!;
        expect(welcome).toMatchObject({ cardKind: 'welcome', title: 'Welcome authors',
            overlays: [{ title: 'Get started', accessibleText: 'Get started', destination: { type: 'next' } }] });
        await browser('set', 'viewport', '390', '844');
        await cardFields('finish', 'All done');
        expect(screens(peer.doc)).toHaveLength(1);
        expect((await durable(s.id)).row.revision).toBe(2);
        await click('Review Finish card');
        await widths('finish-review');
        await evaluate("window.cardNetwork.lose='/demo-screen-operations/';true");
        const before = await evaluate('window.cardNetwork');
        await click('Add Finish card');
        await browser('wait', '--text', 'Card insertion not confirmed');
        expect(screens(peer.doc)).toHaveLength(2);
        expect(await evaluate("Array.from(document.querySelectorAll('.demo-card-insert-dialog button')).filter(button=>button.getClientRects().length).map(button=>button.ariaLabel||button.textContent.trim())")).toEqual(['Check card outcome']);
        expect(await evaluate("document.querySelector('.demo-card-insert-scroll').textContent.includes('Check where the card will go')")).toBe(false);
        await widths('create-unknown');
        await click('Check card outcome');
        await saved();
        const after = await evaluate('window.cardNetwork');
        expect(after.posts - before.posts).toBe(1);
        expect(after.gets - before.gets).toBe(1);
        await browser('set', 'viewport', '1280', '800');
        const finish = screens(peer.doc)[1]!;
        expect(finish).toMatchObject({ cardKind: 'finish', title: 'All done', body: {type:'doc',content:[{type:'markdown',text:'All done original prose'}]} });
        await browser('find', 'role', 'group', 'click', '--name', 'Edit Card body', '--exact');
        await browser('wait', '--fn', "document.querySelector('.demo-card-stage [contenteditable=true]')?.getBoundingClientRect().width>0&&!document.querySelector('[role=dialog]')");
        const editableLine = (await browser('snapshot', '-i')).split('\n').find(line => line.includes('textbox \"Card body\"'));
        const editableRef = editableLine?.match(/\bref=(\w+)/)?.[1];
        if (!editableRef) throw Error('Visible desktop Card body is unavailable');
        const bodySelector = '.demo-card-stage [contenteditable=true][aria-label="Card body"]';
        await browser('wait', '--fn', `document.querySelector(${JSON.stringify(bodySelector)})?.textContent==='All done original prose'`);
        await browser('focus', bodySelector); await browser('press', 'Control+a');
        const bodySelection = await evaluate(`(()=>{const body=document.querySelector(${JSON.stringify(bodySelector)}),selection=getSelection();return {source:body.textContent,active:document.activeElement===body,text:selection.toString(),anchorInside:body.contains(selection.anchorNode),focusInside:body.contains(selection.focusNode)}})()`);
        await Bun.write(`/tmp/${browserSession}-card-body-before-native-insertion.json`,JSON.stringify(bodySelection,null,2));
        expect(bodySelection).toEqual({source:'All done original prose',active:true,text:'All done original prose',anchorInside:true,focusInside:true});
        // One native clipboard paste exercises the editor's paste handler and keeps
        // the declared history action atomic rather than autosaving individual characters.
        await browser('clipboard', 'write', 'Authored body after creation');
        await browser('clipboard', 'paste');
        await Bun.write(`/tmp/${browserSession}-card-body140-edited.json`, JSON.stringify(await evaluate('({body:document.querySelector("[contenteditable=true]").outerHTML,focus:document.activeElement.outerHTML})'), null, 2));
        await browser('press', 'Tab');
        await saved();
        await waitFor(() => JSON.stringify(screens(peer.doc)[1]).includes('Authored body after creation'), 'body autosave ACK');
        await click('Undo');
        await saved();
        await waitFor(() => !JSON.stringify(screens(peer.doc)[1]).includes('Authored body after creation'), 'body Undo');
        await click('Redo');
        await saved();
        await waitFor(() => JSON.stringify(screens(peer.doc)[1]).includes('Authored body after creation'), 'body Redo');
        const peerRoot = peer.doc.getMap('draft');
        const retainedScreen = (peerRoot.get('screens') as Y.Map<Y.Map<unknown>>).get(finish.id)!;
        const retainedBody = retainedScreen.get('body') as Y.XmlFragment;
        const retainedAction = (peerRoot.get('overlays') as Y.Map<Y.Map<unknown>>).get(finish.overlays[0]!.id)!;
        const originalRect = retainedAction.get('rect'), originalDestination = retainedAction.get('destination');
        const summary = peerRoot.get('summary') as Y.Text;
        peer.doc.transact(() => { summary.delete(0, summary.length); summary.insert(0, 'Independent peer prose'); ((retainedBody.get(0) as Y.XmlElement).get(0) as Y.XmlText).insert(0, 'Peer retained prose. '); });
        peer.provider.flushPendingUpdates();
        await waitFor(() => !peer.provider.hasUnsyncedChanges, 'peer prose ACK');
        const peerBodyValue = JSON.stringify((screens(peer.doc)[1] as any).body);
        await browser('snapshot', '-i');
        await browser('find', 'role', 'button', 'click', '--name', 'Finish the card Demo', '--exact');
        await click('CTA settings');
        await browser('wait', '--text', 'Button settings');
        await browser('find', 'role', 'combobox', 'click', '--name', 'CTA button style');
        await option('Neutral');
        expect(screens(peer.doc)[1]!.overlays[0]).toMatchObject({ style: 'primary' });
        await widths('finish-action');
        await evaluate("window.cardNetwork.lose='/demo-cta-save-operations/';true");
        const saveBefore = await evaluate('window.cardNetwork');
        await click('Save CTA');
        await browser('wait', '--text', 'Save not confirmed');
        await widths('action-unknown');
        await click('Check CTA status');
        await saved();
        const saveAfter = await evaluate('window.cardNetwork');
        expect(saveAfter.posts - saveBefore.posts).toBe(1);
        expect(saveAfter.gets - saveBefore.gets).toBe(1);
        expect(screens(peer.doc)[1]!.overlays[0]).toMatchObject({ style: 'neutral', destination: { type: 'finish' } });
        // Confirmed card CTA saves restore their settings sheet through the inserted-CTA focus path.
        await browser('wait', '--fn', "document.querySelector('[data-slot=dialog-title]')?.textContent==='Button settings'&&!document.querySelector('[aria-label=\"CTA button style\"]')?.disabled");
        await click('Close');await browser('wait', '--fn', "!document.querySelector('[role=dialog]')");
        await click('Undo');
        await saved();
        await waitFor(() => screens(peer.doc)[1]!.overlays[0]!.type === 'cta' && (screens(peer.doc)[1]!.overlays[0] as any).style === 'primary', 'action Undo');
        expect((await durable(s.id)).draft.summary).toBe('Independent peer prose');
        expect(JSON.stringify((screens(peer.doc)[1] as any).body)).toBe(peerBodyValue);
        await click('Redo');
        await saved();
        await waitFor(() => (screens(peer.doc)[1]!.overlays[0] as any).style === 'neutral', 'action Redo');
        await click('Duplicate Screen');
        await browser('wait', '--text', 'Duplicate card?');
        await waitButton('Duplicate card');
        await widths('copy-review');
        await click('Duplicate card');
        await saved();
        await waitFor(() => screens(peer.doc).length === 3, 'card copy');
        expect(screens(peer.doc)[2]).toMatchObject({ cardKind: 'finish', title: 'All done' });
        expect(screens(peer.doc)[2]!.id).not.toBe(finish.id);
        await click('Delete Screen');
        await browser('wait', '--text', 'Delete Finish card?');
        await waitButton('Delete card');
        await widths('delete-review');
        await click('Delete card');
        await saved();
        await waitFor(() => screens(peer.doc).length === 2, 'card Delete');
        await click('Undo');
        await saved();
        await waitFor(() => screens(peer.doc).length === 3, 'Delete Undo');
        await click('Redo');
        await saved();
        await waitFor(() => screens(peer.doc).length === 2, 'Delete Redo');
        await widths('saved');
        // Numbered Welcome/Finish row previews are labels, never protected media.
        const cardPreviewPin = await durable(s.id), cardPreviewReads = mediaReads;
        for (const width of [1280,390,320]) {
            await browser('set','viewport',String(width),width===1280?'800':'844');
            await click('Contents');
            const scope='[role=dialog]';
            await browser('wait','--fn',`document.querySelectorAll('${scope} [data-demo-outline-screen]').length===2`);
            const previews=await evaluate(`Array.from(document.querySelectorAll('${scope} [data-demo-outline-screen]')).map(row=>({name:row.querySelector('button').getAttribute('aria-label'),kind:row.querySelector('[data-demo-screen-preview]').getAttribute('data-demo-screen-preview'),images:row.querySelectorAll('img').length,number:row.querySelector('.demo-outline-screen-number').textContent}))`);
            expect(previews).toEqual([{name:'Screen 1: Welcome authors',kind:'welcome',images:0,number:'1'},{name:'Screen 2: All done',kind:'finish',images:0,number:'2'}]);
            await browser('screenshot',`/tmp/${browserSession}-card-outline142-${width}.png`);
            await browser('press','Escape');
            const cardTools=await evaluate("Array.from(document.querySelectorAll('.demo-editor-tools button')).map(button=>button.getAttribute('aria-label')||button.textContent.trim())");
            expect(cardTools).toContain('Add Screen');
            expect(cardTools.filter((name:string)=>['Add Guide','Add Highlight','Add Text note','Add CTA'].includes(name))).toEqual([]);
            expect(await evaluate("!!document.querySelector('.demo-editor-tools [aria-label=\"Stage zoom\"]')")).toBe(false);
            expect(await durable(s.id)).toEqual(cardPreviewPin);expect(mediaReads).toBe(cardPreviewReads);
        }
        // Menus never offer screenshot replacement for media-free authored cards.
        const beforeMenus = await durable(s.id);
        for (const width of [1280, 390, 320]) {
            await browser('set', 'viewport', String(width), width === 1280 ? '800' : '844');
            await browser('snapshot', '-i'); await browser('focus', '[aria-label="Screen actions"]'); await browser('press', 'Enter');
            await browser('wait', '--fn', "Array.from(document.querySelectorAll('[role=menuitem]')).some(item=>item.getClientRects().length)");
            await browser('wait', '--fn', "!document.querySelector('[role=menu]').hasAttribute('data-starting-style')&&document.querySelector('[role=menu]').getAnimations().every(animation=>!animation.pending&&animation.playState!=='running')");
            expect(await evaluate("Array.from(document.querySelectorAll('[role=menuitem]')).filter(item=>item.getClientRects().length).map(item=>item.textContent.trim())")).toEqual([...(width <= 640 ? ['Duplicate Screen'] : []), 'Move Screen', 'Delete Screen']);
            await browser('screenshot', `/tmp/${browserSession}-card-stage141-${width}.png`);
            await browser('press', 'Escape');
            await browser('wait', '--fn', "!document.querySelector('[role=menu]')&&document.activeElement?.getAttribute('aria-label')==='Screen actions'");
            expect(await durable(s.id)).toEqual(beforeMenus);
        }
        // Reopen each real review at desktop and both narrow widths without mutating its proposal.
        const beforeNarrowCancel = await durable(s.id);
        for (const width of [1280, 390, 320]) {
            await browser('set', 'viewport', String(width), width === 1280 ? '800' : '844');
            await browser('snapshot', '-i');
            await browser('find', 'role', 'button', 'click', '--name', 'Finish the card Demo', '--exact');
            await click('CTA settings');
            await browser('wait', '--text', 'Button settings');
            await waitButton('Close');await widths(`finish-action-${width}`);
            await keyboardCancel('CTA settings',false,'Close');
            expect(await durable(s.id)).toEqual(beforeNarrowCancel);
            await click('Duplicate Screen');
            await browser('wait', '--text', 'Duplicate card?');
            await waitButton('Duplicate card');
            await widths(`copy-review-${width}`);
            await keyboardCancel(width===1280?'Duplicate Screen':'All done',width!==1280,'Cancel duplication');
            await click('Delete Screen');
            await browser('wait', '--text', 'Delete Finish card?');
            await waitButton('Delete card');
            await widths(`delete-review-${width}`);
            await keyboardCancel('All done',true);
            await click('Move Screen'); await browser('wait', '--text', 'Move Screen');
            await browser('screenshot', `/tmp/${browserSession}-card-stage141-${width}-Move-Screen.png`);
            await keyboardCancel('All done',true);
            expect(await durable(s.id)).toEqual(beforeNarrowCancel);
        }
        await browser('set', 'viewport', '1280', '800');
        const final = await durable(s.id);
        expect(final.draft).toEqual(canonical(peer.doc));
        expect(final.row.projection).toEqual(final.draft);
        expect((peerRoot.get('screens') as Y.Map<Y.Map<unknown>>).get(finish.id)).toBe(retainedScreen);
        expect(retainedScreen.get('body')).toBe(retainedBody);
        expect(retainedAction.get('rect')).toBe(originalRect);
        expect(retainedAction.get('destination')).toBe(originalDestination);
        expect(JSON.stringify((screens(peer.doc)[1] as any).body)).toBe(peerBodyValue);
        const history = await fixture.db`SELECT h.encoded_state,h.projection,a.actor_id::text FROM content_history h JOIN audit_events a ON a.id=h.audit_event_id WHERE h.content_id=${s.id} ORDER BY h.revision`;
        await recordHistory(s.id,'final');
        expect(history.length).toBe(14);
        for (const h of history)
            expect(decodeDraft(new Uint8Array(h.encoded_state))).toEqual(h.projection);
        expect(history.some((h: any) => h.actor_id === s.peer.userId)).toBe(true);
        expect(await fixture.db`SELECT asset_id FROM media_references WHERE project_id=${s.projectId}`).toHaveLength(0);
        expect(await fixture.db`SELECT id FROM media_assets WHERE project_id=${s.projectId}`).toHaveLength(0);
        expect(peer.prematureCloses()).toBe(0);
        const publication = await request(`/api/contents/${s.id}/publication-operations/${crypto.randomUUID()}`, s.actor.client, { generation: 1, revision: final.row.revision, draftDigest: createHash('sha256').update(JSON.stringify(final.draft)).digest('hex') });
        expect(publication.status).toBe(200);
        expect(publication.data.operation.publication.mediaCount).toBe(0);
        const link = await request(`/api/contents/${s.id}/link-operations/${crypto.randomUUID()}`, s.actor.client, { publicationId: publication.data.operation.publication.id, name: 'Mounted card playback', slug: 'card-playback', expiresAt: null });
        expect(link.status).toBe(200);
        const imageReadsBefore = mediaReads;
        publicSlugs = { orgSlug: 'cards-mounted', projectSlug: 'cards-mounted', linkSlug: 'card-playback' };
        mount.cookie = '';
        await browser('cookies', 'clear');
        await browser('open', `${server.url.origin}/mount`);
        await browser('wait', '--text', 'Welcome authors');
        await browser('wait', '--fn', "Array.from(document.querySelectorAll('button')).some(b=>(b.ariaLabel||b.textContent.trim())==='Skip Screen'&&!b.disabled)");
        await browser('wait', '--fn', "!!document.activeElement.closest('.demo-preview-focused')");
        await click('Skip Screen');
        await browser('wait', '--text', 'All done');
        await waitSql(async () => (await fixture.db`SELECT id FROM demo_link_events WHERE content_id=${s.id} AND kind='reached' AND screen_id=${finish.id}`).length === 1, 'public Finish arrival');
        expect(await fixture.db`SELECT id FROM demo_link_events WHERE content_id=${s.id} AND kind='completed'`).toHaveLength(0);
        await widths('public-finish-arrival');
        const finishLine = (await browser('snapshot', '-i')).split('\n').find(line => line.includes('button "Finish the card Demo"'));
        const finishRef = finishLine?.match(/\[ref=(\w+)\]/)?.[1];
        if (!finishRef)
            throw Error('Public Finish action absent');
        await browser('focus', `@${finishRef}`);
        await browser('press', 'Enter');
        await browser('wait', '--fn',"!!document.querySelector('.demo-preview-complete')");
        await waitSql(async () => (await fixture.db`SELECT id FROM demo_link_events WHERE content_id=${s.id} AND kind='completed'`).length === 1, 'explicit public Finish');
        expect((await fixture.db`SELECT screen_id::text,guide_id::text FROM demo_link_events WHERE content_id=${s.id} AND kind='completed'`)[0]).toEqual({ screen_id: finish.id, guide_id: finish.overlays[0]!.id });
        expect(mediaReads - imageReadsBefore).toBe(0);
        await widths('public-completed');
        if (await evaluate("document.fullscreenEnabled")) {
            await click('Fullscreen');
            await browser('wait', '--fn', "document.fullscreenElement?.classList.contains('demo-preview-focused')");
            await browser('click', '.demo-preview-complete button[aria-label="Close Demo"]');
            await browser('wait', '--fn', "!document.fullscreenElement && document.activeElement.textContent === 'Demo closed'");
            await click('Reopen Demo');
            await browser('wait', '--fn', "!!document.activeElement.closest('.demo-preview-complete')");
            expect(await fixture.db`SELECT id FROM demo_link_events WHERE content_id=${s.id} AND kind='completed'`).toHaveLength(1);
        }
        expect(layoutFailures).toEqual([]);
    }
    catch (error) {
        await browser('screenshot', `/tmp/${browserSession}-failure.png`, '--full');
        console.error('Mounted focus:', await evaluate('({active:document.activeElement.outerHTML,rect:document.activeElement.getBoundingClientRect().toJSON(),scrollY})'));
        console.error('Observed card page overflows:',JSON.stringify(layoutFailures));
        console.error('Mounted diagnostics:', await evaluate('window.cardNetwork'), JSON.stringify((await durable(s.id)).draft));
        console.error(await browser('snapshot', '-i'));
        throw error;
    }
    finally {
        try {
            await browser('close');
        }
        finally {
            await peer.close();
            mount = null;
            publicSlugs = null;
        }
    }
}, 120000);
