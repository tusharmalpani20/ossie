import { afterAll, beforeAll, expect, test } from 'bun:test';
import { mkdtemp, rm, symlink } from 'node:fs/promises';
import { resolve } from 'node:path';
import { build } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';

// Exercise the actual focused player with portrait, wide and cropped captures.
const enabled = Bun.env.OSSIE_BROWSER_ACCEPTANCE === '1';
const nativeTest = enabled ? test : test.skip;
const session = `ossie-mixed-playback-${crypto.randomUUID().slice(0, 8)}`;
let root: string, server: ReturnType<typeof Bun.serve>;
async function browser(...args: string[]) {
  const proc = Bun.spawn(['agent-browser', '--session', session, ...args], { stdout: 'pipe', stderr: 'pipe' });
  const [out, err, code] = await Promise.all([new Response(proc.stdout).text(), new Response(proc.stderr).text(), proc.exited]);
  if (code) throw Error(err || out);
  return out;
}
async function evaluate(code: string) {
  return JSON.parse(await browser('eval', '-b', Buffer.from(code).toString('base64')));
}
beforeAll(async () => {
  if (!enabled) return;
  root = await mkdtemp('/tmp/ossie-mixed-playback-109-');
  await symlink(resolve('apps/portal/node_modules'), `${root}/node_modules`);
  const repo = resolve('.'), entry = `${root}/fixture.tsx`;
  await Bun.write(entry, `import React from '${repo}/apps/portal/node_modules/react/index.js';
import {createRoot} from '${repo}/apps/portal/node_modules/react-dom/client.js';
import '${repo}/packages/ui/src/styles/globals.css';
import '${repo}/apps/portal/src/workspace.css';
import '${repo}/apps/portal/src/draft-editor.css';
import '${repo}/apps/portal/src/demo-draft-editor.css';
import {DemoPlayback} from '${repo}/apps/portal/src/DemoPlayback.tsx';
import {buildCaptureDraft,createId} from '${repo}/packages/shared/src/index.ts';
const draft=buildCaptureDraft('demo','Review the stock transfer','',[
  ['Stock available',620,670],['Confirm the transfer',1280,420],['Check the status',1200,500]
].map(([instruction,width,height],i)=>({
  instruction,width,height,assetId:createId(),altText:instruction,sourceUrl:null,click:{x:.8,y:.7}
}))).canonical;
const [portrait,wide,cropped]=draft.chapters[0].screens;
portrait.overlays=[];
wide.overlays[0].title='Check the two rows and confirm the number of crates before dispatch.';
cropped.crop={x:.1,y:.1,width:.75,height:.8};
cropped.overlays=[{type:'cta',id:createId(),title:'Finish transfer',accessibleText:'Finish transfer',
 trigger:'click',enabled:true,style:'primary',destination:{type:'finish'},rect:{x:.69,y:.35,width:.24,height:.18}}];
window.fetch=async url=>{
  const screen=draft.chapters[0].screens.find(s=>url.endsWith(s.assetId));
  return Response.json({asset:{id:screen.assetId,width:screen.width,height:screen.height,projectId:'project',mimeType:'image/png'}});
};
createRoot(document.getElementById('root')).render(
  <main className="demo-private-preview" style={{maxWidth:960,padding:16}}>
    <DemoPlayback draft={draft} verified projectId="project" snapshotKey="one" focusedPreview
      onFailure={async()=>false} onClose={()=>{}} />
  </main>
);`);
  await Bun.write(`${root}/index.html`, '<!doctype html><html><body><div id="root"></div><script type="module" src="/fixture.tsx"></script></body></html>');
  await build({ configFile: false, root, logLevel: 'warn', plugins: [react(), tailwindcss()], resolve: { alias: {
    react: resolve('apps/portal/node_modules/react'), 'react-dom': resolve('apps/portal/node_modules/react-dom'), tailwindcss: resolve('apps/portal/node_modules/tailwindcss'),
  } }, build: { outDir: `${root}/dist` } });
  server = Bun.serve({ hostname: '127.0.0.1', port: 0, async fetch(req) {
    const path = new URL(req.url).pathname;
    if (path.endsWith('/original')) {
      const svg = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1280 420"><rect width="1280" height="420" fill="#fff"/><g font-family="sans-serif" fill="#20124e" font-size="24"><text x="44" y="65" font-weight="bold">Items in this transfer</text><rect x="44" y="100" width="1190" height="65" fill="#eeebff"/><text x="62" y="143">Item</text><text x="720" y="143">Quantity</text><text x="62" y="211">Warehouse stock</text><text x="720" y="211">20 packs</text><text x="62" y="274">Returnable crates</text><text x="720" y="274">2 crates</text></g></svg>';
      return new Response(svg, {headers:{'content-type':'image/svg+xml'}});
    }
    const file = Bun.file(`${root}/dist${path === '/' ? '/index.html' : path}`);
    return await file.exists() ? new Response(file) : new Response('Not found', { status: 404 });
  } });
  await browser('open', server.url.href);
  await browser('wait', '--text', 'Review the stock transfer');
}, 60000);
afterAll(async () => {
  if (!enabled) return;
  try { await browser('close'); } finally { server?.stop(true); if (root) await rm(root, { recursive: true, force: true }); }
  console.info('Closed synthetic mixed playback browser, listener and temporary files.');
});
async function click(name: string) { await browser('find', 'role', 'button', 'click', '--name', name, '--exact'); }
nativeTest('mixed capture sizes use available width, keep navigation stable and fit the cropped label', async () => {
  await browser('set','viewport','1265','712');
  const measure = async (alt: string) => {
    await browser('wait','--fn', `document.querySelector('img[alt="${alt}"]')?.naturalWidth > 0`);
    return evaluate(`(() => {
      const bounds = selector => document.querySelector(selector).getBoundingClientRect();
      const image=bounds('.demo-screen-image');
      return {width:image.width, height:image.height, navigation:bounds('.demo-preview-navigation').top};
    })()`);
  };
  const portrait=await measure('Stock available');
  await click('Skip Screen');
  const wide=await measure('Confirm the transfer');
  await browser('wait','--fn',"!!document.querySelector('.demo-guide-bubble')");
  await click('Move instructions below screenshot');
  const instructionPosition = () => evaluate(`(() => {
    const bubble=document.querySelector('.demo-guide-bubble');
    const copy=document.querySelector('.demo-preview-instruction-copy');
    return { onImage:getComputedStyle(bubble).visibility==='visible',
      below:copy.offsetHeight>0 && copy.textContent===bubble.textContent };
  })()`);
  expect(await instructionPosition()).toEqual({onImage:false, below:true});
  expect((await measure('Confirm the transfer')).navigation).toBeCloseTo(wide.navigation, 0);
  await click('Show instructions on screenshot');
  expect(await instructionPosition()).toEqual({onImage:true, below:false});
  await click('Skip Screen');
  await measure('Check the status');
  await browser('wait','--fn',"!!document.querySelector('.demo-cta-button span')?.style.translate");
  expect(wide.width).toBeGreaterThan(900);
  expect(portrait.width).toBeLessThan(400);
  expect(wide.navigation).toBeCloseTo(portrait.navigation, 0);
  expect(await evaluate(`(() => {
    const image=document.querySelector('.demo-screen-image').getBoundingClientRect();
    const label=document.querySelector('.demo-cta-button span').getBoundingClientRect();
    return label.right <= image.right && label.left >= image.left && label.top >= image.top && label.bottom <= image.bottom;
  })()`)).toBe(true);
  await browser('set','viewport','320','660');
  await browser('wait','--fn', "!!document.querySelector('.demo-cta-anchor[data-label-clipped]')");
  expect(await evaluate(`document.querySelector('.demo-preview-cta-action')?.innerText`)).toContain('Finish transfer');
  expect(await evaluate(`!!document.querySelector('.demo-cta-compact')`)).toBe(true);
  expect(await evaluate(`document.querySelector('.demo-cta-anchor').offsetWidth`)).toBe(44);
  expect(await evaluate(`(() => {
    const bounds=document.querySelector('.demo-preview-guide-action').getBoundingClientRect();
    return bounds.width >= 44 && bounds.height >= 44 && document.documentElement.scrollWidth <= innerWidth;
  })()`)).toBe(true);
  await browser('set','viewport','1265','712');
  await browser('wait','--fn', "!document.querySelector('.demo-cta-anchor[data-label-clipped]')");
  await browser('click','.demo-cta-button');
  await browser('wait','--text','Demo complete');
}, 60000);
