import { expect, test } from 'bun:test';
import { resolve } from 'node:path';
import { chromium, type Page } from 'playwright-core';
import sharp from 'sharp';
import { build } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';

const labels = ['Check the requested quantity', 'The crate row is automatic', 'Verify the source warehouse', 'Two crates will move'];
const fixture = `
import React from 'react';
import { createRoot } from 'react-dom/client';
import '../../../packages/ui/src/styles/globals.css';
import '../src/document-reader.css';
import '../src/document-editor-canvas.css';
import '../src/document-screenshot-toolbar.css';
import { DocumentReaderScreenshot } from '../src/DocumentReaderMedia';
const params = new URL(location.href).searchParams;
const editor = params.has('editor');
const annotations = ${JSON.stringify(labels)}.map((label, i) => ({
  id: 'target-' + i, label, type: i === 3 && params.has('blur') ? 'blur' : 'box',
  ...(i === 3 ? { x:.56, y:.72, width:.39, height:.12 }
     : { x:.03, y:.2 + i*.115, width:.94, height:.115 }),
}));
// Separate the saved drawing order from the top-to-bottom reading order.
if (params.has('reverse')) annotations.reverse();
if (params.has('long')) annotations[1].label += '\\nTransfer reference: ' + 'INV-1234'.repeat(14);
if (params.has('sparse')) {
  annotations.length = 1;
  Object.assign(annotations[0], { x:.27, y:.17, width:.46, height:.66 });
}
const step = { id:'step', type:'step', title:'Check the rows', assetId:'transfer',
  altText:'Warehouse transfer', decorative:false, annotations,
  ...(params.has('crop') && { crop: { x:0, y:.16, width:1, height:.5 } }) };
window.edits = [];
const props = editor ? { editor:true, onAnnotationSelect:id=>window.edits.push(id) } : {};
createRoot(document.getElementById('root')).render(
  <main className={editor ? 'document-editor-canvas' : 'document-reader'} style={{maxWidth:860, margin:'16px auto'}}>
    <article className={editor ? 'document-editor-canvas-block' : 'saved-document-block-step'}>
      <section className={editor ? 'document-editor-screenshot' : undefined}>
        <DocumentReaderScreenshot {...props} step={step} contentLanguage="en"
          mediaUrl={(id,variant)=>'/media/'+id+'/'+variant} onMediaFailure={async()=>false}/>
      </section>
    </article>
  </main>
);
`;

// Build from the current source and serve only in-memory files to an isolated browser.
async function mount(page: Page) {
  const input = resolve(import.meta.dir, 'row-notes-fixture.tsx');
  const result = await build({
    root: resolve(import.meta.dir, '..'), configFile: false, logLevel: 'error',
    resolve: { alias: { react: resolve(import.meta.dir, '../node_modules/react'), 'react-dom': resolve(import.meta.dir, '../node_modules/react-dom') } },
    plugins: [{ name: 'row-notes-fixture', resolveId: id => id === input ? input : undefined,
      load: id => id === input ? fixture : undefined }, react(), tailwindcss()],
    define: { 'process.env.NODE_ENV': '"development"' },
    build: { write: false, minify: false, lib: { entry: input, formats: ['es'] },
      rollupOptions: { output: { inlineDynamicImports: true } } },
  });
  const bundle = [result].flat()[0];
  if (!('output' in bundle)) throw new Error('Row notes fixture build failed');
  const script = bundle.output.find(file => file.type === 'chunk')!.code;
  const styles = bundle.output.find(file => file.type === 'asset' && file.fileName.endsWith('.css'));
  if (styles?.type !== 'asset') throw new Error('No stylesheet for the row notes fixture');
  const png = await sharp(Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="480">
    <rect width="1200" height="480" fill="white"/>
    <text x="36" y="52" font-size="29">Items in this transfer</text>
    ${['WTR-18   20 packets', 'CRT-A   2 crates', 'PACK-03   South stockroom'].map((row, i) =>
      `<rect x="36" y="${96+i*55}" width="1128" height="55" fill="${i%2 ? '#eeeaff' : '#f9f8ff'}"/>
       <text x="48" y="${130+i*55}" font-size="21">${row}</text>`).join('')}
    <rect x="672" y="346" width="468" height="58" fill="#cff5dd"/>
    <text x="690" y="382" font-size="22">Quantity applied</text></svg>`)).png().toBuffer();
  await page.route('**/*', route => {
    const { origin, pathname } = new URL(route.request().url());
    if (origin !== 'https://notes.test') return route.abort();
    if (pathname === '/') return route.fulfill({ contentType: 'text/html',
      body: '<!doctype html><link rel="stylesheet" href="/entry.css"><div id="root"></div><script type="module" src="/entry.js"></script>' });
    if (pathname === '/entry.js') return route.fulfill({ contentType: 'application/javascript', body: script });
    if (pathname === '/entry.css') return route.fulfill({ contentType: 'text/css', body: String(styles.source) });
    if (pathname === '/media/transfer/original') return route.fulfill({ contentType: 'image/png', body: png });
    return route.abort();
  });
}

async function open(page: Page, query: string) {
  await page.mouse.move(0, 0);
  await page.goto('https://notes.test/?' + query);
  await page.getByRole('img', { name:'Warehouse transfer' }).evaluate(image => (image as HTMLImageElement).decode());
  await page.evaluate(() => new Promise<void>(done => requestAnimationFrame(() => requestAnimationFrame(() => done()))));
}

async function checkReaderKey(page: Page) {
  const key = page.locator('.document-annotation-key');
  const captions = key.locator('button.document-key-caption');
  const markers = page.locator('button.document-key-marker');
  const callouts = page.locator('.document-image-callouts .document-image-note:visible');
  const marker = markers.nth(1);
  const caption = captions.nth(1);
  async function pressed(value: boolean) {
    for (const button of [caption, marker]) {
      expect(await button.getAttribute('aria-pressed')).toBe(String(value));
      if (value) expect(await button.getAttribute('data-active')).toBe('true');
    }
  }
  await open(page, 'reverse');
  for (const width of [1280, 390]) {
    await page.setViewportSize({ width, height:860 });
    await key.waitFor();
    await page.evaluate(() => new Promise<void>(done => requestAnimationFrame(() => requestAnimationFrame(() => done()))));
    expect(await page.locator('.document-editor-note, [data-selectable-annotation]').count()).toBe(0);
    expect(await callouts.count()).toBe(0);
    expect(await page.locator('.document-callout-connectors polyline:visible').count()).toBe(0);
    const numbers = labels.map((_, index) => String(index + 1));
    for (const buttons of [captions, markers]) {
      expect(await buttons.evaluateAll(nodes => nodes.map(node => node.getAttribute('data-note-number')))).toEqual(numbers);
    }
    const text = await captions.allTextContents();
    for (const [index, label] of labels.entries()) expect(text[index]).toContain(label);
    const geometry = await markers.evaluateAll(nodes => {
      const frame = document.querySelector('.document-reader-screenshot')!;
      const bounds = frame.getBoundingClientRect();
      const image = frame.querySelector('img')!.getBoundingClientRect();
      const boxes = nodes.map(node => node.getBoundingClientRect());
      return {
        unused: Math.abs(frame.clientWidth - image.width),
        ordered: boxes.every((box, i) => !i || box.top >= boxes[i-1].top),
        inside: boxes.every(box => box.width > 0 && box.height > 0 && box.left >= bounds.left - 1 &&
          box.right <= bounds.right + 1 && box.top >= image.top - 1 && box.bottom <= image.bottom + 1),
        overlap: boxes.some((a, i) => boxes.slice(i+1).some(b =>
          a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom)),
      };
    });
    // At most a 36px marker gutter plus the screenshot frame.
    expect(geometry.unused).toBeLessThanOrEqual(39);
    expect(geometry.ordered).toBe(true);
    expect(geometry.inside).toBe(true);
    expect(geometry.overlap).toBe(false);
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(width);
    expect(await key.evaluate(node => node.scrollWidth <= node.clientWidth)).toBe(true);

    await marker.hover();
    expect(await caption.getAttribute('data-active')).toBe('true');
    await page.mouse.move(0, 0);
    await captions.first().focus();
    await page.keyboard.press('Tab');
    expect(await caption.evaluate(node => node === document.activeElement)).toBe(true);
    expect(await marker.getAttribute('data-active')).toBe('true');
    await caption.press('Enter');
    await pressed(true);
    await caption.press('Escape');
    await pressed(false);
    await marker.click();
    await page.mouse.move(0, 0);
    await marker.blur();
    await pressed(true);
    await marker.click();
    await pressed(false);
    // The boxes are drawn in reverse. Clicking the second visual row must
    // address the same pair as its marker and caption.
    await page.locator('.document-box[data-review-mark]').nth(labels.length - 2).click();
    await pressed(true);
    await page.keyboard.press('Escape');
    await pressed(false);
  }
  await open(page, 'crop');
  await key.waitFor();
  expect(await markers.count()).toBe(3);
  expect(await page.locator('figcaption').innerText()).toContain('Outside crop');
  expect(await page.locator('figcaption').innerText()).toContain(labels[3]);
  await open(page, 'blur&long');
  await key.waitFor();
  expect(await page.getByText('Blur changes appearance only.').isVisible()).toBe(true);
  expect(await caption.evaluate(button => button.scrollWidth <= button.clientWidth + 1 &&
    button.scrollHeight <= button.clientHeight + 1)).toBe(true);
  expect((await caption.boundingBox())!.height).toBeGreaterThan((await captions.first().boundingBox())!.height);
  await captions.first().click();
  const blur = page.locator('.document-blur');
  expect(await blur.evaluate(node => getComputedStyle(node).opacity)).toBe('1');
  const filter = await blur.locator('image').getAttribute('filter');
  expect(filter).toMatch(/^url\(#/);
  await captions.last().click();
  expect(await blur.locator('.document-review-blur-outline').isVisible()).toBe(true);
  expect(await blur.locator('image').getAttribute('filter')).toBe(filter);
  expect(await page.locator('.document-note-detail').count()).toBe(0);

  // A single tall target has room beside it on desktop. Resize the same
  // mounted reader to verify that the key appears and disappears in place.
  await page.setViewportSize({ width:1280, height:860 });
  await open(page, 'sparse');
  for (const width of [1280, 390, 1280]) {
    await page.setViewportSize({ width, height:860 });
    if (width === 390) {
      await key.waitFor();
      expect(await captions.allTextContents()).toHaveLength(1);
      expect(await callouts.count()).toBe(0);
      await captions.first().focus();
    } else {
      await callouts.waitFor();
      expect(await callouts.allTextContents()).toEqual([labels[0]]);
      expect(await key.count()).toBe(0);
    }
  }
  expect(await page.locator('figure').evaluate(node => document.activeElement === node)).toBe(true);
}

const native = Bun.env.OSSIE_BROWSER_ACCEPTANCE === '1' ? test : test.skip;
native('Document editor previews a single note while the reader pairs crowded labels with numbered markers', async () => {
  const browser = await chromium.launch({ executablePath: '/usr/bin/chromium', chromiumSandbox: true });
  try {
    const page = await browser.newPage();
    page.setDefaultTimeout(5000);
    const errors: string[] = [];
    page.on('pageerror', error => errors.push(error.message));
    await mount(page);
    const bar = page.locator('.document-editor-note');
    const next = bar.getByRole('button', { name:'Next annotation', exact:true });
    const previous = bar.getByRole('button', { name:'Previous annotation', exact:true });
    const edit = bar.getByRole('button', { name:'Edit annotation', exact:true });
    const mark = (index: number) => page.getByRole('button', { name:`Edit Box ${index + 1}: ${labels[index]}`, exact:true });
    async function caption(index: number) {
      await bar.getByText(labels[index]).waitFor({ state:'visible' });
      const text = await bar.innerText();
      expect(labels.filter(label => text.includes(label))).toEqual([labels[index]]);
    }
    for (const width of [1280, 390]) {
      await page.setViewportSize({ width, height:860 });
      await open(page, 'editor');
      expect(await bar.count()).toBe(1);
      await caption(0);
      const freeSpace = await page.locator('.document-reader-screenshot').evaluate(element =>
        element.clientWidth - element.querySelector('img')!.getBoundingClientRect().width);
      expect(Math.abs(freeSpace)).toBeLessThanOrEqual(3);
      expect(await bar.evaluate(element => element.scrollWidth <= element.clientWidth)).toBe(true);
      expect(await page.locator('.document-image-note:visible, .document-note-detail:visible').count()).toBe(0);
      for (const button of [next, previous, edit]) expect(await button.locator('svg').count()).toBe(1);
      await next.click();
      await caption(1);
      expect(await mark(1).getAttribute('data-previewed')).toBe('true');
      await edit.click();
      await previous.click();
      await caption(0);
      await mark(2).hover();
      await caption(2);
      // Traveling to the edit button crosses another row. A quick pass
      // must not switch which annotation the pencil will open.
      await mark(1).hover();
      await caption(1);
      const crossing = await mark(2).boundingBox();
      const pencil = await edit.boundingBox();
      await page.mouse.move(crossing!.x + crossing!.width / 2, crossing!.y + crossing!.height / 2);
      await page.mouse.move(pencil!.x + pencil!.width / 2, pencil!.y + pencil!.height / 2);
      await edit.click();
      await caption(1);
      await mark(3).focus();
      await caption(3);
      await mark(0).click();
      expect(await page.evaluate(() => (window as Window & { edits?: string[] }).edits)).toEqual(['target-1', 'target-1', 'target-0']);
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(width);
    }
    await open(page, 'editor&crop');
    expect(await mark(3).count()).toBe(0);
    expect(await page.locator('[data-selectable-annotation]').count()).toBe(3);
    for (const index of [1, 2, 3]) {
      await next.click();
      await caption(index);
    }
    expect(await bar.innerText()).toContain('Outside crop');
    expect(await edit.count()).toBe(0);
    await next.click();
    await caption(0);
    await open(page, 'editor&blur');
    const blur = page.getByRole('button', { name:`Edit Blur 4: ${labels[3]}` });
    expect(await blur.evaluate(node => getComputedStyle(node).opacity)).toBe('1');
    await blur.focus();
    await caption(3);
    expect(await page.getByText('Blur changes appearance only.', { exact:false }).isVisible()).toBe(true);
    expect(await page.locator('.document-note-detail').count()).toBe(0);
    await checkReaderKey(page);
    expect(errors).toEqual([]);
  } finally { await browser.close(); }
}, 60_000);
