import { fileURLToPath } from "node:url";
import { createApi } from "./api";
import { connectDatabase, migrate } from "./database";
import { startProjectMaintenance } from "./project-maintenance";

const port = Number(Bun.env.PORT || 4000);
const distPath = fileURLToPath(new URL("../dist/", import.meta.url));
const db = Bun.env.DATABASE_URL ? connectDatabase() : null;
if (db) await migrate(db);
if (db) startProjectMaintenance(db);
const api = db ? createApi(db, Bun.env.PUBLIC_BASE_URL) : null;
const server = Bun.serve({
  port,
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
    if (new URL(request.url).pathname.startsWith("/api/")) {
      return api ? api(request) : Response.json({ error: "Database configuration is required." }, { status: 503 });
    }
    const index = Bun.file(`${distPath}/index.html`);
    if (!(await index.exists())) return new Response("Build the portal with `bun run build` first.", { status: 503 });
    return new Response(index, { headers: { "Content-Type": "text/html; charset=utf-8", "Content-Security-Policy": "frame-ancestors 'none'", "X-Frame-Options": "DENY", "Referrer-Policy": "no-referrer", "X-Content-Type-Options": "nosniff" } });
  },
});
console.log(`Ossie Bun server listening on http://localhost:${server.port}`);
