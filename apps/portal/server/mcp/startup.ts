import type { SQL } from "bun";
import { lstat, realpath } from "node:fs/promises";
import { Pool } from "pg";
import { ensureMediaRoot, type MediaStorage } from "../media-storage";
import { createMcpApplication, type McpApplicationOptions } from "./application";
import { maintainMcpState } from "./artifact-maintenance";
import { mcpExportStorageBudget } from "./artifact-lifecycle";
import { mcpExportStorageConfig, type McpExportStorage } from "./export-run";
import { migrateMcp } from "./migrate";

type Environment = { MCP_OAUTH_SECRET?: string; MCP_EXPORT_ROOT?: string; MCP_EXPORT_STORAGE_BYTES?: string };

export function mcpStartupOptions(environment: Environment, config: { databaseUrl?: string; publicOrigin?: string }, media: MediaStorage | null) {
  const secret = environment.MCP_OAUTH_SECRET;
  if (!secret) return null;
  if (Buffer.byteLength(secret.trim()) < 32 || secret !== secret.trim()) {
    throw new Error("MCP_OAUTH_SECRET must be a stable secret of at least 32 bytes without surrounding whitespace.");
  }
  if (!config.databaseUrl || !config.publicOrigin || !media) {
    throw new Error("MCP requires DATABASE_URL, PUBLIC_BASE_URL and private Project media storage.");
  }
  if (!environment.MCP_EXPORT_ROOT) throw new Error("Set MCP_EXPORT_ROOT for private exports.");
  const exportStorage = mcpExportStorageConfig({
    storageRoot: environment.MCP_EXPORT_ROOT,
    budgetBytes: mcpExportStorageBudget(environment.MCP_EXPORT_STORAGE_BYTES),
  }, media.storageRoot);
  return { secret, origin: config.publicOrigin, databaseUrl: config.databaseUrl, exportStorage, media };
}

export async function verifyMcpExportRoot(storage: McpExportStorage, media: MediaStorage) {
  const stat = await lstat(storage.storageRoot);
  if (!stat.isDirectory() || stat.isSymbolicLink() || (stat.mode & 0o077) !== 0) {
    throw new Error("Private export storage must be an access-restricted directory.");
  }
  // Parent symlinks can alias a lexically separate path to the media tree.
  const [storageRoot, mediaRoot] = await Promise.all([realpath(storage.storageRoot), realpath(media.storageRoot)]);
  mcpExportStorageConfig({ storageRoot, budgetBytes: storage.budgetBytes }, mediaRoot);
}

export async function startMcpRuntime(db: SQL, options: NonNullable<ReturnType<typeof mcpStartupOptions>>,
  collaboration: McpApplicationOptions["collaboration"]) {
  const { databaseUrl, exportStorage, media } = options;
  await ensureMediaRoot({ storageRoot: exportStorage.storageRoot, maxFileBytes: exportStorage.budgetBytes });
  await verifyMcpExportRoot(exportStorage, media);
  await migrateMcp(db);
  const provider = new Pool({ connectionString: databaseUrl, max: 8, connectionTimeoutMillis: 3000 });
  provider.on("error", () => console.error("An idle MCP OAuth database connection ended."));
  let application: ReturnType<typeof createMcpApplication>;
  try {
    await provider.query("SELECT 1 FROM mcp_oauth_clients LIMIT 0");
    await maintainMcpState(db, exportStorage);
    application = createMcpApplication(db, provider, { ...options, collaboration });
  } catch (error) {
    await provider.end();
    throw error;
  }
  let maintenance: Promise<void> | undefined;
  const timer = setInterval(() => {
    maintenance ??= maintainMcpState(db, exportStorage).catch(() => {
      console.error("MCP cleanup scan failed; retrying at the next maintenance interval.");
    }).finally(() => { maintenance = undefined; });
  }, 60_000);
  timer.unref();
  return {
    fetch: application.fetch,
    close: async () => {
      clearInterval(timer);
      application.close();
      await maintenance;
      await provider.end();
    },
  };
}
