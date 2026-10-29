import type { DemoScreenPlacement, DocumentBlockPlacement } from "@ossie/shared";

type NamedItem = { id: string; title: string };
type Section = { title: string; blocks: readonly NamedItem[] };
type Chapter = { title: string; screens: readonly NamedItem[] };

function firstPosition(count: number | undefined, previous: string | null | undefined, next: string | null | undefined) {
  return count === 0 && previous === null && next === null;
}

export function documentStepProposal(title: string, section: Section | null, placement: DocumentBlockPlacement): string {
  const previous = section?.blocks.find(block => block.id === placement.previousBlockId);
  const next = section?.blocks.find(block => block.id === placement.nextBlockId);
  const position = firstPosition(section?.blocks.length, placement.previousBlockId, placement.nextBlockId)
    ? "as the first Step"
    : `${previous ? `after “${previous.title}”` : "at the start"}${next ? ` and before “${next.title}”` : ", at the end"}`;
  return `Proposed Step “${title.trim() || "New Step"}” in “${section?.title || "the reviewed Section"}”, ${position}.`;
}

export function demoCapturePosition(chapter: Chapter, placement: DemoScreenPlacement): string {
  const name = (id: string | null) => chapter.screens.find(screen => screen.id === id)?.title;
  const position = firstPosition(chapter.screens.length, placement.previousScreenId, placement.nextScreenId)
    ? "as the first Screen"
    : `${placement.previousScreenId ? `after ${name(placement.previousScreenId) ?? "the preceding Screen"}` : "at the start"}${placement.nextScreenId ? `, before ${name(placement.nextScreenId) ?? "the following Screen"}` : ", at the end"}`;
  return `${chapter.title} · ${position}.`;
}

export function demoCardPositionLabels(chapter: Chapter | undefined, placement: DemoScreenPlacement | null): string[] {
  if (firstPosition(chapter?.screens.length, placement?.previousScreenId, placement?.nextScreenId))
    return ["First Screen in this Chapter"];
  const previous = chapter?.screens.find(screen => screen.id === placement?.previousScreenId);
  const following = chapter?.screens.find(screen => screen.id === placement?.nextScreenId);
  return [previous ? `After “${previous.title}”` : "At the start of the Chapter",
    following ? `Before “${following.title}”` : "At the end of the Chapter"];
}
