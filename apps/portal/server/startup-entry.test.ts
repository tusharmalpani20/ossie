import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const entry = fileURLToPath(new URL("./index.ts", import.meta.url));
const databaseSentinel = "ossie-config-sentinel://synthetic.invalid/database";
let workingDirectory: string;
beforeAll(async () => { workingDirectory = await mkdtemp(join(tmpdir(), "ossie-startup-entry-089-")); });
afterAll(async () => { await rm(workingDirectory, { recursive: true, force: true }); });

function environment(overrides: Record<string, string> = {}) {
  // Deliberately omit the caller's environment and run away from its dotenv files.
  return { NODE_ENV: "production", DATABASE_URL: databaseSentinel, PUBLIC_BASE_URL: "https://startup.example.invalid",
    MEDIA_ROOT: join(workingDirectory, "media"), MEDIA_MAX_FILE_BYTES: "1048576", PORT: "0", ...overrides };
}
async function startup(overrides: Record<string, string>) {
  const child = Bun.spawn([process.execPath, entry], { cwd: workingDirectory, env: environment(overrides), stdout: "pipe", stderr: "pipe" });
  let timedOut = false;
  const timer = setTimeout(() => { timedOut = true; child.kill("SIGKILL"); }, 3000);
  try {
    const [exitCode, stdout, stderr] = await Promise.all([child.exited, new Response(child.stdout).text(), new Response(child.stderr).text()]);
    return { exitCode, timedOut, output: stdout + stderr };
  } finally {
    clearTimeout(timer);
    if (child.exitCode === null) { child.kill("SIGKILL"); await child.exited; }
  }
}

const originError = "PUBLIC_BASE_URL must be an HTTP(S) origin without credentials, path, query or fragment.";
const cases: { name: string; overrides: Record<string, string>; error: string }[] = [
  ...['synthetic-private-port', '-1', '1.5', '65536', 'Infinity'].map(port => ({ name: `invalid port ${port}`, overrides: { PORT: port }, error: 'PORT must be an integer from 0 to 65535.' })),
  { name: "missing production database", overrides: { DATABASE_URL: "" }, error: "Set DATABASE_URL for production startup." },
  { name: "missing production public origin", overrides: { PUBLIC_BASE_URL: "" }, error: "Set PUBLIC_BASE_URL to an HTTPS origin for production startup." },
  { name: "malformed public origin", overrides: { PUBLIC_BASE_URL: "synthetic-invalid-origin" }, error: originError },
  { name: "non-HTTP public origin", overrides: { PUBLIC_BASE_URL: "ftp://startup.example.invalid" }, error: originError },
  { name: "public origin path", overrides: { PUBLIC_BASE_URL: "https://startup.example.invalid/private-path" }, error: originError },
  { name: "public origin credentials", overrides: { PUBLIC_BASE_URL: "https://synthetic-user:synthetic-secret@startup.example.invalid" }, error: originError },
  { name: "public origin query", overrides: { PUBLIC_BASE_URL: "https://startup.example.invalid/?synthetic-secret=1" }, error: originError },
  { name: "public origin fragment", overrides: { PUBLIC_BASE_URL: "https://startup.example.invalid/#synthetic-secret" }, error: originError },
  { name: "insecure production public origin", overrides: { PUBLIC_BASE_URL: "http://startup.example.invalid" }, error: "Use HTTPS for PUBLIC_BASE_URL outside local development." },
  { name: "insecure production loopback origin", overrides: { PUBLIC_BASE_URL: "http://localhost:4000" }, error: "Use HTTPS for PUBLIC_BASE_URL outside local development." },
  { name: "insecure non-local development origin", overrides: { NODE_ENV: "development", PUBLIC_BASE_URL: "http://startup.example.invalid" }, error: "Use HTTPS for PUBLIC_BASE_URL outside local development." },
  { name: "missing production media root", overrides: { MEDIA_ROOT: "" }, error: "Set MEDIA_ROOT for production media storage." },
  { name: "relative media root", overrides: { MEDIA_ROOT: "synthetic-relative-media" }, error: "Media storage needs a private absolute directory." },
  { name: "filesystem root media directory", overrides: { MEDIA_ROOT: "/" }, error: "Media storage needs a private absolute directory." },
  { name: "invalid media byte limit", overrides: { MEDIA_MAX_FILE_BYTES: "0" }, error: "Media upload limit must be a positive byte count." },
];

describe("actual startup entry configuration order", () => {
  for (const { name, overrides, error } of cases) test(`rejects ${name} before SQL construction or listening`, async () => {
    // Unsupported SQL protocol is a constructor sentinel, never a database URL.
    const result = await startup(overrides);
    expect(result.timedOut).toBe(false);
    expect(result.exitCode).not.toBe(0);
    expect(result.output).toContain(error);
    expect(result.output).not.toContain("Unsupported protocol");
    expect(result.output).not.toContain("Ossie Bun server listening");
    expect(result.output).not.toContain("synthetic-secret");
    expect(result.output).not.toContain(databaseSentinel);
  }, 10_000);

  test("development without a database serves health but remains unready", async () => {
    const child = Bun.spawn([process.execPath, entry], { cwd: workingDirectory,
      env: environment({ NODE_ENV: "development", DATABASE_URL: "", PUBLIC_BASE_URL: "", MEDIA_ROOT: "" }), stdout: "pipe", stderr: "pipe" });
    const reader = child.stdout.getReader();
    const stderr = new Response(child.stderr).text();
    let timedOut = false;
    const timer = setTimeout(() => { timedOut = true; child.kill("SIGKILL"); }, 4000);
    try {
      let output = "";
      let port: string | undefined;
      for (;;) {
        const chunk = await reader.read();
        if (chunk.done) throw new Error(`Development server exited before listening: ${await stderr}`);
        output += new TextDecoder().decode(chunk.value);
        port = output.match(/Ossie Bun server listening on http:\/\/localhost:(\d+)/)?.[1];
        if (port) break;
      }
      expect(Number(port)).toBeGreaterThan(0);
      const origin = `http://127.0.0.1:${port}`;
      const health = await fetch(`${origin}/api/health`, { signal: AbortSignal.timeout(1000) });
      expect(health.status).toBe(200);
      expect(await health.json()).toEqual({ status: "ok" });
      const ready = await fetch(`${origin}/api/ready`, { signal: AbortSignal.timeout(1000) });
      expect(ready.status).toBe(503);
      expect(await ready.json()).toEqual({ status: "missing_database_config" });
      expect(timedOut).toBe(false);
    } finally {
      clearTimeout(timer);
      if (child.exitCode === null) child.kill("SIGKILL");
      await child.exited;
      reader.releaseLock();
      await stderr;
    }
  }, 10_000);
});
