import type {
  DocumentDraft,
  DocumentStep,
  DocumentBlock,
  DraftBody,
} from "@ossie/shared";
export type HistoryChange = {
  label: string;
  kind: "text" | "body";
  before: string | DraftBody | null;
  after: string | DraftBody | null;
};
function blocks(draft: DocumentDraft) {
  let step = 0;
  return draft.sections.flatMap((section) =>
    section.blocks.map((block, index) => ({
      block,
      section,
      index,
      name:
        block.type === "step"
          ? `Step ${++step}: ${block.title}`
          : block.type === "header"
            ? `Header: ${block.title}`
            : `${block.type === "gif" ? "GIF" : block.type === "divider" ? "Divider" : block.type === "tip" ? "Tip" : block.type === "alert" ? "Alert" : "Text"} block ${index + 1}`,
    })),
  );
}
const percent = (value: number) => `${Number((value * 100).toPrecision(12))}%`;
function crop(step: DocumentStep | undefined): string | null {
  if (!step) return null;
  if (step.assetId === null) return "No screenshot";
  if (!step.crop) return "Full screenshot";
  const { x, y, width, height } = step.crop;
  return `left ${percent(x)}, top ${percent(y)}, width ${percent(width)}, height ${percent(height)}`;
}
function annotations(step: DocumentStep | undefined): string | null {
  if (!step) return null;
  if (!step.annotations.length) return "No annotations";
  return step.annotations
    .map((mark, index) => {
      if (mark.type === "arrow")
        return `${index + 1}. Arrow “${mark.label}” · start left ${percent(mark.x)}, top ${percent(mark.y)}; end left ${percent(mark.endX)}, top ${percent(mark.endY)}`;
      const kind = mark.type === "highlight" ? "Highlight" : mark.type === "blur" ? "Blur" : "Box";
      return `${index + 1}. ${kind} “${mark.label}” · left ${percent(mark.x)}, top ${percent(mark.y)}, width ${percent(mark.width)}, height ${percent(mark.height)}`;
    })
    .join("\n");
}
export function documentHistoryChanges(
  before: DocumentDraft | null,
  after: DocumentDraft,
): HistoryChange[] {
  const changes: HistoryChange[] = [];
  const text = (label: string, old: string | null, value: string | null) => {
    if (old !== value)
      changes.push({ label, kind: "text", before: old, after: value });
  };
  text("Document title", before?.title ?? null, after.title);
  text("Document summary", before?.summary ?? null, after.summary);
  const previousSections = before?.sections ?? [];
  if (
    JSON.stringify(previousSections.map((section) => section.id)) !==
    JSON.stringify(after.sections.map((section) => section.id))
  )
    text(
      "Section order",
      before
        ? previousSections
            .map((section, index) => `${index + 1}. ${section.title}`)
            .join("\n")
        : null,
      after.sections
        .map((section, index) => `${index + 1}. ${section.title}`)
        .join("\n"),
    );
  for (const id of new Set(
    [...previousSections, ...after.sections].map((section) => section.id),
  )) {
    const old = previousSections.find((section) => section.id === id),
      value = after.sections.find((section) => section.id === id);
    if (!old || !value)
      text(
        old ? "Section removed" : "Section added",
        old ? `${old.title} · ${old.blocks.length} blocks` : null,
        value ? `${value.title} · ${value.blocks.length} blocks` : null,
      );
    else text(`Section “${old.title}” · title`, old.title, value.title);
  }
  const previousBlocks = before ? blocks(before) : [],
    currentBlocks = blocks(after);
  for (const id of new Set(
    [...previousBlocks, ...currentBlocks].map((item) => item.block.id),
  )) {
    const old = previousBlocks.find((item) => item.block.id === id),
      value = currentBlocks.find((item) => item.block.id === id);
    const name = old?.name ?? value!.name;
    if (!old || !value)
      text(
        old ? "Block removed" : "Block added",
        old ? `${old.name} · ${old.section.title}` : null,
        value ? `${value.name} · ${value.section.title}` : null,
      );
    else if (old.section.id !== value.section.id || old.index !== value.index)
      text(
        `${name} · position`,
        `${old.section.title} · position ${old.index + 1}`,
        `${value.section.title} · position ${value.index + 1}`,
      );
    const oldBlock: DocumentBlock | undefined = old?.block,
      newBlock = value?.block;
    if (oldBlock?.type === "step" || newBlock?.type === "step") {
      const oldStep = oldBlock?.type === "step" ? oldBlock : undefined,
        newStep = newBlock?.type === "step" ? newBlock : undefined;
      text(`${name} · title`, oldStep?.title ?? null, newStep?.title ?? null);
      text(
        `${name} · screenshot description`,
        oldStep?.altText ?? null,
        newStep?.altText ?? null,
      );
      text(
        `${name} · screenshot role`,
        oldStep ? (oldStep.assetId === null ? "No screenshot" : oldStep.decorative ? "Decorative" : "Informative") : null,
        newStep ? (newStep.assetId === null ? "No screenshot" : newStep.decorative ? "Decorative" : "Informative") : null,
      );
      if (JSON.stringify(oldStep?.crop ?? null) !== JSON.stringify(newStep?.crop ?? null))
        text(`${name} · screenshot crop`, crop(oldStep), crop(newStep));
      if (
        JSON.stringify(oldStep?.annotations ?? null) !==
        JSON.stringify(newStep?.annotations ?? null)
      )
        text(`${name} · annotations`, annotations(oldStep), annotations(newStep));
      text(
        `${name} · captured page`,
        oldStep?.sourceUrl ?? null,
        newStep?.sourceUrl ?? null,
      );
      if (oldStep?.assetId !== newStep?.assetId)
        text(
          `${name} · screenshot`,
          oldStep ? (oldStep.assetId === null ? "No screenshot" : "Previous saved screenshot") : null,
          newStep ? (newStep.assetId === null ? "No screenshot" : "Saved screenshot at this point") : null,
        );
    }
    if (oldBlock?.type === "gif" || newBlock?.type === "gif") {
      const oldGif = oldBlock?.type === "gif" ? oldBlock : undefined,
        newGif = newBlock?.type === "gif" ? newBlock : undefined;
      text(`${name} · image description`, oldGif?.altText ?? null, newGif?.altText ?? null);
      text(`${name} · image role`, oldGif ? (oldGif.decorative ? "Decorative" : "Informative") : null,
        newGif ? (newGif.decorative ? "Decorative" : "Informative") : null);
      if (oldGif?.assetId !== newGif?.assetId)
        text(`${name} · image`, oldGif ? "Previous saved GIF" : null,
          newGif ? "Saved GIF at this point" : null);
    }
    if (oldBlock?.type === "header" || newBlock?.type === "header") {
      text(`${name} · text`, oldBlock?.type === "header" ? oldBlock.title : null,
        newBlock?.type === "header" ? newBlock.title : null);
    }
    // Body-free blocks have no rich-body value, even when added or removed.
    const oldBody = oldBlock && "body" in oldBlock ? oldBlock.body : null;
    const newBody = newBlock && "body" in newBlock ? newBlock.body : null;
    if (JSON.stringify(oldBody) !== JSON.stringify(newBody))
      changes.push({
        label: `${name} · body`,
        kind: "body",
        before: oldBody,
        after: newBody,
      });
  }
  return changes;
}
