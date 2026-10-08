import { constants } from 'node:fs';
import { access, lstat, open } from 'node:fs/promises';
import type { MediaStorage } from './media-storage';

async function checkDirectory(storage: MediaStorage) {
  const directory = await open(storage.storageRoot,
    constants.O_RDONLY | constants.O_DIRECTORY | constants.O_NOFOLLOW | constants.O_NONBLOCK);
  try {
    const stat = await directory.stat();
    if (!stat.isDirectory() || (stat.mode & 0o077) !== 0) throw Error('Private media directory unavailable');
    await access(storage.storageRoot, constants.R_OK | constants.W_OK | constants.X_OK);
    // Access checks use the pathname. Do not accept a different directory (or
    // symlink) installed while the original handle was being checked.
    const current = await lstat(storage.storageRoot);
    if (!current.isDirectory() || current.isSymbolicLink() || (current.mode & 0o077) !== 0
      || current.dev !== stat.dev || current.ino !== stat.ino) throw Error('Private media directory unavailable');
  } finally { await directory.close(); }
}

/** Read-only: permissions/identity, not a guarantee of space or future writes. */
export function mediaReadinessProbe(storage: MediaStorage) {
  let pending: { work: Promise<void>; expired: boolean } | null = null;
  return async (signal: AbortSignal) => {
    signal.throwIfAborted();
    const probe = pending ??= { work: checkDirectory(storage), expired: false };
    if (probe.expired) throw Error('Media readiness probe unavailable');
    const expire = () => { probe.expired = true; };
    signal.addEventListener('abort', expire, { once: true });
    try {
      await probe.work;
      signal.throwIfAborted();
      if (probe.expired) throw Error('Media readiness probe unavailable');
    } finally {
      signal.removeEventListener('abort', expire);
      // A timed-out filesystem call still owns its slot and handle until it
      // actually finishes. Never create an unbounded queue behind a stalled FS.
      if (pending === probe) pending = null;
    }
  };
}
