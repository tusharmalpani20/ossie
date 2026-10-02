import type { DocumentBlock } from "@ossie/shared";

/** Fixed block labels also name reviewed gaps and saved outline items. */
export function documentBlockName(block: DocumentBlock) {
  return block.type === "gif" ? "GIF block" : block.type === "divider" ? "Divider block" :
    block.type === "header" ? `Header: ${block.title}` :
      block.type === "step" ? block.title :
        block.type === "tip" ? "Tip block" :
          block.type === "alert" ? "Alert block" : "Text block";
}
