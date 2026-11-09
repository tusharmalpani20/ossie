import { afterAll, beforeAll, expect, test } from "bun:test";
import { mkdtemp, rm, symlink } from "node:fs/promises";
import { resolve } from "node:path";
import { build } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";
import { buildBlankDraft } from "@ossie/shared";
import { runFreshSourceProcess } from "./fresh-source-process";

// Real responsive inspector, shared Dialog and native focusable controls.
// The publication-review handoff mirrors the reported repair entry; no API or
// test callback supplies keyboard containment.
const enabled = Bun.env.OSSIE_BROWSER_ACCEPTANCE === "1", native = enabled ? test : test.skip;
const session = `ossie-inspector-trap-${crypto.randomUUID().slice(0, 8)}`;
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

beforeAll(async()=>{
 if(!enabled)return;root=await mkdtemp('/tmp/ossie-inspector-trap-');await symlink(resolve('apps/portal/node_modules'),`${root}/node_modules`);
 await Bun.write(`${root}/fixture.tsx`, `import React,{useRef,useState}from'react';import{createRoot}from'react-dom/client';
import{DraftEditorInspector}from'${resolve('apps/portal/src/DraftEditorInspector.tsx')}';import{Dialog,DialogContent,DialogTitle,DialogDescription}from'@ossie/ui/components/dialog';import{Button}from'@ossie/ui/components/button';import{Input}from'@ossie/ui/components/input';import{Select,SelectContent,SelectItem,SelectTrigger,SelectValue}from'@ossie/ui/components/select';import'${resolve('packages/ui/src/styles/globals.css')}';import'${resolve('apps/portal/src/workspace.css')}';import'${resolve('apps/portal/src/draft-editor.css')}';import'${resolve('apps/portal/src/demo-draft-editor.css')}';
function App(){const[open,setOpen]=useState(false),[review,setReview]=useState(false),[value,setValue]=useState('Synthetic Guide'),[destination,setDestination]=useState('first'),trigger=useRef(null);return <main><h2 id="demo-selected-heading" tabIndex={-1}>Source Screen</h2><Button ref={trigger} onClick={()=>setOpen(true)}>Edit details</Button><Button onClick={()=>setReview(true)}>Review publication</Button><div role="region" tabIndex={0} aria-label="Screen stage viewport" style={{height:500}}><Button>Guide1: Synthetic Guide</Button><div role="region" tabIndex={0} aria-label="Guide instruction: Synthetic Guide">Saved Guide instruction</div></div><DraftEditorInspector kind="demo" title="Guide details" open={open} suspended={false} onOpenChange={setOpen} trigger={trigger} keepMounted><label htmlFor="guide-title">Title<Input id="guide-title" value={value} onChange={e=>setValue(e.target.value)}/></label><label htmlFor="guide-body">Instruction<textarea id="guide-body" defaultValue="Synthetic instruction"/></label>{Array.from({length:10},(_,i)=><label key={i}>Guide field {i+1}<Input id={'field-'+i} defaultValue="50"/></label>)}<label id="destination-label">Guide destination</label><Select items={[{value:"first",label:"First Chapter"},{value:"second",label:"Second Chapter"}]} value={destination} onValueChange={setDestination}><SelectTrigger id="inspector-destination" aria-labelledby="destination-label"><SelectValue/></SelectTrigger><SelectContent><SelectItem value="first">First Chapter</SelectItem><SelectItem value="second">Second Chapter</SelectItem></SelectContent></Select><Button disabled>Apply destination</Button><Button>Delete Guide</Button></DraftEditorInspector><Dialog open={review} onOpenChange={setReview}><DialogContent><DialogTitle>Review Demo publication</DialogTitle><DialogDescription>Guide destination is unavailable.</DialogDescription><Button onClick={()=>{setReview(false);setOpen(true)}}>Fix Guide destination</Button></DialogContent></Dialog></main>};createRoot(document.getElementById('root')).render(<App/>);`);
 await Bun.write(`${root}/index.html`,'<html><body><div id="root"></div><script type="module" src="/fixture.tsx"></script></body></html>');
 await build({configFile:false,root,logLevel:'warn',plugins:[react(),tailwindcss()],resolve:{alias:{react:resolve('apps/portal/node_modules/react'),'react-dom':resolve('apps/portal/node_modules/react-dom'),tailwindcss:resolve('apps/portal/node_modules/tailwindcss')}},build:{outDir:`${root}/dist`}});
 server=Bun.serve({hostname:'127.0.0.1',port:0,async fetch(req){const path=new URL(req.url).pathname,file=Bun.file(`${root}/dist${path.startsWith('/assets/')?path:'/index.html'}`);return await file.exists()?new Response(file):new Response('Not found',{status:404});}});
},60_000);
afterAll(async()=>{if(!enabled)return;try{if(started)await browser('close');}finally{server?.stop(true);if(root)await rm(root,{recursive:true,force:true});}});
async function activate(name:string){const snapshot=await browser('snapshot','-i');const ref=snapshot.split('\n').find(line=>line.includes(`button ${JSON.stringify(name)}`)&&!line.includes('[disabled]'))?.match(/ref=(\w+)/)?.[1];expect(ref).toBeDefined();await browser('focus','@'+ref);await browser('press','Enter');}
const focusState="(()=>{const e=document.activeElement,d=document.querySelector('.document-editor-inspector-sheet[role=dialog]');return{tag:e.tagName,id:e.id,name:e.getAttribute('aria-label')||e.textContent?.slice(0,80),inside:!!d?.contains(e),open:!!d,window:document.hasFocus(),visibility:document.visibilityState,guard:e.hasAttribute('data-base-ui-focus-guard')}})()";
native('Guide-sized inspector contains settled forward/reverse Tab after repair handoff and returns on Escape',async()=>{
 for(const[width,height]of[[390,844],[640,800]]){
  await browser('set','viewport',String(width),String(height));await browser('open',server.url.origin);await wait("!!document.querySelector('#demo-selected-heading')");await focusWindow();await activate('Review publication');await activate('Fix Guide destination');await wait("!!document.querySelector('.document-editor-inspector-sheet[role=dialog]')");await browser('wait','350');
  await browser('focus','#guide-title');await browser('press','Tab');await browser('press','Shift+Tab');
  const trace=[];for(const key of['Tab','Shift+Tab'])for(let n=0;n<18;n++){await browser('press',key);await browser('wait','80');trace.push({key,...await evaluate(focusState)});}
  console.info(JSON.stringify({width,trace}));expect(trace.filter(s=>!s.guard&&!s.inside)).toEqual([]);expect(trace.every(s=>s.open&&s.window)).toBe(true);
  await browser('focus','#inspector-destination');await browser('press','Space');await wait("document.activeElement.getAttribute('role')==='option'");await browser('press','ArrowDown');await browser('press','Enter');await wait("document.activeElement.id==='inspector-destination'");expect(await evaluate("document.querySelector('#inspector-destination').textContent")).toContain('Second Chapter');
  await browser('fill','#guide-title','Retained Guide proposal');await browser('press','Escape');await wait("!document.querySelector('.document-editor-inspector-sheet[role=dialog]')");expect(await evaluate('document.activeElement.id')).toBe('demo-selected-heading');await activate('Edit details');await wait("!!document.querySelector('.document-editor-inspector-sheet[role=dialog]')");expect(await evaluate("document.querySelector('#guide-title').value")).toBe('Retained Guide proposal');await activate('Close Guide details');await wait("!document.querySelector('.document-editor-inspector-sheet[role=dialog]')");
 }
},120_000);
