import type { DocumentBlock, DocumentDraft } from '@ossie/shared';
export type DocumentReaderItem = { id: string; sectionId: string; sectionTitle: string; block: DocumentBlock; stepNumber: number | null };
/** Reader order includes callouts and fixed blocks, not only captured Steps. */
export function documentReaderItems(draft: DocumentDraft): DocumentReaderItem[] {
    let stepNumber = 0;
    return draft.sections.flatMap(section => section.blocks.map(block => ({id:block.id,sectionId:section.id,sectionTitle:section.title,block,stepNumber:block.type === 'step' ? ++stepNumber : null})));
}
export function documentReaderNeighbor(items: readonly DocumentReaderItem[], id: string | null, direction: -1 | 1): DocumentReaderItem | null {
    const index=items.findIndex(item=>item.id===id);
    return index < 0 ? null : items[index+direction] ?? null;
}
export function documentReaderStepProgress(items: readonly DocumentReaderItem[], id: string | null) {
    const index=items.findIndex(item=>item.id===id);
    return {current:index < 0 ? 0 : items.slice(0,index+1).reduce((value,item)=>item.stepNumber ?? value,0),total:items.filter(item=>item.stepNumber!==null).length};
}
export function documentReaderItemName(item: DocumentReaderItem): string {
    const block=item.block;
    return block.type === 'step' ? `Step ${item.stepNumber}: ${block.title}` : block.type === 'header' ? block.title : block.type === 'gif' ? 'GIF' : block.type === 'divider' ? 'Divider' : block.type === 'tip' ? 'Tip' : block.type === 'alert' ? 'Alert' : 'Text';
}
