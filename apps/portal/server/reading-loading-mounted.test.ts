import { afterAll, beforeAll, expect, test } from "bun:test";
import { mkdtemp, rm, symlink } from "node:fs/promises";
import { resolve } from "node:path";
import { build } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";
import { buildBlankDraft, createId, initialDemoCard, type DemoDraft } from "@ossie/shared";
import { runFreshSourceProcess } from "./fresh-source-process";

// Real views/controllers/CSS; only authenticated read transport is modeled here.
// Native authorization is checked separately against the portal API.
const enabled = Bun.env.OSSIE_BROWSER_ACCEPTANCE === "1", browserTest = enabled ? test : test.skip;
const session = `ossie-reading-loading-${crypto.randomUUID().slice(0, 8)}`;
const contentId = "01M42KX1W0NAFZ9ESV645KZS2X", projectId = "01M42KX1QWGDZ4426A3XNFS4BW";
let root: string, server: ReturnType<typeof Bun.serve>, started = false;
let outcome = "hold", held: (() => void)[] = [];
let savedDemo: DemoDraft | undefined;
async function browser(...args: string[]) {
  started = true;
  const result = await runFreshSourceProcess({ command: ["agent-browser", "--session", session, ...args], cwd: resolve("."), env: { PATH: Bun.env.PATH ?? "" }, deadlineMs: 30000, maxBytes: 1024 * 1024 });
  if (result.exit) throw Error(result.stderr || result.stdout); return result.stdout;
}
async function evaluate(code: string) { return JSON.parse(await browser("eval", "-b", Buffer.from(code).toString("base64"))); }
function release(next: string) { outcome = next; for (const finish of held) finish(); held = []; }
async function fresh(mode: string) { await browser("open", `${server.url.href}?mode=${mode}`); await browser("wait", `[data-loading-placeholder]`); }
beforeAll(async () => {
  if (!enabled) return;
  root = await mkdtemp("/tmp/ossie-reading-loading-"); await symlink(resolve("apps/portal/node_modules"), `${root}/node_modules`);
  await Bun.write(`${root}/fixture.tsx`, `
import React,{useState} from 'react';import {createRoot} from 'react-dom/client';import {buildBlankDraft} from '@ossie/shared';
import {PrivateDocumentReader} from '${resolve("apps/portal/src/PrivateDocumentReader.tsx")}';import {ContentDraft} from '${resolve("apps/portal/src/ContentDraft.tsx")}';
import '${resolve("packages/ui/src/styles/globals.css")}';import '${resolve("apps/portal/src/entry.css")}';import '${resolve("apps/portal/src/content.css")}';import '${resolve("apps/portal/src/document-reader.css")}';
const draft=buildBlankDraft('document','Authorized private title','').canonical,noop=()=>{},mode=new URL(location.href).searchParams.get('mode');
function App(){const [lost,setLost]=useState(false);return <main style={{padding:24}}><button id="outside">Search this project</button>{lost?<h1>Access retired</h1>:mode==='document'?<PrivateDocumentReader contentId="${contentId}" projectId="${projectId}" draft={draft} context="draft-preview" publicationAppearance error="" mediaUrl={()=>''} onMediaFailure={noop} onClose={()=>setLost(true)} onAccessLost={()=>setLost(true)} finalFocus={()=>document.getElementById('outside')}/>:<ContentDraft id="${contentId}" projectId="${projectId}" actorUserId="actor" kind="demo" onBack={noop} onHistory={noop} checkAuthority={async()=>true} onAccessLost={()=>setLost(true)}/>}</main>};createRoot(document.getElementById('root')).render(<App/>);
`);
  await Bun.write(`${root}/index.html`, '<html><body><div id="root"></div><script type="module" src="/fixture.tsx"></script></body></html>');
  await build({ configFile: false, root, logLevel: "warn", plugins: [react(), tailwindcss()], resolve: { alias: { react: resolve("apps/portal/node_modules/react"), "react-dom": resolve("apps/portal/node_modules/react-dom"), tailwindcss: resolve("apps/portal/node_modules/tailwindcss") } }, build: { outDir: `${root}/dist` } });
  server = Bun.serve({ hostname: "127.0.0.1", port: 0, idleTimeout: 60, async fetch(req) {
    const path = new URL(req.url).pathname;
    if (path.startsWith('/api/contents/')) {
      if (outcome === 'hold') await new Promise<void>(finish => held.push(finish));
      if (outcome === 'failure') return Response.json({error:'Synthetic read unavailable.'},{status:503});
      if (outcome === 'denied') return Response.json({error:'Unavailable.'},{status:403});
      if (path.endsWith('/publication-appearance')) return Response.json({content:{id:contentId,projectId,kind:'document'},appearance:{preset:'ossie-pop',fontPair:'ossie-pop'}});
      return Response.json({content:{id:contentId,projectId,kind:'demo',title:savedDemo?.title ?? 'Authorized saved Demo',generation:1,summary:'',createdBy:{name:'Synthetic author'},updatedBy:{name:'Synthetic author'},updatedAt:new Date().toISOString()},draft:savedDemo ?? buildBlankDraft('demo','Authorized saved Demo','').canonical});
    }
    const file = Bun.file(`${root}/dist${path === '/' ? '/index.html' : path}`); return await file.exists() ? new Response(file) : new Response('Not found',{status:404});
  } });
},60000);
afterAll(async () => { if (!enabled) return; release('ready'); try { if (started) await browser('close'); } finally { server?.stop(true); if(root)await rm(root,{recursive:true,force:true}); } });

browserTest("saved Demo refresh keeps the current screen, skips removed history and recovers a deleted screen", async () => {
  const evidence = await mkdtemp("/tmp/ossie-saved-demo-refresh-");
  console.log("Saved Demo refresh evidence", evidence);
  const navigate = (label: string) => browser("find", "role", "button", "click", "--name", label, "--exact");
  const refresh = async (title: string) => {
    savedDemo!.title = title;
    await evaluate("window.dispatchEvent(new Event('focus'))");
    await browser("wait", "--text", title);
  };
  try {
    for (const width of [1280, 390]) {
      const draft = buildBlankDraft("demo", "Check a stock transfer", "").canonical;
      if (draft.kind !== "demo") throw Error("Expected a Demo draft");
      const screens = draft.chapters[0]!.screens;
      const titles = ["Check stock", "Review the quantities", "Confirm the crates", "Ready to dispatch"];
      for (const title of titles) {
        const finish = title === titles.at(-1);
        const label = finish ? "Finish" : "Continue";
        screens.push(initialDemoCard(createId(), createId(), {
          title, cardKind: finish ? "finish" : "welcome", body: { type: "doc", content: [{ type: "paragraph", content: [] }] },
          action: { title: label, accessibleText: label, style: "primary", destination: finish ? { type: "finish" } : { type: "next" } },
        }));
      }
      savedDemo = draft;
      await browser("set", "viewport", String(width), width === 390 ? "844" : "800");
      outcome = "hold"; await fresh("demo"); release("ready");
      await browser("wait", "--text", "Screen 1 of 4");
      await navigate("Skip Screen");
      await browser("wait", "--text", "Screen 2 of 4");
      await browser("focus", "#outside");
      screens.splice(1, 1);
      await refresh("Review a stock transfer");
      await browser("wait", "--text", "That screen was removed.");
      await browser("screenshot", `${evidence}/removed-current-${width}.png`);
      expect(await evaluate("document.activeElement.id")).toBe("outside");
      expect(await evaluate("document.querySelector('.demo-preview-screen-heading h2')?.textContent ?? null")).toBe("Check stock");
      expect(await evaluate("document.querySelector('[aria-label=Previous]').disabled")).toBe(true);
      await navigate("Skip Screen"); await browser("wait", "--text", "Screen 2 of 3");
      await navigate("Skip Screen"); await browser("wait", "--text", "Screen 3 of 3");
      screens.splice(1, 1);
      await refresh("Verify a stock transfer");
      expect(await evaluate("document.querySelector('.demo-preview-screen-heading h2').textContent")).toBe("Ready to dispatch");
      await navigate("Previous");
      await browser("wait", "--text", "Screen 1 of 2");
      expect(await evaluate("document.querySelector('[aria-label=Previous]').disabled")).toBe(true);
    }
  } finally { savedDemo = undefined; }
}, 60000);

browserTest('held readers expose truthful status and static decorative layouts across themes and widths', async () => {
  for(const mode of ['document','demo']) {
    outcome='hold'; await fresh(mode);
    for(const [width,height] of [[1280,800],[768,1024],[1024,768],[390,844]]) {
      await browser('set','viewport',String(width),String(height));
      await browser('wait','--fn',"document.getAnimations().every(a=>a.playState!=='running') && (!document.querySelector('[role=dialog]') || document.querySelector('[role=dialog]').getBoundingClientRect().right<=innerWidth)");
      for(const theme of ['ossie-pop','citrus-field','atelier','confetti','quiet-current','midnight-signal']) {
        const state=await evaluate(`(()=>{document.documentElement.dataset.ossieTheme=${JSON.stringify(theme)};const p=document.querySelector('[data-loading-placeholder]'),blocks=[...p.querySelectorAll('.reading-loading-block')],r=p.getBoundingClientRect();return {hidden:p.getAttribute('aria-hidden'),controls:p.querySelectorAll('button,a,input,select,textarea,[tabindex],[role]').length,busy:p.parentElement.getAttribute('aria-busy'),overflow:document.documentElement.scrollWidth>innerWidth,right:r.right,width:innerWidth,motion:blocks.every(b=>getComputedStyle(b).animationName==='none'&&getComputedStyle(b).transitionProperty==='none'),stacked:(mode=>{const a=p.querySelector(mode==='document'?'.reading-loading-contents':'.reading-loading-demo-titles').getBoundingClientRect(),b=p.querySelector(mode==='document'?'.reading-loading-card':'.reading-loading-demo-actions').getBoundingClientRect();return b.top>=a.bottom})(${JSON.stringify(mode)}),background:getComputedStyle(blocks[0]).backgroundColor}})()`);
        expect(state.hidden).toBe('true');expect(state.controls).toBe(0);expect(state.busy).toBe('true');expect(state.overflow).toBe(false);expect(state.right).toBeLessThanOrEqual(state.width);expect(state.motion).toBe(true);expect(state.background).not.toBe('rgba(0, 0, 0, 0)');if(width===390)expect(state.stacked).toBe(true);
      }
    }
    expect(await evaluate("document.body.innerText.includes('Loading '+"+JSON.stringify(mode==='document'?'current publication appearance…':'saved Demo…')+")")).toBe(true);
    await browser('set','media','light','reduced-motion');
    expect(await evaluate("matchMedia('(prefers-reduced-motion: reduce)').matches && [...document.querySelectorAll('.reading-loading-block')].every(b=>getComputedStyle(b).animationName==='none')")).toBe(true);
    release('ready');await browser('wait','--fn',"!document.querySelector('[data-loading-placeholder]')");
    expect(await evaluate("document.querySelectorAll('[aria-busy=true]').length")).toBe(0);
  }
},90000);

browserTest('failed reads remove decoration, Retry restores it, success preserves focused Back', async () => {
  outcome='hold';await fresh('document');release('failure');await browser('wait','--text','Retry publication appearance');
  expect(await evaluate("!!document.querySelector('[data-loading-placeholder]')")).toBe(false);
  outcome='hold';await browser('snapshot','-i');await browser('find','role','button','click','--name','Retry publication appearance','--exact');await browser('wait','[data-loading-placeholder]');
  await browser('focus','.document-reader-frame-header button');release('ready');await browser('wait','--fn',"!document.querySelector('[data-loading-placeholder]')");
  expect(await evaluate("document.activeElement.getAttribute('aria-label')||document.activeElement.textContent")).toBe('Back to editor');
  outcome='hold';await fresh('demo');release('failure');await browser('wait','--text','Retry loading');expect(await evaluate("!!document.querySelector('[data-loading-placeholder]')")).toBe(false);
  outcome='hold';await browser('snapshot','-i');await browser('find','role','button','click','--name','Retry loading','--exact');await browser('wait','[data-loading-placeholder]');release('ready');await browser('wait','--text','Authorized saved Demo');expect(await evaluate("!!document.querySelector('[data-loading-placeholder]')")).toBe(false);
},60000);

browserTest('confirmed denial retires private view and decoration instead of offering read retry', async () => {
  for(const mode of ['document','demo']){outcome='hold';await fresh(mode);release('denied');await browser('wait','--text','Access retired');expect(await evaluate("document.querySelectorAll('[data-loading-placeholder], [role=dialog]').length")).toBe(0);expect(await evaluate("document.body.innerText.includes('Authorized private title')")).toBe(false);}
},45000);

// Readiness may orient a route whose entry control was removed, but must not
// take focus back from a persistent shell action chosen during the read.
browserTest('saved Demo readiness preserves native shell focus and still orients an untouched entry', async () => {
  for (const [width,height] of [[1280,800],[1024,768],[768,1024],[390,844]]) {
    await browser('set','viewport',String(width),String(height));
    for (const reduced of [false,true]) {
      await browser('set','media','light',reduced?'reduced-motion':'no-preference');
      outcome='hold'; await fresh('demo');
      expect(await evaluate("document.hasFocus() && document.activeElement===document.body")).toBe(true);
      await browser('press','Tab');
      expect(await evaluate("document.activeElement===document.getElementById('outside')")).toBe(true);
      release('ready'); await browser('wait','--text','Authorized saved Demo');
      const state=await evaluate(`new Promise(resolve=>{const chosen=document.getElementById('outside'),samples=[];const start=performance.now();function sample(){const target=document.activeElement,r=target.getBoundingClientRect();samples.push({name:target.textContent,tag:target.tagName,same:target===chosen,connected:chosen.isConnected,focused:document.hasFocus(),visible:r.top>=0&&r.bottom<=innerHeight&&r.left>=0&&r.right<=innerWidth});if(performance.now()-start<600)requestAnimationFrame(sample);else resolve(samples);}requestAnimationFrame(sample);})`);
      expect(state.length).toBeGreaterThan(1);
      expect([...new Set(state.map((s:{name:string})=>s.name))]).toEqual(['Search this project']);
      expect(state.every((s:{same:boolean;connected:boolean;focused:boolean;visible:boolean})=>s.same&&s.connected&&s.focused&&s.visible)).toBe(true);
    }
  }
  outcome='hold'; await fresh('demo'); release('ready');
  await browser('wait','--fn',"document.activeElement===document.querySelector('h1')");
  expect(await evaluate("document.activeElement.textContent")).toBe('Authorized saved Demo');
},60000);
