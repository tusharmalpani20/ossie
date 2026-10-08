import { expect, test } from 'bun:test';
import { mkdtemp, mkdir, rename, rm, symlink, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { portalBuildReadinessProbe } from './portal-build-readiness';
import { readinessResponse } from './readiness-response';

const html = '<script type="module" src="/assets/main.js"></script><link rel="stylesheet" href="/assets/main.css">';
const manifest = () => ({ 'index.html': { isEntry: true, file: 'assets/main.js', css: ['assets/main.css'], assets: ['assets/font.woff2'] } });

async function fixture() {
  const root = await mkdtemp('/tmp/ossie-build-validation146-');
  const index = join(root, 'index.html'), metadata = join(root, '.vite', 'manifest.json');
  await mkdir(join(root, '.vite')); await mkdir(join(root, 'assets'));
  await writeFile(index, html); await writeFile(metadata, JSON.stringify(manifest()));
  for (const file of ['main.js', 'main.css', 'font.woff2']) await writeFile(join(root, 'assets', file), 'synthetic declared bytes');
  return { root, index, metadata, probe: portalBuildReadinessProbe(index) };
}

test('portal readiness refuses malformed metadata and mismatched actual entry URLs without private details', async () => {
  const f = await fixture();
  const invalid = [
    'not json', JSON.stringify([]), JSON.stringify({}),
    JSON.stringify({ 'index.html': { file: 'assets/main.js' } }),
    JSON.stringify({ 'index.html': { isEntry: true, file: '../private-installation/key' } }),
    JSON.stringify({ 'index.html': { isEntry: true, file: 'https://foreign.invalid/main.js' } }),
    JSON.stringify({ 'index.html': { isEntry: true, file: 'assets/main.js', imports: ['missing'] } }),
    JSON.stringify({ 'index.html': { isEntry: true, file: 'assets/main.js', css: [23] } }),
    ' '.repeat(2 * 1024 * 1024 + 1),
    JSON.stringify(Object.fromEntries(Array.from({ length: 2049 }, (_, n) => [`entry${n}`, { file: 'assets/main.js' }]))),
  ];
  try {
    for (const value of invalid) {
      await writeFile(f.metadata, value);
      const response = await readinessResponse(async () => {}, f.probe);
      expect(response.status).toBe(503);
      expect(await response.json()).toEqual({ status: 'portal_build_unavailable' });
    }
    await writeFile(f.metadata, JSON.stringify(manifest()));
    for (const value of [html.replace('main.js', 'other.js'), html.replace('main.css', 'other.css'),
      html.replace('/assets/main.js', 'https://foreign.invalid/main.js'), '<title>Index alone</title>', html.repeat(4096)]) {
      await writeFile(f.index, value);
      const response = await readinessResponse(async () => {}, f.probe);
      expect(response.status).toBe(503);
      expect(await response.json()).toEqual({ status: 'portal_build_unavailable' });
    }
    await writeFile(f.index, html);
    expect((await readinessResponse(async () => {}, f.probe)).status).toBe(200);
    await rm(join(f.root, 'assets', 'font.woff2'));
    expect((await readinessResponse(async () => {}, f.probe)).status).toBe(503);
    await writeFile(join(f.root, 'assets', 'font.woff2'), 'restored font bytes');
    expect((await readinessResponse(async () => {}, f.probe)).status).toBe(200);
  } finally { await rm(f.root, { recursive: true, force: true }); }
});

test('concurrent artifact checks share an expired owner until its actual file work settles', async () => {
  const f = await fixture(), first = new AbortController(), peer = new AbortController();
  try {
    const a = f.probe(first.signal), b = f.probe(peer.signal);
    const outcomes = [a, b].map(work => work.then(() => null, error => error));
    first.abort();
    await expect(f.probe(new AbortController().signal)).rejects.toThrow();
    for (const outcome of await Promise.all(outcomes)) expect(outcome).toBeInstanceOf(Error);
    // Fresh work is possible only after both callers observe actual settlement.
    await expect(f.probe(new AbortController().signal)).resolves.toBeUndefined();
  } finally { await rm(f.root, { recursive: true, force: true }); }
});

test('a symlinked metadata or asset directory cannot make the installed build ready', async () => {
  const f = await fixture(), outside = await mkdtemp('/tmp/ossie-build-outside146-');
  try {
    for (const name of ['.vite', 'assets']) {
      const original = join(f.root, name), moved = join(outside, name);
      await rename(original, moved); await symlink(moved, original, 'dir');
      const response = await readinessResponse(async () => {}, f.probe);
      expect(response.status).toBe(503);
      expect(await response.json()).toEqual({ status: 'portal_build_unavailable' });
      await rm(original); await rename(moved, original);
      expect((await readinessResponse(async () => {}, f.probe)).status).toBe(200);
    }
  } finally {
    await rm(f.root, { recursive: true, force: true });
    await rm(outside, { recursive: true, force: true });
  }
});

test('static and deferred import files are required while only static CSS belongs in the entry', async () => {
  const f = await fixture();
  const entry = manifest()['index.html'];
  const chunk = { file: 'assets/chunk.js', css: ['assets/chunk.css'] };
  try {
    await writeFile(join(f.root, 'assets', 'chunk.js'), 'export {};');
    await writeFile(join(f.root, 'assets', 'chunk.css'), 'body {}');
    await writeFile(f.metadata, JSON.stringify({ 'index.html': { ...entry, imports: ['chunk'] }, chunk }));
    await writeFile(f.index, html + '<link rel="stylesheet" href="/assets/chunk.css">');
    expect((await readinessResponse(async () => {}, f.probe)).status).toBe(200);
    await rm(join(f.root, 'assets', 'chunk.js'));
    expect((await readinessResponse(async () => {}, f.probe)).status).toBe(503);
    await writeFile(join(f.root, 'assets', 'chunk.js'), 'export {};');
    await writeFile(f.metadata, JSON.stringify({ 'index.html': { ...entry, dynamicImports: ['chunk'] }, chunk }));
    await writeFile(f.index, html);
    expect((await readinessResponse(async () => {}, f.probe)).status).toBe(200);
    await rm(join(f.root, 'assets', 'chunk.css'));
    expect((await readinessResponse(async () => {}, f.probe)).status).toBe(503);
  } finally { await rm(f.root, { recursive: true, force: true }); }
});
