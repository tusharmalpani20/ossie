import { afterAll, beforeAll, expect, test } from "bun:test";
import { mkdtemp, rm, symlink } from "node:fs/promises";
import { resolve } from "node:path";
import { build } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";
import { buildBlankDraft } from "@ossie/shared";
import { runFreshSourceProcess } from "./fresh-source-process";

// Real History and navigation with modeled read-only list/detail responses.
// Database authorization and source conservation have separate server tests.
const enabled = Bun.env.OSSIE_BROWSER_ACCEPTANCE === "1", native = enabled ? test : test.skip;
const session = `ossie-history-return-${crypto.randomUUID().slice(0, 8)}`;
let root: string, server: ReturnType<typeof Bun.serve>, started = false;
const writes: string[] = [];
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

async function activate(name: string) {
  const snapshot = await browser("snapshot", "-i");
  const ref = snapshot.split("\n").find(line => line.includes(`button ${JSON.stringify(name)}`) && !line.includes("[disabled]"))?.match(/ref=(\w+)/)?.[1];
  expect(ref).toBeDefined(); await browser("focus", `@${ref}`); await browser("press", "Enter");
}
beforeAll(async () => {
  if (!enabled) return;
  root = await mkdtemp("/tmp/ossie-history-return-"); await symlink(resolve("apps/portal/node_modules"), `${root}/node_modules`);
  await Bun.write(`${root}/fixture.tsx`, `import React from 'react';import{createRoot}from'react-dom/client';
import{DocumentHistory}from'${resolve("apps/portal/src/DocumentHistory.tsx")}';
import{DemoHistory}from'${resolve("apps/portal/src/DemoHistory.tsx")}';
import'${resolve("packages/ui/src/styles/globals.css")}';import'${resolve("apps/portal/src/workspace.css")}';
const noop=()=>{},History=new URL(location.href).searchParams.get('historyKind')==='demo'?DemoHistory:DocumentHistory;createRoot(document.getElementById('root')).render(<main><button id="shell-action">Shell action</button>
<History contentId="content" projectId="project" actorUserId="actor" canRestore={new URL(location.href).searchParams.get('canRestore')==='1'} onEditor={noop} onBack={noop} onAccessLost={noop} checkAuthority={async()=>true}/></main>);`);
  await Bun.write(`${root}/index.html`, '<html><body><div id="root"></div><script type="module" src="/fixture.tsx"></script></body></html>');
  await build({ configFile: false, root, logLevel: "warn", plugins: [react(), tailwindcss()], resolve: { alias: {
    react: resolve("apps/portal/node_modules/react"), "react-dom": resolve("apps/portal/node_modules/react-dom"), tailwindcss: resolve("apps/portal/node_modules/tailwindcss"),
  } }, build: { outDir: `${root}/dist` } });
  const content = { id: "content", projectId: "project", kind: "document", title: "Synthetic history", generation: 1, revision: 1 };
  const event = { id: "creation", auditEventId: "audit", actor: { id: "actor", name: "Synthetic author" }, createdAt: "2026-11-01T00:00:00.000Z",
    operation: "content.created", type: "creation", label: "Document created", summary: "Created a blank Document.", documentTitle: content.title, generation: 1, revision: 1 };
  const after = buildBlankDraft("document", content.title, "").canonical;
  const demoContent = {...content,kind:"demo"}, demoEvent = {...event,label:"Demo created",summary:"Created a blank Demo.",contentTitle:content.title}, demoAfter=buildBlankDraft("demo",content.title,"").canonical;
  server = Bun.serve({ hostname: "127.0.0.1", port: 0, async fetch(req) {
    const url = new URL(req.url);
    if (req.method !== "GET") { writes.push(url.pathname); return new Response("Read-only fixture", { status: 405 }); }
    const fixture = new URL(req.headers.get("referer") ?? server.url.origin).searchParams, demo = fixture.get("historyKind") === "demo", editing = fixture.get("historyFixture") === "editing";
    const savedEvent = editing ? {...(demo?demoEvent:event),type:"editing",operation:"content.labels",label:demo?"Demo edited":"Document edited",summary:"Updated the summary."} : demo?demoEvent:event;
    const savedAfter = demo?demoAfter:after;
    if (url.pathname === "/api/contents/content/history") return Response.json({ content:demo?demoContent:content, items: [savedEvent], total: 100, totalAll: 100,
      page: Number(url.searchParams.get("page")), pageSize: Number(url.searchParams.get("pageSize")) });
    if (url.pathname === "/api/contents/content/history/creation") return Response.json({ content:demo?demoContent:content,event:savedEvent,before:editing?{...savedAfter,summary:"Earlier summary"}:null,after:savedAfter });
    const file = Bun.file(`${root}/dist${url.pathname.startsWith("/assets/") ? url.pathname : "/index.html"}`);
    return await file.exists() ? new Response(file) : new Response("Not found", { status: 404 });
  } });
}, 60_000);
afterAll(async () => {
  if (!enabled) return;
  try { if (started) await browser("close"); } finally { server?.stop(true); if (root) await rm(root, { recursive: true, force: true }); }
});
const filters = { historyQ: "Created", historyType: "creation", historyActor: "actor", historyActorName: "Synthetic author", historyPage: "1", historyPageSize: "50" };
async function detail(width: number, height: number) {
  await browser("set", "viewport", String(width), String(height));
  await browser("open", `${server.url.origin}/projects/project?view=documents&history=1&${new URLSearchParams(filters)}`);
  await wait("!!document.querySelector('.document-history-event')&&!document.querySelector('.document-history-list').getAttribute('aria-busy').includes('true')");
  await focusWindow(); await browser("focus", ".document-history-event"); await browser("press", "End"); await browser("press", "Enter");
  await wait("!!document.querySelector('.document-history-detail time[datetime]')");
}
const focus = "(()=>{const e=document.activeElement,r=e.getBoundingClientRect();return{tag:e.tagName,text:e.textContent,focusVisible:e.matches(':focus-visible'),hasFocus:document.hasFocus(),inside:r.top>=-1&&r.bottom<=innerHeight+1&&r.left>=-1&&r.right<=innerWidth+1}})()";
native("creation detail Back returns visible local History focus without changing filters", async () => {
  for (const [width, height] of [[1440, 1000], [1024, 768], [768, 1024]]) {
    await detail(width, height); await activate("Back to saved changes");
    await wait("!new URLSearchParams(location.search).has('historyEvent')&&!document.querySelector('.document-history-detail')");
    for (const delay of [0, 300, 700]) {
      if (delay) await browser("wait", String(delay));
      expect(await evaluate(focus)).toMatchObject({ tag: "H1", text: "Synthetic history", focusVisible: true, hasFocus: true, inside: true });
    }
    expect(await evaluate("Object.fromEntries([...new URLSearchParams(location.search)].filter(([key])=>key.startsWith('history')&&key!=='history'))")).toEqual(filters);
    await browser("press", "Tab"); expect(await evaluate("document.activeElement.id")).toBe("history-search");
  }
  expect(writes).toEqual([]);
}, 60_000);
native("browser Back preserves a user's focus on a still-connected shell control", async () => {
  await detail(1440, 1000); await browser("click", "#shell-action");
  expect(await evaluate("document.activeElement.id")).toBe("shell-action");
  await browser("back"); await wait("!new URLSearchParams(location.search).has('historyEvent')");
  await browser("wait", "300"); expect(await evaluate("document.activeElement.id")).toBe("shell-action");
  expect(writes).toEqual([]);
}, 30_000);


native("Document and Demo History use a fullwidth list and preserve filters when returning from details", async () => {
  async function click(name: string) {
    await browser("snapshot", "-i"); await browser("find", "role", "button", "click", "--name", name, "--exact");
  }
  for (const kind of ["document", "demo"]) for (const width of [1440,390]) {
    await browser("set", "viewport", String(width), "844");
    await browser("open", `${server.url.origin}/projects/project?historyKind=${kind}&view=${kind === "demo" ? "demos" : "documents"}&history=1`);
    await wait("!!document.querySelector('.document-history-event')&&document.querySelector('.document-history-list').getAttribute('aria-busy')==='false'");
    expect(await evaluate("document.querySelector('.history-heading h1').textContent")).toBe("Synthetic history");
    expect(await evaluate("document.querySelector('.history-context-label').textContent")).toBe(kind === "demo" ? "Demo history" : "Document history");
    expect(await evaluate("!!document.querySelector('.document-history-intro')")).toBe(false);
    expect(await evaluate("(()=>{const list=document.querySelector('.document-history-list').getBoundingClientRect(),layout=document.querySelector('.document-history-layout').getBoundingClientRect();return list.width>=layout.width-2})()")).toBe(true);
    expect(await evaluate("document.documentElement.scrollWidth<=innerWidth")).toBe(true);
    expect(await evaluate("!!document.querySelector('button[aria-label=\"Clear search & filters\"]')")).toBe(false);
    await browser("fill", "#history-search", "Created"); await browser("press", "Enter");
    await wait("new URLSearchParams(location.search).get('historyQ')==='Created'&&document.querySelector('.document-history-list').getAttribute('aria-busy')==='false'");
    expect(await evaluate("!!document.querySelector('button[aria-label=\"Clear search & filters\"]')")).toBe(true);
    await browser("snapshot", "-i"); await browser("find", "role", "combobox", "click", "--name", "Change type", "--exact");
    await wait("!!document.querySelector('[role=option]')");
    await browser("snapshot", "-i"); await browser("find", "role", "option", "click", "--name", "Creation", "--exact");
    await wait("new URLSearchParams(location.search).get('historyType')==='creation'&&document.querySelector('.document-history-list').getAttribute('aria-busy')==='false'");
    await click("Next");
    await wait("new URLSearchParams(location.search).get('historyPage')==='2'&&document.querySelector('.document-history-list').getAttribute('aria-busy')==='false'");
    const query = await evaluate("Object.fromEntries(new URLSearchParams(location.search))");
    await browser("screenshot", `/tmp/ossie-${kind}-history-fullwidth-${width}.png`);
    await browser("click", ".document-history-event");
    await wait("!!document.querySelector('.document-history-detail time[datetime]')");
    expect(await evaluate("!!document.querySelector('.document-history-list,.document-history-intro')")).toBe(false);
    expect(await evaluate("document.documentElement.scrollWidth<=innerWidth")).toBe(true);
    expect(await evaluate("!!document.querySelector('.document-history-detail section[aria-label=\"What was created\"]')")).toBe(true);
    expect(await evaluate("!!document.querySelector('.history-version-changes')")).toBe(false);
    expect(await evaluate("Array.from(document.querySelectorAll('.document-history-detail strong')).some(e=>e.textContent==='Before')")).toBe(false);
    expect(await evaluate("document.querySelector('.document-history-detail').textContent.includes('Not present')")).toBe(false);
    expect(await evaluate("document.querySelectorAll('.document-history-detail [data-virtual-row]').length")).toBe(0);
    await browser("screenshot", `/tmp/ossie-${kind}-history-detail-${width}.png`);
    await click("Back to saved changes");
    await wait("!!document.querySelector('.document-history-list')&&!document.querySelector('.document-history-detail')");
    expect(await evaluate("Object.fromEntries(new URLSearchParams(location.search))")).toEqual(query);
    expect(await evaluate("document.querySelector('#history-search').value")).toBe("Created");
    await click("Clear search & filters");
    await wait("!new URLSearchParams(location.search).has('historyQ')&&!new URLSearchParams(location.search).has('historyType')");
    expect(await evaluate("new URLSearchParams(location.search).get('historyPage')")).toBe("1");
    expect(await evaluate("!!document.querySelector('button[aria-label=\"Clear search & filters\"]')")).toBe(false);
  }
  expect(writes).toEqual([]);
}, 120_000);


native("Document and Demo saved version headers keep comparison details collapsed until requested", async () => {
  for (const kind of ["document", "demo"]) for (const width of [1440,390]) {
    await browser("set", "viewport", String(width), "844");
    await browser("open", `${server.url.origin}/projects/project?historyKind=${kind}&view=${kind === "demo" ? "demos" : "documents"}&history=1&historyEvent=creation&historyFixture=editing&canRestore=1`);
    await wait("!!document.querySelector('.history-version-header time[datetime]')");
    expect(await evaluate("document.querySelector('.history-heading h1').textContent")).toBe("Synthetic history");
    expect(await evaluate("Array.from(document.querySelectorAll('.history-version-actions button')).map(e=>e.getAttribute('aria-label'))")).toEqual(["Preview version","Restore version"]);
    expect(await evaluate("document.querySelector('.history-version-changes summary').textContent")).toBe("View changes");
    expect(await evaluate("document.querySelector('.history-version-changes').open")).toBe(false);
    expect(await evaluate("document.querySelector('.history-version-changes [role=list]').checkVisibility()")).toBe(false);
    expect(await evaluate("document.querySelectorAll('.document-history-detail [data-virtual-row]').length")).toBe(0);
    expect(await evaluate("document.documentElement.scrollWidth<=innerWidth")).toBe(true);
    await browser("screenshot", `/tmp/ossie-${kind}-history-comparison-closed-${width}.png`);
    await browser("click", ".history-version-changes summary");
    await wait("document.querySelector('.history-version-changes').open");
    expect(await evaluate("document.querySelector('.history-version-changes [role=list]').textContent.includes('Earlier summary')")).toBe(true);
    expect(await evaluate("Array.from(document.querySelectorAll('.history-version-changes strong')).map(e=>e.textContent)")).toEqual(["Before","After"]);
    expect(await evaluate("document.querySelectorAll('.history-version-changes [role=listitem]').length")).toBe(1);
    await browser("screenshot", `/tmp/ossie-${kind}-history-comparison-open-${width}.png`);
  }
  expect(writes).toEqual([]);
}, 90_000);
