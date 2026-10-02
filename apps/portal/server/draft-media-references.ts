import type { Draft, DocumentGifRecord } from "@ossie/shared";
/** GIF originals remain claimed even when insertion Undo hides their records. */
export function retainedDraftAssets(snapshot: {
    draft: Draft;
    gifs: DocumentGifRecord[];
}): string[] {
    const visible = snapshot.draft.kind === "document"
        ? snapshot.draft.sections.flatMap(section => section.blocks.flatMap(block => block.type === "step" && block.assetId !== null ? [block.assetId] : []))
        : snapshot.draft.chapters.flatMap(chapter => chapter.screens.map(screen => screen.assetId));
    return [...new Set([...visible, ...snapshot.gifs.map(record => record.gif.assetId)])].sort();
}
