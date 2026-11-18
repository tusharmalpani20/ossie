import type { ConnectionPolicy } from "@ossie/mcp/policy";
import { extensionDigest } from "../extension-protocol";
import type { McpContentSnapshot } from "./content-source";

const documentFields = {
  text: ["body"], tip: ["body"], alert: ["body"], header: ["title"],
} as const;
const overlayFields = {
  guide: ["title", "instructions", "accessibility_label", "point", "appearance", "destination"],
  text: ["body", "title", "rect"],
  cta: ["title", "accessibility_label", "rect", "style", "destination"],
  highlight: ["title", "tooltip", "rect", "style", "intensity", "color"],
} as const;

export function digestMcpEditTarget(target: object) {
  return extensionDigest(JSON.stringify(target));
}

export function mcpScreenshotWriteArgs(snapshot: McpContentSnapshot, policy: ConnectionPolicy, nodeId: string) {
  if (snapshot.source.kind !== "draft" || !policy.capabilities.includes("draft:write") ||
      !policy.tools.includes("edit_draft_screenshot") && !policy.tools.includes("redact_screenshot")) return;
  const { draft, source } = snapshot;
  const target = draft.kind === "document"
    ? draft.sections.flatMap(section => section.blocks).find(block => block.type === "step" && block.id === nodeId)
    : draft.chapters.flatMap(chapter => chapter.screens).find(screen => "assetId" in screen && screen.id === nodeId);
  if (!target) return;
  const { content_id, generation, revision, draft_digest } = source;
  return { content_id, generation, revision, draft_digest, node_id: nodeId, target_digest: digestMcpEditTarget(target) };
}

/** Expose native target guards only for editable nodes in an authorized saved Draft. */
export function mcpEditGuard(snapshot: McpContentSnapshot, policy: ConnectionPolicy, nodeId: string) {
  if (snapshot.source.kind !== "draft" || !policy.capabilities.includes("draft:write")) return;
  const { fence, draft } = snapshot;
  const base = { generation: fence.generation, revision: fence.revision, draft_digest: fence.draftDigest };
  if (draft.kind === "document") {
    if (!policy.tools.includes("update_document_block")) return;
    for (const section of draft.sections) {
      const block = section.blocks.find(node => node.id === nodeId);
      if (!block || block.type === "divider" || block.type === "gif") continue;
      const patchFields = block.type === "step"
        ? ["title", "body", ...(block.assetId && !block.decorative ? ["alt_text"] : [])]
        : documentFields[block.type];
      return {
        ...base, write_args: { ...base, content_id: snapshot.content.id, block_id: block.id, target_digest: digestMcpEditTarget(block) }, target_kind: block.type, target_id: block.id,
        target_digest: digestMcpEditTarget(block), patch_fields: patchFields,
      };
    }
  } else {
    if (!policy.tools.includes("update_demo_screen")) return;
    for (const chapter of draft.chapters) {
      for (const screen of chapter.screens) {
        if (screen.id === nodeId) {
          const card = "cardKind" in screen;
          return {
            ...base, write_args: { ...base, content_id: snapshot.content.id, screen_id: screen.id, target_digest: digestMcpEditTarget(screen) },
            target_kind: card ? screen.cardKind : "screen", target_id: screen.id,
            target_digest: digestMcpEditTarget(screen), patch_fields: card ? ["title", "body"] : ["title", "alt_text"],
            ...(!card ? { patch_types: ["screen", "add_highlight", "add_text_callout", "add_guide", "add_cta"] as const } : {}),
          };
        }
        const overlay = screen.overlays.find(node => node.id === nodeId);
        if (!overlay) continue;
        return {
          ...base, write_args: { ...base, content_id: snapshot.content.id, screen_id: screen.id, target_digest: digestMcpEditTarget(overlay) },
          ...(!("cardKind" in screen) && { patch_types: [overlay.type, "remove_overlay"] }), target_kind: overlay.type, target_id: screen.id, overlay_id: overlay.id,
          target_digest: digestMcpEditTarget(overlay), patch_fields: overlayFields[overlay.type],
        };
      }
    }
  }
}
