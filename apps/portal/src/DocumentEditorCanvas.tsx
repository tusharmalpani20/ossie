import { useEffect, useMemo, useState, type ReactNode } from 'react';
import type { DocumentBlock, DocumentBlockPlacement, DocumentDraft } from '@ossie/shared';
import { DraftCoverImage } from './DraftCoverImage';
import { DocumentBodyRenderer } from './DocumentBodyRenderer';
import { DocumentCallout } from './DocumentCallout';
import { DocumentDivider } from './DocumentDivider';
import { DocumentGif } from './DocumentGif';
import { DocumentReaderScreenshot, type DocumentReaderMediaProps } from './DocumentReaderMedia';
import { documentReaderItems, documentReaderItemName, type DocumentReaderItem } from './document-reader-navigation';
import { safeBodyLink } from './document-body-schema';
import { DocumentInsertionIcon } from './DocumentInsertionMenu';
import { Tooltip, TooltipTrigger, TooltipContent } from '@ossie/ui/components/tooltip';
import './document-editor-canvas.css';

export type DocumentEditorCanvasProps = {
  draft: DocumentDraft;
  selectedId: string;
  projectId: string;
  /** The sole native editor/screenshot owner, mounted at its selected block. */
  activeContent: ReactNode;
  headerFields?: ReactNode;
  activeTitle?: ReactNode;
  renderTitle?: (item: DocumentReaderItem) => ReactNode;
  renderSectionTitle?: (section: DocumentDraft['sections'][number]) => ReactNode;
  renderSectionActions?: (section: DocumentDraft['sections'][number]) => ReactNode;
  renderActions?: (item: DocumentReaderItem) => ReactNode;
  renderHandle?: (item: DocumentReaderItem) => ReactNode;
  dropTarget?: DocumentBlockPlacement | null;
  emptyContent: ReactNode;
  onSelect: (id: string) => void;
  renderInsertion: (anchor: DocumentBlockPlacement, first?: boolean) => ReactNode;
  onMediaFailure: (reason: unknown) => Promise<boolean>;
  resetKey: string;
  unavailable?: boolean;
};

function blockHeading(item: DocumentReaderItem, language: string) {
  const block = item.block;
  if (block.type === 'step') return <span lang={language}>{block.title || 'Untitled Step'}</span>;
  if (block.type === 'header') return <span lang={language}>{block.title}</span>;
  return block.type === 'gif' ? 'GIF' : block.type === 'divider' ? 'Divider' :
    block.type === 'tip' ? 'Tip' : block.type === 'alert' ? 'Alert' : 'Text';
}

/** Selection retires zoom without resetting a healthy bitmap or its Retry state. */
function CanvasScreenshot({ step, selectedId, unavailable, ...media }: DocumentReaderMediaProps & {
  step: Extract<DocumentBlock, { type: 'step' }>;
  selectedId: string;
  unavailable: boolean;
}) {
  const [zoomSelection, setZoomSelection] = useState<string | null>(null);
  useEffect(() => { setZoomSelection(null); }, [selectedId, unavailable]);
  return <DocumentReaderScreenshot step={step} {...media}
    presentationAvailable={!unavailable && zoomSelection === selectedId}
    onZoomOpenChange={(_id, open) => setZoomSelection(open ? selectedId : null)} />;
}

/** The ordered canvas displays saved content without mounting additional native editors. */
export function DocumentEditorCanvas({
  draft, selectedId, projectId, activeContent, emptyContent, onSelect,
  renderInsertion, onMediaFailure, resetKey, unavailable = false, headerFields, activeTitle, renderTitle, renderSectionActions, renderSectionTitle, renderActions, renderHandle, dropTarget,
}: DocumentEditorCanvasProps) {
  const items = useMemo(() => documentReaderItems(draft), [draft]);
  const itemById = useMemo(() => new Map(items.map(item => [item.id, item])), [items]);
  const globalEmpty = items.length === 0;
  // Root's first-action proposal targets the selected empty Section, falling
  // back to the first. Keep its visible placement and the omitted gap aligned.
  const emptySectionId = globalEmpty ? draft.sections.find(section => section.id === selectedId)?.id ?? draft.sections[0]?.id : null;
  const mediaUrl = (assetId: string, variant: 'original' | 'thumbnail') =>
    `/api/projects/${encodeURIComponent(projectId)}/media/${encodeURIComponent(assetId)}/${variant}`;
  // Selection changes retire every local GIF playback, including unselected cards.
  const mediaReset = `${resetKey}:${selectedId}:${unavailable}`;
  const failedGif = () => {
    void onMediaFailure(new Error('The protected GIF could not be loaded.')).catch(() => {});
  };
  function readOnly(block: DocumentBlock) {
    if (block.type === 'step') return <>
      <DocumentBodyRenderer body={block.body} lang={draft.locale} />
      {block.assetId ? <CanvasScreenshot key={`${projectId}:${resetKey}:${block.id}:${block.assetId}`}
        step={block} contentLanguage={draft.locale} mediaUrl={mediaUrl}
        onMediaFailure={onMediaFailure} selectedId={selectedId} unavailable={unavailable} /> : null}
      {block.sourceUrl && safeBodyLink(block.sourceUrl) && <p className="document-editor-canvas-source">
        <a href={block.sourceUrl} target="_blank" rel="noopener noreferrer nofollow">Open captured source: <span lang={draft.locale}>{block.sourceUrl}</span></a>
      </p>}
    </>;
    if (block.type === 'header') return null;
    if (block.type === 'divider') return <DocumentDivider />;
    if (block.type === 'gif') return <DocumentGif projectId={projectId} gif={block}
      resetKey={mediaReset} previewOnly={unavailable} onImageFailure={failedGif} />;
    return <DocumentCallout type={block.type === 'text' ? undefined : block.type} showLabel={false}>
      <DocumentBodyRenderer body={block.body} lang={draft.locale} />
    </DocumentCallout>;
  }
  function gap(anchor: DocumentBlockPlacement, first = false) {
    const targeted = dropTarget?.sectionId === anchor.sectionId && dropTarget?.previousBlockId === anchor.previousBlockId;
    return <div className={`document-editor-canvas-gap${targeted ? " document-editor-canvas-drop" : ""}`} data-canvas-gap-section={anchor.sectionId}
      data-canvas-gap-after={anchor.previousBlockId ?? ''}>
      {renderInsertion(anchor, first)}
      {targeted && <span className="sr-only">Proposed drop position</span>}
    </div>;
  }
  return <div className={`document-editor-canvas${globalEmpty && draft.sections.length === 1 ? " document-editor-canvas-blank" : ""}`} data-canvas-root="" role="region" aria-label="Document canvas">
    <header className="document-editor-canvas-header">
      <div className="document-editor-canvas-title">
        {draft.icon && <span className="document-editor-canvas-icon" aria-hidden="true">{draft.icon}</span>}
        {headerFields ?? <h2 lang={draft.locale}>{draft.title}</h2>}
      </div>
      {!headerFields && draft.summary && <p className="document-editor-canvas-summary" lang={draft.locale}>{draft.summary}</p>}
      <DraftCoverImage key={resetKey} cover={draft.cover ?? null} contentLanguage={draft.locale}
        mediaUrl={mediaUrl} onMediaFailure={onMediaFailure} />
    </header>
    {draft.sections.map((section, index) => <section key={section.id}
      className="document-editor-canvas-section" data-canvas-section={section.id}>
      {<div className="document-editor-section-topline"><h3 className="document-editor-canvas-section-heading">
        <span className="document-editor-section-label">Section {index + 1}</span>
        {renderSectionTitle?.(section) ?? <span lang={draft.locale}>{section.title}</span>}
      </h3>{renderSectionActions?.(section)}</div>}
      {globalEmpty && section.id === emptySectionId ? <div className="document-editor-canvas-empty">{emptyContent}</div> :
        gap({ sectionId: section.id, previousBlockId: null, nextBlockId: section.blocks[0]?.id ?? null }, !section.blocks.length)}
      {section.blocks.map((block, index) => {
        const item = itemById.get(block.id)!;
        const selected = selectedId === block.id;
        const quiet = block.type === 'text' || block.type === 'tip' || block.type === 'alert';
        return <div key={block.id} className="document-editor-canvas-unit">
          <article className={`document-editor-canvas-block${quiet ? ' document-editor-canvas-block-quiet' : ''}${selected ? ' document-editor-canvas-block-selected' : ''}`}
            data-document-block-id={block.id} data-canvas-selected={selected ? 'true' : 'false'}>
            <div className="document-editor-block-topline">
              {renderHandle?.(item)}
              {quiet ? <Tooltip><TooltipTrigger delay={250} render={<span tabIndex={0} role="img" aria-label={block.type === 'text' ? 'Text' : block.type === 'tip' ? 'Tip' : 'Alert'} className={`document-editor-type-badge document-editor-canvas-step-number document-editor-badge-${block.type}`} />}>
                <DocumentInsertionIcon kind={block.type} />
              </TooltipTrigger><TooltipContent>{block.type === 'text' ? 'Text' : block.type === 'tip' ? 'Tip' : 'Alert'}</TooltipContent></Tooltip> : <span className={`document-editor-canvas-step-number document-editor-badge-${block.type}`} aria-label={block.type === 'step' ? `Step ${item.stepNumber}` : block.type}>
                {block.type === 'step' ? item.stepNumber : <DocumentInsertionIcon kind={block.type} />}
              </span>}
              <div className="document-editor-canvas-block-heading" id={selected ? "draft-selected-heading" : undefined} tabIndex={selected ? -1 : undefined} role="heading" aria-level={3} aria-label={documentReaderItemName(item)}>
                {quiet ? <span className="sr-only">{blockHeading(item, draft.locale)}</span> : renderTitle?.(item) ?? (selected && activeTitle ? activeTitle : blockHeading(item, draft.locale))}
              </div>
              {renderActions?.(item)}
            </div>
            {selected ? activeContent : <div className="document-editor-block-reading" role={['step','text','tip','alert'].includes(block.type) ? 'group' : undefined}
              tabIndex={['step','text','tip','alert'].includes(block.type) && !unavailable ? 0 : undefined}
              aria-label={['step','text','tip','alert'].includes(block.type) ? `Edit body of ${documentReaderItemName(item)}` : undefined}
              onKeyDown={event => { if (event.target === event.currentTarget && (event.key === 'Enter' || event.key === ' ')) { event.preventDefault(); if (!unavailable) onSelect(block.id); } }}
              onClick={event => {
              if (!unavailable && !(event.target as HTMLElement).closest('a,button,input,textarea')) onSelect(block.id);
            }}>{readOnly(block)}</div>}
          </article>
          {gap({ sectionId: section.id, previousBlockId: block.id, nextBlockId: section.blocks[index + 1]?.id ?? null })}
        </div>;
      })}
    </section>)}
    {!draft.sections.length && <div className="document-editor-canvas-empty">{emptyContent}</div>}
  </div>;
}
