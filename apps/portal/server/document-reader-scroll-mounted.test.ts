import { afterAll, beforeAll, expect, test } from "bun:test";
import { mkdtemp, rm, symlink } from "node:fs/promises";
import { resolve } from "node:path";
import { build } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";
import { buildBlankDraft } from "@ossie/shared";
import { runFreshSourceProcess } from "./fresh-source-process";

// Mount the real shared reader. Native page scrolling and Contents must work
// without a nested reading viewport; callbacks observe real exposure qualification.
const enabled = Bun.env.OSSIE_BROWSER_ACCEPTANCE === "1", native = enabled ? test : test.skip;
const session = `ossie-reader-scroll-${crypto.randomUUID().slice(0, 8)}`;
let root: string, server: ReturnType<typeof Bun.serve>, started = false;
async function browser(...args: string[]) {
  started = true;
  const r = await runFreshSourceProcess({ command: ["agent-browser", "--session", session, ...args], cwd: resolve("."),
    env: { PATH: Bun.env.PATH ?? "" }, deadlineMs: 30_000, maxBytes: 1024 * 1024 });
  if (r.exit) throw Error(`${args.join(' ')}: ${r.stderr || r.stdout}`);
  return r.stdout.trim();
}
async function evaluate(code: string) { return JSON.parse(await browser("eval", "-b", Buffer.from(code).toString("base64"))); }
async function wait(code: string) { await browser("wait", "--fn", code); }
async function focusWindow() {
  const socket = new WebSocket((await browser("get", "cdp-url")).trim());
  const pending = new Map<number, { resolve: (value: any) => void; reject: (error: Error) => void; timer: ReturnType<typeof setTimeout> }>();
  let sequence = 0;
  socket.addEventListener("message", event => {
    const message = JSON.parse(String(event.data)), request = pending.get(message.id);
    if (request) { pending.delete(message.id); clearTimeout(request.timer); message.error ? request.reject(Error("Window focus protocol failed")) : request.resolve(message.result); }
  });
  const send = (method: string, params = {}, sessionId?: string) => new Promise<any>((resolve, reject) => {
    const id = ++sequence, timer = setTimeout(() => { pending.delete(id); reject(Error(`Window focus timed out: ${method}`)); }, 5000);
    pending.set(id, { resolve, reject, timer });
    socket.send(JSON.stringify({ id, method, params, ...(sessionId ? { sessionId } : {}) }));
  });
  let connectionTimer: ReturnType<typeof setTimeout> | undefined;
  try {
    await new Promise<void>((resolve, reject) => {
      connectionTimer = setTimeout(() => reject(Error("Window focus connection timed out")), 5000);
      socket.addEventListener("open", () => { clearTimeout(connectionTimer); resolve(); }, { once: true });
      socket.addEventListener("error", () => { clearTimeout(connectionTimer); reject(Error("Window focus connection failed")); }, { once: true });
    });
    const page = (await send("Target.getTargets")).targetInfos.find((target: any) => target.type === "page" && target.url.startsWith(server.url.origin));
    expect(page).toBeDefined();
    const { sessionId } = await send("Target.attachToTarget", { targetId: page.targetId, flatten: true });
    await send("Page.bringToFront", {}, sessionId);
  } finally {
    clearTimeout(connectionTimer);
    for (const request of pending.values()) { clearTimeout(request.timer); request.reject(Error("Window focus connection closed")); }
    socket.close();
  }
  await wait("document.hasFocus()");
}

beforeAll(async () => {
  if (!enabled) return;
  root = await mkdtemp("/tmp/ossie-reader-scroll-");
  await symlink(resolve("apps/portal/node_modules"), `${root}/node_modules`);
  const draft = buildBlankDraft("document", "Synthetic reader", "").canonical;
  if (draft.kind !== "document") throw Error("Document fixture required");
  const body = (text: string) => ({type: "doc" as const, content: [{type: "paragraph" as const, content: text ? [{type: "text" as const, text}] : []}]});
  draft.sections = [{id: "section", title: "Instructions", blocks: [
    {id: "first", type: "step", title: "Synthetic multi instruction", body: body("Open the sample workspace and review the highlighted result. " + "Read this saved instruction carefully. ".repeat(100)), assetId: null, altText: "", annotations: [], sourceUrl: null},
    {id: "second", type: "step", title: "Synthetic second instruction", body: body(""), assetId: null, altText: "", annotations: [], sourceUrl: null},
  ]}];
  await Bun.write(`${root}/fixture.tsx`, `import React from 'react';import{createRoot}from'react-dom/client';
import{DocumentReader}from'${resolve("apps/portal/src/DocumentReader.tsx")}';
import'${resolve("packages/ui/src/styles/globals.css")}';import'${resolve("apps/portal/src/public-document-reader.css")}';
const draft=${JSON.stringify(draft)};window.originalDraft=JSON.stringify(draft);window.fixtureDraft=draft;
const params=new URLSearchParams(location.search);window.reached=[];
if(params.has('screenshot'))draft.sections[0].blocks[1].assetId='image';
function Fixture(){const[available,setAvailable]=React.useState(!params.has('unavailable'));
return <main className="public-document-page"><header className="public-document-header"><h1>Ossie</h1><button id="test-show" onClick={()=>setAvailable(true)}>Show fixture</button></header><DocumentReader draft={draft} context={params.get('context')||'public-link'} mediaUrl={()=>'/image.svg'} onMediaFailure={async()=>false} presentationAvailable={available} onStepReached={id=>window.reached.push(id)}/></main>}
createRoot(document.getElementById('root')).render(<Fixture/>);`);
  await Bun.write(`${root}/index.html`, '<html><body><div id="root"></div><script type="module" src="/fixture.tsx"></script></body></html>');
  await build({ configFile: false, root, logLevel: "warn", plugins: [react(), tailwindcss()], resolve: { alias: {
    react: resolve("apps/portal/node_modules/react"), "react-dom": resolve("apps/portal/node_modules/react-dom"), tailwindcss: resolve("apps/portal/node_modules/tailwindcss"),
  } }, build: { outDir: `${root}/dist` } });
  server = Bun.serve({hostname: "127.0.0.1", port: 0, async fetch(req) {
    const path = new URL(req.url).pathname;
    if(path==='/image.svg')return new Response('<svg xmlns="http://www.w3.org/2000/svg" width="600" height="80"><rect width="600" height="80" fill="purple"/></svg>',{headers:{'Content-Type':'image/svg+xml'}});
    const file = Bun.file(`${root}/dist${path.startsWith('/assets/') ? path : '/index.html'}`);
    return await file.exists() ? new Response(file) : new Response('Not found', {status: 404});
  }});
}, 60_000);
afterAll(async () => {
  if (!enabled) return;
  try { if (started) await browser("close"); } finally { server?.stop(true); if (root) await rm(root, {recursive: true, force: true}); }
});
async function activate(selector: string) {
  await browser("focus", selector); await browser("press", "Enter");
}
const second = '[data-reader-step="second"]';
async function openContents() {
  await activate('button[aria-label="Contents"]');
  await wait("!!document.querySelector('[role=dialog] nav[aria-label=\"Document sections\"]')");
}
async function jumpSecond(exactFocus = true) {
  await openContents();
  await activate('[data-contents-child]:last-child');
  await wait(exactFocus ? "document.activeElement?.dataset.readerStep==='second'&&!document.querySelector('[role=dialog]')" : "document.activeElement?.closest('[data-reader-step]')?.dataset.readerStep==='second'&&!document.querySelector('[role=dialog]')");
}
native("all Document snapshots use page-flow cards and Contents restores focus at desktop and narrow widths", async () => {
  for (const context of ['public-link','publication','draft-preview']) for (const width of [1280,390]) {
    await browser('set','viewport',String(width),'844');
    await browser('open',server.url.origin+'?context='+context);
    await wait("!!document.querySelector('[data-reader-step=second]')");
    await focusWindow();
    expect(await evaluate("!!document.querySelector('.document-reader-scroll,.document-reader-slide,.document-reader-contents,progress,[aria-label=\"Reading mode\"],.document-reader-navigation')")).toBe(false);
    expect(await evaluate("document.querySelectorAll('[data-reader-step]').length")).toBe(2);
    await jumpSecond();
    expect(await evaluate("window.scrollY>0")).toBe(true);
    expect(await evaluate("document.documentElement.scrollWidth<=innerWidth+1")).toBe(true);
    expect(await evaluate("JSON.stringify(window.fixtureDraft)===window.originalDraft")).toBe(true);
    // The same document remains in one flow; no item is swapped out by navigation.
    // Destination focus can precede the modal backdrop's exit animation and
    // scroll-lock release. Finish that transition before native page navigation.
    await evaluate('Promise.all(document.getAnimations().filter(a=>a.effect?.getComputedTiming().iterations!==Infinity).map(a=>a.finished.catch(()=>{}))).then(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)))).then(()=>true)');
    await browser('press','Control+Home');
    await wait('window.scrollY===0');
    await openContents();
    await browser('press','Escape');
    await wait("!document.querySelector('[role=dialog]')");
    expect(await evaluate("document.activeElement?.getAttribute('aria-label')")).toBe('Contents');
  }
},180_000);

native("Step exposure waits for uninterrupted page visibility and pauses for Contents, zoom and unavailable presentation", async () => {
  await browser('set','viewport','1280','844');
  await browser('open',server.url.origin+'?unavailable');
  await wait("!!document.querySelector('[data-reader-step=second]')");
  await browser('scrollintoview',second);
  await browser('wait','1200');
  expect(await evaluate('window.reached')).toEqual([]);
  await activate('#test-show');
  // The header activation scrolls back up; jumping qualifies only the visible second Step.
  await jumpSecond();
  await browser('wait','1200');
  expect(await evaluate("window.reached.filter(id=>id==='second')")).toEqual(['second']);
  await browser('wait','1200');
  expect(await evaluate("window.reached.filter(id=>id==='second')")).toHaveLength(1);

  // Open Contents before the native jump starts, so its modal blocks exposure.
  await browser('open',server.url.origin);
  await wait("!!document.querySelector('[data-reader-step=second]')");
  await openContents();
  await browser('wait','1200');
  expect(await evaluate("window.reached.includes('second')")).toBe(false);
  await activate('[data-contents-child]:last-child');
  await wait("document.activeElement?.dataset.readerStep==='second'");
  await browser('wait','1200');
  expect(await evaluate("window.reached.filter(id=>id==='second')")).toEqual(['second']);

  await browser('open',server.url.origin);
  await wait("!!document.querySelector('[data-reader-step=second]')");
  await jumpSecond();
  await browser('tab','new','about:blank');
  await browser('wait','1200');
  await browser('tab','close');
  await wait("document.visibilityState==='visible'");
  await browser('wait','300');
  expect(await evaluate("window.reached.includes('second')")).toBe(false);
  await browser('wait','1100');
  expect(await evaluate("window.reached.filter(id=>id==='second')")).toEqual(['second']);

  await browser('open',server.url.origin+'?screenshot');
  await wait("!!document.querySelector('[data-reader-step=second] img')");
  await jumpSecond(false);
  await browser('find','role','button','click','--name','Zoom screenshot: Synthetic second instruction');
  await wait("!!document.querySelector('.document-reader-zoom')");
  await browser('wait','1200');
  expect(await evaluate("window.reached.includes('second')")).toBe(false);
  await browser('press','Escape');
  await wait("!document.querySelector('.document-reader-zoom')");
  await browser('wait','1200');
  expect(await evaluate("window.reached.filter(id=>id==='second')")).toEqual(['second']);
},60_000);
