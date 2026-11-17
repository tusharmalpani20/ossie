import { constants } from "node:fs";
import { open } from "node:fs/promises";
import { ApiError } from "../core";
import type { readMcpArtifactState } from "./artifact-lifecycle";
import { mcpArtifactFilePath, type McpExportStorage } from "./export-run";

export type PrivateArtifact = Awaited<ReturnType<typeof readMcpArtifactState>>;
export const maxArtifactChunk = 128 * 1024;
const unavailable = () => new ApiError(404, "This private export is unavailable.");

export function assertSameArtifact(previous: PrivateArtifact, current: PrivateArtifact) {
  if (current.file_key !== previous.file_key || current.checksum !== previous.checksum ||
    current.byte_size !== previous.byte_size || current.expires_at.getTime() !== previous.expires_at.getTime()) throw unavailable();
}

export async function readArtifactBytes(storage: McpExportStorage, artifact: PrivateArtifact, offset: number, length: number) {
  if (!Number.isSafeInteger(offset) || offset < 0 || !Number.isSafeInteger(length) || length < 1 ||
    length > maxArtifactChunk || offset > artifact.byte_size - length) {
    throw new ApiError(416, "This private export byte range is unavailable.");
  }
  const path = mcpArtifactFilePath(storage, artifact.file_key);
  try {
    const file = await open(path, constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK);
    try {
      const info = await file.stat();
      if (!info.isFile() || info.size !== artifact.byte_size || (info.mode & 0o077) !== 0) throw unavailable();
      const bytes = Buffer.alloc(length);
      let read = 0;
      while (read < bytes.length) {
        const { bytesRead } = await file.read(bytes, read, bytes.length - read, offset + read);
        if (!bytesRead) throw unavailable();
        read += bytesRead;
      }
      const current = await file.stat();
      if (current.size !== info.size || current.mtimeMs !== info.mtimeMs || current.ctimeMs !== info.ctimeMs) throw unavailable();
      return bytes;
    } finally {
      await file.close();
    }
  } catch {
    throw unavailable();
  }
}
