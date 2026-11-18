import type { TransactionSQL } from "bun";
import { sourceRef, type SourceRef } from "@ossie/mcp/contracts";
import type { Capability, ToolId } from "@ossie/mcp/policy";
import type { DraftKind } from "@ossie/shared";
import { readDraft } from "../content-store";
import { ApiError } from "../core";
import { readStoredDemoPublication } from "../demo-publications";
import { readContentHistoryPoint } from "../document-history";
import { readStoredDocumentPublication } from "../document-publications";
import { extensionDigest } from "../extension-protocol";
import { mcpProjectAccess, type LockedMcpAuthority } from "./authority";

const sourceCapability: Record<SourceRef["kind"], Capability> = {
  draft: "draft:read",
  publication: "content:read",
  history: "history:read",
};

type DraftLocator = Extract<SourceRef, { kind: "draft" }>;
export type McpContentRow = {
  id: string; projectId: string; organizationId: string; kind: DraftKind;
  generation: number; revision: number; updatedAt: Date;
};

export async function lockMcpContent(
  tx: TransactionSQL, authority: LockedMcpAuthority, tool: ToolId, id: string, required: readonly Capability[],
) {
  const unavailable = () => new ApiError(404, "This content source is unavailable.");
  const [owner] = await tx`SELECT project_id::text FROM contents
    WHERE id=${id} AND organization_id=${authority.configured.organizationId}`;
  if (!owner) throw unavailable();
  await mcpProjectAccess(tx, authority, tool, owner.project_id, required);
  const [row] = await tx`SELECT id::text,project_id::text AS "projectId",organization_id::text AS "organizationId",
    kind,generation,revision,updated_at AS "updatedAt" FROM contents
    WHERE id=${id} AND project_id=${owner.project_id} AND organization_id=${authority.configured.organizationId}
      AND deleted_at IS NULL FOR UPDATE` as McpContentRow[];
  if (!row) throw unavailable();
  return row;
}

/** Read canonical Yjs state after the caller has locked and authorized the Content. */
export async function readLockedMcpDraft(tx: TransactionSQL, content: McpContentRow, expected?: DraftLocator) {
  const [stored] = await tx`SELECT generation,revision,schema_version FROM content_drafts
    WHERE content_id=${content.id} AND project_id=${content.projectId} FOR UPDATE`;
  if (stored?.schema_version !== 1 || stored.generation !== content.generation || stored.revision !== content.revision) {
    throw new ApiError(503, "This content source could not be checked.");
  }
  const draft = await readDraft(tx, content.id);
  if (draft.kind !== content.kind) throw new ApiError(503, "This content source could not be checked.");
  const fence = { generation: content.generation, revision: content.revision, draftDigest: extensionDigest(JSON.stringify(draft)) };
  const source: DraftLocator = {
    kind: "draft", content_id: content.id, generation: fence.generation, revision: fence.revision, draft_digest: fence.draftDigest,
  };
  if (expected && (expected.content_id !== content.id || expected.generation !== fence.generation ||
    expected.revision !== fence.revision || expected.draft_digest !== fence.draftDigest)) {
    throw new ApiError(409, "The requested saved Draft is stale.", undefined, { currentSource: source });
  }
  return { source, content, draft, fence, savedAt: content.updatedAt.toISOString() };
}

/** Read an exact source while holding its current tenant and content authority. */
export async function readMcpContentSource(
  tx: TransactionSQL, authority: LockedMcpAuthority, tool: ToolId, source: SourceRef, additional: readonly Capability[] = [],
) {
  const content = await lockMcpContent(tx, authority, tool, source.content_id, [sourceCapability[source.kind], ...additional]);
  switch (source.kind) {
    case "publication": {
      const { publication, draft } = content.kind === "document"
        ? await readStoredDocumentPublication(tx, content, source.publication_id)
        : await readStoredDemoPublication(tx, content, source.publication_id);
      return { source, content, draft, fence: publication.source, savedAt: publication.publishedAt };
    }
    case "history": {
      const { event, draft } = await readContentHistoryPoint(tx, content, source.history_id, content.kind);
      return {
        source, content, draft, savedAt: event.createdAt,
        fence: { generation: event.generation, revision: event.revision, draftDigest: extensionDigest(JSON.stringify(draft)) },
      };
    }
    case "draft": return readLockedMcpDraft(tx, content, source);
  }
}

export type McpContentSnapshot = Awaited<ReturnType<typeof readMcpContentSource>>;

export function mcpSourceLocator(source: SourceRef) {
  return "ossie-source-1." + Buffer.from(JSON.stringify(sourceRef.parse(source))).toString("base64url");
}

export function sourceFromMcpLocator(locator: string) {
  const encoded = /^ossie-source-1\.([A-Za-z0-9_-]{1,512})$/.exec(locator)?.[1];
  try {
    if (!encoded) throw new Error();
    const bytes = Buffer.from(encoded, "base64url");
    if (bytes.toString("base64url") !== encoded) throw new Error();
    return sourceRef.parse(JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(bytes)));
  } catch {
    throw new ApiError(422, "This content source locator is invalid.");
  }
}
