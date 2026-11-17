import {isDedicatedTestDatabasePath,isDedicatedTestDatabasePort} from './test-database-target';
import { afterAll, beforeAll, expect, test } from 'bun:test';
import { createHash, randomBytes } from 'node:crypto';
import { mkdtemp, rm } from 'node:fs/promises';
import { resolve, join } from 'node:path';
import sharp from 'sharp';
import * as Y from 'yjs';
import { HocuspocusProvider, HocuspocusProviderWebsocket } from '@hocuspocus/provider';
import { decodeDraft, documentEmbedSnippet } from '@ossie/shared';
import { createHttpFixture, type Client } from './http-test-fixture';
import { createCollaboration } from './collaboration';
import { createApi } from './api';
import { runFreshSourceProcess } from './fresh-source-process';
import { observeBrowserZoomProfile, retireBrowserZoomProfile, type BrowserProcessIdentity } from './browser-zoom-fixture';

// Opt-in real SQL/HTTP/native-browser acceptance. Build the portal first, then:
// OSSIE_BROWSER_ACCEPTANCE=1 bun --env-file=.env.local test apps/portal/server/demo-mixed-embed-mounted.test.ts
// Only the production public reader is mounted; the App/Share shell and installed
// extension are excluded. No fake persistence, media delivery or analytics transport.
const enabled = Bun.env.OSSIE_BROWSER_ACCEPTANCE === '1';
const nativeTest = enabled ? test : test.skip;
const browserSession = `ossie-mixed-crop183-${crypto.randomUUID().slice(0, 8)}`;
const hash = (value: string | Uint8Array) => createHash('sha256').update(value).digest('hex');
let root = '', evidence = '', bundle = '', style = '', snippet = '';
let profile='',started=false,identities:BrowserProcessIdentity[]=[];
let slugs: { orgSlug: string; projectSlug: string; linkSlug: string };
let fixture: ReturnType<typeof createHttpFixture>;
let service: Awaited<ReturnType<typeof createCollaboration>>;
let server: ReturnType<typeof Bun.serve>;
let connection: ReturnType<typeof connect> | undefined;
const analyticsRequests: { body: unknown; status: number }[] = [];
let mediaReads = 0;

async function browser(...args: string[]) {
    started=true;
    const result=await runFreshSourceProcess({command:['agent-browser','--session',browserSession,...args],cwd:process.cwd(),env:{PATH:Bun.env.PATH!},deadlineMs:30_000,maxBytes:2*1024*1024});
    if(result.exit)throw Error(`Owned browser ${args[0]} failed: ${result.stderr||result.stdout}`);
    return result.stdout;
}
async function evaluate(code: string) {
    // Native frame selection scopes snapshots/actions; eval remains in the host.
    // Read the owned same-origin iframe explicitly, without synthetic gestures.
    const scoped = `(async()=>{const document=globalThis.document.querySelector('#mixed-frame')?.contentDocument??globalThis.document;const innerWidth=document.defaultView.innerWidth;return await (${code})})()`;
    return JSON.parse(await browser('eval', '-b', Buffer.from(scoped).toString('base64')));
}
async function focusNamed(name: string) {
    // Traverse the actual iframe tab order. Some passive AX image nodes have no
    // snapshot ref; a native Tab reaches their existing tabindex without eval focus.
    for (let count = 0; count < 20; count++) {
        await browser('press', 'Tab');
        if (await evaluate('document.activeElement?.getAttribute("aria-label")??document.activeElement?.textContent?.trim()') === name) return;
    }
    await Bun.write(join(evidence, 'current-snapshot.txt'), await browser('snapshot'));
    throw Error(`Public target not reached by native Tab: ${name}`);
}
async function wait(check: () => boolean | Promise<boolean>, label: string) {
    const deadline = Date.now() + 8000;
    while (!await check()) { if (Date.now() > deadline) throw Error(`Timed out: ${label}`); await Bun.sleep(20); }
}
async function request(path: string, client: Client = { cookie: '' }, body?: object) {
    const response = await fetch(server.url.origin + path, { method: body ? 'POST' : 'GET', signal: AbortSignal.timeout(8000),
        headers: { cookie: client.cookie, ...(body ? { origin: server.url.origin, 'content-type': 'application/json' } : {}) },
        ...(body ? { body: JSON.stringify(body) } : {}) });
    const cookie = response.headers.get('set-cookie'); if (cookie) client.cookie = cookie.split(';')[0]!;
    return { status: response.status, data: await response.json() };
}
async function extension(path: string, credential: string, body: object) {
    const response = await fetch(server.url.origin + '/api/extension' + path, { method: 'POST', signal: AbortSignal.timeout(8000),
        headers: { authorization: `Bearer ${credential}`, 'content-type': 'application/json' }, body: JSON.stringify(body) });
    return { status: response.status, data: await response.json() };
}
function connect(client: Client, id: string) {
    const Socket = WebSocket as unknown as new (url: string, options: { headers: Record<string, string> }) => WebSocket;
    class AuthSocket extends Socket { constructor(url: string) { super(url, { headers: { cookie: client.cookie, origin: server.url.origin } }); } }
    const socket = new HocuspocusProviderWebsocket({ url: server.url.origin.replace('http:', 'ws:') + `/api/collaboration/${id}/1`,
        WebSocketPolyfill: AuthSocket, maxAttempts: 1, delay: 10, minDelay: 10, jitter: false });
    const doc = new Y.Doc({ gc: false });
    const provider = new HocuspocusProvider({ websocketProvider: socket, name: `draft:${id}:1`, document: doc, token: '', flushDelay: false });
    provider.attach();
    return { doc, provider, async ready() { await wait(() => provider.isSynced && !provider.hasUnsyncedChanges, 'native provider synced'); },
        async close() { provider.destroy(); socket.destroy(); doc.destroy(); await Bun.sleep(20); } };
}
async function durable(id: string) {
    const row = (await fixture.db`SELECT encoded_state,projection,revision FROM content_drafts WHERE content_id=${id}`)[0]!;
    const draft = decodeDraft(new Uint8Array(row.encoded_state)); if (draft.kind !== 'demo') throw Error('Expected real Demo');
    expect(draft).toEqual(row.projection); return { row, draft };
}
async function pins(id: string) {
    // JSON row snapshots avoid asserting writes from reads based only on counts.
    const rows = {
        content: await fixture.db`SELECT to_jsonb(c)::text AS row FROM contents c WHERE id=${id}`,
        draft: await fixture.db`SELECT to_jsonb(d)::text AS row FROM content_drafts d WHERE content_id=${id}`,
        history: await fixture.db`SELECT to_jsonb(h)::text AS row FROM content_history h WHERE content_id=${id} ORDER BY revision`,
        audit: await fixture.db`SELECT to_jsonb(a)::text AS row FROM audit_events a WHERE target_id=${id} ORDER BY id`,
        publications: await fixture.db`SELECT to_jsonb(p)::text AS row FROM demo_publications p WHERE content_id=${id} ORDER BY id`,
        media: await fixture.db`SELECT to_jsonb(m)::text AS row FROM media_assets m ORDER BY id`,
        claims: await fixture.db`SELECT to_jsonb(m)::text AS row FROM media_references m ORDER BY reference_kind,reference_id,asset_id`,
        cropOperations:await fixture.db`SELECT to_jsonb(o)::text AS row FROM demo_screen_crop_operations o WHERE content_id=${id} ORDER BY revision`,
        links:await fixture.db`SELECT to_jsonb(l)::text AS row FROM demo_links l WHERE content_id=${id} ORDER BY id`,
    };
    return JSON.parse(JSON.stringify(rows));
}

beforeAll(async () => {
    if (!enabled) return;
    let target: URL; try { target = new URL(Bun.env.DATABASE_URL ?? ''); } catch { throw Error('Require approved local test database.'); }
    if (!['postgres:', 'postgresql:'].includes(target.protocol) || target.hostname !== '127.0.0.1' || !isDedicatedTestDatabasePort(target.port) || !isDedicatedTestDatabasePath(target.pathname)||target.search||target.hash)
        throw Error('Mixed Embed acceptance requires exact approved local database.');
    root = await mkdtemp('/tmp/ossie-mixed-embed-114-');
    evidence = await mkdtemp('/tmp/ossie-mixed-embed-evidence-114-');
    fixture = createHttpFixture({ storageRoot: join(root, 'media') }, { schemaPrefix: 'ossie_demo_crop183_public' });
    await fixture.setup();
    const repo = resolve('.'), entry = join(root, 'reader.tsx');
    await Bun.write(entry, `import React from '${repo}/apps/portal/node_modules/react/index.js';
import {createRoot} from '${repo}/apps/portal/node_modules/react-dom/client.js';
import {PublicLinkReader} from '${repo}/apps/portal/src/PublicLinkReader.tsx';
const slugs=await(await fetch('/fixture/slugs')).json();createRoot(document.getElementById('root')).render(React.createElement(PublicLinkReader,slugs));`);
    const built = await Bun.build({ entrypoints: [entry], target: 'browser', define: { 'process.env.NODE_ENV': '"development"' } });
    if (!built.success) throw new AggregateError(built.logs, 'Mixed Embed browser build failed');
    bundle = await built.outputs.find(o => o.path.endsWith('.js'))!.text();
    style = [...new Bun.Glob('apps/portal/dist/assets/index-*.css').scanSync('.')][0]!;
    if (!style) throw Error('Build portal before mounted acceptance.');
    let api: ReturnType<typeof createApi>;
    const websocket = { open: (...args: any[]) => (service.adapter.websocket.open as any)(...args),
        message: (...args: any[]) => (service.adapter.websocket.message as any)(...args),
        close: (...args: any[]) => (service.adapter.websocket.close as any)(...args) };
    server = Bun.serve({ hostname: '127.0.0.1', port: 0, websocket, async fetch(req, listener) {
        const path = new URL(req.url).pathname;
        if (path === '/fixture/host') return new Response(`<!doctype html><html><head><meta name="viewport" content="width=device-width,initial-scale=1"></head><body style="margin:0">${snippet}</body></html>`, { headers: { 'content-type': 'text/html' } });
        if (path === '/fixture/slugs') return Response.json(slugs);
        if (path.endsWith('/share/mixed-flow')) return new Response('<!doctype html><html><head><meta name="viewport" content="width=device-width,initial-scale=1"><link rel="stylesheet" href="/fixture/style"></head><body style="margin:0"><div id="root"></div><script type="module" src="/fixture/reader.js"></script></body></html>', { headers: { 'content-type': 'text/html' } });
        if (path === '/fixture/reader.js') return new Response(bundle, { headers: { 'content-type': 'text/javascript' } });
        if (path === '/fixture/style') return Response.redirect('/assets/' + style.split('/').at(-1), 302);
        if (/^\/assets\/[\w.-]+$/.test(path)) return new Response(Bun.file(resolve('apps/portal/dist', path.slice(1))));
        if (/^\/brand\/[\w.-]+$/.test(path)) return new Response(Bun.file(resolve('apps/portal/public', path.slice(1))));
        if (path.includes('/media/')) mediaReads++;
        if (path.startsWith('/api/collaboration/')) return service.adapter.handleUpgrade(req, listener);
        const tracked = path.endsWith('/analytics') && req.method === 'POST';
        const body = tracked ? await req.clone().json() : null;
        const response = await api(req);
        if (tracked) analyticsRequests.push({ body, status: response.status });
        return response;
    } });
    service = await createCollaboration(fixture.db, server.url.origin, { storageRoot: join(root, 'media') });
    api = createApi(fixture.db, server.url.origin, { storageRoot: join(root, 'media') }, service);
});
afterAll(async () => {
    if (!enabled) return;
    try {try{if(started)await browser('close');}finally{if(profile){await retireBrowserZoomProfile(profile,identities,evidence,'cropPublic183');await rm(profile,{recursive:true});}}}
    finally { try { await connection?.close(); }
        finally { try { await service?.close(); }
            finally { server?.stop(true); try { await fixture?.teardown(); }
                finally { if (root) await rm(root, { recursive: true, force: true }); } } } }
    console.info('Mixed Embed owned cleanup', JSON.stringify({ schema: fixture?.schema, mediaRoot: root, browserSession, profile, evidence }));
});

nativeTest('captured mixed screenshot Crop publishes immutable source geometry into an iframe; only visible CTA Finish completes', async () => {
    const owner = { cookie: '' };
    const signup = await request('/api/auth/signup', owner, { name: 'Mixed author', email: 'mixed114@example.test', password: 'synthetic-password-123', confirmation: 'synthetic-password-123' });
    expect(signup.status).toBe(201);
    const org = await request('/api/organizations', owner, { name: 'Mixed workspace', slug: 'mixed-org' }); expect(org.status).toBe(201);
    const project = await request(`/api/organizations/${org.data.activeOrganizationId}/projects`, owner, { name: 'Mixed project', slug: 'mixed-project' }); expect(project.status).toBe(201);
    const projectId = project.data.project.id as string;
    const discovery = await request('/.well-known/ossie'); expect(discovery.status).toBe(200);
    const instanceId = discovery.data.instance.id, credential = randomBytes(32).toString('base64url'), code = randomBytes(32).toString('base64url'), verifier = randomBytes(32).toString('base64url');
    expect((await request('/api/extension/authorizations', owner, { instanceId, operationId: crypto.randomUUID(), code, codeChallenge: createHash('sha256').update(verifier).digest('base64url'), credentialDigest: hash(credential) })).status).toBe(201);
    expect((await extension('/session/exchange', credential, { instanceId, code, codeVerifier: verifier, credential })).status).toBe(201);
    const start = await extension(`/projects/${projectId}/capture-sessions`, credential, { operationId: crypto.randomUUID(), kind: 'demo' }); expect(start.status).toBe(201);
    const sessionId = start.data.captureSession.id;
    const svg = '<svg width="1280" height="800" xmlns="http://www.w3.org/2000/svg"><rect width="1280" height="800" fill="#f4f0ff"/><rect width="240" height="800" fill="#241650"/><text x="280" y="90" font-size="32">Project workspace</text><rect x="280" y="140" width="940" height="580" rx="12" fill="white"/><text x="320" y="200" font-size="24">Review your setup</text></svg>';
    const bytes = await sharp(Buffer.from(svg)).png().toBuffer();
    const form = new FormData(); form.set('screenshot', new File([new Uint8Array(bytes)], 'mixed.png', { type: 'image/png' }));
    form.set('metadata', JSON.stringify({ instruction: 'Captured instruction', pageTitle: 'Project workspace', sourceUrl: 'https://example.test/workspace', viewport: { width: 1280, height: 800 }, click: { x: .25, y: .25 }, target: { tag: 'button', role: 'button' }, capturedAt: new Date().toISOString() }));
    const uploadResponse = await fetch(`${server.url.origin}/api/extension/capture-sessions/${sessionId}/actions/${crypto.randomUUID()}`, { method: 'POST', headers: { authorization: `Bearer ${credential}` }, body: form }); expect(uploadResponse.status).toBe(201);
    const uploaded = await uploadResponse.json(), assetId = uploaded.asset.id as string;
    const finish = await extension(`/capture-sessions/${sessionId}/finish`, credential, { operationId: crypto.randomUUID(), revision: 2, destination: { type: 'new', kind: 'demo' }, title: 'Mixed screenshot walkthrough', summary: 'Read the explanation, then explicitly Finish.', actions: [{ actionId: uploaded.action.id, instruction: 'Captured instruction', altText: 'Synthetic project workspace' }] }); expect(finish.status).toBe(201);
    const id = finish.data.content.id as string;
    connection = connect(owner, id); await connection.ready();
    let saved = await durable(id); const screen = saved.draft.chapters[0]!.screens[0]!, guide = screen.overlays[0]!;
    expect(guide.type).toBe('guide');
    let previous = guide.id;
    async function create(kind: string, field: string, value: object) {
        const result = await request(`/api/contents/${id}/demo-${kind}-operations/${crypto.randomUUID()}`, owner,
            { generation: 1, action: 'create', [`${field}Id`]: null, [field]: value, placement: { screenId: screen.id, previousOverlayId: previous, nextOverlayId: null }, expectedRevision: saved.row.revision, sourceOperationId: null, expectedOperationId: null });
        expect(result.status).toBe(200); previous = result.data.operation[`${field}Id`]; saved = await durable(id); return previous;
    }
    const initial = { rect: { x: .6, y: .7, width: .3, height: .12 }, destination: { type: 'next' }, style: 'primary' };
    const ctaId = await create('cta', 'cta', { title: 'Finish', accessibleText: 'Finish this mixed walkthrough', ...initial });
    const highlightId = await create('highlight', 'highlight', { title: 'Passive highlighted target', tooltip: 'Read this explanation without completing the Demo.', rect: { x: .1, y: .52, width: .25, height: .12 }, style: 'outline', intensity: 'medium', color: 'primary' });
    const noteId = await create('text-note', 'note', { title: 'Passive text caption', rect: { x: .58, y: .08, width: .34, height: .3 } });
    const change = await request(`/api/contents/${id}/demo-cta-save-operations/${crypto.randomUUID()}`, owner,
        { generation: 1, action: 'change', ctaId, before: initial, after: { ...initial, destination: { type: 'finish' } }, expectedRevision: saved.row.revision, sourceOperationId: null, expectedOperationId: null }); expect(change.status).toBe(200);
    await wait(() => decodeDraft(Y.encodeStateAsUpdate(connection!.doc)).kind === 'demo' && (connection!.doc.getMap('draft').get('overlays') as Y.Map<unknown>).has(noteId), 'semantic overlays delivered');
    await connection.ready();
    const note = (connection.doc.getMap('draft').get('overlays') as Y.Map<Y.Map<unknown>>).get(noteId)!;
    const paragraph = new Y.XmlElement('markdown'), text = new Y.XmlText(); text.insert(0, 'This explanation is passive. Use the explicit action to complete the walkthrough.'); paragraph.insert(0, [text]);
    const beforeNative = (await durable(id)).row.revision;
    connection.doc.transact(() => { const body = note.get('body') as Y.XmlFragment; body.delete(0, body.length); body.insert(0, [paragraph]); });
    await wait(async () => (await durable(id)).row.revision > beforeNative, 'native Text caption saved'); await connection.ready();
    saved = await durable(id);
    expect(saved.draft.chapters[0]!.screens[0]!.overlays.map(o => o.type)).toEqual(['guide', 'cta', 'highlight', 'text']);
    expect(saved.draft.chapters[0]!.screens[0]!.overlays[0]).toEqual(guide);
    // Both Publications use real review/commit routes. The earlier uncropped copy
    // is a conservation pin; Crop setup is semantic API authoring, not App buttons.
    const earlier=await request(`/api/contents/${id}/publication-operations/${crypto.randomUUID()}`,owner,{generation:1,revision:saved.row.revision,draftDigest:hash(JSON.stringify(saved.draft))});expect(earlier.status).toBe(200);
    const earlierId=earlier.data.operation.publication.id,earlierRows=await fixture.db`SELECT * FROM demo_publications WHERE id=${earlierId}`;
    const crop={x:.1,y:.1,width:.7,height:.7},beforeCrop=structuredClone(saved.draft),beforeScreen=beforeCrop.chapters[0]!.screens[0]!,cropId=crypto.randomUUID(),cropRevision=saved.row.revision;
    const cropped=await request(`/api/contents/${id}/demo-screen-crop-operations/${cropId}`,owner,{generation:1,action:'save',screenId:screen.id,expectedScreenDigest:hash(JSON.stringify(beforeScreen)),crop,expectedRevision:cropRevision,sourceOperationId:null,expectedOperationId:null});expect(cropped.status).toBe(200);
    await connection.ready();saved=await durable(id);const expected=structuredClone(beforeCrop);if('cardKind' in expected.chapters[0]!.screens[0]!)throw Error('Expected screenshot');expected.chapters[0]!.screens[0]!.crop=crop;
    expect(saved.row.revision).toBe(cropRevision+1);expect(saved.draft).toEqual(expected);
    expect(cropped.data.operation).toMatchObject({operationId:cropId,action:'save',screenId:screen.id,generation:1,revision:cropRevision+1,beforeDigest:hash(JSON.stringify(beforeScreen)),afterDigest:hash(JSON.stringify(expected.chapters[0]!.screens[0]!)),sourceOperationId:null,history:{before:beforeScreen,after:expected.chapters[0]!.screens[0]!}});
    expect(await fixture.db`SELECT * FROM demo_publications WHERE id=${earlierId}`).toEqual(earlierRows);
    const review=await request(`/api/contents/${id}/publication-review`,owner);expect(review.status).toBe(200);expect(review.data.readiness.ready).toBe(true);expect(review.data.readiness.issues).toEqual([]);expect(review.data.draft).toEqual(saved.draft);
    const publish = await request(`/api/contents/${id}/publication-operations/${crypto.randomUUID()}`, owner, { generation: 1, revision: saved.row.revision, draftDigest: hash(JSON.stringify(saved.draft)) }); expect(publish.status).toBe(200);
    const publicationId = publish.data.operation.publication.id;
    expect(publish.data.operation.publication).toMatchObject({ screenCount: 1, overlayCount: 4, mediaCount: 1 });
    const link = await request(`/api/contents/${id}/link-operations/${crypto.randomUUID()}`, owner, { publicationId, name: 'Mixed Embed', slug: 'mixed-flow', expiresAt: null }); expect(link.status).toBe(200);
    const linkId = link.data.operation.link.id;
    slugs = { orgSlug: 'mixed-org', projectSlug: 'mixed-project', linkSlug: 'mixed-flow' };
    const path = '/api/public/links/mixed-org/mixed-project/mixed-flow';
    const publicCopy = await request(path); expect(publicCopy.status).toBe(200); expect(publicCopy.data.draft).toEqual(saved.draft);
    const privateCopy=await request(`/api/contents/${id}/publications/${publicationId}`,owner);expect(privateCopy.status).toBe(200);expect(privateCopy.data.draft).toEqual(saved.draft);
    expect((await request(`/api/contents/${id}/publications/${earlierId}`,owner)).data.draft).toEqual(beforeCrop);
    const asset = (await fixture.db`SELECT original_key,sha256 FROM media_assets WHERE id=${assetId}`)[0]!;
    expect(asset.sha256).toBe(hash(bytes));
    const publicationClaims: { asset_id: string }[] = await fixture.db`SELECT asset_id::text FROM media_references WHERE reference_kind='publication' AND reference_id=${publicationId}`;
    expect(publicationClaims).toEqual([{ asset_id: assetId }]);
    const deliveredOriginal = await fetch(`${server.url.origin}${path}/media/${assetId}/original`);
    expect(deliveredOriginal.status).toBe(200);
    expect(hash(new Uint8Array(await deliveredOriginal.arrayBuffer()))).toBe(hash(bytes));
    expect(hash(new Uint8Array(await Bun.file(join(root, 'media', asset.original_key)).arrayBuffer()))).toBe(hash(bytes));
    const pinned = await pins(id);
    expect((await request(`/api/contents/${id}`)).status).toBe(401);
    expect((await fetch(`${server.url.origin}/api/projects/${projectId}/media/${assetId}/original`)).status).toBe(401);
    snippet = documentEmbedSnippet(server.url.origin, { organizationSlug: slugs.orgSlug, projectSlug: slugs.projectSlug, linkSlug: slugs.linkSlug }, { sizing: 'responsive', width: 960, height: 800, title: 'Mixed screenshot Demo', chrome: 'current' });
    snippet = snippet.replace('<iframe ', '<iframe id="mixed-frame" ');
    profile=await mkdtemp('/tmp/ossie-demo-crop183-public-profile-');await browser('--profile',profile,'open',server.url.origin+'/api/health');identities=await observeBrowserZoomProfile(profile,evidence,'cropPublic183');
    await browser('cookies', 'clear'); await browser('set', 'viewport', '1280', '800'); await browser('open', server.url.origin + '/fixture/host');
    await browser('wait', '#mixed-frame');
    await browser('wait', '--fn', "!!document.querySelector('iframe')?.contentDocument?.querySelector('.public-demo-page')");
    await Bun.write(join(evidence, 'host-snapshot.txt'), await browser('snapshot', '-i'));
    await browser('frame', '#mixed-frame');
    await browser('wait', '--fn', "Array.from((document.querySelector('iframe')?.contentDocument??document).querySelectorAll('button')).some(b=>b.getAttribute('aria-label')==='Finish this mixed walkthrough'&&!b.disabled)");
    await wait(async () => (await fixture.db`SELECT id FROM demo_link_events WHERE link_id=${linkId} AND kind='reached'`).length === 1, 'real iframe reached');
    expect(mediaReads).toBeGreaterThan(0);
    expect(await evaluate("document.querySelector('.public-demo-page').classList.contains('document-embed-viewer')")).toBe(true);
    for (const [width, name] of [[1280, 'desktop'], [390, 'narrow']] as const) {
        await browser('set', 'viewport', String(width), width === 390 ? '844' : '800');
        const settled=await evaluate(`new Promise(async resolve=>{await document.fonts.ready;const deadline=performance.now()+8000;let last=null,stable=0;function measure(){const nodes=['.demo-screen-image','.demo-screen-image img','.demo-cta-anchor'].map(selector=>document.querySelector(selector)),bounds=nodes.map(node=>node.getBoundingClientRect().toJSON()),next=bounds.flatMap(rect=>[rect.left,rect.top,rect.width,rect.height]);stable=last&&next.every((value,index)=>Math.abs(value-last[index])<=1/64)?stable+1:0;last=next;if(stable>=3||performance.now()>deadline){resolve({settled:stable>=3,bounds});return;}requestAnimationFrame(measure);}requestAnimationFrame(measure);})`);
        const geometry=await evaluate(`(()=>{const stage=document.querySelector('.demo-screen-image'),image=stage.querySelector('img'),cta=stage.querySelector('.demo-cta-anchor'),button=cta.querySelector('button'),label=button.querySelector('span'),rect=node=>node.getBoundingClientRect().toJSON(),css=getComputedStyle(button);return {stage:rect(stage),image:rect(image),cta:rect(cta),natural:{width:image.naturalWidth,height:image.naturalHeight},label:{text:label.textContent,width:label.getBoundingClientRect().width,height:label.getBoundingClientRect().height,horizontalPadding:parseFloat(css.paddingLeft)+parseFloat(css.paddingRight)+parseFloat(css.borderLeftWidth)+parseFloat(css.borderRightWidth),verticalPadding:parseFloat(css.paddingTop)+parseFloat(css.paddingBottom)+parseFloat(css.borderTopWidth)+parseFloat(css.borderBottomWidth)}}})()`);
        await Bun.write(join(evidence,`crop-${name}-geometry.json`),JSON.stringify({settled,...geometry},null,2));await browser('screenshot',join(evidence,`crop-${name}-viewport.png`));expect(settled.settled).toBe(true);
        expect(geometry.natural).toEqual({width:1280,height:800});
        expect(Math.abs(geometry.stage.height-geometry.stage.width*800/1280)).toBeLessThanOrEqual(1/64);
        expect(Math.abs(geometry.image.width-geometry.stage.width/.7)).toBeLessThanOrEqual(1/32);expect(Math.abs(geometry.image.height-geometry.stage.height/.7)).toBeLessThanOrEqual(1/32);
        expect(Math.abs(geometry.image.left-(geometry.stage.left-.1*geometry.image.width))).toBeLessThanOrEqual(1/32);expect(Math.abs(geometry.image.top-(geometry.stage.top-.1*geometry.image.height))).toBeLessThanOrEqual(1/32);
        // This concise label fits the authored width; the existing 44px readable
        // target minimum is the only extra fitting needed by this fixture.
        expect(geometry.label.text).toBe('Finish');expect(geometry.label.width+geometry.label.horizontalPadding).toBeLessThanOrEqual(.3*geometry.image.width);
        expect(geometry.label.height+geometry.label.verticalPadding).toBeLessThanOrEqual(Math.max(44,.12*geometry.image.height));
        for(const [position,start,size] of [['left',.6,'width'],['top',.7,'height']] as const)expect(Math.abs(geometry.cta[position]-(geometry.image[position]+start*geometry.image[size]))).toBeLessThanOrEqual(1/32);
        expect(Math.abs(geometry.cta.width-.3*geometry.image.width)).toBeLessThanOrEqual(1/32);expect(Math.abs(geometry.cta.height-Math.max(44,.12*geometry.image.height))).toBeLessThanOrEqual(1/32);
        const visible={width:Math.min(geometry.cta.right,geometry.stage.right)-Math.max(geometry.cta.left,geometry.stage.left),height:Math.min(geometry.cta.bottom,geometry.stage.bottom)-Math.max(geometry.cta.top,geometry.stage.top)};
        expect(Math.abs(visible.width-.2*geometry.image.width)).toBeLessThanOrEqual(1/32);expect(Math.abs(visible.height-.1*geometry.image.height)).toBeLessThanOrEqual(1/32);
        await focusNamed('Passive highlighted target'); await browser('press', 'Enter'); await browser('press', 'Escape');
        await focusNamed('Text note body: Passive text caption'); await browser('press', 'Enter'); await browser('press', 'ArrowDown');
        expect(await evaluate("document.querySelector('.demo-text-note-body').textContent")).toContain('This explanation is passive.');
        expect(await fixture.db`SELECT id FROM demo_link_events WHERE link_id=${linkId} AND kind='completed'`).toHaveLength(0);
        expect(await evaluate('document.documentElement.scrollWidth<=innerWidth')).toBe(true);
        await browser('screenshot', join(evidence, `mixed-${name}.png`), '--full');
    }
    await focusNamed('Finish this mixed walkthrough');
    let focusedCta = await evaluate('(()=>{const r=document.activeElement.getBoundingClientRect();return {top:r.top,bottom:r.bottom,height:document.defaultView.innerHeight}})()');
    const tabFocusedCta = { ...focusedCta };
    if (focusedCta.bottom > focusedCta.height) {
        // Responsive snippets have a 240px narrow minimum. Normal native iframe
        // scrolling may be needed to expose the final border below a focused CTA.
        await browser('press', 'ArrowDown');
        await wait(async () => await evaluate('document.activeElement.getBoundingClientRect().bottom<=document.defaultView.innerHeight'), 'native iframe scroll exposes CTA');
        focusedCta = await evaluate('(()=>{const r=document.activeElement.getBoundingClientRect();return {top:r.top,bottom:r.bottom,height:document.defaultView.innerHeight}})()');
    }
    expect(focusedCta.top).toBeGreaterThanOrEqual(0);
    expect(focusedCta.bottom).toBeLessThanOrEqual(focusedCta.height);
    await browser('screenshot', join(evidence, 'cta-keyboard-narrow.png'), '--full');
    await browser('press', 'Enter');
    await browser('wait', '--fn', "!!(document.querySelector('iframe')?.contentDocument??document).querySelector('.demo-preview-complete')");
    await wait(async () => (await fixture.db`SELECT id FROM demo_link_events WHERE link_id=${linkId} AND kind='completed'`).length === 1, 'explicit CTA completion');
    const events = await fixture.db`SELECT kind,screen_id::text,guide_id::text,visit_id::text,publication_id::text,position FROM demo_link_events WHERE link_id=${linkId} ORDER BY occurred_at,id`;
    expect(events.map((e: { kind: string }) => e.kind)).toEqual(['reached', 'completed']);
    expect(events[0]).toMatchObject({ screen_id: screen.id, guide_id: null, publication_id: publicationId, position: 1 });
    expect(events[1]).toMatchObject({ screen_id: screen.id, guide_id: ctaId, visit_id: events[0]!.visit_id, publication_id: publicationId, position: 1 });
    expect(await fixture.db`SELECT id FROM demo_link_visits WHERE link_id=${linkId}`).toHaveLength(1);
    expect(analyticsRequests.map(r => r.status)).toEqual([204, 204, 204]);
    expect(analyticsRequests.map(r => (r.body as { kind: string }).kind)).toEqual(['view', 'reached', 'finish']);
    // Repeat the actual collector's accepted Finish body to prove HTTP idempotency,
    // without inventing a visit or claiming that an unavailable CTA was activated.
    const acceptedFinish = analyticsRequests[2]!.body;
    const repeated = await evaluate(`(async()=>{const r=await fetch(${JSON.stringify(path + '/analytics')},{method:'POST',credentials:'omit',headers:{'Content-Type':'application/json'},body:JSON.stringify(${JSON.stringify(acceptedFinish)})});return r.status})()`);
    expect(repeated).toBe(204);
    expect(await fixture.db`SELECT id FROM demo_link_events WHERE link_id=${linkId} AND kind='completed'`).toHaveLength(1);
    await focusNamed('Restart Demo');
    await browser('screenshot', join(evidence, 'completed-narrow.png'), '--full');
    expect(await pins(id)).toEqual(pinned);
    expect(hash(new Uint8Array(await Bun.file(join(root, 'media', asset.original_key)).arrayBuffer()))).toBe(hash(bytes));
    expect(await fixture.db`SELECT * FROM demo_publications WHERE id=${earlierId}`).toEqual(earlierRows);
    await Bun.write(join(evidence, 'proof.json'), JSON.stringify({ browserSession, schema: fixture.schema, sourceCapture: true,crop,cropOperation:cropped.data.operation,earlierPublicationId:earlierId, overlays: { guide: guide.id, ctaId, highlightId, noteId }, events, analyticsStatuses: analyticsRequests.map(r => r.status), originalHash: hash(bytes), tabFocusedCta, focusedCta, widths: [1280, 390], limitations: ['mounted reader excludes App/Share shell; Crop/Publish use real API', 'same-origin local iframe; no remote TLS/host framing proof', 'repeat Finish uses exact real collector HTTP body'] }, null, 2));
}, 120000);
