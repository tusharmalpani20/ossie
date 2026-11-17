import { draftBodyToMarkdown, type DemoGuideDestination, type Draft } from "@ossie/shared";

type ReadableNode = {
  id: string;
  parentId?: string;
  kind: string;
  title?: string;
  number?: number;
  markdown?: string;
  altText?: string;
  annotations?: string[];
  accessibilityText?: string;
  destination?: DemoGuideDestination;
  tooltip?: string;
  hasImage?: true;
};

/** Project canonical visible nodes without returning raw state or Library IDs. */
export function mcpReadableContent(draft: Draft) {
  const nodes: ReadableNode[] = [];
  if (draft.kind === "document") {
    let stepNumber = 0;
    for (const section of draft.sections) {
      nodes.push({ id: section.id, kind: "section", title: section.title });
      for (const block of section.blocks) {
        const node: ReadableNode = { id: block.id, parentId: section.id, kind: block.type };
        if ("title" in block) node.title = block.title;
        if ("body" in block) node.markdown = draftBodyToMarkdown(block.body);
        if (block.type === "step") {
          node.number = ++stepNumber;
          node.annotations = block.annotations.filter(annotation => annotation.type !== "blur").map(annotation => annotation.label);
        }
        if ("assetId" in block && block.assetId) {
          node.hasImage = true;
          if (!block.decorative) node.altText = block.altText;
        }
        nodes.push(node);
      }
    }
  } else {
    let screenNumber = 0;
    for (const chapter of draft.chapters) {
      nodes.push({ id: chapter.id, kind: "chapter", title: chapter.title });
      for (const screen of chapter.screens) {
        const node: ReadableNode = {
          id: screen.id, parentId: chapter.id, title: screen.title, number: ++screenNumber,
          kind: "cardKind" in screen ? screen.cardKind : "screen",
        };
        if ("cardKind" in screen) node.markdown = draftBodyToMarkdown(screen.body);
        else {
          node.altText = screen.altText;
          node.hasImage = true;
        }
        nodes.push(node);
        for (const overlay of screen.overlays) {
          const card: ReadableNode = { id: overlay.id, parentId: screen.id, kind: overlay.type, title: overlay.title };
          if (overlay.type === "guide") card.markdown = overlay.body;
          if (overlay.type === "text") card.markdown = draftBodyToMarkdown(overlay.body);
          if (overlay.type === "highlight") card.tooltip = overlay.tooltip;
          if ("accessibleText" in overlay) card.accessibilityText = overlay.accessibleText;
          if ("destination" in overlay) card.destination = overlay.destination;
          nodes.push(card);
        }
      }
    }
  }
  return {
    kind: draft.kind, title: draft.title, summary: draft.summary,
    coverAltText: draft.cover && !draft.cover.decorative ? draft.cover.altText : null,
    nodes,
  };
}
