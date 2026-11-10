import { useLayoutEffect, useRef } from "react";
import type { DemoPublication, DemoPublicationReview, DemoPublicationReviewIssue } from "@ossie/shared";
import { IconButton } from "@ossie/ui/components/icon-button";
import { BackActionIcon, PreviewActionIcon, PublishActionIcon, ShareActionIcon, RefreshAnalyticsIcon, ContentLibraryIcon, EditActionIcon } from "@ossie/ui/components/ossie-action-icons";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@ossie/ui/components/dialog";
import type { DemoPublicationView } from "./demo-publication-controller";
import { demoPublicationIssueCopy } from "./demo-publication-issue-copy";
import "./document-publication.css";


function issueTarget(review: DemoPublicationReview, issue: DemoPublicationReviewIssue): string {
  if (issue.location.field === "cover") return "Demo · cover";
  if (!("chapterId" in issue.location)) return "Demo · title";
  const location = issue.location;
  const chapterIndex = review.draft.chapters.findIndex(chapter => chapter.id === location.chapterId);
  const chapter = review.draft.chapters[chapterIndex];
  const labels = [chapter ? `Chapter ${chapterIndex + 1} “${chapter.title}”` : "Chapter"];
  if ("screenId" in location && location.screenId && chapter) {
    const screenIndex = chapter.screens.findIndex(screen => screen.id === location.screenId);
    const screen = chapter.screens[screenIndex];
    if (screen) labels.push(`Screen ${screenIndex + 1} “${screen.title}”`);
    if ("overlayId" in location && location.overlayId && screen) {
      const guideIndex = screen.overlays.findIndex(guide => guide.id === location.overlayId);
      const guide = screen.overlays[guideIndex];
      if (guide) labels.push(`${guide.type === "highlight" ? "Highlight" : guide.type === "cta" ? "CTA" : "Guide"} ${guideIndex + 1} “${guide.title}”`);
    }
  }
  labels.push(issue.location.field === "accessibleText" ? "accessible label"
    : issue.location.field === "altText" ? "image alternative"
    : issue.location.field === "chapters" ? "start Screen" : issue.location.field);
  return labels.join(" · ");
}

/** Dismissing an unknown result leaves its exact operation owned by the mounted flow. */
export function DemoPublicationDialog({
  open, view, preparing, online, readError, onClose, onReview, onPublish, onCheck,
  onFix, onPreview, onRead, onShare, finalFocus,
}: {
  open: boolean;
  view: DemoPublicationView;
  preparing: boolean;
  online: boolean;
  readError?: string;
  onClose: () => void;
  onReview: () => void;
  onPublish: () => void;
  onCheck: () => void;
  onFix: (issue: DemoPublicationReviewIssue) => void;
  onPreview: () => void;
  onRead: (publicationId: string) => void;
  onShare: (publication: DemoPublication) => void;
  finalFocus: () => HTMLElement | null;
}) {
  const popup = useRef<HTMLDivElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const locked = !view.accessDenied && (preparing || view.phase === "pending");
  const loading = !view.accessDenied && (preparing || view.phase === "reviewing");
  const review = view.accessDenied ? null : view.review;
  const publication = view.accessDenied ? null : view.operation?.publication;
  const issues = review?.readiness.issues ?? [];
  const versions = [publication, ...(review?.publications ?? [])].filter((item, index, all): item is DemoPublication => !!item && all.findIndex(other => other?.id === item.id) === index);
  const ready = view.phase === "review" && !!review?.readiness.ready && review.canPublish
    && !view.stale && !view.publishDenied && online && !loading;
  const title = view.accessDenied ? "This Demo is unavailable"
    : view.phase === "confirmed" ? "Demo published"
    : view.phase === "unknown" ? "Publication status not confirmed"
    : view.phase === "pending" ? "Publishing this Demo"
    : loading ? "Reviewing the saved Demo"
    : view.publishDenied ? "Publication review is read-only"
    : view.phase === "failed" ? review ? "Publication could not be created" : "Publication review needs attention"
    : view.stale ? "Review the current saved Demo"
    : issues.length ? "Fix these issues before publishing"
    : ready ? "Ready to publish?"
    : "Review and publish this Demo";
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
            {view.accessDenied ? "Your current access does not allow reading this Demo."
              : view.phase === "unknown" ? "The copy may already exist. Check its status before publishing again."
              : view.phase === "pending" ? "Saving the published version…"
              : loading ? "Checking saved content and navigation."
              : publication ? "This version is saved. Further edits only change your draft."
              : review ? `Create a saved version of “${review.draft.title || "Untitled Demo"}”.`
              : "Check your saved Demo before publishing."}
          </DialogDescription>
        </header>
        <div className="document-publication-body">
          {!view.accessDenied && (readError || view.error) && <p className="form-error" role="alert">{readError || view.error}</p>}
          {!online && !view.accessDenied && <p className="content-note" role="status">Reconnect to continue.</p>}
          {loading && <p role="status" aria-busy="true">Loading saved content…</p>}
          {!view.accessDenied && view.phase === "pending" && !loading && <p className="document-publication-policy" role="status" aria-busy="true">Waiting for the publication result…</p>}
          {!view.accessDenied && view.phase === "unknown" && <p className="document-publication-policy" role="status">
            Checking status won’t publish again. You can return to the editor and check later.
          </p>}
          {publication ? (
            <section className="document-publication-check document-publication-confirmation" aria-label="Confirmed Publication">
              <h2>{publication.title}</h2>
              <p>Published by <strong>{publication.publishedBy.name}</strong></p>
              <time dateTime={publication.publishedAt}>{new Date(publication.publishedAt).toLocaleString(undefined, { day: 'numeric', month: 'short', year: 'numeric', hour: 'numeric', minute: '2-digit' })}</time>
            </section>
          ) : review && !loading && (
            <>
              <p className="document-publication-source sr-only">Reviewed saved revision {review.source.revision}.</p>
              {view.stale && view.phase !== "unknown" && view.phase !== "pending" && <p className="form-error" role="status">The saved content changed. Review it again before publishing.</p>}
              {view.publishDenied && <p className="content-note">A Project Owner or Organization Admin can publish. You can still inspect content your current access permits.</p>}
              {issues.length > 0 && view.phase !== "pending" && view.phase !== "unknown" ? (
                <section className="document-publication-issues" aria-label="Publication issues">
                  <h3 className="sr-only">{issues.length} issue{issues.length === 1 ? "" : "s"} to fix</h3>
                  <ul>{issues.map((issue, index) => {
                    const copy = demoPublicationIssueCopy(review.draft, issue), target = issueTarget(review, issue);
                    return <li key={index}>
                      <div><strong>{target}</strong><p>{copy.text}</p></div>
                      <IconButton label={`${copy.action}: ${target}`} variant="neutral" disabled={locked} onClick={() => onFix(issue)}><EditActionIcon /></IconButton>
                    </li>;
                  })}</ul>
                </section>
              ) : view.phase === "review" && !view.stale && review.readiness.ready && (
                <p className="document-publication-passed"><span aria-hidden="true">✓ </span>{ready ? "All changes saved. Ready to publish." : "Saved content checks passed."}</p>
              )}
              {review.latestPublication && view.phase !== "pending" && view.phase !== "unknown" && <p className="content-note">
                {review.changedSincePublication ? "Saved content differs from the latest published version." : "Saved content matches the latest published version."}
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
          {view.accessDenied ? <IconButton label="Close" onClick={onClose}><BackActionIcon /></IconButton>
            : view.phase === "unknown" ? <>
              <IconButton label="Back to editor" variant="neutral" disabled={locked} onClick={onClose}><BackActionIcon /></IconButton>
              <IconButton label="Check publication status" disabled={!online || locked} onClick={onCheck}><RefreshAnalyticsIcon /></IconButton>
            </> : view.phase === "pending" || loading ? <IconButton label="Waiting for confirmation" disabled><RefreshAnalyticsIcon /></IconButton>
            : publication ? <>
              <IconButton label="Back to editor" variant="neutral" onClick={onClose}><BackActionIcon /></IconButton>
              <IconButton label="Read published copy" disabled={!online} onClick={() => onRead(publication.id)}><ContentLibraryIcon kind="demo" /></IconButton>
              <IconButton label="Share published copy" variant="neutral" onClick={() => onShare(publication)}><ShareActionIcon /></IconButton>
            </> : <>
              <IconButton label="Back to editor" variant="neutral" onClick={onClose}><BackActionIcon /></IconButton>
              {review && <IconButton label="Preview reviewed copy" variant="neutral" onClick={onPreview}><PreviewActionIcon /></IconButton>}
              {review?.latestPublication && <IconButton label="Read latest published copy" variant="neutral" disabled={!online} onClick={() => onRead(review.latestPublication!.id)}><ContentLibraryIcon kind="demo" /></IconButton>}
              {review?.latestPublication && <IconButton label="Share latest published copy" variant="neutral" onClick={() => onShare(review.latestPublication!)}><ShareActionIcon /></IconButton>}
              {ready ? <IconButton label="Publish Demo" onClick={onPublish}><PublishActionIcon /></IconButton>
                : <IconButton label="Review saved Demo" disabled={!online || locked} onClick={onReview}><RefreshAnalyticsIcon /></IconButton>}
            </>}
        </div>
      </DialogContent>
    </Dialog>
  );
}
