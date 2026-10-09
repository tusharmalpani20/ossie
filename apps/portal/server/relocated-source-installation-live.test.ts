import { describe, expect, test } from "bun:test";
import { SQL } from "bun";
import { createHash } from "node:crypto";
import { mkdir, mkdtemp, readFile, readdir, realpath, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join, relative, sep } from "node:path";
import { fileURLToPath } from "node:url";
import { copyRelocatedSourceInstallation } from "./relocated-source-installation-fixture";
import { prepareFreshSourceInstallation } from "./fresh-source-installation-fixture";
import { listeningSockets } from "./owned-listening-sockets";

const freshConfigured = Bun.env.OSSIE_FRESH_BOOT_TEST_DATABASE_URL;
const fresh = !!freshConfigured;
const configured = freshConfigured || Bun.env.OSSIE_RELOCATED_INSTALL_TEST_DATABASE_URL;
const source = fileURLToPath(new URL("../../../", import.meta.url)).replace(/\/$/, "");
const pause = () => new Promise<void>(resolve => setTimeout(resolve, 25));
function fail(message: string): never { throw new Error(message); }
async function bounded<T>(task: Promise<T>, milliseconds: number, message: string): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try { return await Promise.race([task, new Promise<never>((_, reject) => { timer = setTimeout(() => reject(new Error(message)), milliseconds); })]); }
  finally { clearTimeout(timer); }
}
async function processIdentity(pid: number) {
  try {
    const text = await readFile(`/proc/${pid}/stat`, "utf8");
    return text.slice(text.lastIndexOf(")") + 2).split(" ")[19]!;
  } catch { return null; }
}
type SessionState = { user: { id: string; name: string } | null; organizations: { id: string; role: string; name: string }[]; activeOrganizationId: string | null };

// Explicitly provision an empty local database. There is no application URL fallback,
// optional fresh installation is test-owned; no release/TLS/installed-extension claim.
describe.skipIf(!configured || process.platform !== "linux")("relocated source installation on current Linux/Bun", () => {
  test("starts the copied workspace, delivers real resources and admits the first normal account", async () => {
    let url: URL;
    try { url = new URL(configured!); } catch { fail("Use a valid private relocated-install database URL."); }
    const database = url.pathname.slice(1);
    if (!(fresh ? /^ossie_fresh_boot_167_[a-f0-9]{32}$/ : /^ossie_relocated_158_[a-f0-9]{32}$/).test(database) || !["localhost", "127.0.0.1", "[::1]"].includes(url.hostname)
      || !["postgres:", "postgresql:"].includes(url.protocol) || url.search || url.hash)
      fail("Use an explicitly provisioned empty local relocated-install database.");
    const db = new SQL({ url: configured!, max: 1, connectionTimeout: 5 });
    const root = await mkdtemp(join(tmpdir(), fresh ? "ossie-fresh-boot-167-" : "ossie-relocated-install-158-"));
    const evidence = fresh ? await mkdtemp(join(tmpdir(), "ossie-fresh-boot167-evidence-")) : null;
    const destination = join(root, "workspace"), mediaRoot = join(root, "media"), temporary = join(root, "temporary");
    let child: Bun.Subprocess<"ignore", "pipe", "pipe"> | undefined;
    const owned = new Map<number, string>();
    let startupTask: Promise<void> | undefined, outputTask: Promise<void> | undefined, errorTask: Promise<void> | undefined;
    let port = 0;
    let fixtureVerified = false;
    let proof: unknown = null;
    let completed = false;
    let retirementVerified = false;
    let sqlClosed = false;
    async function rememberProcesses() {
      if (!child) return;
      // The detached Bun wrapper owns a new Linux session/process group. Its
      // surviving entry remains discoverable even if the wrapper exits first.
      for (const name of await readdir("/proc")) {
        if (!/^\d+$/.test(name)) continue;
        try {
          const text = await readFile(`/proc/${name}/stat`, "utf8");
          const fields = text.slice(text.lastIndexOf(")") + 2).split(" ");
          if (Number(fields[2]) === child.pid && Number(fields[3]) === child.pid && !owned.has(Number(name))) owned.set(Number(name), fields[19]!);
        } catch { /* A concurrently exiting process is not an ownership claim. */ }
      }
    }
    async function drain(stream: ReadableStream<Uint8Array>) {
      const reader = stream.getReader(); let total = 0;
      try {
        for (;;) {
          const chunk = await reader.read(); if (chunk.done) return;
          total += chunk.value.byteLength;
          if (total > 256 * 1024) { child?.kill("SIGKILL"); fail("Relocated entry exceeded its private diagnostic bound."); }
        }
      } finally { reader.releaseLock(); }
    }
    async function request(path: string, options: RequestInit = {}, limit = 1024 * 1024) {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 10_000);
      let reader: ReadableStreamDefaultReader<Uint8Array> | undefined;
      try {
        const response = await fetch(`http://127.0.0.1:${port}${path}`, { ...options, redirect: "error", signal: controller.signal });
        const chunks: Uint8Array[] = []; let size = 0;
        reader = response.body?.getReader();
        if (reader) for (;;) {
          const chunk = await reader.read(); if (chunk.done) break;
          size += chunk.value.byteLength;
          if (size > limit) { controller.abort(); fail("Relocated response exceeded its byte bound."); }
          chunks.push(chunk.value);
        }
        return { status: response.status, headers: response.headers, bytes: Buffer.concat(chunks, size) };
      } finally { clearTimeout(timer); reader?.releaseLock(); }
    }
    try {
      expect((await bounded(db`SELECT current_database() AS name`, 10_000, "Fixture database identity check timed out."))[0].name).toBe(database);
      await db`SET statement_timeout='10000'`;
      expect(await db`SELECT tablename FROM pg_tables WHERE schemaname NOT LIKE 'pg_%' AND schemaname<>'information_schema'`).toHaveLength(0);
      expect(await db`SELECT extname FROM pg_extension WHERE extname='ulid'`).toHaveLength(1);
      fixtureVerified = true;
      const prepared = fresh ? await prepareFreshSourceInstallation({ source, ownedRoot: root, evidence: evidence! }) : null;
      if (!prepared) { await mkdir(destination, { mode: 0o700 }); await mkdir(temporary, { mode: 0o700 }); }
      if (prepared) expect(prepared.workspace).toBe(destination);
      const receipt = prepared?.sourceReceipt ?? await copyRelocatedSourceInstallation(source, destination);
      // Fresh source receipts deliberately contain no prebuild. The preparation
      // helper freezes the independently hashed generated output before entry.
      const servedFiles = prepared ? prepared.generatedOutputs.filter(file => file.path.startsWith("apps/portal/dist/")) : receipt.files;
      expect(receipt.links.every(link => !link.target.startsWith("/"))).toBe(true);
      for (const name of ["@ossie/shared", "@hocuspocus/server", "sharp", "fflate", "playwright-core"]) {
        const resolved = await realpath(Bun.resolveSync(name, join(destination, "apps/portal/server")));
        const path = relative(destination, resolved);
        expect(path !== ".." && !path.startsWith(`..${sep}`) && !path.startsWith("/")).toBe(true);
      }
      // Reserve a current loopback port briefly so the configured development
      // origin is literal before startup. Failure to reacquire it fails this test.
      const reservation = Bun.serve({ hostname: "127.0.0.1", port: 0, fetch: () => new Response("owned reservation") });
      port = reservation.port!; reservation.stop(true);
      const origin = `http://127.0.0.1:${port}`;
      child = Bun.spawn([process.execPath, "run", "start"], { cwd: destination, env: {
        PATH: `${dirname(process.execPath)}:/usr/bin:/bin`, NODE_ENV: "development",
        DATABASE_URL: configured!, PUBLIC_BASE_URL: origin, MEDIA_ROOT: mediaRoot,
        SERVER_BIND_ADDRESS: "127.0.0.1", PORT: String(port), TMPDIR: temporary,
      }, detached: true, stdin: "ignore", stdout: "pipe", stderr: "pipe" });
      await rememberProcesses();
      errorTask = drain(child.stderr); void errorTask.catch(() => {});
      const stdout = child.stdout.getReader(); let startup = "", listening = false;
      try {
        startupTask = (async () => {
          for (;;) {
            const chunk = await stdout.read();
            if (chunk.done) fail("Copied source entry exited before listening; private diagnostics withheld.");
            startup += new TextDecoder().decode(chunk.value);
            if (startup.length > 64 * 1024) fail("Copied source entry exceeded its startup output bound.");
            if (startup.includes(`Ossie Bun server listening on ${origin}`)) { listening = true; return; }
          }
        })();
        await bounded(startupTask, 30_000, "Copied source entry did not become ready in time; private diagnostics withheld.");
      } finally {
        if (!listening) await bounded(stdout.cancel(), 1_000, "Startup stream cancellation timed out.").catch(() => {});
        try { stdout.releaseLock(); } catch { /* Cleanup kills the group and awaits the pending startup read. */ }
      }
      outputTask = drain(child.stdout); void outputTask.catch(() => {});
      await rememberProcesses();
      const serving = [];
      for (const pid of owned.keys()) {
        const sockets = await listeningSockets(pid).catch(() => []);
        if (sockets.some(socket => socket.port === port)) {
          expect(await realpath(`/proc/${pid}/cwd`)).toBe(destination);
          const command = await readFile(`/proc/${pid}/cmdline`, "utf8");
          expect(command).toContain("apps/portal/server/index.ts");
          expect(command).not.toContain(source);
          serving.push(pid);
        }
      }
      expect(serving).toHaveLength(1);
      expect((await request("/api/health")).status).toBe(200);
      expect((await request("/api/ready")).status).toBe(200);
      const migrations = (await readdir(join(destination, "apps/portal/server/migrations"))).filter(name => /^\d+.*\.sql$/.test(name)).sort();
      expect(migrations.length).toBeGreaterThan(0);
      expect((await db`SELECT name FROM schema_migrations ORDER BY name`).map((row: { name: string }) => row.name)).toEqual(migrations);
      if (fresh) {
        expect(migrations).toHaveLength(73);
        expect(migrations.at(-1)).toBe("073-step-screenshot-capture.sql");
        expect(await db`SELECT id FROM step_screenshot_capture_operations`).toHaveLength(0);
      }
      const index = await request("/"); expect(index.status).toBe(200);
      expect(index.headers.get("content-type")).toContain("text/html");
      expect(createHash("sha256").update(index.bytes).digest("hex")).toBe(servedFiles.find(file => file.path === "apps/portal/dist/index.html")!.sha256);
      const manifest = JSON.parse(await readFile(join(destination, "apps/portal/dist/.vite/manifest.json"), "utf8")) as Record<string, { file: string; css?: string[]; assets?: string[] }>;
      const resources = new Set(Object.values(manifest).flatMap(entry => [entry.file, ...(entry.css || []), ...(entry.assets || [])]));
      const indexReferences: string[] = [];
      await new HTMLRewriter().on("script[src]", { element(element) { indexReferences.push(element.getAttribute("src")!); } })
        .on('link[rel="stylesheet"]', { element(element) { indexReferences.push(element.getAttribute("href")!); } })
        .transform(new Response(index.bytes)).text();
      expect(indexReferences).toContain(`/${manifest["index.html"]!.file}`);
      for (const css of manifest["index.html"]!.css || []) expect(indexReferences).toContain(`/${css}`);
      for (const file of servedFiles) if (/^apps\/portal\/dist\/(assets|brand|font-licenses|data-licenses)\//.test(file.path)) resources.add(file.path.slice("apps/portal/dist/".length));
      expect([...resources].some(path => path.endsWith(".js"))).toBe(true);
      expect([...resources].some(path => path.endsWith(".css"))).toBe(true);
      expect([...resources].some(path => path.endsWith(".woff2"))).toBe(true);
      expect(resources.has("brand/ossie-app-icon-64.png")).toBe(true);
      expect(resources.has("font-licenses/NOTICE.txt")).toBe(true);
      expect(resources.has("data-licenses/UNICODE-LICENSE.txt")).toBe(true);
      for (const path of [...resources].sort()) {
        expect(/^(assets|brand|font-licenses|data-licenses)\/[A-Za-z0-9._/-]+$/.test(path) && !path.split("/").includes("..")).toBe(true);
        const file = servedFiles.find(file => file.path === `apps/portal/dist/${path}`)!;
        expect(file).toBeDefined();
        const asset = await request(`/${path}`, {}, file.bytes + 1);
        expect(asset.status).toBe(200);
        expect(asset.bytes.length).toBe(file.bytes);
        expect(createHash("sha256").update(asset.bytes).digest("hex")).toBe(file.sha256);
        const mime = asset.headers.get("content-type")?.split(";")[0] ?? "";
        if (path.endsWith(".js")) expect(["application/javascript", "text/javascript"]).toContain(mime);
        else if (path.endsWith(".css")) expect(mime).toBe("text/css");
        else if (path.endsWith(".woff2")) expect(mime).toBe("font/woff2");
        else if (path.endsWith(".png")) expect(mime).toBe("image/png");
        else if (path.endsWith(".txt")) expect(mime).toBe("text/plain");
        else expect(mime).not.toBe("text/html");
      }
      const discovery = await request("/.well-known/ossie"); expect(discovery.status).toBe(200);
      expect(JSON.parse(discovery.bytes.toString()).instance.origin).toBe(origin);
      const signup = await request("/api/auth/signup", { method: "POST", headers: { origin, "content-type": "application/json" }, body: JSON.stringify({
        name: "Relocated first author", email: "relocated158@example.test", password: "synthetic-relocated-password-158", confirmation: "synthetic-relocated-password-158",
      }) });
      expect(signup.status).toBe(201);
      const cookie = signup.headers.get("set-cookie")!;
      expect(cookie?.includes("HttpOnly")).toBe(true); expect(cookie?.includes("SameSite=Lax")).toBe(true);
      const first = JSON.parse(signup.bytes.toString()) as SessionState;
      expect(first.user?.name).toBe("Relocated first author"); expect(first.organizations).toEqual([]);
      expect(first.activeOrganizationId).toBeNull();
      const sessionCookie = cookie.split(";")[0]!;
      const organization = await request("/api/organizations", { method: "POST", headers: { origin, cookie: sessionCookie, "content-type": "application/json" }, body: JSON.stringify({ name: "Relocated first Organization", slug: "relocated-first-organization" }) });
      expect(organization.status).toBe(201);
      const state = JSON.parse(organization.bytes.toString()) as SessionState;
      expect(state.organizations).toHaveLength(1); expect(state.organizations[0]!.role).toBe("admin");
      expect(state.activeOrganizationId).toBe(state.organizations[0]!.id);
      const readback = await request("/api/session", { headers: { cookie: sessionCookie } });
      expect(readback.status).toBe(200); expect(JSON.parse(readback.bytes.toString())).toEqual(state);
      const users: { id: string; name: string }[] = await db`SELECT id::text,name FROM users`;
      const memberships: { user_id: string; organization_id: string; role: string }[] = await db`SELECT user_id::text,organization_id::text,role FROM organization_memberships`;
      expect(users).toEqual([{ id: first.user!.id, name: "Relocated first author" }]);
      expect(memberships).toEqual([{ user_id: first.user!.id, organization_id: state.activeOrganizationId!, role: "admin" }]);
      expect(await db`SELECT id FROM projects`).toHaveLength(0);
      if (fresh) {
        const secondSignup = await request("/api/auth/signup", { method: "POST", headers: { origin, "content-type": "application/json" }, body: JSON.stringify({
          name: "Fresh independent author", email: "fresh167-second@example.test", password: "synthetic-fresh-password-167", confirmation: "synthetic-fresh-password-167",
        }) });
        expect(secondSignup.status).toBe(201);
        const secondCookie = secondSignup.headers.get("set-cookie")!.split(";")[0]!;
        const secondInitial = JSON.parse(secondSignup.bytes.toString()) as SessionState;
        expect(secondInitial.organizations).toEqual([]); expect(secondInitial.activeOrganizationId).toBeNull();
        expect(secondInitial.user!.id).not.toBe(first.user!.id);
        const secondCreated = await request("/api/organizations", { method: "POST", headers: { origin, cookie: secondCookie, "content-type": "application/json" }, body: JSON.stringify({ name: "Fresh independent Organization", slug: "fresh-independent-organization" }) });
        expect(secondCreated.status).toBe(201);
        const second = JSON.parse(secondCreated.bytes.toString()) as SessionState;
        expect(second.organizations).toHaveLength(1); expect(second.organizations[0]!.role).toBe("admin");
        expect(second.activeOrganizationId).toBe(second.organizations[0]!.id);
        expect(second.activeOrganizationId).not.toBe(state.activeOrganizationId);
        for (const [cookie, expected] of [[sessionCookie, state], [secondCookie, second]] as const) {
          const ownSession = await request("/api/session", { headers: { cookie } });
          expect(ownSession.status).toBe(200); expect(JSON.parse(ownSession.bytes.toString())).toEqual(expected);
        }
        for (const [cookie, target, foreignName] of [[sessionCookie, second.activeOrganizationId!, second.organizations[0]!.name], [secondCookie, state.activeOrganizationId!, state.organizations[0]!.name]] as const) {
          const denied = await request(`/api/organizations/${target}/members`, { headers: { cookie } });
          expect(denied.status).toBe(404); expect(denied.bytes.toString()).not.toContain(foreignName);
        }
        const finalUsers: { id: string; name: string }[] = await db`SELECT id::text,name FROM users ORDER BY id`;
        expect(finalUsers).toEqual([{ id: first.user!.id, name: first.user!.name }, { id: second.user!.id, name: second.user!.name }].sort((a, b) => a.id.localeCompare(b.id)));
        const finalMembers: { user_id: string; organization_id: string; role: string }[] = await db`SELECT user_id::text,organization_id::text,role FROM organization_memberships ORDER BY user_id`;
        expect(finalMembers).toEqual([{ user_id: first.user!.id, organization_id: state.activeOrganizationId!, role: "admin" }, { user_id: second.user!.id, organization_id: second.activeOrganizationId!, role: "admin" }].sort((a, b) => a.user_id.localeCompare(b.user_id)));
        expect(await db`SELECT id FROM projects`).toHaveLength(0);
        proof = { database, origin, serving, migrations, generated: servedFiles, preparation: prepared!.proof, first: state, second, reciprocalForeignMembers: 404 };
        await writeFile(join(evidence!, "cold-start-proof.json"), JSON.stringify(proof, null, 2), { mode: 0o600 });
      }
      if (prepared) await prepared.assertConserved();
      for (const file of receipt.files) {
        expect(createHash("sha256").update(await readFile(join(source, file.path))).digest("hex")).toBe(file.sha256);
        expect(createHash("sha256").update(await readFile(join(destination, file.path))).digest("hex")).toBe(file.sha256);
      }
      completed = true;
    } finally {
      try {
        await rememberProcesses();
        for (const [pid, identity] of [...owned].reverse()) if (await processIdentity(pid) === identity) {
          try { process.kill(pid, "SIGTERM"); } catch { /* Already exited. */ }
        }
        const deadline = Date.now() + 3_000;
        while (Date.now() < deadline && await Promise.all([...owned].map(async ([pid, identity]) => await processIdentity(pid) === identity)).then(active => active.some(Boolean))) await pause();
        for (const [pid, identity] of owned) if (await processIdentity(pid) === identity) { try { process.kill(pid, "SIGKILL"); } catch { /* Already exited. */ } }
        if (child) await bounded(child.exited, 5_000, "Owned relocated child did not exit.");
        await bounded(Promise.allSettled([startupTask, outputTask, errorTask]), 5_000, "Owned output streams did not close.");
        const retiredDeadline = Date.now() + 3_000;
        while (Date.now() < retiredDeadline && await Promise.all([...owned].map(async ([pid, identity]) => await processIdentity(pid) === identity)).then(active => active.some(Boolean))) await pause();
      } finally {
        try {
          for (const [pid, identity] of owned) expect(await processIdentity(pid)).not.toBe(identity);
          if (port) expect(await fetch(`http://127.0.0.1:${port}/api/health`, { signal: AbortSignal.timeout(1_000) }).then(() => true, () => false)).toBe(false);
          if (fixtureVerified) {
            const locks = await db`SELECT pid FROM pg_locks WHERE locktype='advisory' AND classid=0 AND objid=752063402 AND objsubid=1 AND granted AND database=(SELECT oid FROM pg_database WHERE datname=current_database())`;
            expect(locks).toHaveLength(0);
            expect(await db`SELECT pid FROM pg_stat_activity WHERE datname=current_database() AND pid<>pg_backend_pid()`).toHaveLength(0);
          }
          retirementVerified = true;
        } finally {
          try { await db.close({ timeout: 5 }); sqlClosed = true; } finally {
            await rm(root, { recursive: true, force: true });
            if (evidence) {
              await writeFile(join(evidence, "cold-start-cleanup.json"), JSON.stringify({ database, root, port, processPids: [...owned.keys()], processRetired: retirementVerified, listenerClosed: retirementVerified, sqlClosed, rootRemoved: true, completed }), { mode: 0o600 });
              console.info(JSON.stringify({ freshBootEvidence: evidence, rootRemoved: true }));
            }
          }
        }
      }
      // The provisioning owner independently drops this exact disposable database
      // after inspecting cleanup; this fixture never drops a schema or extension.
    }
  }, fresh ? 600_000 : 180_000);
});
