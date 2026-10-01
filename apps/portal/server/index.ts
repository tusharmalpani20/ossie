import { FINISH_BODY_BYTES } from "./content-validation";
import { fileURLToPath } from "node:url";
import { createApi } from "./api";
import { connectDatabase, migrate } from "./database";
import { startProjectMaintenance } from "./project-maintenance";
import { mediaStorageConfig, verifyMediaStorage } from "./media-storage";
import { CAPTURE_TRANSPORT_ALLOWANCE } from "./capture-validation";

const port = Number(Bun.env.PORT || 4000);
const distPath = fileURLToPath(new URL("../dist/", import.meta.url));
const db = Bun.env.DATABASE_URL ? connectDatabase() : null;
if (db) await migrate(db);
const storage = db ? mediaStorageConfig() : null;
if (db && storage) { await verifyMediaStorage(db, storage); startProjectMaintenance(db, storage); }
const api = db ? createApi(db, Bun.env.PUBLIC_BASE_URL, storage || undefined) : null;
const server = Bun.serve({
  port,
  maxRequestBodySize: Math.max(storage ? storage.maxFileBytes + CAPTURE_TRANSPORT_ALLOWANCE : 0, FINISH_BODY_BYTES),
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
  async fetch(request) {
    if (new URL(request.url).pathname.startsWith("/api/") || new URL(request.url).pathname === "/.well-known/ossie") {
      return api ? api(request) : Response.json({ error: "Database configuration is required." }, { status: 503 });
    }
    const index = Bun.file(`${distPath}/index.html`);
    if (!(await index.exists())) return new Response("Build the portal with `bun run build` first.", { status: 503 });
    return new Response(index, { headers: { "Content-Type": "text/html; charset=utf-8", "Content-Security-Policy": "frame-ancestors 'none'", "X-Frame-Options": "DENY", "Referrer-Policy": "no-referrer", "X-Content-Type-Options": "nosniff" } });
  },
});
console.log(`Ossie Bun server listening on http://localhost:${server.port}`);
