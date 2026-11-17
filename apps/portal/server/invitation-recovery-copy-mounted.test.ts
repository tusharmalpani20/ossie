import { afterAll, beforeAll, expect, test } from "bun:test";
import { mkdtemp, rm, symlink } from "node:fs/promises";
import { resolve } from "node:path";
import { build } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";
import { runFreshSourceProcess } from "./fresh-source-process";

// Real invitation controllers/shared Dialog; modeled transport isolates response
// loss/status rendering. Authenticated invitation HTTP tests cover authority.
const enabled = Bun.env.OSSIE_BROWSER_ACCEPTANCE === "1", native = enabled ? test : test.skip;
const session = `ossie-invitation-copy-${crypto.randomUUID().slice(0, 8)}`;
const reference = "01M64S00000000000000000000", operation = "2bdcc2a1-b496-49d8-8366-6b45a171185b";
const ready = { id: reference, role: "member", status: "ready", createdAt: "2026-10-30T00:00:00Z", expiresAt: "2026-11-06T00:00:00Z",
  creator: { id: "actor", name: "Synthetic Admin", email: "admin@example.test" } };
let root: string, server: ReturnType<typeof Bun.serve>, started = false;
let outcome = "revoked", failCheck = false, hold = false, release: (() => void) | null = null;
const requests: string[] = [];
let commitRevoke=false,revokesCommitted=0,holdRevokeAck=false;let releaseRevokeAck:(()=>void)|null=null;
async function browser(...args: string[]) {
  started = true;
  const result = await runFreshSourceProcess({ command: ["agent-browser", "--session", session, ...args], cwd: resolve("."),
    env: { PATH: Bun.env.PATH ?? "" }, deadlineMs: 30_000, maxBytes: 1024 * 1024 });
  if (result.exit) throw Error(result.stderr || result.stdout);
  return result.stdout;
}
async function evaluate(code: string) { return JSON.parse(await browser("eval", "-b", Buffer.from(code).toString("base64"))); }
async function click(name: string) { await browser("snapshot", "-i"); await browser("find", "role", "button", "click", "--name", name, "--exact"); }
async function fresh(mode: string) { await browser("open", `${server.url.href}?tab=invitations&mode=${mode}`); await browser("wait", "--text", "Synthetic invitation verification"); }
async function text() { return evaluate("document.body.textContent"); }
async function dismissResolvedStatus() {
  const state = "(()=>{const dialog=document.querySelector('.invitation-dialog'),active=document.activeElement;return{dialog:dialog?.id??null,heading:dialog?.querySelector('h2')?.textContent??null,inside:!!dialog?.contains(active),focus:{tag:active.tagName,name:active.getAttribute('aria-label')||active.textContent},tooltip:!!document.querySelector('[data-slot=tooltip-content][data-open]')}})()";
  const before = await evaluate(state);
  expect(before).toMatchObject({ heading: "Invitation status", inside: true });
  await browser("press", "Escape");
  // A focused icon's Tooltip is the topmost dismissible layer. Its Escape
  // must preserve the settled Dialog and focus before the next Escape closes it.
  if (before.tooltip) {
    await browser("wait", "--fn", "!document.querySelector('[data-slot=tooltip-content][data-open]')");
    expect(await evaluate(state)).toMatchObject({ dialog: before.dialog, heading: "Invitation status", inside: true, focus: before.focus, tooltip: false });
    await browser("press", "Escape");
  }
  await browser("wait", "--fn", "!document.querySelector('.invitation-dialog')&&document.activeElement.id==='trigger'");
  expect(await evaluate("document.activeElement.id")).toBe("trigger");
}
beforeAll(async () => {
  if (!enabled) return;
  root = await mkdtemp("/tmp/ossie-invitation-copy-"); await symlink(resolve("apps/portal/node_modules"), `${root}/node_modules`);
  await Bun.write(`${root}/fixture.tsx`, `
import React,{useRef,useState} from 'react';import {createRoot} from 'react-dom/client';
import {InvitationAdmin} from '${resolve("apps/portal/src/InvitationAdmin.tsx")}';
import {InvitationRevoke} from '${resolve("apps/portal/src/InvitationRevoke.tsx")}';
import '${resolve("packages/ui/src/styles/globals.css")}';
const ready=${JSON.stringify(ready)},mode=new URL(location.href).searchParams.get('mode');
if(mode==='creation')sessionStorage.setItem('ossie:invitation-create:actor:org',JSON.stringify({operationId:'${operation}',role:'member',organizationId:'org'}));else sessionStorage.clear();
function App(){const trigger=useRef(null),[open,setOpen]=useState(true);return <main><h1>Synthetic invitation verification</h1><button ref={trigger} id="trigger" onClick={()=>setOpen(true)}>Open revoke</button>
{mode==='creation'?<InvitationAdmin organizationId="org" organizationName="Synthetic Organization" organizationRole="admin" actorUserId="actor" onSessionRefresh={()=>{}} onAccessLost={()=>{}}/>
:open&&<InvitationRevoke invitation={ready} path="/api/organizations/org/invitations" finalFocus={trigger} onClose={()=>setOpen(false)} onBusy={()=>{}} onAuthorityCheck={async()=>true} onResolved={row=>window.resolved=row}/>}</main>}
createRoot(document.getElementById('root')).render(<App/>);
`);
  await Bun.write(`${root}/index.html`, '<html><body><div id="root"></div><script type="module" src="/fixture.tsx"></script></body></html>');
  await build({ configFile: false, root, logLevel: "warn", plugins: [react(), tailwindcss()], resolve: { alias: {
    react: resolve("apps/portal/node_modules/react"), "react-dom": resolve("apps/portal/node_modules/react-dom"), tailwindcss: resolve("apps/portal/node_modules/tailwindcss"),
  } }, build: { outDir: `${root}/dist` } });
  server = Bun.serve({ hostname: "127.0.0.1", port: 0, async fetch(req) {
    const path = new URL(req.url).pathname;
    if (path.startsWith("/api/")) {
      requests.push(`${req.method} ${path}`);
      if (path.endsWith("/revoke")) {
        if(commitRevoke){outcome="revoked";revokesCommitted++;}
        if(holdRevokeAck)await new Promise<void>(resolve=>{releaseRevokeAck=resolve;});
        return Response.json({ error: "Synthetic lost response" }, { status: 500 });
      }
      if (path.endsWith(`/${reference}`) || path.endsWith(`/${operation}`)) {
        if (hold) await new Promise<void>(resolve => { release = resolve; });
        if (failCheck) return Response.json({ error: "Synthetic status check failed" }, { status: 500 });
        return Response.json({ invitation: { ...ready, status: path.includes("invitation-operations") ? "ready" : outcome } });
      }
      if (path === "/api/session") return Response.json({ user: { id: "actor" }, organizations: [{ id: "org", role: "admin" }] });
      return Response.json({ invitations: [ready], total: 1, totalAll: 1, page: 1, pageSize: 25 });
    }
    const file = Bun.file(`${root}/dist${path === "/" ? "/index.html" : path}`);
    return await file.exists() ? new Response(file) : new Response("Not found", { status: 404 });
  } });
}, 60000);
afterAll(async () => {
  if (!enabled) return;
  release?.();releaseRevokeAck?.();
  try { if (started) await browser("close"); } finally { server?.stop(true); if (root) await rm(root, { recursive: true, force: true }); }
});

native("recovered Ready creation gives one replacement instruction with identity and no link", async () => {
  await fresh("creation"); await click("Check creation status"); await browser("wait", "--text", "Recovered invitation");
  const body = await text(), message = "This invitation is ready, but its link can no longer be retrieved. Revoke it before creating a replacement.";
  expect(body.split(message).length - 1).toBe(1);
  expect(body.match(/before creating a replacement/g)).toHaveLength(1);
  expect(body).toContain(reference); expect(body).toContain("Member invitation"); expect(body).toContain("Expires");
  expect(await evaluate("document.querySelector('#created-invitation-url')")).toBeNull();
  expect(body).not.toContain("Copied URLs remain usable");
}, 30000);

native("resolved Ready/revoked/expired/used checks use status heading and exact target", async () => {
  for (outcome of ["ready", "revoked", "expired", "used"]) {
    await fresh("revoke"); await browser("wait", "--text", "Revoke Member invitation?");
    await click("Revoke invitation"); await browser("wait", "--text", "The response was lost.");
    expect(await text()).toContain("Last confirmed status");
    await click("Check invitation status"); await browser("wait", "--text", "Invitation status");
    expect(await text()).toContain(`Current status: ${outcome}`);
    expect(await text()).toContain(`Member invitation. Reference: ${reference}`);
    expect(await evaluate("resolved.id")).toBe(reference);
    expect(await evaluate("!!Array.from(document.querySelectorAll('button')).find(b=>(b.getAttribute('aria-label')||b.textContent)==='Revoke invitation')")).toBe(outcome === "ready");
    expect(requests.at(-1)).toBe(`GET /api/organizations/org/invitations/${reference}`);
    await browser("press", "Escape"); await browser("wait", "--fn", "document.activeElement.id==='trigger'");
  }
}, 60000);

native("pending and failed status checks retain unknown recovery without a resolved heading", async () => {
  await fresh("revoke"); await click("Revoke invitation"); await browser("wait", "--text", "The response was lost.");
  hold = true;
  await click("Check invitation status"); await browser("wait", "--text", "Checking invitation status…");
  expect(await text()).toContain("Revoke Member invitation?");
  expect(await evaluate("Array.from(document.querySelectorAll('button')).filter(b=>['Close','Check invitation status'].includes(b.getAttribute('aria-label')||b.textContent)).every(b=>b.disabled)")).toBe(true);
  failCheck = true; hold = false; release?.(); release = null;
  await browser("wait", "--text", "Synthetic status check failed");
  expect(await text()).not.toContain("Invitation status");
  expect(await text()).toContain("Last confirmed status");
  failCheck = false;
  await click("Check invitation status"); await browser("wait", "--text", "Invitation status");
}, 30000);

function releaseCheck() { hold=false;release?.();release=null; }

native("status Check keeps meaningful focus contained while held and after Ready/revoked/used results", async () => {
  for (const [status,width,height] of [["ready",1024,768],["revoked",1280,800],["used",768,1024]] as const) {
    outcome=status;failCheck=false;releaseCheck();
    await browser("set","viewport",String(width),String(height));await fresh("revoke");
    await click("Revoke invitation");await browser("wait","--text","The response was lost.");
    const beforeCheck=requests.length;hold=true;
    const snapshot=await browser("snapshot","-i"),ref=snapshot.split("\n").find(line=>line.includes('button "Check invitation status"')&&!line.includes('[disabled]'))?.match(/ref=(\w+)/)?.[1];
    expect(ref).toBeDefined();await browser("focus","@"+ref);await browser("press","Enter");await browser("wait","--text","Checking invitation status…");
    const focus="(()=>{const e=document.activeElement,d=document.querySelector('.invitation-dialog'),r=e.getBoundingClientRect();return{tag:e.tagName,text:e.tagName==='BODY'?'[BODY]':e.textContent,inside:!!d?.contains(e),open:!!d,guard:e.hasAttribute('data-base-ui-focus-guard'),window:document.hasFocus(),visible:e.matches(':focus-visible'),within:r.top>=-1&&r.bottom<=innerHeight+1&&r.left>=-1&&r.right<=innerWidth+1}})()";
    for(const delay of [0,300,700]){if(delay)await browser("wait",String(delay));expect(await evaluate(focus)).toMatchObject({tag:"H2",text:"Revoke Member invitation?",inside:true,open:true,window:true,visible:true,within:true});}
    for(const key of ["Tab","Shift+Tab","Tab","Escape"]){await browser("press",key);expect(await evaluate(focus)).toMatchObject({tag:"H2",inside:true,open:true,window:true});}
    releaseCheck();await browser("wait","--text","Invitation status");
    expect(await text()).toContain(`Current status: ${status}`);expect(await evaluate("resolved.id")).toBe(reference);
    for(const delay of [0,300,700,2000]){if(delay)await browser("wait",String(delay));expect(await evaluate(focus)).toMatchObject({tag:"H2",text:"Invitation status",inside:true,open:true,window:true,visible:true,within:true});}
    const controls: string[]=await evaluate("(()=>{const a=[...document.querySelectorAll('.invitation-dialog button')].filter(e=>!e.disabled&&e.getClientRects().length);a.forEach((e,i)=>e.dataset.statusKey=String(i));return a.map(e=>e.dataset.statusKey)})()");
    for(const key of ["Tab","Shift+Tab"]){
      await browser("focus",'.invitation-dialog h2');const seen=new Set();const trace=[];
      for(let n=0;n<controls.length+2;n++){
        await browser("press",key);
        // Focus guards redirect on the next animation frame. Wait for that
        // native transition, but let focus on any real outside control fail.
        await browser("wait","--fn","document.activeElement.tagName!=='BODY'&&!document.activeElement.hasAttribute('data-base-ui-focus-guard')","--timeout","1000");
        const state=await evaluate(`({...${focus},key:document.activeElement.dataset.statusKey})`);
        trace.push(state);if(state.key)seen.add(state.key);
      }
      expect(trace.filter(s=>!s.inside&&!s.guard)).toEqual([]);expect(controls.every(key=>seen.has(key))).toBe(true);
    }
    expect(requests.slice(beforeCheck)).toEqual([`GET /api/organizations/org/invitations/${reference}`]);
    await dismissResolvedStatus();
  }
},90_000);

function releaseMutationAck(){holdRevokeAck=false;releaseRevokeAck?.();releaseRevokeAck=null;}
native("native revoke retains focus through lost acknowledgement and read-only recovery without resending",async()=>{
  for(const[width,height]of[[1440,1000],[1024,768],[768,1024]]){
    outcome="ready";commitRevoke=true;revokesCommitted=0;failCheck=false;releaseCheck();releaseMutationAck();
    await browser("set","viewport",String(width),String(height));await fresh("revoke");
    const requestStart=requests.length;holdRevokeAck=true;
    const snapshot=await browser("snapshot","-i"),ref=snapshot.split("\n").find(line=>line.includes('button "Revoke invitation"')&&!line.includes('[disabled]'))?.match(/ref=(\w+)/)?.[1];expect(ref).toBeDefined();await browser("focus","@"+ref);await browser("press","Enter");await browser("wait","--text","Revoking this invitation…");
    const focus="(()=>{const e=document.activeElement,d=document.querySelector('.invitation-dialog'),r=e.getBoundingClientRect();return{tag:e.tagName,text:e.tagName==='BODY'?'[BODY]':e.textContent,inside:!!d?.contains(e),window:document.hasFocus(),visible:e.matches(':focus-visible'),within:r.top>=-1&&r.bottom<=innerHeight+1&&r.left>=-1&&r.right<=innerWidth+1}})()";
    const pending=await evaluate(focus);expect(revokesCommitted).toBe(1);releaseMutationAck();await browser("wait","--text","The response was lost.");
    for(const delay of[0,300,700,2000]){if(delay)await browser("wait",String(delay));expect(await evaluate(focus)).toMatchObject({tag:"H2",text:"Revoke Member invitation?",inside:true,window:true,visible:true,within:true});}
    expect(pending).toMatchObject({tag:"H2",inside:true,window:true});expect(await text()).toContain("Last confirmed status: ready");expect(await evaluate("[...document.querySelectorAll('.invitation-dialog button')].some(b=>(b.getAttribute('aria-label')||b.textContent)==='Revoke invitation')")).toBe(false);
    await browser("press","Tab");expect(await evaluate("(document.activeElement.ariaLabel||document.activeElement.textContent)")).toBe("Check invitation status");await browser("press","Enter");await browser("wait","--text","Invitation status");
    for(const delay of[0,300,700,2000]){if(delay)await browser("wait",String(delay));expect(await evaluate(focus)).toMatchObject({tag:"H2",text:"Invitation status",inside:true,window:true,visible:true,within:true});}
    expect(await text()).toContain("Current status: revoked");expect(await evaluate("resolved.id")).toBe(reference);expect(revokesCommitted).toBe(1);expect(requests.slice(requestStart)).toEqual([`POST /api/organizations/org/invitations/${reference}/revoke`,`GET /api/organizations/org/invitations/${reference}`]);
    await browser("press","Tab");const chosen=await evaluate("document.activeElement.getAttribute('data-slot')||(document.activeElement.ariaLabel||document.activeElement.textContent)");await browser("wait","300");expect(await evaluate("document.activeElement.getAttribute('data-slot')||(document.activeElement.ariaLabel||document.activeElement.textContent)")).toBe(chosen);
    await dismissResolvedStatus();commitRevoke=false;
  }
},90_000);
