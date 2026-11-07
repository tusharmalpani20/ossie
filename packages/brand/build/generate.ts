import { readdir, readFile, mkdir, writeFile, rm } from "node:fs/promises";
import { join, relative } from "node:path";
import { generateThemeColors } from './theme-colors';

const root = join(import.meta.dir, "..");
const source = join(root, "assets");
const catalog: Record<string, string> = {};
for (const entry of await readdir(source, { recursive: true, withFileTypes: true })) {
  if (!entry.isFile() || !entry.name.endsWith(".svg") || entry.name === "ossie-logo-sheet.svg") continue;
  const path = join(entry.parentPath, entry.name);
  catalog[relative(source, path)] = await readFile(path, "utf8");
}
await writeFile(join(root, "src/catalog.generated.json"), `${JSON.stringify(Object.fromEntries(Object.entries(catalog).sort()), null, 2)}\n`);
await generateThemeColors();
const { brandThemes, brandDirections } = await import('../src/palettes');
const { recolorBrandSvg } = await import('../src/recolor');
// Import after refreshing the generated palette, including on a fresh checkout.
const { getBrandSvg, brandStates } = await import('../src/index');
await rm(join(root, 'generated'), { recursive: true, force: true });
for (const direction of brandDirections) for (const theme of brandThemes) {
  const roots = [join(root, 'generated/directions', direction, theme)];
  if (direction === 'full') roots.push(join(root, 'generated', theme));
  for (const outputRoot of roots) {
    for (const [path, svg] of Object.entries(catalog)) {
      const output = join(outputRoot, path);
      await mkdir(join(output, '..'), { recursive: true });
      await writeFile(output, recolorBrandSvg(svg, theme, direction));
    }
    for (const state of brandStates) {
      const output = join(outputRoot, 'animated', `ossie-${state}-animated.svg`);
      await mkdir(join(output, '..'), { recursive: true });
      await writeFile(output, getBrandSvg({ theme, direction, kind: 'state', state, animated: true }));
    }
  }
}
console.log(`Generated all three color directions, six themes and eight animations; full palette is the default.`);
