import type { Draft, DocumentGifRecord, DocumentStepRecord, DemoScreenRecord } from "@ossie/shared";
/** Encoded retained Step/GIF originals stay claimed while their blocks are hidden. */
export function retainedDraftAssets(snapshot: {
    draft: Draft;
    gifs: DocumentGifRecord[];
    steps: DocumentStepRecord[];
    screens?: DemoScreenRecord[];
}): string[] {
    const visible = snapshot.draft.kind === "document"
        ? snapshot.draft.sections.flatMap(section => section.blocks.flatMap(block => block.type === "step" && block.assetId !== null ? [block.assetId] : []))
        : snapshot.draft.chapters.flatMap(chapter => chapter.screens.flatMap(screen => 'cardKind' in screen ? [] : [screen.assetId]));
    return [...new Set([...(snapshot.draft.cover ? [snapshot.draft.cover.assetId] : []), ...visible, ...(snapshot.screens ?? []).flatMap(record => 'cardKind' in record.screen ? [] : [record.screen.assetId]), ...snapshot.gifs.map(record => record.gif.assetId), ...snapshot.steps.flatMap(record => record.step.assetId === null ? [] : [record.step.assetId])])].sort();
}
