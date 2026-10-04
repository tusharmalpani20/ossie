import { useEffect, useRef, useState } from "react";
import { validateDocumentPublicationOperation, type DocumentDraft, type DocumentPublication, type DocumentPublicationDetail, type DocumentPublicationReviewIssue, type Draft } from "@ossie/shared";
import { Button } from "@ossie/ui/components/button";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@ossie/ui/components/dialog";
import { api, ApiError } from "./api";
import { contentError } from "./content-types";
import { DocumentPublicationDialog } from "./DocumentPublicationDialog";
import { DocumentShareDialog } from "./DocumentShareDialog";
import { DocumentReader } from "./DocumentReader";
import { publicationDraftDigest } from "./document-publication-source";
import { useDocumentPublication } from "./useDocumentPublication";
import type { Project } from "./projects-api";
import { Brand } from "./Entry";

type Snapshot = { draft: DocumentDraft; context: "draft-preview" | "publication"; returnToReview: boolean; publication?: DocumentPublication };
type Inputs = {
  contentId: string; projectId: string; generation: number; draft: DocumentDraft | null;
  connected: boolean; savedSafe: () => boolean; currentDraft: () => Draft | null;
  onAccessLost: () => void; onSelect: (id: string) => void; boundary: () => void;
};

/** Reading replaces editor presentation while its collaboration/Undo runtime stays mounted. */
export function useDocumentPublicationFlow(inputs: Inputs) {
  const [online, setOnline] = useState(() => navigator.onLine);
  const [open, setOpen] = useState(false);
  const [snapshot, setSnapshot] = useState<Snapshot | null>(null);
  const [reading, setReading] = useState(false);
  const [error, setError] = useState("");
  const [shareOpen, setShareOpen] = useState(false);
  const [sharePublication, setSharePublication] = useState<DocumentPublication | undefined>();
  const [shareBusy, setShareBusy] = useState(false);
  const shareTrigger = useRef<HTMLButtonElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const readerPopup = useRef<HTMLDivElement>(null);
  const callbacks = useRef(inputs);
  callbacks.current = inputs;
  const alive = useRef(true), reads = useRef(0);
  const publication = useDocumentPublication({ ...inputs, online, canRead: true });
  useEffect(() => {
    alive.current = true;
    const network = () => setOnline(navigator.onLine);
    window.addEventListener("online", network);
    window.addEventListener("offline", network);
    return () => {
      alive.current = false; reads.current++;
      window.removeEventListener("online", network);
      window.removeEventListener("offline", network);
    };
  }, [inputs.contentId]);
  const mediaUrl = (assetId: string, variant: "original" | "thumbnail") =>
    `/api/projects/${encodeURIComponent(inputs.projectId)}/media/${encodeURIComponent(assetId)}/${variant}`;
  async function checkMediaAccess() {
    try {
      const result = await api<{ project: Project }>(`/api/projects/${encodeURIComponent(callbacks.current.projectId)}`);
      if (!alive.current) return false;
      if (result.project.id !== callbacks.current.projectId || result.project.deletedAt) throw new ApiError("This Document is unavailable.", 404);
      return true;
    } catch (failure) {
      if (!alive.current) return false;
      if (failure instanceof ApiError && [401, 404].includes(failure.status)) {
        setSnapshot(null); setOpen(false); callbacks.current.onAccessLost();
      } else setError(contentError(failure));
      return false;
    }
  }
  function returnFromReader() {
    const review = snapshot?.returnToReview;
    setSnapshot(null);
    if (review) setOpen(true);
    else requestAnimationFrame(() => trigger.current?.focus());
  }
  async function review() {
    inputs.boundary(); setError(""); setOpen(true);
    await publication.review();
  }
  function preview(reviewed: boolean) {
    inputs.boundary();
    const draft = reviewed ? publication.view.review?.draft : inputs.currentDraft();
    if (!draft || draft.kind !== "document" || (!reviewed && !inputs.savedSafe())) return;
    setError(""); setOpen(false);
    setSnapshot({ draft: structuredClone(draft), context: "draft-preview", returnToReview: reviewed });
  }
  function fix(issue: DocumentPublicationReviewIssue) {
    setOpen(false);
    const blockId = "blockId" in issue.location ? issue.location.blockId : null;
    inputs.onSelect(blockId ?? "draft");
    // Selection mounts the field before focus is moved out of the review dialog.
    requestAnimationFrame(() => requestAnimationFrame(() => {
      const target = issue.code === "title-required" ? document.getElementById("draft-label-draft--title")
        : blockId ? Array.from(document.querySelectorAll<HTMLButtonElement>(".draft-screenshot-panel button")).find(button =>
          button.textContent?.trim() === (issue.code === "crop-unpreviewable" ? "Annotate image" : "Replace screenshot")) : null;
      (target ?? document.getElementById("draft-selected-heading"))?.focus();
    }));
  }
  async function readCopy(id: string) {
    const sequence = ++reads.current;
    setReading(true); setError("");
    try {
      const detail = await api<DocumentPublicationDetail>(`/api/contents/${encodeURIComponent(inputs.contentId)}/publications/${encodeURIComponent(id)}`);
      if (!alive.current || sequence !== reads.current) return;
      const metadata = validateDocumentPublicationOperation({ operationId: "00000000-0000-4000-8000-000000000000", publication: detail.publication }).publication;
      const confirmed = publication.view.operation?.publication, latest = publication.view.review?.latestPublication;
      const expected = confirmed?.id === id ? confirmed : latest?.id === id ? latest : null;
      if (metadata.id !== id || metadata.contentId !== inputs.contentId || metadata.projectId !== inputs.projectId || detail.draft.kind !== "document"
        || detail.draft.title !== metadata.title || detail.draft.summary !== metadata.summary
        || (expected && JSON.stringify(expected) !== JSON.stringify(metadata))
        || await publicationDraftDigest(JSON.stringify(detail.draft)) !== metadata.source.draftDigest)
        throw new Error("The published copy could not be confirmed.");
      if (!alive.current || sequence !== reads.current) return;
      setOpen(false); setSnapshot({ draft: detail.draft, context: "publication", returnToReview: true, publication: metadata });
    } catch (failure) {
      if (!alive.current || sequence !== reads.current) return;
      if (failure instanceof ApiError && [401, 404].includes(failure.status)) {
        setSnapshot(null); setOpen(false); callbacks.current.onAccessLost();
      } else setError(contentError(failure));
    } finally { if (alive.current && sequence === reads.current) setReading(false); }
  }
  function share(copy?: DocumentPublication) {
    callbacks.current.boundary();
    setSharePublication(copy);
    setSnapshot(null);
    setOpen(false);
    setShareOpen(true);
  }
  const blocked = publication.blocked || reading || shareBusy;
  const toolbar = <div className="document-publication-editor-actions">
    <Button variant="neutral" disabled={!inputs.draft || !inputs.savedSafe() || blocked} onClick={() => preview(false)}>Preview Document</Button>
    <Button ref={trigger} disabled={blocked || !online || !inputs.connected || !inputs.savedSafe()} onClick={() => void review()}>Review &amp; publish</Button>
    <Button ref={shareTrigger} variant="neutral" disabled={blocked} onClick={() => share()}>Share Document</Button>
    {!open && publication.view.review && <Button variant="neutral" onClick={() => setOpen(true)}>Return to publication review · {publication.view.review.readiness.issues.length} issues</Button>}
    {!open && error && <p className="form-error" role="alert">{error}</p>}
  </div>;
  const dialog = <><DocumentPublicationDialog open={open} view={publication.view} preparing={publication.preparing || reading} online={online} readError={error}
    onClose={() => setOpen(false)} onReview={() => void review()} onPublish={() => void publication.publish()} onCheck={() => void publication.check()}
    onFix={fix} onPreview={() => preview(true)} onRead={id => void readCopy(id)} onShare={share} finalFocus={() => trigger.current} />
    <DocumentShareDialog open={shareOpen} contentId={inputs.contentId} projectId={inputs.projectId} publication={sharePublication}
      onClose={() => setShareOpen(false)} onBusyChange={setShareBusy} finalFocus={() => shareTrigger.current}
      onAccessLost={() => { setShareOpen(false); setSharePublication(undefined); setSnapshot(null); setOpen(false); callbacks.current.onAccessLost(); }} />
  </>;
  const reader = snapshot ? <Dialog open onOpenChange={next => { if (!next) returnFromReader(); }}>
    <DialogContent ref={readerPopup} className="document-reader-frame" showCloseButton={false}
      initialFocus={() => readerPopup.current?.querySelector<HTMLElement>(".document-reader-header h2") ?? null} finalFocus={() => trigger.current}>
    <DialogTitle className="sr-only">{snapshot.context === "draft-preview" ? "Private Draft preview" : "Private published copy"}</DialogTitle>
    <DialogDescription className="sr-only">Read this snapshot with Scroll, Slides, Contents and screenshot zoom. Return to the editor without changing the Document.</DialogDescription>
    <div className="document-reader-frame-header"><Brand /><Button variant="neutral" onClick={returnFromReader}>Back to editor</Button></div>
    {error && <p className="form-error" role="alert">{error}</p>}
    <DocumentReader draft={snapshot.draft} context={snapshot.context} publication={snapshot.publication} mediaUrl={mediaUrl} onMediaFailure={checkMediaAccess}
      onReview={snapshot.context === "draft-preview" ? () => { setSnapshot(null); void review(); } : undefined} />
    </DialogContent>
  </Dialog> : null;
  return { toolbar, dialog, reader, blocked };
}
