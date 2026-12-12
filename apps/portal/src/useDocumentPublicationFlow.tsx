import { canvasNode, revealDocumentNode, visibleDocumentNode } from "./document-position";
import { useEffect, useLayoutEffect, useRef, useState, type RefObject } from "react";
import { validateDocumentPublicationOperation, type DocumentDraft, type DocumentPublication, type DocumentPublicationDetail, type DocumentPublicationReviewIssue, type Draft } from "@ossie/shared";
import { IconButton } from "@ossie/ui/components/icon-button";
import { PreviewActionIcon, PublishActionIcon, ShareActionIcon } from "@ossie/ui/components/ossie-action-icons";
import { api, ApiError } from "./api";
import { contentError } from "./content-types";
import { DocumentPublicationDialog } from "./DocumentPublicationDialog";
import { DocumentShareDialog } from "./DocumentShareDialog";
import { PrivateDocumentReader } from "./PrivateDocumentReader";
import { publicationDraftDigest } from "./document-publication-source";
import { useDocumentPublication } from "./useDocumentPublication";
import type { Project } from "./projects-api";

type Snapshot = { initialNodeId?: string; draft: DocumentDraft; context: "draft-preview" | "publication"; returnToReview: boolean; publication?: DocumentPublication };
type Inputs = {
  contentId: string; projectId: string; generation: number; draft: DocumentDraft | null;
  editorHeading: RefObject<HTMLHeadingElement | null>;
  selectedNodeId?: string; onPreview?: () => void;
  showPreview?: boolean;
  editorBusy?: boolean;
  returnLabel?: string;
  connected: boolean; savedSafe: () => boolean; currentDraft: () => Draft | null;
  onAccessLost: () => void; onSelect: (id: string, issue?: DocumentPublicationReviewIssue) => void; boundary: () => void;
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
  const previewTrigger = useRef<HTMLButtonElement>(null);
  const readerReturnsToReview = useRef(false);
  const previewFocus = useRef<{ nodeId?: string; contentId: string; projectId: string; generation: number } | null>(null);
  const repairFocus = useRef<{ issue: DocumentPublicationReviewIssue; contentId: string; projectId: string; generation: number } | null>(null);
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
    if (!review) previewFocus.current = {
      nodeId: visibleDocumentNode(document.querySelector(".document-reader-frame .document-reader")),
      contentId: inputs.contentId, projectId: inputs.projectId, generation: inputs.generation };
    setSnapshot(null);
    if (review) setOpen(true);
  }
  useLayoutEffect(() => {
    const owner = previewFocus.current;
    if (!owner || snapshot || open || shareOpen) return;
    previewFocus.current = null;
    if (!alive.current || owner.contentId !== inputs.contentId || owner.projectId !== inputs.projectId || owner.generation !== inputs.generation) return;
    const node = owner.nodeId && canvasNode(owner.nodeId);
    if (node) {
      callbacks.current.onSelect(owner.nodeId!);
      node.focus({ preventScroll: true });
      revealDocumentNode(node);
      return;
    }
    const preview = previewTrigger.current;
    const visible = (element: HTMLElement | null) => element?.isConnected && element.getClientRects().length
      && getComputedStyle(element).visibility !== "hidden";
    const target = preview && !preview.disabled && preview.getAttribute("aria-disabled") !== "true" && visible(preview)
      ? preview : visible(callbacks.current.editorHeading.current) ? callbacks.current.editorHeading.current : null;
    // Reader replaces the editor DOM. Its Dialog cleanup resolves refs too early;
    // perform this one handoff after the editor's replacement refs are attached.
    target?.scrollIntoView({ block: "nearest" });
    if (target) {
      if (target !== preview) {
        target.dataset.previewReturnFocus = "";
        target.addEventListener("blur", () => { delete target.dataset.previewReturnFocus; }, { once: true });
      }
      const options = { preventScroll: true, focusVisible: true };
      target.focus(options);
    }
  }, [snapshot, open, shareOpen, inputs.contentId, inputs.projectId, inputs.generation]);
  async function review() {
    repairFocus.current = null;
    inputs.boundary(); setError(""); setOpen(true);
    await publication.review();
  }
  function preview(reviewed: boolean) {
    inputs.boundary();
    const draft = reviewed ? publication.view.review?.draft : inputs.currentDraft();
    if (!draft || draft.kind !== "document" || (!reviewed && !inputs.savedSafe())) return;
    setError(""); setOpen(false); readerReturnsToReview.current = reviewed;
    const initialNodeId = reviewed ? undefined : visibleDocumentNode(
      inputs.editorHeading.current?.closest(".document-draft-editor") ?? null, inputs.selectedNodeId);
    inputs.onPreview?.();
    setSnapshot({ initialNodeId, draft: structuredClone(draft), context: "draft-preview", returnToReview: reviewed });
  }
  function fix(issue: DocumentPublicationReviewIssue) {
    repairFocus.current = {issue,contentId:inputs.contentId,projectId:inputs.projectId,generation:inputs.generation};
    setOpen(false);
    const blockId = "blockId" in issue.location ? issue.location.blockId : null;
    inputs.onSelect(blockId ?? "draft", issue);
  }
  function returnReviewFocus() {
      const owner = repairFocus.current;
      if (!owner) return trigger.current;
      if (!alive.current || callbacks.current.contentId !== owner.contentId || callbacks.current.projectId !== owner.projectId || callbacks.current.generation !== owner.generation) return null;
      const {issue} = owner, blockId = "blockId" in issue.location ? issue.location.blockId : null;
      const block = blockId ? Array.from(document.querySelectorAll<HTMLElement>("[data-document-block-id]"))
        .find(node => node.dataset.documentBlockId === blockId) : null;
      // A non-substantive Draft may be truly empty or contain only supporting
      // blocks. Focus writing when empty, otherwise the first exact-gap action.
      const target = issue.code === "content-required" ? document.querySelector<HTMLElement>(".document-first-text [data-first-document-text]") ?? document.querySelector<HTMLElement>(".document-editor-canvas-gap button")
        : issue.location.field === "cover" ? document.querySelector<HTMLElement>("[data-cover-control]")
        : issue.code === "title-required" ? document.getElementById("draft-label-draft--title")
        // Screenshot repair starts from the selected Step's current menu owner,
        // which remains available when the protected original cannot load.
        : block?.querySelector<HTMLButtonElement>("button[data-document-screenshot-trigger]:not(:disabled)") ?? null;
      const destination = target ?? document.getElementById("draft-selected-heading");
      // Let the closing Dialog own its handoff instead of racing its delayed
      // focus restoration with animation frames. Its focus does not scroll.
      destination?.scrollIntoView({block:"center"});
      return destination;
  }
  async function readCopy(id: string) {
    const sequence = ++reads.current;
    setReading(true); setError("");
    try {
      const detail = await api<DocumentPublicationDetail>(`/api/contents/${encodeURIComponent(inputs.contentId)}/publications/${encodeURIComponent(id)}`);
      if (!alive.current || sequence !== reads.current) return;
      const metadata = validateDocumentPublicationOperation({ operationId: "00000000-0000-4000-8000-000000000000", publication: detail.publication }).publication;
      const confirmed = publication.view.operation?.publication;
      const expected = confirmed?.id === id ? confirmed : publication.view.review?.publications.find(copy => copy.id === id);
      if (metadata.id !== id || metadata.contentId !== inputs.contentId || metadata.projectId !== inputs.projectId || detail.draft.kind !== "document"
        || detail.draft.title !== metadata.title || detail.draft.summary !== metadata.summary
        || (expected && JSON.stringify(expected) !== JSON.stringify(metadata))
        || await publicationDraftDigest(JSON.stringify(detail.draft)) !== metadata.source.draftDigest)
        throw new Error("The published copy could not be confirmed.");
      if (!alive.current || sequence !== reads.current) return;
      readerReturnsToReview.current = true;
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
    {inputs.showPreview !== false && <IconButton ref={previewTrigger} label="Preview Document" variant="neutral" disabled={!inputs.draft || !inputs.savedSafe() || blocked} onClick={() => preview(false)}><PreviewActionIcon /></IconButton>}
    <IconButton ref={trigger} label="Publish" disabled={blocked || !online || !inputs.connected || !inputs.savedSafe()} onClick={() => void review()}><PublishActionIcon /></IconButton>
    <IconButton ref={shareTrigger} label="Share Document" variant="neutral" disabled={blocked || inputs.editorBusy} onClick={() => share()}><ShareActionIcon /></IconButton>
    {!open && error && <p className="form-error" role="alert">{error}</p>}
  </div>;
  const dialog = <><DocumentPublicationDialog open={open} view={publication.view} preparing={publication.preparing || reading} online={online} readError={error} returnLabel={inputs.returnLabel}
    onClose={() => { repairFocus.current = null; setOpen(false); }} onReview={() => void review()} onPublish={() => void publication.publish()} onCheck={() => void publication.check()}
    onFix={fix} onPreview={() => preview(true)} onRead={id => void readCopy(id)} onShare={share} finalFocus={returnReviewFocus} />
    <DocumentShareDialog open={shareOpen} contentId={inputs.contentId} projectId={inputs.projectId} publication={sharePublication}
      onClose={() => setShareOpen(false)} onBusyChange={setShareBusy} finalFocus={() => shareTrigger.current}
      onAccessLost={() => { setShareOpen(false); setSharePublication(undefined); setSnapshot(null); setOpen(false); callbacks.current.onAccessLost(); }} />
  </>;
  const reader = snapshot ? <PrivateDocumentReader contentId={inputs.contentId} projectId={inputs.projectId}
    initialNodeId={snapshot.initialNodeId} draft={snapshot.draft} context={snapshot.context} publication={snapshot.publication} returnLabel={snapshot.returnToReview ? "Back to review" : inputs.returnLabel}
    publicationAppearance={snapshot.context === "publication" || snapshot.returnToReview} error={error}
    mediaUrl={mediaUrl} onMediaFailure={checkMediaAccess} onClose={returnFromReader} finalFocus={() => alive.current && readerReturnsToReview.current && trigger.current?.isConnected ? trigger.current : false}
    onAccessLost={() => { setSnapshot(null); setOpen(false); callbacks.current.onAccessLost(); }}
    onReview={snapshot.context === "draft-preview" ? () => { readerReturnsToReview.current = true; setSnapshot(null); void review(); } : undefined} /> : null;
  return { toolbar, dialog, reader, blocked, overlayOpen: open || shareOpen || !!snapshot };
}
