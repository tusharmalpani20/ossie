import { afterAll, beforeAll, expect, test } from "bun:test";
import { mkdtemp, rm, symlink } from "node:fs/promises";
import { resolve } from "node:path";
import { build } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";
import sharp from "sharp";
import { runFreshSourceProcess } from "./fresh-source-process";

// Exercise the real screenshot-flow handoff and panel with late real image bytes.
// The confirmation child models an already-saved result; persistence is covered
// separately by document-replacements.test.ts, not by this focus fixture.
const enabled = Bun.env.OSSIE_BROWSER_ACCEPTANCE === "1", native = enabled ? test : test.skip;
const session = `ossie-screenshot-return-${crypto.randomUUID().slice(0, 8)}`;
let root: string, server: ReturnType<typeof Bun.serve>, started = false;
let release: (() => void) | null = null;
async function browser(...args: string[]) {
  started = true;
  const result = await runFreshSourceProcess({ command: ["agent-browser", "--session", session, ...args],
    cwd: resolve("."), env: { PATH: Bun.env.PATH ?? "" }, deadlineMs: 30_000, maxBytes: 1024 * 1024 });
  if (result.exit) throw Error(`${args[0]}: ${result.stderr || result.stdout}`);
  return result.stdout.trim();
}
async function evaluate(code: string) { return JSON.parse(await browser("eval", "-b", Buffer.from(code).toString("base64"))); }
async function wait(code: string) { await browser("wait", "--fn", code); }
async function activate(name: string) {
  const snapshot = await browser("snapshot", "-i");
  const ref = snapshot.split("\n").find(line => line.includes(`button ${JSON.stringify(name)}`)
    && !line.includes("[disabled]"))?.match(/ref=(\w+)/)?.[1];
  expect(ref).toBeDefined(); await browser("focus", `@${ref}`); await browser("press", "Enter");
}
async function focusWindow() {
  const ws = new WebSocket(await browser("get", "cdp-url"));
  let sequence = 0;
  const send = (method: string, params = {}, sessionId?: string) => new Promise<any>((ok, no) => {
    const id = ++sequence;
    const cleanup = () => { clearTimeout(timer); ws.removeEventListener("message", message); ws.removeEventListener("close", closed); };
    const message = (event: MessageEvent) => { const value = JSON.parse(String(event.data)); if (value.id === id) { cleanup(); value.error ? no(Error(method)) : ok(value.result); } };
    const closed = () => { cleanup(); no(Error("Owned focus connection closed")); };
    const timer = setTimeout(() => { cleanup(); no(Error(`Owned focus deadline: ${method}`)); }, 5000);
    ws.addEventListener("message", message); ws.addEventListener("close", closed);
    ws.send(JSON.stringify({ id, method, params, ...(sessionId ? { sessionId } : {}) }));
  });
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    await new Promise<void>((ok, no) => { timer = setTimeout(() => no(Error("Owned focus connection deadline")), 5000);
      ws.addEventListener("open", () => { clearTimeout(timer); ok(); }, { once: true });
      ws.addEventListener("error", () => { clearTimeout(timer); no(Error("Owned focus connection failed")); }, { once: true }); });
    const page = (await send("Target.getTargets")).targetInfos.find((page: any) => page.type === "page" && page.url.startsWith(server.url.origin));
    expect(page).toBeDefined(); const { sessionId } = await send("Target.attachToTarget", { targetId: page.targetId, flatten: true });
    await send("Page.bringToFront", {}, sessionId);
  } finally { clearTimeout(timer); ws.close(); }
  await wait("document.hasFocus()");
}

beforeAll(async () => {
  if (!enabled) return;
  root = await mkdtemp("/tmp/ossie-screenshot-return-"); await symlink(resolve("apps/portal/node_modules"), `${root}/node_modules`);
  await Bun.write(`${root}/confirmation.tsx`, `import React from 'react';import{Dialog,DialogContent,DialogTitle,DialogDescription}from'@ossie/ui/components/dialog';import{Button}from'@ossie/ui/components/button';
export function DocumentScreenshotReplacementDialog({onDone}){return <Dialog open><DialogContent finalFocus={false}><DialogTitle>Modeled saved replacement</DialogTitle><DialogDescription>Focus fixture, not a persistence simulation.</DialogDescription><Button onClick={onDone}>Done · Return to Step editor</Button></DialogContent></Dialog>}`);
  await Bun.write(`${root}/fixture.tsx`, `import React,{useRef,useState}from'react';import{createRoot}from'react-dom/client';
import{useDraftScreenshotFlow}from'${resolve("apps/portal/src/useDraftScreenshotFlow.tsx")}';import{DraftScreenshotPanel}from'${resolve("apps/portal/src/DraftScreenshotPanel.tsx")}';
import'${resolve("packages/ui/src/styles/globals.css")}';import'${resolve("apps/portal/src/content.css")}';
const noop=()=>{},collaboration={connected:true,synced:true,invalidLabels:false,pending:0,sourceReady:true,attachment:{},prepareAnnotations:async()=>{},focus:noop,retry:noop};
function App(){const [asset,setAsset]=useState('old'),heading=useRef(null),capture=useRef(null);const group={id:'step',title:'Synthetic Step',fields:[],assetId:asset,altText:'Synthetic screenshot',annotations:[]};
const flow=useDraftScreenshotFlow({receipt:{content:{id:'content',projectId:'project',generation:1}},collaboration,onAccessLost:noop,onNotice:()=>setAsset('replacement'),onSelect:noop,editorHeading:heading});
return <article className="draft-editor" style={{width:'min(560px,calc(100% - 32px))',margin:'16px auto'}}><h1 ref={heading} tabIndex={-1}>Step editor focus fixture</h1><div style={{height:300}}/>
<DraftScreenshotPanel group={group} projectId="project" document disabled={false} imageFailed={false} imageRetry={0} onImageError={noop} onRetryImage={noop} onAnnotate={noop} onReplace={()=>flow.open(group,false,'replace')} onRemove={noop} onAttach={noop} onCapture={noop} captureDisabled captureTrigger={capture} annotationTrigger={flow.annotationTrigger} replacementTrigger={flow.replacementTrigger} removalTrigger={flow.removalTrigger} attachmentTrigger={flow.attachmentTrigger} heading={flow.screenshotHeading}/>
<div style={{height:1200}}/>{flow.view}</article>}document.documentElement.style.overflowAnchor='none';createRoot(document.getElementById('root')).render(<App/>);`);
  await Bun.write(`${root}/index.html`, '<html><body><div id="root"></div><script type="module" src="/fixture.tsx"></script></body></html>');
  await build({ configFile: false, root, logLevel: "warn", plugins: [react(), tailwindcss()], resolve: { alias: [
    { find: /^\.\/DocumentScreenshotReplacementDialog$/, replacement: `${root}/confirmation.tsx` },
    { find: "react", replacement: resolve("apps/portal/node_modules/react") },
    { find: "react-dom", replacement: resolve("apps/portal/node_modules/react-dom") },
    { find: "tailwindcss", replacement: resolve("apps/portal/node_modules/tailwindcss") },
  ] }, build: { outDir: `${root}/dist` } });
  const initial = await sharp({ create: { width: 320, height: 180, channels: 3, background: "#6c4df6" } }).png().toBuffer();
  const replacement = await sharp({ create: { width: 320, height: 900, channels: 3, background: "#ffc845" } }).png().toBuffer();
  server = Bun.serve({ hostname: "127.0.0.1", port: 0, async fetch(req) {
    const path = new URL(req.url).pathname;
    if (path.includes("/media/")) {
      if (path.includes("/replacement/")) await new Promise<void>(resolve => release = resolve);
      return new Response(path.includes("/replacement/") ? replacement : initial, { headers: { "content-type": "image/png", "cache-control": "no-store" } });
    }
    const file = Bun.file(`${root}/dist${path === "/" ? "/index.html" : path}`);
    return await file.exists() ? new Response(file) : new Response("Not found", { status: 404 });
  } });
}, 60_000);
afterAll(async () => {
  if (!enabled) return; release?.();
  try { if (started) await browser("close"); } finally { server?.stop(true); if (root) await rm(root, { recursive: true, force: true }); }
});

async function returned(width: number, height: number) {
  release = null; await browser("set", "viewport", String(width), String(height)); await browser("open", server.url.href); await focusWindow();
  await wait("document.querySelector('.content-image img')?.naturalHeight===180"); await activate("Replace screenshot");
  await activate("Done · Return to Step editor"); await wait("!document.querySelector('[role=dialog]')&&(document.activeElement.ariaLabel||document.activeElement.textContent)==='Replace screenshot'");
  const until = Date.now() + 5000; while (!release && Date.now() < until) await Bun.sleep(10);
  expect(release).not.toBeNull();
}
// Native scrolling rounds offsets while layout retains fractional CSS pixels.
const focused = "(()=>{const e=document.activeElement,r=e.getBoundingClientRect();return{name:e.textContent,visible:e.matches(':focus-visible'),hasFocus:document.hasFocus(),inside:r.top>=-1&&r.bottom<=innerHeight+1&&r.left>=-1&&r.right<=innerWidth+1,rect:r.toJSON(),scrollY}})()";
native("returned Replace stays visible when late screenshot bytes grow the editor", async () => {
  for (const [width, height] of [[1440, 1000], [1024, 768], [768, 1024]]) {
    await returned(width, height);
    await evaluate(`(() => {
      window.replacementLayoutFocus = null;
      const panel = document.querySelector('.draft-screenshot-panel');
      const layout = new ResizeObserver(() => {
        if (panel.querySelector('img')?.naturalHeight !== 900) return;
        layout.disconnect();
        requestAnimationFrame(() => { window.replacementLayoutFocus = ${focused}; });
      });
      layout.observe(panel);
      return true;
    })()`);
    release!();
    await wait("window.replacementLayoutFocus!==null");
    expect(await evaluate("window.replacementLayoutFocus")).toMatchObject({ name: "Replace screenshot", visible: true, hasFocus: true, inside: true });
    expect(await evaluate(focused)).toMatchObject({ name: "Replace screenshot", visible: true, hasFocus: true, inside: true });
    await browser("wait", "700"); expect(await evaluate(focused)).toMatchObject({ name: "Replace screenshot", inside: true });
  }
}, 60_000);
native("late screenshot layout does not override a deliberate native Tab destination", async () => {
  await returned(1440, 1000); await browser("press", "Tab");
  const before = await evaluate(focused); expect(before.name).toBe("Remove screenshot"); release!();
  await wait("document.querySelector('.content-image img')?.naturalHeight===900"); await browser("wait", "300");
  const after = await evaluate(focused); expect(after.name).toBe(before.name); expect(after.scrollY).toBe(before.scrollY);
}, 30_000);
native("late screenshot layout does not override deliberate wheel scrolling", async () => {
  await returned(1440, 1000);
  await browser("mouse", "move", "400", "500");
  await browser("mouse", "wheel", "600");
  await wait("window.scrollY===600");
  release!();
  await wait("document.querySelector('.content-image img')?.naturalHeight===900");
  await browser("wait", "300");
  expect(await evaluate(focused)).toMatchObject({ name: "Replace screenshot", scrollY: 600 });
}, 35_000);
