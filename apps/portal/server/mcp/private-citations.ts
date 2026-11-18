import type { SQL } from "bun";
import type { SourceRef } from "@ossie/mcp/contracts";
import { validateAppearanceChoice } from "@ossie/shared";
import { ApiError, assertCurrentSession, authenticatedMutation } from "../core";
import { readStoredDemoPublication } from "../demo-publications";
import { readContentHistoryPoint } from "../document-history";
import { readStoredDocumentPublication } from "../document-publications";
import { readPortalSession } from "../portal-session";
import { projectAccess } from "../projects";
import { mcpSourceLocator, readLockedMcpDraft, sourceFromMcpLocator, type McpContentRow } from "./content-source";
import { mcpReadableContent } from "./readable-content";

export const privateCitationReadPath = "/api/account/agent-citation";
const citationPath = "/agent-citations";
const id = /^[0-7][0-9A-HJKMNP-TV-Z]{25}$/;

type Citation = { projectId: string; source: SourceRef; nodeId?: string };

export function privateCitationUrl(origin: string, { projectId, source, nodeId }: Citation) {
  if (!id.test(projectId) || (nodeId && !id.test(nodeId))) throw new Error("Invalid citation identity.");
  const url = new URL(citationPath, origin);
  url.searchParams.set("project", projectId);
  url.searchParams.set("source", mcpSourceLocator(source));
  if (nodeId) url.searchParams.set("node", nodeId);
  return url;
}

function parseCitationRequest(request: Request) {
  const url = new URL(request.url);
  const keys = new Set<string>();
  const invalid = () => new ApiError(422, "This private citation is invalid.");
  if (url.search.length > 768) throw invalid();
  for (const key of url.searchParams.keys()) {
    if (keys.has(key) || !["project", "source", "node", "actor"].includes(key)) throw invalid();
    keys.add(key);
  }
  const projectId = url.searchParams.get("project") ?? "";
  const actor = url.searchParams.get("actor") ?? "";
  const nodeId = url.searchParams.get("node");
  if (!id.test(projectId) || !id.test(actor) || (nodeId !== null && !id.test(nodeId))) throw invalid();
  const source = sourceFromMcpLocator(url.searchParams.get("source") ?? "");
  return { projectId, actor, nodeId, source };
}

export async function readPrivateCitation(db: SQL, request: Request, origin: string) {
  const headers = { "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff" };
  if (request.method !== "GET") return Response.json({ error: "Use GET to read this private citation." }, { status: 405, headers });
  const auth = await readPortalSession(db, request);
  if (!auth) throw new ApiError(401, "Sign in to open this private citation.");
  const { projectId, actor, nodeId, source } = parseCitationRequest(request);
  // A request made by a previously mounted account must not read as a newly signed-in account.
  if (auth.user_id !== actor) throw new ApiError(401, "Sign in to open this private citation.");
  const unavailable = () => new ApiError(404, "This private citation is unavailable.");
  const result = await authenticatedMutation(db, auth, async tx => {
    const project = await projectAccess(tx, auth, projectId);
    const [content] = await tx`SELECT id::text,project_id::text AS "projectId",organization_id::text AS "organizationId",
      kind,generation,revision,updated_at AS "updatedAt" FROM contents
      WHERE id=${source.content_id} AND project_id=${projectId} AND organization_id=${project.organizationId}
      AND deleted_at IS NULL FOR UPDATE` as McpContentRow[];
    if (!content) throw unavailable();
    let copy;
    if (source.kind === "draft") {
      try { copy = await readLockedMcpDraft(tx, content, source); }
      catch (error) {
        if (!(error instanceof ApiError) || error.status !== 409) throw error;
        await assertCurrentSession(tx, auth);
        const current = error.data?.currentSource as SourceRef | undefined;
        if (!current) throw unavailable();
        const url = privateCitationUrl(origin, { projectId, source: current });
        throw new ApiError(409, "This cited saved Draft changed.", undefined, {
          code: "stale_draft", currentPath: url.pathname + url.search,
        });
      }
    } else if (source.kind === "publication") {
      const read = content.kind === "document" ? readStoredDocumentPublication : readStoredDemoPublication;
      copy = await read(tx, content, source.publication_id);
    } else {
      copy = await readContentHistoryPoint(tx, content, source.history_id, content.kind);
    }
    const { draft } = copy;
    const node = nodeId ? mcpReadableContent(draft, true).nodes.find(item => item.id === nodeId) : undefined;
    if (nodeId && !node) throw unavailable();
    const [appearance] = await tx`SELECT internal_theme AS preset, internal_font_pair AS "fontPair"
      FROM organizations WHERE id=${content.organizationId}`;
    await assertCurrentSession(tx, auth);
    return {
      actor, projectId, source, nodeId: node?.kind === "annotation" ? node.parentId : nodeId,
      draft, internalAppearance: validateAppearanceChoice(appearance),
      ...("publication" in copy ? { publication: copy.publication } : {}),
      ...("event" in copy ? { event: copy.event } : {}),
    };
  });
  return Response.json(result, { headers });
}
