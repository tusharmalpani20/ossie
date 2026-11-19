import { createHash } from "node:crypto";
import { constants } from "node:fs";
import { chmod, lstat, mkdir, open, readdir, readlink, realpath, symlink } from "node:fs/promises";
import { dirname, isAbsolute, join, relative, resolve, sep } from "node:path";

// Test-owned payload: never use this helper as an operator package or installer.
export const RELOCATED_SOURCE_FILES = [
  "package.json", "bun.lock", ".env.example", "README.md",
  "apps/portal/package.json", "apps/portal/tsconfig.json", "apps/portal/vite.config.ts", "apps/portal/index.html",
  "apps/portal/server/index.ts", "apps/portal/dist/index.html", "apps/portal/dist/.vite/manifest.json",
  "apps/extension/package.json", "apps/extension/tsconfig.json", "apps/extension/vite.config.ts", "apps/extension/popup.html", "apps/extension/sidepanel.html",
  "apps/landing/package.json", "apps/landing/tsconfig.json", "apps/landing/vite.config.ts", "apps/landing/index.html",
  "packages/brand/package.json", "packages/brand/tsconfig.json",
  "packages/mcp/package.json", "packages/mcp/tsconfig.json",
  "packages/shared/package.json", "packages/shared/tsconfig.json", "packages/shared/UNICODE-LICENSE.txt", "packages/shared/UNICODE-NOTICE.txt",
  "packages/ui/package.json", "packages/ui/tsconfig.json",
  "docs/self-hosting-spec.md", "docs/local-https-reference.md", "ops/nginx.conf.example", "scripts/migrate.ts",
] as const;
export const RELOCATED_SOURCE_DIRECTORIES = [
  "apps/portal/src", "apps/portal/server", "apps/portal/server/migrations", "apps/portal/public", "apps/portal/dist",
  "apps/extension/src", "apps/extension/public", "packages/shared/src", "packages/shared/build",
  "apps/landing/src", "apps/landing/build",
  "packages/ui/src", "packages/ui/build", "packages/brand/src", "packages/brand/assets",
  "packages/brand/build", "packages/brand/generated", "packages/mcp/src",
] as const;
export const RELOCATED_DEPENDENCY_DIRECTORIES = [
  "node_modules", "apps/portal/node_modules", "apps/extension/node_modules",
  "apps/landing/node_modules", "packages/brand/node_modules", "packages/mcp/node_modules",
  "packages/shared/node_modules", "packages/ui/node_modules",
] as const;
export type RelocatedSourceReceipt = {
  files: { path: string; bytes: number; sha256: string }[];
  links: { path: string; target: string }[];
};
export type RelocatedSourceProfile = "provisioned" | "fresh";
const MAX_ENTRIES = 250_000, MAX_FILE_BYTES = 128 * 1024 * 1024, MAX_TOTAL_BYTES = 2 * 1024 * 1024 * 1024;
type Identity = { dev: number; ino: number; size: number; mtimeMs: number; mode: number };
type Entry = { path: string; identity: Identity; kind: "directory" | "file" | "link"; target?: string };
function unavailable(): never { throw new Error("Relocated source snapshot is unavailable."); }
function inside(root: string, path: string) {
  const name = relative(root, path);
  return name === "" || (!isAbsolute(name) && name !== ".." && !name.startsWith(`..${sep}`));
}
function forbidden(path: string, dependency: boolean) {
  const parts = path.split(sep);
  return parts.some(name => [".git", ".codex", ".aws", "attachments"].includes(name)
    || (name.startsWith(".env") && path !== ".env.example"))
    || (!dependency && (parts.some(name => ["test", "tests", "__tests__", "fixtures", "evidence"].includes(name))
      || /(?:\.(?:test|spec)|-fixture)\.[cm]?[jt]sx?$/.test(path)));
}
function same(left: Identity, right: Identity) {
  return left.dev === right.dev && left.ino === right.ino && left.size === right.size && left.mtimeMs === right.mtimeMs && left.mode === right.mode;
}

export async function copyRelocatedSourceInstallation(sourcePath: string, destinationPath: string,
  profile: RelocatedSourceProfile = "provisioned"): Promise<RelocatedSourceReceipt> {
  // The caller owns the empty temporary destination and its cleanup. No overwrite,
  // dependency installation, subprocess or environment lookup occurs here.
  if (profile !== "provisioned" && profile !== "fresh") unavailable();
  const source = resolve(sourcePath), destination = resolve(destinationPath);
  const [sourceStat, destinationStat] = await Promise.all([lstat(source), lstat(destination)]);
  if (!sourceStat.isDirectory() || sourceStat.isSymbolicLink() || !destinationStat.isDirectory() || destinationStat.isSymbolicLink()
    || inside(source, destination) || inside(destination, source) || (await readdir(destination)).length) unavailable();
  if (await realpath(source) !== source || await realpath(destination) !== destination) unavailable();
  const entries = new Map<string, Entry>();
  const visited = new Set<string>();
  let total = 0;
  async function parents(path: string) {
    let parent = dirname(path);
    while (parent !== ".") {
      const status = await lstat(join(source, parent));
      if (!status.isDirectory() || status.isSymbolicLink()) unavailable();
      if (!entries.has(parent)) entries.set(parent, { path: parent, identity: status, kind: "directory" });
      parent = dirname(parent);
    }
  }
  async function visit(path: string, dependency: boolean) {
    // This is a runtime/build source payload, not a distribution of the test
    // suite. In particular, unrelated uncommitted test edits never enter it.
    // Fresh installation cannot borrow dependencies, including a stray store
    // below an otherwise allowlisted source directory. Skip before any lstat.
    if (profile === "fresh" && path.split(sep).includes("node_modules")) return;
    if (forbidden(path, dependency)) return;
    if (visited.has(path)) return;
    visited.add(path);
    const status = await lstat(join(source, path));
    if (entries.size >= MAX_ENTRIES) unavailable();
    if (status.isSymbolicLink()) {
      if (!dependency) unavailable();
      const target = await readlink(join(source, path));
      if (isAbsolute(target) || !inside(source, resolve(dirname(join(source, path)), target))) unavailable();
      entries.set(path, { path, identity: status, kind: "link", target });
    } else if (status.isDirectory()) {
      entries.set(path, { path, identity: status, kind: "directory" });
      for (const name of (await readdir(join(source, path))).sort()) await visit(join(path, name), dependency);
    } else if (status.isFile()) {
      total += status.size;
      if (status.size > MAX_FILE_BYTES || total > MAX_TOTAL_BYTES) unavailable();
      entries.set(path, { path, identity: status, kind: "file" });
    } else unavailable();
  }
  // Prebuilt portal files are mandatory only for the existing provisioned
  // runtime proof. Fresh installs must generate them from copied source.
  const files = RELOCATED_SOURCE_FILES.filter(path => profile === "provisioned" || !path.startsWith("apps/portal/dist/"));
  const directories = profile === "provisioned"
    ? [...RELOCATED_SOURCE_DIRECTORIES, ...RELOCATED_DEPENDENCY_DIRECTORIES]
    : RELOCATED_SOURCE_DIRECTORIES.filter(path => path !== "apps/portal/dist");
  for (const path of files) {
    await parents(path); await visit(path, false);
    if (entries.get(path)?.kind !== "file") unavailable();
  }
  for (const path of directories) {
    await parents(path); await visit(path, RELOCATED_DEPENDENCY_DIRECTORIES.some(root => root === path));
    if (entries.get(path)?.kind !== "directory") unavailable();
  }
  // Check both lexical and fully resolved targets. A relative link through another
  // link must not escape, or resolve to a file excluded from the explicit payload.
  const ordered = [...entries.values()].sort((left, right) => left.path < right.path ? -1 : left.path > right.path ? 1 : 0);
  function copiedRoute(path: string, seen = new Set<string>()): boolean {
    if (!inside(source, path) || seen.has(path)) return false;
    seen.add(path);
    const parts = relative(source, path).split(sep);
    for (let index = 0; index < parts.length; index++) {
      const prefix = parts.slice(0, index + 1).join(sep);
      const selected = entries.get(prefix);
      if (!selected) return false;
      if (selected.kind === "link") {
        // Bun's .bin links can descend through a copied directory alias. Check
        // that every part of that route will also exist in the copied layout.
        return copiedRoute(resolve(dirname(join(source, prefix)), selected.target!, ...parts.slice(index + 1)), seen);
      }
      if (index < parts.length - 1 && selected.kind !== "directory") return false;
    }
    return true;
  }
  for (const entry of ordered) if (entry.kind === "link") {
    const lexical = resolve(dirname(join(source, entry.path)), entry.target!);
    const resolved = await realpath(join(source, entry.path));
    if (!inside(source, resolved) || !copiedRoute(lexical) || !entries.has(relative(source, resolved))) unavailable();
  }
  if (!same(destinationStat, await lstat(destination)) || (await readdir(destination)).length) unavailable();
  await chmod(destination, 0o700);
  const receipt: RelocatedSourceReceipt = { files: [], links: [] };
  for (const entry of ordered) {
    const input = join(source, entry.path), output = join(destination, entry.path);
    if (!same(entry.identity, await lstat(input))) unavailable();
    if (entry.kind === "directory") {
      await mkdir(output, { mode: 0o700 });
    } else if (entry.kind === "link") {
      if (await readlink(input) !== entry.target) unavailable();
      await symlink(entry.target!, output);
      receipt.links.push({ path: entry.path, target: entry.target! });
    } else {
      const handle = await open(input, constants.O_RDONLY | constants.O_NOFOLLOW);
      let bytes: Buffer;
      try {
        if (!same(entry.identity, await handle.stat())) unavailable();
        // Allocate only the preflight size. A file growing during the copy must
        // fail rather than turning readFile into an unbounded allocation.
        bytes = Buffer.alloc(entry.identity.size);
        let offset = 0;
        while (offset < bytes.length) {
          const read = await handle.read(bytes, offset, bytes.length - offset, offset);
          if (!read.bytesRead) unavailable();
          offset += read.bytesRead;
        }
        const extra = await handle.read(Buffer.alloc(1), 0, 1, offset);
        if (extra.bytesRead || !same(entry.identity, await handle.stat())) unavailable();
      } finally { await handle.close(); }
      const copied = await open(output, "wx", entry.identity.mode & 0o111 ? 0o700 : 0o600);
      try { await copied.writeFile(bytes); } finally { await copied.close(); }
      receipt.files.push({ path: entry.path, bytes: bytes.length, sha256: createHash("sha256").update(bytes).digest("hex") });
    }
  }
  for (const entry of ordered) if (entry.kind === "link") {
    const copied = await realpath(join(destination, entry.path));
    const original = await realpath(join(source, entry.path));
    if (!inside(destination, copied) || relative(destination, copied) !== relative(source, original)) unavailable();
  }
  // These observations reject detected replacement; pathname copying is not an
  // atomic snapshot against an adversarial writer. The fixture owns quiet roots.
  if (!same(sourceStat, await lstat(source))) unavailable();
  return receipt;
}
