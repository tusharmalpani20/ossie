import type { SQL } from "bun";
import { constants } from "node:fs";
import { lstat, mkdir, open, unlink } from "node:fs/promises";
import { dirname, isAbsolute, resolve } from "node:path";
import { randomBytes } from "node:crypto";

export type MediaStorageOptions = { storageRoot?: string; maxFileBytes?: number };
export type MediaStorage = { storageRoot: string; maxFileBytes: number };
export function mediaStorageConfig(options: MediaStorageOptions = {}): MediaStorage {
  const configured = options.storageRoot || Bun.env.MEDIA_ROOT;
  if (!configured && Bun.env.NODE_ENV === "production") throw new Error("Set MEDIA_ROOT for production media storage.");
  const storageRoot = configured || resolve("storage/media");
  if (!isAbsolute(storageRoot) || resolve(storageRoot) === "/") throw new Error("Media storage needs a private absolute directory.");
  const maxFileBytes = options.maxFileBytes ?? Number(Bun.env.MEDIA_MAX_FILE_BYTES || 25 * 1024 * 1024);
  if (!Number.isSafeInteger(maxFileBytes) || maxFileBytes < 1) throw new Error("Media upload limit must be a positive byte count.");
  return { storageRoot: resolve(storageRoot), maxFileBytes };
}
export function newStorageKey() { return randomBytes(24).toString("hex"); }
function path(storage: MediaStorage, key: string) {
  if (!/^[0-9a-f]{48}$/.test(key)) throw new Error("Invalid media storage key.");
  return `${storage.storageRoot}/${key}`;
}
export async function ensureMediaRoot(storage: MediaStorage) {
  const created = await mkdir(storage.storageRoot, { recursive: true, mode: 0o700 });
  const root = await lstat(storage.storageRoot);
  if (!root.isDirectory() || root.isSymbolicLink() || (root.mode & 0o077) !== 0) throw new Error("Media storage must be a private directory.");
  if (created) {
    // Make newly created root/parent directory entries durable before staging files.
    let directory = storage.storageRoot;
    const stop = dirname(created);
    for (;;) {
      await syncPathDirectory(directory);
      if (directory === stop) break;
      directory = dirname(directory);
    }
  }
}
async function syncPathDirectory(path: string) {
  const directory = await open(path, constants.O_RDONLY | constants.O_DIRECTORY | constants.O_NOFOLLOW);
  try { await directory.sync(); } finally { await directory.close(); }
}
async function syncDirectory(storage: MediaStorage) { await syncPathDirectory(storage.storageRoot); }
export async function writeMediaFile(storage: MediaStorage, key: string, bytes: Uint8Array) {
  const file = await open(path(storage, key), constants.O_WRONLY | constants.O_CREAT | constants.O_EXCL | constants.O_NOFOLLOW, 0o600);
  try { await file.writeFile(bytes); await file.sync(); } finally { await file.close(); }
  await syncDirectory(storage);
}
export async function readMediaFile(storage: MediaStorage, key: string, maxBytes?: number) {
  if (maxBytes !== undefined && (!Number.isSafeInteger(maxBytes) || maxBytes < 1)) throw new Error("Choose a positive private file read bound.");
  const file = await open(path(storage, key), constants.O_RDONLY | constants.O_NOFOLLOW);
  try {
    const stat = await file.stat();
    if (!stat.isFile()) throw new Error("Media original is unavailable.");
    if (maxBytes !== undefined) {
      if (stat.size < 1 || stat.size > maxBytes) throw new Error("Media preview is unavailable.");
      // Bound allocation/read even if a damaged file grows after stat. Private
      // immutable files should never change; one extra byte detects that race.
      const bytes = Buffer.alloc(stat.size + 1);
      let offset = 0;
      while (offset < bytes.byteLength) {
        const read = await file.read(bytes, offset, bytes.byteLength - offset, null);
        if (!read.bytesRead) break;
        offset += read.bytesRead;
      }
      if (offset !== stat.size) throw new Error("Media preview is unavailable.");
      return bytes.subarray(0, offset);
    }
    return await file.readFile();
  } finally { await file.close(); }
}

export async function verifyMediaStorage(db: SQL, storage: MediaStorage) {
  await ensureMediaRoot(storage);
  const key = newStorageKey();
  await db`INSERT INTO media_file_cleanup(storage_key) VALUES (${key})`;
  await db.begin(async tx => {
    const rows = await tx`SELECT storage_key FROM media_file_cleanup WHERE storage_key=${key} FOR UPDATE`;
    if (!rows[0]) throw new Error("Media storage verification must be retried.");
    // A committed reservation also covers a crash during this startup probe.
    await writeMediaFile(storage, key, Buffer.from("storage verification"));
    await unlink(path(storage, key));
    await syncDirectory(storage);
    await tx`DELETE FROM media_file_cleanup WHERE storage_key=${key}`;
  });
}

export async function cleanupMediaFiles(db: SQL, storage: MediaStorage, limit = 25) {
  if (!Number.isSafeInteger(limit) || limit < 1 || limit > 25) throw new Error("Choose a cleanup batch of 1–25 files.");
  await ensureMediaRoot(storage);
  return await db.begin(async tx => {
    const rows = await tx`SELECT storage_key FROM media_file_cleanup ORDER BY last_attempt_at NULLS FIRST,created_at,storage_key LIMIT ${limit} FOR UPDATE SKIP LOCKED`;
    let removed = 0;
    let failed = 0;
    for (const row of rows) {
      const live = await tx`SELECT id FROM media_assets WHERE original_key=${row.storage_key} OR thumbnail_key=${row.storage_key}`;
      if (live[0]) continue;
      try {
        try { await unlink(path(storage, row.storage_key)); }
        catch (error) { if ((error as { code?: string }).code !== "ENOENT") throw error; }
        await syncDirectory(storage);
        await tx`DELETE FROM media_file_cleanup WHERE storage_key=${row.storage_key}`;
        removed++;
      } catch {
        failed++;
        await tx`UPDATE media_file_cleanup SET attempts=attempts+1,last_attempt_at=clock_timestamp() WHERE storage_key=${row.storage_key}`;
        console.error("Media file cleanup failed; retained for retry.");
      }
    }
    return { removed, failed };
  });
}
