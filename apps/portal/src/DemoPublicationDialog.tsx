import { useLayoutEffect, useRef } from "react";
import type { DemoPublication, DemoPublicationReview, DemoPublicationReviewIssue } from "@ossie/shared";
import { Button } from "@ossie/ui/components/button";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@ossie/ui/components/dialog";
import type { DemoPublicationView } from "./demo-publication-controller";
import { formatCount } from "./format-count";
import "./document-publication.css";


function issueCopy(issue: DemoPublicationReviewIssue) {
  switch (issue.code) {
    case "title-required": return { text: "Add a Demo title.", action: "Edit Demo title" };
    case "screen-alt-required": return { text: "Add alternative text for this Screen’s image.", action: "Edit image alternative" };
    case "cta-title-required": return { text: "Add this CTA’s button label.", action: "Review CTA label" };
    case "cta-accessible-text-required": return { text: "Add this CTA’s accessible label.", action: "Review CTA label" };
    case "highlight-title-required": return { text: "Add this Highlight’s accessible name.", action: "Review Highlight name" };
    case "text-title-required": return { text: "Add this Text note’s name.", action: "Review Text note name" };
    case "guide-outside-crop": return { text: "This Guide’s target is outside the Screen crop. Move the target inside the crop before publishing.", action: "Fix Guide position" };
    case "guide-title-required": return { text: "Add this Guide’s title.", action: "Edit Guide title" };
    case "guide-accessible-text-required": return { text: "Add this Guide’s accessible label.", action: "Edit Guide label" };
    case "missing-start": return { text: "The first Chapter needs a Screen to start the Demo.", action: "Review first Chapter" };
    case "terminal-next": return { text: "This Guide’s Next destination has no following Screen. Choose another destination or Finish.", action: "Fix Guide destination" };
    case "missing-screen": return { text: "This Guide’s destination Screen no longer exists.", action: "Fix Guide destination" };
    case "missing-chapter": return { text: "This Guide’s destination Chapter no longer exists.", action: "Fix Guide destination" };
    case "empty-chapter": return { text: "This Guide’s destination Chapter has no Screen.", action: "Fix Guide destination" };
    case "no-reachable-finish": return { text: "The Demo’s starting Screen needs a path to a Guide with a Finish destination.", action: "Review Finish navigation" };
    case "media-unavailable": return issue.location.field === "cover" ? { text: "The Demo cover image is unavailable. Repair the image, then review again.", action: "Fix Demo cover" } : { text: "This Screen’s original image is unavailable. Repair the image, then review again.", action: "Fix Screen image" };
    case "image-dimensions-mismatch": return { text: "This Screen’s dimensions do not match its original image.", action: "Review Screen image" };
    case "presentation-unavailable": return { text: "This Screen’s crop cannot be displayed safely. Review its crop bounds before Publish.", action: "Review Screen crop" };
  }
}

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
  const ready = view.phase === "review" && !!review?.readiness.ready && review.canPublish
    && !view.stale && !view.publishDenied && online && !loading;
  const title = view.accessDenied ? "This Demo is unavailable"
    : view.phase === "confirmed" ? "Demo published"
    : view.phase === "unknown" ? "Publication result not confirmed"
    : view.phase === "pending" ? "Confirming the publication result"
    : loading ? "Reviewing the saved Demo"
    : view.publishDenied ? "Publication review is read-only"
    : view.phase === "failed" ? review ? "Publication could not be created" : "Publication review needs attention"
    : view.stale ? "Review the current saved Demo"
    : issues.length ? "Fix these issues before publishing"
    : ready ? "Ready to publish your Demo"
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
        <div className="document-publication-body">
          <DialogTitle ref={heading} tabIndex={-1}>{title}</DialogTitle>
          <DialogDescription>
            {view.accessDenied ? "Your current access does not allow reading this Demo."
              : view.phase === "unknown" ? "The immutable copy may already exist. Check this exact result before publishing again."
              : view.phase === "pending" ? "Waiting for confirmation of this exact publication operation. Keep this dialog open."
              : loading ? "Checking saved content, navigation, publication permission and protected images."
              : publication ? "The immutable content copy is saved. Your Working Draft remains editable."
              : review ? `Review the saved content of “${review.draft.title || "Untitled Demo"}” before creating an immutable copy.`
              : "Review the saved Demo before creating an immutable content copy."}
          </DialogDescription>
          {!view.accessDenied && (readError || view.error) && <p className="form-error" role="alert">{readError || view.error}</p>}
          {!online && !view.accessDenied && <p className="content-note" role="status">Reconnect to review, publish, read a copy or check an outcome.</p>}
          {loading && <p role="status" aria-busy="true">Loading the exact saved source…</p>}
          {!view.accessDenied && view.phase === "pending" && !loading && <p className="document-publication-policy" role="status" aria-busy="true">Waiting for the publication result…</p>}
          {!view.accessDenied && view.phase === "unknown" && <p className="document-publication-policy" role="status">
            <strong>Do not publish again yet.</strong> Checking status will not create another Publication. You can return to the editor and check this result later.
          </p>}
          {publication ? (
            <section className="document-publication-check" aria-label="Confirmed Publication">
              <h2>{publication.title}</h2>
              <p>Published {new Date(publication.publishedAt).toLocaleString()} by {publication.publishedBy.name}.</p>
              <p>Saved revision {publication.source.revision} · {formatCount(publication.chapterCount, "Chapter")} · {formatCount(publication.screenCount, "Screen")} · {formatCount(publication.overlayCount, "Overlay")} · {formatCount(publication.mediaCount, "original image")}</p>
            </section>
          ) : review && !loading && (
            <>
              <p className="document-publication-source">Reviewed saved revision {review.source.revision} · {formatCount(review.readiness.counts.chapterCount, "Chapter")} · {formatCount(review.readiness.counts.screenCount, "Screen")} · {formatCount(review.readiness.counts.overlayCount, "Overlay")} · {formatCount(review.readiness.counts.mediaCount, "original image")}.</p>
              {view.stale && view.phase !== "unknown" && view.phase !== "pending" && <p className="form-error" role="status">The saved source changed or needs a fresh review. Review it again before publishing.</p>}
              {view.publishDenied && <p className="content-note">A Project Owner or Organization Admin can publish. You can still inspect content your current access permits.</p>}
              {issues.length > 0 && view.phase !== "pending" && view.phase !== "unknown" ? (
                <section className="document-publication-issues" aria-label="Publication issues">
                  <h3>{issues.length} issue{issues.length === 1 ? "" : "s"} to fix</h3>
                  <ul>{issues.map((issue, index) => {
                    const copy = issueCopy(issue), target = issueTarget(review, issue);
                    return <li key={index}>
                      <div><strong>{target}</strong><p>{copy.text}</p></div>
                      <Button variant="neutral" disabled={locked} aria-label={`${copy.action}: ${target}`} onClick={() => onFix(issue)}>{copy.action}</Button>
                    </li>;
                  })}</ul>
                </section>
              ) : view.phase === "review" && !view.stale && review.readiness.ready && (
                <div className="document-publication-checks">
                  <p className="document-publication-passed"><span aria-hidden="true">✓ </span>Publication checks passed · Working Draft saved</p>
                  <section className="document-publication-check">
                    <span className="document-publication-check-icon" aria-hidden="true">✓</span>
                    <h3>{formatCount(review.readiness.counts.screenCount, "Screen")} across {formatCount(review.readiness.counts.chapterCount, "Chapter")}</h3>
                    <p>{formatCount(review.readiness.counts.overlayCount, "Overlay")} included. Start, destinations and a reachable Finish checked.</p>
                  </section>
                  <section className="document-publication-check">
                    <span className="document-publication-check-icon" aria-hidden="true">✓</span>
                    <h3>{formatCount(review.readiness.counts.mediaCount, "protected original image")} available</h3>
                    <p>Original dimensions and image alternatives checked.</p>
                  </section>
                  <section className="document-publication-check">
                    <span className="document-publication-check-icon" aria-hidden="true">✓</span>
                    <h3>Current publication appearance</h3>
                    <p>Links use the Organization’s current publication theme and fonts.</p>
                  </section>
                </div>
              )}
              {review.latestPublication && view.phase !== "pending" && view.phase !== "unknown" && <p className="content-note">
                {review.changedSincePublication ? "Reviewed saved content differs from the latest Publication." : "Reviewed saved content matches the latest Publication."}
                {" "}Publishing creates another immutable copy.
              </p>}
            </>
          )}
          {!view.accessDenied && <p className="document-publication-policy">
            Publishing creates an immutable content copy without changing your Working Draft. A public Link is created separately; existing Links keep their current Publication.
          </p>}
        </div>
        <div className="document-publication-actions">
          {view.accessDenied ? <Button onClick={onClose}>Close</Button>
            : view.phase === "unknown" ? <>
              <Button variant="neutral" disabled={locked} onClick={onClose}>Back to editor</Button>
              <Button disabled={!online || locked} onClick={onCheck}>Check publication status</Button>
            </> : view.phase === "pending" || loading ? <Button disabled>Waiting for confirmation…</Button>
            : publication ? <>
              <Button variant="neutral" onClick={onClose}>Back to editor</Button>
              <Button disabled={!online} onClick={() => onRead(publication.id)}>Read published copy</Button>
              <Button variant="neutral" onClick={() => onShare(publication)}>Share published copy</Button>
            </> : <>
              <Button variant="neutral" onClick={onClose}>Back to editor</Button>
              {review && <Button variant="neutral" onClick={onPreview}>Preview reviewed copy</Button>}
              {review?.latestPublication && <Button variant="neutral" disabled={!online} onClick={() => onRead(review.latestPublication!.id)}>Read latest published copy</Button>}
              {review?.latestPublication && <Button variant="neutral" onClick={() => onShare(review.latestPublication!)}>Share latest published copy</Button>}
              {ready ? <Button onClick={onPublish}>Publish Demo</Button>
                : <Button disabled={!online || locked} onClick={onReview}>Review saved Demo</Button>}
            </>}
        </div>
      </DialogContent>
    </Dialog>
  );
}
