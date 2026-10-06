import { constants } from "node:fs";
import { open } from "node:fs/promises";

/** Service readiness only: database reachability and the portal shell we serve. */
export async function readinessResponse(databaseProbe: (() => Promise<unknown>) | null, portalIndex: string) {
  if (!databaseProbe) return Response.json({ status: "missing_database_config" }, { status: 503 });
  try { await databaseProbe(); }
  catch { return Response.json({ status: "database_unavailable" }, { status: 503 }); }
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
