import { afterAll, beforeAll, expect, test } from "bun:test";
import { mkdtemp, rm, symlink } from "node:fs/promises";
import { resolve } from "node:path";
import { build } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";
import { runFreshSourceProcess } from "./fresh-source-process";

// Real collection components with modeled transport. Actual portal/auth checks
// are separate; no invitation credential or media mutation is created here.
const enabled = Bun.env.OSSIE_BROWSER_ACCEPTANCE === "1", native = enabled ? test : test.skip;
const session = `ossie-collection-read-${crypto.randomUUID().slice(0, 8)}`;
const id = "01M42KX1W0NAFZ9ESV645KZS2X", projectId = "01M42KX1QWGDZ4426A3XNFS4BW";
const project = { id: projectId, organizationId: "org", name: "Fixture Project", slug: "fixture", description: "", role: "owner", revision: 1, owner: { id: "actor", name: "Fixture Owner" }, memberCount: 1, updatedAt: "2026-10-30T00:00:00.000Z" };
const media = { items: [{ id, projectId, title: "Fixture image", filename: "fixture.png", altText: "Synthetic image", mimeType: "image/png", width: 1, height: 1, byteSize: 70, sourceType: "upload", creator: { id: "actor", name: "Author" }, createdAt: "2026-10-30T00:00:00.000Z", revision: 1, usageCount: 0 }], total: 1, totalAll: 1, page: 1, pageSize: 25, maxFileBytes: 26214400 };
const analyticsRequests: URLSearchParams[] = [];
const contentReview = (kind: string) => ({ content: {id,organizationId:id,projectId,kind,title:kind === "document" ? "Fixture Document" : "Fixture Demo",generation:1,revision:1,lifecycleRevision:1,deletedAt:null,recoveryDeadline:null},asOf:"2026-11-02T00:00:00.000Z",canRestore:false,dependencies:{links:0,activeLinks:0,expiredLinks:0,revokedLinks:0,publications:0,historyVersions:1,referencedMedia:0} });
let root: string, server: ReturnType<typeof Bun.serve>, started = false, outcome = "success", release: (() => void) | null = null, memberWrites = 0, settingsWrites = 0, contentWrites = 0;
async function browser(...args: string[]) {
  started = true;
  const r = await runFreshSourceProcess({ command: ["agent-browser", "--session", session, ...args], cwd: resolve("."), env: { PATH: Bun.env.PATH ?? "" }, deadlineMs: 30_000, maxBytes: 1024 * 1024 });
  if (r.exit) throw Error(r.stderr || r.stdout); return r.stdout;
}
function releaseHeldRead() { release?.(); release = null; }
async function evaluate(code: string) { return JSON.parse(await browser("eval", "-b", Buffer.from(code).toString("base64"))); }
async function click(name: string) { await browser("snapshot", "-i"); await browser("find", "role", "button", "click", "--name", name, "--exact"); }
async function fresh(mode: string) { await browser("open", `${server.url.href}?mode=${mode}&tab=invitations`); await browser("wait", "--text", "Collection read fixture"); }
const cases = [
  { mode: "invitations", message: "Couldn't load invitations. Try again.", retry: "Retry loading invitations" },
  { mode: "picker", message: "Couldn't load Project media. Try again.", retry: "Retry loading media" },
  { mode: "media", message: "We couldn't show your media", retry: "Retry loading" },
  { mode: "history", message: "Couldn't load Demo history. Try again.", retry: "Retry history" },
];
beforeAll(async () => {
  if (!enabled) return;
  root = await mkdtemp("/tmp/ossie-collection-read-"); await symlink(resolve("apps/portal/node_modules"), `${root}/node_modules`);
  await Bun.write(`${root}/fixture.tsx`, `
import React from 'react';import {createRoot} from 'react-dom/client';import {ApiError} from '${resolve("apps/portal/src/api.ts")}';
import {ProjectsLibrary} from '${resolve("apps/portal/src/Projects.tsx")}';
import {ContentLibrary} from '${resolve("apps/portal/src/ContentLibrary.tsx")}';
import {ContentLifecycleDialog} from '${resolve("apps/portal/src/ContentLifecycleDialog.tsx")}';
import {initialContentLifecycleView} from '${resolve("apps/portal/src/content-lifecycle-controller.ts")}';
import {ProjectMembers} from '${resolve("apps/portal/src/ProjectMembers.tsx")}';
import {OrganizationMembers} from '${resolve("apps/portal/src/OrganizationMembers.tsx")}';
import {ProjectSettings} from '${resolve("apps/portal/src/ProjectSettings.tsx")}';
import {DemoScreenInsertDialog} from '${resolve("apps/portal/src/DemoScreenInsertDialog.tsx")}';
import {navigate,useBrowserLocation} from '${resolve("apps/portal/src/navigation.ts")}';
import {ProjectAnalyticsOverview} from '${resolve("apps/portal/src/ProjectAnalyticsOverview.tsx")}';
import {ProjectDocumentAnalytics} from '${resolve("apps/portal/src/ProjectDocumentAnalytics.tsx")}';
import {DemoAnalyticsSummary} from '${resolve("apps/portal/src/DemoAnalyticsSummary.tsx")}';
import {InvitationAdmin} from '${resolve("apps/portal/src/InvitationAdmin.tsx")}';import {ProjectMediaPicker} from '${resolve("apps/portal/src/ProjectMediaPicker.tsx")}';
import {MediaLibrary} from '${resolve("apps/portal/src/MediaLibrary.tsx")}';import {DemoHistory} from '${resolve("apps/portal/src/DemoHistory.tsx")}';
import '${resolve("apps/portal/src/demo-draft-editor.css")}';import '${resolve("apps/portal/src/screenshot-replacement.css")}';
import '${resolve("packages/ui/src/styles/globals.css")}';import '${resolve("apps/portal/src/workspace.css")}';import '${resolve("apps/portal/src/media.css")}';
const mode=new URL(location.href).searchParams.get('mode'),noop=()=>{};window.failures=[];
function LifecycleDialogFixture(){const params=new URL(location.href).searchParams,kind=params.get('kind')==='demo'?'demo':'document',phase=params.get('phase')||'review';const [open,setOpen]=React.useState(false),[confirmationTitle,setTitle]=React.useState(''),[confirms,setConfirms]=React.useState(0),launch=React.useRef(null);const base=${JSON.stringify(contentReview("document"))},review={...base,content:{...base.content,kind,title:kind==='document'?'Fixture Document':'Fixture Demo'}};return <><button ref={launch} id="lifecycle-fixture-launch" onClick={()=>setOpen(true)}>Review deletion</button><p data-confirm-count>{confirms}</p>{!open&&<p>Review closed</p>}<ContentLifecycleDialog open={open} kind={kind} action="delete" view={{...initialContentLifecycleView(),phase,review,reviewed:review,confirmationTitle,verified:phase==='review',reviewRequired:false}} online onTitle={setTitle} onReview={noop} onConfirm={()=>setConfirms(v=>v+1)} onCheck={noop} onClose={()=>setOpen(false)} finalFocus={()=>launch.current}/></>}
function ScreenSourceFixture(){const draft={schemaVersion:1,kind:'demo',title:'Fixture Demo',summary:'',cover:null,chapters:[{id:'${id}',title:'Fixture Chapter',screens:[]}]},placement={chapterId:'${id}',previousScreenId:null,nextScreenId:null};return <DemoScreenInsertDialog projectId="${projectId}" uploadScopeKey="fixture" draft={draft} placement={placement} state={{pending:false,unknown:false,error:'',conflict:false}} stale={false} onPrepare={async position=>({draft,placement:position,revision:1})} onCreate={async()=>{throw Error('This layout fixture never creates a Screen.')}} onCheck={noop} onReview={noop} onClose={noop} onFailure={async()=>false}/>;}
function SettingsFixture(){const route=useBrowserLocation();return new URLSearchParams(route.split('?')[1]).get('view')==='documents'?<p>Documents destination</p>:<div className="workspace-compact"><button id="settings-navigation" onClick={()=>navigate('/?mode=settings&view=documents')}>Open Documents</button><ProjectSettings project={${JSON.stringify(project)}} onProject={noop} onBack={noop} onAccessLost={noop} onTransferOwnership={noop} onLifecycle={noop} onLifecycleAccessLost={noop}/></div>}
createRoot(document.getElementById('root')).render(<main><h1>Collection read fixture</h1>{mode==='invitations'?<InvitationAdmin organizationId="org" organizationName="Fixture Organization" organizationRole="admin" actorUserId="actor" onSessionRefresh={noop} onAccessLost={noop}/>
:mode==='projects'?<ProjectsLibrary organization={{id:'org',name:'Fixture Organization',slug:'fixture',role:'admin'}} onOpen={noop} onAccessLost={noop}/>:mode.startsWith('picker')?<ProjectMediaPicker projectId="${projectId}" currentAssetId={null} selected={null} onChoose={noop} onFailure={async failure=>{window.failures.push(failure.status);if(mode==='picker-authority'&&failure.status===403)throw new ApiError('Authority verification is still unavailable.');return false}}/>
:mode==='documents'||mode==='demos'?<div className="workspace-compact"><ContentLibrary project={{...${JSON.stringify(project)},organizationId:'${id}',role:new URL(location.href).searchParams.get('role')==='member'?'member':'owner'}} actorUserId="${id}" kind={mode==='documents'?'document':'demo'} onProject={noop} onBack={noop} onAccessLost={noop}/></div>
:mode==='lifecycle-dialog'?<LifecycleDialogFixture/>
:mode==='document-analytics'?<ProjectDocumentAnalytics projectId="${projectId}" contentId="${id}" onBack={noop} onDocuments={noop} onProjectAnalytics={noop} onLink={noop} onQueryChange={noop} onAccessLost={noop}/>
:mode==='demo-analytics'?<DemoAnalyticsSummary projectId="${projectId}" contentId="${id}" onBack={noop} onDemo={noop} onProjectAnalytics={noop} onLink={noop} onQueryChange={noop} onAccessLost={noop}/>
:mode==='analytics'?<ProjectAnalyticsOverview projectId="${projectId}" onBack={noop} onContents={noop} onLink={noop} onQueryChange={noop} onAccessLost={noop}/>
:mode==='project-members'?<div className="workspace-compact"><ProjectMembers project={${JSON.stringify(project)}} onProject={noop} onBack={noop} onAccessLost={noop}/></div>
:mode==='organization-members'?<OrganizationMembers organization={{id:'org',name:'Fixture Organization',slug:'fixture',role:'admin'}} onSessionRefresh={noop} onAccessLost={noop} onOpenProject={noop} onInvitations={noop}/>
:mode==='screen-source'?<ScreenSourceFixture/>
:mode==='settings'?<SettingsFixture/>
:mode==='media'?<MediaLibrary project={${JSON.stringify(project)}} onProject={noop} onBack={noop} onAccessLost={noop}/>
:<DemoHistory contentId="${id}" projectId="${projectId}" actorUserId="actor" canRestore={false} onEditor={noop} onBack={noop} onAccessLost={noop} checkAuthority={async()=>{const r=await fetch('/api/projects/${projectId}');return r.ok}}/>}</main>);
`);
  await Bun.write(`${root}/index.html`, '<html><body><div id="root"></div><script type="module" src="/fixture.tsx"></script></body></html>');
  await build({ configFile: false, root, logLevel: "warn", plugins: [react(), tailwindcss()], resolve: { alias: { react: resolve("apps/portal/node_modules/react"), "react-dom": resolve("apps/portal/node_modules/react-dom"), tailwindcss: resolve("apps/portal/node_modules/tailwindcss") } }, build: { outDir: `${root}/dist` } });
  server = Bun.serve({ hostname: "127.0.0.1", port: 0, idleTimeout: 60, async fetch(req) {
    const path = new URL(req.url).pathname;
    if (req.method === "GET" && path === "/api/organizations/org/projects") return Response.json({ items: [], total: 0, totalAll: 0, page: 1, pageSize: 25 });
    if (path === "/api/session") return Response.json({ user: { id: "actor" }, organizations: outcome === "denied" ? [] : [{ id: "org", role: "admin" }] });
    if (path === `/api/projects/${projectId}`) return outcome === "denied" ? Response.json({ error: "Project access denied" }, { status: 403 }) : Response.json({ project });
    if (req.method === "GET" && path === `/api/contents/${id}/lifecycle`) return Response.json(contentReview(new URL(req.url).searchParams.get("kind") ?? "document"));
    if (req.method !== "GET" && path.startsWith(`/api/contents/${id}/`)) { contentWrites++; return Response.json({error:"Unexpected modeled Content write"},{status:503}); }
    if (req.method !== "GET" && [`/api/projects/${projectId}/settings`, `/api/projects/${projectId}/slug`].includes(path)) {
      settingsWrites++;
      return Response.json({ error: "Unexpected modeled settings write" }, { status: 503 });
    }
    if (req.method === "GET" && path === `/api/projects/${projectId}/lifecycle`) return Response.json({ project: {...project,deletedAt:null,recoveryDeadline:null},state:"active",canRestore:false,dependencies:{memberships:1,auditEvents:0,creationOperations:0,documents:0,demos:0,mediaAssets:0,captureSessions:0,draftHistory:0,publications:0,sharedLinks:0,analyticsEvents:0} });
    if (req.method === "GET" && path === `/api/contents/${id}/analytics`) {
      const p = new URL(req.url).searchParams; analyticsRequests.push(p);
      if (outcome === "hold") await new Promise<void>(r => release = r);
      if (outcome === "failure") return Response.json({ error: "Modeled analytics read failure" }, { status: 503 });
      const kind = new URL(req.headers.get("referer")!).searchParams.get("mode") === "demo-analytics" ? "demo" : "document";
      const query = { from: p.get("from")!, to: p.get("to")!, status: p.get("status")!, page: Number(p.get("page")) };
      const empty = outcome === "analytics-empty" || query.status !== "all", zero = empty || outcome === "analytics-zero";
      const values = { views: zero ? 0 : 8, started: zero ? 0 : 6, completed: zero ? 0 : 3, completionRate: zero ? null : .5 };
      const start = Date.parse(query.from + "T00:00:00.000Z"), days = (Date.parse(query.to + "T00:00:00.000Z") - start) / 86400000 + 1;
      const link = { id, projectId, contentId: id, publicationId: id, kind, name: "Public onboarding", slug: "onboarding", path: {organizationSlug:"fixture",projectSlug:"fixture",linkSlug:"onboarding"},createdAt:"2026-10-01T00:00:00.000Z",createdBy:{id,name:"Fixture Author"},expiresAt:null,revokedAt:null,revision:1 };
      return Response.json({ ...query, ...values, projectId, asOf: new Date().toISOString(), pageSize:25,totalLinks:empty?0:1,activeLinks:empty?0:1,...(kind === "demo" ? {kind,linkedContents:empty?0:1} : {linkedDocuments:empty?0:1}),previousViews:empty?0:2,dailyViews:Array.from({length:days},(_,i)=>({date:new Date(start+i*86400000).toISOString().slice(0,10),views:i===0?values.views:0})),links:empty?[]:[{link,...(kind === "demo" ? {contentTitle:"Onboarding guide"} : {documentTitle:"Onboarding guide"}),publishedAt:"2026-10-01T00:00:00.000Z",...values}],content:{id,projectId,kind,title:"Onboarding guide"} });
    }
    if (req.method === "GET" && path === `/api/projects/${projectId}/analytics`) {
      const p = new URL(req.url).searchParams; analyticsRequests.push(p);
      if (outcome === "hold") await new Promise<void>(r => release = r);
      if (outcome === "failure") return Response.json({ error: "Modeled analytics read failure" }, { status: 503 });
      if (outcome === "denied") return Response.json({ error: "Modeled analytics denial" }, { status: 403 });
      const query = { from: p.get("from")!, to: p.get("to")!, status: p.get("status")!, page: Number(p.get("page")), kind: p.get("kind")! };
      const empty = outcome === "analytics-empty" || query.status !== "all" || query.kind !== "all", zero = empty || outcome === "analytics-zero";
      const values = { views: zero ? 0 : 8, started: zero ? 0 : 6, completed: zero ? 0 : 3, completionRate: zero ? null : .5 };
      const start = Date.parse(query.from + "T00:00:00.000Z"), days = (Date.parse(query.to + "T00:00:00.000Z") - start) / 86400000 + 1;
      const link = { id, projectId, contentId: id, publicationId: id, kind: "document", name: "Public onboarding", slug: "onboarding", path: {organizationSlug:"fixture",projectSlug:"fixture",linkSlug:"onboarding"},createdAt:"2026-10-01T00:00:00.000Z",createdBy:{id,name:"Fixture Author"},expiresAt:null,revokedAt:null,revision:1 };
      return Response.json({ ...query, ...values, projectId, asOf: new Date().toISOString(), pageSize:25, totalLinks:empty?0:1,activeLinks:empty?0:1,linkedContents:empty?0:1,previousViews:empty?0:2,dailyViews:Array.from({length:days},(_,i)=>({date:new Date(start+i*86400000).toISOString().slice(0,10),views:i===0?values.views:0})),links:empty?[]:[{link,contentTitle:"Onboarding guide",publishedAt:"2026-10-01T00:00:00.000Z",...values}] });
    }
    if (path.includes("invitation-operations")) return Response.json({ invitation: null });
    if (req.method === "POST" && path === `/api/projects/${projectId}/members`) {
      memberWrites++;
      return Response.json({ error: "Unexpected modeled membership write" }, { status: 503 });
    }
    if (req.method === "GET" && path === `/api/projects/${projectId}/member-candidates`) {
      const filtered = !!new URL(req.url).searchParams.get("q"), empty = outcome === "no-candidates";
      return Response.json({ project, items: filtered || empty ? [] : [{ userId: "candidate", name: "Fixture Candidate", email: "candidate@example.test", organizationRole: "member" }], total: filtered || empty ? 0 : 1, totalAll: empty ? 0 : 1, page: 1, pageSize: 25 });
    }
    if (req.method === "GET" && path === `/api/projects/${projectId}/members`) {
      if (outcome === "hold") await new Promise<void>(r => release = r);
      const filtered = outcome === "empty" || !!new URL(req.url).searchParams.get("q");
      return Response.json({ project, items: filtered ? [] : [{ userId: "actor", name: "Fixture Owner", email: "owner@example.test", role: "owner", joinedAt: "2026-10-30T00:00:00.000Z" }], total: filtered ? 0 : 1, totalAll: 1, page: 1, pageSize: 25 });
    }
    if (req.method === "GET" && path === "/api/organizations/org/members") {
      if (outcome === "hold") await new Promise<void>(r => release = r);
      const filtered = outcome === "empty" || !!new URL(req.url).searchParams.get("q");
      return Response.json({ organization: {id:"org",name:"Fixture Organization"}, actorUserId:"actor",items:filtered?[]:[{userId:"actor",name:"Fixture Organization Member",email:"member@example.test",role:"admin",status:"active",joinedAt:"2026-10-30T00:00:00.000Z",ownedProjectCount:0}],total:filtered?0:1,totalAll:1,adminCount:1,page:1,pageSize:25 });
    }
    if (req.method === "GET" && path.endsWith("/contents")) {
      if (outcome === "hold") await new Promise<void>(r => release = r);
      const kind = new URL(req.url).searchParams.get("kind"), populated = outcome === "content-populated";
      return Response.json({ items: populated ? [{id,organizationId:id,projectId,kind,title:kind === "document" ? "Fixture Document" : "Fixture Demo",summary:"",status:"draft",revision:1,generation:1,createdAt:"2026-10-30T00:00:00.000Z",updatedAt:"2026-10-30T00:00:00.000Z",createdBy:{id:"actor",name:"Author"},updatedBy:{id:"actor",name:"Author"},stepCount:3,screenCount:3}] : [], total: populated?1:0, totalAll:populated?1:0,page:1,pageSize:25 });
    }
    if (req.method === "GET" && path.endsWith("/deleted-contents")) {
      const p = new URL(req.url).searchParams;
      return Response.json({ organizationId: id, projectId, asOf: "2026-11-02T00:00:00.000Z", query: {kind:p.get("kind"),q:p.get("q"),sort:p.get("sort"),page:Number(p.get("page")),pageSize:Number(p.get("pageSize"))}, page:1,total:0,totalAll:0,items:[] });
    }
    if (req.method === "POST" && path.endsWith("/invitations")) return Response.json({ error: "Modeled creation response loss" }, { status: 503 });
    if (req.method === "GET" && new URL(req.headers.get("referer") ?? server.url.href).searchParams.get("mode") === "screen-source" && (path.endsWith("/thumbnail") || path.endsWith("/original"))) return new Response(Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aT1sAAAAASUVORK5CYII=", "base64"), { headers: { "Content-Type": "image/png" } });
    if (req.method === "GET" && (path.endsWith("/invitations") || path.endsWith("/media") || path.endsWith("/history"))) {
      if (outcome === "hold") await new Promise<void>(r => release = r);
      if (outcome === "failure") return Response.json({ error: "The server response could not be confirmed." }, { status: 503 });
      if (outcome === "malformed") return new Response("{", { headers: { "Content-Type": "application/json" } });
      if (outcome === "denied") return Response.json({ error: "Specific collection access denied" }, { status: 403 });
      if (outcome === "invalid") return Response.json({ error: "Specific collection filter is invalid" }, { status: 422 });
      if (path.endsWith("/media") && new URL(req.headers.get("referer") ?? server.url.href).searchParams.get("mode") === "screen-source") return Response.json({ ...media, items: Array.from({length:15},(_,index)=>({...media.items[0],id:id.slice(0,-2)+String(index).padStart(2,"0"),title:`Fixture image ${index+1}`,width:1280,height:800})), total:15,totalAll:15 });
      if (path.endsWith("/media")) return Response.json(outcome === "empty" ? { ...media, items: [], total: 0, totalAll: 0 } : media);
      if (path.endsWith("/invitations")) return Response.json({ invitations: outcome === "empty" ? [] : [{ id, role: "member", status: "ready", createdAt: "2026-10-30T00:00:00.000Z", expiresAt: "2026-11-06T00:00:00.000Z", creator: { id: "actor", name: "Author", email: "author@example.test" } }], total: outcome === "empty" ? 0 : 1, totalAll: outcome === "empty" ? 0 : 1, page: 1, pageSize: 25 });
      return Response.json({ content: { id, projectId, kind: "demo", title: "Fixture Demo", generation: 1, revision: 1 }, items: [{ id: "event", label: "Demo created", summary: "Created a blank Demo.", actor: { id: "actor", name: "Author" }, createdAt: "2026-10-30T00:00:00.000Z", revision: 1, generation: 1 }], total: 1, totalAll: 1, page: 1, pageSize: 25 });
    }
    const file = Bun.file(`${root}/dist${path === "/" ? "/index.html" : path}`); return await file.exists() ? new Response(file) : new Response("Not found", { status: 404 });
  } });
}, 60000);
afterAll(async () => { if (!enabled) return; release?.(); try { if (started) await browser("close"); } finally { server?.stop(true); if (root) await rm(root, { recursive: true, force: true }); } });

// Screen galleries must retain a viewport inside the insertion dialog's intrinsic grid body.
native("Add Screen Library keeps visible selectable images at desktop and narrow widths", async () => {
  outcome = "success";
  for (const width of [1350, 390]) {
    await browser("set", "viewport", String(width), "844");
    await fresh("screen-source");
    await browser("wait", "--fn", "document.querySelector('.replacement-picker-gallery [role=list]')?.getBoundingClientRect().height>=160");
    await browser("wait", "--fn", "[...document.querySelectorAll('.replacement-media-row img')].some(image=>image.complete&&image.naturalWidth>0)");
    expect(await evaluate("document.documentElement.scrollWidth<=innerWidth")).toBe(true);
    if (width < 640) expect(await evaluate("(()=>{const sheet=document.querySelector('.demo-screen-insert-dialog').getBoundingClientRect(),backdrop=document.querySelector('[data-slot=dialog-overlay][data-open]').getBoundingClientRect();return Math.abs(sheet.left)<1&&Math.abs(sheet.right-innerWidth)<1&&Math.abs(backdrop.right-innerWidth)<1})()")).toBe(true);
    expect(await evaluate("document.querySelectorAll('.replacement-media-row').length")).toBeGreaterThan(0);
    expect(await evaluate("(()=>{const image=document.querySelector('.replacement-media-row img').getBoundingClientRect(),footer=document.querySelector('.demo-screen-insert-dialog .demo-dialog-actions').getBoundingClientRect();return image.height>0&&image.top<footer.top})()")).toBe(true);
    expect(await evaluate("!!document.querySelector('.project-image-source-heading button')&&!document.querySelector('.project-image-source-heading button').disabled")).toBe(true);
    expect(await evaluate("(()=>{const footer=document.querySelector('.demo-screen-insert-dialog .demo-dialog-actions'),buttons=[...footer.querySelectorAll('button')].map(button=>button.getBoundingClientRect());return buttons.length===2&&Math.abs(buttons[0].top-buttons[1].top)<8&&footer.getBoundingClientRect().bottom<=innerHeight})()")).toBe(true);
    await browser("snapshot", "-i"); await browser("click", ".replacement-picker-gallery [data-index=\"0\"] .replacement-media-row");
    expect(await evaluate("document.querySelector('.replacement-media-row').getAttribute('aria-pressed')")).toBe("true");
    await click("Review selected image");
    await browser("wait", "#demo-new-title");
    expect(await evaluate("document.querySelector('#demo-new-title').value")).toBe("Fixture image 1");
  }
}, 60_000);

native("Projects uses one desktop row and adds reset dynamically without a blank slot", async () => {
  outcome = 'success';
  for (const width of [1280, 390]) {
    await browser('set', 'viewport', String(width), '844');
    await browser('open', server.url.href + '?mode=projects&tab=projects');
    await browser('wait', '--text', 'Create your first Project');
    const reset = `document.querySelector('button[aria-label="Clear filters"]')`;
    const actions = `document.querySelector('.collection-search-actions')`;
    expect(await evaluate(`!!${reset}`)).toBe(false);
    expect(await evaluate(`${actions}.getBoundingClientRect().width`)).toBe(44);
    if (width === 1280) {
      const tops = await evaluate(`Array.from(document.querySelectorAll('#project-search,.project-search-controls [role="combobox"],.collection-search-actions')).map(e=>Math.round(e.getBoundingClientRect().top))`);
      expect(tops).toHaveLength(5); expect(new Set(tops).size).toBe(1);
    }
    await browser('fill', '#project-search', 'sample');
    await browser('wait', '--fn', `!!${reset}`);
    expect(await evaluate(`${actions}.getBoundingClientRect().width`)).toBe(96);
    await click('Clear filters');
    await browser('wait', '--fn', `!${reset}&&!new URL(location.href).searchParams.has('q')`);
    expect(await evaluate(`${actions}.getBoundingClientRect().width`)).toBe(44);
    await click('Search');
    expect(await evaluate(`!!${reset}`)).toBe(false);
  }
}, 60_000);

native("Documents and Demos share status, Search and conditional reset", async () => {
  outcome = "success";
  for (const mode of ["documents", "demos"]) for (const width of [1280, 390]) {
    await browser("set", "viewport", String(width), "844");
    await browser("open", server.url.href + "?mode=" + mode + "&view=" + mode);
    const empty = mode === "documents" ? "No Documents yet" : "No Demos yet";
    await browser("wait", "--text", empty);
    expect(await evaluate("!!document.querySelector('.content-recovery-tabs')")).toBe(false);
    expect(await evaluate("!!document.querySelector('button[aria-label=\"Clear filters\"]')")).toBe(false);
    expect(await evaluate("document.querySelector('.content-library').getBoundingClientRect().height")).toBeGreaterThan(650);
    expect(await evaluate("document.documentElement.scrollWidth<=innerWidth")).toBe(true);
    expect(await evaluate(`!!document.querySelector('button[aria-label="Create ${mode === "documents" ? "Document" : "Demo"}"] svg')`)).toBe(true);
    const createLabel = mode === "documents" ? "Create Document" : "Create Demo";
    await click(createLabel); await browser("wait", "#content-title");
    expect(await evaluate("document.querySelector('[role=dialog] [data-slot=dialog-title]').textContent")).toBe(createLabel);
    expect(await evaluate("document.querySelector('[role=dialog]').textContent.includes('Create a private draft and start editing.')")).toBe(false);
    expect(await evaluate("!!document.querySelector('[role=dialog] #content-summary')")).toBe(true);
    await click("Cancel");
    await browser("wait", "--fn", "!document.querySelector('[role=dialog]')");
    await browser("fill", "#content-search", "sample");
    await browser("press", "Enter");
    await browser("wait", "--fn", "new URL(location.href).searchParams.get('" + mode + "Q')==='sample'");
    await click("Search");
    expect(await evaluate("new URL(location.href).searchParams.get('" + mode + "Q')")).toBe("sample");
    expect(await evaluate("document.querySelectorAll('button[aria-label=\"Clear filters\"]').length")).toBe(1);
    await click("Clear filters");
    await browser("wait", "--fn", "!new URL(location.href).searchParams.has('" + mode + "Q')");
    await browser("snapshot", "-i"); await browser("click", "#content-status");
    await browser("wait", "--fn", "!!document.querySelector('[role=option]')"); await browser("snapshot", "-i"); await browser("find", "role", "option", "click", "--name", "Deleted", "--exact");
    await browser("wait", "--text", mode === "documents" ? "No deleted documents yet" : "No deleted demos yet");
    expect(await evaluate("!!document.querySelector('button[aria-label=\"Search\"]')")).toBe(true);
    await click("Clear filters"); await browser("wait", "--text", empty);
    expect(await evaluate("new URL(location.href).searchParams.has('" + mode + "Status')")).toBe(false);
  }
}, 90_000);

native("Project Members uses labeled icons, hidden count help and a full-height collection", async () => {
  outcome = "success";
  const reset = `document.querySelector('button[aria-label="Clear filters"]')`;
  for (const width of [1280, 390]) {
    await browser("set", "viewport", String(width), "844");
    await browser("open", server.url.href + "?mode=project-members&view=members");
    await browser("wait", "--text", "Fixture Owner");
    expect(await evaluate(`!!${reset}`)).toBe(false);
    expect(await evaluate("document.querySelector('.project-members').getBoundingClientRect().height")).toBeGreaterThan(650);
    expect(await evaluate("document.documentElement.scrollWidth<=innerWidth")).toBe(true);
    expect(await evaluate("document.querySelector('#project-members-results').classList.contains('sr-only')")).toBe(true);
    expect(await evaluate("document.querySelector('.project-members p[role=status]').classList.contains('sr-only')")).toBe(true);
    expect(await evaluate("Array.from(document.querySelectorAll('p')).find(p=>p.textContent.startsWith('Use Up/Down')).classList.contains('sr-only')")).toBe(true);
    for (const label of ["Add Organization member", "Transfer ownership"]) {
      expect(await evaluate(`!!document.querySelector('button[aria-label="${label}"] svg')`)).toBe(true);
      if (width === 1280) {
        await browser("snapshot", "-i"); await browser("hover", `button[aria-label="${label}"]`);
        await browser("wait", "--fn", `Array.from(document.querySelectorAll('[data-slot=tooltip-content]')).some(e=>e.textContent===${JSON.stringify(label)}&&e.getBoundingClientRect().width>0)`);
      }
    }
    for (const action of ["click", "enter"]) {
      await browser("fill", "#members-search", action + "-query");
      if (action === "click") await click("Search");
      else { await browser("focus", "#members-search"); await browser("press", "Enter"); }
      await browser("wait", "--fn", `new URL(location.href).searchParams.get('membersQ')===${JSON.stringify(action + "-query")}`);
      await browser("wait", "--text", "No matching Project members");
      expect(await evaluate(`document.querySelectorAll('button[aria-label="Clear filters"]').length`)).toBe(1);
      expect(await evaluate("document.querySelectorAll('.collection-state button').length")).toBe(0);
      await click("Clear filters");
      await browser("wait", "--text", "Fixture Owner");
      expect(await evaluate(`!!${reset}`)).toBe(false);
      expect(await evaluate("new URL(location.href).searchParams.has('membersQ')")).toBe(false);
    }
  }
}, 90_000);

native("Add Project member modal searches, resets and reviews without sending a membership change", async () => {
  memberWrites = 0;
  const reset = `document.querySelector('[role=dialog] button[aria-label="Clear filters"]')`;
  for (const width of [1280, 390]) {
    outcome = "no-candidates";
    await browser("set", "viewport", String(width), "844");
    await browser("open", server.url.href + "?mode=project-members&view=members");
    await browser("wait", "--text", "Fixture Owner"); await click("Add Organization member");
    await browser("wait", "--text", "No members available to add.");
    expect(await evaluate("document.querySelector('#member-candidate-results').classList.contains('sr-only')")).toBe(true);
    expect(await evaluate(`!!${reset}`)).toBe(false);
    await click("Cancel");
    await browser("wait", "--fn", "!document.querySelector('[role=dialog]')&&document.activeElement.getAttribute('aria-label')==='Add Organization member'");
    outcome = "success"; await click("Add Organization member");
    await browser("wait", "--text", "Fixture Candidate");
    expect(await evaluate("!!document.querySelector('[role=dialog] button[aria-label=\"Search\"] svg')")).toBe(true);
    expect(await evaluate("document.querySelector('label[for=\"candidate-search\"]').textContent.trim()")).toBe("Search members");
    expect(await evaluate("document.documentElement.scrollWidth<=innerWidth")).toBe(true);
    for (const action of ["click", "enter"]) {
      await browser("fill", "#candidate-search", action + "-query");
      if (action === "click") { await browser("snapshot", "-i"); await browser("click", '[role=dialog] button[aria-label="Search"]'); }
      else { await browser("focus", "#candidate-search"); await browser("press", "Enter"); }
      await browser("wait", "--text", "No matches. Try another name or email.");
      expect(await evaluate(`!!${reset}`)).toBe(true);
      expect(await evaluate("(()=>{const d=document.querySelector('[role=dialog]').getBoundingClientRect();return Array.from(document.querySelectorAll('.member-candidate-search input,.member-candidate-search button')).every(e=>{const r=e.getBoundingClientRect();return r.width>0&&r.left>=d.left&&r.right<=d.right})})()")).toBe(true);
      expect(await evaluate("document.querySelector('#member-candidate-results').textContent.includes('" + action + "-query')")).toBe(true);
      await click("Clear filters"); await browser("wait", "--text", "Fixture Candidate");
      expect(await evaluate(`!!${reset}`)).toBe(false);
    }
    await browser("snapshot", "-i"); await browser("click", ".member-candidate");
    await click("Review member"); await browser("wait", "--text", "Project role: Member");
    expect(await evaluate("Array.from(document.querySelectorAll('[role=dialog] button')).some(b=>(b.getAttribute('aria-label')||b.textContent)==='Add Fixture Candidate to Project'&&!b.disabled)")).toBe(true);
    expect(memberWrites).toBe(0);
    await click("Cancel");
    await browser("wait", "--fn", "!document.querySelector('[role=dialog]')&&document.activeElement.getAttribute('aria-label')==='Add Organization member'");
    expect(memberWrites).toBe(0);
  }
}, 90_000);

native("Project Settings leave guard keeps editing safe and discards only local edits", async () => {
  outcome = "success"; settingsWrites = 0;
  for (const width of [1280, 390]) {
    await browser("set", "viewport", String(width), "844");
    await browser("open", server.url.href + "?mode=settings&view=settings");
    await browser("wait", "--fn", "!!document.querySelector('#project-name')&&!document.querySelector('#project-name').readOnly");
    await browser("fill", "#project-name", "Unsaved Project proposal"); await click("Open Documents");
    await browser("wait", "--text", "Leave these settings?");
    await browser("wait", "--fn", "(document.activeElement?.getAttribute('aria-label')||document.activeElement?.textContent)==='Keep editing'");
    expect(await evaluate("document.querySelector('[role=dialog] [data-slot=dialog-description]').textContent.trim()")).toBe("Your unsaved changes will be lost.");
    expect(await evaluate("Array.from(document.querySelectorAll('[role=dialog] .project-settings-actions button')).map(b=>b.getAttribute('aria-label')||b.textContent)")).toEqual(["Keep editing", "Discard changes"]);
    expect(await evaluate("(()=>{const buttons=document.querySelectorAll('[role=dialog] .project-settings-actions button');return getComputedStyle(buttons[0]).backgroundColor!==getComputedStyle(buttons[1]).backgroundColor&&buttons[1].classList.contains('bg-error')})()")).toBe(true);
    expect(await evaluate("!document.querySelector('[role=dialog]').classList.contains('danger')")).toBe(true);
    expect(await evaluate("new URL(location.href).searchParams.get('view')")).toBe("settings");
    await browser("screenshot", `/tmp/ossie-settings-leave-${width}.png`);
    await click("Keep editing");
    await browser("wait", "--fn", "!document.querySelector('[role=dialog]')&&document.activeElement?.id==='settings-navigation'");
    expect(await evaluate("document.querySelector('#project-name').value")).toBe("Unsaved Project proposal");
    expect(settingsWrites).toBe(0);
    await click("Open Documents"); await browser("wait", "--text", "Leave these settings?");
    await browser("wait", "--fn", "(document.activeElement?.getAttribute('aria-label')||document.activeElement?.textContent)==='Keep editing'");
    await click("Discard changes"); await browser("wait", "--text", "Documents destination");
    expect(await evaluate("new URL(location.href).searchParams.get('view')")).toBe("documents");
    expect(await evaluate("!!document.querySelector('[role=dialog]')")).toBe(false);
    expect(settingsWrites).toBe(0);
  }
}, 90_000);

native("invitation Search click and Enter submit the query, preserve filters and reset paging", async () => {
  outcome = "success";
  const route = server.url.href + '?mode=invitations&tab=invitations&invitationsRole=member&invitationsStatus=ready&invitationsSort=oldest&invitationsPage=2';
  for (const action of ['click', 'enter']) {
    await browser('open', route); await browser('wait', '[data-virtual-row]');
    await browser('fill', '#invitation-search', action + '-query');
    if (action === 'click') await click('Search');
    else { await browser('focus', '#invitation-search'); await browser('press', 'Enter'); }
    await browser('wait', '--fn', `new URL(location.href).searchParams.get('invitationsQ')===${JSON.stringify(action + '-query')}`);
    expect(await evaluate(`Object.fromEntries(new URL(location.href).searchParams)`)).toMatchObject({ invitationsQ: action + '-query', invitationsPage: '1', invitationsRole: 'member', invitationsStatus: 'ready', invitationsSort: 'oldest' });
    await click('Clear search and filters');
    await browser('wait', '--fn', `!new URL(location.href).searchParams.has('invitationsQ')&&!new URL(location.href).searchParams.has('invitationsRole')&&!new URL(location.href).searchParams.has('invitationsStatus')`);
  }
}, 60_000);

native("Media filters keep redundant counts hidden while preserving genuine update feedback", async () => {
  async function choose(id: string, name: string) {
    await browser("snapshot", "-i"); await browser("click", "#" + id);
    await browser("wait", "--fn", `Array.from(document.querySelectorAll('[role=option]')).some(e=>e.textContent.trim()===${JSON.stringify(name)}&&e.getBoundingClientRect().width>0&&!e.closest('[aria-hidden=true],[inert]'))`);
    await browser("snapshot", "-i"); await browser("find", "role", "option", "click", "--name", name, "--exact");
  }
  for (const width of [1280, 390]) {
    outcome = "empty"; release = null;
    await browser("set", "viewport", String(width), "844"); await fresh("media");
    await browser("wait", "--text", "No media yet");
    outcome = "hold"; await choose("media-filter", "Screenshots");
    await browser("wait", "--fn", "document.querySelector('.media-collection').getAttribute('aria-busy')==='true'");
    expect(release).not.toBeNull();
    expect(await evaluate("document.querySelector('.media-collection > p[role=status]').classList.contains('sr-only')")).toBe(true);
    expect(await evaluate("document.querySelector('.media-collection > h2').classList.contains('sr-only')")).toBe(true);
    expect(await evaluate("document.querySelector('.media-applied').classList.contains('sr-only')")).toBe(true);
    expect(await evaluate("document.querySelector('.media-applied').textContent.includes('Screenshots')")).toBe(true);
    outcome = "empty"; releaseHeldRead();
    await browser("wait", "--fn", "document.querySelector('.media-collection').getAttribute('aria-busy')==='false'");
    await choose("media-sort", "Title");
    await browser("wait", "--fn", "document.querySelector('.media-collection').getAttribute('aria-busy')==='false'");
    expect(await evaluate("Object.fromEntries(new URL(location.href).searchParams)")).toMatchObject({ mediaFilter: "screenshots", mediaSort: "name" });
    outcome = "success"; await click("Clear search and filters"); await browser("wait", "[data-virtual-row]");
    expect(await evaluate("new URL(location.href).searchParams.has('mediaFilter')||new URL(location.href).searchParams.has('mediaSort')")).toBe(false);
    expect(await evaluate("document.querySelector('#media-filter [data-slot=select-value]').textContent.trim()")).toBe("All media");
    expect(await evaluate("document.querySelector('#media-sort [data-slot=select-value]').textContent.trim()")).toBe("Recently added");
    expect(await evaluate("document.querySelector('.media-collection > p[role=status]').classList.contains('sr-only')")).toBe(true);
    outcome = "hold"; await choose("media-filter", "Screenshots");
    await browser("wait", "--fn", "document.querySelector('.media-collection').getAttribute('aria-busy')==='true'");
    expect(release).not.toBeNull();
    expect(await evaluate("document.querySelector('.media-collection > p[role=status]').classList.contains('sr-only')")).toBe(false);
    expect(await evaluate("document.querySelector('.media-collection > p[role=status]').textContent.includes('Updating media')")).toBe(true);
    expect(await evaluate("document.querySelector('#media-results-heading').classList.contains('sr-only')")).toBe(true);
    outcome = "success"; releaseHeldRead();
    await browser("wait", "--fn", "document.querySelector('.media-collection').getAttribute('aria-busy')==='false'");
    expect(await evaluate("document.querySelector('.media-collection > p[role=status]').classList.contains('sr-only')")).toBe(true);
    expect(await evaluate("document.querySelector('.media-applied').classList.contains('sr-only')")).toBe(true);
  }
}, 90_000);

native("Content collection guidance hides empty refresh counts and preserves populated update feedback", async () => {
  async function titleSort() {
    await browser("snapshot", "-i"); await browser("click", "#content-sort");
    await browser("wait", "--fn", "!!document.querySelector('[role=option]')");
    await browser("snapshot", "-i"); await browser("find", "role", "option", "click", "--name", "Title", "--exact");
    await browser("wait", "--fn", "document.querySelector('.content-collection').getAttribute('aria-busy')==='true'");
  }
  for (const width of [1280, 390]) for (const mode of ["documents", "demos"]) {
    await browser("set", "viewport", String(width), "844");
    outcome = "empty"; release = null;
    await browser("open", server.url.href + "?mode=" + mode + "&view=" + mode);
    await browser("wait", "--text", mode === "documents" ? "No Documents yet" : "No Demos yet");
    outcome = "hold"; await titleSort(); expect(release).not.toBeNull();
    expect(await evaluate("document.querySelector('.content-collection > p[role=status]').classList.contains('sr-only')")).toBe(true);
    expect(await evaluate("document.querySelector('[data-slot=saved-draft-count]').classList.contains('sr-only')")).toBe(true);
    outcome = "empty"; releaseHeldRead();
    await browser("wait", "--fn", "document.querySelector('.content-collection').getAttribute('aria-busy')==='false'");
    outcome = "content-populated";
    await browser("open", server.url.href + "?mode=" + mode + "&view=" + mode);
    await browser("wait", "[data-virtual-row]");
    expect(await evaluate("document.querySelector('[data-slot=saved-draft-count]').classList.contains('sr-only')")).toBe(true);
    expect(await evaluate("document.querySelector('.content-collection > p[role=status]').classList.contains('sr-only')")).toBe(true);
    outcome = "hold"; await titleSort(); expect(release).not.toBeNull();
    expect(await evaluate("document.querySelector('.content-collection > p[role=status]').classList.contains('sr-only')")).toBe(false);
    expect(await evaluate("document.querySelector('.content-collection > p[role=status]').textContent.includes('Updating')")).toBe(true);
    outcome = "content-populated"; releaseHeldRead();
    await browser("wait", "--fn", "document.querySelector('.content-collection').getAttribute('aria-busy')==='false'");
    expect(await evaluate("document.querySelector('.content-collection > p[role=status]').classList.contains('sr-only')")).toBe(true);
  }
}, 90_000);

native("Membership and invitation collection guidance stays hidden for empty refreshes", async () => {
  const updating = `Array.from(document.querySelectorAll('p[role=status]')).find(e=>e.textContent.includes('Updating'))`;
  const configs = [
    {mode:"project-members",q:"membersQ",input:"members-search",empty:"No matching Project members",populated:"Fixture Owner"},
    {mode:"organization-members",q:"orgMembersQ",input:"org-members-search",empty:"No matching Organization members",populated:"Fixture Organization Member"},
    {mode:"invitations",q:"invitationsQ",input:"invitation-search",empty:"No matching invitations",populated:"Member invitation"},
  ];
  for (const width of [1280, 390]) for (const c of configs) {
    await browser("set", "viewport", String(width), "844");
    outcome = "empty"; release = null;
    await browser("open", server.url.href + "?mode=" + c.mode + "&tab=invitations&" + c.q + "=none");
    await browser("wait", "--text", c.empty);
    outcome = "hold"; await browser("fill", "#" + c.input, "other"); await browser("press", "Enter");
    await browser("wait", "--fn", `!!(${updating})`); expect(release).not.toBeNull();
    expect(await evaluate(`(${updating}).classList.contains('sr-only')`)).toBe(true);
    if (c.mode === "invitations") expect(await evaluate("document.querySelector('.invitation-applied').classList.contains('sr-only')")).toBe(true);
    outcome = "empty"; releaseHeldRead(); await browser("wait", "--fn", `!(${updating})`);
    outcome = "success";
    await browser("open", server.url.href + "?mode=" + c.mode + "&tab=invitations");
    await browser("wait", "[data-virtual-row]");
    const settled = await evaluate("Array.from(document.querySelectorAll('p[role=status]')).filter(e=>e.textContent.includes('matching')).every(e=>e.classList.contains('sr-only'))");
    expect(settled).toBe(true);
    outcome = "hold"; await browser("fill", "#" + c.input, "other"); await browser("press", "Enter");
    await browser("wait", "--fn", `!!(${updating})`); expect(release).not.toBeNull();
    expect(await evaluate(`(${updating}).classList.contains('sr-only')`)).toBe(false);
    if (c.mode === "invitations") expect(await evaluate("document.querySelector('.invitation-applied').classList.contains('sr-only')")).toBe(true);
    outcome = "success"; releaseHeldRead(); await browser("wait", "--fn", `!(${updating})`);
  }
}, 90_000);

native("Content row columns and icon actions fit desktop and phone libraries", async () => {
  contentWrites = 0;
  for (const width of [1280,390]) for (const kind of ["document","demo"]) {
    outcome = "content-populated"; const noun=kind==="document"?"Document":"Demo",title="Fixture "+noun;
    await browser("set","viewport",String(width),"844"); await browser("open",server.url.href+"?mode="+(kind==="document"?"documents":"demos"));
    await browser("wait","[data-virtual-row]");
    expect(await evaluate("Array.from(document.querySelectorAll('.content-row-labels span')).map(e=>e.textContent)")).toEqual([noun,kind==="document"?"Steps":"Screens","Updated by","Updated","Actions"]);
    expect(await evaluate("document.documentElement.scrollWidth<=innerWidth")).toBe(true);
    if(width===1280) expect(await evaluate("(()=>{const labels=Array.from(document.querySelectorAll('.content-row-labels > div > span')),cells=Array.from(document.querySelectorAll('.content-row-identity,.content-row-count,.content-row-author,.content-row time'));return labels.every((e,i)=>Math.abs(e.getBoundingClientRect().left-cells[i].getBoundingClientRect().left)<2)})()")).toBe(true);
    if(width===1280) {
      expect(await evaluate("document.querySelector('.content-row').getBoundingClientRect().height")).toBe(64);
      expect(await evaluate("getComputedStyle(document.querySelector('[data-virtual-row]')).paddingBottom")).toBe('0px');
      expect(await evaluate("document.querySelector('.content-row-labels').getBoundingClientRect().height")).toBe(36);
    }
    await browser("screenshot",`/tmp/ossie-content-row-${kind}-${width}.png`);
    for(const action of ["Duplicate","Delete"]) {
      const label=action+" "+noun+" “"+title+"”",selector='button[aria-label="'+label+'"]';
      expect(await evaluate(`!!document.querySelector(${JSON.stringify(selector)})?.querySelector('svg')`)).toBe(true);
      expect(await evaluate(`(()=>{const e=document.querySelector(${JSON.stringify(selector)}),r=e.getBoundingClientRect(),card=e.closest('.content-collection').getBoundingClientRect();return r.left>=card.left&&r.right<=card.right&&r.width>=${width===1280?36:44}})()`)).toBe(true);
      await browser("snapshot","-i"); await browser("hover",selector);
      await browser("wait","--fn",`document.querySelector('[data-slot=tooltip-content]')?.textContent===${JSON.stringify(label)}`);
    }
    const deletion='Delete '+noun+' “'+title+'”';
    expect(await evaluate(`document.querySelector('button[aria-label="${deletion}"]').classList.contains('bg-error')`)).toBe(true);
    expect(await evaluate(`document.querySelector('button[aria-label="${deletion}"]').classList.contains('shadow-shadow')`)).toBe(true);
    await click(deletion); await browser("wait","--text",'Type “'+title+'” to confirm'); await click("Cancel");
    await browser("wait","--fn",`!document.querySelector('[role=dialog]')&&(document.activeElement?.getAttribute('aria-label')===${JSON.stringify(deletion)}||document.activeElement?.classList.contains('workspace-page-title'))`);
    expect(contentWrites).toBe(0);
    await browser("open",server.url.href+"?mode="+(kind==="document"?"documents":"demos")+"&role=member");
    await browser("wait","[data-virtual-row]");
    expect(await evaluate("document.querySelectorAll('.content-row-tools button').length")).toBe(1);
    expect(await evaluate(`!!document.querySelector('button[aria-label="Duplicate ${noun} “${title}”"]')`)).toBe(true);
    expect(await evaluate(`!!document.querySelector('button[aria-label="${deletion}"]')`)).toBe(false);
  }
},90_000);

native("Content deletion review keeps the exact title visible and limits dismissal to safe states", async () => {
  contentWrites=0;
  for(const width of [1280,390]) for(const kind of ["document","demo"]) {
    const noun=kind==="document"?"Document":"Demo",title="Fixture "+noun;
    await browser("set","viewport",String(width),"844");
    await browser("open",server.url.href+"?mode=lifecycle-dialog&kind="+kind); await click("Review deletion");
    await browser("wait","--text",'Type “'+title+'” to confirm');
    expect(await evaluate("document.querySelector('.content-lifecycle-dialog label').textContent")).toBe('Type “'+title+'” to confirm');
    expect(await evaluate("!!document.querySelector('.content-lifecycle-reviewed-title,.content-lifecycle-details,.content-lifecycle-counts')")).toBe(false);
    await browser("screenshot",`/tmp/ossie-content-delete-${kind}-${width}.png`);
    const input=".content-lifecycle-dialog input";
    await browser("fill",input,"Wrong title"); await click("Delete "+noun);
    await browser("wait","--text","Type the exact reviewed title to confirm deletion.");
    expect(await evaluate("document.querySelector('.content-lifecycle-dialog input').getAttribute('aria-invalid')")).toBe("true");
    expect(await evaluate("document.querySelector('[data-confirm-count]').textContent")).toBe("0");
    await browser("fill",input,"");
    expect(await evaluate("document.querySelector('.content-lifecycle-dialog label').textContent")).toBe('Type “'+title+'” to confirm');
    expect(await evaluate("!!document.querySelector('[role=dialog] [data-slot=dialog-close]')")).toBe(true);
    await click("Close");
    await browser("wait","--fn","!document.querySelector('[role=dialog]')&&document.activeElement?.id==='lifecycle-fixture-launch'");
    for(const phase of ["pending","unknown"]) {
      await browser("open",server.url.href+"?mode=lifecycle-dialog&kind="+kind+"&phase="+phase);await click("Review deletion");
      await browser("wait","[role=dialog]");
      expect(await evaluate("!!document.querySelector('[role=dialog] [data-slot=dialog-close]')")).toBe(false);
      expect(await evaluate("Array.from(document.querySelectorAll('[role=dialog] button')).find(e=>(e.getAttribute('aria-label')||e.textContent)==='Cancel').disabled")).toBe(true);
    }
    expect(contentWrites).toBe(0);
  }
},90_000);

native("all four collection reads distinguish loading/failure and Retry restores results", async () => {
  for (const c of cases) {
    outcome = "hold"; await fresh(c.mode); for(let i=0;i<50&&!release;i++)await Bun.sleep(20); expect(release).not.toBeNull();
    expect(await evaluate("document.querySelectorAll('[data-virtual-row]').length")).toBe(0);
    expect(await evaluate("document.body.textContent.includes(\"Couldn't load\")")).toBe(false);
    outcome = "failure"; release?.(); release = null; await browser("wait", "--text", c.message);
    expect(await evaluate("document.body.textContent.includes('The server response could not be confirmed.')")).toBe(false);
    if(c.mode==='media')expect(await evaluate("document.querySelector('.media-state[role=alert] p')")).toBeNull();
    outcome = "success"; await click(c.retry); await browser("wait", "[data-virtual-row]");
    expect(await evaluate(`document.body.textContent.includes(${JSON.stringify(c.message)})`)).toBe(false);
  }
}, 60000);

native("malformed responses use read copy; validation and authority-callback errors stay specific", async () => {
  outcome="malformed";await fresh('picker');await browser('wait','--text',"Couldn't load Project media. Try again.");
  outcome="invalid";await fresh('media');await browser('wait','--text','Specific collection filter is invalid');
  expect(await evaluate("!!document.querySelector('.media-state[role=alert] p')")).toBe(true);
  outcome="denied";await fresh('picker-authority');await browser('wait','--text','Authority verification is still unavailable.');
  expect(await evaluate("document.body.textContent.includes(\"Couldn't load Project media. Try again.\")")).toBe(false);
  expect(await evaluate("failures")).toContain(403);
}, 60000);

native("permission retirement and stale History results remain distinct from retryable initial reads", async () => {
  outcome="denied";await fresh('invitations');await browser('wait','--text','Organization access unavailable');
  expect(await evaluate("document.body.textContent.includes(\"Couldn't load invitations\")")).toBe(false);
  await fresh('media');await browser('wait','--text','Media Library is unavailable');
  expect(await evaluate("document.querySelectorAll('[data-virtual-row]').length")).toBe(0);
  outcome="success";await fresh('history');await browser('wait','[data-virtual-row]');outcome="failure";
  await evaluate("window.dispatchEvent(new Event('focus'))");await browser('wait','--text',"Couldn't load Demo history. Try again.");
  expect(await evaluate("document.body.textContent.includes('Last confirmed results')")).toBe(true);
  expect(await evaluate("document.querySelectorAll('[data-virtual-row]').length")).toBe(1);
  outcome="success";await click('Retry history');await browser('wait','--fn',"!document.body.textContent.includes(\"Couldn't load Demo history. Try again.\")");
},60000);

native("uncertain invitation creation keeps mutation recovery wording", async () => {
  outcome="success";await fresh('invitations');await browser('wait','[data-virtual-row]');await click('Invite member');await click('Create invitation');
  await browser('wait','--text','The response was lost. This invitation may have been created.');
  expect(await evaluate("document.querySelector('[role=dialog]').textContent.includes(\"Couldn't load invitations\")")).toBe(false);
  await click('Check creation status');await browser('wait','--text','No invitation was created for this operation.');
},30000);

// Real Project report + strict receipt validation. Fixtures model reads only;
// this verifies presentation/query behavior rather than ingestion or authorization.
native("Project Analytics simplifies empty/populated reports and preserves filter and read states", async () => {
  async function openAnalytics(next: string, width = 1280) {
    outcome = next;
    await browser("set", "viewport", String(width), "844");
    await browser("open", server.url.href + "?mode=analytics");
  }
  async function choose(label: string, option: string) {
    await browser("snapshot", "-i");
    await browser("find", "role", "combobox", "click", "--name", label, "--exact");
    await browser("wait", "--fn", "!!document.querySelector('[role=option]')");
    await browser("snapshot", "-i");
    await browser("find", "role", "option", "click", "--name", option, "--exact");
  }
  for (const width of [1280, 390]) {
    await openAnalytics("analytics-empty", width); await browser("wait", "--text", "No analytics yet");
    expect(await evaluate("document.querySelector('.project-document-analytics h1').textContent")).toBe("Analytics");
    expect(await evaluate("document.querySelectorAll('.analytics-metric').length")).toBe(0);
    expect(await evaluate("!!document.querySelector('.project-analytics-table')")).toBe(false);
    expect(await evaluate("Array.from(document.querySelectorAll('h2')).some(e=>e.textContent==='Daily views')")).toBe(false);
    expect(await evaluate("document.documentElement.scrollWidth<=innerWidth")).toBe(true);

    await browser("screenshot", "/tmp/ossie-analytics-empty-" + width + ".png");
    await openAnalytics("analytics-ready", width); await browser("wait", "--text", "Public onboarding");
    await browser("wait", "--fn", "document.querySelectorAll('[aria-label=\"Daily views chart\"] svg path').length>3");
    await browser("screenshot", "/tmp/ossie-analytics-populated-" + width + ".png", "--full");
    expect(await evaluate("Array.from(document.querySelectorAll('.analytics-metric h2')).map(e=>e.textContent)")).toEqual(["Views", "Completions"]);
    expect(await evaluate("Array.from(document.querySelectorAll('.analytics-metric strong')).map(e=>e.textContent)")).toEqual(["8", "3"]);
    expect(await evaluate("document.querySelectorAll('input[type=date]').length")).toBe(0);
    expect(await evaluate("document.querySelectorAll('.project-analytics-filters [role=combobox]').length")).toBe(3);
    expect(await evaluate("Array.from(document.querySelectorAll('details')).filter(e=>['About these metrics'].includes(e.querySelector('summary')?.textContent?.trim())).every(e=>!e.open)")).toBe(true);
    expect(await evaluate("document.documentElement.scrollWidth<=innerWidth")).toBe(true);
    await choose("Period (UTC)", "Last 7 days"); await click("Apply filters");
    await browser("wait", "--fn", "document.querySelector('.project-document-analytics')?.getAttribute('aria-busy')==='false'");
    const preset = analyticsRequests.at(-1)!;
    expect((Date.parse(preset.get("to")!) - Date.parse(preset.get("from")!)) / 86400000 + 1).toBe(7);
    await choose("Period (UTC)", "Custom"); await browser("wait", "input[type=date]");
    expect(await evaluate("Array.from(document.querySelectorAll('input[type=date]')).map(e=>e.labels[0].textContent)")).toEqual(["From (UTC)", "To (UTC)"]);
    await choose("Link status", "Revoked Links"); await click("Apply filters");
    await browser("wait", "--text", "No matching Links");
    expect(await evaluate("document.body.textContent.includes('No analytics yet')")).toBe(false);
    expect(await evaluate("document.querySelectorAll('button[aria-label=\"Reset filters\"]').length")).toBe(1);
    await click("Reset filters"); await browser("wait", "--text", "Public onboarding");
    expect(analyticsRequests.at(-1)!.get("status")).toBe("all");
    expect(analyticsRequests.at(-1)!.get("kind")).toBe("all");
  }
  await openAnalytics("analytics-zero"); await browser("wait", "--text", "No views in this date range");
  expect(await evaluate("Array.from(document.querySelectorAll('h2')).some(e=>e.textContent==='Daily views')")).toBe(false);
  expect(await evaluate("!!document.querySelector('.project-analytics-table')")).toBe(true);
  expect(await evaluate("document.body.textContent.includes('No analytics yet')")).toBe(false);
  outcome = "hold"; await click("Refresh analytics");
  await browser("wait", "--fn", "document.querySelector('.project-document-analytics')?.getAttribute('aria-busy')==='true'");
  expect(await evaluate("document.body.textContent.includes('No analytics yet')")).toBe(false);
  for (let i = 0; i < 50 && !release; i++) await Bun.sleep(20);
  expect(release).not.toBeNull();
  outcome = "failure"; release?.(); release = null;
  await browser("wait", "--text", "Couldn’t load analytics");
  expect(await evaluate("document.body.textContent.includes('No analytics yet')")).toBe(false);
  outcome = "analytics-ready"; await click("Retry analytics"); await browser("wait", "--text", "Public onboarding");
  expect(await evaluate("!!document.querySelector('.analytics-error')")).toBe(false);
  await openAnalytics("denied"); await browser("wait", "--text", "Analytics unavailable");
  expect(await evaluate("document.querySelectorAll('.analytics-metric, .project-analytics-table').length")).toBe(0);
  expect(await evaluate("document.body.textContent.includes('No analytics yet')")).toBe(false);
}, 120_000);


native("Document and Demo Analytics compact empty states preserve filtered zero and read failures", async () => {
  async function openContentAnalytics(kind: string, next: string, width = 1280) {
    outcome = next; await browser("set", "viewport", String(width), "844");
    await browser("open", server.url.href + "?mode=" + kind + "-analytics");
  }
  async function chooseStatus(option: string) {
    await browser("snapshot", "-i"); await browser("find", "role", "combobox", "click", "--name", "Link status", "--exact");
    await browser("wait", "--fn", "!!document.querySelector('[role=option]')");
    await browser("snapshot", "-i"); await browser("find", "role", "option", "click", "--name", option, "--exact");
  }
  for (const kind of ["document", "demo"]) {
    for (const width of [1280, 390]) {
      await openContentAnalytics(kind, "analytics-empty", width); await browser("wait", "--text", "No analytics yet");
      expect(await evaluate("document.querySelectorAll('.analytics-metric,.project-analytics-table,.project-analytics-filters').length")).toBe(0);
      expect(await evaluate("Array.from(document.querySelectorAll('h2')).some(e=>e.textContent==='Daily views')")).toBe(false);
      expect(await evaluate("document.querySelectorAll('.project-analytics-empty-overview').length")).toBe(1);
      expect(await evaluate("document.documentElement.scrollWidth<=innerWidth")).toBe(true);
      await browser("screenshot", `/tmp/ossie-${kind}-analytics-empty-${width}.png`);
      const noun = kind === "demo" ? "Demo" : "Document";
      for (const label of [`Back to ${noun}`, "Project analytics", "Refresh analytics", kind === "demo" ? "Demo & Share" : "Documents & Share"]) {
        const selector = `button[aria-label="${label}"]`;
        expect(await evaluate(`!!document.querySelector(${JSON.stringify(selector)})?.querySelector('svg')`)).toBe(true);
        if (width === 1280) {
          await browser("snapshot", "-i"); await browser("hover", selector);
          await browser("wait", "--fn", `document.querySelector('[data-slot=tooltip-content]')?.textContent===${JSON.stringify(label)}`);
        }
      }
      await openContentAnalytics(kind, "analytics-zero", width); await browser("wait", "--text", "No views in this date range");
      expect(await evaluate("document.querySelectorAll('.analytics-metric').length")).toBe(4);
      expect(await evaluate("!!document.querySelector('.project-analytics-table')")).toBe(true);
      expect(await evaluate("document.body.textContent.includes('No analytics yet')")).toBe(false);
      expect(await evaluate("Array.from(document.querySelectorAll('h2')).some(e=>e.textContent==='Daily views')")).toBe(false);
      await chooseStatus("Revoked Links"); await click("Apply filters"); await browser("wait", "--text", "No matching Links");
      expect(await evaluate("document.querySelectorAll('.analytics-metric,.project-analytics-table').length")).toBe(0);
      expect(await evaluate("!!document.querySelector('.project-analytics-filters')")).toBe(true);
      expect(await evaluate("!!document.querySelector('button[aria-label=\"Reset filters\"]')")).toBe(true);
      await click("Reset filters"); await browser("wait", "--text", "Public onboarding");
      expect(analyticsRequests.at(-1)!.get("status")).toBe("all");
    }
    outcome = "hold"; await click("Refresh analytics");
    await browser("wait", "--fn", "document.querySelector('.project-document-analytics')?.getAttribute('aria-busy')==='true'");
    expect(await evaluate("document.body.textContent.includes('No analytics yet')")).toBe(false);
    for (let i = 0; i < 50 && !release; i++) await Bun.sleep(20);
    expect(release).not.toBeNull(); outcome = "failure"; releaseHeldRead();
    await browser("wait", "--text", `Couldn’t load ${kind === "demo" ? "Demo" : "Document"} analytics`);
    expect(await evaluate("document.body.textContent.includes('No analytics yet')")).toBe(false);
    outcome = "analytics-empty"; await click("Retry analytics"); await browser("wait", "--text", "No analytics yet");
  }
}, 120_000);
