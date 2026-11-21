import { beforeAll, afterAll, expect, test } from "bun:test";
import { mkdtemp, rm, symlink } from "node:fs/promises";
import { resolve } from "node:path";
import { build } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";

const enabled = Bun.env.OSSIE_BROWSER_ACCEPTANCE === "1";
const nativeTest = enabled ? test : test.skip;
const session = `ossie-redaction-ui-${crypto.randomUUID().slice(0, 8)}`;
let root: string, evidence: string, server: ReturnType<typeof Bun.serve>;
async function browser(...args: string[]) {
  const p = Bun.spawn(["agent-browser", "--session", session, ...args], { stdout: "pipe", stderr: "pipe" });
  const [out, err, code] = await Promise.all([new Response(p.stdout).text(), new Response(p.stderr).text(), p.exited]);
  if (code) throw Error(err || out);
  return out;
}
async function evaluate(code: string) { return JSON.parse(await browser("eval", "-b", Buffer.from(code).toString("base64"))); }
async function wait(condition: string) { await browser("wait", "--fn", condition); }
async function click(name: string) {
  await browser("get", "text", "body");
  await browser("find", "role", "button", "click", "--name", name, "--exact");
}
const canUse = '!!document.querySelector("button[aria-label=\\"Use redacted copy\\"]:enabled")';

beforeAll(async () => {
  if (!enabled) return;
  root = await mkdtemp("/tmp/ossie-capture-redaction-ui-");
  evidence = await mkdtemp("/tmp/ossie-capture-redaction-evidence-");
  await symlink(resolve("apps/extension/node_modules"), `${root}/node_modules`);
  const repo = resolve(".");
  await Bun.write(`${root}/fixture.tsx`, `import React,{useState} from '${repo}/apps/extension/node_modules/react/index.js';
import {createRoot} from '${repo}/apps/extension/node_modules/react-dom/client.js';
import {flushSync} from '${repo}/apps/extension/node_modules/react-dom/index.js';
import {CaptureRedaction} from '${repo}/apps/extension/src/CaptureRedaction.tsx';
import {CaptureReview} from '${repo}/apps/extension/src/CaptureReview.tsx';
import {canonicalCaptureRedactionProposal} from '${repo}/packages/shared/src/index.ts';
import '${repo}/packages/ui/src/styles/globals.css';
const id=n=>'01K6M00000000000000000000'+n;
const op='abcdef01-2345-0000-0000-123456789abc', oldOp='abcdef01-2345-0000-0000-123456789abd';
const proposal={actionId:id(6),sourceAssetId:id(7),region:{x:.2,y:.2,width:.3,height:.2},confirmation:true};
const canvas=document.createElement('canvas');canvas.width=100;canvas.height=80;
const ctx=canvas.getContext('2d');ctx.fillStyle='#fafaff';ctx.fillRect(0,0,100,80);ctx.fillStyle='#1f0f4d';ctx.fillText('Source image',5,15);
const original={dataUrl:canvas.toDataURL(),source:{width:100,height:80},previewDimensions:{width:100,height:80}};
ctx.fillStyle='black';ctx.fillRect(20,16,30,16);const derivative=canvas.toDataURL();
const thumbnail=document.createElement('canvas');thumbnail.width=480;thumbnail.height=320;thumbnail.getContext('2d').fillRect(30,30,100,60);
const baseline=()=>({scope:{instanceId:id(1),origin:'http://localhost:4301',instanceLabel:'Ossie local',actorId:id(2),organizationId:id(3),organizationName:'Fact Book',projectId:id(4),projectName:'Wikipedia guides',kind:'document'},session:{id:id(5),state:'paused',revision:4,confirmedCount:4,contentId:null},status:'reviewing',pending:false,finishUnknown:false,error:null,shortcut:null,saved:null,redaction:{pending:{operationId:op,proposal},results:[]}});
const connection={instance:{id:id(1),origin:'http://localhost:4301',protocolMajor:1},user:{id:id(2)},sessionExpiresAt:'2099-01-01T00:00:00.000Z'};
const captureAction={id:id(6),assetId:id(7),sequence:1,instruction:'Open the menu',pageTitle:'Example page',sourceUrl:'https://example.com',viewport:{width:100,height:80},click:{x:.5,y:.5},capturedAt:'2026-10-08T00:00:00.000Z'};
const f=window.fixture={log:[],selected:[],cancelled:0,denied:0,binding:'original',mode:'ready',state:baseline()};
async function receipt(operationId=op) {
 const bytes=new TextEncoder().encode(canonicalCaptureRedactionProposal({captureSessionId:id(5),...proposal}));
 const hash=await crypto.subtle.digest('SHA-256',bytes);
 return {operationId,captureSessionId:id(5),actionId:id(6),sourceAssetId:id(7),assetId:id(8),proposalDigest:Array.from(new Uint8Array(hash),b=>b.toString(16).padStart(2,'0')).join(''),
  width:f.mode==='restart'?1001:100,height:f.mode==='restart'?667:80,createdAt:'2026-10-08T00:00:00.000Z'};
}
const response=()=>({ok:true,data:structuredClone(f.state)});
async function result(){
 const results=f.mode==='absent'?[await receipt(oldOp)]:[await receipt()];
 f.state.redaction={pending:null,results};
 return response();
}
window.chrome={runtime:{sendMessage:async message=>{
 f.log.push(message.action);
 if(message.action==='captureCheckRedaction'){
   if(f.mode==='check403')return{ok:false,status:403,error:'Private denial'};
   if(f.mode==='checkHeld')return new Promise(resolve=>f.releaseCheck=async()=>resolve(await result()));
   if(f.mode==='failed')return{ok:false,error:'Private error'};
   return result();
 }
 if(message.action==='capturePreview'){
   if(!message.redactionOperationId)return {ok:true,data:{dataUrl:original.dataUrl,source:original.source}};
   if(f.mode==='preview403')return{ok:false,status:403,error:'Private denial'};
   if(f.mode==='previewHeld')return new Promise(resolve=>f.releasePreview=()=>resolve({ok:false,status:403,error:'Private denial'}));
   return {ok:true,data:{dataUrl:f.mode==='restart'?thumbnail.toDataURL():derivative,
      source:{width:f.mode==='mismatch'?99:f.mode==='restart'?1001:100,height:f.mode==='restart'?667:80}}};
 }
 if(message.action==='captureActions')return {ok:true,data:{items:[captureAction],total:1,totalAll:1,page:1,pageSize:25}};
 if(message.action==='captureState')return response();
 throw Error('Unexpected command');
}}};
const root=createRoot(document.getElementById('root'));
function App(){const[state,setState]=useState(f.state);
 if(f.mode==='capture-review')return <CaptureReview capture={state} connection={connection} disabled={false}
   onFinish={()=>{}} onBack={()=>{}} onCheckRedaction={()=>{}} onError={()=>{}} onState={setState}/>;
 return <>
 <header>Ossie · synthetic broker fixture</header><p>Ossie local · Fact Book · Wikipedia guides</p>
 <CaptureRedaction binding={f.binding} capture={state} action={{actionId:id(6),sourceAssetId:id(7),altText:'Captured source'}}
  original={f.mode==='restart'?null:original} disabled={false} initialReceipt={f.known}
  onState={s=>{f.state=s;setState(s)}} onSelect={r=>f.selected.push(r)} onCancel={()=>f.cancelled++} onAccessLost={()=>f.denied++}/>
</>;}
f.reset=async(mode='ready')=>{
 flushSync(()=>root.render(null));f.log=[];f.selected=[];f.cancelled=0;f.denied=0;f.mode=mode;f.known=null;f.state=baseline();
 if(mode==='previously-created'){f.known=await receipt();f.state.redaction={pending:null,results:[f.known]};}
 if(mode==='capture-review'){f.state.redaction={pending:null,results:[]};f.state.session.confirmedCount=1;}
 f.binding='original';flushSync(()=>root.render(<App/>));
};
f.replace=()=>{f.binding='replacement';flushSync(()=>root.render(<App/>));};
f.reset();`);
  await Bun.write(`${root}/index.html`, '<!doctype html><html data-ossie-theme="ossie-pop"><head><style>body{margin:0;padding:12px;max-width:420px;font-family:var(--font-body);color:var(--foreground);background:var(--background)}header{font-weight:bold;margin-bottom:12px}p{margin:12px 0}</style></head><body><div id="root"></div><script type="module" src="/fixture.tsx"></script></body></html>');
  await build({ configFile: false, root, logLevel: "warn", plugins: [react(), tailwindcss()], resolve: { alias: {
    react: resolve("apps/extension/node_modules/react"), "react-dom": resolve("apps/extension/node_modules/react-dom"),
  } }, build: { outDir: `${root}/dist` } });
  server = Bun.serve({ hostname: "127.0.0.1", port: 0, async fetch(req) {
    const path = new URL(req.url).pathname, file = Bun.file(`${root}/dist${path === "/" ? "/index.html" : path}`);
    return await file.exists() ? new Response(file) : new Response("Not found", { status: 404 });
  } });
  console.info(`Synthetic capture redaction recovery fixture: ${server.url.href}; screenshots: ${evidence}`);
  await browser("open", server.url.href);
  await wait('document.body.textContent.includes("Check redaction status")');
}, 60000);
afterAll(async () => {
  if (!enabled) return;
  try { await browser("close"); } finally { server?.stop(true); if (root) await rm(root, { recursive: true, force: true }); }
});
async function reset(mode = "ready") { await evaluate(`(async()=>{await fixture.reset(${JSON.stringify(mode)});return null;})()`); }

nativeTest("ordinary capture review does not offer redaction creation", async () => {
  await reset("capture-review");
  await wait("document.querySelector('.capture-preview')?.naturalWidth === 100");
  const labels = await evaluate("[...document.querySelectorAll('button')].map(button => button.getAttribute('aria-label') ?? button.textContent)");
  expect(labels).toContain("Annotate screenshot");
  expect(labels.filter((label: string) => /redac/i.test(label))).toEqual([]);
}, 30000);

nativeTest("a previously pending copy offers Check and explicit Use at both widths", async () => {
  for (const width of [420, 320]) {
    await browser("set", "viewport", String(width), "844");
    await reset();
    const geometry = await evaluate(`(() => {
      const stage = document.querySelector('.crop-stage').getBoundingClientRect();
      const fill = document.querySelector('.crop-redaction-fill'), box = fill.getBoundingClientRect();
      return { background: getComputedStyle(fill).backgroundColor, region: [(box.x-stage.x)/stage.width,
        (box.y-stage.y)/stage.height, box.width/stage.width, box.height/stage.height] };
    })()`);
    expect(geometry.background).toBe("rgb(0, 0, 0)");
    geometry.region.forEach((value: number, index: number) => expect(value).toBeCloseTo([.2, .2, .3, .2][index]!, 3));
    expect(await evaluate("document.querySelector('.capture-redaction').textContent")).not.toMatch(/Selected area|source pixel|%/);
    expect(await evaluate("document.querySelector('.capture-redaction-actions').querySelectorAll('button').length")).toBe(1);
    await browser("screenshot", `${evidence}/check-${width}.png`);
    await click("Check redaction status");
    await wait(canUse);
    expect(await evaluate("fixture.selected.length")).toBe(0);
    expect(await evaluate("document.activeElement?.textContent")).toBe("Redacted copy ready");
    const positions = await evaluate(`(() => {
      const actions = document.querySelector('.capture-redaction-actions').getBoundingClientRect();
      const keep = document.querySelector('[aria-label="Keep original"]').getBoundingClientRect();
      const approve = document.querySelector('[aria-label="Use redacted copy"]').getBoundingClientRect();
      return [keep.left === actions.left, approve.right === actions.right, document.documentElement.scrollWidth <= innerWidth];
    })()`);
    expect(positions).toEqual([true, true, true]);
    await browser("screenshot", `${evidence}/ready-${width}.png`);
    await click("Use redacted copy");
    expect(await evaluate("fixture.selected.length")).toBe(1);
    expect(await evaluate("fixture.log")).toEqual(["captureCheckRedaction", "capturePreview"]);
  }
}, 30000);

nativeTest("restart can show a verified fit-inside copy without the original preview", async () => {
  await reset("restart");
  expect(await evaluate("document.querySelector('.crop-stage')===null")).toBe(true);
  await click("Check redaction status");
  await wait(canUse);
  expect(await evaluate("document.querySelector('.capture-redaction-preview').naturalWidth")).toBe(480);
  await click("Use redacted copy");
  expect(await evaluate("fixture.selected[0].width")).toBe(1001);
  expect(await evaluate("fixture.selected[0].height")).toBe(667);
}, 30000);

nativeTest("a previously created copy can be inspected and kept or applied without creating another", async () => {
  await reset("previously-created");
  await wait(canUse);
  await click("Keep original");
  expect(await evaluate("fixture.cancelled")).toBe(1);
  expect(await evaluate("fixture.log")).toEqual(["capturePreview"]);
}, 30000);

nativeTest("confirmed absence does not reopen creation or substitute an older same-area copy", async () => {
  await reset("absent");
  await click("Check redaction status");
  await wait('document.body.textContent.includes("Copy wasn’t created")');
  expect(await evaluate("document.querySelector('.capture-redaction-actions').querySelectorAll('button').length")).toBe(1);
  await click("Back to review");
  expect(await evaluate("fixture.log")).toEqual(["captureCheckRedaction"]);
  expect(await evaluate("fixture.selected.length")).toBe(0);
}, 30000);

nativeTest("an unknown Check keeps retry available without starting another copy", async () => {
  await reset("failed");
  await click("Check redaction status");
  await wait('document.body.textContent.includes("Try checking again")');
  expect(await evaluate("fixture.log")).toEqual(["captureCheckRedaction"]);
  expect(await evaluate("fixture.selected.length")).toBe(0);
  expect(await evaluate("document.querySelector('.capture-redaction-actions').querySelectorAll('button').length")).toBe(1);
}, 30000);

nativeTest("an incompatible derivative requires a verified preview before Use", async () => {
  await reset("mismatch");
  await click("Check redaction status");
  await wait('document.body.textContent.includes("Retry the preview")');
  expect(await evaluate(canUse)).toBe(false);
  await evaluate("fixture.mode='ready'");
  await click("Retry copy preview");
  await wait(canUse);
  expect(await evaluate("fixture.log")).toEqual(["captureCheckRedaction", "capturePreview", "capturePreview"]);
}, 30000);

for (const mode of ["check403", "preview403"]) nativeTest(`${mode} immediately hides private pixels and requests recovery`, async () => {
  await reset(mode);
  await click("Check redaction status");
  await wait("fixture.denied===1");
  expect(await evaluate("document.querySelectorAll('.capture-redaction img').length")).toBe(0);
  expect(await evaluate("document.querySelectorAll('.capture-redaction button').length")).toBe(0);
  expect(await evaluate("fixture.log.includes('captureState')")).toBe(true);
}, 30000);

nativeTest("late legacy Check data cannot affect a changed capture", async () => {
  await reset("checkHeld");
  await click("Check redaction status");
  await wait("!!fixture.releaseCheck");
  await evaluate("(async()=>{fixture.replace();await fixture.releaseCheck();return null;})()");
  expect(await evaluate("fixture.log")).toEqual(["captureCheckRedaction"]);
  expect(await evaluate(canUse)).toBe(false);
}, 30000);

nativeTest("a retired preview denial does not affect the new capture context", async () => {
  await reset("previewHeld");
  await click("Check redaction status");
  await wait("!!fixture.releasePreview");
  await evaluate("fixture.replace();fixture.releasePreview()");
  expect(await evaluate("fixture.denied")).toBe(0);
  expect(await evaluate(canUse)).toBe(false);
}, 30000);
