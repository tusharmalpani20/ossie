import type { SQL, TransactionSQL } from "bun";
import { sourceRef, type ToolInput } from "@ossie/mcp/contracts";
import { bindTool } from "@ossie/mcp/server";
import { demoPublicationReadiness, documentPublicationReadiness } from "@ossie/shared";
import { ApiError } from "../core";
import { reviewStoredDemoMedia } from "../demo-publications";
import { reviewStoredDocumentMedia } from "../document-publications";
import type { MediaStorage } from "../media-storage";
import { withMcpAuthority } from "./access-credentials";
import type { LockedMcpAuthority } from "./authority";
import { lockMcpContent, readLockedMcpDraft } from "./content-source";
import type { McpResourceRequest } from "./transport";

const issueLimit = 100;

function repairSuggestion(code: string, kind: "document" | "demo") {
  if (code === "title-required") return { tool: "edit_draft_structure", action: "details", message: "Give this Draft a title." };
  if (code === "content-required" || code === "missing-start") return {
    tool: "edit_draft_structure", action: "insert", message: "Add readable content or a starting screen.",
  };
  if (code === "guide-outside-crop") return {
    tool: "update_demo_screen", action: "guide", message: "Move the Guide hotspot inside the saved crop.",
  };
  if (code.includes("media") || code.includes("dimensions") || code.includes("presentation") || code.includes("crop")) return {
    tool: "edit_draft_screenshot", message: "Check the selected image and crop. Replace any image whose original is unavailable.",
  };
  if (code.includes("required") || kind === "demo") return {
    tool: "update_demo_screen", message: code.includes("required")
      ? "Provide the missing title or accessibility text." : "Check this destination and give the branch a reachable Finish.",
  };
  return { tool: "fetch", message: "Inspect the saved location before publishing." };
}

export async function mcpValidatePublication(
  tx: TransactionSQL, authority: LockedMcpAuthority,
  input: ToolInput<"validate_publication">, storage?: MediaStorage,
) {
  const content = await lockMcpContent(tx, authority, "validate_publication", input.content_id, ["draft:read"]);
  const expected = input.expected ? { kind: "draft" as const, content_id: content.id, ...input.expected } : undefined;
  const { draft, source } = await readLockedMcpDraft(tx, content, expected);
  const readiness = draft.kind === "document" ? documentPublicationReadiness(draft) : demoPublicationReadiness(draft);
  if (readiness.assetIds.length && !storage) throw new ApiError(503, "Saved image verification is temporarily unavailable.");
  const media = storage
    ? (draft.kind === "document" ? await reviewStoredDocumentMedia(tx, storage, content, draft) : await reviewStoredDemoMedia(tx, storage, content, draft))
    : [];
  const blockers = [...readiness.issues, ...media];
  const origin = new URL(authority.resource).origin;
  const editor = new URL(`/projects/${content.projectId}`, origin);
  editor.search = new URLSearchParams({
    view: draft.kind === "document" ? "documents" : "demos", contentId: content.id, contentEdit: "1",
  }).toString();
  return {
    source, projectId: content.projectId, contentKind: draft.kind,
    ready: blockers.length === 0, counts: readiness.counts, issueCount: blockers.length,
    issues: blockers.slice(0, issueLimit).map(issue => ({ code: issue.code, location: issue.location, repair: repairSuggestion(issue.code, draft.kind) })),
    issuesOmitted: Math.max(0, blockers.length - issueLimit), editorUrl: editor.href,
  };
}

export function publicationValidationBinding(db: SQL, storage?: MediaStorage) {
  return bindTool<McpResourceRequest, "validate_publication">("validate_publication", {
    async authorize(request, input) {
      try {
        await withMcpAuthority(db, request, (tx, principal) =>
          lockMcpContent(tx, principal, "validate_publication", input.content_id, ["draft:read"]));
        return true;
      } catch (error) {
        if (error instanceof ApiError && error.status < 500) return false;
        throw error;
      }
    },
    async run(request, input) {
      try {
        const result = await withMcpAuthority(db, request, (tx, principal) => mcpValidatePublication(tx, principal, input, storage));
        request.guardOutput(async (tx, principal) => {
          const content = await lockMcpContent(tx, principal, "validate_publication", input.content_id, ["draft:read"]);
          await readLockedMcpDraft(tx, content, result.source);
        });
        return { content: [{ type: "text", text: JSON.stringify(result) }], structuredContent: result };
      } catch (error) {
        const current = error instanceof ApiError && error.status === 409 && sourceRef.safeParse(error.data?.currentSource);
        const expected = current && current.success && current.data.kind === "draft" ? current.data : undefined;
        if (expected) {
          request.guardOutput(async (tx, principal) => {
            const content = await lockMcpContent(tx, principal, "validate_publication", input.content_id, ["draft:read"]);
            await readLockedMcpDraft(tx, content, expected);
          });
        }
        const failure = error instanceof ApiError && error.status < 500
          ? { error: error.message, ...(expected && { currentSource: expected }) }
          : { error: "Publication validation is temporarily unavailable." };
        return { isError: true, content: [{ type: "text", text: JSON.stringify(failure) }], structuredContent: failure };
      }
    },
  });
}
