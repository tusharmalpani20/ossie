import { constants } from "node:fs";
import { open } from "node:fs/promises";

type ReadinessQuery = Promise<unknown> & { cancel(): unknown };

/** Keep one actual query until settlement, even if cancellation is noncooperative. */
export function databaseReadinessProbe(start: () => ReadinessQuery) {
  let pending: { query: ReadinessQuery; expired: boolean } | null = null;
  return async (signal: AbortSignal) => {
    signal.throwIfAborted();
    const probe = pending ??= { query: start(), expired: false };
    if (probe.expired) throw new Error("Database readiness probe unavailable");
    const cancel = () => {
      if (probe.expired) return;
      probe.expired = true;
      // A cancellation failure must not escape an abort listener into the server.
      try { probe.query.cancel(); } catch { /* The response deadline still withholds readiness. */ }
    };
    signal.addEventListener("abort", cancel, { once: true });
    try {
      await probe.query;
      if (probe.expired) throw new Error("Database readiness probe unavailable");
    }
    finally {
      signal.removeEventListener("abort", cancel);
      if (pending === probe) pending = null;
    }
  };
}

/** Service readiness: reachable SQL, current collaboration ownership, private media and a served shell. */
export async function readinessResponse(databaseProbe: ((signal: AbortSignal) => Promise<unknown>) | null, portalIndex: string,
  collaborationProbe?: (signal: AbortSignal) => Promise<unknown>, mediaProbe?: (signal: AbortSignal) => Promise<unknown>) {
  if (!databaseProbe) return Response.json({ status: "missing_database_config" }, { status: 503 });
  const controller = new AbortController();
  let timer: ReturnType<typeof setTimeout> | undefined;
  let stage: "database_unavailable" | "collaboration_unavailable" | "media_storage_unavailable" = "database_unavailable";
  try {
    await Promise.race([
      Promise.resolve().then(async () => {
        await databaseProbe(controller.signal);
        controller.signal.throwIfAborted();
        if (collaborationProbe) {
          stage = "collaboration_unavailable";
          await collaborationProbe(controller.signal);
          controller.signal.throwIfAborted();
        }
        if (mediaProbe) {
          stage = "media_storage_unavailable";
          await mediaProbe(controller.signal);
          controller.signal.throwIfAborted();
        }
      }),
      new Promise<never>((_, reject) => {
        timer = setTimeout(() => {
          reject(new Error("Service readiness deadline exceeded"));
          controller.abort();
        }, 3000);
      }),
    ]);
  }
  catch { return Response.json({ status: stage }, { status: 503 }); }
  finally { clearTimeout(timer); }
  try {
    // A directory/empty artifact cannot serve the portal. Read one byte only;
    // nonblocking open prevents an accidentally installed FIFO from hanging.
    const file = await open(portalIndex, constants.O_RDONLY | constants.O_NONBLOCK);
    try {
      const stat = await file.stat();
      if (!stat.isFile() || stat.size < 1) throw new Error("Unavailable portal shell");
      const { bytesRead } = await file.read(Buffer.alloc(1), 0, 1, 0);
      if (bytesRead !== 1) throw new Error("Unavailable portal shell");
    } finally { await file.close(); }
  } catch {
    // Do not reveal installation paths, filesystem errors or database details.
    return Response.json({ status: "portal_build_unavailable" }, { status: 503 });
  }
  return Response.json({ status: "ready" });
}
