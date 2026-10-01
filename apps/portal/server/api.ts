import type { SQL, TransactionSQL } from "bun";
import { createHash, randomBytes } from "node:crypto";

const cookieName = "ossie_session";
const ulidPattern = /^[0-9A-HJKMNP-TV-Z]{26}$/;
const tokenPattern = /^[A-Za-z0-9_-]{43}$/;
const randomCredential = () => randomBytes(32).toString("base64url");
const digest = (value: string) => createHash("sha256").update(value).digest("hex");
type Session = { id: string; user_id: string; name: string; email: string; active_organization_id: string | null };
class ApiError extends Error {
  constructor(public status: number, message: string, public fields?: Record<string, string>) { super(message); }
}
function requiredId(value: string) {
  if (!ulidPattern.test(value)) throw new ApiError(404, "This Organization is unavailable.");
  return value;
}
function cookie(request: Request, credential: string, clear = false, publicOrigin?: string) {
  const secure = new URL(publicOrigin || request.url).protocol === "https:";
  return `${cookieName}=${credential}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${clear ? 0 : 2592000}${secure ? "; Secure" : ""}`;
}
async function jsonBody(request: Request, origin?: string): Promise<Record<string, unknown>> {
  const expected = origin || new URL(request.url).origin;
  const source = new URL(expected);
  if (source.protocol !== "https:" && !["localhost", "127.0.0.1", "[::1]"].includes(source.hostname)) {
    throw new ApiError(403, "Use HTTPS to sign in to this Ossie deployment.");
  }
  if (request.headers.get("origin") !== expected || request.headers.get("sec-fetch-site") === "cross-site") {
    throw new ApiError(403, "Please submit this request from Ossie.");
  }
  if (request.headers.get("content-type")?.split(";")[0] !== "application/json") throw new ApiError(415, "Submit JSON data.");
  const reader = request.body?.getReader();
  let size = 0;
  const chunks: Uint8Array[] = [];
  if (reader) {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > 16384) { await reader.cancel(); throw new ApiError(413, "The submitted data is too large."); }
      chunks.push(value);
    }
  }
  try {
    const bytes = new Uint8Array(size);
    let offset = 0;
    for (const chunk of chunks) { bytes.set(chunk, offset); offset += chunk.byteLength; }
    const data: unknown = JSON.parse(new TextDecoder().decode(bytes));
    if (!data || typeof data !== "object" || Array.isArray(data)) throw new Error();
    return data as Record<string, unknown>;
  } catch { throw new ApiError(400, "The submitted data is invalid."); }
}
const value = (body: Record<string, unknown>, key: string) => typeof body[key] === "string" ? body[key] as string : "";
async function audit(tx: TransactionSQL, actorId: string, organizationId: string | null, targetId: string, operation: string, summary: object = {}) {
  await tx`INSERT INTO audit_events (actor_id,organization_id,target_id,operation,summary)
    VALUES (${actorId},${organizationId},${targetId},${operation},${JSON.stringify(summary)}::jsonb)`;
}
export function createApi(db: SQL, publicOrigin?: string) {
  const configuredOrigin = publicOrigin ? new URL(publicOrigin).origin : undefined;
  async function session(request: Request): Promise<Session | null> {
    const credential = request.headers.get("cookie")?.split(";").map(x => x.trim()).find(x => x.startsWith(`${cookieName}=`))?.slice(cookieName.length + 1);
    if (!credential || !tokenPattern.test(credential)) return null;
    const rows = await db`SELECT s.id::text,s.user_id::text,s.active_organization_id::text,u.name,u.email
      FROM sessions s JOIN users u ON u.id=s.user_id WHERE s.credential_digest=${digest(credential)} AND s.expires_at>now()`;
    return rows[0] || null;
  }
  async function state(auth: Session | null) {
    if (!auth) return { user: null, organizations: [], activeOrganizationId: null };
    const organizations = await db`SELECT o.id::text,o.name,o.slug,m.role,o.internal_theme AS "internalTheme",o.publication_theme AS "publicationTheme"
      FROM organization_memberships m JOIN organizations o ON o.id=m.organization_id WHERE m.user_id=${auth.user_id} ORDER BY o.created_at,o.id`;
    const activeOrganizationId = organizations.some((o: { id: string }) => o.id === auth.active_organization_id) ? auth.active_organization_id : null;
    return { user: { id: auth.user_id, name: auth.name, email: auth.email }, organizations, activeOrganizationId };
  }
  async function authenticatedMutation<T>(auth: Session, work: (tx: TransactionSQL) => Promise<T>): Promise<T> {
    return db.begin(async tx => {
      const current = await tx`SELECT id FROM sessions WHERE id=${auth.id} AND user_id=${auth.user_id} AND expires_at>clock_timestamp() FOR UPDATE`;
      if (!current[0]) throw new ApiError(401, "Sign in to continue.");
      return work(tx);
    });
  }
  async function requireAdmin(tx: TransactionSQL, auth: Session, organizationId: string) {
    const rows = await tx`SELECT role FROM organization_memberships WHERE user_id=${auth.user_id} AND organization_id=${organizationId} FOR UPDATE`;
    if (rows[0]?.role !== "admin") throw new ApiError(403, "You do not have permission to manage these invitations.");
  }
  async function invitation(token: string) {
    if (!tokenPattern.test(token)) throw new ApiError(404, "This invitation is unavailable.");
    const rows = await db`SELECT i.id::text,i.organization_id::text,i.role,o.name FROM invitations i JOIN organizations o ON o.id=i.organization_id
      WHERE i.credential_digest=${digest(token)} AND i.revoked_at IS NULL AND i.accepted_at IS NULL AND i.expires_at>now()`;
    if (!rows[0]) throw new ApiError(404, "This invitation is unavailable.");
    return rows[0];
  }
  const invitationRows = (rows: Record<string, unknown>[]) => rows.map(row => ({
    id: row.id, role: row.role, createdAt: row.created_at, expiresAt: row.expires_at,
    acceptedAt: row.accepted_at, revokedAt: row.revoked_at,
    creator: { id: row.creator_id, name: row.creator_name }, status: row.status,
  }));
  return async function handle(request: Request): Promise<Response> {
    const url = new URL(request.url);
    const path = url.pathname;
    const respond = (data: unknown, status = 200, headers?: HeadersInit) => Response.json(data, { status, headers: { "Cache-Control": "no-store", ...headers } });
    try {
      const auth = await session(request);
      if (request.method === "GET" && path === "/api/session") return respond(await state(auth));
      if (request.method === "GET" && /^\/api\/invitations\/[^/]+$/.test(path)) {
        const invite = await invitation(path.split("/")[3]!);
        if (!auth) return respond({ available: true });
        const membership = await db`SELECT id FROM organization_memberships WHERE user_id=${auth.user_id} AND organization_id=${invite.organization_id}`;
        return respond({ available: true, organization: { id: invite.organization_id, name: invite.name }, role: invite.role, alreadyMember: !!membership[0] });
      }
      if (request.method === "GET" && /^\/api\/organizations\/[^/]+\/invitations$/.test(path)) {
        if (!auth) throw new ApiError(401, "Sign in to continue.");
        const organizationId = requiredId(path.split("/")[3]!);
        const rows = await db.begin(async tx => {
          await requireAdmin(tx, auth, organizationId);
          return await tx`SELECT i.id::text,i.role,i.created_at,i.expires_at,i.accepted_at,i.revoked_at,i.creator_id::text,u.name AS creator_name,
            CASE WHEN i.revoked_at IS NOT NULL THEN 'revoked' WHEN i.accepted_at IS NOT NULL THEN 'used' WHEN i.expires_at<=now() THEN 'expired' ELSE 'ready' END AS status
            FROM invitations i JOIN users u ON u.id=i.creator_id WHERE i.organization_id=${organizationId} ORDER BY i.created_at DESC,i.id DESC`;
        });
        return respond({ invitations: invitationRows(rows) });
      }
      if (request.method !== "POST") throw new ApiError(404, "This endpoint is unavailable.");
      const body = await jsonBody(request, configuredOrigin);
      if (path === "/api/auth/signup" || path === "/api/auth/signin") {
        const email = value(body, "email").trim().toLowerCase();
        const password = value(body, "password");
        if (path.endsWith("signup")) {
          const name = value(body, "name").trim();
          const fields: Record<string, string> = {};
          if (!name || name.length > 120) fields.name = "Enter a name of 1–120 characters.";
          if (email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) fields.email = "Enter a valid email address.";
          if (password.length < 12 || password.length > 128) fields.password = "Use a password of 12–128 characters.";
          if (password !== value(body, "confirmation")) fields.confirmation = "The passwords do not match.";
          if (Object.keys(fields).length) throw new ApiError(422, "Check the highlighted fields.", fields);
          const passwordHash = await Bun.password.hash(password, { algorithm: "argon2id" });
          const credential = randomCredential();
          let userId: string;
          try {
            userId = await db.begin(async tx => {
              const users = await tx`INSERT INTO users(name,email,password_hash) VALUES (${name},${email},${passwordHash}) RETURNING id::text`;
              const id = users[0].id;
              const sessions = await tx`INSERT INTO sessions(user_id,credential_digest) VALUES (${id},${digest(credential)}) RETURNING id::text`;
              await audit(tx, id, null, id, "user.created");
              await audit(tx, id, null, sessions[0].id, "session.created");
              return id;
            });
          } catch (error) {
            if ((error as { errno?: string }).errno === "23505") throw new ApiError(409, "An account with this email already exists. Sign in to continue.", { email: "This email is already registered." });
            throw error;
          }
          return respond(await state({ id: "", user_id: userId, name, email, active_organization_id: null }), 201, { "Set-Cookie": cookie(request, credential, false, configuredOrigin) });
        }
        const users = email.length <= 254 && password.length <= 128 ? await db`SELECT id::text,name,email,password_hash FROM users WHERE email=${email}` : [];
        // Verify a fixed dummy hash as well, so an unknown account still performs password work.
        const hash = users[0]?.password_hash || await dummyPasswordHash;
        const valid = await Bun.password.verify(password.slice(0, 128), hash);
        if (!users[0] || !valid) throw new ApiError(401, "The email or password is incorrect.");
        const user = users[0];
        const credential = randomCredential();
        const sessionId = await db.begin(async tx => {
          const rows = await tx`INSERT INTO sessions(user_id,credential_digest) VALUES (${user.id},${digest(credential)}) RETURNING id::text`;
          await audit(tx, user.id, null, rows[0].id, "session.created");
          return rows[0].id;
        });
        return respond(await state({ id: sessionId, user_id: user.id, name: user.name, email: user.email, active_organization_id: null }), 200, { "Set-Cookie": cookie(request, credential, false, configuredOrigin) });
      }
      if (!auth) throw new ApiError(401, "Sign in to continue.");
      if (path === "/api/auth/signout") {
        await authenticatedMutation(auth, async tx => {
          const deleted = await tx`DELETE FROM sessions WHERE id=${auth.id} RETURNING id::text`;
          if (deleted[0]) await audit(tx, auth.user_id, null, auth.id, "session.revoked");
        });
        return respond({ ok: true }, 200, { "Set-Cookie": cookie(request, "", true, configuredOrigin) });
      }
      if (path === "/api/organizations") {
        const name = value(body, "name").trim();
        const slug = value(body, "slug").trim().toLowerCase();
        const fields: Record<string, string> = {};
        if (!name || name.length > 120) fields.name = "Enter an Organization name of 1–120 characters.";
        if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(slug) || slug.length < 2 || slug.length > 63) fields.slug = "Use 2–63 lowercase letters, numbers, and single hyphens.";
        if (Object.keys(fields).length) throw new ApiError(422, "Check the highlighted fields.", fields);
        try {
          auth.active_organization_id = await authenticatedMutation(auth, async tx => {
            const rows = await tx`INSERT INTO organizations(name,slug) VALUES (${name},${slug}) RETURNING id::text`;
            const id = rows[0].id;
            await tx`INSERT INTO organization_memberships(organization_id,user_id,role) VALUES (${id},${auth.user_id},'admin')`;
            await tx`UPDATE sessions SET active_organization_id=${id} WHERE id=${auth.id}`;
            await audit(tx, auth.user_id, id, id, "organization.created", { name, slug });
            await audit(tx, auth.user_id, id, id, "membership.created", { userId: auth.user_id, role: "admin" });
            return id;
          });
        } catch (error) {
          if ((error as { errno?: string }).errno === "23505") throw new ApiError(409, "This Organization URL is already in use.", { slug: "Choose another URL slug." });
          throw error;
        }
        return respond(await state(auth), 201);
      }
      if (path === "/api/organizations/select") {
        const organizationId = requiredId(value(body, "organizationId"));
        await authenticatedMutation(auth, async tx => {
          const memberships = await tx`SELECT id FROM organization_memberships WHERE organization_id=${organizationId} AND user_id=${auth.user_id} FOR UPDATE`;
          if (!memberships[0]) throw new ApiError(403, "This Organization is unavailable.");
          await tx`UPDATE sessions SET active_organization_id=${organizationId} WHERE id=${auth.id}`;
        });
        auth.active_organization_id = organizationId;
        return respond(await state(auth));
      }
      if (/^\/api\/organizations\/[^/]+\/invitations$/.test(path)) {
        const organizationId = requiredId(path.split("/")[3]!);
        const role = value(body, "role");
        if (role !== "admin" && role !== "member") throw new ApiError(422, "Choose an invitation role.", { role: "Choose Admin or Member." });
        const credential = randomCredential();
        const row = await authenticatedMutation(auth, async tx => {
          await requireAdmin(tx, auth, organizationId);
          const rows = await tx`INSERT INTO invitations(organization_id,creator_id,role,credential_digest)
            VALUES (${organizationId},${auth.user_id},${role},${digest(credential)}) RETURNING id::text,role,created_at,expires_at,accepted_at,revoked_at,creator_id::text`;
          await audit(tx, auth.user_id, organizationId, rows[0].id, "invitation.created", { role });
          return { ...rows[0], creator_name: auth.name, status: "ready" };
        });
        return respond({ invitation: invitationRows([row])[0], url: `${configuredOrigin || url.origin}/invitations/${credential}` }, 201);
      }
      if (/^\/api\/organizations\/[^/]+\/invitations\/[^/]+\/revoke$/.test(path)) {
        const organizationId = requiredId(path.split("/")[3]!);
        const invitationId = requiredId(path.split("/")[5]!);
        await authenticatedMutation(auth, async tx => {
          await requireAdmin(tx, auth, organizationId);
          const rows = await tx`SELECT id::text,accepted_at,revoked_at FROM invitations WHERE id=${invitationId} AND organization_id=${organizationId} FOR UPDATE`;
          if (!rows[0]) throw new ApiError(404, "This invitation is unavailable.");
          if (rows[0].accepted_at) throw new ApiError(409, "This invitation has already been used.");
          if (!rows[0].revoked_at) {
            await tx`UPDATE invitations SET revoked_at=now() WHERE id=${invitationId}`;
            await audit(tx, auth.user_id, organizationId, invitationId, "invitation.revoked");
          }
        });
        return respond({ ok: true });
      }
      if (/^\/api\/invitations\/[^/]+\/accept$/.test(path)) {
        const token = path.split("/")[3]!;
        if (!tokenPattern.test(token)) throw new ApiError(404, "This invitation is unavailable.");
        auth.active_organization_id = await authenticatedMutation(auth, async tx => {
          const rows = await tx`SELECT id::text,organization_id::text,role FROM invitations WHERE credential_digest=${digest(token)}
            AND revoked_at IS NULL AND accepted_at IS NULL AND expires_at>clock_timestamp() FOR UPDATE`;
          const invite = rows[0];
          if (!invite) throw new ApiError(404, "This invitation is unavailable.");
          const created = await tx`INSERT INTO organization_memberships(organization_id,user_id,role) VALUES (${invite.organization_id},${auth.user_id},${invite.role})
            ON CONFLICT(organization_id,user_id) DO NOTHING RETURNING id::text`;
          // An existing member's role never changes, but their explicit acceptance consumes the single-use credential.
          await tx`UPDATE invitations SET accepted_at=now(),accepted_by=${auth.user_id} WHERE id=${invite.id}`;
          await tx`UPDATE sessions SET active_organization_id=${invite.organization_id} WHERE id=${auth.id}`;
          if (created[0]) await audit(tx, auth.user_id, invite.organization_id, created[0].id, "membership.created", { userId: auth.user_id, role: invite.role });
          await audit(tx, auth.user_id, invite.organization_id, invite.id, "invitation.accepted", { alreadyMember: !created[0] });
          return invite.organization_id;
        });
        return respond(await state(auth));
      }
      throw new ApiError(404, "This endpoint is unavailable.");
    } catch (error) {
      if (error instanceof ApiError) return respond({ error: error.message, ...(error.fields ? { fields: error.fields } : {}) }, error.status);
      // Never log request bodies, raw credentials, SQL parameters, or database connection strings.
      return respond({ error: "Ossie could not complete this request. Try again." }, 503);
    }
  };
}
const dummyPasswordHash = Bun.password.hash("ossie-dummy-password-for-timing", { algorithm: "argon2id" });
