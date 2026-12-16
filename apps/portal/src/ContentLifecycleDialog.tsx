import { useId, useLayoutEffect, useRef, useState } from 'react';
import type { ContentLifecycleKind, ContentLifecycleReview } from '@ossie/shared';
import { IconButton } from '@ossie/ui/components/icon-button';
import { BackActionIcon, DeleteActionIcon, RefreshAnalyticsIcon, UndoActionIcon } from '@ossie/ui/components/ossie-action-icons';
import './content-action-dialog.css';
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '@ossie/ui/components/dialog';
import { Field, fieldDescription } from '@ossie/ui/components/field';
import { Input } from '@ossie/ui/components/input';
import { EmptyStateIllustration } from '@ossie/ui/components/empty-state-illustration';
import type { ContentLifecycleView } from './content-lifecycle-controller';
import './content-lifecycle.css';

type Props = {
  open: boolean;
  kind: ContentLifecycleKind;
  action: 'delete' | 'restore';
  view: ContentLifecycleView;
  online: boolean;
  onTitle(value: string): void;
  onReview(): void;
  onConfirm(): void;
  onCheck(): void;
  onClose(): void;
  finalFocus?: () => HTMLElement | null;
};
const date = (value: string) => `${new Date(value).toLocaleString('en-GB', {
  timeZone: 'UTC', dateStyle: 'medium', timeStyle: 'medium',
})} UTC`;

function Dependencies({ review }: { review: ContentLifecycleReview }) {
  const counts = review.dependencies;
  return <dl className="content-lifecycle-counts">
    {[[counts.activeLinks, 'active Links'], [counts.publications, 'Publications'],
      [counts.historyVersions, 'History versions'], [counts.referencedMedia, 'referenced Media Assets']].map(([count, label]) =>
      <div key={label}><dd>{count}</dd><dt>{label}</dt></div>)}
  </dl>;
}

/** The dialog displays frozen request facts; only the controller adopts a fresh review. */
export function ContentLifecycleDialog({ open, kind, action, view, online,
  onTitle, onReview, onConfirm, onCheck, onClose, finalFocus }: Props) {
  const fieldId = useId(), heading = useRef<HTMLHeadingElement>(null), input = useRef<HTMLInputElement>(null);
  const [titleError, setTitleError] = useState('');
  const singular = kind === 'document' ? 'Document' : 'Demo', deleting = action === 'delete';
  const pending = view.phase === 'pending', checking = view.phase === 'checking';
  const unknown = view.phase === 'unknown', locked = pending || checking || unknown;
  const loading = view.phase === 'loading', confirmed = view.phase === 'confirmed' && !!view.operation;
  const reviewed = view.accessDenied ? null : locked || (view.reviewRequired && !!view.proposal)
    ? view.reviewed : view.review;
  const stale = !locked && !confirmed && view.reviewRequired && !!reviewed;
  const eligible = !!reviewed && view.verified && !view.reviewRequired
    && (deleting ? reviewed.content.deletedAt === null : reviewed.canRestore);
  const title = view.accessDenied ? 'Content management unavailable'
    : pending ? `${deleting ? 'Deleting' : 'Restoring'} ${reviewed ? `“${reviewed.content.title}”` : singular}…`
    : unknown || checking ? `${deleting ? 'Deletion' : 'Restoration'} not confirmed`
    : confirmed ? `${singular} ${view.operation!.action === 'delete' ? 'deletion' : 'restoration'} confirmed`
    : stale ? `Review ${deleting ? 'deletion' : 'restoration'} again`
    : !reviewed ? `${loading ? 'Review' : 'Couldn’t review'} ${singular} ${deleting ? 'deletion' : 'restoration'}`
    : `${deleting ? 'Delete' : 'Restore'} “${reviewed.content.title}”?`;
  useLayoutEffect(() => {
    if (!open) return;
    setTitleError('');
    if (deleting && eligible && !locked && !confirmed) input.current?.focus();
    else heading.current?.focus();
  }, [open, view.phase, eligible, deleting, locked, confirmed]);
  function confirm() {
    if (!eligible || locked || loading || !online) return;
    if (deleting && view.confirmationTitle !== reviewed?.content.title) {
      setTitleError('Type the exact reviewed title to confirm deletion.');
      input.current?.focus();
      return;
    }
    setTitleError('');
    onConfirm();
  }
  return <Dialog open={open} onOpenChange={next => { if (!next && !locked) onClose(); }}>
    <DialogContent className="content-lifecycle-dialog content-action-dialog" showCloseButton={!locked && !confirmed} finalFocus={finalFocus}>
      <header className="content-action-header"><DialogTitle ref={heading} tabIndex={-1}>{title}</DialogTitle>
      <DialogDescription>
        {view.accessDenied ? 'A Project Owner, Project Admin or Organization Admin can manage Content deletion and recovery.'
          : locked ? `Keep this review open until the exact ${deleting ? 'deletion' : 'restoration'} result is confirmed.`
          : confirmed ? 'The saved operation outcome and the latest Content state are shown separately.'
          : stale ? 'Your proposal is preserved. Review the current Content before confirming again.'
          : loading ? `Loading the current ${singular} and your access…`
          : !reviewed ? 'Retry to confirm the current Content and your access before continuing.'
          : deleting && reviewed.content.deletedAt ? `This ${singular} is already deleted. Its private editing, public Links and embeds remain unavailable.`
          : deleting ? `This ${singular} and its shared Links and embeds will be unavailable.`
          : `Restore the retained ${singular} and make private editing available again.`}
      </DialogDescription></header>
      <div className="content-action-body">
      {loading && !reviewed && <div role="status" aria-busy="true" className="content-lifecycle-skeleton">
        <span /><span /><span /><p>The title, dependency counts and confirmation appear after a successful read.</p>
      </div>}
      {view.accessDenied && <EmptyStateIllustration kind="permission" />}
      {!loading && !reviewed && !view.accessDenied && <EmptyStateIllustration kind="offline" />}
      {reviewed && !locked && !stale && !confirmed && <>
        {deleting ? <>
          <p>You can restore it within 30 days. After that, it’s permanently deleted.</p>
        </> : <>
        <Dependencies review={reviewed} />
        <section className="content-lifecycle-policy">
          <strong>Only still-active, unexpired Links resume.</strong>{' '}
          Independently revoked or expired Links stay unavailable.
        </section>
        <p className="content-lifecycle-muted">Restore keeps the retained Draft and History. Existing Publications keep their exact targets; protected original media is unchanged.</p>
        </>}
        {reviewed.content.recoveryDeadline && <p className="content-lifecycle-meta">Recovery deadline: {date(reviewed.content.recoveryDeadline)}</p>}
        {!deleting && !reviewed.canRestore && <p role="status">{reviewed.content.deletedAt
          ? 'The recovery window has ended. Restore is unavailable; this does not claim that retained records have been erased.'
          : 'The latest Content is already active.'}</p>}
        {deleting && reviewed.content.deletedAt && <p role="status">
          The latest {singular} is already deleted. Delete is unavailable; its recovery deadline is shown above.
        </p>}
      </>}
      {locked && view.reviewed && <section className="content-lifecycle-result">
        <strong>Reviewed {singular}: {view.reviewed.content.title}</strong>
        <Dependencies review={view.reviewed} />
        {pending && deleting && <Field id={fieldId} label="Your submitted confirmation">
          <Input id={fieldId} value={view.confirmationTitle} disabled />
        </Field>}
        {view.reviewed.content.recoveryDeadline && <p className="content-lifecycle-meta">Reviewed recovery deadline: {date(view.reviewed.content.recoveryDeadline)}</p>}
      </section>}
      {locked && <section className="content-lifecycle-policy" role="status">
        <strong>{pending ? 'Waiting for the server.' : checking ? 'Checking the exact operation.' : 'The request may have succeeded.'}</strong>
        <p>Checking its result sends no new {deleting ? 'deletion' : 'restoration'} request.</p>
      </section>}
      {deleting && reviewed && !locked && !confirmed && (stale || reviewed.content.deletedAt === null) && <Field id={fieldId}
        label={stale ? `Your preserved confirmation for “${reviewed.content.title}”` : `Type “${reviewed.content.title}” to confirm`}
        error={titleError}>
        <Input id={fieldId} ref={input} value={view.confirmationTitle} maxLength={255}
          aria-invalid={!!titleError} aria-describedby={fieldDescription(fieldId, undefined, titleError)}
          onChange={event => { setTitleError(''); onTitle(event.target.value); }} />
      </Field>}
      {confirmed && view.operation && <section className="content-lifecycle-result" role="status">
        <strong>Confirmed {view.operation.action}: {view.operation.review.content.title}</strong>
        <p>Confirmed {date(view.operation.review.asOf)}.</p>
        {view.review && <p>Latest confirmed state: {view.review.content.deletedAt ? 'Deleted' : 'Active'}.
          {view.review.content.recoveryDeadline && ` Recovery deadline: ${date(view.review.content.recoveryDeadline)}.`}</p>}
      </section>}
      {view.error && <p className="form-error" role="alert">{view.error}</p>}
      {!online && <p role="status">Reconnect to review, confirm or check this Content.</p>}
      </div>
      <footer className="content-lifecycle-actions">
        <IconButton label={confirmed ? 'Done' : 'Cancel'} variant="neutral" disabled={locked} onClick={onClose}><BackActionIcon /></IconButton>
        {unknown ? <IconButton label={`Check ${deleting ? 'deletion' : 'restoration'} result`} disabled={!online} onClick={onCheck}><RefreshAnalyticsIcon /></IconButton>
          : pending || checking ? <IconButton label={pending ? 'Waiting…' : 'Checking…'} disabled><RefreshAnalyticsIcon /></IconButton>
          : !view.accessDenied && !confirmed && (!reviewed || stale)
            ? <IconButton label={stale ? `Review current ${singular}` : 'Retry review'} disabled={loading || !online} onClick={onReview}><RefreshAnalyticsIcon /></IconButton>
          : !confirmed && !view.accessDenied && <IconButton label={`${deleting ? 'Delete' : 'Restore'} ${singular}`} variant={deleting ? 'danger' : 'default'} disabled={!eligible || !online || loading} onClick={confirm}>
            {deleting ? <DeleteActionIcon /> : <UndoActionIcon />}
          </IconButton>}
      </footer>
    </DialogContent>
  </Dialog>;
}
