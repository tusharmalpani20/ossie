import { afterAll, beforeAll, expect, test } from "bun:test";
import { mkdtemp, rm, symlink } from "node:fs/promises";
import { resolve } from "node:path";
import { build } from "vite";
import react from "@vitejs/plugin-react";
import { getBrandAsset, type BrandTheme } from "@ossie/brand";
import { runFreshSourceProcess } from "./fresh-source-process";

// Real React components and media emulation, without database or Organization mutations.
const enabled = Bun.env.OSSIE_BROWSER_ACCEPTANCE === "1", native = enabled ? test : test.skip;
const session = `ossie-brand-theme-${crypto.randomUUID().slice(0, 8)}`;
let root: string, server: ReturnType<typeof Bun.serve>, started = false;
async function browser(...args: string[]) {
  started = true;
  const result = await runFreshSourceProcess({
    command: ["agent-browser", "--session", session, ...args], cwd: resolve("."),
    env: { PATH: Bun.env.PATH ?? "" }, deadlineMs: 30_000, maxBytes: 1024 * 1024,
  });
  if (result.exit) throw new Error(result.stderr || result.stdout);
  return result.stdout;
}
async function evaluate(code: string) {
  return JSON.parse(await browser("eval", "-b", Buffer.from(code).toString("base64")));
}
async function waitFor(code: string) { await browser("wait", "--fn", code); }
async function open() {
  await browser("open", server.url.href);
  await browser("wait", "--text", "Brand theme fixture");
  await waitFor("Array.from(document.images).every(image=>image.complete&&image.naturalWidth>0)");
}
async function theme(id: string, value: string | null) {
  await evaluate(`(()=>{const element=document.getElementById(${JSON.stringify(id)});${value === null
    ? "element.removeAttribute('data-ossie-theme')" : `element.setAttribute('data-ossie-theme',${JSON.stringify(value)})`};return true})()`);
}
async function imageTheme(id: string, value: string) {
  await waitFor(`document.getElementById(${JSON.stringify(id)}).dataset.ossieBrand===${JSON.stringify(value)}`);
}
async function favicon(value: string) {
  const expected = getBrandAsset({ kind: "favicon", theme: value as BrandTheme });
  await waitFor(`document.querySelector('link[rel="icon"]').getAttribute('href')===${JSON.stringify(expected)}`);
}

beforeAll(async () => {
  if (!enabled) return;
  root = await mkdtemp("/tmp/ossie-brand-theme-");
  await symlink(resolve("apps/portal/node_modules"), `${root}/node_modules`);
  await Bun.write(`${root}/fixture.tsx`, `
import React,{useState} from 'react';import {createRoot} from 'react-dom/client';
import {OssieIcon,OssieMascot,BrandFavicon} from '${resolve("packages/brand/src/components.tsx")}';
function App(){const [reader,setReader]=useState(false);return <main id="scope" data-ossie-theme="ossie-pop">
<h1>Brand theme fixture</h1><BrandFavicon/><OssieIcon id="inherited" label="Workspace Ossie"/>
<section id="preview" data-ossie-theme="confetti"><OssieIcon id="nested"/><OssieMascot id="repeated-one" state="thinking" animated/><OssieMascot id="repeated-two" state="thinking" animated/>
<OssieIcon id="explicit" theme="quiet-current"/></section>
<button onClick={()=>setReader(value=>!value)}>Toggle reader</button>
{reader&&<section id="reader" data-ossie-theme="citrus-field"><BrandFavicon/><OssieIcon id="reader-icon"/></section>}
</main>}createRoot(document.getElementById('root')).render(<App/>);
`);
  await Bun.write(`${root}/index.html`, '<!doctype html><html><head><title>Brand fixture</title><link rel="icon" href="data:,"></head><body><div id="root"></div><script type="module" src="/fixture.tsx"></script></body></html>');
  await build({ configFile: false, root, logLevel: "warn", plugins: [react()],
    resolve: { alias: { react: resolve("apps/portal/node_modules/react"), "react-dom": resolve("apps/portal/node_modules/react-dom") } },
    build: { outDir: `${root}/dist` },
  });
  server = Bun.serve({ hostname: "127.0.0.1", port: 0, async fetch(request) {
    const path = new URL(request.url).pathname;
    const file = Bun.file(`${root}/dist${path === "/" ? "/index.html" : path}`);
    return await file.exists() ? new Response(file) : new Response("Not found", { status: 404 });
  } });
}, 60_000);
afterAll(async () => {
  if (!enabled) return;
  try { if (started) await browser("close"); }
  finally { server?.stop(true); if (root) await rm(root, { recursive: true, force: true }); }
});

native("nearest theme updates dynamically while nested and explicitly selected themes stay independent", async () => {
  await open();
  await imageTheme("inherited", "ossie-pop");
  await imageTheme("nested", "confetti");
  await imageTheme("explicit", "quiet-current");
  await theme("scope", "atelier");
  await imageTheme("inherited", "atelier");
  await imageTheme("nested", "confetti");
  await imageTheme("explicit", "quiet-current");
  await theme("preview", "midnight-signal");
  await imageTheme("nested", "midnight-signal");
  await imageTheme("explicit", "quiet-current");
  await theme("preview", null);
  await imageTheme("nested", "atelier");
  await imageTheme("repeated-one", "atelier");
  await imageTheme("repeated-two", "atelier");
  expect(await evaluate("document.getElementById('inherited').alt")).toBe("Workspace Ossie");
  expect(await evaluate("document.getElementById('nested').getAttribute('aria-hidden')")).toBe("true");
}, 60_000);

native("reader favicon ownership survives workspace theme changes and restores the latest workspace icon on close", async () => {
  await open(); await favicon("ossie-pop");
  await browser("snapshot", "-i");
  await browser("find", "role", "button", "click", "--name", "Toggle reader", "--exact");
  await imageTheme("reader-icon", "citrus-field"); await favicon("citrus-field");
  await theme("scope", "atelier"); await imageTheme("inherited", "atelier");
  await favicon("citrus-field");
  await theme("reader", "quiet-current"); await favicon("quiet-current");
  await browser("snapshot", "-i");
  await browser("find", "role", "button", "click", "--name", "Toggle reader", "--exact");
  await waitFor("!document.getElementById('reader-icon')");
  await favicon("atelier");
}, 60_000);

native("repeated animated artwork stays isolated and reduced-motion switches actual image sources to static and back", async () => {
  await open();
  await browser("set", "media", "light");
  await waitFor("!matchMedia('(prefers-reduced-motion: reduce)').matches");
  await waitFor("document.getElementById('repeated-one').dataset.ossieAnimated==='true'");
  const motion = getBrandAsset({ kind: "state", theme: "confetti", state: "thinking", animated: true });
  const still = getBrandAsset({ kind: "state", theme: "confetti", state: "thinking" });
  expect(await evaluate("document.getElementById('repeated-one').getAttribute('src')")).toBe(motion);
  expect(await evaluate("document.getElementById('repeated-two').getAttribute('src')")).toBe(motion);
  expect(await evaluate("document.querySelectorAll('svg,style').length")).toBe(0);
  await browser("set", "media", "light", "reduced-motion");
  await waitFor("matchMedia('(prefers-reduced-motion: reduce)').matches&&document.getElementById('repeated-one').dataset.ossieAnimated==='false'");
  expect(await evaluate("document.getElementById('repeated-one').getAttribute('src')")).toBe(still);
  expect(await evaluate("document.getElementById('repeated-two').getAttribute('src')")).toBe(still);
  await browser("set", "media", "light");
  await waitFor("document.getElementById('repeated-one').dataset.ossieAnimated==='true'");
  expect(await evaluate("document.getElementById('repeated-one').getAttribute('src')")).toBe(motion);
  await waitFor("Array.from(document.images).every(image=>image.complete&&image.naturalWidth>0)");
}, 60_000);
