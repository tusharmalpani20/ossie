import { useLayoutEffect, useRef } from "react";
import type { DocumentPublication, DocumentPublicationReviewIssue } from "@ossie/shared";
import { IconButton } from "@ossie/ui/components/icon-button";
import { BackActionIcon, PreviewActionIcon, PublishActionIcon, ShareActionIcon, RefreshAnalyticsIcon, ContentLibraryIcon, EditActionIcon } from "@ossie/ui/components/ossie-action-icons";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@ossie/ui/components/dialog";
import type { DocumentPublicationView } from "./document-publication-controller";
import { formatCount } from "./format-count";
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
  onFix, onPreview, onRead, onShare, finalFocus,
}: {
  open: boolean;
  view: DocumentPublicationView;
  preparing: boolean;
  online: boolean;
  readError?: string;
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
  const issues = review?.readiness.issues ?? [];
  const ready = !!review?.readiness.ready && !view.stale && !view.publishDenied && online;
  const title = view.accessDenied ? "This Document is unavailable"
    : view.phase === "confirmed" ? "Document publication confirmed"
    : view.phase === "unknown" ? "Publication status not confirmed"
    : view.phase === "pending" ? "Publishing this Document"
    : loading ? "Reviewing the saved Document"
    : view.publishDenied ? "Publication review is read-only"
    : view.stale ? "Review the current saved Document"
    : issues.length ? issues.every(issue => issue.code === "content-required") ? "Add content before publishing" : "Fix these issues before publishing"
    : ready ? "Ready to publish this Document"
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
        <div className="document-publication-body">
        <DialogTitle ref={heading} tabIndex={-1}>{title}</DialogTitle>
        <DialogDescription>
          {view.accessDenied ? "Your current access does not allow reading this Document."
            : view.phase === "unknown" ? "The copy may already exist. Check this exact outcome before trying to publish again."
            : view.phase === "pending" ? "Saving the published version…"
            : loading ? "Checking saved content, publication permission and protected images."
            : publication ? "Your published version is saved. You can keep editing the draft."
            : review ? `Publish a saved version of “${review.draft.title || "Untitled Document"}”.`
            : "Check your saved Document before publishing."}
        </DialogDescription>
        {(readError || view.error) && <p className="form-error" role="alert">{readError || view.error}</p>}
        {!online && !view.accessDenied && <p className="content-note" role="status">Reconnect to review, publish or check an outcome.</p>}
        {loading && <p role="status" aria-busy="true">Loading the exact saved source…</p>}
        {publication ? (
          <section className="document-publication-check">
            <h2>{publication.title}</h2>
            <p>Published {new Date(publication.publishedAt).toLocaleString()} by {publication.publishedBy.name}.</p>
            <p>{formatCount(publication.sectionCount, "Section")} · {formatCount(publication.blockCount, "block")} · {formatCount(publication.stepCount, "Step")} · {formatCount(publication.mediaCount, "image")}</p>
          </section>
        ) : review && !view.accessDenied && (
          <>
            <p className="document-publication-source sr-only">Reviewed saved revision {review.source.revision}.</p>
            {view.stale && <p className="form-error" role="status">The saved source changed. Review it again before publishing.</p>}
            {view.publishDenied && <p className="content-note">A Project Owner or Organization Admin can publish. You can still inspect content your current access permits.</p>}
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
              <div className="document-publication-checks">
                <p className="document-publication-passed"><span aria-hidden="true">✓ </span>Publication checks passed · Working Draft saved</p>
                <section className="document-publication-check">
                  <span className="document-publication-check-icon" aria-hidden="true">✓</span>
                  <h3>{formatCount(review.readiness.counts.blockCount, "block")} across {formatCount(review.readiness.counts.sectionCount, "Section")}</h3>
                  <p>{formatCount(review.readiness.counts.stepCount, "Step")} in Document order. Prose and supporting blocks are included.</p>
                </section>
                <section className="document-publication-check">
                  <span className="document-publication-check-icon" aria-hidden="true">✓</span>
                  <h3>{formatCount(review.readiness.counts.mediaCount, "protected image")} available</h3>
                  <p>Image alternatives, annotations and crops are included in the copy.</p>
                </section>
                <section className="document-publication-check">
                  <span className="document-publication-check-icon" aria-hidden="true">✓</span>
                  <h3>Current publication theme</h3>
                  <p>Links use the Organization’s current publication theme.</p>
                </section>
              </div>
            )}
            {review.latestPublication && <p className="content-note">
              {review.changedSincePublication ? "Saved content differs from the latest Publication." : "Saved content matches the latest Publication."}
              {" "}Publishing creates another immutable copy.
            </p>}
          </>
        )}
        {!view.accessDenied && (ready || publication) && <p className="document-publication-policy">
          Publishing stays private. Share it with a link; existing links stay unchanged.
        </p>}
        </div>
        <div className="document-publication-actions">
          {view.phase === "unknown" ? <IconButton label="Check publication status" disabled={!online} onClick={onCheck}><RefreshAnalyticsIcon /></IconButton>
            : view.phase === "pending" || loading ? <IconButton label="Waiting for confirmation" disabled><RefreshAnalyticsIcon /></IconButton>
            : publication ? <>
              <IconButton label="Back to editor" variant="neutral" onClick={onClose}><BackActionIcon /></IconButton>
              <IconButton label="Read published copy" onClick={() => onRead(publication.id)}><ContentLibraryIcon kind="document" /></IconButton>
              <IconButton label="Share published copy" variant="neutral" onClick={() => onShare(publication)}><ShareActionIcon /></IconButton>
            </> : view.accessDenied ? <IconButton label="Close" onClick={onClose}><BackActionIcon /></IconButton>
            : <>
              <IconButton label="Back to editor" variant="neutral" onClick={onClose}><BackActionIcon /></IconButton>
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
