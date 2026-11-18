import type { ConnectionPolicy } from "@ossie/mcp/policy";
import { extensionDigest } from "../extension-protocol";
import type { McpContentSnapshot } from "./content-source";

const documentFields = {
  text: ["body"], tip: ["body"], alert: ["body"], header: ["title"],
} as const;
const overlayFields = {
  guide: ["title", "instructions", "accessibility_label"],
  text: ["body"],
  cta: ["title", "accessibility_label"],
  highlight: ["title", "tooltip"],
} as const;

export function digestMcpEditTarget(target: object) {
  return extensionDigest(JSON.stringify(target));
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
        ...base, target_kind: block.type, target_id: block.id,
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
            ...base, target_kind: card ? screen.cardKind : "screen", target_id: screen.id,
            target_digest: digestMcpEditTarget(screen), patch_fields: card ? ["title", "body"] : ["title", "alt_text"],
            ...(!card ? { patch_types: ["screen", "add_highlight", "add_text_callout"] as const } : {}),
          };
        }
        const overlay = screen.overlays.find(node => node.id === nodeId);
        if (!overlay) continue;
        return {
          ...base, target_kind: overlay.type, target_id: screen.id, overlay_id: overlay.id,
          target_digest: digestMcpEditTarget(overlay), patch_fields: overlayFields[overlay.type],
        };
      }
    }
  }
}
