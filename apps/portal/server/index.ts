import { loadEmailConfiguration, startEmailWorker } from "./email-delivery";
import { FINISH_BODY_BYTES } from "./content-validation";
import { fileURLToPath } from "node:url";
import { createApi } from "./api";
import { connectDatabase, migrate } from "./database";
import { startProjectMaintenance } from "./project-maintenance";
import { mediaStorageConfig, verifyMediaStorage } from "./media-storage";
import { CAPTURE_TRANSPORT_ALLOWANCE } from "./capture-validation";
import { createCollaboration } from "./collaboration";
import { portalShellHeaders } from "./portal-shell-headers";
import { databaseReadinessProbe, readinessResponse } from "./readiness-response";
import { fontNoticeResponse } from "./font-notice-response";
import { dataNoticeResponse } from "./data-notice-response";
import { portalBuildReadinessProbe } from "./portal-build-readiness";
import { mediaReadinessProbe } from "./media-readiness";
import { startupBindAddress, startupConfiguration, startupPort } from "./startup-config";
import { mcpStartupOptions, startMcpRuntime, verifyMcpExportRoot } from "./mcp/startup";

const port = startupPort(Bun.env.PORT);
const hostname = startupBindAddress(Bun.env.SERVER_BIND_ADDRESS);
const distPath = fileURLToPath(new URL("../dist/", import.meta.url));
const portalIndexPath = `${distPath}/index.html`;
// Reject unusable deployment configuration before connecting or applying migrations.
const config = startupConfiguration(Bun.env);
const emailConfiguration = loadEmailConfiguration(Bun.env, config.publicOrigin);
const storage = config.databaseUrl ? mediaStorageConfig() : null;
const mcpOptions = mcpStartupOptions({
  MCP_OAUTH_SECRET: Bun.env.MCP_OAUTH_SECRET,
  MCP_EXPORT_ROOT: Bun.env.MCP_EXPORT_ROOT,
  MCP_EXPORT_STORAGE_BYTES: Bun.env.MCP_EXPORT_STORAGE_BYTES,
}, config, storage);
const db = config.databaseUrl ? connectDatabase(config.databaseUrl) : null;
if (db) await migrate(db);
if (db && storage) { await verifyMediaStorage(db, storage); startProjectMaintenance(db, storage); }
const collaboration = db ? await createCollaboration(db, config.publicOrigin, storage || undefined) : null;
const mcp = db && collaboration && mcpOptions
  ? await startMcpRuntime(db, mcpOptions, collaboration)
  : null;
const api = db ? createApi(db, config.publicOrigin, storage || undefined, collaboration, emailConfiguration,
  mcp ? { agentConnections: true } : undefined) : null;
const readinessProbe = db ? databaseReadinessProbe(() => db`SELECT 1`) : null;
const portalProbe = portalBuildReadinessProbe(portalIndexPath);
const projectMediaProbe = storage ? mediaReadinessProbe(storage) : undefined;
const mediaProbe = projectMediaProbe ? async (signal: AbortSignal) => {
  await projectMediaProbe(signal);
  signal.throwIfAborted();
  if (mcpOptions) await verifyMcpExportRoot(mcpOptions.exportStorage, mcpOptions.media);
} : undefined;
const server = Bun.serve({
  port,
  hostname,
  maxRequestBodySize: Math.max(storage ? storage.maxFileBytes + CAPTURE_TRANSPORT_ALLOWANCE : 0, FINISH_BODY_BYTES),
  websocket: collaboration ? { ...collaboration.adapter.websocket, maxPayloadLength: 2 * 1024 * 1024 + 8192, backpressureLimit: 4 * 1024 * 1024, closeOnBackpressureLimit: true } : { message() {} },
  routes: {
    "/api/health": () => Response.json({ status: "ok" }),
    "/api/ready": () => readinessResponse(readinessProbe, portalProbe, async signal => {
      if (!collaboration) throw new Error("Draft collaboration is temporarily unavailable.");
      await collaboration.checkReadiness(signal);
    }, mediaProbe),
    "/assets/*": { dir: `${distPath}/assets` },
    "/brand/*": { dir: `${distPath}/brand` },
    "/font-licenses/*": (request) => fontNoticeResponse(request, `${distPath}/font-licenses`),
    "/data-licenses/*": (request) => dataNoticeResponse(request, `${distPath}/data-licenses`),
  },
  async fetch(request, upgradeServer) {
    const { pathname } = new URL(request.url);
    if (request.headers.get("upgrade")?.toLowerCase() === "websocket") {
      if (!pathname.startsWith("/api/collaboration/") || !collaboration)
        return new Response("This Draft is unavailable.", { status: 404 });
      return collaboration.adapter.handleUpgrade(request, upgradeServer);
    }
    const mcpResponse = await mcp?.fetch(request);
    if (mcpResponse) return mcpResponse;
    if (pathname.startsWith("/api/") || pathname === "/.well-known/ossie") {
      return api ? api(request, upgradeServer.requestIP(request)?.address) : Response.json({ error: "Database configuration is required." }, { status: 503 });
    }
    const index = Bun.file(portalIndexPath);
    if (!(await index.exists())) return new Response("Build the portal with `bun run build` first.", { status: 503 });
    return new Response(index, { headers: portalShellHeaders(pathname) });
  },
});
console.log(`Ossie Bun server listening on ${server.url}`);

// Email work starts only after HTTP/collaboration startup has succeeded.
const emailWorker = db ? startEmailWorker(db, emailConfiguration) : null;
let stopping = false;
for (const signal of ["SIGTERM", "SIGINT"] as const) {
  process.on(signal, async () => {
    if (stopping) return;
    stopping = true;
    await emailWorker?.stop();
    await server.stop(true);
    await mcp?.close();
    await collaboration?.close();
    await db?.close();
    process.exit(0);
  });
}
