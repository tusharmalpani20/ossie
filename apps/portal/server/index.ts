import { SQL } from "bun";
import { fileURLToPath } from "node:url";

const port = Number(Bun.env.PORT || 4000);
const distPath = fileURLToPath(new URL("../dist/", import.meta.url));
const databaseUrl = Bun.env.DATABASE_URL;

const server = Bun.serve({
  port,
  routes: {
    "/api/health": () => Response.json({ status: "ok" }),
    "/api/ready": async () => {
      if (!databaseUrl) {
        return Response.json({ status: "missing_database_config" }, { status: 503 });
      }

      const db = new SQL(databaseUrl);
      try {
        await db`SELECT 1`;
        return Response.json({ status: "ready" });
      } catch {
        return Response.json({ status: "database_unavailable" }, { status: 503 });
      } finally {
        await db.close();
      }
    },
    "/assets/*": { dir: `${distPath}/assets` },
    "/brand/*": { dir: `${distPath}/brand` },
  },
  async fetch(request) {
    const path = new URL(request.url).pathname;
    if (path.startsWith("/api/")) {
      return Response.json({ error: "not_found" }, { status: 404 });
    }
    const index = Bun.file(`${distPath}/index.html`);
    if (!(await index.exists())) {
      return new Response("Build the portal with `bun run build` first.", { status: 503 });
    }
    return new Response(index, { headers: { "Content-Type": "text/html; charset=utf-8" } });
  },
});

console.log(`Ossie Bun server listening on http://localhost:${server.port}`);
