import { draftBodyToMarkdown, type DocumentCrop, type DocumentAnnotation, type DemoGuideAppearance, type DemoGuideDestination, type Draft } from "@ossie/shared";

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
  crop?: DocumentCrop;
  decorative?: boolean;
  width?: number;
  height?: number;
  point?: { x: number; y: number };
  rect?: DocumentCrop;
  appearance?: DemoGuideAppearance;
  style?: string;
  intensity?: string;
  color?: string;
  mark?: DocumentAnnotation;
};

/** Project canonical visible nodes without returning raw state or Library IDs. */
export function mcpReadableContent(draft: Draft, layout = false) {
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
          if (layout && block.crop) node.crop = block.crop;
        }
        if ("assetId" in block && block.assetId) {
          node.hasImage = true;
          if (layout) node.decorative = !!block.decorative;
          if (!block.decorative) node.altText = block.altText;
        }
        nodes.push(node);
        if (layout && block.type === "step") for (const mark of block.annotations) {
          nodes.push({ id: mark.id, parentId: block.id, kind: "annotation", title: mark.label, mark });
        }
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
          if (layout) {
            node.width = screen.width; node.height = screen.height;
            if (screen.crop) node.crop = screen.crop;
          }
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
          if (layout) {
            if ("point" in overlay) { card.point = overlay.point; card.appearance = overlay.appearance; }
            if ("rect" in overlay) card.rect = overlay.rect;
            if ("style" in overlay) card.style = overlay.style;
            if (overlay.type === "highlight") { card.intensity = overlay.intensity; card.color = overlay.color; }
          }
          nodes.push(card);
        }
      }
    }
  }
  return {
    kind: draft.kind, title: draft.title, summary: draft.summary,
    coverAltText: draft.cover && !draft.cover.decorative ? draft.cover.altText : null,
    ...(layout && { cover: draft.cover ? { altText: draft.cover.altText, decorative: !!draft.cover.decorative } : null,
      ...(draft.kind === "document" && { icon: draft.icon, locale: draft.locale, tags: draft.tags }) }),
    nodes,
  };
}
