import type { SQL, TransactionSQL } from "bun";

export type Session = { id: string; user_id: string; name: string; email: string; active_organization_id: string | null };
export class ApiError extends Error {
  constructor(public status: number, message: string, public fields?: Record<string, string>, public data?: Record<string, unknown>) { super(message); }
}
export function requiredId(value: string) {
  if (!/^[0-9A-HJKMNP-TV-Z]{26}$/.test(value)) throw new ApiError(404, "This Organization is unavailable.");
  return value;
}
export function requirePortalOrigin(request: Request, origin?: string) {
  const expected = origin || new URL(request.url).origin;
  const source = new URL(expected);
  if (source.protocol !== "https:" && !["localhost", "127.0.0.1", "[::1]"].includes(source.hostname)) {
    throw new ApiError(403, "Use HTTPS to sign in to this Ossie deployment.");
  }
  if (request.headers.get("origin") !== expected || request.headers.get("sec-fetch-site") === "cross-site") {
    throw new ApiError(403, "Please submit this request from Ossie.");
  }
}
export async function jsonBody(request: Request, origin?: string, maxBytes = 16384): Promise<Record<string, unknown>> {
  requirePortalOrigin(request, origin);
  if (request.headers.get("content-type")?.split(";")[0] !== "application/json") throw new ApiError(415, "Submit JSON data.");
  const reader = request.body?.getReader();
  let size = 0;
  const chunks: Uint8Array[] = [];
  if (reader) {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > maxBytes) { await reader.cancel(); throw new ApiError(413, "The submitted data is too large."); }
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
export const value = (body: Record<string, unknown>, key: string) => typeof body[key] === "string" ? body[key] as string : "";
export async function audit(tx: TransactionSQL, actorId: string, organizationId: string | null, targetId: string, operation: string, summary: object = {}, projectId: string | null = null) {
  // Bind serialized JSON as text first; Bun otherwise JSON-encodes the string a second time.
  await tx`INSERT INTO audit_events (actor_id,organization_id,target_id,operation,summary,project_id)
    VALUES (${actorId},${organizationId},${targetId},${operation},${JSON.stringify(summary)}::text::jsonb,${projectId})`;
}
export async function assertCurrentSession(tx: TransactionSQL, auth: Pick<Session, "id">) {
  // Call only after acquiring the actor session lock; a dependent lock wait can
  // outlast its expiry without releasing that row lock.
  const current = await tx`SELECT id FROM sessions WHERE id=${auth.id} AND expires_at>clock_timestamp()`;
  if (!current[0]) throw new ApiError(401, "Sign in to continue.");
}
export async function authenticatedMutation<T>(db: SQL, auth: Session, work: (tx: TransactionSQL) => Promise<T>): Promise<T> {
  return db.begin(async tx => {
    const locked = await tx`SELECT id FROM sessions WHERE id=${auth.id} AND user_id=${auth.user_id} FOR UPDATE`;
    if (!locked[0]) throw new ApiError(401, "Sign in to continue.");
    await assertCurrentSession(tx, auth);
    return work(tx);
  });
}
