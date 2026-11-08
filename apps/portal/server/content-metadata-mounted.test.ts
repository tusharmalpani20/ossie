import { afterAll, beforeAll, expect, test } from 'bun:test';
import { resolve } from 'node:path';
import { createHash } from 'node:crypto';
import { mkdtemp, rm } from 'node:fs/promises';
import sharp from 'sharp';
import * as Y from 'yjs';
import { HocuspocusProvider, HocuspocusProviderWebsocket } from '@hocuspocus/provider';
import { decodeDraft } from '@ossie/shared';
import { createHttpFixture, type Client } from './http-test-fixture';
import { createCollaboration } from './collaboration';
import { createApi } from './api';
// Explicit native acceptance: build the portal, then run with
// OSSIE_BROWSER_ACCEPTANCE=1 bun --env-file=.env.local test apps/portal/server/content-metadata-mounted.test.ts
// Requires agent-browser/Chromium and a disposable local PostgreSQL schema.
// Mounts the production editor and CSS; the surrounding App shell is excluded.
// Original delivery failure is a browser-only network fault; persistence stays real.
const browserAcceptance = Bun.env.OSSIE_BROWSER_ACCEPTANCE === '1';
const nativeTest = browserAcceptance ? test : test.skip;
let root: string, fixture: ReturnType<typeof createHttpFixture>;
let mount: {
    receipt: unknown;
    actorId: string;
    cookie: string;
} | null = null;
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
            if (path === '/mount')
                return new Response('<!doctype html><html><head><meta name="viewport" content="width=device-width, initial-scale=1"><link rel="stylesheet" href="/mount.css"></head><body style="padding:24px"><main id="root"></main><script type="module" src="/mount.js"></script></body></html>', { headers: { 'Content-Type': 'text/html', 'Set-Cookie': mount!.cookie } });
            if (path === '/mount.css')
                return Response.redirect(`/assets/${stylePath.split('/').at(-1)}`, 302);
            if (/^\/assets\/[a-zA-Z0-9_.-]+$/.test(path))
                return new Response(Bun.file(resolve('apps/portal/dist', path.slice(1))));
            if (/^\/brand\/[a-zA-Z0-9_.-]+$/.test(path))
                return new Response(Bun.file(resolve('apps/portal/public', path.slice(1))));
            if (path === '/mount.js')
                return new Response(browserBundle, { headers: { 'Content-Type': 'text/javascript' } });
            if (path === '/mount/bootstrap')
                return Response.json({ receipt: mount!.receipt, actorId: mount!.actorId });
            return path.startsWith('/api/collaboration/')
                ? service.adapter.handleUpgrade(req, listener) : api(req);
        } });
    service = await createCollaboration(fixture.db, server.url.origin, { storageRoot: root });
    api = createApi(fixture.db, server.url.origin, { storageRoot: root }, service);
}
beforeAll(async () => {
    if (!browserAcceptance)
        return;
    root = await mkdtemp('/tmp/ossie-metadata-mounted-108-');
    fixture = createHttpFixture({ storageRoot: root }, { schemaPrefix: 'ossie_metadata_mount' });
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
    console.info('Closed metadata fixture:', JSON.stringify({ schema: fixture?.schema, storageRoot: root }));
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
    const closed = () => { if (!disposing)
        prematureCloses++; };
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
            console.info('Intentional metadata provider disposal:', JSON.stringify({ contentId: id, clientId: doc.clientID }));
            provider.destroy();
            websocket.destroy();
            doc.destroy();
            await Bun.sleep(20);
        } };
}
function canonical(doc: Y.Doc) { return decodeDraft(Y.encodeStateAsUpdate(doc)); }
const browserSession = `ossie-metadata-${crypto.randomUUID().slice(0, 8)}`;
async function browser(...args: string[]) {
    const process = Bun.spawn(['agent-browser', '--session', browserSession, ...args], { stdout: 'pipe', stderr: 'pipe' });
    const [stdout, stderr, code] = await Promise.all([new Response(process.stdout).text(), new Response(process.stderr).text(), process.exited]);
    if (code)
        throw new Error(`Mounted browser command failed: ${args[0]}${args[0]==='wait'?' '+args.slice(1).join(' '):''}: ${stderr || stdout}`);
    return stdout;
}
async function evaluate(code: string) {
    const output = await browser('eval', '-b', Buffer.from(code).toString('base64'));
    return JSON.parse(output);
}
async function buildHarness() {
    const entry = `${root}/metadata.ts`, repo = resolve('.');
    await Bun.write(entry, `import React from '${repo}/apps/portal/node_modules/react/index.js';
import {createRoot} from '${repo}/apps/portal/node_modules/react-dom/client.js';
import {DraftEditor} from '${repo}/apps/portal/src/DraftEditor.tsx';
const bootstrap=await(await fetch('/mount/bootstrap')).json();
createRoot(document.getElementById('root')).render(React.createElement(DraftEditor,{receipt:bootstrap.receipt,actorUserId:bootstrap.actorId,onBack:()=>{window.metadataLeft=true},onHistory:()=>{window.metadataHistory=true},onAccessLost:()=>{window.metadataDenied=true}}));`);
    const result = await Bun.build({ entrypoints: [entry], target: 'browser', define: { 'process.env.NODE_ENV': '"development"' } });
    if (!result.success)
        throw new AggregateError(result.logs, 'Metadata harness build failed');
    browserBundle = await result.outputs.find(o => o.path.endsWith('.js'))!.text();
    stylePath = [...new Bun.Glob('apps/portal/dist/assets/index-*.css').scanSync('.')][0]!;
    if (!stylePath)
        throw new Error('Build portal before mounted acceptance.');
}
async function setup(kind: 'document' | 'demo') {
    const label = `metadata-mounted-${kind}`, actor = await fixture.signup(label), org = await fixture.organization(actor.client, label);
    const project = await fixture.request(`/api/organizations/${org}/projects`, actor.client, { name: label, slug: label });
    expect(project.status).toBe(201);
    const projectId = project.data.project.id as string, peer = await fixture.signup(`${label}-peer`);
    await fixture.db`INSERT INTO organization_memberships(organization_id,user_id,role) VALUES(${org},${peer.userId},'member')`;
    expect((await fixture.request(`/api/projects/${projectId}/members`, actor.client, { userId: peer.userId })).status).toBe(200);
    const content = await fixture.request(`/api/projects/${projectId}/contents`, actor.client, { operationId: crypto.randomUUID(), kind, title: `Mounted ${kind}`, summary: 'Original summary' });
    expect(content.status).toBe(201);
    const id = content.data.content.id as string;
    const bytes = await sharp({ create: { width: 80, height: 48, channels: 4, background: 'purple' } }).png().toBuffer();
    const response = await fetch(`${fixture.origin}/api/projects/${projectId}/media/uploads/${crypto.randomUUID()}?filename=metadata-cover.png`, { method: 'POST', headers: { cookie: actor.client.cookie, origin: fixture.origin, 'Content-Type': 'image/png' }, body: bytes });
    expect(response.status).toBe(201);
    const asset = (await response.json()).asset;
    return { actor, peer, id, projectId, asset, bytes };
}
async function click(name: string) {
    await browser('wait','--fn',"document.getAnimations().every(animation=>animation.playState!=='running'||!Number.isFinite(animation.effect?.getTiming().iterations))");
    if (['Choose image','Remove cover'].includes(name) && !await evaluate("!!document.querySelector('[role=dialog]')")) await click(await evaluate("!!document.querySelector('.document-draft-editor')")?'Document settings':'Demo details');
    const outsideSettings = await evaluate(`(()=>{const dialog=document.querySelector('[role=dialog].document-editor-inspector');return !!dialog&&!Array.from(dialog.querySelectorAll('button')).some(button=>(button.getAttribute('aria-label')||button.textContent.trim())===${JSON.stringify(name)})})()`);
    if (outsideSettings) {
        const lines=(await browser('snapshot','-i','-s','[role=dialog]')).split('\n');
        const footer=lines.filter(line=>line.includes('button \"Close\"')).at(-1), ref=footer?.match(/\bref=(\w+)/)?.[1];
        if(!ref)throw Error('Document settings footer Close is missing');
        await browser('click',`@${ref}`); await browser('wait','--fn',"!document.querySelector('[role=dialog]')");
    }
    await browser('wait','--fn',`Array.from(document.querySelectorAll('button')).some(button=>(button.getAttribute('aria-label')||button.textContent.trim())===${JSON.stringify(name)}&&!button.disabled&&button.getClientRects().length)`);
    const line=(await browser('snapshot','-i')).split('\n').find(line=>line.includes(`button \"${name}\"`)),ref=line?.match(/\bref=(\w+)/)?.[1];
    if(!ref)throw Error(`Current metadata button missing: ${name}`);
    await browser('click',`@${ref}`);
}
async function fill(label: string, value: string) {
    const hiddenDocumentSettings = await evaluate(`!!document.querySelector('.document-draft-editor')&&!Array.from(document.querySelectorAll('label,[aria-label]')).some(element=>(element.getAttribute('aria-label')||element.textContent.trim())===${JSON.stringify(label)}&&element.getClientRects().length)`);
    if (hiddenDocumentSettings) await click('Document settings');
    await browser('snapshot', '-i'); await browser('find', 'label', label, 'fill', value);
}
async function addTag(value: string) {
    await fill('New tag',value); await browser('press','Enter');
    expect(await evaluate("document.activeElement?.getAttribute('aria-label')==='New tag'&&document.activeElement.value===''")).toBe(true);
}
async function saved() { await browser('wait', '--text', 'All changes saved'); }
async function durable(id: string) { const row = (await fixture.db`SELECT encoded_state,projection,revision FROM content_drafts WHERE content_id=${id}`)[0]; return { draft: decodeDraft(new Uint8Array(row.encoded_state)), row }; }
async function widths(kind: string, phase: string) { for (const [w, h, name] of [[1280, 800, 'desktop'], [390, 844, 'narrow']] as const) {
    await browser('set', 'viewport', String(w), String(h));
    await browser('screenshot', `/tmp/${browserSession}-${kind}-${phase}-${name}.png`, '--full');
    expect(await evaluate('document.documentElement.scrollWidth<=innerWidth')).toBe(true);
} await browser('set', 'viewport', '1280', '800'); }
for (const kind of ['document', 'demo'] as const)
    nativeTest(`${kind}: authenticated mounted metadata Apply and actor history preserve durable peer work`, async () => {
        const s = await setup(kind);
        mount = { receipt: (await fixture.request(`/api/contents/${s.id}`, s.actor.client)).data, actorId: s.actor.userId, cookie: s.actor.client.cookie };
        const peer = connect(s.peer.client, s.id);
        try {
            await peer.ready();
            await browser('open', `${server.url.origin}/mount`);
            await saved();
            if (kind === 'demo')
                await click('Demo details');
            if (kind === 'document') {
                await fill('Language', 'bad_language');
                // Compact tags validate each chip separately; invalid language still blocks Save.
                await addTag('duplicate');
                await click('Save details');
                await browser('wait', '--fn', "document.activeElement?.getAttribute('aria-invalid')==='true'");
                expect(await evaluate("document.activeElement.value")).toBe('bad_language');
                await widths(kind, 'invalid');
                await click('Cancel details changes');
                await browser('wait', '--fn', "document.activeElement?.value==='en'");
                await fill('Language', 'hi-IN');
                await addTag('भारत'); await addTag('Literal <tag>');
                expect((await durable(s.id)).draft).toMatchObject({ locale: 'en', tags: [] });
                expect(await evaluate("document.querySelector('button[aria-label=\"Undo\"]').disabled")).toBe(true);
                expect(await evaluate("document.querySelector('[aria-label=\"More Document actions\"]')===null")).toBe(true);
                expect(await evaluate("document.querySelector('button[aria-label=\"Back to saved Draft\"]').disabled")).toBe(true);
                await widths(kind, 'local');
                await click('Save details');
                await saved();
                await waitFor(() => canonical(peer.doc).kind === 'document' && (canonical(peer.doc) as any).locale === 'hi-IN', 'metadata peer ACK');
                expect((await durable(s.id)).draft).toMatchObject({ locale: 'hi-IN', tags: ['भारत', 'Literal <tag>'] });
                await click('Undo');
                await saved();
                await waitFor(() => (canonical(peer.doc) as any).locale === 'en', 'metadata Undo');
                await click('Redo');
                await saved();
                await waitFor(() => (canonical(peer.doc) as any).locale === 'hi-IN', 'metadata Redo');
                await fill('Language', 'fr');
                peer.doc.transact(() => peer.doc.getMap('draft').set('locale', 'de'));
                peer.provider.flushPendingUpdates();
                await waitFor(() => !peer.provider.hasUnsyncedChanges, 'peer locale ACK');
                await browser('wait', '--text', 'Current metadata changed');
                expect(await evaluate("Array.from(document.querySelectorAll('button')).find(b=>b.getAttribute('aria-label')==='Save details').disabled")).toBe(true);
                expect((await durable(s.id)).draft).toMatchObject({ locale: 'de' });
                await widths(kind, 'stale');
                await click('Review current metadata');
                await click('Save details');
                await saved();
                await waitFor(() => (canonical(peer.doc) as any).locale === 'fr', 'reviewed metadata ACK');
                await fill('Icon emoji', '👩🏽‍💻');
                expect((await durable(s.id)).draft).toMatchObject({ icon: null });
                await click('Save icon');
                await saved();
                await waitFor(() => (canonical(peer.doc) as any).icon === '👩🏽‍💻', 'icon peer ACK');
                await click('Undo');
                await saved();
                await waitFor(() => (canonical(peer.doc) as any).icon === null, 'icon Undo');
                await click('Redo');
                await saved();
                await waitFor(() => (canonical(peer.doc) as any).icon === '👩🏽‍💻', 'icon Redo');
            }
            for (const [w, h] of [[1280, 800], [390, 844]]) {
                await browser('set', 'viewport', String(w), String(h));
                if(kind==='document')await click('Document settings');
                await click('Choose image');
                await browser('wait', '--text', 'Choose this image');
                await browser('press','Escape');
                await browser('wait', '--fn', "document.activeElement?.getAttribute('data-cover-control')==='choose'");
                expect(await evaluate("document.activeElement.textContent.trim()")).toBe('Choose image');
            }
            await browser('set', 'viewport', '1280', '800');
            await click('Choose image');
            await browser('wait', '--text', 'Choose this image');
            const originalRoute = `${server.url.origin}/api/projects/${s.projectId}/media/${s.asset.id}/original*`;
            await browser('network', 'route', originalRoute, '--abort');
            await browser('find', 'role', 'button', 'click', '--name', 'metadata-cover.png');
            await browser('wait', '--text', 'Unsaved cover changes');
            await fill('Cover description', 'Purple original cover');
            expect((await durable(s.id)).draft.cover).toBeNull();
            await browser('wait', '--text', 'Cover image unavailable. Your proposal is retained.');
            expect(await evaluate(`Array.from(document.querySelectorAll('button')).find(b=>(b.getAttribute('aria-label')||b.textContent.trim())===${JSON.stringify('Save cover')}).disabled`)).toBe(true);
            await widths(kind, 'cover-failed');
            await browser('wait','--fn',"Array.from(document.querySelectorAll('button')).some(button=>button.textContent.trim()==='Retry cover image'&&!button.disabled)");
            await browser('network', 'unroute', originalRoute);
            await click('Retry cover image');
            await widths(kind, 'cover-local');
            await browser('wait', '--fn', `!Array.from(document.querySelectorAll('button')).find(b=>(b.getAttribute('aria-label')||b.textContent.trim())===${JSON.stringify('Save cover')}).disabled`);
            await click('Save cover');
            await saved();
            await waitFor(() => canonical(peer.doc).cover?.altText === 'Purple original cover', 'cover peer ACK');
            expect((await durable(s.id)).draft.cover).toEqual({ assetId: s.asset.id, altText: 'Purple original cover' });
            const summary = peer.doc.getMap('draft').get('summary') as Y.Text;
            peer.doc.transact(() => { summary.delete(0, summary.length); summary.insert(0, 'Independent peer summary'); });
            peer.provider.flushPendingUpdates();
            await waitFor(() => !peer.provider.hasUnsyncedChanges, 'peer summary ACK');
            await browser('wait', '--fn', "Array.from(document.querySelectorAll('textarea')).some(t=>t.value==='Independent peer summary')");
            await click('Undo');
            await saved();
            await waitFor(() => canonical(peer.doc).cover === null, 'cover Undo');
            expect((await durable(s.id)).draft.summary).toBe('Independent peer summary');
            await click('Redo');
            await saved();
            await waitFor(() => canonical(peer.doc).cover?.assetId === s.asset.id, 'cover Redo');
            await click('Remove cover');
            expect((await durable(s.id)).draft.cover?.assetId).toBe(s.asset.id);
            await click('Save cover');
            await saved();
            await waitFor(() => canonical(peer.doc).cover === null, 'cover Clear ACK');
            const clearedReferences = await fixture.db`SELECT reference_kind FROM media_references WHERE asset_id=${s.asset.id}`;
            expect(clearedReferences.filter((r: any) => r.reference_kind === 'draft')).toHaveLength(0);
            expect(clearedReferences.filter((r: any) => r.reference_kind === 'history')).toHaveLength(3);
            expect((await fixture.request(`/api/projects/${s.projectId}/media/${s.asset.id}`, s.actor.client)).data.canDelete).toBe(false);
            await click('Undo');
            await saved();
            await waitFor(() => canonical(peer.doc).cover?.assetId === s.asset.id, 'clear Undo');
            await widths(kind, 'saved');
            const final = await durable(s.id);
            expect(final.draft).toEqual(canonical(peer.doc));
            expect(final.row.projection).toEqual(final.draft);
            const history = await fixture.db`SELECT h.encoded_state,h.projection,a.actor_id::text,a.summary FROM content_history h JOIN audit_events a ON a.id=h.audit_event_id WHERE h.content_id=${s.id} ORDER BY h.revision`;
            expect(history.length).toBe(kind === 'document' ? 15 : 7);
            for (const h of history)
                expect(decodeDraft(new Uint8Array(h.encoded_state))).toEqual(h.projection);
            expect(history.some((h: any) => h.actor_id === s.peer.userId)).toBe(true);
            expect(history.filter((h: any) => h.summary.changes?.cover === true).length).toBeGreaterThan(0);
            const refs = await fixture.db`SELECT reference_kind,reference_id::text FROM media_references WHERE asset_id=${s.asset.id}`;
            expect(refs.filter((r: any) => r.reference_kind === 'draft')).toHaveLength(1);
            expect(refs.filter((r: any) => r.reference_kind === 'history')).toHaveLength(4);
            const original = await fetch(`${server.url.origin}/api/projects/${s.projectId}/media/${s.asset.id}/original`, { headers: { cookie: s.actor.client.cookie } });
            expect(original.status).toBe(200);
            expect(createHash('sha256').update(Buffer.from(await original.arrayBuffer())).digest('hex')).toBe(createHash('sha256').update(s.bytes).digest('hex'));
            expect(peer.prematureCloses()).toBe(0);
        }
        catch (error) {
            console.error(await browser('snapshot', '-i'));
            console.error('Metadata failure controls', await evaluate(`(()=>{const button=[...document.querySelectorAll('button')].find(b=>b.getAttribute('aria-label')==='Save details'),language=document.querySelector('.draft-metadata-editor input[id$="-locale"]');return {active:document.activeElement?.getAttribute('aria-label')||document.activeElement?.tagName,save:button?{type:button.type,disabled:button.disabled,form:button.form?.className}:null,language:language?{value:language.value,invalid:language.getAttribute('aria-invalid'),form:language.form?.className}:null,errors:[...document.querySelectorAll('[role=alert]')].map(e=>e.textContent)}})()`));
            throw error;
        }
        finally {
            try {
                await browser('close');
            }
            finally {
                await peer.close();
                mount = null;
            }
        }
    }, 90000);
