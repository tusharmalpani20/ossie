import {validateDraftCover, validateDocumentIcon, type Draft, type DocumentDraft} from "@ossie/shared";

function textPositions(draft: DocumentDraft) {
  return draft.sections.flatMap(section => section.blocks.flatMap((block, position) =>
    block.type === "text" ? [{ id: block.id, sectionId: section.id, position }] : []));
}

/** Freeze existing identities/order/assets while permitting bodies and new Texts. */
function structure(draft: Draft, excludedTextIds: Set<string>) {
  const copy = structuredClone(draft);
  copy.title = ""; copy.summary = ""; copy.cover = null;
  if (copy.kind === "document") { copy.locale = ""; copy.tags = []; copy.icon = null; }
  if (copy.kind === "document") for (const section of copy.sections) {
    section.title = "";
    section.blocks = section.blocks.filter(block => block.type !== "text" || !excludedTextIds.has(block.id));
    for (const block of section.blocks) {
      if (block.type !== "header" && block.type !== "divider" && block.type !== "gif") block.body = { type: "doc", content: [] };
      else if (block.type === "header") block.title = "";
      if (block.type === "step") { block.title = ""; block.altText = ""; block.sourceUrl = null; }
    }
  } else for (const chapter of copy.chapters) {
    chapter.title = "";
    for (const screen of chapter.screens) {
      screen.title = ""; if ('cardKind' in screen) screen.body = {type:"doc",content:[]}; else screen.altText = "";
      for (const guide of screen.overlays) { if (guide.type === "highlight") continue; if (guide.type === "text") { guide.title = ""; guide.body = {type:"doc",content:[]}; continue; } if (guide.type === "cta") { guide.title = ""; guide.accessibleText = ""; continue; } guide.body = ""; guide.title = ""; guide.accessibleText = ""; guide.point = { x: 0, y: 0 }; delete guide.appearance; }
    }
  }
  return JSON.stringify(copy);
}

export function supportedCollaborationChange(before: Draft, after: Draft) {
  try {
    validateDraftCover(before.cover); validateDraftCover(after.cover);
    if (before.kind === "document") validateDocumentIcon(before.icon);
    if (after.kind === "document") validateDocumentIcon(after.icon);
  } catch { return false; }
  const excluded = new Set<string>();
  if (before.kind === "document" && after.kind === "document") {
    const previous = new Set(textPositions(before).map(block => block.id));
    const current = new Set(textPositions(after).map(block => block.id));
    for (const id of previous) if (!current.has(id)) excluded.add(id);
    for (const id of current) if (!previous.has(id)) excluded.add(id);
  }
  // Filtering only added/removed Texts still compares all common blocks in
  // their sections, so a client cannot hide an existing Text move here.
  return structure(before, excluded) === structure(after, excluded);
}

export function collaborationChanges(before: Draft, after: Draft) {
  let guideAppearances = 0, sourceLinks = 0, ctaLabels = 0, textNoteLabels = 0, textNoteBodies = 0;
  const result = { title: before.title !== after.title, summary: before.summary !== after.summary,
    sectionLabels: 0, headerLabels: 0, stepLabels: 0, chapterLabels: 0, screenLabels: 0, guideLabels: 0, guidePositions: 0,
    bodies: 0, addedText: [] as { id: string; sectionId: string; position: number }[],
    removedText: [] as { id: string; sectionId: string; position: number }[] };
  if (before.kind === "document" && after.kind === "document") {
    const oldText = textPositions(before), newText = textPositions(after);
    const oldIds = new Set(oldText.map(block => block.id)), newIds = new Set(newText.map(block => block.id));
    result.addedText = newText.filter(block => !oldIds.has(block.id));
    result.removedText = oldText.filter(block => !newIds.has(block.id));
    before.sections.forEach((section, index) => {
      const current = after.sections[index]!;
      if (section.title !== current.title) result.sectionLabels++;
      const blocks = new Map(current.blocks.map(block => [block.id, block]));
      for (const block of section.blocks) {
        const next = blocks.get(block.id);
        if (!next) continue;
        if (block.type !== "header" && block.type !== "divider" && block.type !== "gif" && next.type !== "header" && next.type !== "divider" && next.type !== "gif" && JSON.stringify(block.body) !== JSON.stringify(next.body)) result.bodies++;
        if (block.type === "header" && next.type === "header" && block.title !== next.title) result.headerLabels++;
        if (block.type === "step" && next.type === "step" && (block.title !== next.title || block.altText !== next.altText))
          result.stepLabels++;
        if (block.type === "step" && next.type === "step" && block.sourceUrl !== next.sourceUrl)
          sourceLinks++;
      }
    });
  }
  if (before.kind === "demo" && after.kind === "demo") before.chapters.forEach((chapter, index) => {
    const current = after.chapters[index]!;
    if (chapter.title !== current.title) result.chapterLabels++;
    chapter.screens.forEach((screen, i) => {
      const next = current.screens[i]!;
      if (screen.title !== next.title || !('cardKind' in screen) && !('cardKind' in next) && screen.altText !== next.altText) result.screenLabels++;
      if ('cardKind' in screen && 'cardKind' in next && JSON.stringify(screen.body) !== JSON.stringify(next.body)) result.bodies++;
      screen.overlays.forEach((guide, j) => {
        const other = next.overlays[j]!;
        if (guide.type === "cta" && other.type === "cta") { if (guide.title !== other.title || guide.accessibleText !== other.accessibleText) ctaLabels++; return; }
        if (guide.type === "text" && other.type === "text") { if (guide.title !== other.title) textNoteLabels++; if (JSON.stringify(guide.body) !== JSON.stringify(other.body)) textNoteBodies++; return; }
        if (guide.type !== "guide" || other.type !== "guide") return;
        if (guide.title !== other.title || guide.accessibleText !== other.accessibleText) result.guideLabels++;
        if (guide.body !== other.body) result.bodies++;
        if (guide.point.x !== other.point.x || guide.point.y !== other.point.y) result.guidePositions++;
        if (JSON.stringify(guide.appearance) !== JSON.stringify(other.appearance)) guideAppearances++;
      });
    });
  });
  // Optional counts preserve older summary bytes; never retain private URL values.
  const documentLocale = before.kind === "document" && after.kind === "document" && before.locale !== after.locale;
  const documentTags = before.kind === "document" && after.kind === "document" && JSON.stringify(before.tags) !== JSON.stringify(after.tags);
  const documentIcon = before.kind === "document" && after.kind === "document" && before.icon !== after.icon;
  const cover = JSON.stringify(before.cover) !== JSON.stringify(after.cover);
  return { ...result, ...(cover ? {cover:true} : {}), ...(documentIcon ? { documentIcon: true } : {}), ...(documentLocale ? { documentLocale: true } : {}), ...(documentTags ? { documentTags: true } : {}), ...(guideAppearances ? { guideAppearances } : {}), ...(sourceLinks ? { sourceLinks } : {}), ...(ctaLabels ? { ctaLabels } : {}), ...(textNoteLabels ? { textNoteLabels } : {}), ...(textNoteBodies ? { textNoteBodies } : {}) };
}
