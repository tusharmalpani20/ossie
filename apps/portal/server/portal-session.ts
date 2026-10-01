import type { SQL } from "bun";
import { createHash } from "node:crypto";
import type { Session } from "./core";

/** HTTP and collaboration use the same independent portal credential. */
export async function readPortalSession(db: SQL, request: Request): Promise<Session | null> {
  const credential = request.headers.get("cookie")?.split(";").map(value => value.trim())
    .find(value => value.startsWith("ossie_session="))?.slice("ossie_session=".length);
  if (!credential || !/^[A-Za-z0-9_-]{43}$/.test(credential)) return null;
  const digest = createHash("sha256").update(credential).digest("hex");
  const rows = await db`SELECT s.id::text,s.user_id::text,s.active_organization_id::text,u.name,u.email
    FROM sessions s JOIN users u ON u.id=s.user_id
    WHERE s.credential_digest=${digest} AND s.kind='portal' AND s.expires_at>clock_timestamp()`;
  return rows[0] || null;
}
