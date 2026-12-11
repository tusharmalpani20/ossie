import { afterAll, beforeAll, expect, test } from "bun:test";
import { mkdtemp, rm, symlink } from "node:fs/promises";
import { resolve } from "node:path";
import { build } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";
import { buildBlankDraft, canonicalDocumentExportProposal } from "@ossie/shared";
import { runFreshSourceProcess } from "./fresh-source-process";
import { buildDocumentPdf } from "./document-pdf-export";

// Real controllers/components/CSS with modeled export bytes and validation errors.
// Geometry/focus proof; real artifact/authentication acceptance is separate.
const enabled = Bun.env.OSSIE_BROWSER_ACCEPTANCE === "1", native = enabled ? test : test.skip;
const session = `ossie-dialog-actions-${crypto.randomUUID().slice(0, 8)}`;
const contentId = "01M42KX1W0NAFZ9ESV645KZS2X", projectId = "01M42KX1QWGDZ4426A3XNFS4BW";
const review = { content: { id: contentId, projectId, title: "Layout fixture" }, draft: { source: { kind: "draft" as const, generation: 1, revision: 1, draftDigest: "a".repeat(64) }, title: "Layout fixture", savedAt: "2026-10-30T00:00:00.000Z" }, publication: null, publicationTheme: "ossie-pop", publicationFontPair: "ossie-pop", canExportDraft: true };
let root: string, server: ReturnType<typeof Bun.serve>, started = false, hold = false, prepareFailure = false, release: (() => void) | null = null;
let previewBytes: Uint8Array<ArrayBuffer> | undefined;
let previewPreparations = 0;
async function browser(...args: string[]) {
  started = true;
  const r = await runFreshSourceProcess({ command: ["agent-browser", "--session", session, ...args], cwd: resolve("."), env: { PATH: Bun.env.PATH ?? "" }, deadlineMs: 30_000, maxBytes: 1024 * 1024 });
  if (r.exit) throw Error(`Dialog actions ${args[0] === "eval" ? "eval" : args.join(" ")}: ${r.stderr || r.stdout}`); return r.stdout;
}
async function evaluate(code: string) { return JSON.parse(await browser("eval", "-b", Buffer.from(code).toString("base64"))); }
async function click(name: string) { await browser("snapshot", "-i"); await browser("find", "role", "button", "click", "--name", name, "--exact"); }
async function waitForPdfDownload() {
  await browser("wait", 'button[aria-label="Download PDF"]:enabled:not([aria-disabled="true"])');
}
async function fresh(mode = "export") { await browser("open", `${server.url.href}?mode=${mode}`); await browser("wait", "--text", "Dialog action fixture"); }
async function visible(selector: string) {
  const geometry = await evaluate(`(()=>{const e=document.querySelector(${JSON.stringify(selector)}),r=e.getBoundingClientRect();return {top:r.top,bottom:r.bottom,left:r.left,right:r.right,width:innerWidth,height:innerHeight}})()`);
  expect(geometry.top).toBeGreaterThanOrEqual(0); expect(geometry.bottom).toBeLessThanOrEqual(geometry.height);
  expect(geometry.left).toBeGreaterThanOrEqual(0); expect(geometry.right).toBeLessThanOrEqual(geometry.width);
}
async function hash(input: string | Uint8Array) { return [...new Uint8Array(await crypto.subtle.digest("SHA-256", typeof input === "string" ? new TextEncoder().encode(input) : input as BufferSource))].map(b => b.toString(16).padStart(2, "0")).join(""); }
beforeAll(async () => {
  if (!enabled) return;
  root = await mkdtemp("/tmp/ossie-dialog-actions-"); await symlink(resolve("apps/portal/node_modules"), `${root}/node_modules`);
  await Bun.write(`${root}/fixture.tsx`, `
import React,{useState} from 'react';import {createRoot} from 'react-dom/client';
import {buildBlankDraft,createId,demoPublicationReadiness} from '@ossie/shared';
import {Dialog,DialogContent,DialogTitle,DialogDescription} from '@ossie/ui/components/dialog';import {Button} from '@ossie/ui/components/button';
import {DocumentExportPanel} from '${resolve("apps/portal/src/DocumentExportPanel.tsx")}';
import {DocumentPublicationDialog} from '${resolve("apps/portal/src/DocumentPublicationDialog.tsx")}';
import {DemoPublicationDialog} from '${resolve("apps/portal/src/DemoPublicationDialog.tsx")}';
import {DocumentRestoreDialog} from '${resolve("apps/portal/src/DocumentRestoreDialog.tsx")}';
import {DemoRestoreDialog} from '${resolve("apps/portal/src/DemoRestoreDialog.tsx")}';
import {CreateProject} from '${resolve("apps/portal/src/Projects.tsx")}';
import {DraftEditorInspector} from '${resolve("apps/portal/src/DraftEditorInspector.tsx")}';
import {DraftMetadataEditor} from '${resolve("apps/portal/src/DraftMetadataEditor.tsx")}';
import {useDraftMetadata} from '${resolve("apps/portal/src/useDraftMetadata.ts")}';
import '${resolve("packages/ui/src/styles/globals.css")}';import '${resolve("apps/portal/src/entry.css")}';import '${resolve("apps/portal/src/projects.css")}';import '${resolve("apps/portal/src/document-share.css")}';
const mode=new URL(location.href).searchParams.get('mode'),doc=buildBlankDraft('document','Current Document','').canonical,demo=buildBlankDraft('demo','Current Demo','').canonical;
const source={generation:1,revision:1,draftDigest:'${"a".repeat(64)}'},noop=()=>{};
const pubReview={content:{id:'${contentId}',projectId:'${projectId}',kind:'demo',title:demo.title,generation:1,revision:1},draft:demo,source,readiness:demoPublicationReadiness(demo),canPublish:true,publications:[],latestPublication:{id:'latest'},changedSincePublication:true};
function Metadata(){const metadata=useDraftMetadata({getMetadata:()=>({contentId:'doc',generation:1,roomIdentity:1,value:{locale:'en',tags:[]},identity:{locale:{client:1,clock:1},tagsField:{client:1,clock:2},tagsContainer:{client:1,clock:2},runs:[]}}),editMetadata:()=>false});return <><header style={{position:'fixed',top:0,left:0,right:0,height:64,zIndex:20,background:'var(--surface)'}}>Fixed fixture header</header><div style={{height:220}}/><DraftEditorInspector title="Metadata validation" open suspended={false} onOpenChange={()=>{}} trigger={{current:null}}><DraftMetadataEditor compact={mode?.startsWith("metadata-compact")} saved={metadata.proposal?.review??{contentId:'doc',generation:1,roomIdentity:1,value:{locale:'en',tags:[]},identity:{locale:{client:1,clock:1},tagsField:{client:1,clock:2},tagsContainer:{client:1,clock:2},runs:[]}}} metadata={metadata} disabled={false}/></DraftEditorInspector></>}
function App(){const [host,setHost]=useState(null),[active,setActive]=useState(true),[open,setOpen]=useState(true);window.fixtureActive=setActive;window.fixtureOpen=setOpen;const requested=structuredClone(mode==='demo-restore'?demo:doc);requested.title='Historical target '.repeat(10);const restore={phase:'ready',review:{content:{id:'content',projectId:'project',title:requested.title,generation:1,revision:1},current:mode==='demo-restore'?demo:doc,requested,event:{id:'event',actor:{name:'Synthetic author'},createdAt:'2026-10-30T00:00:00Z'},media:{required:0,available:0,missing:[]}},outcome:null,error:'',checking:false,historyId:'event'};
return <main><h1>Dialog action fixture</h1>{mode==='export'?<Dialog open={open}><DialogContent className="document-share-dialog document-share-compact"><div className="document-share-body"><DialogTitle>Export fixture</DialogTitle><DialogDescription>Full settings remain reachable</DialogDescription><DocumentExportPanel contentId="${contentId}" projectId="${projectId}" publications={[]} active={active} busy={false} actionContainer={host} onAccessLost={noop}/></div><footer className="document-share-footer"><div className="document-export-footer" ref={setHost}/><Button id="done" onClick={()=>setOpen(false)}>Done</Button></footer></DialogContent></Dialog>
:mode==='document-publication'?<DocumentPublicationDialog open view={{phase:'review',review:{content:{id:'${contentId}',projectId:'${projectId}',kind:'document',title:doc.title,generation:1,revision:1},draft:doc,source,readiness:{ready:false,issues:[{code:'content-required',location:{field:'title'}}],counts:{sectionCount:1,blockCount:0,stepCount:0,mediaCount:0}},canPublish:true,latestPublication:{id:'latest'},publications:[],changedSincePublication:true},operation:null,stale:false,publishDenied:false,accessDenied:false,error:''}} preparing={false} online onClose={noop} onReview={noop} onPublish={noop} onCheck={noop} onFix={noop} onPreview={noop} onRead={noop} onShare={noop} finalFocus={()=>null}/>
:mode==='publication'?<DemoPublicationDialog open view={{phase:'review',review:pubReview,operation:null,stale:false,publishDenied:false,accessDenied:false,error:''}} preparing={false} online onClose={noop} onReview={noop} onPublish={noop} onCheck={noop} onFix={noop} onPreview={noop} onRead={noop} onShare={noop} finalFocus={()=>null}/>
:mode==='restore'||mode==='demo-restore'?React.createElement(mode==='restore'?DocumentRestoreDialog:DemoRestoreDialog,{view:restore,onClose:noop,onReview:noop,onSubmit:noop,onCheck:noop,onEditor:noop,onEvent:noop,onLibrary:noop,finalFocus:()=>null})
:mode==='project'?<CreateProject open organization={{id:'org',name:'Fixture',slug:'fixture',role:'admin',internalTheme:'ossie-pop',publicationTheme:'ossie-pop'}} onClose={noop} onCreated={noop} onAccessLost={noop}/>:<Metadata/>}</main>}
createRoot(document.getElementById('root')).render(<App/>);
`);
  await Bun.write(`${root}/index.html`, '<html><body><div id="root"></div><script type="module" src="/fixture.tsx"></script></body></html>');
  await build({ configFile: false, root, logLevel: "warn", plugins: [react(), tailwindcss()], resolve: { alias: { react: resolve("apps/portal/node_modules/react"), "react-dom": resolve("apps/portal/node_modules/react-dom"), tailwindcss: resolve("apps/portal/node_modules/tailwindcss") } }, build: { outDir: `${root}/dist` } });
  server = Bun.serve({ hostname: "127.0.0.1", port: 0, idleTimeout: 60, async fetch(req) {
    const path = new URL(req.url).pathname;
    if (path.endsWith("/exports/review")) return Response.json(review);
    if (path.includes("/exports/") && req.method === "POST") {
      const proposal = await req.json(); if(prepareFailure)return Response.json({error:"Synthetic preparation failed. Refresh source review."},{status:422}); if (hold) await new Promise<void>(r => release = r);
      const bytes = previewBytes && proposal.format === "pdf" ? previewBytes
        : new Uint8Array(proposal.format === "pdf" ? [0x25, 0x50, 0x44, 0x46, 0x2d, 1] : [0x50, 0x4b, 3, 4, 1]);
      if (bytes === previewBytes) previewPreparations++;
      return new Response(bytes, { headers: { "Content-Type": proposal.format === "pdf" ? "application/pdf" : "application/zip", "Content-Length": String(bytes.length), "X-Ossie-Export-Request": path.split("/").at(-1)!, "X-Ossie-Export-Proposal": await hash(canonicalDocumentExportProposal(proposal)), "X-Ossie-Export-Sha256": await hash(bytes), "X-Ossie-Export-Filename": `layout-unpublished-draft-${proposal.format}.${proposal.format === "pdf" ? "pdf" : "zip"}` } });
    }
    if (path.endsWith("/projects") && req.method === "POST") return Response.json({ error: "Check the highlighted field.", fields: { description: "Description is too long for this Project." } }, { status: 422 });
    const file = Bun.file(`${root}/dist${path === "/" ? "/index.html" : path}`); return await file.exists() ? new Response(file) : new Response("Not found", { status: 404 });
  } });
}, 60000);
afterAll(async () => { if (!enabled) return; release?.(); try { if (started) await browser("close"); } finally { server?.stop(true); if (root) await rm(root, { recursive: true, force: true }); } });

native("ready status and Download share the footer without moving existing focus; settings survive", async () => {
  for (const [width,height] of [[1280,800],[768,1024],[1024,768],[640,400],[384,512]]) {
    await fresh(); await browser("set","viewport",String(width),String(height));
    await waitForPdfDownload();
    await browser('scrollintoview','.document-export-settings > summary');
    await browser('focus','.document-export-settings > summary'); await browser('press','Enter');
    const checked=await evaluate("Array.from(document.querySelectorAll('[role=checkbox]')).find(e=>e.closest('label')?.textContent.includes('Annotation captions')).getAttribute('aria-checked')");
    if(checked==='true'){const snapshot=await browser('snapshot','-i'),ref=snapshot.split('\n').find(l=>l.includes('checkbox "Annotation captions"'))?.match(/ref=(\w+)/)?.[1];expect(ref).toBeDefined();await browser('focus','@'+ref);await browser('press','Space');}
    await browser('wait','--fn',"Array.from(document.querySelectorAll('[role=checkbox]')).find(e=>e.closest('label')?.textContent.includes('Annotation captions')).getAttribute('aria-checked')==='false'");
    // Changing captions refreshes the source review before Download is actionable.
    await waitForPdfDownload();
    hold=true; await click("Download PDF"); await browser("wait","--text","Preparing your PDF…");
    await visible('.document-export-action-summary'); await visible('.document-export-action-summary button');
    await browser("focus","#done"); for(let i=0;i<50&&!release;i++)await Bun.sleep(20); expect(release).not.toBeNull(); release?.(); hold=false; release=null;
    await browser("wait","--text","Your PDF file is ready");
    await waitForPdfDownload();
    await visible('.document-export-action-summary'); await visible('.document-export-action-summary button');
    expect(await evaluate("document.activeElement.id")).toBe("done");
    await browser("focus",".document-export-action-summary button");await browser("press","Tab");expect(await evaluate("document.activeElement.id")).toBe("done");
    expect(await evaluate("document.querySelectorAll('.document-export-panel fieldset').length")).toBeGreaterThan(1);
    expect(await evaluate("Array.from(document.querySelectorAll('[role=checkbox]')).find(e=>e.closest('label')?.textContent.includes('Annotation captions')).getAttribute('aria-checked')")).toBe("false");
    expect(await evaluate("document.documentElement.scrollWidth<=innerWidth")).toBe(true);
  }
}, 90000);

native("PDF preview renders authorized bytes and downloads the same file without re-rendering", async () => {
  const draft = buildBlankDraft("document", "Preview fixture", "").canonical;
  if (draft.kind !== "document") throw new Error("Expected a Document draft");
  const print = await buildDocumentPdf({
    draft, source: review.draft.source,
    sourceLabel: "Unpublished saved Draft", theme: "ossie-pop", fontPair: "ossie-pop", assets: [],
    options: { includeContents: false, includeSourceLinks: false, includeCaptions: true, themeColors: true },
  }, { pageSize: "a4", orientation: "portrait", includeCover: false, printBackground: true, imageQuality: "original" });
  previewBytes = print.bytes;
  previewPreparations = 0;
  try {
    await fresh();
    await browser("wait", 'button[aria-label="Preview PDF"]:enabled');
    await evaluate(`(() => {
      document.addEventListener("click", event => {
        const link = event.target.closest("a[download]");
        if (!link) return;
        event.preventDefault();
        window.previewDownload = "";
        void fetch(link.href).then(response => response.arrayBuffer()).then(bytes =>
          crypto.subtle.digest("SHA-256", bytes)).then(digest => {
            window.previewDownload = Array.from(new Uint8Array(digest), value => value.toString(16).padStart(2, "0")).join("");
          });
      });
      return true;
    })()`);
    await click("Preview PDF");
    await browser("wait", '.document-pdf-preview-dialog canvas:not([hidden])');
    expect(await evaluate("typeof window.previewDownload")).toBe("undefined");
    await click("Download PDF");
    await browser("wait", "--fn", "Boolean(window.previewDownload)");
    expect(await evaluate("window.previewDownload")).toBe(await hash(print.bytes));
    expect(previewPreparations).toBe(1);
    await browser("press", "Escape");
    expect(await evaluate("document.activeElement.ariaLabel")).toBe("Preview PDF");
  } finally {
    previewBytes = undefined;
  }
}, 60000);

native("short-height review and both Restore footers retain all reachable actions", async () => {
  for (const mode of ["publication","document-publication","restore","demo-restore"]) {
    await fresh(mode); await browser("set","viewport","640","400"); await browser("wait","[role=dialog]");
    const selector=mode.includes('publication')?'.document-publication-actions':'.document-restore-actions';
    await visible(selector);
    expect(await evaluate(`Array.from(document.querySelectorAll('${selector} button')).every(b=>b.getBoundingClientRect().height>=44)`)).toBe(true);
    const buttons=await evaluate(`document.querySelectorAll('${selector} button').length`);
    for(let i=0;i<buttons;i++) { await evaluate(`document.querySelectorAll('${selector} button')[${i}].focus()`); expect(await evaluate("!!document.activeElement.closest('[role=dialog]')")).toBe(true); }
  }
}, 60000);

native("invalid Project and metadata fields keep label/control/error together and preserve focus", async () => {
  for(const mode of ["project","metadata","metadata-desktop","metadata-compact","metadata-compact-desktop"]) {
    await browser("set","viewport",mode.endsWith("-desktop")?"1280":"640","400"); await fresh(mode);
    if (mode === "project") {
      await click("Create Project");
      await browser("wait", "--fn", "document.activeElement?.matches('[aria-invalid=true]')");
    } else {
      await browser("find", "label", "Language", "fill", "not a valid language");
      // The validation message and keyboard focus should update together.
      await evaluate(`(() => {
        const field = document.querySelector('input[id$="-locale"]');
        const observer = new MutationObserver(() => {
          if (field.getAttribute('aria-invalid') !== 'true') return;
          window.metadataFocusedOnValidation = document.activeElement === field;
          observer.disconnect();
        });
        observer.observe(field, { attributes: true, attributeFilter: ['aria-invalid'] });
        return true;
      })()`);
      await click(mode.startsWith("metadata-compact") ? "Save details" : "Apply metadata");
      await browser("wait", "--fn", "typeof window.metadataFocusedOnValidation === 'boolean'");
      expect(await evaluate("window.metadataFocusedOnValidation")).toBe(true);
    }
    const context=await evaluate("(()=>{const e=document.activeElement,f=e.closest('.ossie-field'),l=f.querySelector('label').getBoundingClientRect(),r=f.querySelector('.field-error').getBoundingClientRect(),d=e.closest('[role=dialog]')?.getBoundingClientRect();let top=d?.top??64,bottom=d?.bottom??innerHeight;for(let a=e.parentElement;a;a=a.parentElement){if(/auto|scroll|hidden/.test(getComputedStyle(a).overflowY)){let r=a.getBoundingClientRect();top=Math.max(top,r.top);bottom=Math.min(bottom,r.bottom)}}return {invalid:e.getAttribute('aria-invalid'),label:l.top,error:r.bottom,dialogTop:top,dialogBottom:bottom,described:e.getAttribute('aria-describedby')}})()");
    expect(context.invalid).toBe("true"); expect(context.label).toBeGreaterThanOrEqual(context.dialogTop);expect(context.error).toBeLessThanOrEqual(context.dialogBottom);expect(context.described).toContain("error");
  }
}, 60000);


native("deactivation and close cancel pending ownership; late replies cannot revive prepared artifacts", async () => {
  for(const action of ['fixtureActive','fixtureOpen']) {
    await fresh();await browser('wait','--fn',"Array.from(document.querySelectorAll('button')).some(b=>(b.ariaLabel||b.textContent.trim())==='Download PDF'&&!b.disabled)");
    hold=true;await click('Download PDF');for(let i=0;i<50&&!release;i++)await Bun.sleep(20);expect(release).not.toBeNull();
    await evaluate(action+'(false)');release?.();release=null;hold=false;
    expect(await evaluate("!!document.querySelector('.document-export-action-summary')")).toBe(false);
    await evaluate(action+'(true)');await browser('wait','--fn',"!!document.querySelector('button[aria-label=\"Download PDF\"]')");
    expect(await evaluate("!!document.querySelector('.document-export-action-summary')")).toBe(false);
  }
},60000);

native("stale and failed preparation keep explanation and recovery in the footer", async () => {
  await fresh();await browser('set','viewport','640','400');await browser('wait','--fn',"Array.from(document.querySelectorAll('button')).some(b=>(b.ariaLabel||b.textContent.trim())==='Download PDF'&&!b.disabled)");
  review.draft.source.revision++;
  await evaluate("window.dispatchEvent(new Event('focus'))");await browser('wait','--text','The draft changed.');
  expect(await evaluate("!!document.querySelector('.document-export-footer .document-export-stale')")).toBe(true);
  const staleButton=await evaluate("Array.from(document.querySelectorAll('.document-export-footer button')).findIndex(b=>(b.ariaLabel||b.textContent.trim())==='Use latest saved draft')");expect(staleButton).toBeGreaterThanOrEqual(0);
  await click('Use latest saved draft');await browser('wait','--fn',"Array.from(document.querySelectorAll('button')).some(b=>(b.ariaLabel||b.textContent.trim())==='Download PDF'&&!b.disabled)");
  prepareFailure=true;await click('Download PDF');await browser('wait','--text','Synthetic preparation failed.');
  expect(await evaluate("!!document.querySelector('.document-export-footer [role=alert]')")).toBe(true);
  await browser('focus','.document-export-footer .document-export-error button');await visible('.document-export-footer .document-export-error button');
  prepareFailure=false;await browser('press','Enter');await browser('wait','--fn',"Array.from(document.querySelectorAll('button')).some(b=>(b.ariaLabel||b.textContent.trim())==='Download PDF'&&!b.disabled)");
},60000);
