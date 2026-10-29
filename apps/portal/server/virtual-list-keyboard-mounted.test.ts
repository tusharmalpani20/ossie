import { afterAll, beforeAll, expect, test } from "bun:test";
import { mkdtemp, rm, symlink } from "node:fs/promises";
import { resolve } from "node:path";
import { build } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";
import { runFreshSourceProcess } from "./fresh-source-process";

// Real shared list/controls and browser focus. This isolates the keyboard contract
// from authorization, collection fetching and application navigation.
// OSSIE_BROWSER_ACCEPTANCE=1 bun test apps/portal/server/virtual-list-keyboard-mounted.test.ts
const enabled = Bun.env.OSSIE_BROWSER_ACCEPTANCE === "1", native = enabled ? test : test.skip;
const session = `ossie-virtual-list-${crypto.randomUUID().slice(0, 8)}`;
let root: string, server: ReturnType<typeof Bun.serve>, started = false;
async function browser(...args: string[]) {
  started = true;
  const result = await runFreshSourceProcess({ command: ["agent-browser", "--session", session, ...args],
    cwd: resolve("."), env: { PATH: Bun.env.PATH ?? "" }, deadlineMs: 30_000, maxBytes: 1024 * 1024 });
  if (result.exit) throw Error(result.stderr || result.stdout);
  return result.stdout;
}
async function evaluate(code: string) {
  return JSON.parse(await browser("eval", "-b", Buffer.from(code).toString("base64")));
}
async function focused(id: string) {
  await browser("wait", "--fn", `document.activeElement.id===${JSON.stringify(id)}`);
  expect(await evaluate("document.activeElement.id")).toBe(id);
}
async function fresh(query = "") {
  await browser("open", server.url.href + query);
  await browser("wait", "--text", "First action");
}
test("server rendering does not require DOM focus APIs or add a duplicate entry stop", async () => {
  const [{ createElement }, { renderToStaticMarkup }, { VirtualList }] = await Promise.all([
    import("react"), import("react-dom/server"), import("@ossie/ui/components/virtual-list"),
  ]);
  const html = renderToStaticMarkup(createElement(VirtualList<{ id: string }>, {
    items: [{ id: "first" }], getKey: item => item.id, label: "Server list", resetKey: "server",
    renderItem: () => createElement("button", null, "Server action"),
  }));
  expect(html).toContain('role="list"');
  expect(html).toContain('aria-label="Server list"');
  expect(html).not.toContain('tabindex="0"');
});
beforeAll(async () => {
  if (!enabled) return;
  root = await mkdtemp("/tmp/ossie-virtual-list-");
  await symlink(resolve("apps/portal/node_modules"), `${root}/node_modules`);
  await Bun.write(`${root}/fixture.tsx`, `
import React,{useState,useEffect} from 'react';import {createRoot} from 'react-dom/client';
import {VirtualList} from '@ossie/ui/components/virtual-list';import {Button} from '@ossie/ui/components/button';
import {Dialog,DialogTrigger,DialogContent,DialogTitle,DialogDescription} from '@ossie/ui/components/dialog';
import '${resolve("packages/ui/src/styles/globals.css")}';
function Dynamic(){const [mode,setMode]=useState('enabled');useEffect(()=>{window.fixtureMode=setMode;return()=>delete window.fixtureMode},[]);
return <fieldset disabled={mode==='fieldset'} hidden={mode==='hidden'} inert={mode==='inert'||undefined}
 style={{display:mode==='display-none'?'none':undefined,visibility:mode==='invisible'?'hidden':undefined}}>
 {mode==='fieldset'?<button id="dynamic-native">Disabled native action</button>:<div id="dynamic" role="button" tabIndex={mode==='minus-one'?-1:0}
 aria-disabled={mode==='disabled'||undefined} onClick={()=>{if(mode!=='disabled')window.fixtureClicks.push('dynamic')}}>Dynamic role action</div>}</fieldset>}
function Rows(){const [items,setItems]=useState(Array.from({length:60},(_,i)=>location.search.includes('numeric')?i:{id:String(i)}));
return <><Button id="before">Before list</Button><VirtualList items={items} getKey={i=>typeof i==='number'?String(i):i.id} resetKey="fixture" label="Regression rows" total={items.length}
renderItem={(_,i)=>i===0?<><Button id="first" onClick={()=>window.fixtureClicks.push('first')}>First action</Button><Button id="second">Second action</Button></>
:i===1?<div role="button" tabIndex={0} id="role">Role action</div>:i===2?<Button tabIndex={-1} id="programmatic" onClick={()=>window.fixtureClicks.push('programmatic')}>Programmatic action</Button>
:i===3?<span>Noninteractive row</span>:i===4?<Dynamic/>:i===5?<div tabIndex={-1} id="non-action"><Button id="nested">Nested real action</Button></div>
:<Button id={'action-'+i}>Action {i}</Button>}/><Button id="after">After list</Button><Button id="empty" onClick={()=>setItems([])}>Empty list</Button></>}
function App(){window.fixtureClicks=[];return <main><h1>Shared list keyboard fixture</h1><Rows/><Dialog><DialogTrigger id="open">Open Contents</DialogTrigger>
<DialogContent><DialogTitle>Contents fixture</DialogTitle><DialogDescription>Keyboard containment</DialogDescription><Rows/></DialogContent></Dialog></main>}
createRoot(document.getElementById('root')).render(<App/>);
`);
  await Bun.write(`${root}/index.html`, '<html><body><div id="root"></div><script type="module" src="/fixture.tsx"></script></body></html>');
  await build({ configFile: false, root, logLevel: "warn", plugins: [react(), tailwindcss()], resolve: { alias: {
    react: resolve("apps/portal/node_modules/react"), "react-dom": resolve("apps/portal/node_modules/react-dom"), tailwindcss: resolve("apps/portal/node_modules/tailwindcss"),
  } }, build: { outDir: `${root}/dist` } });
  server = Bun.serve({ hostname: "127.0.0.1", port: 0, async fetch(req) {
    const path = new URL(req.url).pathname, file = Bun.file(`${root}/dist${path === "/" ? "/index.html" : path}`);
    return await file.exists() ? new Response(file) : new Response("Not found", { status: 404 });
  } });
}, 60000);
afterAll(async () => {
  if (!enabled) return;
  try { if (started) await browser("close"); } finally { server?.stop(true); if (root) await rm(root, { recursive: true, force: true }); }
});

native("nested actions have one Tab stop each in both directions; arrows target real actions", async () => {
  await fresh(); await browser("focus", "#before");
  for (const id of ["first", "second", "role"]) { await browser("press", "Tab"); await focused(id); }
  for (const id of ["second", "first", "before"]) { await browser("press", "Shift+Tab"); await focused(id); }
  await browser("focus", "#first"); await browser("press", "ArrowDown"); await focused("role");
  await browser("press", "ArrowDown"); await focused("programmatic"); await browser("press", "Enter");
  expect(await evaluate("fixtureClicks")).toEqual(["programmatic"]);
  await browser("press", "ArrowDown");
  expect(await evaluate("document.activeElement.dataset.virtualRow")).toBe("3");
  await browser("press", "ArrowDown"); await focused("dynamic");
  await browser("press", "ArrowDown"); await focused("nested");
  await browser("press", "End"); await focused("action-59");
  expect(await evaluate("!!document.querySelector('#action-59')")).toBe(true);
  await browser("press", "Home"); await focused("first");
  await browser("press", "Enter"); expect(await evaluate("fixtureClicks")).toEqual(["programmatic", "first"]);
}, 60000);

native("numeric zero is a valid first row for Home and clamped arrow navigation", async () => {
  await fresh("?numeric=1"); await browser("focus", "#first");
  await browser("press", "End"); await focused("action-59");
  await browser("press", "Home"); await focused("first");
  await browser("press", "ArrowUp"); await focused("first");
  await browser("press", "Enter"); expect(await evaluate("fixtureClicks")).toEqual(["first"]);
}, 60000);

native("child-only disabled, hidden and tabindex transitions update fallback without observer churn", async () => {
  await fresh(); await browser("focus", "#dynamic");
  await evaluate(`window.fixtureMutations=0;window.fixtureObserver=new MutationObserver(records=>fixtureMutations+=records.length);fixtureObserver.observe(document.querySelector('[role=list]'),{subtree:true,attributes:true,attributeFilter:['tabindex']})`);
  for (const mode of ["disabled", "hidden", "display-none", "invisible", "inert", "fieldset", "minus-one", "enabled"]) {
    await evaluate(`fixtureMode(${JSON.stringify(mode)})`);
    const fallback = !["disabled", "enabled"].includes(mode);
    await browser("wait", "--fn", `document.querySelector('[data-virtual-row="4"]').tabIndex===${fallback ? 0 : -1}`);
    if (mode === "disabled" || mode === "fieldset") {
      await browser("focus", '[data-virtual-row="3"]'); await browser("press", "ArrowDown");
      expect(await evaluate("document.activeElement.dataset.virtualRow")).toBe("4");
      await browser("press", "Enter"); expect(await evaluate("fixtureClicks")).toEqual([]);
    }
  }
  const stable = await evaluate("new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(()=>resolve(fixtureMutations))))");
  expect(await evaluate("new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(()=>resolve(fixtureMutations))))")).toBe(stable);
  await evaluate("fixtureObserver.disconnect()");
  await browser("focus", "#empty"); await browser("press", "Enter");
  expect(await evaluate("document.querySelectorAll('[data-virtual-row]').length")).toBe(0);
}, 60000);

native("shared Dialog retains containment, visible action focus and Escape return at desktop/tablets", async () => {
  for (const [width, height] of [[1280, 800], [768, 1024], [1024, 768]]) {
    await fresh(); await browser("set", "viewport", String(width), String(height));
    await browser("focus", "#open"); await browser("press", "Enter"); await browser("wait", "[role=dialog]");
    await browser("focus", '[role=dialog] #before');
    for (const id of ["first", "second", "role"]) { await browser("press", "Tab"); await focused(id); }
    for (let i = 0; i < 12; i++) {
      await browser("press", i % 2 ? "Tab" : "Shift+Tab");
      expect(await evaluate("!!document.activeElement.closest('[role=dialog]')")).toBe(true);
    }
    expect(await evaluate("document.activeElement.matches(':focus-visible')")).toBe(true);
    await browser("press", "Escape"); await focused("open");
  }
}, 60000);
