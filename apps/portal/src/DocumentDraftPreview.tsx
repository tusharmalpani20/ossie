import { useId } from 'react';
import { IconButton } from '@ossie/ui/components/icon-button';
import { BackActionIcon, PublishActionIcon } from '@ossie/ui/components/ossie-action-icons';
import type { DocumentReaderProps } from './DocumentReader';
import { DocumentReadingCards, SavedDocumentContents } from './SavedDocumentReading';
import './document-draft-preview.css';

/** A private preview reads the whole Draft; public playback keeps its own controls. */
export function DocumentDraftPreview({ draft, mediaUrl, onMediaFailure, onBack, onReview, returnLabel = "Back to editor" }: DocumentReaderProps) {
  const contentId = useId();
  return <section className="document-draft-preview" aria-label="Private Document Draft preview" lang={draft.locale}>
    <header className="document-draft-preview-heading">
      <div>
        <h1>{draft.icon && <span aria-hidden="true">{draft.icon} </span>}{draft.title}</h1>
        {draft.summary && <p className="document-draft-preview-summary">{draft.summary}</p>}
        <p className="document-draft-preview-note">Private preview · Existing links stay unchanged.</p>
      </div>
      <div className="document-draft-preview-actions">
        {onBack && <IconButton label={returnLabel} variant="neutral" onClick={onBack}><BackActionIcon /></IconButton>}
        <SavedDocumentContents draft={draft} contentId={contentId} />
        {onReview && <IconButton label="Review and publish" onClick={onReview}><PublishActionIcon /></IconButton>}
      </div>
    </header>
    <DocumentReadingCards draft={draft} contentId={contentId} generation={0} mediaUrl={mediaUrl} onMediaFailure={onMediaFailure} />
  </section>;
}
