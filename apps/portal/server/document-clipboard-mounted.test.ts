import { expect, test } from 'bun:test';
import { chromium, type Page } from 'playwright-core';
import sharp from 'sharp';
import { build } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import { resolve } from 'node:path';

// Mount the real body, screenshot flow and uploader. Browser requests never leave this fixture.
const entry = `
import '../../../packages/ui/src/styles/globals.css';
import React, {useRef, useState} from 'react';
import {createRoot} from 'react-dom/client';
import * as Y from 'yjs';
import {ySyncPluginKey} from '@tiptap/y-tiptap';
import {draftBodyToMarkdown, materializeDraftBody} from '@ossie/shared';
import {DocumentBodyEditor} from '../src/DocumentBodyEditor';
import {useDraftScreenshotFlow} from '../src/useDraftScreenshotFlow';
import {stepImageEvents} from '../src/document-clipboard';
const doc=new Y.Doc(), fragment=doc.getXmlFragment('body'), source=new Y.XmlElement('markdown'), text=new Y.XmlText();
text.insert(0,'Keep me');source.insert(0,[text]);fragment.insert(0,[source]);
const manager=new Y.UndoManager(fragment,{trackedOrigins:new Set([ySyncPluginKey])});
window.bodyText=()=>draftBodyToMarkdown(materializeDraftBody(fragment));
const noop=()=>{}, receipt={content:{id:'draft', projectId:'project', generation:1}};
const collaboration={connected:true,synced:true,pending:0,prepareAnnotations:async()=>{},focus:noop};
const group={id:'step', title:'Sample', fields:[], assetId:location.search==='?existing'?'previous':null};
function Fixture() {
  const [notice,setNotice]=useState(''), editorHeading=useRef(null);
  const flow=useDraftScreenshotFlow({receipt, collaboration, editorHeading, onSelect:noop, onAccessLost:noop, onNotice:setNotice});
  const paste=file=>setNotice(flow.pasteImage(group,false,file) ?? '');
  return flow.view ?? <article {...stepImageEvents(paste)}>
    <h1 ref={editorHeading}>Step</h1><output>{notice}</output>
    <DocumentBodyEditor fragment={fragment} awareness={null} blockId="step" caretsEnabled={false} manager={manager}
      disabled={false} focusInitially onPasteImage={paste} onBoundary={()=>manager.stopCapturing()}
      onFocus={noop} onUndo={()=>manager.undo()} onRedo={()=>manager.redo()}/>
  </article>;
}
createRoot(document.getElementById('root')).render(<Fixture/>);
`;

async function open(page: Page, existing = false) {
  await page.goto('https://clipboard.test/' + (existing ? '?existing' : ''));
  const source = page.getByRole('textbox', {name: 'Document block body'});
  await source.focus();
  await page.keyboard.press('Control+a');
  await page.waitForFunction(() => getSelection()?.toString() === 'Keep me');
}
function read(page: Page) {
  return page.evaluate(() => (window as Window & {bodyText?: () => string}).bodyText!());
}
function paste(page: Page, input: {plain?: string; html?: string; files?: number; drop?: boolean}) {
  return page.getByRole('textbox', {name: 'Document block body'}).evaluate(async (editor, value) => {
    const data = new DataTransfer();
    if (value.plain) data.setData('text/plain', value.plain);
    if (value.html) data.setData('text/html', value.html);
    for (let i = 0; i < (value.files ?? 0); i++) {
      const blob = await new Promise<Blob | null>(resolve => document.createElement('canvas').toBlob(resolve));
      data.items.add(new File([blob!], 'image', {type:'image/png'}));
    }
    const event = value.drop ? new DragEvent('drop', {dataTransfer:data, bubbles:true, cancelable:true})
      : new ClipboardEvent('paste', {clipboardData:data, bubbles:true, cancelable:true});
    editor.dispatchEvent(event);
    return event.defaultPrevented;
  }, input);
}

const native = Bun.env.OSSIE_BROWSER_ACCEPTANCE === '1' ? test : test.skip;
native('Document clipboard preserves selections, converts supported formatting, and requires upload and attachment review', async () => {
  const input = resolve(import.meta.dir, 'clipboard-fixture.tsx');
  const result = await build({
    root:resolve(import.meta.dir,'..'), configFile:false, logLevel:'error', define:{'process.env.NODE_ENV':'"development"'},
    resolve:{alias:{react:resolve('apps/portal/node_modules/react'),'react-dom':resolve('apps/portal/node_modules/react-dom')}},
    plugins:[{name:'clipboard-fixture', resolveId:id=>id === input ? input : undefined,
      load:id=>id === input ? entry : undefined}, react(), tailwindcss()],
    build:{write:false, minify:false, lib:{entry:input, formats:['es']}, rollupOptions:{output:{inlineDynamicImports:true}}},
  });
  const artifacts = [result].flat()[0];
  if (!('output' in artifacts)) throw new Error('Clipboard fixture build failed');
  const js = artifacts.output.find(file=>file.type==='chunk')!.code;
  const css = artifacts.output.find(file=>file.type==='asset' && file.fileName.endsWith('.css'));
  const asset = {id:'uploaded', projectId:'project', title:'Pasted image', mimeType:'image/png', width:24, height:16};
  const png = await sharp({create:{width:24,height:16,channels:3,background:'#7927ff'}}).png().toBuffer();
  const browser = await chromium.launch({executablePath:'/usr/bin/chromium', chromiumSandbox:true});
  const writes: string[] = [], unexpected: string[] = [];
  try {
    const page = await browser.newPage();
    page.on('pageerror',error => unexpected.push(error.message));
    page.setDefaultTimeout(5000);
    await page.route('**/*', async route => {
      const request=route.request(), {pathname,origin}=new URL(request.url());
      if (request.method() !== 'GET') writes.push(pathname);
      if (origin === 'https://clipboard.test') {
        if (pathname === '/') return route.fulfill({contentType:'text/html', body:'<link rel="stylesheet" href="/entry.css"><div id="root"></div><script type="module" src="/entry.js"></script>'});
        if (pathname === '/entry.css' && css?.type === 'asset') return route.fulfill({contentType:'text/css', body:String(css.source)});
        if (pathname === '/entry.js') return route.fulfill({contentType:'application/javascript', body:js});
        if (pathname === '/api/projects/project/media') return route.fulfill({json:{items:[],maxFileBytes:1000000,totalAll:0,total:0}});
        if (pathname === '/api/projects/project') return route.fulfill({json:{project:{id:'project',name:'Sample',role:'owner'}}});
        if (pathname.startsWith('/api/projects/project/media/uploads/')) return route.fulfill({json:{asset}});
        if (pathname === '/api/projects/project/media/uploaded/original') return route.fulfill({contentType:'image/png',body:png});
        if (pathname === '/api/contents/draft/steps/step/attachment-review') return route.fulfill({json:{
          content:{id:'draft', projectId:'project', kind:'document', generation:1},
          step:{id:'step', title:'Sample', assetId:null, altText:'A test image', decorative:false}, attachment:asset,
        }});
      }
      unexpected.push(request.url());
      return route.abort();
    });
    await open(page);
    for (const input of [{html:'<script>bad()</script><img src="https://external.test/x.png">'},{html:'<b> </b>'},
      {html:'<title>hidden</title><b style="display:none">also hidden</b>'},
      {files:2},{plain:'\ud800'},{plain:'a'.repeat(100001)}]) {
      expect(await paste(page,input)).toBe(true);
      expect(await read(page)).toBe('Keep me');
      expect(await page.evaluate(()=>getSelection()?.toString())).toBe('Keep me');
    }
    for (const [input, expected] of [
      [{plain:'# Title\r\n\r\n- **One**'},'# Title\n\n- **One**'],
      [{html:'<b>Stock</b>',plain:'Stock'},'**Stock**'],
      [{html:'<b>Stock</b>'},'**Stock**'],
      [{html:'<b>Stock 🐙</b><img src="https://external.test/x.png">',plain:'Stock 🐙',files:1},'**Stock 🐙**'],
      [{html:'<em>Caption</em><img src="https://external.test/x.png">',files:1},'*Caption*'],
      [{html:'<p data-pm-slice="1 1 []"><strong>Stock</strong></p>',plain:'Stock'},'**Stock**'],
      [{html:'<pre data-markdown-source data-pm-slice="1 1 []"><code>**Stock**</code></pre>',plain:'**Stock**'},'**Stock**'],
      [{html:'<b style="font-weight:normal"><p>One <span style="font-weight:700">word</span></p></b>'},'One **word**'],
      [{html:'<p>Before</p>\n<pre><code>one\n\n\n  two</code></pre><p>After</p>'},'Before\n\n```\none\n\n\n  two\n```\n\nAfter'],
      [{html:'<h2>Title</h2><ol><li><em>One</em></li><li>Two</li></ol>'},'## Title\n\n1. *One*\n2. Two'],
      [{html:'<a href="javascript:alert(1)">Label</a><img src="https://external.test/x.png">'},'Label'],
      [{html:'<table><tr><th>Item</th></tr><tr><td>Milk</td></tr></table>'},'| Item |\n| --- |\n| Milk |'],
    ] as const) {
      await page.keyboard.press('Control+a');
      expect(await paste(page,input)).toBe(true);
      expect(await read(page)).toBe(expected);
      await page.keyboard.press('Control+z');
      expect(await read(page)).toBe('Keep me');
    }
    await open(page,true);
    await paste(page,{files:1,plain:'https://external.test/x.png',html:'<img src="https://external.test/x.png">'});
    await page.getByText(/already has an image/).waitFor();
    expect(await read(page)).toBe('Keep me');
    await open(page);
    await paste(page,{files:1});
    await page.getByRole('button',{name:'Upload screenshot'}).waitFor();
    await page.getByRole('button',{name:'Cancel upload'}).click();
    expect(await read(page)).toBe('Keep me');
    await page.setViewportSize({width:390,height:844});
    await open(page);
    await paste(page,{files:1,drop:true});
    const upload = page.getByRole('button',{name:'Upload screenshot'});
    await upload.waitFor();
    expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
    expect(writes).toEqual([]);
    await upload.click();
    await page.getByRole('button',{name:'Attach screenshot'}).waitFor();
    expect(writes).toHaveLength(1);
    expect(writes[0]).toStartWith('/api/projects/project/media/uploads/');
    expect(await read(page)).toBe('Keep me');
    expect(unexpected).toEqual([]);
  } finally {
    await browser.close();
  }
}, 60000);
