import { constants } from 'node:fs';
import { lstat, open } from 'node:fs/promises';
import { join } from 'node:path';

const maxNoticeBytes = 128 * 1024;
/** Private route helper: callers first admit only their literal public build filenames. */
export async function publicNoticeFile(directory: string, filename: string, head: boolean): Promise<Response | null> {
  try {
    const root = await lstat(directory);
    if (!root.isDirectory() || root.isSymbolicLink()) return null;
    const path = join(directory, filename), candidate = await lstat(path);
    if (!candidate.isFile() || candidate.isSymbolicLink()) return null;
    const file = await open(path, constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK);
    try {
      const stat = await file.stat();
      if (!stat.isFile() || stat.size < 1 || stat.size > maxNoticeBytes) return null;
      // Bound allocation and detect replacement/growth during the read.
      const bytes = Buffer.alloc(stat.size + 1);
      let size = 0;
      while (size < bytes.length) {
        const result = await file.read(bytes, size, bytes.length - size, null);
        if (!result.bytesRead) break;
        size += result.bytesRead;
      }
      if (size !== stat.size) return null;
      return new Response(head ? null : bytes.subarray(0, size), { headers: {
        'Content-Type': 'text/plain; charset=utf-8',
        'Content-Length': String(size),
        'X-Content-Type-Options': 'nosniff',
      } });
    } finally { await file.close(); }
  } catch {
    // No installation paths, exception details or portal HTML are returned.
    return null;
  }
}
