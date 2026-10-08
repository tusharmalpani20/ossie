import { describe, expect, test } from "bun:test";
import { SQL } from "bun";
import { chmod, mkdtemp, readdir, rm, stat, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const configured = Bun.env.OSSIE_STARTUP_TEST_DATABASE_URL;
const entry = fileURLToPath(new URL("./index.ts", import.meta.url));

// Provisioning is operator-owned. Never fall back to the application DATABASE_URL.
describe.skipIf(!configured)("actual isolated PostgreSQL startup", () => {
  test("migrates, probes private media and serves readiness; refuses a non-directory media root", async () => {
    const url = new URL(configured!);
    const database = url.pathname.slice(1);
    if (!/^ossie_startup_089_[a-f0-9]{32}$/.test(database)
      || !["localhost", "127.0.0.1", "[::1]"].includes(url.hostname)
      || !["postgres:", "postgresql:"].includes(url.protocol)
      || url.search) throw new Error("Use an explicitly provisioned isolated local startup database.");
    const db = new SQL({ url: configured!, max: 1 });
    const directory = await mkdtemp(join(tmpdir(), "ossie-startup-postgres-089-"));
    let child: Bun.Subprocess<"ignore", "pipe", "pipe"> | undefined;
    let port: number | undefined;
    let output = "";
    let stderr: Promise<string> | undefined;
    async function stop() {
      if (!child) return;
      if (child.exitCode === null) child.kill("SIGKILL");
      await child.exited;
      await stderr;
      child = undefined;
    }
    function spawn(mediaRoot: string) {
      // Explicit environment and separate cwd prevent implicit dotenv/main DB use.
      child = Bun.spawn([process.execPath, entry], { cwd: directory, env: {
        NODE_ENV: "production", DATABASE_URL: configured!,
        PUBLIC_BASE_URL: "https://startup.example.invalid", MEDIA_ROOT: mediaRoot,
        MEDIA_MAX_FILE_BYTES: "1048576", PORT: "0",
      }, stdin: "ignore", stdout: "pipe", stderr: "pipe" });
      stderr = new Response(child.stderr).text();
      return child;
    }
    try {
      const identity = await db`SELECT current_database() AS name`;
      expect(identity[0].name).toBe(database);
      // Refuse reused/populated databases before startup can run maintenance.
      const tables = await db`SELECT tablename FROM pg_tables WHERE schemaname='public'`;
      if (tables.length) throw new Error("Startup acceptance requires an empty provisioned database.");
      const extensions = await db`SELECT extname FROM pg_extension WHERE extname='ulid'`;
      expect(extensions.length).toBe(1);
      const mediaRoot = join(directory, "media");
      const running = spawn(mediaRoot);
      const reader = running.stdout.getReader();
      const deadline = setTimeout(() => running.kill("SIGKILL"), 20_000);
      try {
        for (;;) {
          const chunk = await reader.read();
          if (chunk.done) throw new Error("Isolated startup exited before listening; private diagnostics withheld.");
          output += new TextDecoder().decode(chunk.value);
          const match = output.match(/Ossie Bun server listening on http:\/\/127\.0\.0\.1:(\d+)/);
          if (match) { port = Number(match[1]); break; }
        }
      } finally { clearTimeout(deadline); reader.releaseLock(); }
      expect(port).toBeGreaterThan(0);
      const origin = `http://127.0.0.1:${port}`;
      const health = await fetch(`${origin}/api/health`, { signal: AbortSignal.timeout(2000) });
      expect(health.status).toBe(200);
      expect(await health.json()).toEqual({ status: "ok" });
      const ready = await fetch(`${origin}/api/ready`, { signal: AbortSignal.timeout(4000) });
      expect(ready.status).toBe(200);
      expect(await ready.json()).toEqual({ status: "ready" });
      // The entry must observe a media permission loss after its successful
      // startup write probe; process liveness alone must remain independent.
      try {
        await chmod(mediaRoot, 0o500);
        const unavailable = await fetch(`${origin}/api/ready`, { signal: AbortSignal.timeout(4000) });
        expect(unavailable.status).toBe(503);
        expect(await unavailable.json()).toEqual({ status: "media_storage_unavailable" });
        const alive = await fetch(`${origin}/api/health`, { signal: AbortSignal.timeout(2000) });
        expect(alive.status).toBe(200); expect(await alive.json()).toEqual({ status: "ok" });
        expect((await stat(mediaRoot)).mode & 0o777).toBe(0o500);
        expect(await readdir(mediaRoot)).toEqual([]);
      } finally { await chmod(mediaRoot, 0o700); }
      const recovered = await fetch(`${origin}/api/ready`, { signal: AbortSignal.timeout(4000) });
      expect(recovered.status).toBe(200); expect(await recovered.json()).toEqual({ status: "ready" });
      const migrations = (await readdir(new URL("./migrations/", import.meta.url)))
        .filter(name => /^\d+.*\.sql$/.test(name)).sort();
      const ledger = await db`SELECT name FROM schema_migrations ORDER BY name`;
      expect(ledger.map((row: { name: string }) => row.name)).toEqual(migrations);
      expect((await stat(mediaRoot)).mode & 0o777).toBe(0o700);
      expect(await readdir(mediaRoot)).toEqual([]);
      expect(Number((await db`SELECT count(*) AS total FROM media_file_cleanup`)[0].total)).toBe(0);
      for (const table of ["users", "projects", "media_assets", "sessions"])
        expect(Number((await db.unsafe(`SELECT count(*) AS total FROM ${table}`))[0].total)).toBe(0);
      await stop();
      // Check exact child/listener retirement before a second real startup.
      expect(await fetch(`${origin}/api/health`, { signal: AbortSignal.timeout(500) }).then(() => true, () => false)).toBe(false);
      const invalidRoot = join(directory, "not-a-directory");
      await writeFile(invalidRoot, "owned synthetic media path", { mode: 0o600 });
      const refusing = spawn(invalidRoot);
      const refusedOutput = new Response(refusing.stdout).text();
      const refusalDeadline = setTimeout(() => refusing.kill("SIGKILL"), 5000);
      let code: number;
      try { code = await refusing.exited; } finally { clearTimeout(refusalDeadline); }
      const refused = await refusedOutput;
      const diagnostics = await stderr!;
      expect(code).not.toBe(0);
      expect(refused).not.toContain("Ossie Bun server listening");
      expect(diagnostics).toContain("EEXIST");
      if (output.includes(configured!) || refused.includes(configured!) || diagnostics.includes(configured!))
        throw new Error("Startup disclosed its private database configuration.");
      expect((await db`SELECT name FROM schema_migrations ORDER BY name`).map((row: { name: string }) => row.name)).toEqual(migrations);
    } finally {
      try {
        await stop();
        await db.close();
        // PostgreSQL can briefly retain a backend after an exact SIGKILL. Close
        // the test pool too, then verify retirement from one independent probe.
        const verifier = new SQL({ url: configured!, max: 1 });
        try {
          const deadline = Date.now() + 2000;
          let remaining: number;
          do {
            const rows = await verifier`SELECT count(*) AS total FROM pg_stat_activity
              WHERE datname=current_database() AND pid<>pg_backend_pid()`;
            remaining = Number(rows[0].total);
            if (!remaining) break;
            await Bun.sleep(25);
          } while (Date.now() < deadline);
          expect(remaining).toBe(0);
        } finally { await verifier.close(); }
      } finally {
        await db.close();
        await rm(directory, { recursive: true, force: true });
      }
    }
  }, 30_000);
});
