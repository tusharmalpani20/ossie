import { expect } from "bun:test";
import { createHash } from "node:crypto";
import { lstat, mkdir, readFile, readdir, realpath, writeFile } from "node:fs/promises";
import { homedir, userInfo } from "node:os";
import { dirname, isAbsolute, join, relative, resolve, sep } from "node:path";
import { runFreshSourceProcess } from "./fresh-source-process";
import { copyRelocatedSourceInstallation, RELOCATED_DEPENDENCY_DIRECTORIES } from "./relocated-source-installation-fixture";

const digest = (bytes: Uint8Array) => createHash("sha256").update(bytes).digest("hex");
const fixturePortalOrigin = "https://portal.ossie.example.invalid";
async function absent(path: string) {
  try { await lstat(path); return false; }
  catch (error) { if ((error as NodeJS.ErrnoException).code === "ENOENT") return true; throw error; }
}

// Registry override does not suppress matching credentials in global config.
// Inspect metadata only; never read or copy operator configuration or secrets.
async function configAbsence() {
  const homes = new Set([homedir(), userInfo().homedir, Bun.env.HOME].filter((value): value is string => !!value));
  const xdg = new Set([...homes].map(home => join(home, ".config")));
  if (Bun.env.XDG_CONFIG_HOME) xdg.add(resolve(Bun.env.XDG_CONFIG_HOME));
  const paths = new Set<string>(["/etc/npmrc", "/usr/local/etc/npmrc"]);
  for (const home of homes) for (const name of [".npmrc", ".bunfig.toml", ".bun/bunfig.toml"]) paths.add(join(home, name));
  for (const root of xdg) for (const name of [".npmrc", ".bunfig.toml", "bunfig.toml"]) paths.add(join(root, name));
  for (const name of ["NPM_CONFIG_USERCONFIG", "npm_config_userconfig", "NPM_CONFIG_GLOBALCONFIG", "npm_config_globalconfig", "BUN_CONFIG_FILE"]) {
    if (Bun.env[name]) paths.add(resolve(Bun.env[name]!));
  }
  for (const path of paths) if (!await absent(path)) throw new Error("Fresh install refused: a global package configuration path exists.");
  return paths.size;
}

async function identity(path: string) {
  if (await absent(path)) return null;
  const value = await lstat(path);
  return { dev: value.dev, ino: value.ino, mode: value.mode, mtimeMs: value.mtimeMs };
}
export type FreshGeneratedOutput = { path: string; bytes: number; sha256: string };
// A physical inventory covers copied public files as well as Vite-manifest assets.
// Caller-owned quiet roots are required; these checks are not an atomic snapshot.
async function generatedInventory(workspace: string): Promise<FreshGeneratedOutput[]> {
  const files: FreshGeneratedOutput[] = []; let entries = 0, total = 0;
  async function visit(path: string) {
    if (++entries > 4096) throw new Error("Fresh generated artifact entry bound exceeded.");
    const absolute = join(workspace, path), before = await lstat(absolute);
    if (before.isSymbolicLink() || await realpath(absolute) !== absolute) throw new Error("Fresh generated artifact escaped its physical owner.");
    if (before.isDirectory()) {
      for (const name of (await readdir(absolute)).sort()) await visit(join(path, name));
    } else {
      if (!before.isFile() || before.size <= 0 || before.size > 128 * 1024 * 1024 || (total += before.size) > 512 * 1024 * 1024)
        throw new Error("Fresh generated artifact size/type bound exceeded.");
      const bytes = await readFile(absolute), after = await lstat(absolute);
      if (bytes.length !== before.size || before.dev !== after.dev || before.ino !== after.ino || before.mtimeMs !== after.mtimeMs || before.size !== after.size)
        throw new Error("Fresh generated artifact changed during observation.");
      files.push({ path, bytes: bytes.length, sha256: digest(bytes) });
    }
  }
  for (const app of ["portal", "extension", "landing"]) await visit(`apps/${app}/dist`);
  return files.sort((a, b) => a.path < b.path ? -1 : a.path > b.path ? 1 : 0);
}

/** Test-only preparation. Caller owns private roots and their final cleanup. */
export async function prepareFreshSourceInstallation(options: { source: string; ownedRoot: string; evidence: string }) {
  const source = resolve(options.source), root = resolve(options.ownedRoot), evidence = resolve(options.evidence);
  const configPathsChecked = await configAbsence();
  for (const path of [root, evidence]) {
    const stat = await lstat(path);
    if (!stat.isDirectory() || stat.isSymbolicLink() || (stat.mode & 0o777) !== 0o700 || await realpath(path) !== path)
      throw new Error("Fresh preparation requires private physical caller-owned roots.");
  }
  if ((await readdir(root)).length || root === evidence || evidence.startsWith(root + sep) || root.startsWith(evidence + sep))
    throw new Error("Fresh preparation requires an empty owner and separate evidence.");
  const workspace = join(root, "workspace"), cache = join(root, "cache"), temporary = join(root, "temporary");
  const config = join(root, "empty-bunfig.toml");
  const env = { PATH: `${dirname(process.execPath)}:/usr/bin:/bin`, LANG: "C.UTF-8", TMPDIR: temporary,
    PUBLIC_BASE_URL: fixturePortalOrigin };
  const dependencyBefore = await Promise.all(RELOCATED_DEPENDENCY_DIRECTORIES.map(path => identity(join(source, path))));
  const commands: { name: string; pid: number; exit: number | null }[] = [];
  async function run(name: string, args: string[], milliseconds: number) {
    const result = await runFreshSourceProcess({ command: [process.execPath, ...args], cwd: workspace, env, deadlineMs: milliseconds });
    commands.push({ name, pid: result.pid, exit: result.exit });
    await writeFile(join(evidence, "commands.json"), JSON.stringify(commands, null, 2), { mode: 0o600 });
    await writeFile(join(evidence, `${name}-stdout.log`), result.stdout, { mode: 0o600 });
    await writeFile(join(evidence, `${name}-stderr.log`), result.stderr, { mode: 0o600 });
    expect(result.exit).toBe(0);
    return result.stdout;
  }
  await Promise.all([workspace, cache, temporary].map(path => mkdir(path, { mode: 0o700 })));
  await writeFile(config, "", { mode: 0o600 });
  const receipt = await copyRelocatedSourceInstallation(source, workspace, "fresh");
  expect(await readdir(cache)).toEqual([]);
  for (const path of [...RELOCATED_DEPENDENCY_DIRECTORIES, "apps/portal/dist", "apps/extension/dist", "apps/landing/dist"])
    expect(await absent(join(workspace, path))).toBe(true);
  for (const name of [".npmrc", "bunfig.toml", ".bunfig.toml"]) expect(await absent(join(workspace, name))).toBe(true);
  await run("install", ["install", `--config=${config}`, `--cache-dir=${cache}`, "--backend=copyfile", "--registry=https://registry.npmjs.org", "--frozen-lockfile", "--ignore-scripts", "--no-progress"], 300_000);
  expect((await readdir(cache)).length).toBeGreaterThan(0);
  // Walk links without following directory aliases recursively. Every installed
  // alias must resolve to this fresh workspace before any dependency executes.
  let installedEntries = 0;
  async function contained(path: string) {
    const resolved = await realpath(path);
    const name = relative(workspace, resolved);
    expect(!isAbsolute(name) && name !== ".." && !name.startsWith(`..${sep}`)).toBe(true);
    return resolved;
  }
  async function walk(path: string) {
    if (++installedEntries > 250_000) throw new Error("Fresh dependency entry bound exceeded.");
    const stat = await lstat(path);
    if (stat.isSymbolicLink()) { await contained(path); return; }
    if (stat.isDirectory()) for (const name of await readdir(path)) await walk(join(path, name));
    else expect(stat.isFile()).toBe(true);
  }
  for (const path of RELOCATED_DEPENDENCY_DIRECTORIES) if (!await absent(join(workspace, path))) await walk(join(workspace, path));
  const probe = join(root, "native-and-output.ts");
  await writeFile(probe, `
import {readFile,realpath} from 'node:fs/promises';
import {join,relative,sep} from 'node:path';
const root=${JSON.stringify(workspace)};
const inside=async(name,base)=>{const path=await realpath(Bun.resolveSync(name,base));const rel=relative(root,path);if(rel==='..'||rel.startsWith('..'+sep)||rel.startsWith('/'))throw Error('Dependency escaped copy');return path;};
for(const name of ['sharp','@ossie/shared','@hocuspocus/server','fflate','playwright-core'])await inside(name,join(root,'apps/portal/server'));
const sharp=(await import(await inside('sharp',join(root,'apps/portal/server')))).default;
const png=await sharp({create:{width:7,height:5,channels:3,background:{r:37,g:83,b:129}}}).png().toBuffer();
const {data,info}=await sharp(png).removeAlpha().raw().toBuffer({resolveWithObject:true});
if(info.width!==7||info.height!==5||info.channels!==3||!data.every((v,i)=>v===[37,83,129][i%3]))throw Error('Native Sharp pixels differ');
console.log(JSON.stringify({sharp:sharp.versions,pngBytes:png.length,width:info.width,height:info.height}));
`, { mode: 0o600 });
  const sharpProof = JSON.parse(await run("sharp", [probe], 30_000));
  // The relocated payload excludes repository test files. Build and typecheck
  // the copied apps through their release command.
  await run("build", ["run", "build"], 180_000);
  const generatedOutputs = await generatedInventory(workspace);
  const outputs: { path: string; bytes: number; sha256: string }[] = [];
  async function output(path: string) {
    const value = await readFile(join(workspace, path)); expect(value.length).toBeGreaterThan(0);
    outputs.push({ path, bytes: value.length, sha256: digest(value) }); return value;
  }
  expect((await output("apps/landing/dist/index.html")).toString()).toContain(`href="${fixturePortalOrigin}"`);
  const manifest = JSON.parse((await output("apps/portal/dist/.vite/manifest.json")).toString());
  const files = new Set<string>();
  for (const entry of Object.values(manifest) as { file: string; css?: string[]; assets?: string[] }[]) for (const file of [entry.file, ...entry.css ?? [], ...entry.assets ?? []]) files.add(file);
  expect([...files].some(file => file.endsWith(".woff2"))).toBe(true);
  for (const file of files) {
    expect(file.startsWith("assets/") && !file.split("/").includes("..")).toBe(true);
    await output(`apps/portal/dist/${file}`);
  }
  for (const app of ["portal", "extension"]) {
    const indexNames = app === "portal" ? ["index.html"] : ["popup.html", "sidepanel.html", "background.js", "manifest.json"];
    for (const name of indexNames) await output(`apps/${app}/dist/${name}`);
    const css = await readFile(join(workspace, "packages/ui/src/styles/globals.css"), "utf8");
    const fonts = new Map<string, string>();
    for (const match of css.matchAll(/@import\s+["'](@fontsource(?:-variable)?\/[^"']+)["']\s*;/g)) fonts.set(match[1]!.split("/").slice(0, 2).join("/"), match[1]!);
    expect(fonts.size).toBeGreaterThan(0);
    for (const [name, entry] of fonts) {
      const imported = await contained(Bun.resolveSync(entry, join(workspace, "packages/ui/src/styles")));
      const installed = await readFile(await contained(join(dirname(imported), "LICENSE")));
      expect(Array.from(await output(`apps/${app}/dist/font-licenses/${name.slice(1).replace("/", "-")}.txt`))).toEqual(Array.from(installed));
    }
    await output(`apps/${app}/dist/font-licenses/NOTICE.txt`);
    for (const name of ["UNICODE-LICENSE.txt", "UNICODE-NOTICE.txt"]) expect(Array.from(await output(`apps/${app}/dist/data-licenses/${name}`))).toEqual(Array.from(await readFile(join(workspace, "packages/shared", name))));
    if (app === "portal") {
      expect(Array.from(await output("apps/portal/dist/brand/ossie-app-icon-64.png"))).toEqual(Array.from(await readFile(join(workspace, "apps/portal/public/brand/ossie-app-icon-64.png"))));
    } else {
      const extension = JSON.parse(await readFile(join(workspace, "apps/extension/dist/manifest.json"), "utf8"));
      expect(extension.background.service_worker).toBe("background.js");
      expect(extension.action.default_popup).toBe("popup.html");
      expect(extension.side_panel.default_path).toBe("sidepanel.html");
      for (const icon of new Set<string>(Object.values(extension.icons))) {
        expect(Array.from(await output(`apps/extension/dist/${icon}`))).toEqual(Array.from(await readFile(join(workspace, "apps/extension/public", icon))));
      }
    }
  }
  async function assertConserved() {
    for (const item of receipt.files) {
      expect(digest(await readFile(join(source, item.path)))).toBe(item.sha256);
      expect(digest(await readFile(join(workspace, item.path)))).toBe(item.sha256);
    }
    expect(await Promise.all(RELOCATED_DEPENDENCY_DIRECTORIES.map(path => identity(join(source, path))))).toEqual(dependencyBefore);
    expect(await generatedInventory(workspace)).toEqual(generatedOutputs);
  }
  await assertConserved();
  const proof = { root, configPathsChecked, bun: Bun.version, platform: process.platform, architecture: process.arch, commands, installedEntries, sharpProof, source: receipt, outputs, generatedOutputs, scope: "fresh install/build; no SQL, browser, PDF or installed extension" };
  await writeFile(join(evidence, "proof.json"), JSON.stringify(proof, null, 2), { mode: 0o600 });
  return { workspace, sourceReceipt: receipt, generatedOutputs, proof, assertConserved };
}
