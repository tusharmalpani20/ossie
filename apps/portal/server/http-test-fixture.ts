import type { EmailConfiguration } from "./email-delivery";
import { expect } from "bun:test";
import { SQL } from "bun";
import { createApi } from "./api";
import { migrate } from "./database";

export type Client = { cookie: string };

type FixtureOptions = { schemaPrefix?: string; migrationFiles?: readonly string[]; emailConfiguration?: EmailConfiguration };

export function createHttpFixture(storage?: { storageRoot: string; maxFileBytes?: number }, options: FixtureOptions = {}) {
  // Each suite owns only its independently named schema, never the application schema.
  const prefix = options.schemaPrefix ?? "ossie_test";
  if (!/^ossie_[a-z0-9_]+$/.test(prefix)) throw new Error("Invalid test schema prefix.");
  const selectedMigrations = options.migrationFiles ? [...options.migrationFiles] : null;
  if (selectedMigrations && (!selectedMigrations.length || selectedMigrations.some(name => !/^\d{3}-[a-z0-9-]+\.sql$/.test(name)) ||
    new Set(selectedMigrations).size !== selectedMigrations.length || selectedMigrations.join() !== [...selectedMigrations].sort().join()))
    throw new Error("Select exact ordered test migration filenames.");
  const schema = `${prefix}_${crypto.randomUUID().replaceAll("-", "")}`;
  let admin: SQL;
  let db: SQL;
  let server: ReturnType<typeof Bun.serve>;
  let origin: string;
  async function request(path: string, client: Client = { cookie: "" }, body?: object, headers: Record<string, string> = {}) {
    const response = await fetch(`${origin}${path}`, {
      method: body ? "POST" : "GET",
      headers: { cookie: client.cookie, ...(body ? { "content-type": "application/json", origin } : {}), ...headers },
      ...(body ? { body: JSON.stringify(body) } : {}),
    });
    const setCookie = response.headers.get("set-cookie");
    if (setCookie) client.cookie = setCookie.split(";")[0]!;
    return { status: response.status, data: await response.json(), cookie: setCookie };
  }
  async function signup(label: string) {
    const client = { cookie: "" };
    const result = await request("/api/auth/signup", client, { name: label, email: `${label}@example.test`, password: "test-password-123", confirmation: "test-password-123" });
    expect(result.status).toBe(201);
    return { client, userId: result.data.user.id as string };
  }
  async function organization(client: Client, label: string) {
    const result = await request("/api/organizations", client, { name: label, slug: label });
    expect(result.status).toBe(201);
    return result.data.activeOrganizationId as string;
  }
  async function invite(client: Client, organizationId: string, role = "member") {
    const result = await request(`/api/organizations/${organizationId}/invitations`, client, { role });
    expect(result.status).toBe(201);
    return { token: new URL(result.data.url).pathname.split("/")[2]!, id: result.data.invitation.id as string };
  }
  async function setup() {
    if (!Bun.env.DATABASE_URL) throw new Error("Run with --env-file=.env.local to configure test PostgreSQL.");
    admin = new SQL(Bun.env.DATABASE_URL);
    await admin.unsafe(`CREATE SCHEMA ${schema}`);
    const testUrl = new URL(Bun.env.DATABASE_URL);
    testUrl.searchParams.set("options", `-c search_path=${schema},public`);
    db = new SQL({ url: testUrl.toString(), max: 4 });
    if (selectedMigrations) {
      // Explicit acceptance suites must not incidentally execute unrelated migrations.
      await db.begin(async tx => {
        await tx`CREATE TABLE schema_migrations (name text PRIMARY KEY, applied_at timestamptz NOT NULL DEFAULT now())`;
        for (const name of selectedMigrations) {
          await tx.unsafe(await Bun.file(new URL(`./migrations/${name}`, import.meta.url)).text());
          await tx`INSERT INTO schema_migrations(name) VALUES (${name})`;
        }
      });
    } else await migrate(db);
    let api: ReturnType<typeof createApi>;
    server = Bun.serve({ hostname: "127.0.0.1", port: 0, fetch: (request, peer) => api(request, peer) });
    origin = server.url.origin;
    const email = options.emailConfiguration ? { ...options.emailConfiguration, publicOrigin: options.emailConfiguration.publicOrigin || origin } : undefined;
    api = createApi(db, undefined, storage, undefined, email);
  }
  async function teardown() {
    server?.stop(true);
    await db?.close();
    if (admin) { await admin.unsafe(`DROP SCHEMA ${schema} CASCADE`); await admin.close(); }
  }
  return { schema, get db() { return db; }, get origin() { return origin; }, request, signup, organization, invite, setup, teardown };
}
