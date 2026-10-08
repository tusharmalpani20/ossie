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

/** Service readiness: reachable SQL, current collaboration ownership, private media and declared built portal dependencies. */
export async function readinessResponse(databaseProbe: ((signal: AbortSignal) => Promise<unknown>) | null, portalProbe: (signal: AbortSignal) => Promise<unknown>,
  collaborationProbe?: (signal: AbortSignal) => Promise<unknown>, mediaProbe?: (signal: AbortSignal) => Promise<unknown>) {
  if (!databaseProbe) return Response.json({ status: "missing_database_config" }, { status: 503 });
  const controller = new AbortController();
  let timer: ReturnType<typeof setTimeout> | undefined;
  let stage: "database_unavailable" | "collaboration_unavailable" | "media_storage_unavailable" | "portal_build_unavailable" = "database_unavailable";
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
        stage = "portal_build_unavailable";
        await portalProbe(controller.signal);
        controller.signal.throwIfAborted();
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
  return Response.json({ status: "ready" });
}
