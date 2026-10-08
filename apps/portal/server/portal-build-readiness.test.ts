import { expect, test } from 'bun:test';
import { cp, chmod, mkdtemp, mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { readinessResponse } from './readiness-response';
import { portalBuildReadinessProbe } from './portal-build-readiness';

// Opt-in emitted-artifact contract: build the portal first. These successful
// dependency probes deliberately make no claim about SQL, collaboration or media.
// OSSIE_BUILT_PORTAL_ACCEPTANCE=1 bun test apps/portal/server/portal-build-readiness.test.ts
const artifactTest = Bun.env.OSSIE_BUILT_PORTAL_ACCEPTANCE === '1' ? test : test.skip;
type EntryAsset = { kind: 'script' | 'stylesheet'; href: string };
async function entryAssets(html: string) {
  const assets: EntryAsset[] = [];
  await new HTMLRewriter()
    .on('script[src]', { element(element) {
      assets.push({ kind: 'script', href: element.getAttribute('src')! });
    } })
    .on('link[href]', { element(element) {
      if (element.getAttribute('rel')?.split(/\s+/).includes('stylesheet'))
        assets.push({ kind: 'stylesheet', href: element.getAttribute('href')! });
    } }).transform(new Response(html)).text();
  return assets;
}
type BuildProbe = ReturnType<typeof portalBuildReadinessProbe>;
async function ready(probe: BuildProbe) {
  return readinessResponse(async () => {}, probe, async () => {}, async () => {});
}
async function assertReady(probe: BuildProbe) {
  const response = await ready(probe);
  expect(response.status).toBe(200);
  expect(await response.json()).toEqual({ status: 'ready' });
}
for (const kind of ['script', 'stylesheet'] as const) {
  for (const damage of ['missing', 'empty', 'directory', 'unreadable'] as const) {
    // Root can still serve mode000 files; the permission contract needs an unprivileged process.
    const scenarioTest = damage === 'unreadable' && process.getuid?.() === 0 ? test.skip : artifactTest;
    scenarioTest(`actual built portal readiness rejects a ${damage} declared ${kind} and recovers after restoration`, async () => {
      const directory = await mkdtemp('/tmp/ossie-portal-build146-');
      const copied = join(directory, 'portal'), source = resolve('apps/portal/dist');
      try {
        await cp(source, copied, { recursive: true });
        const index = join(copied, 'index.html'), originalIndex = await readFile(index), probe = portalBuildReadinessProbe(index);
        const assets = await entryAssets(originalIndex.toString()), asset = assets.find(asset => asset.kind === kind);
        expect(asset).toBeDefined();
        const href = asset!.href;
        // Only operate on this build's actual same-origin emitted asset path.
        expect(href.startsWith('/assets/')).toBe(true);
        const path = resolve(copied, '.' + href);
        expect(path.startsWith(copied + '/')).toBe(true);
        const bytes = await readFile(path);
        expect(bytes.length).toBeGreaterThan(0);
        await assertReady(probe);
        try {
          if (damage === 'missing') await rm(path);
          else if (damage === 'empty') await writeFile(path, '');
          else if (damage === 'unreadable') await chmod(path, 0);
          else { await rm(path); await mkdir(path); }
          expect(await readFile(index)).toEqual(originalIndex);
          const failed = await ready(probe);
          expect(failed.status).toBe(503);
          expect(await failed.json()).toEqual({ status: 'portal_build_unavailable' });
        } finally {
          await rm(path, { recursive: true, force: true });
          await writeFile(path, bytes);
          expect(await readFile(path)).toEqual(bytes);
          expect(await readFile(index)).toEqual(originalIndex);
          expect(await readFile(join(source, 'index.html'))).toEqual(originalIndex);
          expect(await readFile(resolve(source, '.' + href))).toEqual(bytes);
          await assertReady(probe);
        }
      } finally {
        await rm(directory, { recursive: true, force: true });
        console.info('Closed owned portal artifact fixture', directory);
      }
    });
  }
}

// The current build emits one bundled entry with no imported chunks. Exercise
// its actual manifest and font; imported graphs have separate fixture coverage.
// These checks establish presence/readability, without an integrity/hash claim.
type ManifestEntry = {
  file: string;
  css?: string[];
  assets?: string[];
  imports?: string[];
  dynamicImports?: string[];
};
for (const kind of ['manifest', 'font'] as const) {
  artifactTest(`actual built manifest dependency ${kind} loss withholds readiness until restored`, async () => {
    const directory = await mkdtemp('/tmp/ossie-portal-manifest146-');
    const copied = join(directory, 'portal');
    try {
      await cp(resolve('apps/portal/dist'), copied, { recursive: true });
      const index = join(copied, 'index.html'), indexBytes = await readFile(index);
      const probe = portalBuildReadinessProbe(index);
      const manifestPath = join(copied, '.vite/manifest.json');
      const manifestBytes = await readFile(manifestPath);
      const manifest = JSON.parse(manifestBytes.toString()) as Record<string, ManifestEntry>;
      const file = kind === 'manifest'
        ? '.vite/manifest.json'
        : Object.values(manifest).flatMap(entry => [entry.file, ...(entry.assets ?? [])])
          .find(path => /\.(woff2?|ttf|otf)$/.test(path));
      expect(file).toBeDefined();
      const path = resolve(copied, file!);
      expect(path.startsWith(copied + '/')).toBe(true);
      if (kind === 'font') expect(path.startsWith(copied + '/assets/')).toBe(true);
      const bytes = await readFile(path);
      expect(bytes.length).toBeGreaterThan(0);
      await assertReady(probe);
      try {
        await rm(path);
        expect(await readFile(index)).toEqual(indexBytes);
        if (kind === 'font') expect(await readFile(manifestPath)).toEqual(manifestBytes);
        const failed = await ready(probe);
        expect(failed.status).toBe(503);
        expect(await failed.json()).toEqual({ status: 'portal_build_unavailable' });
      } finally {
        await writeFile(path, bytes);
        expect(await readFile(path)).toEqual(bytes);
        expect(await readFile(resolve('apps/portal/dist', file!))).toEqual(bytes);
        expect(await readFile(resolve('apps/portal/dist/index.html'))).toEqual(indexBytes);
        await assertReady(probe);
      }
    } finally {
      await rm(directory, { recursive: true, force: true });
      console.info('Closed owned manifest artifact fixture', directory);
    }
  });
}
