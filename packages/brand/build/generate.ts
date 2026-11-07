import { readdir, readFile, mkdir, writeFile } from "node:fs/promises";
import { join, relative } from "node:path";
import { brandThemes } from "../src/palettes";
import { recolorBrandSvg } from "../src/recolor";

const root = join(import.meta.dir, "..");
const source = join(root, "assets");
const catalog: Record<string, string> = {};
for (const entry of await readdir(source, { recursive: true, withFileTypes: true })) {
  if (!entry.isFile() || !entry.name.endsWith(".svg") || entry.name === "ossie-logo-sheet.svg") continue;
  const path = join(entry.parentPath, entry.name);
  catalog[relative(source, path)] = await readFile(path, "utf8");
}
await writeFile(join(root, "src/catalog.generated.json"), `${JSON.stringify(Object.fromEntries(Object.entries(catalog).sort()), null, 2)}\n`);
for (const theme of brandThemes) {
  for (const [path, svg] of Object.entries(catalog)) {
    const output = join(root, "generated", theme, path);
    await mkdir(join(output, ".."), { recursive: true });
    await writeFile(output, recolorBrandSvg(svg, theme));
  }
}
console.log(`Generated ${Object.keys(catalog).length} SVGs in each of ${brandThemes.length} themes.`);
