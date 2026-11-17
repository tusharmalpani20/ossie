import type { TransactionSQL } from "bun";
import type { SourceRef } from "@ossie/mcp/contracts";
import { ApiError } from "../core";
import { readMcpContentSource, type McpContentSnapshot } from "./content-source";
import type { LockedMcpAuthority } from "./authority";

function visibleImageNode(snapshot: McpContentSnapshot, nodeId: string) {
  const { draft } = snapshot;
  if (draft.kind === "document") {
    for (const section of draft.sections) {
      const image = section.blocks.find(block => block.id === nodeId);
      if (image?.type === "step" && image.assetId) return { kind: "document" as const, node: image, assetId: image.assetId };
    }
  } else {
    for (const chapter of draft.chapters) {
      const image = chapter.screens.find(screen => screen.id === nodeId);
      if (image && "assetId" in image) return { kind: "demo" as const, node: image, assetId: image.assetId };
    }
  }
  return null;
}

/** Check the exact reference before returning an internal asset locator. */
export async function lockMcpImageClaim(tx: TransactionSQL, snapshot: McpContentSnapshot, nodeId: string) {
  const image = visibleImageNode(snapshot, nodeId);
  if (!image) throw new ApiError(404, "This content image is unavailable.");
  const { content, source } = snapshot;
  const referenceId = source.kind === "draft" ? content.id
    : source.kind === "publication" ? source.publication_id : source.history_id;
  const [reference] = await tx`SELECT asset_id::text FROM media_references
    WHERE project_id=${content.projectId} AND asset_id=${image.assetId}
      AND reference_kind=${source.kind} AND reference_id=${referenceId} FOR SHARE`;
  if (!reference) throw new ApiError(404, "This content image is unavailable.");
  return { ...image, projectId: content.projectId };
}

export async function readMcpImageReuse(
  tx: TransactionSQL, authority: LockedMcpAuthority, source: SourceRef, nodeId: string,
) {
  const snapshot = await readMcpContentSource(tx, authority, "create_draft", source, ["media:reuse"]);
  return lockMcpImageClaim(tx, snapshot, nodeId);
}
