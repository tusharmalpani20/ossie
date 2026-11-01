import { afterAll, beforeAll, expect, test } from "bun:test";
import { mkdtemp, rm, symlink } from "node:fs/promises";
import { resolve } from "node:path";
import { build } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";
import { buildBlankDraft } from "@ossie/shared";
import { runFreshSourceProcess } from "./fresh-source-process";

// Mount the real public reader with the retained unequal-height prose fixture.
// No API or analytics substitute supplies navigation or current-Step behavior.
const enabled = Bun.env.OSSIE_BROWSER_ACCEPTANCE === "1", native = enabled ? test : test.skip;
const session = `ossie-reader-scroll-${crypto.randomUUID().slice(0, 8)}`;
let root: string, server: ReturnType<typeof Bun.serve>, started = false;
async function browser(...args: string[]) {
  started = true;
  const r = await runFreshSourceProcess({ command: ["agent-browser", "--session", session, ...args], cwd: resolve("."),
    env: { PATH: Bun.env.PATH ?? "" }, deadlineMs: 30_000, maxBytes: 1024 * 1024 });
  if (r.exit) throw Error(`${args[0]}: ${r.stderr || r.stdout}`);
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
    {id: "first", type: "step", title: "Synthetic multi instruction", body: body("Open the sample workspace and review the highlighted result. " + "Read this saved instruction carefully. ".repeat(25)), assetId: null, altText: "", annotations: [], sourceUrl: null},
    {id: "second", type: "step", title: "Synthetic second instruction", body: body(""), assetId: null, altText: "", annotations: [], sourceUrl: null},
  ]}];
  await Bun.write(`${root}/fixture.tsx`, `import React from 'react';import{createRoot}from'react-dom/client';
import{DocumentReader}from'${resolve("apps/portal/src/DocumentReader.tsx")}';
import'${resolve("packages/ui/src/styles/globals.css")}';import'${resolve("apps/portal/src/public-document-reader.css")}';
const draft=${JSON.stringify(draft)};window.originalDraft=JSON.stringify(draft);window.fixtureDraft=draft;
createRoot(document.getElementById('root')).render(<main className="public-document-page"><header className="public-document-header"><h1>Ossie</h1></header><DocumentReader draft={draft} context="public-link" mediaUrl={()=>''}/></main>);`);
  await Bun.write(`${root}/index.html`, '<html><body><div id="root"></div><script type="module" src="/fixture.tsx"></script></body></html>');
  await build({ configFile: false, root, logLevel: "warn", plugins: [react(), tailwindcss()], resolve: { alias: {
    react: resolve("apps/portal/node_modules/react"), "react-dom": resolve("apps/portal/node_modules/react-dom"), tailwindcss: resolve("apps/portal/node_modules/tailwindcss"),
  } }, build: { outDir: `${root}/dist` } });
  server = Bun.serve({hostname: "127.0.0.1", port: 0, async fetch(req) {
    const path = new URL(req.url).pathname;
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
async function expectSecond() {
  expect(await evaluate(`(()=>{const e=document.activeElement;return{item:e.closest('[data-reader-item]')?.dataset.readerItem,progress:document.querySelector('progress').value,status:document.querySelector('.document-reader-toolbar [role=status]').textContent,current:document.querySelector('[aria-current="step"]').textContent,previous:document.querySelector('.document-reader-navigation button').disabled}})()`)).toMatchObject({item: "second", progress: 2, previous: false, status: "Step 2 of 2", current: "Step 2: Synthetic second instruction · Current item"});
  expect(await evaluate("JSON.stringify(window.fixtureDraft)===window.originalDraft")).toBe(true);
}
native("Scroll Next and Contents retain the chosen short final Step; manual scroll still updates progress", async () => {
  for (const reduced of [true, false]) for (const [width,height] of [[1024,768],[768,1024],[1440,1000]]) {
    console.info(`Scroll ${width}×${height}, reduced=${reduced}`);
    await browser("set", "viewport", String(width), String(height));
    await browser("set", "media", "light", ...(reduced ? ["reduced-motion"] : []));
    await browser("open", server.url.origin); await wait("!!document.querySelector('[data-reader-item=second]')");
    await focusWindow();
    expect(await evaluate("matchMedia('(prefers-reduced-motion: reduce)').matches")).toBe(reduced);
    const heights = await evaluate("[...document.querySelectorAll('[data-reader-item]')].map(e=>e.getBoundingClientRect().height)");
    expect(heights[0]).toBeGreaterThan(heights[1]);
    await activate('.document-reader-navigation button:last-child');
    await wait("document.activeElement.closest('[data-reader-item]')?.dataset.readerItem==='second'");
    await browser("wait", "1600"); await expectSecond();
    // Home scrolls the actual native viewport; it must release explicit navigation.
    if (await evaluate("document.querySelector('.document-reader-scroll').scrollTop>0")) {
      await browser("focus", '.document-reader-scroll'); await browser("press", "Home");
      await wait("document.querySelector('.document-reader-scroll').scrollTop===0&&document.querySelector('progress').value===1");
    }
    await activate('.document-reader-contents-list button:last-child');
    await wait("document.activeElement.closest('[data-reader-item]')?.dataset.readerItem==='second'");
    await browser("wait", "1600"); await expectSecond();
    await activate('.document-reader-toolbar [role=group] button:last-child');
    await wait("!!document.querySelector('.document-reader-slide')");
    expect(await evaluate("document.querySelector('progress').value")).toBe(2);
    await activate('.document-reader-toolbar [role=group] button:first-child');
    await wait("!!document.querySelector('.document-reader-scroll')");
    await browser("wait", "300"); await expectSecond();
  }
}, 180_000);
