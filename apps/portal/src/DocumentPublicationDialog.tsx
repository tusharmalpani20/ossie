import { useLayoutEffect, useRef } from "react";
import type { DocumentPublication, DocumentPublicationReviewIssue } from "@ossie/shared";
import { IconButton } from "@ossie/ui/components/icon-button";
import { BackActionIcon, PreviewActionIcon, PublishActionIcon, ShareActionIcon, RefreshAnalyticsIcon, ContentLibraryIcon, EditActionIcon } from "@ossie/ui/components/ossie-action-icons";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@ossie/ui/components/dialog";
import type { DocumentPublicationView } from "./document-publication-controller";
import "./document-publication.css";

function issueText(issue: DocumentPublicationReviewIssue) {
  switch (issue.code) {
    case "title-required": return "Add a Document title.";
    case "content-required": return "This Document is empty. Add a Step, text, heading or GIF.";
    case "media-unavailable": return issue.location.field === "cover" ? "Repair the Document cover’s unavailable image, then review again." : "Repair this block’s unavailable image.";
    case "crop-unpreviewable": return "Adjust this Step’s crop so readers can view its screenshot.";
  }
}

/** Review remains separate from editor state and never applies snapshot bytes. */
export function DocumentPublicationDialog({
  open, view, preparing, online, readError, onClose, onReview, onPublish, onCheck,
  onFix, onPreview, onRead, onShare, finalFocus, returnLabel = "Back to editor",
}: {
  open: boolean;
  view: DocumentPublicationView;
  preparing: boolean;
  online: boolean;
  readError?: string;
  returnLabel?: string;
  onClose: () => void;
  onReview: () => void;
  onPublish: () => void;
  onCheck: () => void;
  onFix: (issue: DocumentPublicationReviewIssue) => void;
  onPreview: () => void;
  onRead: (publicationId: string) => void;
  onShare: (publication: DocumentPublication) => void;
  finalFocus: () => HTMLElement | null;
}) {
  const popup = useRef<HTMLDivElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const locked = preparing || view.phase === "pending" || view.phase === "unknown";
  const loading = preparing || view.phase === "reviewing";
  const review = view.accessDenied ? null : view.review;
  const publication = view.accessDenied ? null : view.operation?.publication;
  const versions = [publication, ...(review?.publications ?? [])].filter((item, index, all): item is DocumentPublication => !!item && all.findIndex(other => other?.id === item.id) === index);
  const issues = review?.readiness.issues ?? [];
  const ready = !!review?.readiness.ready && !view.stale && !view.publishDenied && online;
  const title = view.accessDenied ? "This Document is unavailable"
    : view.phase === "confirmed" ? "Document published"
    : view.phase === "unknown" ? "Publication status not confirmed"
    : view.phase === "pending" ? "Publishing this Document"
    : loading ? "Reviewing the saved Document"
    : view.publishDenied ? "Publication review is read-only"
    : view.stale ? "Review the current saved Document"
    : issues.length ? issues.every(issue => issue.code === "content-required") ? "Add content before publishing" : "Fix these issues before publishing"
    : ready ? "Ready to publish?"
    : "Review and publish this Document";
  useLayoutEffect(() => {
    if (!open || !popup.current) return;
    const focused = document.activeElement;
    if (!popup.current.contains(focused) || focused?.matches(":disabled")) heading.current?.focus();
  }, [open, view.phase, preparing, view.publishDenied, view.accessDenied]);
  return (
    <Dialog open={open} onOpenChange={next => { if (!next && !locked) onClose(); }}>
      <DialogContent ref={popup} className="document-publication-dialog"
        showCloseButton={!locked} initialFocus={heading} finalFocus={finalFocus}>
        <header className="document-publication-header">
        <DialogTitle ref={heading} tabIndex={-1}>{title}</DialogTitle>
        <DialogDescription>
          {view.accessDenied ? "Your current access does not allow reading this Document."
            : view.phase === "unknown" ? "The copy may already exist. Check this exact outcome before trying to publish again."
            : view.phase === "pending" ? "Saving the published version…"
            : loading ? "Checking saved content, publication permission and protected images."
            : publication ? "This version is saved. Further edits only change your draft."
            : review ? `Create a saved version of “${review.draft.title || "Untitled Document"}”.`
            : "Check your saved Document before publishing."}
        </DialogDescription>
        </header>
        <div className="document-publication-body">
        {(readError || view.error) && <p className="form-error" role="alert">{readError || view.error}</p>}
        {!online && !view.accessDenied && <p className="content-note" role="status">Reconnect to review, publish or check an outcome.</p>}
        {loading && <p role="status" aria-busy="true">Loading the exact saved source…</p>}
        {publication ? (
          <section className="document-publication-check document-publication-confirmation">
            <h2>{publication.title}</h2>
            <p>Published by <strong>{publication.publishedBy.name}</strong></p>
            <time dateTime={publication.publishedAt}>{new Date(publication.publishedAt).toLocaleString(undefined, { day: 'numeric', month: 'short', year: 'numeric', hour: 'numeric', minute: '2-digit' })}</time>
          </section>
        ) : review && !view.accessDenied && (
          <>
            <p className="document-publication-source sr-only">Reviewed saved revision {review.source.revision}.</p>
            {view.stale && <p className="form-error" role="status">The saved source changed. Review it again before publishing.</p>}
            {view.publishDenied && <p className="content-note">A Project Owner, Project Admin or Organization Admin can publish. You can still inspect content your current access permits.</p>}
            {issues.length ? (
              <section className="document-publication-issues" aria-label="Publication issues">
                <h3 className="sr-only">{issues.length} issue{issues.length === 1 ? "" : "s"} to fix</h3>
                <ul>{issues.map((issue, index) => (
                  <li key={index}>
                    <span>{issueText(issue)}</span>
                    <IconButton label={issue.location.field === "cover" ? "Fix Document cover" : issue.code === "content-required" ? "Add content" : `Fix issue ${index + 1}`} variant="neutral" disabled={locked} onClick={() => onFix(issue)}><EditActionIcon /></IconButton>
                  </li>
                ))}</ul>
              </section>
            ) : (
              <p className="document-publication-passed"><span aria-hidden="true">✓ </span>{ready ? "All changes saved. Ready to publish." : "Saved content checks passed."}</p>
            )}
            {review.latestPublication && <p className="content-note">
              {review.changedSincePublication ? "Saved content differs from the latest Publication." : "Saved content matches the latest Publication."}
              {" "}Publishing saves a new version.
            </p>}
          </>
        )}
        {!view.accessDenied && (ready || publication) && <p className="document-publication-policy">
          {publication ? "Create a new link to share this version. Existing links keep their original version." : "Publishing stays private until you share a link. Existing links won’t change."}
        </p>}
        {!!versions.length && <details className="publication-version-history">
          <summary>Previously published ({versions.length})</summary>
          <ul>{versions.map((copy, index) => <li key={copy.id}>
            <div><strong>{index === 0 ? 'Latest · ' : ''}{new Date(copy.publishedAt).toLocaleString()}</strong><p>{copy.publishedBy.name}</p></div>
            <IconButton label={`Preview published version ${new Date(copy.publishedAt).toLocaleString()}`} variant="neutral" disabled={locked || loading || !online} onClick={() => onRead(copy.id)}><PreviewActionIcon /></IconButton>
          </li>)}</ul>
        </details>}
        </div>
        <div className="document-publication-actions">
          {view.phase === "unknown" ? <IconButton label="Check publication status" disabled={!online} onClick={onCheck}><RefreshAnalyticsIcon /></IconButton>
            : view.phase === "pending" || loading ? <IconButton label="Waiting for confirmation" disabled><RefreshAnalyticsIcon /></IconButton>
            : publication ? <>
              <IconButton label={returnLabel} variant="neutral" onClick={onClose}><BackActionIcon /></IconButton>
              <IconButton label="Read published copy" onClick={() => onRead(publication.id)}><ContentLibraryIcon kind="document" /></IconButton>
              <IconButton label="Share published copy" variant="neutral" onClick={() => onShare(publication)}><ShareActionIcon /></IconButton>
            </> : view.accessDenied ? <IconButton label="Close" onClick={onClose}><BackActionIcon /></IconButton>
            : <>
              <IconButton label={returnLabel} variant="neutral" onClick={onClose}><BackActionIcon /></IconButton>
              {review && <IconButton label="Preview reviewed copy" variant="neutral" onClick={onPreview}><PreviewActionIcon /></IconButton>}
              {review?.latestPublication && <IconButton label="Read latest published copy" variant="neutral" onClick={() => onRead(review.latestPublication!.id)}><ContentLibraryIcon kind="document" /></IconButton>}
              {review?.latestPublication && <IconButton label="Share latest published copy" variant="neutral" onClick={() => onShare(review.latestPublication!)}><ShareActionIcon /></IconButton>}
              {ready ? <IconButton label="Publish Document" onClick={onPublish}><PublishActionIcon /></IconButton>
                : <IconButton label="Review saved Document" disabled={!online || locked} onClick={onReview}><RefreshAnalyticsIcon /></IconButton>}
            </>}
        </div>
      </DialogContent>
    </Dialog>
  );
}
