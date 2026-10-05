import { expect, test } from 'bun:test';
import { readFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { dirname, resolve } from 'node:path';
import { fontImportEntries, fontLicenseAssets } from './font-license-notices';

const packages = ['@fontsource-variable/archivo', '@fontsource-variable/bricolage-grotesque',
  '@fontsource-variable/dm-sans', '@fontsource-variable/fraunces', '@fontsource-variable/manrope',
  '@fontsource-variable/newsreader', '@fontsource-variable/sora', '@fontsource-variable/source-sans-3',
  '@fontsource-variable/work-sans', '@fontsource/archivo-black'];
const require = createRequire(import.meta.url);

test('unrecognized Fontsource imports fail instead of producing incomplete notices', () => {
  const valid = '@import "@fontsource-variable/dm-sans/wght.css";';
  expect(fontImportEntries(valid + '\n@import "./themes.css";')).toEqual(['@fontsource-variable/dm-sans/wght.css']);
  for (const unsupported of ["@import url('@fontsource-variable/sora/wght.css');", "@import '@fontsource/archivo-black';"])
    expect(() => fontImportEntries(valid + '\n' + unsupported)).toThrow('Fontsource imports must name a quoted package CSS file to retain their notices.');
});

test('distributed notices cover all ten font packages with unchanged installed license text', async () => {
  const assets = await fontLicenseAssets();
  expect(assets.map(asset => asset.fileName).sort()).toEqual([
    'font-licenses/NOTICE.txt', ...packages.map(name => `font-licenses/${name.slice(1).replace('/', '-')}.txt`),
  ].sort());
  expect(new Set(assets.map(asset => asset.fileName)).size).toBe(11);
  for (const name of packages) {
    const expected = await readFile(resolve(dirname(require.resolve(`${name}/package.json`)), 'LICENSE'), 'utf8');
    expect(assets.find(asset => asset.fileName === `font-licenses/${name.slice(1).replace('/', '-')}.txt`)?.source).toBe(expected);
    expect(assets.find(asset => asset.fileName === 'font-licenses/NOTICE.txt')?.source).toContain(name);
  }
});
