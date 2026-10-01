import { expect } from "bun:test";
import { SQL } from "bun";
import { createApi } from "./api";
import { migrate } from "./database";

export type Client = { cookie: string };

export function createHttpFixture(storage?: { storageRoot: string; maxFileBytes?: number }) {
  // Each suite owns only its independently named schema, never the application schema.
  const schema = `ossie_test_${crypto.randomUUID().replaceAll("-", "")}`;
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
    await migrate(db);
    server = Bun.serve({ port: 0, fetch: createApi(db, undefined, storage) });
    origin = server.url.origin;
  }
  async function teardown() {
    server?.stop(true);
    await db?.close();
    if (admin) { await admin.unsafe(`DROP SCHEMA ${schema} CASCADE`); await admin.close(); }
  }
  return { schema, get db() { return db; }, get origin() { return origin; }, request, signup, organization, invite, setup, teardown };
}
