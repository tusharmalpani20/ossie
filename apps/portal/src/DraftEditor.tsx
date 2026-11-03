import { preserveDraftHistoryFocus } from "./draft-history-focus";
import { useDraftReconnectFocus } from "./draft-reconnect-focus";
import { useStepScreenshotCaptureReturn } from "./useStepScreenshotCaptureReturn";
import { DocumentEditorPresence } from "./DocumentEditorPresence";
import { DraftEditorHeader } from "./DraftEditorHeader";
import { useDraftCapturePreparation } from "./useDraftCapturePreparation";
import { useDocumentCanvasDrag } from "./DocumentCanvasDrag";
import { documentBlockPlacement } from "@ossie/shared";
import { DocumentBlockActions, DocumentBlockActionIcon, DocumentSectionActions } from "./DocumentBlockActions";
import { DocumentScreenshotActions, type DocumentScreenshotAction } from "./DocumentScreenshotActions";
import { DocumentCanvasLabel } from "./DocumentCanvasLabel";
import { adjacentBlockMove, adjacentSectionMove } from "./document-move-targets";
import { DocumentContents } from "./DocumentContents";
import { DocumentEditorCanvas } from "./DocumentEditorCanvas";
import { DocumentEditorDraftFields } from "./DocumentEditorDraftFields";
import { DraftEditorInspector } from "./DraftEditorInspector";
import { DocumentInsertionMenu } from "./DocumentInsertionMenu";
import { DraftCaptureBatchHistoryStatus } from "./DraftCaptureBatchHistoryStatus";
import { useDraftBlockDuplication } from "./useDraftBlockDuplication";
import { DraftCoverEditor } from "./DraftCoverEditor";
import { DraftIconEditor } from "./DraftIconEditor";
import { useDraftIcon } from "./useDraftIcon";
import { useDraftCover } from "./useDraftCover";
import { DraftMetadataEditor } from "./DraftMetadataEditor";
import { useDraftMetadata } from "./useDraftMetadata";
import { useDraftStepSource } from "./useDraftStepSource";
import { documentBlockKindName } from "./document-block-duplication-review";
import { useDraftBlockDeletions } from "./useDraftBlockDeletions";
import { DraftSelectedBodyEditor } from "./DraftSelectedBodyEditor";
import { DraftSelectedBlockPreview } from "./DraftSelectedBlockPreview";
import { useDraftGifCreation } from "./useDraftGifCreation";
import { useDraftMediaFailure } from "./useDraftMediaFailure";
import { navigate } from "./navigation";
import { useDraftDividerCreation } from "./useDraftDividerCreation";
import { DocumentInsertionActions } from "./DocumentInsertionActions";
import { useDraftCalloutCreation } from "./useDraftCalloutCreation";
import { documentBlockName } from "./document-block-name";
import { useDraftHeaderCreation } from "./useDraftHeaderCreation";
import { useDraftStepCreation } from "./useDraftStepCreation";
import { useEffect, useRef, useState } from "react";
import type { StepScreenshotCaptureReturn, DocumentBlockPlacement } from "@ossie/shared";
import { useDraftSectionCreation } from "./useDraftSectionCreation";
import { useDraftSectionDeletion } from "./useDraftSectionDeletion";
import { DocumentSectionMoveDialog } from "./DocumentSectionMoveDialog";
import { DocumentMoveDialog } from "./DocumentMoveDialog";
import { EmptyStateIllustration } from "@ossie/ui/components/empty-state-illustration";
import { Button } from "@ossie/ui/components/button";
import { IconButton } from "@ossie/ui/components/icon-button";
import { BackActionIcon, DocumentSettingsActionIcon } from "@ossie/ui/components/ossie-action-icons";
import { Dialog, DialogContent, DialogTitle, DialogDescription } from "@ossie/ui/components/dialog";
import { DraftLabelFields } from "./DraftLabelFields";
import { StepSourceLinkEditor } from "./StepSourceLinkEditor";
import { VirtualList } from "@ossie/ui/components/virtual-list";
import { beforeNavigateEvent } from "./navigation";
import type { ContentReceipt } from "./content-types";
import { labelKey, useDraftCollaboration } from "./useDraftCollaboration";
import "./draft-editor.css";
import { groups, type Field } from "./draft-editor-fields";
import { useDraftScreenshotFlow } from "./useDraftScreenshotFlow";
import { DraftScreenshotPanel } from "./DraftScreenshotPanel";
import { DemoDraftEditor } from "./DemoDraftEditor";
import { useDocumentPublicationFlow } from "./useDocumentPublicationFlow";

type DraftEditorProps = {
  receipt: ContentReceipt;
  actorUserId: string;
  onBack: () => void;
  onAccessLost: () => void;
  onHistory?: () => void;
  onDelete?: (invoker: HTMLButtonElement) => void;
  onDuplicate?: (invoker: HTMLButtonElement) => void;
  lifecycleOpen?: boolean; screenshotCaptureReturn?: StepScreenshotCaptureReturn;
};
export function DraftEditor(props: DraftEditorProps) {
  return props.receipt.content.kind === "demo" ? <DemoDraftEditor {...props} /> : <DocumentDraftEditor {...props} />;
}

function DocumentDraftEditor({
  receipt, actorUserId,
  onBack,
  onAccessLost,
  lifecycleOpen = false, screenshotCaptureReturn,
}: DraftEditorProps) {
  const collaboration = useDraftCollaboration(receipt, onAccessLost, actorUserId);
  const mediaFailure = useDraftMediaFailure({ actorUserId, content: receipt.content, onAccessLost });
  const source = useDraftStepSource(collaboration);
  const metadata = useDraftMetadata(collaboration, { scopeKey: `${actorUserId}:${receipt.content.projectId}` });
  const cover = useDraftCover(collaboration, { scopeKey: `${actorUserId}:${receipt.content.projectId}` });
  const icon = useDraftIcon(collaboration, { scopeKey: `${actorUserId}:${receipt.content.projectId}` });
  const lifecycleOpenRef = useRef(lifecycleOpen); lifecycleOpenRef.current = lifecycleOpen;
  const [moveSection, setMoveSection] = useState<string | null>(null);
  const [sectionNotice, setSectionNotice] = useState("");
  const [moveBlock, setMoveBlock] = useState<string | null>(null);
  const [imageRequest, setImageRequest] = useState<{ id: string; action: DocumentScreenshotAction } | null>(null);
  const [historyDirection, setHistoryDirection] = useState<"undo" | "redo">(
    "undo",
  );
  const moving =
    lifecycleOpen || collaboration.captureBatch.pending || collaboration.captureBatch.unknown || collaboration.redaction.pending || collaboration.redaction.unknown ||
    collaboration.attachment.pending || collaboration.attachment.unknown ||
    collaboration.removal.pending || collaboration.removal.unknown ||
    collaboration.replacement.pending ||
    collaboration.replacement.unknown || collaboration.annotation.pending ||
    collaboration.annotation.unknown ||
    collaboration.move.pending ||
    collaboration.move.unknown ||
    collaboration.gif.pending || collaboration.gif.unknown ||
    collaboration.divider.pending || collaboration.divider.unknown ||
    collaboration.header.pending || collaboration.header.unknown ||
    collaboration.callout.pending || collaboration.callout.unknown ||
    collaboration.step.pending || collaboration.step.unknown ||
    collaboration.text.pending ||
    collaboration.text.unknown ||
    collaboration.sectionMove.pending ||
    collaboration.sectionMove.unknown ||
    collaboration.sectionCreation.pending ||
    collaboration.sectionCreation.unknown ||
    collaboration.historyBusy;
  const [outlineOpen, setOutlineOpen] = useState(false);
  const [inspectorOpen, setInspectorOpen] = useState(false);
  const inspectorTrigger = useRef<HTMLButtonElement>(null);
  const [focusInserted, setFocusInserted] = useState<string | null>(null);
  const [createdTitle, setCreatedTitle] = useState<string | null>(null);
  const [imageFailed, setImageFailed] = useState(false);
  const [imageRetry, setImageRetry] = useState(0);
  const [selected, setSelected] = useState("draft");
  const [proposals, setProposals] = useState<Record<string, string>>({});
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [discard, setDiscard] = useState(false);
  const [notice, setNotice] = useState("");
  async function runHistory(direction: "undo" | "redo") {
    const finishFocus = preserveDraftHistoryFocus(direction);
    try {
      setNotice("");
      setSectionNotice("");
      const message = await collaboration.runHistory(direction);
      if (message) setSectionNotice(message);
    } finally { finishFocus(); }
  }
  const [insertionProposal, setInsertionProposal] = useState<string | null>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const reconnectVisible = (!collaboration.connected || !!collaboration.error || collaboration.pendingRecovery) && !collaboration.stale;
  const rememberRetryFocus = useDraftReconnectFocus(collaboration.reconnectScope, reconnectVisible, !collaboration.stale && metadata.isCurrentScope());
  const screenshotFlow = useDraftScreenshotFlow({
    receipt, collaboration, onAccessLost,
    onNotice: setNotice, onSelect: setSelected, editorHeading: heading,
  });
  const {
    annotationTrigger, replacementTrigger, removalTrigger,
    attachmentTrigger, screenshotHeading,
  } = screenshotFlow;
  const unresolved =
    moving ||
    source.pending || metadata.pending || cover.pending || icon.pending ||
    Object.keys(proposals).length > 0 ||
    collaboration.pending > 0 ||
    collaboration.stale ||
    collaboration.invalidLabels;
  const guarded = useRef(unresolved);
  guarded.current = unresolved;
  useEffect(() => {
    heading.current?.focus();
    const guard = (event: Event) => {
      if (lifecycleOpenRef.current) return;
      collaboration.boundary();
      if (guarded.current || (source.hasProposals() || metadata.hasProposals() || cover.hasProposals() || icon.hasProposals()) || collaboration.hasUnconfirmedChanges()) {
        event.preventDefault();
        setNotice(
          "Your changes are not confirmed. Correct incomplete content and reconnect before leaving.",
        );
      }
    };
    const unload = (event: BeforeUnloadEvent) => {
      if (lifecycleOpenRef.current) return;
      if (guarded.current || (source.hasProposals() || metadata.hasProposals() || cover.hasProposals() || icon.hasProposals()) || collaboration.hasUnconfirmedChanges()) {
        event.preventDefault();
        event.returnValue = "";
      }
    };
    window.addEventListener(beforeNavigateEvent, guard);
    window.addEventListener("beforeunload", unload);
    return () => {
      window.removeEventListener(beforeNavigateEvent, guard);
      window.removeEventListener("beforeunload", unload);
    };
  }, []);
  const all = collaboration.draft ? groups(collaboration.draft) : [];
  const active = all.find((group) => group.id === selected) ?? all[0];
  useEffect(() => {
    if (active && selected !== active.id) setSelected(active.id);
  }, [active?.id, selected]);
  const ready = !!collaboration.draft;
  const body = active?.blockId && active.headerTitle === undefined && !active.divider && !active.gif
    ? collaboration.bodyBinding(active.blockId)
    : null;
  const documentDraft = collaboration.draft?.kind === "document" ? collaboration.draft : null;
  const publication = useDocumentPublicationFlow({
    contentId: receipt.content.id, projectId: receipt.content.projectId, editorHeading: heading,
    generation: receipt.content.generation, draft: documentDraft,
    connected: collaboration.connected, currentDraft: collaboration.currentDraft,
    savedSafe: () => !(source.hasProposals() || metadata.hasProposals() || cover.hasProposals() || icon.hasProposals()) && !unresolved && collaboration.synced && !collaboration.error &&
      !collaboration.hasUnconfirmedChanges(),
    onAccessLost, onSelect: (id, issue) => { if (id === "draft" && issue?.code !== "content-required" && issue?.code !== "title-required") selectDetails(id); else { setSelected(id); setInspectorOpen(false); } }, boundary: collaboration.boundary,
  });
  guarded.current = unresolved || publication.blocked;
  const sectionCreation = useDraftSectionCreation({
    draft: documentDraft, activeId: active?.id, state: collaboration.sectionCreation,
    stale: collaboration.stale, create: collaboration.createSection,
    check: collaboration.checkSectionCreation, review: collaboration.reviewSectionCreation,
    onSelect: id => { selectDetails(id); setInspectorOpen(true); setCreatedTitle(id); }, onNotice: setSectionNotice,
  });
  const sectionDeletion = useDraftSectionDeletion({
    draft: documentDraft, activeId: active?.id, projectId: receipt.content.projectId,
    state: collaboration.sectionCreation, stale: collaboration.stale,
    prepare: collaboration.reviewSectionDeletion, remove: collaboration.deleteSection,
    check: collaboration.checkSectionCreation, review: collaboration.reviewSectionCreation,
    onSelect: setSelected, onNotice: setSectionNotice,
  });
  const stepCreation = useDraftStepCreation({
    draft: documentDraft, activeId: active?.id, state: collaboration.step,
    stale: collaboration.stale, create: collaboration.createStep,
    check: collaboration.checkStep, review: collaboration.reviewStep,
    onSelect: id => { selectDetails(id); setInspectorOpen(true); setCreatedTitle(id); }, onNotice: setSectionNotice,
  });
  const headerCreation = useDraftHeaderCreation({
    draft: documentDraft, activeId: active?.id, state: collaboration.header,
    stale: collaboration.stale, create: collaboration.createHeader,
    check: collaboration.checkHeader, review: collaboration.reviewHeader,
    onSelect: id => { selectDetails(id); setInspectorOpen(true); setCreatedTitle(id); }, onNotice: setSectionNotice,
  });
  const dividerCreation = useDraftDividerCreation({
    draft: documentDraft, activeId: active?.id, state: collaboration.divider,
    stale: collaboration.stale, create: collaboration.createDivider,
    check: collaboration.checkDivider, review: collaboration.reviewDivider,
    onSelect: setSelected, onNotice: setSectionNotice,
  });
  const gifCreation = useDraftGifCreation({
    draft: documentDraft, activeId: active?.id, state: collaboration.gif,
    stale: collaboration.stale, create: collaboration.createGif,
    check: collaboration.checkGif, review: collaboration.reviewGif,
    projectId: receipt.content.projectId, onSelect: setSelected, onNotice: setSectionNotice,
    onLibrary: () => navigate(`/projects/${receipt.content.projectId}?view=media`),
    onFailure: mediaFailure,
  });
  const calloutCreation = useDraftCalloutCreation({
    draft: documentDraft, activeId: active?.id, state: collaboration.callout, stale: collaboration.stale,
    create: collaboration.createCallout, check: collaboration.checkCallout,
    review: collaboration.reviewCallout,
    onSelect: setSelected, onFocus: setFocusInserted, onNotice: setSectionNotice,
  });
  const { stepDeletion, textDeletion, calloutDeletion, headerDeletion, gifDeletion, dividerDeletion } = useDraftBlockDeletions({
    draft: documentDraft, activeId: active?.id, projectId: receipt.content.projectId,
    collaboration, onSelect: setSelected, onNotice: setSectionNotice,
  });
  const blockDuplication = useDraftBlockDuplication({
    draft: documentDraft, activeId: active?.id, projectId: receipt.content.projectId, contentId: receipt.content.id, collaboration,
    onSelect: id => { setSelected(id); setFocusInserted(id); }, onNotice: setSectionNotice, onAccessLost,
  });
  const otherStagedDialog = blockDuplication.isOpen || !!moveSection || !!moveBlock || discard || outlineOpen ||
    sectionCreation.isOpen || stepCreation.isOpen || headerCreation.isOpen ||
    dividerCreation.isOpen || gifCreation.isOpen || calloutCreation.isOpen ||
    [sectionDeletion, stepDeletion, textDeletion, calloutDeletion, headerDeletion, gifDeletion, dividerDeletion]
      .some(flow => flow.isOpen || flow.preparing);
  const { workflow: captureHandoff, step: screenshotCapture } = useDraftCapturePreparation({ actorUserId, organizationId: receipt.content.organizationId, activeId: active?.blockId, getIdentity: collaboration.getStepScreenshotCaptureIdentity,
    scope: { origin: window.location.origin, projectId: receipt.content.projectId, contentId: receipt.content.id, generation: receipt.content.generation },
    scopeKey: `${actorUserId}:${receipt.content.projectId}:${receipt.content.id}:${receipt.content.generation}:${collaboration.getMetadata()?.roomIdentity ?? "unavailable"}`, draft: documentDraft,
    allowed: ready && !unresolved && !otherStagedDialog && !publication.overlayOpen && !publication.blocked && !screenshotFlow.preparing && collaboration.sourceReady && !collaboration.error,
    canPrepare: () => collaboration.sourceReady && !collaboration.hasUnconfirmedChanges() && !(source.hasProposals() || metadata.hasProposals() || cover.hasProposals() || icon.hasProposals()), boundary: collaboration.boundary, onAccessLost });
  const captureReturnView = useStepScreenshotCaptureReturn({ request: screenshotCaptureReturn, receipt, actorUserId, collaboration, flow: screenshotFlow, allowed: ready && !unresolved && !otherStagedDialog && !publication.overlayOpen && !publication.blocked && collaboration.sourceReady && !collaboration.error,
    canPrepare: () => collaboration.sourceReady && !collaboration.hasUnconfirmedChanges() && !(source.hasProposals() || metadata.hasProposals() || cover.hasProposals() || icon.hasProposals()), onSelect: setSelected, onAccessLost });
  const stagedDialog = otherStagedDialog || captureHandoff.isOpen || screenshotCapture.isOpen;
  const insertionDisabled = unresolved || !collaboration.connected || !collaboration.synced;
  const orderingUnavailable = unresolved || !ready || !collaboration.connected || !collaboration.synced ||
    !!collaboration.error || publication.blocked || publication.overlayOpen || screenshotFlow.preparing || (source.hasProposals() || metadata.hasProposals() || cover.hasProposals() || icon.hasProposals());
  const orderingReady = useRef(false); orderingReady.current = !orderingUnavailable;
  const beginOrdering = () => {
    collaboration.boundary();
    return orderingReady.current && !(source.hasProposals() || metadata.hasProposals() || cover.hasProposals() || icon.hasProposals()) && !collaboration.hasUnconfirmedChanges();
  };
  const canvasDrag = useDocumentCanvasDrag({ draft: documentDraft, disabled: orderingUnavailable || stagedDialog || lifecycleOpen,
    scopeKey: `${actorUserId}:${receipt.content.id}:${receipt.content.generation}`, onGestureStart: beginOrdering,
    onChoose: (blockId, snapshot, destination) => {
      if (!beginOrdering() || stagedDialog) return;
      collaboration.reviewMove();
      setSectionNotice("");
      void collaboration.moveBlock({ blockId, source: documentBlockPlacement(snapshot, blockId), destination })
        .then(() => setSectionNotice("Block moved. Your Undo can restore its position."))
        .catch(reason => setSectionNotice(reason instanceof Error ? reason.message : "The block could not be moved."));
    },
  });
  const selectedBlock = documentDraft?.sections.flatMap(section => section.blocks).find(block => block.id === active?.blockId);
  const selectedStep = selectedBlock?.type === "step" ? selectedBlock : undefined;
  const sourceDisabled = moving || collaboration.stale || collaboration.invalidLabels || collaboration.pending > 0 ||
    Object.keys(proposals).length > 0 || !collaboration.connected || !collaboration.synced || !!collaboration.error ||
    stagedDialog || publication.overlayOpen || publication.blocked || screenshotFlow.preparing;
  const coverBlocked = sourceDisabled || source.pending || metadata.pending || icon.pending;
  const iconBlocked = sourceDisabled || source.pending || metadata.pending || cover.pending;
  const metadataBlocked = sourceDisabled || source.pending || cover.pending || icon.pending;
  const addSection = (anchor: DocumentBlockPlacement) => {
    if (!beginOrdering()) return;
    sectionCreation.open(anchor.sectionId);
  };
  const openStep = (anchor: DocumentBlockPlacement) => { collaboration.boundary(); stepCreation.open(anchor); };
  const openGif = (anchor: DocumentBlockPlacement) => { collaboration.boundary(); gifCreation.open(anchor); };
  const openDivider = (anchor: DocumentBlockPlacement) => { collaboration.boundary(); dividerCreation.open(anchor); };
  const openHeader = (anchor: DocumentBlockPlacement) => { collaboration.boundary(); headerCreation.open(anchor); };
  const openCallout = (type: "tip" | "alert", anchor: DocumentBlockPlacement) => {
    collaboration.boundary(); calloutCreation.open(type, anchor);
  };
  const emptyDocument = !!documentDraft && documentDraft.sections.every(section => !section.blocks.length);
  const blankSection =
    documentDraft?.sections.find(
      (section) => section.id === active?.id && !section.blocks.length,
    ) ?? documentDraft?.sections.find((section) => !section.blocks.length);
  useEffect(() => {
    setImageFailed(false);
    setImageRetry(0);
  }, [active?.id, active?.assetId]);
  function addText(anchor: DocumentBlockPlacement) {
    const section = documentDraft?.sections.find(
      (section) => section.id === anchor.sectionId,
    );
    const blockName = (id: string) => {
      const index = section?.blocks.findIndex((block) => block.id === id) ?? -1;
      const block = section?.blocks[index];
      return block ? `“${documentBlockName(block)}”` : "the reviewed block";
    };
    const gap =
      anchor.previousBlockId === null
        ? `at the start${anchor.nextBlockId ? ` before ${blockName(anchor.nextBlockId)}` : " as its first block"}`
        : `after ${blockName(anchor.previousBlockId)}${anchor.nextBlockId === null ? " at the end" : ` and before ${blockName(anchor.nextBlockId)}`}`;
    // Keep the clicked labels, rather than relabeling the proposal after a peer move.
    setInsertionProposal(
      `Proposed Text insertion ${gap} in ${section?.title ? `“${section.title}”` : "the selected Section"}.`,
    );
    setNotice("");
    void collaboration
      .insertText(anchor)
      .then((id) => {
        setSelected(id);
        setFocusInserted(id);
      })
      .catch((reason) => {
        setNotice(
          reason instanceof Error
            ? reason.message
            : "The Text block could not be inserted. Review the current position before trying again.",
        );
      })
      .finally(() => setInsertionProposal(null));
  }
  function selectCanvas(id: string, focusBody = true) {
    collaboration.focus(null); setSelected(id); setFocusInserted(focusBody ? id : null); setCreatedTitle(null);
    setOutlineOpen(false); setInspectorOpen(false);
  }
  function moveAdjacent(id: string, direction: -1 | 1, section = false) {
    if (!documentDraft || stagedDialog || !beginOrdering()) return;
    const proposal = section ? adjacentSectionMove(documentDraft, id, direction) : adjacentBlockMove(documentDraft, id, direction);
    if (!proposal) return;
    setSectionNotice("");
    if ("blockId" in proposal) collaboration.reviewMove(); else collaboration.reviewSectionMove();
    void ("blockId" in proposal ? collaboration.moveBlock(proposal) : collaboration.moveSection(proposal))
      .then(() => setSectionNotice(`${section ? "Section" : "Block"} moved.`))
      .catch(reason => setSectionNotice(reason instanceof Error ? reason.message : "The move failed."));
  }
  function canvasLabel(id: string) {
    const target = all.find(group => group.id === id);
    if (!target || (inspectorOpen && active?.id === id)) return null;
    return <DocumentCanvasLabel fields={target.fields.filter(field => field.path.field === "title")} proposals={proposals} errors={errors}
      disabled={collaboration.stale || moving || stagedDialog || publication.overlayOpen} getValue={collaboration.getLabelValue}
      focus={collaboration.focus} edit={edit} onSelect={() => { setSelected(id); setFocusInserted(null); setInspectorOpen(false); }} />;
  }
  function deleteCanvasBlock(block: import("@ossie/shared").DocumentBlock) {
    if (insertionDisabled || stagedDialog || publication.blocked || publication.overlayOpen) return;
    collaboration.boundary();
    const flow = block.type === "step" ? stepDeletion : block.type === "text" ? textDeletion :
      block.type === "header" ? headerDeletion : block.type === "divider" ? dividerDeletion :
      block.type === "gif" ? gifDeletion : calloutDeletion;
    void flow.open(block.id);
  }
  function moveCanvasBlock(id: string) {
    if (stagedDialog || !beginOrdering()) return;
    collaboration.reviewMove(); setMoveBlock(id);
  }
  useEffect(() => {
    if (!imageRequest || active?.id !== imageRequest.id) return;
    setImageRequest(null);
    if (insertionDisabled || stagedDialog || publication.blocked || publication.overlayOpen) return;
    if (imageRequest.action === "capture") screenshotCapture.open();
    else screenshotFlow.open(active, unresolved, imageRequest.action);
  }, [imageRequest, active?.id]);
  function selectDetails(id: string) {
    collaboration.focus(null); setSelected(id); setFocusInserted(null); setCreatedTitle(null);
    setOutlineOpen(false); setInspectorOpen(id === "draft" || window.matchMedia("(max-width: 1049px)").matches);
  }
  useEffect(() => {
    if (stagedDialog || publication.overlayOpen || screenshotFlow.preparing || lifecycleOpen) setInspectorOpen(false);
  }, [stagedDialog, publication.overlayOpen, screenshotFlow.preparing, lifecycleOpen]);
  const outline = (
    <VirtualList
      items={all}
      getKey={(group) => group.id}
      resetKey={receipt.content.id}
      label="Draft contents"
      total={all.length}
      renderItem={(group) => (
        <button
          className="content-outline-item"
          aria-current={group.id === active?.id ? "true" : undefined}
          onClick={() => {
            selectDetails(group.id);
            requestAnimationFrame(() => {
              const selector = group.id === "draft" ? '.document-editor-canvas-header' : `[data-document-block-id="${CSS.escape(group.id)}"], [data-canvas-section="${CSS.escape(group.id)}"]`;
              document.querySelector<HTMLElement>(selector)?.scrollIntoView({ block: "center" });
            });
          }}
        >
          {group.title}
        </button>
      )}
    />
  );
  const status = lifecycleOpen ? "Saved Document review open · Editing paused" : collaboration.stale
    ? "Draft generation changed · Local proposals retained"
    : screenshotFlow.preparing
      ? "Preparing screenshot review · Wait before deleting this Document"
    : moving
      ? collaboration.captureBatch.pending || collaboration.captureBatch.unknown
        ? "Capture history awaiting confirmation · Editing paused"
        : collaboration.gif.pending || collaboration.gif.unknown
        ? gifDeletion.preparing ? "Reviewing GIF position" : "GIF change awaiting confirmation"
        : collaboration.divider.pending || collaboration.divider.unknown
        ? dividerDeletion.preparing ? "Reviewing Divider position" : "Divider change awaiting confirmation"
        : collaboration.header.pending || collaboration.header.unknown
          ? headerDeletion.preparing ? "Reviewing Header" : "Header change awaiting confirmation"
          : collaboration.callout.pending || collaboration.callout.unknown
            ? calloutDeletion.preparing ? "Reviewing Tip or Alert" : "Tip or Alert change awaiting confirmation · Editing paused"
            : collaboration.step.pending || collaboration.step.unknown
              ? "Step change awaiting confirmation · Editing paused"
              : collaboration.redaction.pending || collaboration.redaction.unknown
                ? "True Redaction awaiting confirmation · Editing paused"
                : collaboration.attachment.pending || collaboration.attachment.unknown
                  ? "Screenshot attachment awaiting confirmation · Editing paused"
                  : collaboration.removal.pending || collaboration.removal.unknown
                    ? "Screenshot removal awaiting confirmation · Editing paused"
                    : collaboration.replacement.pending || collaboration.replacement.unknown
                      ? "Screenshot replacement awaiting confirmation · Editing paused"
                      : collaboration.annotation.pending || collaboration.annotation.unknown
                        ? "Annotation action awaiting confirmation · Editing paused"
                        : collaboration.text.pending || collaboration.text.unknown
                          ? "Text change awaiting confirmation · Editing paused"
                          : collaboration.sectionCreation.pending ||
                            collaboration.sectionCreation.unknown
                            ? "Section change awaiting confirmation · Editing paused"
                            : collaboration.sectionMove.pending ||
                              collaboration.sectionMove.unknown
                              ? "Section move awaiting confirmation · Editing paused"
                              : "Move awaiting confirmation · Editing paused"
      : collaboration.gif.error || collaboration.divider.error || collaboration.header.error || collaboration.callout.error || collaboration.step.error || collaboration.redaction.error || collaboration.attachment.error || collaboration.removal.error || collaboration.replacement.error || collaboration.annotation.error || collaboration.move.error ||
        collaboration.sectionMove.error ||
        collaboration.sectionCreation.error ||
        collaboration.text.error ||
        collaboration.historyUnavailable
        ? "Draft action not applied · Review before retrying"
        : icon.pending ? "Unapplied icon · Not saved"
        : cover.pending ? "Unapplied cover · Not saved"
        : metadata.pending ? "Unapplied Document metadata · Not saved"
        : source.pending ? "Unapplied source link · Not saved"
        : Object.keys(proposals).length
          ? "Incomplete labels · Not saved"
          : collaboration.error
            ? "Sync unconfirmed · Check connection"
            : !collaboration.connected
              ? ready
                ? "Disconnected · Sync unconfirmed"
                : "Connecting…"
              : !collaboration.synced
                ? "Syncing Draft…"
                : collaboration.pending
                  ? "Saving…"
                  : "All changes saved";
  function edit(field: Field, value: string) {
    const key = labelKey(field.path);
    setNotice("");
    setProposals((previous) => ({ ...previous, [key]: value }));
    try {
      if (!collaboration.edit(field.path, value)) {
        setErrors((previous) => ({
          ...previous,
          [key]:
            "Editing is temporarily unavailable. Your proposal remains here; wait for the current action to resolve.",
        }));
        return;
      }
      setProposals((previous) => {
        const next = { ...previous };
        delete next[key];
        return next;
      });
      setErrors((previous) => {
        const next = { ...previous };
        delete next[key];
        return next;
      });
    } catch {
      setErrors((previous) => ({
        ...previous,
        [key]: `${field.label} ${field.optional ? "must contain" : "requires"} ${field.optional ? "no more than" : "1–"}${field.maximum} characters${field.optional ? "." : " and cannot be blank."}`,
      }));
    }
  }
  if (captureReturnView) return captureReturnView;
  if (screenshotFlow.view) return screenshotFlow.view;
  if (publication.reader) return publication.reader;
  return (
    <section className="draft-editor document-draft-editor">
      <DraftEditorHeader kind="document" title={documentDraft?.title ?? receipt.draft.title} heading={heading}
        status={<div className="draft-editor-status document-save-status" role="status" aria-live="polite">
          <strong>{status}</strong>
          {collaboration.pendingRecovery && <span>Changes still need server confirmation.</span>}
          {reconnectVisible && <Button variant="neutral" onClick={event => {
            rememberRetryFocus(event.currentTarget);
            collaboration.retry();
          }}>Reconnect &amp; check</Button>}
        </div>}
        presence={<DocumentEditorPresence people={collaboration.presence} connected={collaboration.connected && collaboration.synced}
          undo={collaboration.undo} redo={collaboration.redo}
          blocked={moving || !ready || collaboration.stale || Object.keys(proposals).length > 0 || source.pending || metadata.pending || cover.pending || icon.pending}
          onUndo={() => {
            if (source.hasProposals() || metadata.hasProposals() || cover.hasProposals() || icon.hasProposals()) return;
            setHistoryDirection("undo"); void runHistory("undo");
          }}
          onRedo={() => {
            if (source.hasProposals() || metadata.hasProposals() || cover.hasProposals() || icon.hasProposals()) return;
            setHistoryDirection("redo"); void runHistory("redo");
          }} />}>

        <IconButton variant="neutral" label="Back to saved Draft" disabled={unresolved || publication.blocked} onClick={onBack}><BackActionIcon /></IconButton>
        <IconButton ref={inspectorTrigger} variant="neutral" label="Document settings" disabled={!ready || stagedDialog || publication.overlayOpen || lifecycleOpen} onClick={() => selectDetails("draft")}><DocumentSettingsActionIcon /></IconButton>
        {!emptyDocument && <DocumentContents open={outlineOpen} onOpenChange={setOutlineOpen} disabled={!ready || stagedDialog || publication.overlayOpen || lifecycleOpen}>{outline}</DocumentContents>}
        {publication.toolbar}
      </DraftEditorHeader>
      {publication.dialog}
      {collaboration.gif.unknown && ((!gifCreation.isOpen && !gifDeletion.isOpen && !(blockDuplication.isOpen && blockDuplication.kind === "gif")) || collaboration.stale) && (
        <Button variant="neutral" disabled={collaboration.gif.pending} onClick={() => void collaboration.checkGif()}>Check GIF change status</Button>
      )}
      {collaboration.gif.error && ((!gifCreation.isOpen && !gifDeletion.isOpen && !(blockDuplication.isOpen && blockDuplication.kind === "gif")) || collaboration.stale) && !collaboration.gif.unknown && !collaboration.historyUnavailable && (
        <p className="form-error" role="alert">{collaboration.gif.error}</p>
      )}
      {collaboration.divider.unknown && ((!dividerCreation.isOpen && !dividerDeletion.isOpen && !(blockDuplication.isOpen && blockDuplication.kind === "divider")) || collaboration.stale) && (
        <Button variant="neutral" disabled={collaboration.divider.pending} onClick={() => void collaboration.checkDivider()}>Check Divider change status</Button>
      )}
      {collaboration.divider.error && ((!dividerCreation.isOpen && !dividerDeletion.isOpen && !(blockDuplication.isOpen && blockDuplication.kind === "divider")) || collaboration.stale) && !collaboration.divider.unknown && !collaboration.historyUnavailable && (
        <p className="form-error" role="alert">{collaboration.divider.error}</p>
      )}
      {collaboration.header.unknown && ((!headerCreation.isOpen && !headerDeletion.isOpen && !(blockDuplication.isOpen && blockDuplication.kind === "header")) || collaboration.stale) && (
        <Button variant="neutral" disabled={collaboration.header.pending} onClick={() => void collaboration.checkHeader()}>Check Header change status</Button>
      )}
      {collaboration.header.error && ((!headerCreation.isOpen && !headerDeletion.isOpen && !(blockDuplication.isOpen && blockDuplication.kind === "header")) || collaboration.stale) && !collaboration.header.unknown && !collaboration.historyUnavailable && (
        <p className="form-error" role="alert">{collaboration.header.error}</p>
      )}
      {collaboration.callout.unknown && ((!calloutCreation.isOpen && !calloutDeletion.isOpen && !(blockDuplication.isOpen && blockDuplication.kind === "tip" || blockDuplication.isOpen && blockDuplication.kind === "alert")) || collaboration.stale) && (
        <Button variant="neutral" disabled={collaboration.callout.pending}
          onClick={() => void collaboration.checkCallout()}>Check callout insertion status</Button>
      )}
      {collaboration.callout.error && ((!calloutCreation.isOpen && !calloutDeletion.isOpen && !(blockDuplication.isOpen && blockDuplication.kind === "tip" || blockDuplication.isOpen && blockDuplication.kind === "alert")) || collaboration.stale) &&
        !collaboration.callout.unknown && !collaboration.historyUnavailable && (
          <p className="form-error" role="alert">{collaboration.callout.error}</p>
        )}
      {collaboration.step.unknown && ((!stepCreation.isOpen && !stepDeletion.isOpen && !(blockDuplication.isOpen && blockDuplication.kind === "step")) || collaboration.stale) && (
        <Button variant="neutral" disabled={collaboration.step.pending}
          onClick={() => void collaboration.checkStep()}>Check Step change status</Button>
      )}
      {collaboration.sectionCreationProposal && ((!sectionCreation.isOpen && !sectionDeletion.isOpen) || collaboration.stale) && (
        <p className="content-note" role="status">
          {collaboration.sectionCreationProposal}
        </p>
      )}
      {collaboration.sectionCreation.unknown && ((!sectionCreation.isOpen && !sectionDeletion.isOpen) || collaboration.stale) && (
        <Button
          disabled={collaboration.sectionCreation.pending}
          onClick={() => void collaboration.checkSectionCreation()}
        >
          Check Section change status
        </Button>
      )}
      {collaboration.sectionCreation.error &&
        ((!sectionCreation.isOpen && !sectionDeletion.isOpen) || collaboration.stale) &&
        !collaboration.historyUnavailable && (
          <p className="form-error" role="alert">
            {collaboration.sectionCreation.error}
          </p>
        )}
      {sectionNotice && (
        <p className="content-note" role="status">
          {sectionNotice}
        </p>
      )}
      {collaboration.sectionProposal && !moveSection && (
        <p className="content-note" role="status">
          {collaboration.sectionProposal}
        </p>
      )}
      {collaboration.sectionMove.unknown && !moveSection && (
        <Button
          disabled={collaboration.sectionMove.pending}
          onClick={() => void collaboration.checkSectionMove()}
        >
          Check Section move status
        </Button>
      )}
      {collaboration.sectionMove.error &&
        !moveSection &&
        !collaboration.historyUnavailable && (
          <p className="form-error" role="alert">
            {collaboration.sectionMove.error}
          </p>
        )}
      {insertionProposal && (
        <p className="content-note" role="status">
          {insertionProposal}
        </p>
      )}
      {collaboration.redaction.unknown && (
        <Button disabled={collaboration.redaction.pending} onClick={() => void collaboration.checkRedaction()}>Check True Redaction status</Button>
      )}
      {collaboration.step.error && ((!stepCreation.isOpen && !stepDeletion.isOpen && !(blockDuplication.isOpen && blockDuplication.kind === "step")) || collaboration.stale) &&
        !collaboration.step.unknown && !collaboration.historyUnavailable && (
          <p className="form-error" role="alert">{collaboration.step.error}</p>
        )}
      {collaboration.redaction.error && !collaboration.redaction.unknown && !collaboration.historyUnavailable && (
        <p className="form-error" role="alert">{collaboration.redaction.error}</p>
      )}
      {collaboration.attachment.unknown && (
        <Button disabled={collaboration.attachment.pending} onClick={() => void collaboration.checkAttachment()}>Check screenshot attachment status</Button>
      )}
      {collaboration.attachment.error && !collaboration.attachment.unknown && !collaboration.historyUnavailable && (
        <p className="form-error" role="alert">{collaboration.attachment.error}</p>
      )}
      {collaboration.removal.unknown && (
        <Button disabled={collaboration.removal.pending} onClick={() => void collaboration.checkRemoval()}>
          Check screenshot removal status
        </Button>
      )}
      {collaboration.removal.error && !collaboration.removal.unknown && !collaboration.historyUnavailable && (
        <p className="form-error" role="alert">{collaboration.removal.error}</p>
      )}
      {collaboration.replacement.unknown && (
        <Button disabled={collaboration.replacement.pending} onClick={() => void collaboration.checkReplacement()}>
          Check screenshot replacement status
        </Button>
      )}
      {collaboration.replacement.error && !collaboration.replacement.unknown && !collaboration.historyUnavailable && (
        <p className="form-error" role="alert">{collaboration.replacement.error}</p>
      )}
      {collaboration.annotation.unknown && (
        <Button disabled={collaboration.annotation.pending} onClick={() => void collaboration.checkAnnotations()}>
          Check annotation action status
        </Button>
      )}
      {collaboration.annotation.error && !collaboration.annotation.unknown && !collaboration.historyUnavailable && (
        <p className="form-error" role="alert">{collaboration.annotation.error}</p>
      )}
      <DraftCaptureBatchHistoryStatus source={collaboration.captureBatchSource} inverse={collaboration.captureBatch}
        checkSource={collaboration.checkCaptureBatchSource} checkInverse={collaboration.checkCaptureBatch}
        dismissInverse={collaboration.dismissCaptureBatchError} unavailable={collaboration.historyUnavailable}
        direction={historyDirection} busy={moving} skip={() => collaboration.skipHistory(historyDirection)} />
      {collaboration.move.unknown && !moveBlock && (
        <Button
          disabled={collaboration.move.pending}
          onClick={() => void collaboration.checkMove()}
        >
          Check move status
        </Button>
      )}
      {collaboration.text.unknown && ((!textDeletion.isOpen && !(blockDuplication.isOpen && blockDuplication.kind === "text")) || collaboration.stale) && (
        <Button
          disabled={collaboration.text.pending}
          onClick={() => void collaboration.checkText()}
        >
          Check Text change status
        </Button>
      )}
      {collaboration.text.error && ((!textDeletion.isOpen && !(blockDuplication.isOpen && blockDuplication.kind === "text")) || collaboration.stale) && !collaboration.historyUnavailable && (
        <div className="form-error" role="alert">
          <p>{collaboration.text.error}</p>
          {!moving && (
            <Button variant="neutral" onClick={collaboration.dismissTextError}>
              Dismiss Text error
            </Button>
          )}
        </div>
      )}
      {collaboration.move.error &&
        !moveBlock &&
        !collaboration.historyUnavailable && (
          <p role="alert" className="form-error">
            {collaboration.move.error}
          </p>
        )}
      {collaboration.stale && (
        <Button
          className="draft-editor-reopen"
          disabled={moving}
          variant="neutral"
          onClick={() => setDiscard(true)}
        >
          Discard old proposals and reopen current Draft
        </Button>
      )}
      {(collaboration.error || notice) && (
        <p className="form-error" role="alert">
          {notice || collaboration.error} Local proposals remain in this page;
          do not reload before saving.
        </p>
      )}
      {source.pending && <div className="draft-editor-status" role="status">
        <p>You have unapplied source links. Apply them in their Step, or discard them before leaving or starting another action.</p>
        <Button variant="neutral" onClick={source.discard}>Discard unapplied source links</Button>
      </div>}
      {icon.pending && active?.id !== "draft" && <div className="draft-editor-status" role="status"><p>Icon proposal · Not saved</p><Button variant="neutral" onClick={() => selectDetails("draft")}>Review icon proposal</Button><Button variant="neutral" onClick={icon.discard}>Discard icon proposal</Button></div>}
      {cover.pending && active?.id !== "draft" && <div className="draft-editor-status" role="status"><p>Cover proposal · Not saved</p><Button variant="neutral" onClick={() => selectDetails("draft")}>Review cover proposal</Button><Button variant="neutral" onClick={cover.discard}>Discard cover proposal</Button></div>}
      {metadata.pending && active?.id !== "draft" && <div className="draft-editor-status" role="status">
        <p>Unapplied metadata · Not saved</p>
        <Button variant="neutral" onClick={() => { if (metadata.isCurrentScope()) selectDetails("draft"); }}>Review metadata proposal</Button>
        <Button variant="neutral" onClick={() => { if (!metadata.isCurrentScope()) return; metadata.discard(); document.getElementById("draft-selected-heading")?.focus(); }}>Discard metadata proposal</Button>
      </div>}
      {!ready ? (
        <div className="workspace-card" aria-busy="true">
          <p>Waiting for the authorized shared Draft…</p>
          <div className="content-skeleton" />
        </div>
      ) : (
        <div className={`draft-editor-layout${emptyDocument ? " draft-editor-layout-empty" : ""}`}>
          <p className="sr-only" role="status">{canvasDrag.announcement}</p>
          {documentDraft && <DocumentEditorCanvas draft={documentDraft} selectedId={active?.id ?? "draft"} projectId={receipt.content.projectId}
            headerFields={<DocumentEditorDraftFields draft={documentDraft} fields={all[0]!.fields} proposals={proposals} errors={errors} disabled={collaboration.stale || moving} getValue={collaboration.getLabelValue} focus={collaboration.focus} edit={edit} />}
            onSelect={selectCanvas}
            dropTarget={canvasDrag.dropTarget}
            renderHandle={item => <IconButton className="document-editor-block-grip" variant="neutral" label={`Drag ${documentBlockKindName(item.block.type)}${item.stepNumber ? ` ${item.stepNumber}` : ""} to move; press Enter for move controls`}
              disabled={orderingUnavailable || stagedDialog || lifecycleOpen} {...canvasDrag.handleProps(item.id)}
              onClick={event => { if (event.detail === 0) moveCanvasBlock(item.id); }}><DocumentBlockActionIcon kind="grip" /></IconButton>}
            renderTitle={item => item.block.type === "step" || item.block.type === "header" ? canvasLabel(item.id) : undefined}
            renderSectionTitle={section => canvasLabel(section.id)}
            renderSectionActions={section => <DocumentSectionActions name={section.title} disabled={insertionDisabled || stagedDialog || publication.blocked || publication.overlayOpen || lifecycleOpen}
              lastSection={documentDraft.sections.length === 1} moveDisabled={orderingUnavailable || stagedDialog}
              onMoveUp={adjacentSectionMove(documentDraft, section.id, -1) ? () => moveAdjacent(section.id, -1, true) : undefined}
              onMoveDown={adjacentSectionMove(documentDraft, section.id, 1) ? () => moveAdjacent(section.id, 1, true) : undefined}
              onMove={() => { if (stagedDialog || !beginOrdering()) return; setSectionNotice(""); setMoveSection(section.id); }}
              onDelete={() => { collaboration.boundary(); void sectionDeletion.open(section.id); }} />}
            renderActions={item => <DocumentBlockActions block={item.block} name={documentBlockKindName(item.block.type) + (item.stepNumber ? ` ${item.stepNumber}` : "")}
              disabled={insertionDisabled || stagedDialog || publication.blocked || publication.overlayOpen || lifecycleOpen}
              moveDisabled={orderingUnavailable || stagedDialog}
              onMoveUp={adjacentBlockMove(documentDraft, item.id, -1) ? () => moveAdjacent(item.id, -1) : undefined}
              onMoveDown={adjacentBlockMove(documentDraft, item.id, 1) ? () => moveAdjacent(item.id, 1) : undefined}
              onDetails={item.block.type === "step" ? () => { selectDetails(item.id); setInspectorOpen(true); } : undefined}
              screenshotActions={item.block.type === "step" && <DocumentScreenshotActions name={`Step ${item.stepNumber}`} hasImage={!!item.block.assetId}
                disabled={insertionDisabled || stagedDialog || publication.blocked || publication.overlayOpen || lifecycleOpen}
                captureDisabled={!screenshotCapture.canOpen} imageFailed={active?.id === item.id && imageFailed}
                onOpen={() => selectCanvas(item.id, false)} onAction={action => { selectCanvas(item.id, false); setImageRequest({id: item.id, action}); }}
                triggerRef={active?.id === item.id ? node => { attachmentTrigger.current = node; annotationTrigger.current = node; replacementTrigger.current = node; removalTrigger.current = node; screenshotCapture.trigger.current = node; } : undefined} />}
              onImage={() => { selectCanvas(item.id, false); setImageRequest({id: item.id, action: item.block.type === "step" && item.block.assetId ? "annotate" : "attach"}); }}
              onDelete={() => deleteCanvasBlock(item.block)} onDuplicate={() => blockDuplication.open(item.block)} onMove={() => moveCanvasBlock(item.id)} />}
            onMediaFailure={mediaFailure} resetKey={`${receipt.content.id}:${receipt.content.generation}`} unavailable={collaboration.stale || lifecycleOpen || publication.overlayOpen || stagedDialog || screenshotFlow.preparing}
            activeContent={<>
              {active?.headerTitle === undefined && <DraftSelectedBlockPreview showActions={false} group={active} projectId={receipt.content.projectId}
                disabled={insertionDisabled}
                gifResetKey={`editor:${receipt.content.generation}:${active?.id}:${collaboration.stale}:${gifDeletion.isOpen}:${gifDeletion.preparing}`}
                onImageFailure={() => collaboration.retry()}
                onDeleteGif={() => { collaboration.boundary(); void gifDeletion.open(active!.id); }}
                onDeleteDivider={() => { collaboration.boundary(); void dividerDeletion.open(active!.id); }}
                onDeleteHeader={() => { collaboration.boundary(); void headerDeletion.open(active!.id); }} />}
              {body && <DraftSelectedBodyEditor
                body={body} blockId={active!.blockId!} calloutType={active?.calloutType}
                caretsEnabled={collaboration.connected && collaboration.synced && !collaboration.stale}
                disabled={collaboration.stale || moving} focusInitially={focusInserted === active!.blockId}
                onBoundary={collaboration.boundary}
                onUndo={() => {
                  if (source.hasProposals() || metadata.hasProposals() || cover.hasProposals() || icon.hasProposals()) return;
                  setHistoryDirection("undo");
                  if (!Object.keys(proposals).length) void runHistory("undo");
                }}
                onRedo={() => {
                  if (source.hasProposals() || metadata.hasProposals() || cover.hasProposals() || icon.hasProposals()) return;
                  setHistoryDirection("redo");
                  if (!Object.keys(proposals).length) void runHistory("redo");
                }}
                onFocus={focused => collaboration.focusBody(focused ? active!.blockId! : null)} />}
              {active && (
                <DraftScreenshotPanel compact
                  group={active}
                  projectId={receipt.content.projectId}
                  document={!!documentDraft}
                  disabled={
                    unresolved ||
                    !collaboration.connected ||
                    !collaboration.synced
                  }
                  imageFailed={imageFailed}
                  imageRetry={imageRetry}
                  annotationTrigger={annotationTrigger}
                  replacementTrigger={replacementTrigger}
                  removalTrigger={removalTrigger}
                  attachmentTrigger={attachmentTrigger}
                  onAttach={() => screenshotFlow.open(active, unresolved, "attach")}
                  onCapture={screenshotCapture.open} captureDisabled={!screenshotCapture.canOpen} captureTrigger={screenshotCapture.trigger}
                  heading={screenshotHeading}
                  onImageError={() => {
                    setImageFailed(true);
                    collaboration.retry();
                  }}
                  onRetryImage={() => {
                    setImageFailed(false);
                    setImageRetry((value) => value + 1);
                  }}
                  onAnnotate={() => screenshotFlow.open(active, unresolved, "annotate")}
                  onReplace={() => screenshotFlow.open(active, unresolved, "replace")}
                  onRemove={() => screenshotFlow.open(active, unresolved, "remove")}
                />
              )}
              </>}
            emptyContent={blankSection && <div className="document-first-text">
              <h3>Add your first Step</h3>
              <DocumentInsertionActions first disabled={insertionDisabled}
                anchor={{ sectionId: blankSection.id, previousBlockId: null, nextBlockId: null }}
                captureDisabled={!captureHandoff.canOpen} onCapture={captureHandoff.open} onText={addText} onGif={openGif} onDivider={openDivider} onHeader={openHeader} onStep={openStep} onCallout={openCallout} onSection={addSection} />
            </div>}
            renderInsertion={anchor => <DocumentInsertionMenu key={`${actorUserId}:${receipt.content.id}:${receipt.content.generation}:${collaboration.getMetadata()?.roomIdentity ?? "unavailable"}`} anchor={anchor} disabled={insertionDisabled || stagedDialog || publication.overlayOpen || publication.blocked}
              name={anchor.previousBlockId ? `after ${all.find(group => group.id === anchor.previousBlockId)?.title ?? "this block"}` : `at start of ${documentDraft.sections.find(section => section.id === anchor.sectionId)?.title ?? "this Section"}`}
              captureDisabled={!captureHandoff.canOpen} onCapture={captureHandoff.open} onText={addText} onGif={openGif} onDivider={openDivider} onHeader={openHeader} onStep={openStep} onCallout={openCallout} onSection={addSection} />} />}
          <DraftEditorInspector title={active?.id === "draft" ? "Document settings" : selectedStep ? "Step details" : selectedBlock ? `${documentBlockKindName(selectedBlock.type)} details` : "Section details"}
            open={inspectorOpen} onOpenChange={setInspectorOpen} trigger={inspectorTrigger} focusMetadata={active?.id === "draft" && metadata.pending} focusCreatedTitle={createdTitle === active?.id}
            suspended={stagedDialog || publication.overlayOpen || screenshotFlow.preparing || lifecycleOpen} connectionNotice={!collaboration.connected || collaboration.error ? status : undefined}>
            {ready && active?.id === "draft" && <DraftCoverEditor compact saved={collaboration.getCover()} cover={cover} projectId={receipt.content.projectId} contentLanguage={documentDraft?.locale} disabled={coverBlocked || !collaboration.sourceReady} readiness={{ checking: collaboration.checkingAccess, otherBlocked: coverBlocked }} onFailure={mediaFailure} />}
            {ready && active?.id === "draft" && <DraftIconEditor compact saved={collaboration.getIcon()} icon={icon} disabled={iconBlocked || !collaboration.sourceReady} readiness={{ checking: collaboration.checkingAccess, otherBlocked: iconBlocked }} />}
            {ready && active?.id === "draft" && <DraftMetadataEditor compact saved={collaboration.getMetadata()} metadata={metadata} focusInitially={metadata.pending} disabled={metadataBlocked || !collaboration.sourceReady} readiness={{ checking: collaboration.checkingAccess, otherBlocked: metadataBlocked }} />}
            {documentDraft &&
              documentDraft.sections.some(section => section.id === active?.id) && (
                <Button
                  variant="neutral"
                  disabled={
                    moving ||
                    collaboration.stale ||
                    collaboration.invalidLabels ||
                    collaboration.pending > 0 ||
                    Object.keys(proposals).length > 0 || source.pending || metadata.pending || cover.pending || icon.pending ||
                    !collaboration.connected ||
                    !collaboration.synced
                  }
                  onClick={() => {
                    if (source.hasProposals() || metadata.hasProposals() || cover.hasProposals() || icon.hasProposals()) return;
                    sectionCreation.open(active?.id === "draft" ? null : active!.id);
                  }}
                >
                  {active?.id === "draft"
                    ? "Add Section at end"
                    : "Add Section after this Section"}
                </Button>
              )}
            {active && active.id !== "draft" && <DraftLabelFields fields={active.fields.filter(field => !selectedStep || field.path.field === "title")} proposals={proposals} errors={errors}
              disabled={collaboration.stale || moving} getValue={collaboration.getLabelValue} focus={collaboration.focus} edit={edit} />}
            {selectedStep?.type === "step" && <StepSourceLinkEditor key={selectedStep.id} stepId={selectedStep.id}
              current={collaboration.getStepSource(selectedStep.id)} savedValue={selectedStep.sourceUrl}
              proposal={source.proposals[selectedStep.id]} disabled={sourceDisabled || cover.pending || icon.pending} writeReady={collaboration.sourceReady}
              unavailableReason="Finish the current action and reconnect until the Draft is saved before editing its source link."
              onChange={value => source.change(selectedStep.id, value)} onBlur={() => source.validate(selectedStep.id)}
              onApply={clear => !sourceDisabled && !cover.pending && !icon.pending && collaboration.sourceReady && source.apply(selectedStep.id, clear)} onReset={() => source.reset(selectedStep.id)} />}
            {active && selectedStep && <DraftLabelFields fields={active.fields.filter(field => field.path.field !== "title")} proposals={proposals} errors={errors}
              disabled={collaboration.stale || moving} getValue={collaboration.getLabelValue} focus={collaboration.focus} edit={edit} />}
          </DraftEditorInspector>
        </div>
      )}
      {captureHandoff.dialog}{screenshotCapture.dialog}{calloutCreation.dialog}
      {calloutDeletion.dialog}
      {textDeletion.dialog}
      {blockDuplication.dialog}
      {stepDeletion.dialog}
      {stepCreation.dialog}
      {headerCreation.dialog}
      {headerDeletion.dialog}
      {dividerCreation.dialog}
      {dividerDeletion.dialog}
      {gifCreation.dialog}
      {gifDeletion.dialog}
      {sectionCreation.dialog}
      {sectionDeletion.dialog}
      {moveSection &&
        documentDraft &&
        !collaboration.stale &&
        documentDraft.sections.some(
          (section) => section.id === moveSection,
        ) && (
          <DocumentSectionMoveDialog
            draft={documentDraft}
            sectionId={moveSection}
            state={collaboration.sectionMove}
            disabled={orderingUnavailable} onGestureStart={beginOrdering}
            scopeKey={`${receipt.content.id}:${receipt.content.generation}`}
            onMove={async (proposal) => {
              const result = await collaboration.moveSection(proposal);
              setSectionNotice(
                `Section “${result.title}” moved to position ${result.position} of ${result.total}. All attached blocks remain in this Section.`,
              );
            }}
            onCheck={() => void collaboration.checkSectionMove()}
            onReview={collaboration.reviewSectionMove}
            onClose={() => {
              collaboration.reviewSectionMove();
              setMoveSection(null);
            }}
          />
        )}
      {moveBlock &&
        documentDraft &&
        documentDraft.sections.some((section) =>
          section.blocks.some((block) => block.id === moveBlock),
        ) && (
          <DocumentMoveDialog
            draft={documentDraft}
            blockId={moveBlock}
            name={
              all.find((group) => group.blockId === moveBlock)?.title ?? "block"
            }
            state={collaboration.move}
            disabled={orderingUnavailable} onGestureStart={beginOrdering}
            scopeKey={`${receipt.content.id}:${receipt.content.generation}`}
            onMove={collaboration.moveBlock}
            onCheck={() => void collaboration.checkMove()}
            onReview={collaboration.reviewMove}
            onClose={() => {
              collaboration.reviewMove();
              setMoveBlock(null);
            }}
          />
        )}
      <Dialog open={discard} onOpenChange={setDiscard}>
        <DialogContent>
          <DialogTitle>Discard local proposals?</DialogTitle>
          <DialogDescription>
            The current Draft has changed generation. This discards the old
            proposals retained in this page and reopens the current saved Draft.
            It does not overwrite the newer Draft.
          </DialogDescription>
          <Button variant="neutral" onClick={() => setDiscard(false)}>
            Keep local proposals
          </Button>
          <Button
            variant="danger"
            disabled={moving}
            onClick={() => {
              if (moving) return;
              source.discard(); metadata.discard(); cover.discard(); icon.discard();
              guarded.current = false;
              onBack();
            }}
          >
            Discard and reopen
          </Button>
        </DialogContent>
      </Dialog>
    </section>
  );
}
