import { expect, test } from "bun:test";
import { chmod, lstat, mkdir, mkdtemp, readFile, readdir, rename, rm, symlink, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { mediaReadinessProbe } from "./media-readiness";

async function ownedStorage() {
  const parent = await mkdtemp(join(tmpdir(), "ossie-media-readiness-"));
  await chmod(parent, 0o700);
  const root = join(parent, "media"), parked = join(parent, "retained-media");
  await mkdir(root, { mode: 0o700 });
  const original = Buffer.from([0, 255, 12, 34, 56, 78]);
  await writeFile(join(root, "retained-original"), original, { mode: 0o600 });
  await mkdir(join(root, "retained-directory"), { mode: 0o700 });
  await writeFile(join(root, "retained-directory", "thumbnail"), "retained thumbnail", { mode: 0o600 });
  const probe = mediaReadinessProbe({ storageRoot: root, maxFileBytes: 1024 });
  return {
    parent, root, parked, probe,
    async cleanup() {
      // Restore access to owned paths before recursive cleanup, including after a
      // failed assertion in the actual non-root permission case.
      for (const path of [root, parked]) {
        const stat = await lstat(path).catch(() => null);
        if (stat?.isDirectory() && !stat.isSymbolicLink()) await chmod(path, 0o700);
      }
      await rm(parent, { recursive: true, force: true });
    },
  };
}

async function retainedSnapshot(root: string) {
  const paths = ["", "retained-original", "retained-directory", "retained-directory/thumbnail"];
  return Promise.all(paths.map(async relative => {
    const path = join(root, relative), stat = await lstat(path);
    return {
      relative, inode: stat.ino, mode: stat.mode, mtime: stat.mtimeMs,
      contents: stat.isDirectory() ? (await readdir(path)).sort() : [...await readFile(path)],
    };
  }));
}

test("media readiness observes a private accessible root without changing retained files or directory entries", async () => {
  const own = await ownedStorage();
  try {
    const before = await retainedSnapshot(own.root);
    await own.probe(new AbortController().signal);
    await own.probe(new AbortController().signal);
    expect(await retainedSnapshot(own.root)).toEqual(before);
    expect((await readdir(own.parent)).sort()).toEqual(["media"]);
  } finally { await own.cleanup(); }
});

test("media readiness rejects a lost root without recreating it and observes its restoration", async () => {
  const own = await ownedStorage();
  try {
    const before = await retainedSnapshot(own.root);
    await rename(own.root, own.parked);
    await expect(own.probe(new AbortController().signal)).rejects.toThrow();
    expect(await lstat(own.root).catch(() => null)).toBeNull();
    expect((await readdir(own.parent)).sort()).toEqual(["retained-media"]);
    expect(await retainedSnapshot(own.parked)).toEqual(before);
    await rename(own.parked, own.root);
    await own.probe(new AbortController().signal);
    expect(await retainedSnapshot(own.root)).toEqual(before);
  } finally { await own.cleanup(); }
});

test("media readiness refuses a regular file substituted for its root without modifying either original", async () => {
  const own = await ownedStorage();
  try {
    const before = await retainedSnapshot(own.root);
    await rename(own.root, own.parked);
    const replacement = Buffer.from("synthetic replacement, never media");
    await writeFile(own.root, replacement, { mode: 0o600 });
    const fileBefore = await lstat(own.root);
    await expect(own.probe(new AbortController().signal)).rejects.toThrow();
    const fileAfter = await lstat(own.root);
    expect(fileAfter.isFile()).toBe(true);
    expect([fileAfter.ino, fileAfter.mode, fileAfter.mtimeMs]).toEqual([fileBefore.ino, fileBefore.mode, fileBefore.mtimeMs]);
    expect(await readFile(own.root)).toEqual(replacement);
    expect(await retainedSnapshot(own.parked)).toEqual(before);
    expect((await readdir(own.parent)).sort()).toEqual(["media", "retained-media"]);
  } finally { await own.cleanup(); }
});

test("media readiness refuses a root symlink instead of following the otherwise valid private target", async () => {
  const own = await ownedStorage();
  try {
    const before = await retainedSnapshot(own.root);
    await rename(own.root, own.parked);
    await symlink(own.parked, own.root, "dir");
    const linkBefore = await lstat(own.root);
    await expect(own.probe(new AbortController().signal)).rejects.toThrow();
    const linkAfter = await lstat(own.root);
    expect(linkAfter.isSymbolicLink()).toBe(true);
    expect([linkAfter.ino, linkAfter.mode, linkAfter.mtimeMs]).toEqual([linkBefore.ino, linkBefore.mode, linkBefore.mtimeMs]);
    expect(await retainedSnapshot(own.parked)).toEqual(before);
    expect((await readdir(own.parent)).sort()).toEqual(["media", "retained-media"]);
  } finally { await own.cleanup(); }
});

test("media readiness refuses public permissions and missing write access, then accepts operator restoration", async () => {
  const own = await ownedStorage();
  try {
    // Running as root would make an access-only writable test meaningless.
    expect(process.getuid?.()).not.toBe(0);
    for (const mode of [0o755, 0o500]) {
      await chmod(own.root, mode);
      const before = await retainedSnapshot(own.root);
      await expect(own.probe(new AbortController().signal)).rejects.toThrow();
      expect(await retainedSnapshot(own.root)).toEqual(before);
      expect((await lstat(own.root)).mode & 0o777).toBe(mode);
      await chmod(own.root, 0o700);
      const restored = await retainedSnapshot(own.root);
      await own.probe(new AbortController().signal);
      expect(await retainedSnapshot(own.root)).toEqual(restored);
    }
    expect((await readdir(own.parent)).sort()).toEqual(["media"]);
  } finally { await own.cleanup(); }
});
