import type { SQL } from "bun";

const ownerLock = 752063402;
const unavailable = () => new Error("Draft collaboration is temporarily unavailable.");

/** A pinned backend owns the deployment's one in-memory collaboration process. */
export async function acquireCollaborationLease(db: SQL, onLost: () => void) {
  const connection = await db.reserve();
  let active = false;
  let backend = 0;
  try {
    const rows = await connection`SELECT pg_backend_pid() AS pid,pg_try_advisory_lock(${ownerLock}) AS owned`;
    if (!rows[0]?.owned) { connection.release(); return null; }
    backend = rows[0].pid;
    active = true;
  } catch { connection.release(); throw unavailable(); }
  let checking: Promise<void> | null = null;
  const lose = () => {
    if (!active) return;
    active = false;
    onLost();
    connection.release();
  };
  const check = () => {
    if (!active) return Promise.reject(unavailable());
    if (checking) return checking;
    checking = (async () => {
      try {
        const rows = await connection`SELECT pg_backend_pid() AS pid,EXISTS(
          SELECT 1 FROM pg_locks WHERE pid=pg_backend_pid() AND locktype='advisory'
            AND classid=0 AND objid=${ownerLock} AND objsubid=1 AND granted) AS owned`;
        if (!active || rows[0]?.pid !== backend || !rows[0]?.owned) throw unavailable();
      } catch { lose(); throw unavailable(); }
      finally { checking = null; }
    })();
    return checking;
  };
  return {
    check,
    get active() { return active; },
    async close() {
      if (!active) return;
      active = false;
      try { await connection`SELECT pg_advisory_unlock(${ownerLock})`; }
      finally { connection.release(); }
    },
  };
}
