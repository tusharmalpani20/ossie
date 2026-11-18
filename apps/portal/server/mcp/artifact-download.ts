import type { SQL, TransactionSQL } from "bun";
import { connectionPolicy } from "@ossie/mcp/contracts";
import { ApiError, assertCurrentSession, type Session } from "../core";
import { readPortalSession } from "../portal-session";
import { mcpConnectionResource } from "./access-credentials";
import { assertSameArtifact, maxArtifactChunk, readArtifactBytes } from "./artifact-io";
import { readMcpArtifactState } from "./artifact-lifecycle";
import { authorizationState } from "./authorization-state";
import type { LockedMcpAuthority } from "./authority";
import { withPortalAuthority } from "./connection-management";
import type { McpExportStorage } from "./export-run";

export const privateExportDownloadRoot = "/api/account/private-exports/";
const route = /^\/api\/account\/private-exports\/([0-7][0-9A-HJKMNP-TV-Z]{25})$/;
const unavailable = () => new ApiError(404, "This private export is unavailable.");

/** A real portal session and a current originating or explicitly linked grant are both required. */
async function withDownloadAuthority<T>(
  db: SQL, actor: Session, origin: string, id: string,
  work: (tx: TransactionSQL, authority: LockedMcpAuthority) => Promise<T>,
): Promise<T> {
  return withPortalAuthority(db, actor, async tx => {
    const [artifact] = await tx`SELECT connection_id::text,authorization_id::text,authorization_kind
      FROM mcp_private_artifacts WHERE id=${id} AND owner_id=${actor.user_id}`;
    if (!artifact) throw unavailable();
    const [connection] = await tx`SELECT policy,organization_id::text FROM mcp_connections
      WHERE id=${artifact.connection_id} AND owner_id=${actor.user_id} AND revoked_at IS NULL FOR UPDATE`;
    if (!connection) throw unavailable();
    const resource = mcpConnectionResource(origin, artifact.connection_id);
    const [candidate] = await tx`WITH RECURSIVE linked AS (
      SELECT id FROM mcp_authorizations WHERE id=${artifact.authorization_id}
      UNION ALL SELECT a.id FROM mcp_authorizations a JOIN linked l ON a.replaces_id=l.id
      WHERE a.owner_id=${actor.user_id} AND a.connection_id=${artifact.connection_id} AND a.kind=${artifact.authorization_kind}
    ) SELECT a.id::text,COALESCE(a.portal_approved_policy,a.issued_policy) AS approved_policy,a.remaining_policy,a.oauth_family_id,a.oauth_client_id,
        (SELECT id::text FROM mcp_access_credentials WHERE authorization_id=a.id AND kind='pat'
          AND revoked_at IS NULL AND expires_at>clock_timestamp()) AS pat_id
      FROM mcp_authorizations a JOIN linked l ON l.id=a.id
      WHERE a.owner_id=${actor.user_id} AND a.connection_id=${artifact.connection_id} AND a.kind=${artifact.authorization_kind}
        AND a.revoked_at IS NULL AND a.expires_at>clock_timestamp() AND a.resource=${resource}
      ORDER BY a.created_at DESC,a.id DESC LIMIT 1 FOR UPDATE OF a`;
    if (!candidate) throw unavailable();
    const { authorization_kind: kind, connection_id: connectionId } = artifact;
    let lineage: LockedMcpAuthority["lineage"];
    if (kind === "pat" && candidate.pat_id) {
      lineage = { kind, authorizationId: candidate.id, credentialId: candidate.pat_id };
    } else if (kind === "oauth" && candidate.oauth_family_id && candidate.oauth_client_id) {
      lineage = { kind, authorizationId: candidate.id, familyId: candidate.oauth_family_id, clientId: candidate.oauth_client_id };
    } else throw unavailable();
    const assertCurrent = async (current: TransactionSQL) => {
      if (current !== tx) throw unavailable();
      await assertCurrentSession(tx, actor);
      const [fresh] = await tx.unsafe(`SELECT a.id FROM mcp_authorizations a
        WHERE a.id=$1::ulid AND a.owner_id=$2::ulid AND a.connection_id=$3::ulid AND (${authorizationState})='authorized'`,
      [candidate.id, actor.user_id, connectionId]);
      if (!fresh) throw unavailable();
      if (lineage.kind === "pat") {
        const [credential] = await tx`SELECT id FROM mcp_access_credentials WHERE id=${lineage.credentialId}
          AND authorization_id=${candidate.id} AND revoked_at IS NULL AND expires_at>clock_timestamp()`;
        if (!credential) throw unavailable();
      }
    };
    const configured = connectionPolicy.parse(connection.policy);
    const issued = connectionPolicy.parse(candidate.approved_policy);
    const remaining = connectionPolicy.parse(candidate.remaining_policy);
    if ([configured, issued, remaining].some(policy => policy.organizationId !== connection.organization_id)) throw unavailable();
    const authority = { userId: actor.user_id, connectionId, resource, lineage, configured, issued, remaining, assertCurrent };
    await assertCurrent(tx);
    return work(tx, authority);
  });
}

export function privateArtifactDownloads(db: SQL, origin: string, storage: McpExportStorage) {
  return async (request: Request): Promise<Response | null> => {
    const url = new URL(request.url);
    const id = route.exec(url.pathname)?.[1];
    if (!id) return null;
    if (url.search || request.method !== "GET") throw unavailable();
    const actor = await readPortalSession(db, request);
    if (!actor) throw new ApiError(401, "Sign in to Ossie to download this export.");
    const read = (tx: TransactionSQL, authority: LockedMcpAuthority) => readMcpArtifactState(tx, authority, id);
    const initial = await withDownloadAuthority(db, actor, origin, id, read);
    let offset = 0;
    let cancelled = false;
    const body = new ReadableStream<Uint8Array>({
      async pull(controller) {
        try {
          const length = Math.min(maxArtifactChunk, initial.byte_size - offset);
          const data = await readArtifactBytes(storage, initial, offset, length);
          await withDownloadAuthority(db, actor, origin, id, async (tx, authority) => {
            assertSameArtifact(initial, await read(tx, authority));
            request.signal.throwIfAborted();
            if (cancelled) return;
            controller.enqueue(data);
            offset += data.byteLength;
          });
          if (!cancelled && offset === initial.byte_size) controller.close();
        } catch {
          if (!cancelled) controller.error(new Error("This private export is unavailable."));
        }
      },
      cancel() { cancelled = true; },
    }, { highWaterMark: 0 });
    return new Response(body, { headers: {
      "Cache-Control": "no-store", "Referrer-Policy": "no-referrer", "X-Content-Type-Options": "nosniff",
      "Content-Length": String(initial.byte_size),
      "Content-Type": initial.format === "pdf" ? "application/pdf" : "application/zip",
      "Content-Disposition": `attachment; filename="${initial.filename}"`,
    } });
  };
}
