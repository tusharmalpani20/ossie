import { afterAll, beforeAll, expect, test } from 'bun:test';
import { resolve, join } from 'node:path';
import { createHash } from 'node:crypto';
import { mkdtemp, rm, readFile } from 'node:fs/promises';
import sharp from 'sharp';
import * as Y from 'yjs';
import { HocuspocusProvider, HocuspocusProviderWebsocket } from '@hocuspocus/provider';
import { createDocumentSection, decodeDraft, buildCaptureDraft, createId, createDocumentText, createDocumentCallout, createDocumentHeader, createDocumentDivider, createDocumentGif, editDraftLabel, type DocumentDraft, type DocumentBlock } from '@ossie/shared';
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
    const target=new URL(Bun.env.DATABASE_URL ?? '');
    if(target.hostname!=='127.0.0.1'||target.port!=='5432'||target.pathname!=='/ossie_rebuild'||target.search)throw Error('Use the approved local fixture database.');
    evidence=await mkdtemp('/tmp/ossie-block-duplicate-evidence-124-');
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
const bootstrap=await(await fetch('/mount/bootstrap')).json();
createRoot(document.getElementById('root')).render(React.createElement(DraftEditor,{receipt:bootstrap.receipt,actorUserId:bootstrap.actorId,onBack:()=>{window.duplicationLeft=true},onHistory:()=>{window.duplicationHistory=true},onAccessLost:()=>{window.duplicationDenied=true}}));`);
    const result = await Bun.build({ entrypoints: [entry], target: 'browser', define: { 'process.env.NODE_ENV': '"development"' } });
    if (!result.success)
        throw new AggregateError(result.logs, 'Duplication harness build failed');
    browserBundle = await result.outputs.find(o => o.path.endsWith('.js'))!.text();
    stylePath = [...new Bun.Glob('apps/portal/dist/assets/index-*.css').scanSync('.')][0]!;
    if (!stylePath)
        throw new Error('Build portal before mounted acceptance.');
}
async function upload(projectId: string, client: Client, gif: boolean) {
  const image = sharp({ create: { width: 80, height: 48, channels: 4, background: { r: 100, g: 20, b: 180, alpha: 1 } } });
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
    const stepParagraph = new Y.XmlElement("paragraph"), stepText = new Y.XmlText();
    stepText.insert(0, " Rich saved Step prose ", { italic: {} }); stepParagraph.insert(0, [stepText]);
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
        const paragraph = new Y.XmlElement("paragraph"), text = new Y.XmlText();
        text.insert(0, " Padded rich prose ", { bold: {} }); paragraph.insert(0, [text]);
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
async function click(name:string,dialog=false) {
 await browser('wait','--fn',"document.getAnimations().every(a=>a.playState!=='running'||!Number.isFinite(a.effect?.getTiming().iterations))");
 const snapshot=await browser('snapshot','-i',...(dialog?['-s','[role="dialog"]']:[]));
 if(dialog){const line=snapshot.split('\n').find(v=>v.includes(`button "${name}"`)&&!v.includes('[disabled'));
  const ref=line?.match(/\[ref=(\w+)\]/)?.[1];if(!ref)throw Error(`Missing enabled dialog action ${name}`);await browser('click',`@${ref}`);
 }else await browser('find','role','button','click','--name',name,'--exact');
}
async function saved(){await browser('wait','--text','All changes saved');}
async function selectSource(source:DocumentBlock) {
 if(await evaluate('innerWidth<768'))await click('Open Contents');
 const name=source.type==='step'?`Step 1: ${source.title}`:source.type==='header'?`Header: ${source.title}`:source.type==='gif'?'GIF block':source.type==='divider'?'Divider block':source.type==='tip'?'Tip block':source.type==='alert'?'Alert block':'Text block';
 const normalized=name.replace(/\s+/g,' ').trim();
 const lines=(await browser('snapshot','-i')).split('\n');
 const line=lines.find(v=>v.includes(`button "${normalized}"`));
 const ref=line?.match(/\[ref=(\w+)\]/)?.[1];if(!ref)throw Error(`Missing current outline control for ${source.type}`);
 await browser('click',`@${ref}`);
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
   for(let step=0;step<16;step++){await browser('press','Tab');if(await evaluate(`document.activeElement?.textContent.trim()===${JSON.stringify(target)}`))break;}
   const focused=await evaluate(`(()=>{const e=document.activeElement;if(e?.textContent.trim()!==${JSON.stringify(target)})return false;const r=e.getBoundingClientRect();if(r.width<=0||r.height<=0||r.left<0||r.right>innerWidth||r.top<0||r.bottom>innerHeight)return false;for(let p=e.parentElement;p;p=p.parentElement){const s=getComputedStyle(p),b=p.getBoundingClientRect();if(/auto|scroll|hidden|clip/.test(s.overflowY)&&(r.top<b.top-1||r.bottom>b.bottom+1))return false;}return true})()`);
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
   const before=await pin(s.id,s.projectId);await click(`Duplicate ${name}`);
   await browser('wait','--fn',`Array.from(document.querySelectorAll('[role="dialog"] button')).some(b=>b.textContent.trim()===${JSON.stringify(`Duplicate ${name}`)}&&!b.disabled)`);
   await browser('wait','--fn',"document.getAnimations().every(a=>a.playState!=='running'||!Number.isFinite(a.effect?.getTiming().iterations))");
   await browser('snapshot','-i');await browser('find','role','combobox','click','--name','Target Section','--exact');
   await browser('wait','--fn',"Array.from(document.querySelectorAll('[role=option]')).some(o=>o.textContent.trim()==='Destination'&&o.getClientRects().length)");
   await browser('wait','--fn',"document.getAnimations().every(a=>a.playState!=='running'||!Number.isFinite(a.effect?.getTiming().iterations))");
   await browser('snapshot','-i');await browser('find','role','option','click','--name','Destination','--exact');
   await click('Review current source and gap');
   await browser('wait','--fn',`Array.from(document.querySelectorAll('[role="dialog"] button')).some(b=>b.textContent.trim()===${JSON.stringify(`Duplicate ${name}`)}&&!b.disabled)`);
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
    const snapshot=await browser('snapshot','-i');const ref=snapshot.split('\n').find(v=>v.includes('textbox "Document block body"'))?.match(/\[ref=(\w+)\]/)?.[1];
    if(!ref)throw Error('Copied Text body is unavailable');await browser('focus',`@${ref}`);await browser('press','Control+End');await browser('keyboard','type',' Independent copied body edit');
    const deadline=Date.now()+5000;while((await durable(s.id)).revision<=confirmed.revision){if(Date.now()>deadline)throw Error('Copied native body did not persist');await Bun.sleep(20);}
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
