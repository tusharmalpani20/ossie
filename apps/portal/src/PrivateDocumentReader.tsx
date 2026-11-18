import { useRef } from 'react';
import type { AppearanceChoice, DocumentDraft, DocumentPublication } from '@ossie/shared';
import { Button } from '@ossie/ui/components/button';
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '@ossie/ui/components/dialog';
import { DocumentReader } from './DocumentReader';
import type { DocumentReaderMediaProps } from './DocumentReaderMedia';
import { Brand } from './Entry';
import { PublicationAppearanceScope, usePublicationAppearanceScope } from './PublicationAppearanceScope';
import { usePublicationAppearance, type PublicationAppearanceState } from './usePublicationAppearance';
import { DocumentReaderLoadingPlaceholder } from './ReadingLoadingPlaceholder';
import { useDocumentReaderReadyFocus } from './useDocumentReaderReadyFocus';

type Props = DocumentReaderMediaProps & {
  contentId: string; projectId: string; draft: DocumentDraft;
  context: 'draft-preview' | 'publication' | 'history'; publication?: DocumentPublication;
  initialNodeId?: string;
  sourceRevision?: number;
  internalAppearance?: AppearanceChoice | null;
  publicationAppearance: boolean; error: string;
  onClose(): void; onAccessLost(): void; onReview?: () => void;
  returnLabel?: string;
  finalFocus(): HTMLElement | null | false;
};

export function PrivateDocumentReader(props: Props) {
  const appearance = usePublicationAppearance({ contentId: props.contentId, projectId: props.projectId,
    kind: 'document', active: props.publicationAppearance, canRead: true, onAccessLost: props.onAccessLost });
  return <PublicationAppearanceScope choice={appearance.choice ?? props.internalAppearance ?? null}>
    <ReaderDialog {...props} appearance={appearance} />
  </PublicationAppearanceScope>;
}

function ReaderDialog(props: Props & { appearance: PublicationAppearanceState }) {
  const popup = useRef<HTMLDivElement>(null), status = useRef<HTMLParagraphElement>(null);
  const scope = usePublicationAppearanceScope();
  const ready = !props.publicationAppearance || props.appearance.choice !== null;
  const focus = useDocumentReaderReadyFocus({
    scope: `${props.projectId}:${props.contentId}:${props.context}:${props.publication?.id ?? 'draft'}`,
    enabled: props.publicationAppearance, ready, denied: props.appearance.phase === 'denied', popup, status,
    initialNodeId: props.initialNodeId,
  });
  return <Dialog open onOpenChange={open => { if (!open) props.onClose(); }}>
    <DialogContent {...scope} ref={popup} className="document-reader-frame" showCloseButton={false}
      initialFocus={focus.initialFocus} finalFocus={props.finalFocus}>
      <DialogTitle className="sr-only">{props.context === 'draft-preview' ? 'Private Draft preview' : props.context === 'history' ? 'Historical Draft' : 'Private published copy'}</DialogTitle>
      <DialogDescription className="sr-only">Read the complete Document and use Contents to jump to a section or block. Return without changing the Document.</DialogDescription>
      <div className="document-reader-frame-header"><Brand />{!ready && <Button data-reader-pending-back variant="neutral" onClick={props.onClose}>{props.returnLabel ?? 'Back to editor'}</Button>}</div>
      {props.error && <p className="form-error" role="alert">{props.error}</p>}
      {!ready ? <div className="document-reader" aria-busy={props.appearance.phase === 'loading'}>
        <p ref={status} data-reader-pending-focus tabIndex={-1}
          className={props.appearance.phase === 'failed' ? 'form-error' : undefined}
          role={props.appearance.phase === 'failed' ? 'alert' : 'status'}>
          {props.appearance.phase === 'failed' ? props.appearance.error
            : props.appearance.phase === 'denied' ? 'This Document is unavailable.' : 'Loading current publication appearance…'}
        </p>
        {props.appearance.phase === 'failed' && <Button variant="neutral"
          onClick={event => focus.retry(props.appearance.retry, event.currentTarget)}>Retry publication appearance</Button>}
        {props.appearance.phase === 'loading' && <DocumentReaderLoadingPlaceholder />}
      </div> : <>
        {props.publicationAppearance && props.appearance.fontPhase === 'loading' && <p role="status">Loading publication fonts…</p>}
        {props.publicationAppearance && props.appearance.fontPhase === 'failed' && <div role="alert">
          <p>{props.appearance.fontError}</p><Button variant="neutral" onClick={() => void props.appearance.retryFonts()}>Retry publication fonts</Button>
        </div>}
      </>}
      {/* Keep reading position across current-appearance refreshes. Portal dialogs
          also suspend because a hidden DOM ancestor cannot hide their content. */}
      <div hidden={!ready}><DocumentReader draft={props.draft} context={props.context} publication={props.publication} sourceRevision={props.sourceRevision} returnLabel={props.returnLabel}
        mediaUrl={props.mediaUrl} onMediaFailure={props.onMediaFailure} onReview={props.onReview} onBack={props.onClose} presentationAvailable={ready} /></div>
    </DialogContent>
  </Dialog>;
}
