import { readFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { dirname, resolve } from 'node:path';

export function fontImportEntries(css: string): string[] {
  const entries: string[] = [];
  for (const [statement] of css.matchAll(/@import\b[^;]*;/g)) {
    if (!statement.includes('@fontsource')) continue;
    const match = statement.match(/^@import\s+["'](@fontsource(?:-variable)?\/[a-z0-9-]+\/[a-z0-9-]+\.css)["']\s*;$/);
    if (!match) throw new Error('Fontsource imports must name a quoted package CSS file to retain their notices.');
    entries.push(match[1]!);
  }
  return entries;
}

export async function fontLicenseAssets(): Promise<{ fileName: string; source: string }[]> {
  const stylesheet = new URL('../src/styles/globals.css', import.meta.url);
  const css = await readFile(stylesheet, 'utf8');
  const require = createRequire(stylesheet);
  const fonts = new Map<string, string>();
  for (const entry of fontImportEntries(css)) {
    fonts.set(entry.split('/').slice(0, 2).join('/'), entry);
  }
  if (!fonts.size) throw new Error('No shared font imports were found for distribution notices.');
  const assets: { fileName: string; source: string }[] = [];
  const index = ['Ossie bundled font notices', '', 'The following installed font packages supply the bundled typefaces.',
    'Their complete license and copyright notices are copied unchanged into this directory.', ''];
  for (const [name, entry] of [...fonts].sort(([a], [b]) => a.localeCompare(b))) {
    const source = await readFile(resolve(dirname(require.resolve(entry)), 'LICENSE'), 'utf8');
    if (!source.trim()) throw new Error(`The installed font license for ${name} is empty.`);
    const fileName = `font-licenses/${name.slice(1).replace('/', '-')}.txt`;
    assets.push({ fileName, source });
    index.push(`${name}: ${fileName.split('/')[1]}`);
  }
  assets.push({ fileName: 'font-licenses/NOTICE.txt', source: index.join('\n') + '\n' });
  return assets;
}

/** Build-only: both app distributions retain the same notices as their shared fonts. */
export function fontLicenseNotices() {
  return {
    name: 'ossie-font-license-notices',
    apply: 'build' as const,
    async generateBundle(this: { emitFile(asset: { type: 'asset'; fileName: string; source: string }): string }) {
      for (const asset of await fontLicenseAssets()) this.emitFile({ type: 'asset', ...asset });
    },
  };
}
