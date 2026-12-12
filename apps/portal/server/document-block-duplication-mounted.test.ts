import { buildMountedEditor } from './mounted-editor-build';
import {isDedicatedTestDatabasePath,isDedicatedTestDatabasePort} from './test-database-target';
import { documentContentsBlockLabel } from '../src/document-contents-summary';
import { expandedHeaderRecovery } from './persistent-editor-header-native';
import { afterAll, beforeAll, expect, test } from 'bun:test';
import { resolve, join } from 'node:path';
import { createHash } from 'node:crypto';
import { mkdtemp, rm, readFile, rename } from 'node:fs/promises';
import sharp from 'sharp';
import * as Y from 'yjs';
import { HocuspocusProvider, HocuspocusProviderWebsocket } from '@hocuspocus/provider';
import { createDocumentSection, decodeDraft, buildCaptureDraft, buildBlankDraft, createId, createDocumentText, createDocumentCallout, createDocumentHeader, createDocumentDivider, createDocumentGif, editDraftCover, editDraftLabel, type DocumentDraft, type DocumentBlock } from '@ossie/shared';
import { createContent } from './content-store';
import type { Session } from './core';
import { createHttpFixture, type Client } from './http-test-fixture';
import { createCollaboration } from './collaboration';
import { createApi } from './api';
// Explicit native acceptance: build the portal, then run with
// OSSIE_BROWSER_ACCEPTANCE=1 bun --env-file=.env.local test apps/portal/server/document-block-duplication-mounted.test.ts
// Requires agent-browser/Chromium and a disposable local PostgreSQL schema.
// Mounts the production editor and CSS; the surrounding App shell is excluded.
// Persistence, authenticated media and collaboration remain real.
const browserAcceptance = Bun.env.OSSIE_BROWSER_ACCEPTANCE === '1';
const nativeTest = browserAcceptance ? test : test.skip;
let evidence: string, browserStarted = false;
let root: string, fixture: ReturnType<typeof createHttpFixture>;
let mount: {
    receipt: unknown;
    actorId: string;
    cookie: string;
    lifecycle?: boolean;
    manage?: unknown;
} | null = null;
let browserBundle: string;
let stylePath: string;
let service: Awaited<ReturnType<typeof createCollaboration>>, server: ReturnType<typeof Bun.serve>;
let api: ReturnType<typeof createApi>;
// Record only actual private-read status, never credentials or response content.
const privateReads: Array<{ path: string; status: number }> = [];
let heldAuthority131:{path:string;release:()=>void;released:Promise<void>;entered:boolean;complete:boolean;mediaPath:string;readStart:number}|null=null;
function holdAuthority131(id:string,projectId:string,assetId:string){let release!:()=>void;const released=new Promise<void>(resolve=>{release=resolve});return heldAuthority131={path:`/api/contents/${id}`,release,released,entered:false,complete:false,mediaPath:`/api/projects/${projectId}/media/${assetId}/`,readStart:privateReads.length};}
function releaseHeldAuthority131(){heldAuthority131?.release();heldAuthority131=null;}
const Socket = WebSocket as unknown as new (url: string, options: {
    headers: Record<string, string>;
}) => WebSocket;
async function openService() {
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
                return Response.json({ receipt: mount!.receipt, actorId: mount!.actorId, lifecycle:mount!.lifecycle,manage:mount!.manage });
            if (path.startsWith('/api/collaboration/')) return service.adapter.handleUpgrade(req, listener);
            return Promise.resolve(api(req)).then(async response => {
                const held=heldAuthority131;
                if(req.method==='GET'&&held?.path===path&&!held.entered&&privateReads.slice(held.readStart).some(read=>read.path.startsWith(held.mediaPath)&&read.status>=400)){held.entered=true;await held.released;held.complete=true;return Response.json({error:'Controlled retired-editor authority denial'}, {status:404});}
                if (req.method === 'GET' && (/^\/api\/contents\//.test(path) || /\/media\//.test(path))) privateReads.push({ path, status: response.status });
                return response;
            });
        } });
    service = await createCollaboration(fixture.db, server.url.origin, { storageRoot: root });
    api = createApi(fixture.db, server.url.origin, { storageRoot: root }, service);
}
async function restoreService() {
    // Keep the real HTTP origin/cookie stable while reacquiring the one owner.
    service = await createCollaboration(fixture.db, server.url.origin, { storageRoot: root });
    api = createApi(fixture.db, server.url.origin, { storageRoot: root }, service);
}
beforeAll(async () => {
    if (!browserAcceptance)
        return;
    const target=new URL(Bun.env.DATABASE_URL ?? '');
    if(target.hostname!=='127.0.0.1'||!isDedicatedTestDatabasePort(target.port)||!isDedicatedTestDatabasePath(target.pathname)||target.search)throw Error('Use the approved local fixture database.');
    evidence=await mkdtemp('/tmp/ossie-block-duplicate-evidence-125-');
    root = await mkdtemp('/tmp/ossie-block-duplicate-mounted-124-');
    fixture = createHttpFixture({ storageRoot: root }, { schemaPrefix: 'ossie_duplicate_mount_124' });
    await fixture.setup();
    await buildHarness();
    await openService();
});
afterAll(async () => {
    if (!browserAcceptance)
        return;
    try {
        if(browserStarted) await browser('close');
    } finally { try {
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
    console.info('Closed block-duplicate fixture:', JSON.stringify({ schema: fixture?.schema, storageRoot: root, evidence }));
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
            console.info('Intentional block-duplicate provider disposal:', JSON.stringify({ contentId: id, clientId: doc.clientID }));
            provider.destroy();
            websocket.destroy();
            doc.destroy();
            await Bun.sleep(20);
        } };
}
function canonical(doc: Y.Doc) { return decodeDraft(Y.encodeStateAsUpdate(doc)); }
const browserSession = `ossie-block-duplicate-${crypto.randomUUID().slice(0, 8)}`;
async function browser(...args: string[]) {
    if(args[0]==='open')browserStarted=true;
    const process = Bun.spawn(['agent-browser', '--session', browserSession, ...args], { stdout: 'pipe', stderr: 'pipe' });
    const [stdout, stderr, code] = await Promise.all([new Response(process.stdout).text(), new Response(process.stderr).text(), process.exited]);
    if (code)
        throw new Error(`Mounted browser command failed: ${args[0]}: ${stderr || stdout}`);
    return stdout;
}
async function evaluate(code: string) {
    const output = await browser('eval', '-b', Buffer.from(code).toString('base64'));
    return JSON.parse(output);
}
async function buildHarness() {
    const entry = `${root}/block-duplicate.ts`, repo = resolve('.');
    await Bun.write(entry, `import React from '${repo}/apps/portal/node_modules/react/index.js';
import {createRoot} from '${repo}/apps/portal/node_modules/react-dom/client.js';
import {DraftEditor} from '${repo}/apps/portal/src/DraftEditor.tsx';
import {ContentEditorLifecycle} from '${repo}/apps/portal/src/ContentEditorLifecycle.tsx';
const bootstrap=await(await fetch('/mount/bootstrap')).json();
// Match the App shell's access-loss disposal while keeping this editor fixture bounded.
function ManagedEditor(){return React.createElement(ContentEditorLifecycle,{project:bootstrap.manage,id:bootstrap.receipt.content.id,actorUserId:bootstrap.actorId,kind:'document',initialEditing:true,onBack:()=>{},onHistory:()=>{window.duplicationHistory=true},onBusy:()=>{},onOpenCopy:()=>{},onAccessLost:()=>{window.duplicationDenied=true},checkAuthority:async()=>{const response=await fetch('/api/projects/'+bootstrap.manage.id);return response.ok}})}
function MountedEditor(){if(bootstrap.manage)return React.createElement(ManagedEditor);const [denied,setDenied]=React.useState(false),[editing,setEditing]=React.useState(true),[epoch,setEpoch]=React.useState(0);const editor=denied?React.createElement('section',{role:'status'},React.createElement('h1',null,'Project unavailable'),React.createElement('p',null,'Check your access and open an available Project.')):editing?React.createElement(DraftEditor,{key:epoch,receipt:bootstrap.receipt,actorUserId:bootstrap.actorId,onBack:()=>{window.duplicationLeft=true},onHistory:()=>{window.duplicationHistory=true},onAccessLost:()=>{window.duplicationDenied=true;setDenied(true)}}):null;return React.createElement(React.Fragment,null,bootstrap.lifecycle&&React.createElement('nav',{'aria-label':'Controlled editor lifetime fixture'},React.createElement('button',{onClick:()=>setEditing(false)},'Leave test editor'),React.createElement('button',{onClick:()=>{setDenied(false);setEpoch(value=>value+1);setEditing(true)}},'Reopen test editor')),editor)}
createRoot(document.getElementById('root')).render(React.createElement(MountedEditor));`);
    const result = await buildMountedEditor(entry);
    if (!result.success)
        throw new AggregateError(result.logs, 'Duplication harness build failed');
    browserBundle = await result.outputs.find(o => o.path.endsWith('.js'))!.text();
    stylePath = [...new Bun.Glob('apps/portal/dist/assets/index-*.css').scanSync('.')][0]!;
    if (!stylePath)
        throw new Error('Build portal before mounted acceptance.');
}
async function upload(projectId: string, client: Client, gif: boolean, red = 100) {
  const image = sharp({ create: { width: 80, height: 48, channels: 4, background: { r: red, g: 20, b: 180, alpha: 1 } } });
  const bytes = await (gif ? image.gif() : image.png()).toBuffer();
  const response = await fetch(`${server.url.origin}/api/projects/${projectId}/media/uploads/${crypto.randomUUID()}?filename=original.${gif ? "gif" : "png"}`, {
    method: "POST", headers: { cookie: client.cookie, origin: server.url.origin, "content-type": gif ? "image/gif" : "image/png" }, body: bytes,
  });
  expect(response.status).toBe(201);
  const data = await response.json();
  const row = (await fixture.db`SELECT original_key FROM media_assets WHERE id=${data.asset.id}`)[0];
  return { id: data.asset.id as string, bytes, path: join(root, row.original_key) };
}
async function setup(label: string) {
  const actor = await fixture.signup(label), org = await fixture.organization(actor.client, label);
  const projectId = (await fixture.request(`/api/organizations/${org}/projects`, actor.client, { name: label, slug: label })).data.project.id as string;
  const auth = (await fixture.db`SELECT s.id::text,user_id::text,u.name,u.email,active_organization_id::text FROM sessions s JOIN users u ON u.id=s.user_id WHERE user_id=${actor.userId} AND kind='portal'`)[0] as Session;
  const peer = await fixture.signup(`${label}-peer`);
  const invitation = await fixture.invite(actor.client, org);
  expect((await fixture.request(`/api/invitations/${invitation.token}/accept`, peer.client, {})).status).toBe(200);
  expect((await fixture.request(`/api/projects/${projectId}/members`, actor.client, { userId: peer.userId })).status).toBe(200);
  const image = await upload(projectId, actor.client, false), gif = await upload(projectId, actor.client, true);
  const bootstrap = buildCaptureDraft("document", "Saved title", "Saved summary", [{ assetId: image.id, width: 80, height: 48,
    instruction: " Source instruction ", altText: " Source image ", sourceUrl: "https://example.test/source", click: { x: .2, y: .3 } }]);
  const doc = new Y.Doc();
  try {
    Y.applyUpdate(doc, bootstrap.state);
    const draft = () => canonical(doc) as DocumentDraft, sectionId = draft().sections[0]!.id;
    const gap = () => ({ sectionId, previousBlockId: draft().sections[0]!.blocks.at(-1)!.id, nextBlockId: null });
    const blocks = doc.getMap("draft").get("blocks") as Y.Map<Y.Map<unknown>>;
    const sourceStepId = draft().sections[0]!.blocks[0]!.id;
    const step = blocks.get(sourceStepId)!;
    editDraftLabel(doc, { type: "step", id: sourceStepId, field: "title" }, " Source instruction ", {});
    editDraftLabel(doc, { type: "step", id: sourceStepId, field: "altText" }, " Source image ", {});
    const stepBody = step.get("body") as Y.XmlFragment;
    const stepParagraph = new Y.XmlElement("markdown"), stepText = new Y.XmlText();
    stepText.insert(0, " *Rich saved Step prose* "); stepParagraph.insert(0, [stepText]);
    stepBody.delete(0, stepBody.length); stepBody.insert(0, [stepParagraph]);
    step.set("crop", { x: .1, y: .1, width: .8, height: .8 });
    (step.get("annotations") as Y.Array<unknown>).push([{ id: createId(), type: "box", x: .1, y: .1, width: .2, height: .2, label: " Saved Box " }, {id:createId(),type:"arrow",x:.2,y:.2,endX:.7,endY:.6,label:" Saved Arrow " }]);
    for (const kind of ["text", "tip", "alert", "header", "divider", "gif"] as const) {
      const id = createId();
      if (kind === "text") createDocumentText(doc, id, gap(), {});
      else if (kind === "tip" || kind === "alert") createDocumentCallout(doc, id, kind, gap(), {});
      else if (kind === "header") {
        createDocumentHeader(doc, id, "Header", gap(), {});
        editDraftLabel(doc, { type: "header", id, field: "title" }, " Saved Header ", {});
      }
      else if (kind === "divider") createDocumentDivider(doc, id, gap(), {});
      else createDocumentGif(doc, id, { assetId: gif.id, altText: " Literal GIF description ", decorative: true }, gap(), {});
      if (["text", "tip", "alert"].includes(kind)) {
        const body = blocks.get(id)!.get("body") as Y.XmlFragment;
        const paragraph = new Y.XmlElement("markdown"), text = new Y.XmlText();
        text.insert(0, " **Padded rich prose** "); paragraph.insert(0, [text]);
        body.delete(0, body.length); body.insert(0, [paragraph]);
      }
    }
    const secondSection = createId();
    createDocumentSection(doc, secondSection, "Destination", { previousSectionId: sectionId, nextSectionId: null }, {});
    bootstrap.state = Y.encodeStateAsUpdate(doc); bootstrap.canonical = draft() as DocumentDraft;
    const created = await fixture.db.begin(tx => createContent(tx, auth, { id: projectId, organizationId: org }, bootstrap, "capture", [image.id, gif.id]));
    return { actor, peer, auth, org, projectId, id: created.content.id as string, image, gif, secondSection };
  } finally { doc.destroy(); }
}
async function durable(id:string) {
 const row=(await fixture.db`SELECT c.revision,d.encoded_state FROM contents c JOIN content_drafts d ON d.content_id=c.id WHERE c.id=${id}`)[0];
 return {revision:row.revision as number,draft:decodeDraft(new Uint8Array(row.encoded_state)) as DocumentDraft};
}
async function pin(id:string,projectId:string) {
 return {revision:(await durable(id)).revision,project:(await fixture.db`SELECT revision FROM projects WHERE id=${projectId}`)[0].revision,
  history:(await fixture.db`SELECT id FROM content_history WHERE content_id=${id}`).length,
  audit:(await fixture.db`SELECT id FROM audit_events WHERE target_id=${id}`).length};
}
async function closeDetails128() {
 const sheet='.document-editor-inspector-sheet[role="dialog"]';
 const footer=`${sheet} > .document-editor-inspector-footer button[aria-label^="Close "]`;
 const open=await evaluate(`Array.from(document.querySelectorAll(${JSON.stringify(footer)})).some(button=>button.getAttribute('aria-label')?.startsWith('Close '))`);
 if(!open)return;
 // The shared Dialog appends its icon Close after the footer in DOM order.
 // Use the actual details footer, once native resize/entry motion has settled.
 await browser('wait','--fn',"document.getAnimations().every(a=>a.playState!=='running'||!Number.isFinite(a.effect?.getTiming().iterations))");
 await browser('wait','--fn',`Array.from(document.querySelectorAll(${JSON.stringify(footer)})).some(button=>!button.disabled&&button.getClientRects().length&&button.getAttribute('aria-label')?.startsWith('Close '))`);
 const state=`(()=>{const dialog=document.querySelector(${JSON.stringify(sheet)}),active=document.activeElement;return {viewport:{width:innerWidth,height:innerHeight},active:active?{html:active.outerHTML,rect:active.getBoundingClientRect().toJSON()}:null,dialog:dialog?{html:dialog.outerHTML,rect:dialog.getBoundingClientRect().toJSON(),open:dialog.hasAttribute('data-open'),closed:dialog.hasAttribute('data-closed')}:null,dialogs:Array.from(document.querySelectorAll('[role=dialog]')).map(node=>({className:node.className,title:node.querySelector('[data-slot=dialog-title]')?.textContent,rect:node.getBoundingClientRect().toJSON()}))};})()`;
 const before=await evaluate(state);
 try{
  await browser('find','first',footer,'click');
  await browser('wait','--fn',"!document.querySelector('[role=dialog]')");
 }catch(error){
  await Bun.write(`${evidence}/close-details128-failure.json`,JSON.stringify({before,after:await evaluate(state)},null,2));
  await browser('screenshot',`${evidence}/close-details128-failure.png`);
  throw error;
 }
}
async function click(name:string,dialog=false) {
 if(name==='Close'&&!dialog){await closeDetails128();return;}
 if(!dialog&&name!=='Close'){
  const outsideSheet=await evaluate(`(()=>{const dialog=document.querySelector('[role=dialog]');return !!dialog?.querySelector('.document-editor-inspector-footer button[aria-label^=\"Close \"]')&&!Array.from(dialog.querySelectorAll('button')).some(button=>(button.getAttribute('aria-label')||button.textContent.trim())===${JSON.stringify(name)})})()`);
  if(outsideSheet)await closeDetails128();
 }
 await browser('wait','--fn',"document.getAnimations().every(a=>a.playState!=='running'||!Number.isFinite(a.effect?.getTiming().iterations))");
 let snapshot=await browser('snapshot','-i',...(dialog?['-s','[role="dialog"]']:[]));
 if(!dialog&&!snapshot.split('\n').some(line=>line.includes(`button "${name}"`)&&!line.includes('[disabled'))&&await evaluate('innerWidth<768')){
  const selectedActions=await browser('snapshot','-i','-s','[data-canvas-selected=true] .document-editor-block-actions');
  const details=selectedActions.split('\n').find(line=>line.includes('button "Edit ')&&!line.includes('[disabled'));
  const ref=details?.match(/\bref=(\w+)/)?.[1];
  if(ref){await browser('click',`@${ref}`);await browser('wait','--fn',"document.querySelector('[role=dialog]')!==null");snapshot=await browser('snapshot','-i');}
 }
 if(dialog){const line=snapshot.split('\n').find(v=>v.includes(`button "${name}"`)&&!v.includes('[disabled'));
  const ref=line?.match(/\bref=(\w+)/)?.[1];if(!ref)throw Error(`Missing enabled dialog action ${name}`);await browser('click',`@${ref}`);
 }else {const ref=snapshot.split('\n').find(line=>line.includes(`button \"${name}\"`)&&!line.includes('[disabled'))?.match(/\bref=(\w+)/)?.[1];if(!ref)throw Error(`Missing enabled action ${name}`);await browser('click',`@${ref}`);}
}
async function saved(){await browser('wait','--text','All changes saved');}
async function selectSource(source:DocumentBlock) {
 await closeDetails128();
 await click('Contents');
 const prefix=source.type==='step'?'Step 1':source.type==='header'?'Header':source.type==='gif'?'GIF block':source.type==='divider'?'Divider block':source.type==='tip'?'Tip block':source.type==='alert'?'Alert block':'Text block';
 const name=`${prefix}: ${documentContentsBlockLabel(source,1)}`;
 const normalized=name.replace(/\s+/g,' ').trim();
 const scope='[role=dialog] [aria-label="Draft contents"]';
 const lines=(await browser('snapshot','-i','-s',scope)).split('\n');
 const line=lines.find(v=>v.match(/button "([^"]*)"/)?.[1]?.replace(/\s+/g,' ').trim()===normalized);
 const ref=line?.match(/\bref=(\w+)/)?.[1];if(!ref)throw Error(`Missing current outline control for ${source.type}`);
 await browser('click',`@${ref}`);
}
// Canvas title fields remain mounted even when another block is selected.
async function focusCanvasTitle128(id:string) {
 await closeDetails128();
 const input=`[data-document-block-id="${id}"] textarea[id$="-title"]`;
 await browser('focus',input);
 await browser('wait','--fn',`document.querySelector(${JSON.stringify(input)})===document.activeElement&&document.querySelector(${JSON.stringify(`[data-document-block-id="${id}"]`)})?.getAttribute('data-canvas-selected')==='true'`);
}
async function selectCanvasBody128(id:string) {
 await closeDetails128();
 const card=`[data-document-block-id="${id}"]`;
 if(!await evaluate(`document.querySelector(${JSON.stringify(card)})?.getAttribute('data-canvas-selected')==='true'`))
  await browser('click',`${card} .document-editor-block-reading`);
 await browser('wait','--fn',`document.querySelector(${JSON.stringify(card)})?.getAttribute('data-canvas-selected')==='true'`);
 const preview=`${card} .markdown-body-preview`;
 if(await evaluate(`!!document.querySelector(${JSON.stringify(preview)})`)) await browser('click',preview);
}
async function openBlockDuplicate(source:DocumentBlock) {
 await closeDetails128();
 const snapshot=await browser('snapshot','-i','-s',`[data-document-block-id="${source.id}"]`);
 const ref=snapshot.split('\n').find(line=>line.includes('button "More actions for '))?.match(/\bref=(\w+)/)?.[1];
 if(!ref)throw Error(`Missing card actions for ${source.type}`);
 await browser('click',`@${ref}`);await browser('snapshot','-i');
 await browser('find','role','menuitem','click','--name','Duplicate','--exact');
}
async function capture(phase:string) {
 for(const [w,h,label] of [[1280,800,'desktop'],[390,844,'narrow']] as const){
  await browser('set','viewport',String(w),String(h));
  await browser('wait','--fn',"document.getAnimations().every(a=>a.playState!=='running'||!Number.isFinite(a.effect?.getTiming().iterations))");
  await browser('screenshot',`${evidence}/${phase}-${label}.png`,'--full');
  await browser('screenshot',`${evidence}/${phase}-${label}-viewport.png`);
  expect(await evaluate('document.documentElement.scrollWidth<=innerWidth')).toBe(true);
  await Bun.write(`${evidence}/${phase}-${label}-layout.json`,JSON.stringify(await evaluate(`(()=>{const d=document.querySelector('[role=dialog]');return {viewport:innerWidth,dialog:d?{width:getComputedStyle(d).width,maxWidth:getComputedStyle(d).maxWidth,rect:d.getBoundingClientRect().toJSON()}:null}})()`)));
  if(w===390&&(phase==='step-review'||phase==='step-confirmed')){
   const target=phase==='step-review'?'Duplicate Step':'Done · Return to editor';
   for(let step=0;step<16;step++){await browser('press','Tab');if(await evaluate(`document.activeElement?.getAttribute('aria-label')===${JSON.stringify(target)}`))break;}
   const focused=await evaluate(`(()=>{const e=document.activeElement;if(e?.getAttribute('aria-label')!==${JSON.stringify(target)})return false;const r=e.getBoundingClientRect();if(r.width<=0||r.height<=0||r.left<0||r.right>innerWidth||r.top<0||r.bottom>innerHeight)return false;for(let p=e.parentElement;p;p=p.parentElement){const s=getComputedStyle(p),b=p.getBoundingClientRect();if(/auto|scroll|hidden|clip/.test(s.overflowY)&&(r.top<b.top-1||r.bottom>b.bottom+1))return false;}return true})()`);
   expect(focused).toBe(true);await browser('screenshot',`${evidence}/${phase}-narrow-keyboard.png`);
  }

 }
 await browser('set','viewport','1280','800');
 await browser('wait','--fn',"document.getAnimations().every(a=>a.playState!=='running'||!Number.isFinite(a.effect?.getTiming().iterations))");
}
nativeTest('all seven blocks duplicate through the full authorized editor with copied payload, actor inverses and retained media',async()=>{
 const s=await setup('duplicate-mounted-124'),peer=connect(s.peer.client,s.id);
 const originals=(await durable(s.id)).draft.sections[0]!.blocks;
 mount={receipt:(await fixture.request(`/api/contents/${s.id}`,s.actor.client)).data,actorId:s.actor.userId,cookie:s.actor.client.cookie};
 try {
  await peer.ready();console.info('Mounted block duplication fixture',JSON.stringify({schema:fixture.schema,root,evidence,session:browserSession}));await browser('open',`${server.url.origin}/mount`);await saved();
  const initialHistory=await fixture.db`SELECT * FROM content_history WHERE content_id=${s.id} ORDER BY revision`;
  const initialAudit=await fixture.db`SELECT * FROM audit_events WHERE target_id=${s.id} ORDER BY id`;
  const initialRefs=await fixture.db`SELECT asset_id::text,reference_kind,reference_id::text FROM media_references WHERE project_id=${s.projectId} AND reference_kind='draft' ORDER BY asset_id`;
  for(const source of originals){
   await selectSource(source);const name=source.type==='gif'?'GIF':source.type[0]!.toUpperCase()+source.type.slice(1);
   const before=await pin(s.id,s.projectId);await openBlockDuplicate(source);
   await browser('wait','--fn',`Array.from(document.querySelectorAll('[role="dialog"] button')).some(b=>(b.getAttribute('aria-label')||b.textContent.trim())===${JSON.stringify(`Duplicate ${name}`)}&&!b.disabled)`);
   await browser('wait','--fn',"document.getAnimations().every(a=>a.playState!=='running'||!Number.isFinite(a.effect?.getTiming().iterations))");
   await browser('snapshot','-i');await browser('find','role','combobox','click','--name','Target Section','--exact');
   await browser('wait','--fn',"Array.from(document.querySelectorAll('[role=option]')).some(o=>o.textContent.trim()==='Destination'&&o.getClientRects().length)");
   await browser('wait','--fn',"document.getAnimations().every(a=>a.playState!=='running'||!Number.isFinite(a.effect?.getTiming().iterations))");
   await browser('snapshot','-i');await browser('find','role','option','click','--name','Destination','--exact');
   await click('Review current source and gap');
   await browser('wait','--fn',`Array.from(document.querySelectorAll('[role="dialog"] button')).some(b=>(b.getAttribute('aria-label')||b.textContent.trim())===${JSON.stringify(`Duplicate ${name}`)}&&!b.disabled)`);
   if(source.type==='step')await capture('step-review');
   if(source.type==='gif')await browser('set','viewport','390','844');
   await click(`Duplicate ${name}`,true);await browser('wait','--text',`${name} duplicated`);
   await waitFor(()=>((canonical(peer.doc) as DocumentDraft).sections.flatMap(v=>v.blocks).filter(v=>v.type===source.type).length===2),'confirmed copy fanout');
   const copied=(await durable(s.id)).draft.sections[1]!.blocks.find(v=>v.type===source.type&&v.id!==source.id)!;
   expect(copied).toBeDefined();expect(copied.id).not.toBe(source.id);
   const expected=structuredClone(source);expected.id=copied.id;
   if(expected.type==='step'&&copied.type==='step'&&source.type==='step'){
    expect(copied.annotations).toHaveLength(2);expect(new Set(copied.annotations.map(v=>v.id)).size).toBe(2);
    expect(copied.annotations.some(v=>source.annotations.some(old=>old.id===v.id))).toBe(false);
    expected.annotations.forEach((v,i)=>v.id=copied.annotations[i]!.id);
   }
   expect(copied).toEqual(expected);
   expect((await durable(s.id)).draft.sections[0]!.blocks.find(v=>v.id===source.id)).toEqual(source);
   const table=source.type==='text'?'document_text_operations':source.type==='tip'||source.type==='alert'?'document_callout_operations':`document_${source.type}_operations`;
   const operation=(await fixture.db.unsafe(`SELECT duplicate_source FROM ${table} WHERE content_id=$1::ulid AND action='duplicate' ORDER BY revision DESC LIMIT 1`,[s.id]))[0];
   expect(operation.duplicate_source).toEqual({blockId:source.id,blockDigest:createHash('sha256').update(JSON.stringify(source)).digest('hex'),annotationIds:copied.type==='step'?copied.annotations.map(v=>v.id):[]});
   const confirmed=await pin(s.id,s.projectId);
   expect(confirmed).toEqual({revision:before.revision+1,project:before.project+1,history:before.history+1,audit:before.audit+1});
   const history=(await fixture.db`SELECT h.projection,a.operation,a.actor_id::text FROM content_history h JOIN audit_events a ON a.id=h.audit_event_id WHERE h.content_id=${s.id} ORDER BY h.revision DESC LIMIT 1`)[0];
   expect(history.projection).toEqual((await durable(s.id)).draft);expect(history.operation).toContain('duplicat');expect(history.actor_id).toBe(s.actor.userId);
   if(source.type==='step')await capture('step-confirmed');
   if(source.type==='gif')await capture('gif-confirmed');
   await click('Done · Return to editor');await browser('wait','--fn',"document.activeElement?.id==='draft-selected-heading'||document.activeElement?.getAttribute('aria-label')==='Document block body'");await saved();
   if(source.type==='text'){
    const snapshot=await browser('snapshot','-i');const ref=snapshot.split('\n').find(v=>v.includes('textbox "Document block body"'))?.match(/\bref=(\w+)/)?.[1];
    if(!ref)throw Error('Copied Text body is unavailable');await browser('focus',`@${ref}`);await browser('press','Control+End');await browser('keyboard','type',' Independent copied body edit');
    await waitDraft128(s.id,draft=>JSON.stringify(draft.sections[1]!.blocks.find(block=>block.id===copied.id)).includes('Independent copied body edit'),'complete copied native body persisted');await saved();
    expect((await durable(s.id)).draft.sections[0]!.blocks.find(v=>v.id===source.id)).toEqual(source);
    expect(JSON.stringify((await durable(s.id)).draft.sections[1]!.blocks.find(v=>v.id===copied.id))).toContain('Independent copied body edit');
    await click('Undo');await saved();
    const until=Date.now()+5000;while(JSON.stringify((await durable(s.id)).draft.sections[1]!.blocks.find(v=>v.id===copied.id))!==JSON.stringify(expected)){if(Date.now()>until)throw Error('Native body Undo did not restore copied content');await Bun.sleep(20);}
   }
   const inverseBase=await pin(s.id,s.projectId);
   await click('Undo');await saved();await waitFor(()=>!(canonical(peer.doc) as DocumentDraft).sections.flatMap(v=>v.blocks).some(v=>v.id===copied.id),'copy hidden');
   expect((await durable(s.id)).draft.sections[0]!.blocks.find(v=>v.id===source.id)).toEqual(source);
   await click('Redo');await saved();await waitFor(()=>(canonical(peer.doc) as DocumentDraft).sections.flatMap(v=>v.blocks).some(v=>v.id===copied.id),'same copy restored');
   expect((await durable(s.id)).draft.sections[1]!.blocks.find(v=>v.id===copied.id)).toEqual(expected);
   expect(await pin(s.id,s.projectId)).toEqual({revision:inverseBase.revision+2,project:inverseBase.project+2,history:inverseBase.history+2,audit:inverseBase.audit+2});
   await browser('set','viewport','1280','800');
  }
  expect((await durable(s.id)).draft.sections[0]!.blocks).toEqual(originals);
  expect((await durable(s.id)).draft.sections[1]!.blocks).toHaveLength(7);
  for(const row of initialHistory)expect((await fixture.db`SELECT * FROM content_history WHERE id=${row.id}`)[0]).toEqual(row);
  for(const row of initialAudit)expect((await fixture.db`SELECT * FROM audit_events WHERE id=${row.id}`)[0]).toEqual(row);
  expect(await fixture.db`SELECT asset_id::text,reference_kind,reference_id::text FROM media_references WHERE project_id=${s.projectId} AND reference_kind='draft' ORDER BY asset_id`).toEqual(initialRefs);
  for(const asset of [s.image,s.gif]){
   expect(createHash('sha256').update(await readFile(asset.path)).digest('hex')).toBe(createHash('sha256').update(asset.bytes).digest('hex'));
   expect((await fixture.db`SELECT id FROM media_assets WHERE project_id=${s.projectId}`)).toHaveLength(2);
   expect((await fixture.db`SELECT reference_id FROM media_references WHERE asset_id=${asset.id} AND reference_kind='history'`).length).toBeGreaterThan(20);
  }
  expect(peer.prematureCloses()).toBe(0);await capture('editor-complete');
 }catch(error){await browser('screenshot',`${evidence}/failure-viewport.png`);await Bun.write(`${evidence}/failure.snapshot.txt`,await browser('snapshot'));await Bun.write(`${evidence}/failure.body.txt`,String(await evaluate('document.body.innerText')));throw error;}finally{await peer.close();}
},180000);

async function conserved(id: string, projectId: string) {
 return {
  content: (await fixture.db`SELECT * FROM contents WHERE id=${id}`)[0],
  draft: (await fixture.db`SELECT * FROM content_drafts WHERE content_id=${id}`)[0],
  history: await fixture.db`SELECT * FROM content_history WHERE content_id=${id} ORDER BY revision`,
  audit: await fixture.db`SELECT * FROM audit_events WHERE target_id=${id} ORDER BY id`,
  references: await fixture.db`SELECT * FROM media_references WHERE project_id=${projectId} ORDER BY asset_id,reference_kind,reference_id`,
  media: await fixture.db`SELECT * FROM media_assets WHERE project_id=${projectId} ORDER BY id`,
 };
}
async function waitRead(path: string, status: number, start: number) {
 await waitFor(() => privateReads.slice(start).some(read => read.path === path && read.status === status), `actual private read ${status}`);
}
async function mountEditor(s: Awaited<ReturnType<typeof setup>>, member = false) {
 const actor = member ? s.peer : s.actor;
 mount = { receipt: (await fixture.request(`/api/contents/${s.id}`, actor.client)).data, actorId: actor.userId, cookie: actor.client.cookie };
 await browser('set', 'viewport', '1280', '800');
 await browser('open', `${server.url.origin}/mount`); await saved();
 await selectSource((await durable(s.id)).draft.sections[0]!.blocks[0]!);
 const readsStart = privateReads.length;
 await openBlockDuplicate((await durable(s.id)).draft.sections[0]!.blocks[0]!); await browser('wait', '--text', 'Image preview unavailable');
 return readsStart;
}
async function waitFailedImageAuthority(s: Awaited<ReturnType<typeof setup>>, start: number) {
 const mediaPath = `/api/projects/${s.projectId}/media/${s.image.id}/original`, contentPath = `/api/contents/${s.id}`;
 // The successful read must follow the real failed preview, rather than proving
 // only that initial preparation was authorized before image delivery failed.
 await waitFor(() => {
  const reads = privateReads.slice(start), failed = reads.findIndex(read => read.path === mediaPath && read.status === 503);
  return failed >= 0 && reads.slice(failed + 1).some(read => read.path === contentPath && read.status === 200);
 }, 'failed image followed by current authority');
}
async function failureEvidence(phase: string) {
 await browser('screenshot', `${evidence}/${phase}-failure.png`);
 await Bun.write(`${evidence}/${phase}-failure.snapshot.txt`, await browser('snapshot'));
 await Bun.write(`${evidence}/${phase}-failure-focus.json`,JSON.stringify(await evaluate("(()=>{const e=document.activeElement;return {html:e?.outerHTML.slice(0,1200),disabled:e?.disabled,inert:!!e?.closest('[inert]'),rect:e?.getBoundingClientRect().toJSON()}})()")));
}
nativeTest('a real missing owned original retains review without writes and native Retry repairs duplication', async () => {
 const s = await setup('duplicate-repair-125'), peer = connect(s.peer.client, s.id);
 const before = await conserved(s.id, s.projectId), source = (await durable(s.id)).draft.sections[0]!.blocks[0]!;
 const displaced = `${s.image.path}.owned-repair-125`; let missing = false;
 try {
  await peer.ready(); await rename(s.image.path, displaced); missing = true;
  const readsStart = await mountEditor(s);
  await waitFailedImageAuthority(s, readsStart);
  expect(await evaluate("Array.from(document.querySelectorAll('[role=dialog] button')).find(b=>(b.getAttribute('aria-label')||b.textContent.trim())==='Duplicate Step').disabled")).toBe(true);
  const review = String(await evaluate("document.querySelector('[role=dialog]').innerText"));
  for (const text of ['Source instruction', 'Rich saved Step prose', 'Source image', 'Saved Box', 'Saved Arrow', 'Crop: x 0.1', 'https://example.test/source']) expect(review).toContain(text);
  await capture('missing-original'); expect(await conserved(s.id, s.projectId)).toEqual(before);
  await rename(displaced, s.image.path); missing = false;
  expect(await readFile(s.image.path)).toEqual(s.image.bytes);
  const repairReads = privateReads.length; await click('Retry image', true);
  await waitRead(`/api/projects/${s.projectId}/media/${s.image.id}/original`, 200, repairReads);
  await browser('wait', '--fn', "Array.from(document.querySelectorAll('[role=dialog] button')).some(b=>(b.getAttribute('aria-label')||b.textContent.trim())==='Duplicate Step'&&!b.disabled)");
  expect(await evaluate("Array.from(document.querySelectorAll('[role=dialog] img')).every(i=>i.complete&&i.naturalWidth===80&&i.naturalHeight===48)")).toBe(true);
  await capture('repaired-original'); expect(await conserved(s.id, s.projectId)).toEqual(before);
  await click('Duplicate Step', true); await browser('wait', '--text', 'Step duplicated');
  await waitFor(() => (canonical(peer.doc) as DocumentDraft).sections[0]!.blocks.filter(block => block.type === 'step').length === 2, 'repaired copy fanout');
  const draft = (await durable(s.id)).draft, copied = draft.sections[0]!.blocks[1]!;
  expect(draft.sections[0]!.blocks[0]).toEqual(source); expect(copied.type).toBe('step');
  const expected = structuredClone(source); expected.id = copied.id;
  if (expected.type === 'step' && copied.type === 'step') {
   expect(copied.annotations.some(mark => expected.annotations.some(old => old.id === mark.id))).toBe(false);
   expected.annotations.forEach((mark, index) => mark.id = copied.annotations[index]!.id);
  }
  expect(copied).toEqual(expected);
  const after = await conserved(s.id, s.projectId);
  expect(after.content.revision).toBe(before.content.revision + 1);
  expect(after.history).toHaveLength(before.history.length + 1); expect(after.audit).toHaveLength(before.audit.length + 1);
  for (const row of before.history) expect(after.history.find((saved: { id: string }) => saved.id === row.id)).toEqual(row);
  for (const row of before.audit) expect(after.audit.find((saved: { id: string }) => saved.id === row.id)).toEqual(row);
  expect(after.media).toEqual(before.media);
  expect(after.references.filter((row: { reference_kind: string }) => row.reference_kind === 'draft')).toEqual(before.references.filter((row: { reference_kind: string }) => row.reference_kind === 'draft'));
  expect(await readFile(s.image.path)).toEqual(s.image.bytes); expect(await readFile(s.gif.path)).toEqual(s.gif.bytes);
  await capture('repair-confirmed'); await click('Done · Return to editor'); await saved();
  expect(peer.prematureCloses()).toBe(0);
 } catch (error) { await failureEvidence('repair'); throw error; }
 finally { try { if (missing) await rename(displaced, s.image.path); } finally { await peer.close(); } }
}, 90000);

nativeTest('Document metadata follows Draft details and retained proposals survive native block selection', async () => {
 const s = await setup('metadata-context-126'), peer = connect(s.peer.client, s.id);
 const before = await conserved(s.id, s.projectId), source = (await durable(s.id)).draft.sections[0]!.blocks[0]!;
 const initialPin = await pin(s.id, s.projectId);
 const noMetadataForm = "document.querySelector('.draft-metadata-editor')===null&&!Array.from(document.querySelectorAll('label')).some(label=>['Language','Tags'].includes(label.textContent.trim()))";
 async function details() {
  await click('Document settings');
  await browser('wait', '--fn', "document.querySelector('input[id$=\"-locale\"]')!==null");
 }
 async function field(label: string, value: string) {
  await browser('snapshot', '-i'); await browser('find', 'label', label, 'fill', value);
 }
 async function addTag(value:string) {
  await field('New tag',value); await browser('press','Enter');
  expect(await evaluate("document.activeElement?.getAttribute('aria-label')==='New tag'&&document.activeElement.value===''")).toBe(true);
 }
 async function reviewByKeyboard() {
  await closeDetails128();
  const line = (await browser('snapshot', '-i')).split('\n').find(value => value.includes('button "Review metadata proposal"'));
  const ref = line?.match(/\bref=(\w+)/)?.[1];
  if (!ref) throw Error('Current Review metadata proposal control is unavailable');
  await browser('focus', `@${ref}`); await browser('press', 'Enter');
  await browser('wait', '--fn', "document.activeElement?.matches('input[id$=\"-locale\"]')===true");
  expect(await evaluate('document.activeElement.labels[0].textContent.trim()')).toBe('Language');
  expect(await evaluate('document.activeElement.value')).toBe('hi-IN');
  expect(await evaluate("Array.from(document.querySelectorAll('.draft-tag-chips li > span')).map(tag=>tag.textContent).join('\\n')")).toBe('भारत\nLiteral <tag>');
  expect(await evaluate("(()=>{const r=document.activeElement.getBoundingClientRect();return r.width>0&&r.height>0&&r.left>=0&&r.right<=innerWidth&&r.top>=0&&r.bottom<=innerHeight})()")).toBe(true);
 }
 try {
  await peer.ready();
  mount = { receipt: (await fixture.request(`/api/contents/${s.id}`, s.actor.client)).data, actorId: s.actor.userId, cookie: s.actor.client.cookie };
  await browser('set', 'viewport', '1280', '800'); await browser('open', `${server.url.origin}/mount`); await saved();
  // Keep initial selection unchanged; test the ordinary native block choice.
  await selectSource(source); expect(await evaluate(noMetadataForm)).toBe(true);
  await capture('metadata-step-pristine'); await details();
  await field('Language', 'hi-IN'); await addTag('भारत'); await addTag('Literal <tag>');
  expect(await conserved(s.id, s.projectId)).toEqual(before);
  await selectSource(source); expect(await evaluate(noMetadataForm)).toBe(true);
  await browser('wait', '--text', 'Unapplied metadata · Not saved');
  expect(await evaluate("document.querySelector('[aria-label=\"More Document actions\"]')===null")).toBe(true);
  expect(await evaluate("document.querySelector('button[aria-label=\"Back to saved Draft\"]').disabled")).toBe(true);
  await capture('metadata-step-proposal');
  await reviewByKeyboard(); await capture('metadata-details-proposal');
  await browser('set', 'viewport', '390', '844'); await selectSource(source);
  expect(await evaluate(noMetadataForm)).toBe(true); await reviewByKeyboard();
  expect(await conserved(s.id, s.projectId)).toEqual(before);
  await click('Save details'); await saved();
  await waitFor(() => (canonical(peer.doc) as DocumentDraft).locale === 'hi-IN', 'contextual metadata Apply fanout');
  const applied = await pin(s.id, s.projectId);
  expect(applied).toEqual({ revision: initialPin.revision + 1, project: initialPin.project + 1, history: initialPin.history + 1, audit: initialPin.audit + 1 });
  expect((await durable(s.id)).draft).toMatchObject({ locale: 'hi-IN', tags: ['भारत', 'Literal <tag>'] });
  const event = (await fixture.db`SELECT h.projection,a.actor_id::text,a.operation FROM content_history h JOIN audit_events a ON a.id=h.audit_event_id WHERE h.content_id=${s.id} ORDER BY h.revision DESC LIMIT 1`)[0];
  expect(event.projection).toEqual((await durable(s.id)).draft); expect(event.actor_id).toBe(s.actor.userId); expect(event.operation).toBe('content.draft.edited');
  await selectSource(source); expect(await evaluate(noMetadataForm)).toBe(true);
  await click('Undo'); await saved(); await waitFor(() => (canonical(peer.doc) as DocumentDraft).locale === 'en', 'metadata Undo from Step');
  expect((await durable(s.id)).draft).toMatchObject({ locale: 'en', tags: [] });
  await click('Redo'); await saved(); await waitFor(() => (canonical(peer.doc) as DocumentDraft).locale === 'hi-IN', 'metadata Redo from Step');
  expect((await durable(s.id)).draft).toMatchObject({ locale: 'hi-IN', tags: ['भारत', 'Literal <tag>'] });
  expect(await pin(s.id, s.projectId)).toEqual({ revision: applied.revision + 2, project: applied.project + 2, history: applied.history + 2, audit: applied.audit + 2 });
  const beforeDiscard = await conserved(s.id, s.projectId);
  await details(); await field('Language', 'fr'); await addTag('Unapplied only');
  await selectSource(source); expect(await evaluate(noMetadataForm)).toBe(true); await click('Discard metadata proposal');
  await browser('wait', '--fn', "!document.body.innerText.includes('Unapplied metadata · Not saved')");
  await browser('wait', '--fn', "document.activeElement?.id==='draft-selected-heading'");
  expect(await evaluate(noMetadataForm)).toBe(true); expect(await conserved(s.id, s.projectId)).toEqual(beforeDiscard);
  await details(); expect(await evaluate("document.querySelector('input[id$=\"-locale\"]').value")).toBe('hi-IN');
  expect(await evaluate("Array.from(document.querySelectorAll('.draft-tag-chips li > span')).map(tag=>tag.textContent).join('\\n')")).toBe('भारत\nLiteral <tag>');
  await capture('metadata-details-saved');
  expect((await durable(s.id)).draft.sections[0]!.blocks[0]).toEqual(source);
  expect(await readFile(s.image.path)).toEqual(s.image.bytes); expect(peer.prematureCloses()).toBe(0);
 } catch (error) { await failureEvidence('metadata-context'); throw error; }
 finally { await peer.close(); }
}, 90000);

nativeTest('real Project Member removal refuses media and authority and disposes the private duplicate review', async () => {
 const s = await setup('duplicate-access-125');
 const before = await conserved(s.id, s.projectId), displaced = `${s.image.path}.owned-access-125`; let missing = false;
 try {
  await rename(s.image.path, displaced); missing = true;
  const readsStart = await mountEditor(s, true);
  await waitFailedImageAuthority(s, readsStart);
  expect(await conserved(s.id, s.projectId)).toEqual(before); await capture('member-failed-preview');
  await rename(displaced, s.image.path); missing = false;
  const deniedReads = privateReads.length;
  expect((await fixture.request(`/api/projects/${s.projectId}/members/${s.peer.userId}/remove`, s.actor.client, {})).status).toBe(200);
  const retryMounted=await evaluate("Array.from(document.querySelectorAll('[role=dialog] button')).some(button=>button.textContent.trim()==='Retry image'&&!button.disabled)");
  let nativeRetry=false;
  if(retryMounted){
   try {await click('Retry image',true);nativeRetry=true;}
   catch(error){if(!await evaluate("window.duplicationDenied===true&&!document.querySelector('[role=dialog]')"))throw error;}
  }
  if(!nativeRetry){
   // A current canvas read may revoke the whole private editor before a retry
   // remains actionable. Verify the real media route after that disposal too.
   await browser('wait','--text','Project unavailable');
   const response=await fetch(`${server.url.origin}/api/projects/${s.projectId}/media/${s.image.id}/original`,{headers:{cookie:s.peer.client.cookie,origin:server.url.origin}});
   expect(response.status).toBe(404);await response.arrayBuffer();
  }
  console.info('Observed Member access disposal:',nativeRetry?'native image Retry':'reactive authority clearing; separate real media denial');
  await waitRead(`/api/projects/${s.projectId}/media/${s.image.id}/original`, 404, deniedReads);
  await waitRead(`/api/contents/${s.id}`, 404, deniedReads);
  await browser('wait', '--text', 'Project unavailable');
  expect(await evaluate('window.duplicationDenied')).toBe(true);
  expect(await evaluate("document.querySelector('[role=dialog]')===null&&document.querySelectorAll('img,input,textarea,[contenteditable=true]').length===0")).toBe(true);
  const body = String(await evaluate('document.body.innerText'));
  for (const text of ['Saved title', 'Saved summary', 'Source instruction', 'Rich saved Step prose', 'Source image', 'Saved Box', 'Saved Arrow', 'https://example.test/source', 'Destination']) expect(body).not.toContain(text);
  await capture('member-access-cleared'); expect(await conserved(s.id, s.projectId)).toEqual(before);
  expect((await fixture.request(`/api/contents/${s.id}`, s.peer.client)).status).toBe(404);
  expect((await fixture.request(`/api/contents/${s.id}`, s.actor.client)).status).toBe(200);
  expect(await readFile(s.image.path)).toEqual(s.image.bytes); expect(await readFile(s.gif.path)).toEqual(s.gif.bytes);
 } catch (error) { await failureEvidence('access'); throw error; }
 finally { if (missing) await rename(displaced, s.image.path); }
}, 90000);

nativeTest('Document header actions fit both widths and healthy editors omit Reconnect without saved writes', async () => {
 const s = await setup('document-header-127'), before = await conserved(s.id, s.projectId);
 let serviceStopped = false;
 try {
  mount = { receipt: (await fixture.request(`/api/contents/${s.id}`, s.actor.client)).data, actorId: s.actor.userId, cookie: s.actor.client.cookie };
  await browser('set', 'viewport', '1280', '800'); await browser('open', `${server.url.origin}/mount`); await saved();
  expect(await evaluate("!Array.from(document.querySelectorAll('button')).some(button=>button.textContent.trim()==='Reconnect & check')")).toBe(true);
  expect(await evaluate("document.querySelector('.draft-editor h1').textContent")).toBe((await durable(s.id)).draft.title);
  for (const [width, height, label] of [[1280,800,'desktop'],[390,844,'narrow']] as const) {
   await browser('set', 'viewport', String(width), String(height)); await browser('scroll', 'up', '10000');
   await browser('wait', '--fn', "document.getAnimations().every(animation=>animation.playState!=='running'||!Number.isFinite(animation.effect?.getTiming().iterations))");
   const header=await evaluate("(()=>{const h=document.querySelector('[aria-label=\"Document editor header\"]');return h?{rect:h.getBoundingClientRect().toJSON(),heading:h.querySelector('h1')?.textContent,text:h.textContent,actions:Array.from(h.querySelectorAll('button')).map(button=>button.getAttribute('aria-label')||button.textContent.trim()),save:!!Array.from(document.querySelectorAll('.draft-editor-header-details [role=status]')).find(status=>status.textContent.includes('All changes saved')),context:document.querySelector('.draft-editor-header-details').textContent,contextActions:Array.from(document.querySelectorAll('.draft-editor-header-details button')).map(button=>button.getAttribute('aria-label')||button.textContent.trim())}:null})()");
   expect(header).not.toBeNull();expect(header.heading).toBe((await durable(s.id)).draft.title);expect(header.save).toBe(true);
   expect(await evaluate("document.querySelectorAll('.draft-editor-person').length")).toBe(0);expect(header.contextActions).toContain('Undo');expect(header.contextActions).toContain('Redo');
   expect(header.rect.height<= (width===1280?260:420)).toBe(true);
   await Bun.write(`${evidence}/document-header-132-${label}-layout.json`,JSON.stringify(header));
   const names = ['Back to saved Draft', 'Document settings', 'Preview Document', 'Publish', 'Share Document'];
   for(const name of names)expect(header.actions).toContain(name);
   const bounds = await evaluate(`Array.from(document.querySelectorAll('button')).filter(button=>${JSON.stringify(names)}.includes(button.getAttribute('aria-label')||button.textContent.trim())).map(button=>({name:button.getAttribute('aria-label')||button.textContent.trim(),rect:button.getBoundingClientRect().toJSON()}))`);
   expect(bounds).toHaveLength(5);
   for (const {rect} of bounds) expect(rect.width>0&&rect.height>=44&&rect.left>=0&&rect.right<=width&&rect.top>=0&&rect.bottom<=height).toBe(true);
   for (let first=0;first<bounds.length;first++) for (let second=first+1;second<bounds.length;second++) {
    const a=bounds[first].rect,b=bounds[second].rect;
    expect(a.right<=b.left||b.right<=a.left||a.bottom<=b.top||b.bottom<=a.top).toBe(true);
   }
   expect(await evaluate('document.documentElement.scrollWidth<=innerWidth')).toBe(true);
   expect(await evaluate("document.querySelector('[aria-label=\"More Document actions\"]')===null")).toBe(true);
   const line=(await browser('snapshot','-i')).split('\n').find(value=>value.includes('button "Document settings"'));
   const ref=line?.match(/\bref=(\w+)/)?.[1]; if(!ref)throw Error('Current Document settings control is unavailable');
   await browser('focus',`@${ref}`);await browser('press','Enter');await browser('wait','--fn',"document.querySelector('[role=dialog].document-editor-inspector')!==null");
   expect(await evaluate("document.activeElement.closest('[role=dialog]')!==null")).toBe(true);
   await browser('press','Escape');await browser('wait','--fn',"!document.querySelector('[role=dialog]')");
   expect(await evaluate("(()=>{const rect=document.activeElement.getBoundingClientRect();return rect.width>0&&rect.height>=44&&rect.left>=0&&rect.right<=innerWidth&&rect.top>=0&&rect.bottom<=innerHeight})()")).toBe(true);
   expect(await conserved(s.id,s.projectId)).toEqual(before);
   await browser('screenshot',`${evidence}/document-header-127-${label}-viewport.png`);
  }

  await selectSource((await durable(s.id)).draft.sections[0]!.blocks[0]!);
  expect(await evaluate("!Array.from(document.querySelectorAll('button')).some(button=>button.textContent.trim()==='Reconnect & check')")).toBe(true);
  expect(await evaluate("document.querySelector('.draft-editor h1').textContent")).toBe((await durable(s.id)).draft.title);
  expect(await conserved(s.id,s.projectId)).toEqual(before);
  // Leave narrow contextual details natively before using global recovery.
  // The selected block and any controlled proposals remain in the coordinator.
  await closeDetails128();
  // Real owner shutdown closes the authenticated socket; no transport state is
  // injected. Restore the same listener/authority before the native retry.
  serviceStopped = true; await service.close();
  await browser('wait', '--fn', "Array.from(document.querySelectorAll('button')).some(button=>button.textContent.trim()==='Reconnect & check'&&!button.disabled)");
  await expandedHeaderRecovery({browser,evaluate,kind:'document',evidencePrefix:`${evidence}/persistent144`});
  expect(await conserved(s.id,s.projectId)).toEqual(before);
  await browser('scroll', 'up', '10000');
  await browser('screenshot',`${evidence}/document-header-127-disconnected-narrow.png`);
  // Invoke the visible real recovery control before restoration, so automatic
  // reconnect cannot erase the action before its native click is observed.
  const retryLine=(await browser('snapshot','-i')).split('\n').find(value=>value.includes('button "Reconnect & check"'));
  const retryRef=retryLine?.match(/\bref=(\w+)/)?.[1]; if(!retryRef)throw Error('Current disconnected recovery control is unavailable');
  await browser('focus',`@${retryRef}`); await browser('press','Enter');
  await restoreService(); serviceStopped = false;
  await saved();
  await browser('wait', '--fn', "!Array.from(document.querySelectorAll('button')).some(button=>button.textContent.trim()==='Reconnect & check')");
  await Bun.write(`${evidence}/document-header-127-recovered-focus.json`,JSON.stringify(await evaluate("({tag:document.activeElement.tagName,id:document.activeElement.id,isBody:document.activeElement===document.body,isHeading:document.activeElement===document.querySelector('.draft-editor h1')})")));
  expect(await evaluate("document.activeElement===document.querySelector('.draft-editor h1')")).toBe(true);
  expect(await evaluate("(()=>{const rect=document.activeElement.getBoundingClientRect();return rect.width>0&&rect.height>0&&rect.left>=0&&rect.right<=innerWidth&&rect.top>=0&&rect.bottom<=innerHeight})()")).toBe(true);
  expect(await conserved(s.id,s.projectId)).toEqual(before);
  await browser('scroll', 'up', '10000'); await browser('screenshot',`${evidence}/document-header-127-reconnected-narrow.png`);
  const project=(await fixture.request(`/api/projects/${s.projectId}`,s.actor.client)).data.project;
  mount={receipt:(await fixture.request(`/api/contents/${s.id}`,s.actor.client)).data,actorId:s.actor.userId,cookie:s.actor.client.cookie,manage:project};
  await browser('open',`${server.url.origin}/mount`);await saved();const lifecycleBase=await repairPin129(s.id,s.projectId);
  // Saved-Document management is reached after leaving the working editor.
  expect(await evaluate("document.querySelector('[aria-label=\"More Document actions\"]')===null")).toBe(true);
  await click('Back to saved Draft');await browser('wait','--fn',"document.querySelector('.content-draft')!==null&&!document.querySelector('.draft-editor')");
  async function chooseSavedAction(name:string) {
   await click('More Document actions');
   await browser('wait','--fn',"!!document.querySelector('[role=menuitem]') && document.getAnimations().every(a=>a.playState!=='running'||!Number.isFinite(a.effect?.getTiming().iterations))");
   const line=(await browser('snapshot','-i')).split('\n').find(value=>value.includes(`menuitem "${name}"`));
   const action=line?.match(/\bref=(\w+)/)?.[1];
   if(!action)throw Error(`Missing saved Document action: ${name}`);
   await browser('click','@'+action);
  }
  for(const width of [1280,390])for(const cancel of ['Cancel','Escape']){
   await browser('set','viewport',String(width),width===390?'844':'800');await browser('scroll','up','10000');
   // The fixture is an 80px screenshot. Its notes must have room to wrap
   // on narrow screens even though the image must stay at natural size.
   await browser('wait','--fn',`(()=>{const frame=document.querySelector('.saved-document-block-step .document-annotated-image');
     const image=frame?.querySelector('img'), caption=frame?.querySelector('.document-callout-caption-list');
     return image?.naturalWidth===80 && image.getBoundingClientRect().width<=80 && caption?.getBoundingClientRect().width>160;
   })()`);
   await chooseSavedAction('Duplicate Document');
   await browser('wait','--fn',"document.querySelector('[role=dialog]')!==null&&!document.querySelector('[role=menu]')");
   await browser('wait','--fn',"document.activeElement.closest('[role=dialog]')!==null");
   expect(await evaluate("document.querySelectorAll('[role=dialog]').length===1&&document.activeElement.closest('[role=dialog]')!==null")).toBe(true);
   if(cancel==='Cancel')await browser('wait','--fn',"Array.from(document.querySelectorAll('[role=dialog] button')).some(button=>(button.getAttribute('aria-label')||button.textContent.trim())==='Cancel'&&!button.disabled)");
   await browser('screenshot',`${evidence}/document-saved-133-${width}-duplicate-dialog.png`);
   await Bun.write(`${evidence}/document-saved-133-${width}-duplicate-dialog-focus.json`,JSON.stringify(await evaluate("({html:document.activeElement.outerHTML.slice(0,1200),insideDialog:!!document.activeElement.closest('[role=dialog]')})")));
   if(cancel==='Escape')await browser('press','Escape');else await click('Cancel',true);
   await browser('wait','--fn',"!document.querySelector('[role=dialog],[role=menu]')&&document.activeElement.getAttribute('aria-label')==='More Document actions'");
   expect(await evaluate("(()=>{const e=document.activeElement,r=e.getBoundingClientRect();return e.isConnected&&!e.disabled&&r.height>=44&&r.left>=0&&r.right<=innerWidth&&r.top>=0&&r.bottom<=innerHeight&&!!document.querySelector('.content-draft')})()")).toBe(true);
   expect(await repairPin129(s.id,s.projectId)).toEqual(lifecycleBase);await browser('screenshot',`${evidence}/document-saved-133-${width}-duplicate-${cancel.toLowerCase()}.png`);
  }
  await chooseSavedAction('Document history');expect(await evaluate('window.duplicationHistory')).toBe(true);
  expect(await repairPin129(s.id,s.projectId)).toEqual(lifecycleBase);
  expect(await readFile(s.image.path)).toEqual(s.image.bytes); expect(await readFile(s.gif.path)).toEqual(s.gif.bytes);
 } catch(error) { await failureEvidence('document-header-127'); throw error; }
 finally { if(serviceStopped) await restoreService(); }
},90000);

nativeTest('Document canvas keeps all seven ordered blocks with inline title editing and one live body owner', async () => {
 const s = await setup('document-canvas-128'), peer = connect(s.peer.client, s.id);
 const before = await conserved(s.id, s.projectId), original = (await durable(s.id)).draft;
 try {
  await peer.ready();
  mount = {receipt:(await fixture.request(`/api/contents/${s.id}`,s.actor.client)).data,actorId:s.actor.userId,cookie:s.actor.client.cookie};
  await browser('set','viewport','1280','800');await browser('open',`${server.url.origin}/mount`);await saved();
  // Keep the ordered canvas visible; navigation opens only on request.
  expect(await evaluate("document.querySelector('[aria-label=\"Document canvas\"]')!==null")).toBe(true);
  const section=original.sections[0]!,step=section.blocks[0]!,text=section.blocks.find(block=>block.type==='text')!;
  const canvas='[aria-label="Document canvas"]';
  const cards=`${canvas} [data-document-block-id]`;
  expect(await evaluate(`Array.from(document.querySelectorAll(${JSON.stringify(cards)})).map(card=>card.getAttribute('data-document-block-id'))`)).toEqual(section.blocks.map(block=>block.id));
  const desktop=await evaluate(`document.querySelector(${JSON.stringify(canvas)}).getBoundingClientRect().toJSON()`);
  expect(desktop.width>0).toBe(true);
  expect(await evaluate("document.querySelector('.draft-outline-desktop')===null")).toBe(true);
  expect(await evaluate("document.querySelector('[role=dialog]')===null")).toBe(true);
  expect(await conserved(s.id,s.projectId)).toEqual(before);
  await browser('screenshot',`${evidence}/document-canvas-128-desktop.png`,'--full');
  await selectCanvasBody128(text.id);await browser('wait','--fn',"document.querySelectorAll('[contenteditable=true]').length===1");
  expect(await evaluate(`document.querySelector('[contenteditable=true]').closest('[data-document-block-id]').getAttribute('data-document-block-id')`)).toBe(text.id);
  expect(await evaluate("document.querySelector('[role=dialog]')===null")).toBe(true);
  await evaluate("window.documentCanvasBody128=document.querySelector('[contenteditable=true]');true");
  const nativeBody=(await browser('snapshot','-i')).split('\n').find(line=>line.includes('textbox "Document block body"'))?.match(/\bref=(\w+)/)?.[1];
  if(!nativeBody)throw Error('Selected Text native body is unavailable');
  await browser('focus',`@${nativeBody}`);await browser('press','Control+End');await browser('keyboard','type',' Inline canvas edit128');
  await waitDraft128(s.id,draft=>JSON.stringify(draft.sections[0]!.blocks.find(block=>block.id===text.id)).includes('Inline canvas edit128'),'native canvas body save');
  await saved();await waitFor(()=>JSON.stringify(canonical(peer.doc)).includes('Inline canvas edit128'),'native canvas body peer fanout');
  expect((await durable(s.id)).draft.sections[0]!.blocks.filter(block=>block.id!==text.id)).toEqual(section.blocks.filter(block=>block.id!==text.id));
  await click('Undo');await saved();await waitDraft128(s.id,draft=>JSON.stringify(draft)===JSON.stringify(original),'native canvas body Undo');
  await click('Redo');await saved();await waitDraft128(s.id,draft=>JSON.stringify(draft).includes('Inline canvas edit128'),'native canvas body Redo');
  await click('Undo');await saved();await waitDraft128(s.id,draft=>JSON.stringify(draft)===JSON.stringify(original),'native canvas body restored');
  await browser('set','viewport','390','844');
  expect(await evaluate("document.querySelectorAll('[contenteditable=true]').length===1&&document.querySelector('[contenteditable=true]')===window.documentCanvasBody128")).toBe(true);
  expect(await evaluate('document.documentElement.scrollWidth<=innerWidth')).toBe(true);
  await focusCanvasTitle128(step.id);
  const literalTitle='  Literal Step title128 that wraps on a phone without cutting off the last word  ';
  await browser('snapshot','-i');await browser('find','label','Step title','fill',literalTitle);await saved();
  expect(await evaluate(`(()=>{const title=document.querySelector('[data-canvas-selected=true] .document-editor-inline-fields textarea');
   return {value:title.value,wrapped:title.clientHeight>44,readable:title.clientHeight>=title.scrollHeight && title.clientWidth>=title.scrollWidth};})()`))
    .toEqual({value:literalTitle,wrapped:true,readable:true});
  await browser('set','viewport','1280','800');
  await click('Undo');await saved();await waitDraft128(s.id,draft=>JSON.stringify(draft)===JSON.stringify(original),'literal label Undo restored');
  const insertionBase=await pin(s.id,s.projectId);
  const gap=`[data-canvas-gap-after="${step.id}"]`;
  const gapSnapshot=await browser('snapshot','-i','-s',gap),gapRef=gapSnapshot.split('\n').find(line=>line.includes('button "Add content '))?.match(/\bref=(\w+)/)?.[1];
  if(!gapRef)throw Error('Exact Step/Text gap Add control is unavailable');
  const menuBase=await conserved(s.id,s.projectId);
  await browser('focus',`@${gapRef}`);await browser('press','Enter');await browser('wait','--fn',"document.querySelector('[role=menu]')!==null");
  await browser('press','Escape');await browser('wait','--fn',"!document.querySelector('[role=menu]')");
  expect(await evaluate(`document.activeElement===document.querySelector(${JSON.stringify(gap+' button')})`)).toBe(true);
  expect(await conserved(s.id,s.projectId)).toEqual(menuBase);
  await browser('press','Enter');await browser('wait','--fn',"document.querySelector('[role=menu]')!==null");
  expect(await evaluate("Array.from(document.querySelectorAll('[role=menuitem]')).some(item=>item.textContent==='Section')")).toBe(false);
  const textItem=(await browser('snapshot','-i')).split('\n').find(line=>line.includes('menuitem \"Text\"'))?.match(/\bref=(\w+)/)?.[1];
  if(!textItem)throw Error('Current Text insertion action unavailable');
  await browser('focus',`@${textItem}`);await browser('press','Enter');
  await saved();await waitDraft128(s.id,draft=>draft.sections[0]!.blocks.length===8,'exact gap Text insertion');
  const inserted=(await durable(s.id)).draft.sections[0]!.blocks[1]!;
  expect(inserted.type).toBe('text');expect(inserted.id).not.toBe(text.id);
  expect((await durable(s.id)).draft.sections[0]!.blocks[2]!.id).toBe(text.id);
  expect(await pin(s.id,s.projectId)).toEqual({revision:insertionBase.revision+1,project:insertionBase.project+1,history:insertionBase.history+1,audit:insertionBase.audit+1});
  await waitFor(()=>(canonical(peer.doc) as DocumentDraft).sections[0]!.blocks[1]!.id===inserted.id,'exact gap peer fanout');
  await click('Undo');await saved();await waitDraft128(s.id,draft=>JSON.stringify(draft)===JSON.stringify(original),'exact gap actor Undo');
  expect(await pin(s.id,s.projectId)).toEqual({revision:insertionBase.revision+2,project:insertionBase.project+2,history:insertionBase.history+2,audit:insertionBase.audit+2});
  const after=await conserved(s.id,s.projectId);
  expect(after.media).toEqual(before.media);
  expect(after.references.filter((row:any)=>row.reference_kind==='draft')).toEqual(before.references.filter((row:any)=>row.reference_kind==='draft'));
  for(const row of before.history)expect(after.history.find((candidate:any)=>candidate.id===row.id)).toEqual(row);
  for(const row of before.audit)expect(after.audit.find((candidate:any)=>candidate.id===row.id)).toEqual(row);
  expect(await readFile(s.image.path)).toEqual(s.image.bytes);expect(await readFile(s.gif.path)).toEqual(s.gif.bytes);
  expect(peer.prematureCloses()).toBe(0);
  // A separate real blank saved Draft supplies the empty composition. This is
  // setup through the existing store, not claimed as native creation coverage.
  const blank=await fixture.db.begin(tx=>createContent(tx,s.auth,{id:s.projectId,organizationId:s.org},buildBlankDraft('document','Empty canvas128',''),'blank'));
  const emptyId=blank.content.id as string,emptyBase=await conserved(emptyId,s.projectId);
  mount={receipt:(await fixture.request(`/api/contents/${emptyId}`,s.actor.client)).data,actorId:s.actor.userId,cookie:s.actor.client.cookie};
  await browser('open',`${server.url.origin}/mount`);await saved();
  for(const [width,height,label] of [[1280,800,'desktop'],[390,844,'narrow']] as const){
   await browser('set','viewport',String(width),String(height));await browser('scroll','up','10000');
   expect(await evaluate("document.querySelector('[aria-label=\"Document canvas\"]')!==null&&document.querySelectorAll('[data-document-block-id],[contenteditable=true]').length===0")).toBe(true);
   expect(await evaluate('document.body.textContent')).toContain('Add your first Step');
   expect(await evaluate('document.documentElement.scrollWidth<=innerWidth')).toBe(true);
   await browser('screenshot',`${evidence}/document-canvas-128-empty-${label}.png`,'--full');
   await browser('screenshot',`${evidence}/document-canvas-128-empty-${label}-viewport.png`);
   expect(await conserved(emptyId,s.projectId)).toEqual(emptyBase);
  }
  // Inline creation returns focus to the new card's controlled title field.
  mount={receipt:(await fixture.request(`/api/contents/${s.id}`,s.actor.client)).data,actorId:s.actor.userId,cookie:s.actor.client.cookie};
  await browser('set','viewport','390','844');await browser('open',`${server.url.origin}/mount`);await saved();
  for(const kind of ['Header','Step'] as const){
   const creationBase=await pin(s.id,s.projectId),title=`Canvas ${kind}128`;
   const currentGap=(await browser('snapshot','-i','-s',gap)).split('\n').find(line=>line.includes('button "Add content '))?.match(/\bref=(\w+)/)?.[1];
   if(!currentGap)throw Error(`Exact gap ${kind} creation is unavailable`);
   await browser('click',`@${currentGap}`);
   await browser('wait','--fn',`[...document.querySelectorAll('[role=menuitem]')].some(item=>item.textContent.trim()===${JSON.stringify(kind)}&&item.getBoundingClientRect().width>0)`);
   await browser('snapshot','-i');await browser('find','role','menuitem','click','--name',kind,'--exact');
   const input=(await browser('snapshot','-i','-s','.document-inline-creation')).split('\n').find(line=>line.includes(`textbox "${kind} title`))?.match(/\bref=(\w+)/)?.[1];
   if(!input)throw Error(`Native ${kind} creation field is unavailable`);await browser('fill',`@${input}`,title);await click(`Add ${kind}`);
   await browser('wait','--fn',`document.activeElement?.id.startsWith('draft-label-')&&document.activeElement.labels?.[0]?.textContent.trim()===${JSON.stringify(kind+' title')}`);
   await browser('wait','--fn',"document.getAnimations().every(animation=>animation.playState!=='running'||!Number.isFinite(animation.effect?.getTiming().iterations))");
   expect(await evaluate("document.querySelectorAll('[role=dialog]').length===0&&document.activeElement.closest('[data-document-block-id]')!==null")).toBe(true);
   expect(await evaluate('document.activeElement.value')).toBe(title);
   expect(await evaluate("(()=>{const rect=document.activeElement.getBoundingClientRect();return rect.width>0&&rect.height>=44&&rect.left>=0&&rect.right<=innerWidth&&rect.top>=0&&rect.bottom<=innerHeight})()")).toBe(true);
   await saved();const created=(await durable(s.id)).draft.sections[0]!.blocks[1]!;
   expect(created.type).toBe(kind==='Header'?'header':'step');expect(['step','header'].includes(created.type)&&'title' in created&&created.title).toBe(title);
   await waitFor(()=>(canonical(peer.doc) as DocumentDraft).sections[0]!.blocks[1]!.id===created.id,`${kind} creation peer fanout`);
   expect(await pin(s.id,s.projectId)).toEqual({revision:creationBase.revision+1,project:creationBase.project+1,history:creationBase.history+1,audit:creationBase.audit+1});
   await browser('screenshot',`${evidence}/document-canvas-128-created-${kind.toLowerCase()}-narrow.png`);
   await click('Undo');await saved();await waitDraft128(s.id,draft=>JSON.stringify(draft)===JSON.stringify(original),`${kind} creation actor Undo`);
   await waitFor(()=>JSON.stringify(canonical(peer.doc))===JSON.stringify(original),`${kind} creation peer Undo`);
   expect(await pin(s.id,s.projectId)).toEqual({revision:creationBase.revision+2,project:creationBase.project+2,history:creationBase.history+2,audit:creationBase.audit+2});
  }
  const sectionEnd=`[data-canvas-gap-after="${original.sections[0]!.blocks.at(-1)!.id}"]`;
  const sectionGap=(await browser('snapshot','-i','-s',sectionEnd)).split('\n').find(line=>line.includes('button \"Add content '))?.match(/\bref=(\w+)/)?.[1];
  if(!sectionGap)throw Error('Section insertion gap is unavailable');
  const sectionBase=await pin(s.id,s.projectId);await browser('click',`@${sectionGap}`);await browser('snapshot','-i');
  await browser('find','role','menuitem','click','--name','Section','--exact');
  await browser('wait','--fn',"document.activeElement?.id.startsWith('draft-label-section-')&&document.activeElement.labels?.[0]?.textContent.trim()==='Section title'");
  expect(await evaluate("document.querySelectorAll('[role=dialog]').length")).toBe(0);
  expect(await evaluate('document.activeElement.value')).toBe('Untitled Section');await saved();
  const createdSectionId=await evaluate("document.activeElement.id.slice('draft-label-section-'.length,-'-title'.length)");
  expect(original.sections.some(section=>section.id===createdSectionId)).toBe(false);
  const expectedSection={...original,sections:[original.sections[0]!,{id:createdSectionId,title:'Untitled Section',blocks:[]},...original.sections.slice(1)]};
  expect((await durable(s.id)).draft).toEqual(expectedSection);
  await waitFor(()=>JSON.stringify(canonical(peer.doc))===JSON.stringify(expectedSection),'Section creation exact gap peer fanout');
  expect(await pin(s.id,s.projectId)).toEqual({revision:sectionBase.revision+1,project:sectionBase.project+1,history:sectionBase.history+1,audit:sectionBase.audit+1});
  await browser('screenshot',`${evidence}/document-canvas-128-created-section-narrow.png`);
  await click('Undo');await saved();await waitDraft128(s.id,draft=>JSON.stringify(draft)===JSON.stringify(original),'Section creation actor Undo');
  await waitFor(()=>JSON.stringify(canonical(peer.doc))===JSON.stringify(original),'Section creation peer Undo');
  expect(await pin(s.id,s.projectId)).toEqual({revision:sectionBase.revision+2,project:sectionBase.project+2,history:sectionBase.history+2,audit:sectionBase.audit+2});
  const final=await conserved(s.id,s.projectId);expect(final.media).toEqual(before.media);
  expect(final.references.filter((row:any)=>row.reference_kind==='draft')).toEqual(before.references.filter((row:any)=>row.reference_kind==='draft'));
  for(const row of before.history)expect(final.history.find((candidate:any)=>candidate.id===row.id)).toEqual(row);
  for(const row of before.audit)expect(final.audit.find((candidate:any)=>candidate.id===row.id)).toEqual(row);
  expect(await readFile(s.image.path)).toEqual(s.image.bytes);expect(await readFile(s.gif.path)).toEqual(s.gif.bytes);expect(peer.prematureCloses()).toBe(0);
 } catch(error) {await failureEvidence('document-canvas-128');throw error;}
 finally {await peer.close();}
},90000);

async function waitDraft128(id:string,check:(draft:DocumentDraft)=>boolean,label:string){
 const until=Date.now()+7000;
 while(Date.now()<until){if(check((await durable(id)).draft))return;await Bun.sleep(20);}
 throw Error(`Timed out: ${label}`);
}

// Slice129 checks the real review-to-repair transition; missing originals are
// displaced only after a valid saved Draft exists and restored in every exit.
async function repairPin129(id:string,projectId:string){
 return {...await conserved(id,projectId),project:(await fixture.db`SELECT * FROM projects WHERE id=${projectId}`)[0],
  publications:await fixture.db`SELECT * FROM document_publications WHERE content_id=${id} ORDER BY id`,
  operations:await fixture.db`SELECT * FROM document_publication_operations WHERE content_id=${id} ORDER BY id`,
  links:await fixture.db`SELECT * FROM document_links WHERE content_id=${id} ORDER BY id`};
}
async function repairMount129(s:Awaited<ReturnType<typeof setup>>,id:string,width:number){
 mount={receipt:(await fixture.request(`/api/contents/${id}`,s.actor.client)).data,actorId:s.actor.userId,cookie:s.actor.client.cookie};
 await browser('set','viewport',String(width),width===390?'844':'800');await browser('open',`${server.url.origin}/mount`);await saved();
}
async function repairReview129(s:Awaited<ReturnType<typeof setup>>,id:string,code:string,field:string){
 const review=await fixture.request(`/api/contents/${id}/publication-review`,s.actor.client);
 expect(review.status).toBe(200);expect(review.data.readiness.ready).toBe(false);
 expect(review.data.readiness.issues.some((issue:any)=>issue.code===code&&issue.location.field===field)).toBe(true);
 await click('Publish');await browser('wait','--fn',"document.querySelector('[aria-label=\"Publication issues\"]')!==null");
 const index=review.data.readiness.issues.findIndex((issue:any)=>issue.code===code&&issue.location.field===field);
 await click(code==='content-required'?'Add content':field==='cover'?'Fix Document cover':`Fix issue ${index+1}`,true);
 await browser('wait','--fn',"document.getAnimations().every(animation=>animation.playState!=='running'||!Number.isFinite(animation.effect?.getTiming().iterations))");
}
async function repairFocus129(label:string,width:number,expectedDialogs:number,selector:string){
 await browser('snapshot','-i');
 const focus=await evaluate(`(()=>{const e=document.activeElement,r=e?.getBoundingClientRect();return {name:e?.textContent?.trim(),matches:!!e?.matches(${JSON.stringify(selector)}),enabled:!e?.disabled,dialogs:document.querySelectorAll('[role=dialog]').length,visible:!!r&&r.width>0&&r.height>=44&&r.left>=0&&r.right<=innerWidth&&r.top>=0&&r.bottom<=innerHeight,rect:r?.toJSON()}})()`);
 await Bun.write(`${evidence}/${label}-${width}-focus.json`,JSON.stringify(focus));
 await browser('screenshot',`${evidence}/${label}-${width}.png`);expect(focus.matches).toBe(true);expect(focus.enabled).toBe(true);expect(focus.visible).toBe(true);expect(focus.dialogs).toBe(expectedDialogs);
}
nativeTest('publication Fix missing saved Document cover reaches its visible enabled owner at both widths',async()=>{
 const s=await setup('publication-cover129'),cover=await upload(s.projectId,s.actor.client,false,150),doc=new Y.Doc();
 let id:string;
 try{
  const state=(await fixture.db`SELECT encoded_state FROM content_drafts WHERE content_id=${s.id}`)[0].encoded_state;
  Y.applyUpdate(doc,new Uint8Array(state));editDraftCover(doc,null,{assetId:cover.id,altText:'Literal saved cover129'},{});
  const created=await fixture.db.begin(tx=>createContent(tx,s.auth,{id:s.projectId,organizationId:s.org},{state:Y.encodeStateAsUpdate(doc),canonical:canonical(doc) as DocumentDraft},'capture',[s.image.id,s.gif.id,cover.id]));id=created.content.id as string;
 }finally{doc.destroy();}
 const held=cover.path+'.held129';await rename(cover.path,held);
 try{
  for(const width of [1280,390]){
   const before=await repairPin129(id,s.projectId);await repairMount129(s,id,width);await repairReview129(s,id,'media-unavailable','cover');
   await repairFocus129('publication-cover129',width,1,'[data-cover-control]');
   expect(await evaluate("document.querySelector('[aria-label=\"Draft cover\"] textarea').value")).toBe('Literal saved cover129');
   expect(await repairPin129(id,s.projectId)).toEqual(before);
  }
 }catch(error){await failureEvidence('publication-cover129');throw error;}
 finally{await rename(held,cover.path);expect(await readFile(cover.path)).toEqual(cover.bytes);}
},30000);
nativeTest('publication Fix missing Step original reaches visible Replace screenshot without a details sheet',async()=>{
 const s=await setup('publication-step129'),held=s.image.path+'.held129';await rename(s.image.path,held);
 try{
  for(const width of [1280,390]){
   const before=await repairPin129(s.id,s.projectId);await repairMount129(s,s.id,width);await repairReview129(s,s.id,'media-unavailable','image');
   await repairFocus129('publication-step129',width,0,'button[aria-label="Screenshot for Step 1"]');
   expect(await evaluate("document.activeElement.getAttribute('aria-label')")).toBe('Screenshot for Step 1');
   expect(await repairPin129(s.id,s.projectId)).toEqual(before);
  }
 }catch(error){await failureEvidence('publication-step129');throw error;}
 finally{await rename(held,s.image.path);expect(await readFile(s.image.path)).toEqual(s.image.bytes);}
},30000);
nativeTest('publication Fix empty saved Document reaches a visible first-content action',async()=>{
 const s=await setup('publication-empty129'),samples:Array<{id:string;supporting:boolean}>=[];
 for(const supporting of [false,true]){
  const bootstrap=buildBlankDraft('document',supporting?'Divider only repair129':'Empty repair129',''),doc=new Y.Doc();
  try{
   Y.applyUpdate(doc,bootstrap.state);
   if(supporting){const sectionId=(canonical(doc) as DocumentDraft).sections[0]!.id;createDocumentDivider(doc,createId(),{sectionId,previousBlockId:null,nextBlockId:null},{});}
   const created=await fixture.db.begin(tx=>createContent(tx,s.auth,{id:s.projectId,organizationId:s.org},{state:Y.encodeStateAsUpdate(doc),canonical:canonical(doc) as DocumentDraft},'blank'));
   samples.push({id:created.content.id as string,supporting});
  }finally{doc.destroy();}
 }
 try{
  for(const {id,supporting} of samples)for(const width of [1280,390]){
   const before=await repairPin129(id,s.projectId);await repairMount129(s,id,width);await repairReview129(s,id,'content-required','sections');
   await repairFocus129(supporting?'publication-supporting129':'publication-empty129',width,0,supporting?'[data-canvas-gap-after=""] button':'[data-first-document-text]');
   expect(await evaluate("document.activeElement.getAttribute('aria-label')")).toMatch(/^Add content /);
   expect(await repairPin129(id,s.projectId)).toEqual(before);
  }
 }catch(error){await failureEvidence('publication-empty129');throw error;}
},30000);

nativeTest('Document title and summary edit inline while a Step stays selected with literal saves and guarded invalid input',async()=>{
 const s=await setup('inline-document130'),peer=connect(s.peer.client,s.id),original=(await durable(s.id)).draft,before=await conserved(s.id,s.projectId);
 const title='#draft-label-draft--title',summary='#draft-label-draft--summary',header='[aria-label="Document canvas"] header';
 const step=original.sections[0]!.blocks[0]!,text=original.sections[0]!.blocks.find(block=>block.type==='text')!;
 async function fillHeader(selector:string,value:string){
  const name=selector===title?'Draft title':'Summary';
  const line=(await browser('snapshot','-i','-s',header)).split('\n').find(line=>line.includes(`textbox "${name}`)),ref=line?.match(/\bref=(\w+)/)?.[1];
  if(!ref)throw Error(`Inline ${name} native field is unavailable`);await browser('fill',`@${ref}`,value);
 }
 try{
  await peer.ready();await repairMount129(s,s.id,1280);await selectSource(step);
  // Required inline controls must exist with a Step selected, outside its inspector.
  expect(await evaluate(`document.querySelector(${JSON.stringify(header)})?.querySelector(${JSON.stringify(title)})!==null&&document.querySelector(${JSON.stringify(header)})?.querySelector(${JSON.stringify(summary)})!==null`)).toBe(true);
  expect(await evaluate(`document.querySelectorAll(${JSON.stringify(title+','+summary)}).length`)).toBe(2);
  await evaluate(`window.inlineTitle130=document.querySelector(${JSON.stringify(title)});window.inlineSummary130=document.querySelector(${JSON.stringify(summary)});window.inlineBody130=document.querySelector('[contenteditable=true]');true`);
  const literalTitle='  Literal Document title130  ',literalSummary='  Literal summary130\nSecond line  ';
  // Each history action is acknowledged separately. Check the intermediate
  // state before issuing the second command while the first could be pending.
  async function applyBoth(direction:'Undo'|'Redo'){
   await click(direction);
   await waitDraft128(s.id,draft=>draft.title===literalTitle&&draft.summary===original.summary,`title-only state during ${direction}`);
   await saved();await click(direction);await saved();
  }
  await fillHeader(title,literalTitle);await fillHeader(summary,literalSummary);
  await waitDraft128(s.id,draft=>draft.title===literalTitle&&draft.summary===literalSummary,'literal inline title and summary saved');await saved();
  await waitFor(()=>{const draft=canonical(peer.doc);return draft.title===literalTitle&&draft.summary===literalSummary},'literal inline peer fanout');
  expect((await durable(s.id)).draft.sections).toEqual(original.sections);
  expect(await evaluate("window.inlineBody130===document.querySelector('[contenteditable=true]')")).toBe(true);
  expect(await evaluate("document.querySelector('[contenteditable=true]').closest('[data-document-block-id]').getAttribute('data-document-block-id')")).toBe(step.id);
  await browser('scroll','up','10000');await browser('screenshot',`${evidence}/inline-document130-desktop.png`);
  await applyBoth('Undo');await waitDraft128(s.id,draft=>JSON.stringify(draft)===JSON.stringify(original),'inline title summary actor Undo');
  await applyBoth('Redo');await waitDraft128(s.id,draft=>draft.title===literalTitle&&draft.summary===literalSummary,'inline title summary actor Redo');
  await browser('set','viewport','390','844');await focusCanvasTitle128(step.id);await closeDetails128();
  expect(await evaluate(`window.inlineTitle130===document.querySelector(${JSON.stringify(title)})&&window.inlineSummary130===document.querySelector(${JSON.stringify(summary)})&&window.inlineBody130===document.querySelector('[contenteditable=true]')`)).toBe(true);
  await selectCanvasBody128(text.id);await selectSource(step);await closeDetails128();
  await browser('set','viewport','1280','800');await browser('set','viewport','390','844');
  expect(await evaluate(`window.inlineTitle130===document.querySelector(${JSON.stringify(title)})&&window.inlineSummary130===document.querySelector(${JSON.stringify(summary)})&&document.querySelectorAll(${JSON.stringify(title+','+summary)}).length===2`)).toBe(true);
  await browser('scroll','up','10000');await browser('screenshot',`${evidence}/inline-document130-narrow.png`);
  const valid=await repairPin129(s.id,s.projectId);await fillHeader(title,'   ');
  await browser('wait','--fn',`document.querySelector(${JSON.stringify(title)})?.getAttribute('aria-invalid')==='true'&&document.querySelector(${JSON.stringify(title+'-error')})?.textContent.trim().length>0`);
  expect(await evaluate(`document.querySelector(${JSON.stringify(title)}).value`)).toBe('   ');
  expect(await evaluate("Array.from(document.querySelectorAll('button')).find(button=>button.getAttribute('aria-label')==='Publish')?.disabled")).toBe(true);
  expect(await repairPin129(s.id,s.projectId)).toEqual(valid);
  await browser('screenshot',`${evidence}/inline-document130-invalid-narrow.png`);
  await fillHeader(title,literalTitle);await saved();
  expect(await evaluate(`document.querySelector(${JSON.stringify(title)}).getAttribute('aria-invalid')`)).toBe('false');
  expect(await repairPin129(s.id,s.projectId)).toEqual(valid);
  await applyBoth('Undo');await waitDraft128(s.id,draft=>JSON.stringify(draft)===JSON.stringify(original),'inline title summary final Undo');
  await waitFor(()=>JSON.stringify(canonical(peer.doc))===JSON.stringify(original),'inline final peer Undo');
  const after=await conserved(s.id,s.projectId);expect(after.media).toEqual(before.media);expect(after.references.filter((row:any)=>row.reference_kind==='draft')).toEqual(before.references.filter((row:any)=>row.reference_kind==='draft'));
  for(const row of before.history)expect(after.history.find((candidate:any)=>candidate.id===row.id)).toEqual(row);
  for(const row of before.audit)expect(after.audit.find((candidate:any)=>candidate.id===row.id)).toEqual(row);
  expect(await readFile(s.image.path)).toEqual(s.image.bytes);expect(await readFile(s.gif.path)).toEqual(s.gif.bytes);expect(peer.prematureCloses()).toBe(0);
 }catch(error){await failureEvidence('inline-document130');throw error;}
 finally{await peer.close();}
},45000);

nativeTest('controlled delayed image authority denial cannot dispose a reopened editor but current denial does',async()=>{
 for(const width of [1280,390]){
  const s=await setup(`retired-media131-${width}`),before=await repairPin129(s.id,s.projectId),heldPath=s.image.path+'.held131';let displaced=false;
  try{
   const hold=holdAuthority131(s.id,s.projectId,s.image.id);await rename(s.image.path,heldPath);displaced=true;
   mount={receipt:(await fixture.request(`/api/contents/${s.id}`,s.actor.client)).data,actorId:s.actor.userId,cookie:s.actor.client.cookie,lifecycle:true};
   await browser('set','viewport',String(width),width===390?'844':'800');await browser('open',`${server.url.origin}/mount`);
   await waitFor(()=>hold.entered,'actual missing-original Content authority request held');
   await click('Leave test editor');await browser('wait','--fn',"!document.querySelector('[aria-label=\"Document canvas\"]')");
   await rename(heldPath,s.image.path);displaced=false;await click('Reopen test editor');await saved();
   expect(await evaluate("document.querySelector('[aria-label=\"Document canvas\"]')!==null")).toBe(true);
   hold.release();await waitFor(()=>hold.complete,'controlled old authority404 response completed');
   await browser('snapshot','-i');expect(await evaluate("document.querySelector('[aria-label=\"Document canvas\"]')!==null&&!window.duplicationDenied")).toBe(true);
   const textId=await evaluate("document.querySelector('.document-editor-canvas-block-heading[aria-label=\"Text\"]')?.closest('[data-document-block-id]')?.getAttribute('data-document-block-id')");
   if(!textId)throw Error('Text canvas block unavailable');await selectCanvasBody128(textId);await saved();
   expect(await evaluate("document.querySelector('[aria-label=\"Document canvas\"]')!==null&&!window.duplicationDenied")).toBe(true);
   expect(await repairPin129(s.id,s.projectId)).toEqual(before);
   await browser('screenshot',`${evidence}/controlled-retired-media131-${width}.png`);
  }catch(error){console.info('Controlled131 read metadata',JSON.stringify(privateReads.slice(heldAuthority131?.readStart??0)));await failureEvidence('controlled-retired-media131');throw error;}
  finally{releaseHeldAuthority131();if(displaced)await rename(heldPath,s.image.path);expect(await readFile(s.image.path)).toEqual(s.image.bytes);expect(await readFile(s.gif.path)).toEqual(s.gif.bytes);}
  // A separate fresh asset URL supplies a real current delivery failure; the
  // healthy reopened image above may already be held in the browser's cache.
  const currentSource=await setup(`current-media131-${width}`),currentBefore=await repairPin129(currentSource.id,currentSource.projectId),currentPath=currentSource.image.path+'.held131';
  await rename(currentSource.image.path,currentPath);
  try{
   const current=holdAuthority131(currentSource.id,currentSource.projectId,currentSource.image.id);
   mount={receipt:(await fixture.request(`/api/contents/${currentSource.id}`,currentSource.actor.client)).data,actorId:currentSource.actor.userId,cookie:currentSource.actor.client.cookie,lifecycle:true};
   await browser('open',`${server.url.origin}/mount`);await waitFor(()=>current.entered,'current-editor missing-original authority check held');current.release();
   await waitFor(()=>current.complete,'controlled current authority404 completed');await browser('wait','--text','Project unavailable');
   expect(await evaluate("window.duplicationDenied===true&&!document.querySelector('[aria-label=\"Document canvas\"],[contenteditable=true],img')")).toBe(true);
   expect(await repairPin129(currentSource.id,currentSource.projectId)).toEqual(currentBefore);
   await browser('screenshot',`${evidence}/controlled-current-media131-${width}.png`);
  }catch(error){await failureEvidence('controlled-current-media131');throw error;}
  finally{releaseHeldAuthority131();await rename(currentPath,currentSource.image.path);expect(await readFile(currentSource.image.path)).toEqual(currentSource.image.bytes);expect(await readFile(currentSource.gif.path)).toEqual(currentSource.gif.bytes);}
 }
},45000);
