import { buildMountedEditor } from './mounted-editor-build';
import { afterAll, beforeAll, expect, test } from 'bun:test';
import { resolve } from 'node:path';
import { mkdtemp, rm } from 'node:fs/promises';
import * as Y from 'yjs';
import { HocuspocusProvider, HocuspocusProviderWebsocket } from '@hocuspocus/provider';
import { decodeDraft } from '@ossie/shared';
import { createHttpFixture, type Client } from './http-test-fixture';
import { createCollaboration } from './collaboration';
import { createApi } from './api';
// Explicit native acceptance: build the portal, then run with
// OSSIE_BROWSER_ACCEPTANCE=1 bun --env-file=.env.local test apps/portal/server/demo-welcome-actions-mounted.test.ts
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
    root = await mkdtemp('/tmp/ossie-welcome-mounted-109-');
    fixture = createHttpFixture({ storageRoot: root }, { schemaPrefix: 'ossie_welcome_mount' });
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
const browserSession = `ossie-welcome-${crypto.randomUUID().slice(0, 8)}`;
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
const bootstrap=await(await fetch('/mount/bootstrap')).json();
const nativeFetch=window.fetch.bind(window);window.cardNetwork={lose:'',posts:0,gets:0,publicReads:0};
window.fetch=async(input,init)=>{const path=String(input);if(path.includes('/api/public/'))window.cardNetwork.publicReads++;const tracked=path.includes('/demo-screen-operations/')||path.includes('/demo-cta-save-operations/');if(tracked){if(init?.method==='POST')window.cardNetwork.posts++;else window.cardNetwork.gets++;}const response=await nativeFetch(input,init);if(init?.method==='POST'&&window.cardNetwork.lose&&path.includes(window.cardNetwork.lose)&&response.ok){window.cardNetwork.lose='';throw new TypeError('Synthetic response loss after real commit');}return response;};
createRoot(document.getElementById('root')).render(React.createElement(DraftEditor,{receipt:bootstrap.receipt,actorUserId:bootstrap.actorId,onBack:()=>{window.cardsLeft=true},onHistory:()=>{window.cardsHistory=true},onAccessLost:()=>{window.cardsDenied=true}}));`);
    const result = await buildMountedEditor(entry);
    if (!result.success)
        throw new AggregateError(result.logs, 'Card harness build failed');
    browserBundle = await result.outputs.find(o => o.path.endsWith('.js'))!.text();
    stylePath = [...new Bun.Glob('apps/portal/dist/assets/index-*.css').scanSync('.')][0]!;
    if (!stylePath)
        throw new Error('Build portal before mounted acceptance.');
}
async function setup() {
    const actor = await fixture.signup('welcome-mounted'), org = await fixture.organization(actor.client, 'welcome-mounted');
    const project = await fixture.request(`/api/organizations/${org}/projects`, actor.client, { name: 'Cards mounted', slug: 'welcome-mounted' });
    expect(project.status).toBe(201);
    const projectId = project.data.project.id;
    const peer = await fixture.signup('welcome-mounted-peer');
    await fixture.db`INSERT INTO organization_memberships(organization_id,user_id,role) VALUES(${org},${peer.userId},'member')`;
    expect((await fixture.request(`/api/projects/${projectId}/members`, actor.client, { userId: peer.userId })).status).toBe(200);
    const content = await fixture.request(`/api/projects/${projectId}/contents`, actor.client, { operationId: crypto.randomUUID(), kind: 'demo', title: 'Authored cards', summary: 'Original summary' });
    expect(content.status).toBe(201);
    return { actor, peer, projectId, id: content.data.content.id as string };
}
async function waitButton(name:string){await browser('wait','--fn',`Array.from(document.querySelectorAll('button')).some(b=>(b.ariaLabel||b.textContent.trim())===${JSON.stringify(name)}&&!b.disabled&&b.getClientRects().length)`);}
async function click(name: string) {
    await waitButton(name);
    const line = (await browser('snapshot', '-i')).split('\n').find(line => line.includes(`button "${name}"`));
    const ref = line?.match(/\bref=(\w+)/)?.[1];
    if (!ref)
        throw Error(`Current button missing: ${name}`);
    await browser('click', `@${ref}`);
}
async function keyboardCancel(expected:string){await waitButton('Close');const lastSnapshot=await browser('snapshot','-i');const line=lastSnapshot.split('\n').find(line=>line.includes('button "Close"'));const ref=line?.match(/\bref=(\w+)/)?.[1];if(!ref)throw Error('Settings Close is absent');await browser('focus',`@${ref}`);await browser('press','Enter');await browser('wait','--fn',`(document.activeElement?.ariaLabel||document.activeElement?.textContent.trim())===${JSON.stringify(expected)}`);expect(await evaluate('(document.activeElement.ariaLabel||document.activeElement.textContent).trim()')).toBe(expected);}
async function option(name: string) { await role(name,'option'); }
async function fill(label: string, value: string) { await browser('snapshot', '-i'); await browser('find', 'label', label, 'fill', value); }
async function saved() { await browser('wait', '--text', 'All changes saved'); }
async function durable(id: string) { const row = (await fixture.db`SELECT encoded_state,projection,revision FROM content_drafts WHERE content_id=${id}`)[0]; return { draft: decodeDraft(new Uint8Array(row.encoded_state)), row }; }
function screens(doc: Y.Doc) {
    const d = canonical(doc);
    if (d.kind !== 'demo')
        throw Error('Expected Demo');
    return d.chapters.flatMap(c => c.screens);
}
const layoutFailures:Array<{phase:string;width:number;scrollWidth:number}>=[];
async function recordPageBounds(phase:string){
 const bounds=await evaluate('({width:innerWidth,scrollWidth:document.documentElement.scrollWidth})');
 if(bounds.scrollWidth>bounds.width)layoutFailures.push({phase,...bounds});
 if(phase==='outbound-preview'){
  expect(await evaluate(`(() => {
   const card = document.querySelector('.demo-playback-stage > .demo-card-stage');
   const bounds = card.getBoundingClientRect();
   return [...card.children].every(child => {
    const rect = child.getBoundingClientRect();
    return rect.top >= bounds.top && rect.bottom <= bounds.bottom;
   });
  })()`)).toBe(true);
 }
}
async function widths(phase: string) {
    if (await evaluate("!!document.querySelector('[data-slot=dialog-content][data-open]')")) {
        const label = await evaluate("innerWidth<640?'narrow':'desktop'");
        await browser('screenshot', `/tmp/${browserSession}-${phase}-${label}.png`);
        await recordPageBounds(phase);
        return;
    }
    for (const [w, h, name] of [[1280, 800, 'desktop'], [390, 844, 'narrow']] as const) {
        await browser('set', 'viewport', String(w), String(h));
        await browser('screenshot', `/tmp/${browserSession}-${phase}-${name}.png`);
        await recordPageBounds(phase);
    }
    await browser('set', 'viewport', '1280', '800');
}
async function cardFields(kind: 'welcome' | 'finish', title: string) {
    await click('Add Screen');
    await browser('find', 'role', 'button', 'click', '--name', kind === 'welcome' ? 'Welcome card' : 'Finish card');
    await fill('Card title (required)', title);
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
async function role(name:string, kind='button', keyboard=false,scope?:string){
 const end=Date.now()+5000;let ref:string|undefined,lastSnapshot='';
 while(Date.now()<end){lastSnapshot=await browser('snapshot','-i',...(scope?['-s',scope]:[]));const line=lastSnapshot.split('\n').find(l=>l.includes(`${kind} "${name}"`));ref=line?.match(/\bref=(\w+)/)?.[1];if(ref)break;}
 if(!ref)throw Error(`Missing ${kind}: ${name} from ${lastSnapshot}`);
 if(keyboard){await browser('focus',`@${ref}`);await browser('press',kind==='radio'?'Space':'Enter');}else await browser('click',`@${ref}`);
}
async function fillUrl(value:string){await browser('focus','#demo-new-cta-url');await browser('wait','--fn',"document.activeElement.id==='demo-new-cta-url'");await browser('fill','#demo-new-cta-url',value);await browser('wait','--fn',`document.getElementById('demo-new-cta-url').value===${JSON.stringify(value)}`);}
async function destination(name:string){await role(name,'radio',true);await browser('wait','--fn',`Array.from(document.querySelectorAll('[role=radio]')).some(r=>r.getAttribute('aria-checked')==='true'&&r.parentElement.textContent.trim()===${JSON.stringify(name)})`);}
nativeTest('Welcome actions: real reviewed destinations, peer rereview, exact recovery and retained private Preview runtime',async()=>{
 layoutFailures.length=0;const s=await setup(); mount={receipt:(await fixture.request(`/api/contents/${s.id}`,s.actor.client)).data,actorId:s.actor.userId,cookie:s.actor.client.cookie};
 const peer=connect(s.peer.client,s.id);
 try{
  await peer.ready();await browser('open',`${server.url.origin}/mount?contentId=${s.id}&contentEdit=1`);await saved();
  await cardFields('welcome','Welcome authors');await click('Review Welcome card');await click('Add Welcome card');await saved();
  await cardFields('finish','All done');await click('Review Finish card');await click('Add Finish card');await saved();
  await waitFor(()=>screens(peer.doc).length===2,'two actual cards');
  const welcome=screens(peer.doc)[0]!,finish=screens(peer.doc)[1]!;
  const action=()=>screens(peer.doc)[0]!.overlays[0] as any;
  const beforeChoices=await durable(s.id);if(beforeChoices.draft.kind!=='demo')throw Error('Expected Demo');const chapter=beforeChoices.draft.chapters[0]!;
  await click('Contents');await browser('wait','[role=dialog]');
  // The stage's disabled screen strip repeats the same label behind Contents.
  await role('Screen 1: Welcome authors','button',false,'[role=dialog]');
  await browser('wait','--fn',"!document.querySelector('[role=dialog]')");
  await role('Continue the card Demo');await click('CTA settings');await browser('wait','--fn',"document.activeElement?.textContent==='Button settings'");await browser('wait','[aria-label="Save CTA"][disabled]');
  await browser('find','role','combobox','click','--name','CTA button style');await option('Neutral');
  await destination('Specific Screen');await click('Save CTA');await browser('wait','--fn',"document.activeElement.id==='demo-new-cta-target'");expect(await evaluate('document.activeElement.id')).toBe('demo-new-cta-target');await browser('focus','#demo-new-cta-target');await browser('press','Space');
  await option(`${chapter.title} · All done`);
  expect(action()).toMatchObject({style:'primary',destination:{type:'finish'}});
  expect((await durable(s.id)).row.revision).toBe(beforeChoices.row.revision);
  await widths('screen-review');await keyboardCancel('CTA settings');
  expect(action().destination).toEqual({type:'finish'});
  async function open(){await click('CTA settings');await browser('wait','--fn',"document.activeElement?.textContent==='Button settings'");await browser('wait','[aria-label="Save CTA"][disabled]');}
  async function closeSavedSettings(){
    // A confirmed card CTA save restores its settings sheet through the inserted-CTA focus path.
    await browser('wait','--fn',"document.querySelector('[data-slot=dialog-title]')?.textContent==='Button settings'&&!document.querySelector('[aria-label=\"CTA button style\"]')?.disabled");
    await click('Close');await browser('wait','--fn',"!document.querySelector('[role=dialog]')");
  }
  async function save(expected:object){await click('Save CTA');await saved();await waitFor(()=>JSON.stringify(action().destination)===JSON.stringify(expected),'saved action destination');expect((await durable(s.id)).draft).toEqual(canonical(peer.doc));await closeSavedSettings();}
  await open();await destination('Specific Screen');await browser('focus','#demo-new-cta-target');await browser('press','Space');await option(`${chapter.title} · All done`);await save({type:'screen',screenId:finish.id});
  await open();await destination('Chapter');await browser('focus','#demo-new-cta-target');await browser('press','Space');await option(chapter.title);await save({type:'chapter',chapterId:chapter.id});
  await open();await destination('Next Screen');await save({type:'next'});
  await open();await destination('Finish');await save({type:'finish'});
  await browser('set','viewport','390','844');await open();await destination('External URL');
  await fillUrl('javascript:alert(1)');await click('Save CTA');
  await browser('wait','--text','Use an absolute HTTPS URL');expect(await evaluate('document.activeElement.id')).toBe('demo-new-cta-url');expect(action().destination).toEqual({type:'finish'});
  await fillUrl('https://example.test/workspace');await role('CTA button style','combobox');await option('Neutral');
  await widths('url-review');
  const rootMap=peer.doc.getMap('draft'),body=((rootMap.get('screens') as Y.Map<Y.Map<unknown>>).get(welcome.id)!.get('body') as Y.XmlFragment);
  const summary=rootMap.get('summary') as Y.Text;const retainedAction=(rootMap.get('overlays') as Y.Map<Y.Map<unknown>>).get(welcome.overlays[0]!.id)!;const retainedDestination=retainedAction.get('destination'),retainedRect=retainedAction.get('rect');
  peer.doc.transact(()=>{summary.delete(0,summary.length);summary.insert(0,'Peer summary retained');((body.get(0) as Y.XmlElement).get(0) as Y.XmlText).insert(0,'Peer body retained. ');});peer.provider.flushPendingUpdates();await peer.ready();
  await browser('wait','--text','The CTA changed. Refresh before saving.');
  expect(await evaluate("Array.from(document.querySelectorAll('button')).some(b=>(b.ariaLabel||b.textContent.trim())==='Save CTA'&&!b.disabled)")).toBe(false);
  expect(await evaluate("document.getElementById('demo-new-cta-url').value")).toBe('https://example.test/workspace');const reviewLine=(await browser('snapshot','-i')).split('\n').find(l=>l.includes('button "Refresh CTA"'));const reviewRef=reviewLine?.match(/\bref=(\w+)/)?.[1];if(!reviewRef)throw Error('Missing peer review control');await browser('focus',`@${reviewRef}`);await widths('peer-stale');
  await click('Refresh CTA');await waitButton('Save CTA');
  const peerBody=JSON.stringify((screens(peer.doc)[0] as any).body),beforeLoss=await evaluate('window.cardNetwork');
  await evaluate("window.cardNetwork.lose='/demo-cta-save-operations/';true");await click('Save CTA');await browser('wait','--text','Save not confirmed');
  await widths('unknown');await browser('press','Escape');expect(await evaluate("!!document.querySelector('[role=dialog]')&&document.querySelector('[data-slot=dialog-title]')?.textContent==='Save not confirmed'")).toBe(true);
  await click('Check CTA status');await saved();await closeSavedSettings();const afterLoss=await evaluate('window.cardNetwork');
  expect(afterLoss.posts-beforeLoss.posts).toBe(1);expect(afterLoss.gets-beforeLoss.gets).toBe(1);expect(action()).toMatchObject({style:'neutral',destination:{type:'url',url:'https://example.test/workspace'}});
  await click('Undo');await saved();await waitFor(()=>action().destination.type==='finish','guarded Undo');expect(action().style).toBe('primary');
  expect(JSON.stringify((screens(peer.doc)[0] as any).body)).toBe(peerBody);expect(canonical(peer.doc).summary).toBe('Peer summary retained');
  await click('Redo');await saved();await waitFor(()=>action().destination.type==='url','guarded Redo');expect(action().style).toBe('neutral');
  expect(JSON.stringify((screens(peer.doc)[0] as any).body)).toBe(peerBody);
  const beforePreview=await durable(s.id),publicBefore=await evaluate('window.cardNetwork.publicReads');await click('Preview Demo');await browser('wait','[aria-label="Private Demo Draft preview"] .demo-card-stage');await browser('wait','--text','External destination · Opens a new tab');
  // The CTA is rendered disabled until the private preview revision is verified.
  await browser('wait', '.demo-card-stage a[target="_blank"][href]');
  const outbound=await evaluate("(()=>{const a=document.querySelector('a[target=\"_blank\"]');return {href:a?.getAttribute('href'),rel:a?.getAttribute('rel'),policy:a?.getAttribute('referrerpolicy')}})()");
  expect(outbound).toEqual({href:'https://example.test/workspace',rel:'noopener noreferrer',policy:'no-referrer'});await widths('outbound-preview');
  expect((await durable(s.id)).row.revision).toBe(beforePreview.row.revision);await role('Back to editor');await saved();
  await open();await destination('Next Screen');await save({type:'next'});
  await click('Preview Demo');await browser('wait','[aria-label="Private Demo Draft preview"] .demo-card-stage');
  await browser('wait','.demo-card-stage button:enabled');
  await role('Continue the card Demo','button',true);await browser('wait','--text','All done');
  expect(await evaluate("!!document.querySelector('.demo-preview-complete')")).toBe(false);
  await browser('wait','.demo-card-stage button:enabled');
  await role('Finish the card Demo','button',true);await browser('wait','--fn',"!!document.querySelector('.demo-preview-complete')");await widths('private-completed');
  peer.doc.transact(()=>{summary.insert(summary.length,' refreshed');});peer.provider.flushPendingUpdates();await peer.ready();await browser('wait','--text','A newer saved version is available.');await widths('private-outdated');
  await click('Reload saved Preview');await browser('wait','--text','Welcome authors');await browser('wait','--fn',"!document.body.innerText.includes('A newer saved version is available.')");
  await role('Back to editor');await saved();await waitButton('CTA settings');
  expect(await evaluate("document.getElementById('demo-selected-heading').textContent")).toBe('Welcome authors');
  await click('Undo');await saved();await waitFor(()=>action().destination.type==='url','Preview preserves actor Undo');expect(canonical(peer.doc).summary).toBe('Peer summary retained refreshed');
  await click('Redo');await saved();await waitFor(()=>action().destination.type==='next','Preview preserves actor Redo');
  const final=await durable(s.id);expect(final.draft).toEqual(canonical(peer.doc));expect(final.row.projection).toEqual(final.draft);
  const history=await fixture.db`SELECT h.encoded_state,h.projection,a.actor_id::text FROM content_history h JOIN audit_events a ON a.id=h.audit_event_id WHERE h.content_id=${s.id} ORDER BY h.revision`;
  expect(history).toHaveLength(15);expect(await fixture.db`SELECT operation_id FROM demo_cta_save_operations WHERE content_id=${s.id}`).toHaveLength(10);expect(retainedAction.get('destination')).toBe(retainedDestination);expect(retainedAction.get('rect')).toBe(retainedRect);
  for(const row of history)expect(decodeDraft(new Uint8Array(row.encoded_state))).toEqual(row.projection);
  expect(history.some((row:any)=>row.actor_id===s.peer.userId)).toBe(true);
  expect(await evaluate('window.cardNetwork.publicReads')-publicBefore).toBe(0);
  expect(await fixture.db`SELECT id FROM demo_link_events WHERE content_id=${s.id}`).toHaveLength(0);
  expect(await fixture.db`SELECT asset_id FROM media_references WHERE project_id=${s.projectId}`).toHaveLength(0);expect(mediaReads).toBe(0);expect(peer.prematureCloses()).toBe(0);
  console.info('Welcome mounted durable evidence:',JSON.stringify({revision:final.row.revision,history:history.length,ctaReceipts:(await fixture.db`SELECT operation_id FROM demo_cta_save_operations WHERE content_id=${s.id}`).length,screens:screens(peer.doc).length,screenshotPrefix:`/tmp/${browserSession}-`}));
  expect(layoutFailures).toEqual([]);
 }catch(error){console.error(await browser('snapshot','-i'));throw error;}
 finally{try{await browser('close');}finally{await peer.close();}}
},120000);
