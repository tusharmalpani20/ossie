import { useEffect, useId, useRef, useState, type ComponentProps } from 'react';
import type { ContentDuplicateKind, ContentDuplicateReview } from '@ossie/shared';
import { Button } from '@ossie/ui/components/button';
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '@ossie/ui/components/dialog';
import { EmptyStateIllustration } from '@ossie/ui/components/empty-state-illustration';
import { Field, fieldDescription } from '@ossie/ui/components/field';
import { Input } from '@ossie/ui/components/input';
import type { ContentDuplicateView } from './content-duplication-controller';
import './content-duplication.css';

type Props = {
  view: ContentDuplicateView;
  kind: ContentDuplicateKind;
  projectName: string;
  online: boolean;
  finalFocus?: ComponentProps<typeof DialogContent>['finalFocus'];
  onTitle: (value: string) => void;
  onReview: () => void;
  onConfirm: () => void;
  onCheck: () => void;
  onClose: () => void;
  onOpenCopy: () => void;
};

function amount(value: number, singular: string, plural = `${singular}s`) {
  return `${value} ${value === 1 ? singular : plural}`;
}

function SourceReview({ review, label }: { review: ContentDuplicateReview; label: string }) {
  const empty = review.kind === 'document' ? review.counts.blocks === 0 : review.counts.screens === 0;
  return <section className="content-duplicate-source" aria-label={label}>
    <h3>{label}</h3>
    <p className="content-duplicate-literal"><strong>{review.sourceTitle}</strong></p>
    <p className="content-duplicate-meta">Generation {review.generation} · Revision {review.revision}</p>
    <p><strong>{review.kind === 'document'
      ? `${amount(review.counts.sections, 'Section')} · ${amount(review.counts.blocks, 'block')} · ${amount(review.counts.steps, 'Step')}`
      : `${amount(review.counts.chapters, 'Chapter')} · ${amount(review.counts.screens, 'Screen')} · ${amount(review.counts.guides, 'Guide')}${review.counts.ctas ? ` · ${amount(review.counts.ctas, 'CTA')}` : ''}${review.counts.highlights ? ` · ${amount(review.counts.highlights, 'Highlight')}` : ''}`}</strong></p>
    <p className="content-duplicate-meta">{review.mediaCount > 0
      ? `${amount(review.mediaCount, 'protected Project original')} reused.`
      : 'No protected Project originals are referenced.'}</p>
    {empty && <div className="content-duplicate-empty">
      <EmptyStateIllustration kind={review.kind === 'document' ? 'documents' : 'demos'} />
      <p>{review.kind === 'document' ? 'Empty Sections are copied. You can add blocks to the new Draft.'
        : 'Empty Chapters are copied. You can add Screens to the new Draft.'}</p>
    </div>}
  </section>;
}

/** Rendering only: the scoped controller owns authority, operation identity and recovery. */
export function ContentDuplicateDialog(props: Props) {
  const { view, kind, projectName, online, finalFocus } = props;
  const titleId = useId(), formId = useId(), heading = useRef<HTMLHeadingElement>(null), input = useRef<HTMLInputElement>(null);
  const current = useRef(props);
  current.current = props;
  const [blurError, setBlurError] = useState('');
  const locked = ['pending', 'unknown', 'checking'].includes(view.phase);
  const confirmed = view.phase === 'confirmed' && !!view.operation;
  const name = kind === 'document' ? 'Document' : 'Demo';
  const titleError = view.titleError || blurError;
  const help = '1–255 characters. This changes only the new Draft.';
  const canConfirm = online && !view.accessDenied && view.phase === 'review' && view.verified && !!view.review;
  const canReview = online && !view.accessDenied && !locked && !confirmed && view.phase !== 'loading';

  useEffect(() => {
    if (locked || view.phase === 'stale' || confirmed || view.accessDenied) heading.current?.focus();
  }, [locked, view.phase, confirmed, view.accessDenied]);
  useEffect(() => { if (view.titleError) input.current?.focus(); }, [view.titleError]);

  function close() {
    const active = current.current;
    if (!['pending', 'unknown', 'checking'].includes(active.view.phase)) active.onClose();
  }
  function confirm() {
    const active = current.current;
    if (!active.online || active.view.accessDenied || active.view.phase !== 'review' || !active.view.verified || !active.view.review) return;
    setBlurError('');
    active.onConfirm();
  }
  function titleValidation(value: string) {
    return !value.trim() || value.trim().length > 255 || value.includes('\0') ? 'Enter a title of 1–255 characters.' : '';
  }
  function review() {
    const active = current.current;
    if (active.online && !active.view.accessDenied && !['loading', 'pending', 'unknown', 'checking', 'confirmed'].includes(active.view.phase)) active.onReview();
  }
  function check() {
    const active = current.current;
    if (active.online && !active.view.accessDenied && active.view.phase === 'unknown') active.onCheck();
  }

  const dialogTitle = view.accessDenied ? 'Duplication unavailable'
    : confirmed ? `${name} copy created`
    : view.phase === 'pending' ? `Creating ${name} copy…`
    : view.phase === 'unknown' || view.phase === 'checking' ? 'Copy result not confirmed'
    : `Duplicate ${name}`;
  const description = view.accessDenied ? 'This duplication review is unavailable.'
    : confirmed ? 'A separate private Draft is saved in this Project.'
    : locked ? 'Keep this reviewed operation until its result is confirmed.'
    : `Copy the current saved Draft into a separate private Draft in ${projectName}.`;

  return <Dialog open onOpenChange={open => { if (!open) close(); }}>
    <DialogContent className="content-duplicate-dialog" initialFocus={heading} finalFocus={finalFocus} showCloseButton={!locked}>
      <header className="content-duplicate-header">
        <DialogTitle ref={heading} tabIndex={-1}>{dialogTitle}</DialogTitle>
        <DialogDescription>{description}</DialogDescription>
      </header>
      <form id={formId} className="content-duplicate-form" onSubmit={event => { event.preventDefault(); confirm(); }}>
        <div className="content-duplicate-body" role="region" aria-label="Saved source and new title review" tabIndex={0}>
          {view.accessDenied ? <div className="content-duplicate-empty">
            <EmptyStateIllustration kind="permission" />
            <p>Close this review and return to your available content.</p>
          </div> : <>
            {view.phase === 'loading' && <p role="status">Reviewing the current saved Draft…</p>}
            {view.review && <SourceReview review={view.review} label={view.phase === 'stale' ? 'Previously reviewed source'
              : locked ? 'Frozen saved source' : 'Reviewed saved source'} />}
            {view.phase === 'stale' && view.currentReview && <SourceReview review={view.currentReview} label="Current saved source for fresh review" />}
            {confirmed ? <section className="content-duplicate-copy" aria-label="Saved new copy">
              <h3 className="content-duplicate-literal">{view.operation!.copy.title}</h3>
              <p>New {name} · Private Draft</p>
              <p>Generation {view.operation!.copy.generation} · Revision {view.operation!.copy.revision} · {projectName}</p>
            </section> : view.review && <Field id={titleId} label={`New ${name} title`} help={help} error={titleError}>
              <Input ref={input} id={titleId} name="title" value={view.title} disabled={locked || view.phase === 'loading'}
                aria-invalid={!!titleError} aria-describedby={fieldDescription(titleId, help, titleError)}
                onChange={event => {
                  const active = current.current;
                  if (active.view.accessDenied || ['loading', 'pending', 'unknown', 'checking', 'confirmed'].includes(active.view.phase)) return;
                  setBlurError(''); active.onTitle(event.target.value);
                }} onBlur={() => { if (!locked) setBlurError(titleValidation(current.current.view.title)); }} />
            </Field>}
            {view.phase === 'stale' && <p role="status">The saved source changed. Review the current source before creating a copy. Your proposed title is retained.</p>}
            {view.phase === 'pending' && <p role="status">Creating this reviewed copy. Duplication and dismissal are paused until the result is confirmed.</p>}
            {(view.phase === 'unknown' || view.phase === 'checking') && <p role="status">{view.phase === 'checking' ? 'Checking this exact operation…'
              : 'This copy may already exist. Check this exact operation before creating another copy or leaving.'} The frozen source and title stay unchanged.</p>}
            {view.error && <p className="form-error" role="alert">{view.error}</p>}
            {view.phase === 'failed' && !view.accessDenied && <p>Retry the saved source review. If an original image is unavailable, repair it in the source before trying again. No source content is removed.</p>}
            {!online && <p role="status">{locked ? 'Reconnect to check the exact copy operation. Another copy cannot be started.'
              : 'Reconnect before reviewing or creating a copy. Your proposed title is retained.'}</p>}
            {(view.review || confirmed) && <div className="content-duplicate-consequence">
              <p>{confirmed ? 'The original is unchanged. Both Drafts use the same protected Project originals.'
                : 'The source stays unchanged. Content and edits are independent; protected Project originals are reused.'}</p>
              <p>Publications, Links, analytics and earlier history are not copied.</p>
            </div>}
          </>}
        </div>
        <footer className="content-duplicate-actions">
          {confirmed ? <>
            <Button type="button" variant="neutral" onClick={close}>Done</Button>
            <Button type="button" onClick={() => {
              const active = current.current;
              if (active.view.phase === 'confirmed' && active.view.operation && !active.view.accessDenied && active.online) active.onOpenCopy();
            }} disabled={!online}>Open copy</Button>
          </> : <>
            <Button type="button" variant="neutral" disabled={locked} onClick={close}>{view.accessDenied ? 'Close' : 'Cancel'}</Button>
            {!view.accessDenied && <Button type="submit" disabled={!canConfirm}>
              {view.phase === 'pending' ? 'Creating copy…' : `Duplicate ${name}`}
            </Button>}
            {!view.accessDenied && (view.phase === 'stale' || view.phase === 'failed') && <Button type="button" className="content-duplicate-recovery"
              disabled={!canReview} onClick={review}>{view.phase === 'stale' ? 'Review current source' : 'Retry review'}</Button>}
            {!view.accessDenied && (view.phase === 'unknown' || view.phase === 'checking') && <Button type="button" className="content-duplicate-recovery"
              disabled={!online || view.phase === 'checking'} onClick={check}>{view.phase === 'checking' ? 'Checking status…' : 'Check copy status'}</Button>}
          </>}
        </footer>
      </form>
    </DialogContent>
  </Dialog>;
}
