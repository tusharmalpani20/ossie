import { FINISH_BODY_BYTES } from "./content-validation";
import { fileURLToPath } from "node:url";
import { createApi } from "./api";
import { connectDatabase, migrate } from "./database";
import { startProjectMaintenance } from "./project-maintenance";
import { mediaStorageConfig, verifyMediaStorage } from "./media-storage";
import { CAPTURE_TRANSPORT_ALLOWANCE } from "./capture-validation";
import { createCollaboration } from "./collaboration";

const port = Number(Bun.env.PORT || 4000);
const distPath = fileURLToPath(new URL("../dist/", import.meta.url));
const db = Bun.env.DATABASE_URL ? connectDatabase() : null;
if (db) await migrate(db);
const storage = db ? mediaStorageConfig() : null;
if (db && storage) { await verifyMediaStorage(db, storage); startProjectMaintenance(db, storage); }
const collaboration = db ? await createCollaboration(db, Bun.env.PUBLIC_BASE_URL, storage || undefined) : null;
const api = db ? createApi(db, Bun.env.PUBLIC_BASE_URL, storage || undefined, collaboration) : null;
const server = Bun.serve({
  port,
  maxRequestBodySize: Math.max(storage ? storage.maxFileBytes + CAPTURE_TRANSPORT_ALLOWANCE : 0, FINISH_BODY_BYTES),
  websocket: collaboration ? { ...collaboration.adapter.websocket, maxPayloadLength: 2 * 1024 * 1024 + 8192, backpressureLimit: 4 * 1024 * 1024, closeOnBackpressureLimit: true } : { message() {} },
  routes: {
    "/api/health": () => Response.json({ status: "ok" }),
    "/api/ready": async () => {
      if (!db) return Response.json({ status: "missing_database_config" }, { status: 503 });
      try {
        await db`SELECT 1`;
        return Response.json({ status: "ready" });
      } catch {
        return Response.json({ status: "database_unavailable" }, { status: 503 });
      }
    },
    "/assets/*": { dir: `${distPath}/assets` },
    "/brand/*": { dir: `${distPath}/brand` },
  },
  async fetch(request, upgradeServer) {
    if (request.headers.get("upgrade")?.toLowerCase() === "websocket") {
      if (!new URL(request.url).pathname.startsWith("/api/collaboration/") || !collaboration)
        return new Response("This Draft is unavailable.", { status: 404 });
      return collaboration.adapter.handleUpgrade(request, upgradeServer);
    }
    if (new URL(request.url).pathname.startsWith("/api/") || new URL(request.url).pathname === "/.well-known/ossie") {
      return api ? api(request) : Response.json({ error: "Database configuration is required." }, { status: 503 });
    }
    const index = Bun.file(`${distPath}/index.html`);
    if (!(await index.exists())) return new Response("Build the portal with `bun run build` first.", { status: 503 });
    return new Response(index, { headers: { "Content-Type": "text/html; charset=utf-8", "Content-Security-Policy": "frame-ancestors 'none'", "X-Frame-Options": "DENY", "Referrer-Policy": "no-referrer", "X-Content-Type-Options": "nosniff" } });
  },
});
console.log(`Ossie Bun server listening on http://localhost:${server.port}`);
