import { useCallback, useId, useRef, useState } from 'react';
import type { DocumentDraft, DocumentPublication } from '@ossie/shared';
import { IconButton } from '@ossie/ui/components/icon-button';
import { BackActionIcon, PublishActionIcon } from '@ossie/ui/components/ossie-action-icons';
import type { DocumentReaderMediaProps } from './DocumentReaderMedia';
import { DocumentReadingCards, SavedDocumentContents } from './SavedDocumentReading';
import { useDocumentReadingExposure } from './useDocumentReadingExposure';
import './document-reader.css';
import './document-draft-preview.css';

export type DocumentReaderProps = DocumentReaderMediaProps & {
  draft: DocumentDraft;
  context: 'draft-preview' | 'publication' | 'public-link' | 'history';
  publication?: Pick<DocumentPublication, 'publishedAt' | 'publishedBy'>;
  sourceRevision?: number;
  onBack?: () => void;
  returnLabel?: string;
  onReview?: () => void;
  chrome?: 'current' | 'light' | 'dark';
  onStepReached?: (stepId: string) => void;
  presentationAvailable?: boolean;
};

/** All snapshots share one scrolling card presentation; transport and authority remain with callers. */
export function DocumentReader({ draft, context, publication, sourceRevision, mediaUrl, onMediaFailure, onBack, onReview,
  returnLabel = 'Back to editor', chrome = 'current', onStepReached, presentationAvailable = true }: DocumentReaderProps) {
  const contentId = useId();
  const root = useRef<HTMLElement>(null);
  const [contentsOpen, setContentsOpen] = useState(false);
  const [zoomedItem, setZoomedItem] = useState<string | null>(null);
  const zoomChanged = useCallback((id: string, open: boolean) => setZoomedItem(previous => open ? id : previous === id ? null : previous), []);
  useDocumentReadingExposure(root, presentationAvailable && !contentsOpen && zoomedItem === null, onStepReached);
  return <section ref={root} className="document-reader document-draft-preview" lang="en"
    aria-label={context === 'public-link' ? 'Shared Document' : context === 'publication' ? 'Private Document Publication' : context === 'history' ? 'Historical Document' : 'Private Document Draft preview'}>
    <header className="document-draft-preview-heading">
      <div>
        <h1 tabIndex={-1} lang={draft.locale}>{draft.icon && <span className="document-reader-icon" aria-hidden="true">{draft.icon}</span>}{draft.title}</h1>
        {draft.summary && <p className="document-draft-preview-summary" lang={draft.locale}>{draft.summary}</p>}
        {context === 'draft-preview' && <p className="document-draft-preview-note">Private preview · Existing links stay unchanged.</p>}
        {context === 'history' && <p className="document-draft-preview-note">Historical Draft · Read-only</p>}
        {context === 'publication' && <p className="document-draft-preview-note">Published copy{publication && <> · {new Date(publication.publishedAt).toLocaleString()} · {publication.publishedBy.name}</>}</p>}
        {sourceRevision !== undefined && <p className="document-draft-preview-note">Saved revision {sourceRevision}</p>}
      </div>
      <div className="document-draft-preview-actions viewer-chrome" data-embed-chrome={chrome}>
        {onBack && <IconButton data-reader-back label={returnLabel} variant="neutral" onClick={onBack}><BackActionIcon /></IconButton>}
        <SavedDocumentContents draft={draft} contentId={contentId} presentationAvailable={presentationAvailable} onOpenChange={setContentsOpen} />
        {onReview && <IconButton label="Review and publish" onClick={onReview}><PublishActionIcon /></IconButton>}
      </div>
    </header>
    <DocumentReadingCards draft={draft} contentId={contentId} generation={0} mediaUrl={mediaUrl} onMediaFailure={onMediaFailure}
      onZoomOpenChange={zoomChanged} presentationAvailable={presentationAvailable} />
  </section>;
}
