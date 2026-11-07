import sharp from 'sharp';
import { brandThemes, getBrandSvg } from '../src/index';

/** Raster browser/extension icons are generated from the same SVGs as React. */
export async function brandIconFiles(target: 'portal' | 'extension') {
  const files: { fileName: string; source: Buffer }[] = [];
  const themes = target === 'extension' ? brandThemes : ['ossie-pop'] as const;
  for (const theme of themes) {
    const sizes = target === 'extension' ? [16, 32, 48, 128] : [64];
    for (const size of sizes) {
      const source = await sharp(Buffer.from(getBrandSvg({ theme, kind: size < 48 ? 'favicon' : 'app-icon' })))
        .resize(size, size).png().toBuffer();
      const name = target === 'extension' ? `ossie-${size}.png` : `ossie-app-icon-${size}.png`;
      files.push({ fileName: target === 'extension' ? `icons/${theme}/${name}` : `brand/${name}`, source });
      if (target === 'extension' && theme === 'ossie-pop') files.push({ fileName: `icons/${name}`, source });
    }
  }
  if (target === 'portal') files.push({ fileName: 'brand/ossie-favicon.svg', source: Buffer.from(getBrandSvg({ kind: 'favicon' })) });
  return files;
}
