import { mkdir, readFile, rename } from "node:fs/promises";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { zipSync } from "fflate";
import { extensionArchiveName } from "../extension-archive";

const extensionDist = fileURLToPath(new URL("../../extension/dist/", import.meta.url));
const downloadDir = fileURLToPath(new URL("../dist/downloads/", import.meta.url));
const files: Record<string, Uint8Array> = {};
for await (const path of new Bun.Glob("**/*").scan(extensionDist)) {
  files[path] = await readFile(join(extensionDist, path));
}
if (!files["manifest.json"] || !files["background.js"] || !files["popup.html"] || !files["sidepanel.html"]) {
  throw new Error("Build Ossie Capture before packaging it.");
}

await mkdir(downloadDir, { recursive: true });
const archive = join(downloadDir, extensionArchiveName);
const temporary = `${archive}.${process.pid}.tmp`;
await Bun.write(temporary, zipSync(files));
await rename(temporary, archive);
console.log(`Packaged ${extensionArchiveName}`);
