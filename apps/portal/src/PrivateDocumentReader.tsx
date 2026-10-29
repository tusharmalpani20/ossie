import { useRef } from 'react';
import type { DocumentDraft, DocumentPublication } from '@ossie/shared';
import { Button } from '@ossie/ui/components/button';
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '@ossie/ui/components/dialog';
import { DocumentReader } from './DocumentReader';
import type { DocumentReaderMediaProps } from './DocumentReaderMedia';
import { Brand } from './Entry';
import { PublicationAppearanceScope, usePublicationAppearanceScope } from './PublicationAppearanceScope';
import { usePublicationAppearance, type PublicationAppearanceState } from './usePublicationAppearance';
import { DocumentReaderLoadingPlaceholder } from './ReadingLoadingPlaceholder';

type Props = DocumentReaderMediaProps & {
  contentId: string; projectId: string; draft: DocumentDraft;
  context: 'draft-preview' | 'publication'; publication?: DocumentPublication;
  publicationAppearance: boolean; error: string;
  onClose(): void; onAccessLost(): void; onReview?: () => void;
  finalFocus(): HTMLElement | null | false;
};

export function PrivateDocumentReader(props: Props) {
  const appearance = usePublicationAppearance({ contentId: props.contentId, projectId: props.projectId,
    kind: 'document', active: props.publicationAppearance, canRead: true, onAccessLost: props.onAccessLost });
  return <PublicationAppearanceScope choice={appearance.choice}>
    <ReaderDialog {...props} appearance={appearance} />
  </PublicationAppearanceScope>;
}

function ReaderDialog(props: Props & { appearance: PublicationAppearanceState }) {
  const popup = useRef<HTMLDivElement>(null);
  const scope = usePublicationAppearanceScope();
  const ready = !props.publicationAppearance || props.appearance.choice !== null;
  return <Dialog open onOpenChange={open => { if (!open) props.onClose(); }}>
    <DialogContent {...scope} ref={popup} className="document-reader-frame" showCloseButton={false}
      initialFocus={() => popup.current?.querySelector<HTMLElement>('.document-reader-header h2') ?? null} finalFocus={props.finalFocus}>
      <DialogTitle className="sr-only">{props.context === 'draft-preview' ? 'Private Draft preview' : 'Private published copy'}</DialogTitle>
      <DialogDescription className="sr-only">Read with Scroll, Slides, Contents and screenshot zoom. Return to the editor without changing the Document.</DialogDescription>
      <div className="document-reader-frame-header"><Brand /><Button variant="neutral" onClick={props.onClose}>Back to editor</Button></div>
      {props.error && <p className="form-error" role="alert">{props.error}</p>}
      {!ready ? <div className="document-reader" aria-busy={props.appearance.phase === 'loading'}>
        {props.appearance.phase === 'failed' ? <><p className="form-error" role="alert">{props.appearance.error}</p>
          <Button variant="neutral" onClick={props.appearance.retry}>Retry publication appearance</Button></>
          : props.appearance.phase === 'denied' ? <p role="status">This Document is unavailable.</p>
          : <p role="status">Loading current publication appearance…</p>}
        {props.appearance.phase === 'loading' && <DocumentReaderLoadingPlaceholder />}
      </div> : <>
        {props.publicationAppearance && props.appearance.fontPhase === 'loading' && <p role="status">Loading publication fonts…</p>}
        {props.publicationAppearance && props.appearance.fontPhase === 'failed' && <div role="alert">
          <p>{props.appearance.fontError}</p><Button variant="neutral" onClick={() => void props.appearance.retryFonts()}>Retry publication fonts</Button>
        </div>}
      </>}
      {/* Keep position/mode across current-appearance refreshes. Portal dialogs
          also suspend because a hidden DOM ancestor cannot hide their content. */}
      <div hidden={!ready}><DocumentReader draft={props.draft} context={props.context} publication={props.publication}
        mediaUrl={props.mediaUrl} onMediaFailure={props.onMediaFailure} onReview={props.onReview} presentationAvailable={ready} /></div>
    </DialogContent>
  </Dialog>;
}
