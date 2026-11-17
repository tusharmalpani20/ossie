import type { SQL, TransactionSQL } from "bun";
import { sourceRef, toolInputs, type ToolInput } from "@ossie/mcp/contracts";
import { bindTool } from "@ossie/mcp/server";
import type { createCollaboration } from "../collaboration";
import { ApiError } from "../core";
import { createDemoPublicationForActor, readStoredDemoPublication } from "../demo-publications";
import { createDocumentPublicationForActor, readStoredDocumentPublication } from "../document-publications";
import type { MediaStorage } from "../media-storage";
import { withMcpAuthority } from "./access-credentials";
import { effectiveMcpPolicy } from "./authority";
import { lockMcpContent } from "./content-source";
import { commitMcpOperation, mcpProposalDigest } from "./operation-ledger";
import type { OperationReceiptGuard } from "./operation-status";
import type { McpResourceRequest } from "./transport";

type Input = ToolInput<"publish_content">;
type Rooms = Pick<Awaited<ReturnType<typeof createCollaboration>>, "mutateMcpSavedDraft">;
const unavailable = () => new ApiError(404, "This Publication outcome is unavailable.");

/** Reauthorize exact immutable receipt metadata, including for T15 and replacement lineage recovery. */
export const publicationReceiptGuard: OperationReceiptGuard = async (tx, authority, result, policy) => {
  const source = sourceRef.safeParse(result.source), draftSource = sourceRef.safeParse(result.draft_source);
  if (!source.success || source.data.kind !== "publication" || !draftSource.success || draftSource.data.kind !== "draft" ||
      typeof result.operation_id !== "string" || !/^[0-9a-f-]{36}$/i.test(result.operation_id) ||
      source.data.content_id !== result.content_id || source.data.publication_id !== result.publication_id ||
      draftSource.data.content_id !== result.content_id) throw unavailable();
  const restricted = { ...authority, configured: policy, issued: policy, remaining: policy };
  const content = await lockMcpContent(tx, restricted, "publish_content", source.data.content_id, ["publication:write", "draft:read"]);
  if (content.kind !== result.kind || content.projectId !== result.project_id) throw unavailable();
  const publication = (content.kind === "document"
    ? await readStoredDocumentPublication(tx, content, source.data.publication_id)
    : await readStoredDemoPublication(tx, content, source.data.publication_id)).publication;
  const native = content.kind === "document"
    ? await tx`SELECT publication_id::text FROM document_publication_operations WHERE actor_id=${authority.userId}
        AND operation_id=${result.operation_id}::uuid AND content_id=${content.id} AND project_id=${content.projectId}`
    : await tx`SELECT publication_id::text FROM demo_publication_operations WHERE actor_id=${authority.userId}
        AND operation_id=${result.operation_id}::uuid AND content_id=${content.id} AND project_id=${content.projectId}`;
  if (native[0]?.publication_id !== publication.id || publication.publishedBy.id !== authority.userId ||
      publication.publishedAt !== result.published_at || publication.source.generation !== draftSource.data.generation ||
      publication.source.revision !== draftSource.data.revision || publication.source.draftDigest !== draftSource.data.draft_digest) throw unavailable();
  await authority.assertCurrent(tx);
  return result;
};

/** Serialize with human saves before acquiring account, native-operation and Project locks. */
export async function mcpPublishContent(
  db: SQL, rooms: Rooms, credential: Parameters<typeof withMcpAuthority>[1], value: Input,
  storage: MediaStorage, signal: AbortSignal,
) {
  const parsed = toolInputs.publish_content.safeParse(value);
  if (!parsed.success || parsed.data.source.revision < 1) throw new ApiError(422, "Review an exact saved Draft before publishing.");
  const input = parsed.data;
  const settled = await rooms.mutateMcpSavedDraft(input.source.content_id, input.source.generation, signal, (roomRevision, assertOwner) =>
    withMcpAuthority(db, credential, async (tx, authority) => {
      const identity = { operationId: input.operation_id, tool: "publish_content" as const,
        proposalDigest: mcpProposalDigest({ tool: "publish_content", arguments: input }), target: { content_id: input.source.content_id } };
      const outcome = await commitMcpOperation(tx, authority, identity, async () => {
        // Looking up the kind takes no tenant locks. Native operation admission
        // must precede Project locks, matching the unchanged portal lock order.
        const [target] = await tx`SELECT kind FROM contents WHERE id=${input.source.content_id}
          AND organization_id=${authority.configured.organizationId}`;
        if (!target || !["document", "demo"].includes(target.kind)) throw unavailable();
        const [user] = await tx`SELECT name FROM users WHERE id=${authority.userId}`;
        if (!user) throw unavailable();
        const actor = { userId: authority.userId, name: user.name as string, async assertCurrent(current: TransactionSQL) {
          await authority.assertCurrent(current); await assertOwner();
        } };
        const authorize = async (current: TransactionSQL, id: string) => {
          const content = await lockMcpContent(current, authority, "publish_content", id, ["publication:write", "draft:read"]);
          const [draft] = await current`SELECT encoded_state AS state,schema_version AS "schemaVersion",
            generation AS "draftGeneration",revision AS "draftRevision" FROM content_drafts
            WHERE content_id=${id} AND project_id=${content.projectId} FOR UPDATE`;
          if (!draft || content.kind !== target.kind || draft.schemaVersion !== 1 || draft.draftGeneration !== content.generation ||
              draft.draftRevision !== content.revision) throw new ApiError(503, "This saved Draft could not be checked.");
          if (roomRevision !== null && roomRevision !== content.revision) throw new ApiError(409, "Reconnect before publishing this saved Draft.");
          return { ...content, ...draft, canPublish: true };
        };
        const proposal = { generation: input.source.generation, revision: input.source.revision, draftDigest: input.source.draft_digest };
        const { operation } = target.kind === "document"
          ? await createDocumentPublicationForActor(tx, storage, actor, input.source.content_id, input.operation_id, proposal, authorize)
          : await createDemoPublicationForActor(tx, storage, actor, input.source.content_id, input.operation_id, proposal, authorize, signal);
        const publication = operation.publication;
        return { state: "committed", result: {
          operation_id: input.operation_id, proposal_digest: identity.proposalDigest, content_id: publication.contentId,
          project_id: publication.projectId, kind: publication.kind, publication_id: publication.id, published_at: publication.publishedAt,
          source: { kind: "publication", content_id: publication.contentId, publication_id: publication.id },
          draft_source: { kind: "draft", content_id: publication.contentId, generation: publication.source.generation,
            revision: publication.source.revision, draft_digest: publication.source.draftDigest },
        } };
      }, (result, policy) => publicationReceiptGuard(tx, authority, result, policy));
      await authority.assertCurrent(tx); await assertOwner();
      // Publication never changes the Draft or emits a Yjs update. This room
      // envelope is internal; only the exact MCP outcome leaves this command.
      return { outcome, content: { revision: input.source.revision }, update: null };
    }));
  return settled.outcome;
}

export function publicationWriteBinding(db: SQL, rooms: Rooms, storage: MediaStorage) {
  return bindTool<McpResourceRequest, "publish_content">("publish_content", {
    annotations: { destructiveHint: false, idempotentHint: true, openWorldHint: false },
    async authorize(request, input) {
      try {
        await withMcpAuthority(db, request, (tx, authority) =>
          lockMcpContent(tx, authority, "publish_content", input.source.content_id, ["publication:write", "draft:read"]));
        return true;
      } catch (error) { if (error instanceof ApiError && error.status < 500) return false; throw error; }
    },
    async run(request, input, { signal }) {
      try {
        const outcome = await mcpPublishContent(db, rooms, request, input, storage, signal);
        const saved = outcome.result;
        if (saved) request.guardOutput((tx, authority) =>
          publicationReceiptGuard(tx, authority, saved, effectiveMcpPolicy(authority)).then(() => {}));
        return { content: [{ type: "text", text: JSON.stringify(outcome) }], structuredContent: outcome };
      } catch (error) {
        const message = error instanceof ApiError && error.status < 500 ? error.message : "Publishing is temporarily unavailable. Check this operation’s status.";
        return { isError: true, content: [{ type: "text", text: message }] };
      }
    },
  });
}
