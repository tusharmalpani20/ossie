import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { testDatabaseEnvironment } from "../../../../scripts/test";
import { createHttpFixture } from "../http-test-fixture";

export async function createMountedMcpFixture(https = false) {
  const environment = testDatabaseEnvironment(Bun.env);
  if (Bun.env.DATABASE_URL !== environment.DATABASE_URL) throw new Error("Use the isolated MCP acceptance database.");
  const root = await mkdtemp(join(tmpdir(), "ossie-mcp-mounted-"));
  const mediaRoot = join(root, "media");
  const exportRoot = join(root, "private-exports");
  const native = createHttpFixture({ storageRoot: mediaRoot }, { schemaPrefix: "ossie_mcp_mount" });
  const target = new URL(environment.DATABASE_URL!);
  target.searchParams.set("options", `-c search_path=${native.schema},public`);
  const secret = crypto.randomUUID() + crypto.randomUUID();
  let forward: string | null = null;
  let tls: { key: Bun.BunFile; cert: Bun.BunFile } | undefined;
  if (https) {
    const key = join(root, "key.pem"), cert = join(root, "cert.pem");
    const generate = Bun.spawn(["openssl", "req", "-new", "-x509", "-newkey", "rsa:2048", "-nodes",
      "-days", "1", "-subj", "/CN=127.0.0.1", "-addext", "subjectAltName=IP:127.0.0.1", "-keyout", key, "-out", cert],
    { stdout: "ignore", stderr: "ignore" });
    if (await generate.exited !== 0) {
      await rm(root, { recursive: true, force: true });
      throw new Error("The disposable MCP TLS certificate could not be created.");
    }
    tls = { key: Bun.file(key), cert: Bun.file(cert) };
  }
  const proxy = Bun.serve({
    hostname: "127.0.0.1", port: 0, tls,
    fetch(request) {
      if (!forward) return new Response(null, { status: 503 });
      const url = new URL(request.url);
      const headers = new Headers(request.headers);
      headers.set("Host", url.host);
      headers.set("X-Forwarded-Host", "unrelated.example");
      return fetch(new URL(url.pathname + url.search, forward), {
        method: request.method, headers, body: request.body, redirect: "manual",
      });
    },
  });
  const origin = proxy.url.origin;
  const entry = fileURLToPath(new URL("../index.ts", import.meta.url));
  let child: Bun.Subprocess<"ignore", "pipe", "ignore"> | undefined;
  let output: Promise<void> | undefined;
  async function shutdown() {
    forward = null;
    if (!child) return;
    const owned = child;
    owned.kill("SIGTERM");
    const timer = setTimeout(() => owned.kill("SIGKILL"), 5000);
    try {
      const exit = await owned.exited;
      await output;
      if (exit !== 0) throw new Error(`The isolated MCP server exited with code ${exit}.`);
    } finally {
      clearTimeout(timer);
      child = undefined;
      output = undefined;
    }
  }
  async function start() {
    if (child) throw new Error("Stop the owned MCP server before restarting.");
    const current = Bun.spawn([process.execPath, entry], {
      stdin: "ignore", stdout: "pipe", stderr: "ignore", cwd: root,
      env: {
        NODE_ENV: "development", PATH: Bun.env.PATH, DATABASE_URL: target.href,
        MEDIA_ROOT: mediaRoot, MCP_EXPORT_ROOT: exportRoot, MCP_OAUTH_SECRET: secret,
        PUBLIC_BASE_URL: origin, PORT: "0", SERVER_BIND_ADDRESS: "127.0.0.1",
      },
    });
    child = current;
    const ready = Promise.withResolvers<string>();
    output = (async () => {
      let firstLine = "";
      const reader = current.stdout.getReader();
      try {
        for (;;) {
          const { done, value } = await reader.read();
          if (done) break;
          if (forward) continue;
          firstLine = (firstLine + Buffer.from(value).toString("utf8")).slice(-4096);
          const match = /Ossie Bun server listening on (http:\/\/127\.0\.0\.1:\d+)/.exec(firstLine);
          if (match) ready.resolve(match[1]!);
        }
      } finally { reader.releaseLock(); }
    })();
    const timer = setTimeout(() => ready.reject(new Error("The isolated MCP server did not start.")), 15_000);
    try {
      forward = await Promise.race([ready.promise, current.exited.then(exit => {
        throw new Error(`The isolated MCP server exited before listening with code ${exit}.`);
      })]);
    } finally { clearTimeout(timer); }
  }
  async function close() {
    try { await shutdown(); }
    finally {
      proxy.stop(true);
      try { await native.teardown(); }
      finally { await rm(root, { recursive: true, force: true }); }
    }
  }
  try { await native.setup(); }
  catch (error) { await close(); throw error; }
  return { native, origin, mediaRoot, exportRoot, ca: await tls?.cert.text(), start, shutdown, close };
}
