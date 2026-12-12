import { revealDocumentNode, visibleDocumentNode } from './document-position';
import { useRef, useState, type KeyboardEvent } from 'react';
import type { DocumentDraft } from '@ossie/shared';
import { Button } from '@ossie/ui/components/button';
import { DocumentContents } from './DocumentContents';
import { DocumentInsertionIcon } from './DocumentInsertionMenu';
import { DraftCoverImage } from './DraftCoverImage';
import { DocumentBodyRenderer } from './DocumentBodyRenderer';
import { DocumentCallout } from './DocumentCallout';
import { DocumentDivider } from './DocumentDivider';
import { DocumentReaderGif, DocumentReaderScreenshot, type DocumentReaderMediaProps } from './DocumentReaderMedia';
import { documentContentsBlockLabel } from './document-contents-summary';
import { documentReaderItems } from './document-reader-navigation';
import './saved-document-reading.css';

const blockId = (contentId: string, id: string) => `saved-document-${contentId}-block-${id}`;
const sectionId = (contentId: string, id: string) => `saved-document-${contentId}-section-${id}`;

function handleReadingStart(event: KeyboardEvent<HTMLDivElement>) {
  const target = event.target;
  if (event.defaultPrevented || event.key !== 'Home' || !event.ctrlKey ||
    event.altKey || event.metaKey || event.shiftKey || event.nativeEvent.isComposing ||
    !(target instanceof HTMLElement) || !target.matches('[data-reader-node]')) return;

  // Chromium can drop the first native Ctrl+Home on a programmatically focused
  // reading target. Scroll its existing page or preview viewport without moving focus.
  const doc = target.ownerDocument;
  let scroller: Element | null = target.parentElement;
  while (scroller && scroller !== doc.scrollingElement) {
    if (scroller.scrollHeight > scroller.clientHeight &&
      /^(auto|scroll|overlay)$/.test(getComputedStyle(scroller).overflowY)) break;
    scroller = scroller.parentElement;
  }
  scroller ??= doc.scrollingElement;
  if (!scroller?.scrollTop) return;
  event.preventDefault();
  scroller.scrollTo({ top: 0, behavior: 'instant' });
}

/** Same on-demand Contents control as the editor; selection hands focus to the page. */
export function SavedDocumentContents({ draft, contentId, presentationAvailable = true, onOpenChange }: {
  draft: DocumentDraft; contentId: string; presentationAvailable?: boolean; onOpenChange?: (open: boolean) => void;
}) {
  const [open, setOpen] = useState(false);
  const [current, setCurrent] = useState<string>();
  const destination = useRef<HTMLElement | null>(null);
  const opener = useRef<HTMLElement | null>(null);
  const items = documentReaderItems(draft);
  function jump(id: string) {
    destination.current = document.getElementById(id);
    if (destination.current) revealDocumentNode(destination.current);
    changeOpen(false);
  }
  function changeOpen(value: boolean) {
    if (value) {
      destination.current = null;
      opener.current = document.activeElement as HTMLElement | null;
      setCurrent(visibleDocumentNode(opener.current?.closest('.document-reader, .content-draft-document') ?? null));
    }
    setOpen(value);
    onOpenChange?.(value);
  }
  return <DocumentContents open={open && presentationAvailable} onOpenChange={changeOpen} disabled={!presentationAvailable}
    finalFocus={() => destination.current ?? opener.current ?? undefined}>
    <nav aria-label="Document sections" className="saved-document-contents">{draft.sections.map(section => <div key={section.id}>
      <Button variant="ghost" data-contents-section aria-current={current === section.id || undefined} className="content-outline-item saved-document-section-link"
        onClick={() => jump(sectionId(contentId, section.id))}>
        <span className="document-contents-mark" aria-hidden="true"><DocumentInsertionIcon kind="section" /></span>
        <span className="document-contents-label" lang={draft.locale}>{section.title || 'Untitled Section'}</span>
      </Button>
      {items.filter(item => item.sectionId === section.id).map(({ block, stepNumber }, index) => <Button key={block.id} variant="ghost" data-contents-child aria-current={current === block.id || undefined}
        className="content-outline-item saved-document-section-link" onClick={() => jump(blockId(contentId, block.id))}>
        {block.type !== 'text' && <span className={`document-contents-mark${stepNumber ? ' document-contents-number' : ''}`} aria-hidden="true">
          {stepNumber ?? <DocumentInsertionIcon kind={block.type} />}
        </span>}
        <span className="document-contents-label" lang={draft.locale}>{documentContentsBlockLabel(block, index + 1)}</span>
      </Button>)}
    </div>)}</nav>
  </DocumentContents>;
}

/** The saved Draft is read in normal page flow, without a second scroll owner or editor runtime. */
export function SavedDocumentReading({ draft, contentId, projectId, generation, onMediaFailure }: {
  draft: DocumentDraft; contentId: string; projectId: string; generation: number;
  onMediaFailure: DocumentReaderMediaProps['onMediaFailure'];
}) {
  const mediaUrl: DocumentReaderMediaProps['mediaUrl'] = (assetId, variant) =>
    `/api/projects/${encodeURIComponent(projectId)}/media/${encodeURIComponent(assetId)}/${variant}`;
  return <DocumentReadingCards draft={draft} contentId={contentId} generation={generation} mediaUrl={mediaUrl} onMediaFailure={onMediaFailure} />;
}

/** Shared card presentation; callers keep their own authorized media endpoint. */
export function DocumentReadingCards({ draft, contentId, generation, mediaUrl, onMediaFailure }: DocumentReaderMediaProps & {
  draft: DocumentDraft; contentId: string; generation: number;
}) {
  const items = documentReaderItems(draft);
  return <div className="saved-document-reading" lang={draft.locale} onKeyDown={handleReadingStart}
    onFocusCapture={event => {
      // Clicking Edit or Back moves focus to the toolbar before its click handler.
      const target = event.target.closest<HTMLElement>('[data-reader-node]');
      if (target) event.currentTarget.dataset.readerCurrent = target.dataset.readerNode;
    }}>
    <DraftCoverImage cover={draft.cover} contentLanguage={draft.locale} mediaUrl={mediaUrl} onMediaFailure={onMediaFailure} />
    {draft.sections.map(section => <section key={section.id} className="saved-document-section" aria-labelledby={sectionId(contentId, section.id)}>
      <h2 id={sectionId(contentId, section.id)} data-reader-node={section.id} tabIndex={-1} className="saved-document-section-heading">{section.title || 'Untitled Section'}</h2>
      {items.filter(item => item.sectionId === section.id).map(({ block, stepNumber }) => <article key={block.id} id={blockId(contentId, block.id)} tabIndex={-1} data-reader-node={block.id} data-reader-step={block.type === 'step' ? block.id : undefined} className={`saved-document-block saved-document-block-${block.type}`}>
        {(block.type === 'tip' || block.type === 'alert') && <span role="img" aria-label={block.type === 'tip' ? 'Tip' : 'Alert'} className={`saved-document-block-icon saved-document-block-icon-${block.type}`}><DocumentInsertionIcon kind={block.type} /></span>}
        {block.type === 'header' && <h3>{block.title}</h3>}
        {block.type === 'divider' && <DocumentDivider />}
        {block.type === 'step' && <>
          <h3 className="saved-document-step-heading"><span aria-hidden="true">{stepNumber}</span><span className="sr-only" lang="en">Step {stepNumber}: </span>{block.title}</h3>
          <DocumentBodyRenderer body={block.body} lang={draft.locale} />
          {block.assetId && <DocumentReaderScreenshot key={`${generation}:${block.id}:${block.assetId}`} step={block} contentLanguage={draft.locale} mediaUrl={mediaUrl} onMediaFailure={onMediaFailure} />}
        </>}
        {(block.type === 'text' || block.type === 'tip' || block.type === 'alert') && <DocumentCallout type={block.type === 'text' ? undefined : block.type} showLabel={false}>
          <DocumentBodyRenderer body={block.body} lang={draft.locale} />
        </DocumentCallout>}
        {block.type === 'gif' && <DocumentReaderGif key={`${generation}:${block.id}:${block.assetId}`} gif={block} contentLanguage={draft.locale} mediaUrl={mediaUrl} onMediaFailure={onMediaFailure} />}
      </article>)}
    </section>)}
  </div>;
}
