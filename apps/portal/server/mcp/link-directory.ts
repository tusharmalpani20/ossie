import type { TransactionSQL } from "bun";
import { createHmac, timingSafeEqual } from "node:crypto";
import type { ToolInput } from "@ossie/mcp/contracts";
import { publicLinkPath } from "@ossie/shared";
import { ApiError } from "../core";
import { storedDemoLink } from "../demo-links";
import { storedDocumentLink } from "../document-links";
import { effectiveMcpPolicy, mcpProjectAccess, type LockedMcpAuthority } from "./authority";
import { lockMcpContent } from "./content-source";

type LinkKind = "demo" | "document";
const allowed = ["links:read"] as const;
const unavailable = () => new ApiError(404, "This Link scope is unavailable.");

function signCursor(secret: string, scope: string, id: string, kind: string) {
  return createHmac("sha256", secret).update(JSON.stringify([scope, id, kind])).digest();
}

function readCursor(secret: string, scope: string, cursor: string) {
  const match = /^([0-7][0-9A-HJKMNP-TV-Z]{25})\.(demo|document)\.([A-Za-z0-9_-]{43})$/.exec(cursor);
  const invalid = () => new ApiError(422, "This Links continuation is unavailable.");
  if (!match) throw invalid();
  const signature = Buffer.from(match[3], "base64url");
  const expected = signCursor(secret, scope, match[1], match[2]);
  if (signature.byteLength !== expected.byteLength || !timingSafeEqual(signature, expected)) throw invalid();
  return { id: match[1], kind: match[2] };
}

/** Read only current authorized Link metadata, with no publication creation or analytics ingestion. */
export async function mcpListLinks(
  tx: TransactionSQL, authority: LockedMcpAuthority, input: ToolInput<"list_links">, secret: string,
) {
  const policy = effectiveMcpPolicy(authority);
  if (!policy.tools.includes("list_links") || !policy.capabilities.includes("links:read")) throw unavailable();
  // Hold the same Organization lock as scope changes and Link mutations.
  await tx`SELECT id FROM organizations WHERE id=${policy.organizationId} FOR UPDATE`;
  const membership = (await tx`SELECT role FROM organization_memberships
    WHERE organization_id=${policy.organizationId} AND user_id=${authority.userId}`)[0]?.role;
  if (!membership) throw unavailable();

  let contentId = input.content_id ?? null;
  const requestedProject = input.project_id ?? null;
  const publicationId = input.publication_id ?? null;
  if (requestedProject) await mcpProjectAccess(tx, authority, "list_links", requestedProject, allowed);
  if (publicationId) {
    const candidates = await tx`WITH candidates AS (
      SELECT content_id,project_id FROM document_publications WHERE id=${publicationId}
      UNION ALL SELECT content_id,project_id FROM demo_publications WHERE id=${publicationId}
    ) SELECT p.content_id::text,p.project_id::text FROM candidates p
      JOIN contents c ON c.id=p.content_id AND c.project_id=p.project_id
      WHERE c.organization_id=${policy.organizationId} AND c.deleted_at IS NULL
        AND (${contentId}::ulid IS NULL OR c.id=${contentId})
        AND (${requestedProject}::ulid IS NULL OR c.project_id=${requestedProject})`;
    if (candidates.length !== 1) throw unavailable();
    contentId = candidates[0].content_id;
  }
  if (contentId) {
    const content = await lockMcpContent(tx, authority, "list_links", contentId, allowed);
    if (requestedProject && content.projectId !== requestedProject) throw unavailable();
  }

  const org = policy.organizationId;
  const status = input.status ?? null;
  const scope = JSON.stringify([
    authority.userId, authority.connectionId, authority.lineage.authorizationId,
    policy, membership, requestedProject, contentId, publicationId, status,
  ]);
  const previous = input.cursor ? readCursor(secret, scope, input.cursor) : null;
  const selected = policy.projects.mode === "selected" ? JSON.stringify(policy.projects.projectIds) : null;
  const [clock] = await tx`SELECT clock_timestamp() AS now`;
  const limit = input.limit ?? 25;
  const rows = await tx`WITH projects_in_scope AS MATERIALIZED (
    SELECT p.id FROM projects p
    LEFT JOIN project_memberships pm ON pm.project_id=p.id AND pm.user_id=${authority.userId}
    WHERE p.organization_id=${org} AND p.deleted_at IS NULL AND (${membership}='admin' OR pm.user_id IS NOT NULL)
      AND (${selected}::text IS NULL OR p.id::text IN (SELECT jsonb_array_elements_text(${selected}::text::jsonb)))
      AND (${requestedProject}::ulid IS NULL OR p.id=${requestedProject})
  ), candidates AS (
    SELECT 'document'::text AS kind,l.id,l.project_id,l.content_id,l.publication_id,l.revoked_at,l.expires_at
    FROM document_links l JOIN projects_in_scope p ON p.id=l.project_id
    JOIN document_publications v ON v.id=l.publication_id AND v.content_id=l.content_id AND v.project_id=l.project_id
    UNION ALL
    SELECT 'demo'::text AS kind,l.id,l.project_id,l.content_id,l.publication_id,l.revoked_at,l.expires_at
    FROM demo_links l JOIN projects_in_scope p ON p.id=l.project_id
    JOIN demo_publications v ON v.id=l.publication_id AND v.content_id=l.content_id AND v.project_id=l.project_id
  ), filtered AS (
    SELECT l.*,CASE WHEN l.revoked_at IS NOT NULL THEN 'revoked'
      WHEN l.expires_at<=${clock.now} THEN 'expired' ELSE 'active' END AS status
    FROM candidates l JOIN contents c ON c.id=l.content_id AND c.project_id=l.project_id
    WHERE c.organization_id=${org} AND c.deleted_at IS NULL AND c.kind=l.kind
      AND (${contentId}::ulid IS NULL OR c.id=${contentId})
      AND (${publicationId}::ulid IS NULL OR l.publication_id=${publicationId})
      AND (${previous?.id ?? null}::ulid IS NULL OR (l.id,l.kind)<(${previous?.id ?? null}::ulid,${previous?.kind ?? null}::text))
  ) SELECT kind,id::text,project_id::text,content_id::text,status FROM filtered
    WHERE ${status}::text IS NULL OR status=${status} ORDER BY id DESC,kind DESC LIMIT ${limit + 1}` as {
    kind: LinkKind; id: string; project_id: string; content_id: string; status: "active" | "expired" | "revoked";
  }[];
  const origin = new URL(authority.resource).origin;
  const links = [];
  for (const row of rows.slice(0, limit)) {
    const read = row.kind === "document" ? storedDocumentLink : storedDemoLink;
    const link = await read(tx, { id: row.content_id, projectId: row.project_id }, row.id);
    links.push({
      id: link.id, name: link.name, kind: row.kind, revision: link.revision, status: row.status, expiresAt: link.expiresAt,
      projectId: row.project_id, contentId: row.content_id, publicationId: link.publicationId,
      url: new URL(publicLinkPath(link.path), origin).href,
    });
  }
  const last = rows.length > limit ? rows[limit - 1] : null;
  const nextCursor = last ? `${last.id}.${last.kind}.${signCursor(secret, scope, last.id, last.kind).toString("base64url")}` : null;
  return { links, nextCursor };
}
