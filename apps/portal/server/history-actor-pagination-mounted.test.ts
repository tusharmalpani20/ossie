import { afterAll, beforeAll, expect, test } from "bun:test";
import { mkdtemp, rm, symlink } from "node:fs/promises";
import { resolve } from "node:path";
import { build } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";
import { runFreshSourceProcess } from "./fresh-source-process";

// Model only the actor API; exercise the real popup, pager and native input.
// OSSIE_BROWSER_ACCEPTANCE=1 bun test apps/portal/server/history-actor-pagination-mounted.test.ts
const enabled = Bun.env.OSSIE_BROWSER_ACCEPTANCE === "1", native = enabled ? test : test.skip;
const session = `ossie-history-actor-pages-${crypto.randomUUID().slice(0, 8)}`;
let root: string, server: ReturnType<typeof Bun.serve>, started = false;
const queries: Array<{ q: string; page: number; pageSize: number }> = [];

async function browser(...args: string[]) {
  started = true;
  const result = await runFreshSourceProcess({ command: ["agent-browser", "--session", session, ...args],
    cwd: resolve("."), env: { PATH: Bun.env.PATH ?? "" }, deadlineMs: 30_000, maxBytes: 1024 * 1024 });
  if (result.exit) throw Error(`${args.join(" ")}: ${result.stderr || result.stdout}`);
  return result.stdout;
}
async function evaluate(code: string) {
  return JSON.parse(await browser("eval", "-b", Buffer.from(code).toString("base64")));
}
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
async function focusButton(name: string) {
  const snapshot = await browser("snapshot", "-i", "-s", "[role=dialog]");
  const ref = snapshot.split("\n").find(line => line.includes(`button ${JSON.stringify(name)}`)
    && !line.includes("[disabled]"))?.match(/ref=(\w+)/)?.[1];
  expect(ref).toBeDefined();
  await browser("focus", `@${ref}`);
}

beforeAll(async () => {
  if (!enabled) return;
  root = await mkdtemp("/tmp/ossie-history-actor-pages-");
  await symlink(resolve("apps/portal/node_modules"), `${root}/node_modules`);
  await Bun.write(`${root}/fixture.tsx`, `
import React from 'react';import {createRoot} from 'react-dom/client';
import {DocumentHistoryActors} from '${resolve("apps/portal/src/DocumentHistoryActors.tsx")}';
import {InvitationCollection} from '${resolve("apps/portal/src/InvitationCollection.tsx")}';
import '${resolve("packages/ui/src/styles/globals.css")}';
import '${resolve("apps/portal/src/document-history.css")}';
const noop=()=>{};
createRoot(document.getElementById('root')).render(<main><h1>History actor pagination fixture</h1>
<InvitationCollection result={{invitations:[],total:0,totalAll:0,page:1,pageSize:50}}
 loading={false} stale={false} error="" busy={false} unknown={false} q="" draft="" filterRole="all"
 status="all" sort="newest" query="" focusVersion={0} onDraft={noop} onRetry={noop}
 updateQuery={noop} onPage={noop} onPageSize={noop} openRevoke={noop}/>
<DocumentHistoryActors contentId="synthetic" contentKind={new URL(location.href).searchParams.get('kind')}
 onChoose={noop} onClose={noop} onFailure={async()=>false}/></main>);
`);
  await Bun.write(`${root}/index.html`, '<html><body><div id="root"></div><script type="module" src="/fixture.tsx"></script></body></html>');
  await build({ configFile: false, root, logLevel: "warn", plugins: [react(), tailwindcss()], resolve: { alias: {
    react: resolve("apps/portal/node_modules/react"), "react-dom": resolve("apps/portal/node_modules/react-dom"),
    tailwindcss: resolve("apps/portal/node_modules/tailwindcss"),
  } }, build: { outDir: `${root}/dist` } });
  server = Bun.serve({ hostname: "127.0.0.1", port: 0, async fetch(req) {
    const url = new URL(req.url);
    if (url.pathname === "/api/contents/synthetic/history/actors") {
      const q = url.searchParams.get("q") ?? "", page = Number(url.searchParams.get("page")),
        pageSize = Number(url.searchParams.get("pageSize"));
      queries.push({ q, page, pageSize });
      const actors = Array.from({ length: 30 }, (_, i) => ({ id: `actor-${i}`, name: `Author ${i + 1}`, count: 1 }))
        .filter(actor => actor.name.toLowerCase().includes(q.toLowerCase()));
      return Response.json({ items: actors.slice((page - 1) * pageSize, page * pageSize), total: actors.length, page, pageSize });
    }
    const file = Bun.file(`${root}/dist${url.pathname === "/" ? "/index.html" : url.pathname}`);
    return await file.exists() ? new Response(file) : new Response("Not found", { status: 404 });
  } });
}, 60_000);

afterAll(async () => {
  if (!enabled) return;
  try { if (started) await browser("close"); }
  finally { server?.stop(true); if (root) await rm(root, { recursive: true, force: true }); }
});

for (const kind of ["document", "demo"]) native(`${kind} actor popup hides only zero pagination and retains page size after clearing`, async () => {
  for (const [width, height] of [[1440, 1000], [1024, 768], [768, 1024]]) {
    const queryStart = queries.length;
    await browser("set", "viewport", String(width), String(height));
    await browser("open", `${server.url.href}?kind=${kind}`);
    await wait("document.querySelector('[role=dialog]')?.textContent.includes('30 matching actors')");
    await focusWindow();
    expect(await evaluate("document.querySelector('[role=dialog] nav')?.textContent.includes('Showing 1–25 of 30')")).toBe(true);
    // Find the named Next control rather than a responsive numbered page button.
    await focusButton("Next");
    await wait("(document.activeElement.ariaLabel||document.activeElement.textContent)==='Next'&&!document.activeElement.disabled&&document.hasFocus()");
    await browser("press", "Enter");
    await wait("document.querySelector('[role=dialog] nav')?.textContent.includes('Showing 26–30 of 30')");
    const perPage = '[role=dialog] nav [data-slot=select-trigger]:enabled:not([aria-disabled="true"])';
    // The new page can render before loading retires and the pager can receive focus.
    await wait(`!!document.querySelector(${JSON.stringify(perPage)})`);
    await browser("focus", perPage);
    await wait(`document.activeElement.matches(${JSON.stringify(perPage)}) && document.hasFocus()`);
    await browser("press", "Space");
    await wait("document.activeElement.matches('[role=option][data-highlighted]') && document.activeElement.textContent.trim()==='25'");
    await browser("press", "ArrowDown");
    await wait("document.activeElement.matches('[role=option][data-highlighted]') && document.activeElement.textContent.trim()==='50'");
    await browser("press", "Enter");
    await wait("document.querySelector('[role=dialog] nav')?.textContent.includes('Showing 1–30 of 30')");
    await browser("focus", "#history-actor-search");
    await browser("keyboard", "inserttext", "absent-author"); await browser("press", "Enter");
    await wait("[...document.querySelectorAll('[role=dialog] p[role=status]')].some(e=>(e.ariaLabel||e.textContent.trim())==='0 matching actors')");
    expect(await evaluate("document.querySelector('[role=dialog]').textContent.includes('No actors match this search.')")).toBe(true);
    expect(await evaluate("document.querySelectorAll('[role=dialog] nav[aria-label=\"Result pages\"]').length")).toBe(0);
    expect(await evaluate("document.querySelector('main nav[aria-label=\"Result pages\"]')?.textContent.includes('Showing 0–0 of 0')")).toBe(true);
    await browser("focus", "#history-actor-search");
    await browser("press", "Control+A"); await browser("press", "Backspace"); await browser("press", "Enter");
    await wait("document.querySelector('[role=dialog] nav')?.textContent.includes('Showing 1–30 of 30')");
    expect(await evaluate("document.querySelector('[role=dialog] nav [data-slot=select-value]').textContent")).toBe("50");
    expect(queries.slice(queryStart)).toContainEqual({ q: "absent-author", page: 1, pageSize: 50 });
  }
}, 90_000);
