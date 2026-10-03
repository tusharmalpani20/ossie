import { useDraftTextDeletion } from "./useDraftTextDeletion";
import { useDraftCalloutDeletion } from "./useDraftCalloutDeletion";
import { DraftSelectedBodyEditor } from "./DraftSelectedBodyEditor";
import { DraftSelectedBlockPreview } from "./DraftSelectedBlockPreview";
import { useDraftHeaderDeletion } from "./useDraftHeaderDeletion";
import { useDraftGifDeletion } from "./useDraftGifDeletion";
import { useDraftDividerDeletion } from "./useDraftDividerDeletion";
import { useDraftGifCreation } from "./useDraftGifCreation";
import { api, ApiError } from "./api";
import { navigate } from "./navigation";
import { useDraftDividerCreation } from "./useDraftDividerCreation";
import { DocumentInsertionActions } from "./DocumentInsertionActions";
import { useDraftCalloutCreation } from "./useDraftCalloutCreation";
import { documentBlockName } from "./document-block-name";
import { useDraftHeaderCreation } from "./useDraftHeaderCreation";
import { useDraftStepCreation } from "./useDraftStepCreation";
import { useEffect, useRef, useState } from "react";
import type { DocumentBlockPlacement } from "@ossie/shared";
import { DocumentSectionCreateDialog } from "./DocumentSectionCreateDialog";
import { DocumentSectionMoveDialog } from "./DocumentSectionMoveDialog";
import { DocumentMoveDialog } from "./DocumentMoveDialog";
import { EmptyStateIllustration } from "@ossie/ui/components/empty-state-illustration";
import { Button } from "@ossie/ui/components/button";
import {
  Dialog,
  DialogContent,
  DialogTitle,
  DialogDescription,
} from "@ossie/ui/components/dialog";
import { Input } from "@ossie/ui/components/input";
import { Textarea } from "@ossie/ui/components/textarea";
import { VirtualList } from "@ossie/ui/components/virtual-list";
import { beforeNavigateEvent } from "./navigation";
import type { ContentReceipt } from "./content-types";
import { labelKey, useDraftCollaboration } from "./useDraftCollaboration";
import "./draft-editor.css";
import { groups, type Field } from "./draft-editor-fields";
import { useDraftScreenshotFlow } from "./useDraftScreenshotFlow";
import { DraftScreenshotPanel } from "./DraftScreenshotPanel";

export function DraftEditor({
  receipt,
  onBack,
  onAccessLost,
  onHistory,
}: {
  receipt: ContentReceipt;
  onBack: () => void;
  onAccessLost: () => void;
  onHistory?: () => void;
}) {
  const collaboration = useDraftCollaboration(receipt, onAccessLost);
  const [createSection, setCreateSection] = useState<{
    afterSectionId: string | null;
  } | null>(null);
  const createdSection = useRef<string | null>(null);
  const [moveSection, setMoveSection] = useState<string | null>(null);
  const [sectionNotice, setSectionNotice] = useState("");
  const [moveBlock, setMoveBlock] = useState<string | null>(null);
  const [historyDirection, setHistoryDirection] = useState<"undo" | "redo">(
    "undo",
  );
  const moving =
    collaboration.redaction.pending || collaboration.redaction.unknown ||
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
  const [focusInserted, setFocusInserted] = useState<string | null>(null);
  const [imageFailed, setImageFailed] = useState(false);
  const [imageRetry, setImageRetry] = useState(0);
  const [selected, setSelected] = useState("draft");
  const [proposals, setProposals] = useState<Record<string, string>>({});
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [discard, setDiscard] = useState(false);
  const [notice, setNotice] = useState("");
  const [insertionProposal, setInsertionProposal] = useState<string | null>(
    null,
  );
  const heading = useRef<HTMLHeadingElement>(null);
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
    Object.keys(proposals).length > 0 ||
    collaboration.pending > 0 ||
    collaboration.stale ||
    collaboration.invalidLabels;
  const guarded = useRef(unresolved);
  guarded.current = unresolved;
  useEffect(() => {
    heading.current?.focus();
    const guard = (event: Event) => {
      collaboration.boundary();
      if (guarded.current || collaboration.hasUnconfirmedChanges()) {
        event.preventDefault();
        setNotice(
          "Your changes are not confirmed. Correct incomplete content and reconnect before leaving.",
        );
      }
    };
    const unload = (event: BeforeUnloadEvent) => {
      if (guarded.current || collaboration.hasUnconfirmedChanges()) {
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
  const ready = !!collaboration.draft;
  const body = active?.blockId && active.headerTitle === undefined && !active.divider && !active.gif
    ? collaboration.bodyBinding(active.blockId)
    : null;
  const documentDraft =
    collaboration.draft?.kind === "document" ? collaboration.draft : null;
  const stepCreation = useDraftStepCreation({
    draft: documentDraft, activeId: active?.id, state: collaboration.step,
    stale: collaboration.stale, create: collaboration.createStep,
    check: collaboration.checkStep, review: collaboration.reviewStep,
    onSelect: setSelected, onNotice: setSectionNotice,
  });
  const headerCreation = useDraftHeaderCreation({
    draft: documentDraft, activeId: active?.id, state: collaboration.header,
    stale: collaboration.stale, create: collaboration.createHeader,
    check: collaboration.checkHeader, review: collaboration.reviewHeader,
    onSelect: setSelected, onNotice: setSectionNotice,
  });
  const headerDeletion = useDraftHeaderDeletion({
    draft: documentDraft, activeId: active?.id, state: collaboration.header, stale: collaboration.stale,
    prepare: collaboration.reviewHeaderDeletion, remove: collaboration.deleteHeader,
    check: collaboration.checkHeader, review: collaboration.reviewHeader, onSelect: setSelected, onNotice: setSectionNotice,
  });
  const dividerCreation = useDraftDividerCreation({
    draft: documentDraft, activeId: active?.id, state: collaboration.divider,
    stale: collaboration.stale, create: collaboration.createDivider,
    check: collaboration.checkDivider, review: collaboration.reviewDivider,
    onSelect: setSelected, onNotice: setSectionNotice,
  });
  const dividerDeletion = useDraftDividerDeletion({
    draft: documentDraft, activeId: active?.id, state: collaboration.divider, stale: collaboration.stale,
    prepare: collaboration.reviewDividerDeletion, remove: collaboration.deleteDivider,
    check: collaboration.checkDivider, review: collaboration.reviewDivider, onSelect: setSelected, onNotice: setSectionNotice,
  });
  const gifDeletion = useDraftGifDeletion({
    draft: documentDraft, activeId: active?.id, state: collaboration.gif, stale: collaboration.stale, projectId: receipt.content.projectId,
    prepare: collaboration.reviewGifDeletion, remove: collaboration.deleteGif,
    check: collaboration.checkGif, review: collaboration.reviewGif, onSelect: setSelected, onNotice: setSectionNotice,
  });
  const gifCreation = useDraftGifCreation({
    draft: documentDraft, activeId: active?.id, state: collaboration.gif,
    stale: collaboration.stale, create: collaboration.createGif,
    check: collaboration.checkGif, review: collaboration.reviewGif,
    projectId: receipt.content.projectId, onSelect: setSelected, onNotice: setSectionNotice,
    onLibrary: () => navigate(`/projects/${receipt.content.projectId}?view=media`),
    onFailure: async reason => {
      if (reason instanceof ApiError && reason.status === 401) { onAccessLost(); return true; }
      try { await api<ContentReceipt>(`/api/contents/${receipt.content.id}`); }
      catch (authority) {
        if (authority instanceof ApiError && [401, 403, 404, 410].includes(authority.status)) { onAccessLost(); return true; }
        throw authority;
      }
      return false;
    },
  });
  const calloutCreation = useDraftCalloutCreation({
    draft: documentDraft, activeId: active?.id, state: collaboration.callout, stale: collaboration.stale,
    create: collaboration.createCallout, check: collaboration.checkCallout,
    review: collaboration.reviewCallout,
    onSelect: setSelected, onFocus: setFocusInserted, onNotice: setSectionNotice,
  });
  const calloutDeletion = useDraftCalloutDeletion({
    draft: documentDraft, activeId: active?.id, state: collaboration.callout, stale: collaboration.stale,
    prepare: collaboration.reviewCalloutDeletion, remove: collaboration.deleteCallout,
    check: collaboration.checkCallout, review: collaboration.reviewCallout, onSelect: setSelected, onNotice: setSectionNotice,
  });
  const textDeletion = useDraftTextDeletion({
    draft: documentDraft, activeId: active?.id, state: collaboration.text, stale: collaboration.stale,
    prepare: collaboration.reviewTextDeletion, remove: collaboration.deleteText,
    check: collaboration.checkText, review: collaboration.dismissTextError, onSelect: setSelected, onNotice: setSectionNotice,
  });
  const insertionDisabled = unresolved || !collaboration.connected || !collaboration.synced;
  const openStep = (anchor: DocumentBlockPlacement) => { collaboration.boundary(); stepCreation.open(anchor); };
  const openGif = (anchor: DocumentBlockPlacement) => { collaboration.boundary(); gifCreation.open(anchor); };
  const openDivider = (anchor: DocumentBlockPlacement) => { collaboration.boundary(); dividerCreation.open(anchor); };
  const openHeader = (anchor: DocumentBlockPlacement) => { collaboration.boundary(); headerCreation.open(anchor); };
  const openCallout = (type: "tip" | "alert", anchor: DocumentBlockPlacement) => {
    collaboration.boundary(); calloutCreation.open(type, anchor);
  };
  useEffect(() => {
    const id = createdSection.current;
    if (!id || createSection || collaboration.stale || active?.id !== id)
      return;
    const title = document.getElementById(`draft-label-section-${id}-title`);
    if (!title) return;
    // The new selection must mount and the modal must close before handing off
    // focus. Confirmed creation disables the Dialog's ordinary trigger return.
    title.focus();
    createdSection.current = null;
  }, [createSection, active?.id, collaboration.stale, documentDraft]);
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
            collaboration.focus(null);
            setSelected(group.id);
            setFocusInserted(null);
            setOutlineOpen(false);
          }}
        >
          {group.title}
        </button>
      )}
    />
  );
  const status = collaboration.stale
    ? "Draft generation changed · Local proposals retained"
    : moving
      ? collaboration.gif.pending || collaboration.gif.unknown
        ? gifDeletion.preparing ? "Reviewing GIF position" : "GIF change awaiting confirmation"
        : collaboration.divider.pending || collaboration.divider.unknown
        ? dividerDeletion.preparing ? "Reviewing Divider position" : "Divider change awaiting confirmation"
        : collaboration.header.pending || collaboration.header.unknown
          ? headerDeletion.preparing ? "Reviewing Header" : "Header change awaiting confirmation"
          : collaboration.callout.pending || collaboration.callout.unknown
            ? calloutDeletion.preparing ? "Reviewing Tip or Alert" : "Tip or Alert change awaiting confirmation · Editing paused"
            : collaboration.step.pending || collaboration.step.unknown
              ? "Step insertion awaiting confirmation · Editing paused"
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
                            ? "Section insertion awaiting confirmation · Editing paused"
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
  if (screenshotFlow.view) return screenshotFlow.view;
  return (
    <section className="draft-editor">
      <div className="collection-heading">
        <div>
          <Button variant="neutral" disabled={unresolved} onClick={onBack}>
            Back to saved Draft
          </Button>
          <h1 ref={heading} tabIndex={-1}>
            {receipt.content.kind === "document"
              ? "Edit Document"
              : "Edit Draft labels"}
          </h1>
          <p>
            Private Working Draft ·{" "}
            {receipt.content.kind === "document" ? "Document" : "Demo"}
          </p>
        </div>
      </div>
      {onHistory && (
        <Button variant="neutral" onClick={onHistory}>
          Document history
        </Button>
      )}
      <p className="content-note">
        {receipt.content.kind === "document"
          ? "Write your Document and edit its titles and screenshot descriptions."
          : "Edit Draft titles, summary and screenshot descriptions."}
      </p>
      <div className="draft-editor-status" role="status" aria-live="polite">
        <strong>{status}</strong>
        <Button
          variant="neutral"
          onClick={collaboration.retry}
          disabled={
            collaboration.stale ||
            (collaboration.connected &&
              collaboration.synced &&
              !collaboration.error)
          }
        >
          Reconnect &amp; check
        </Button>
      </div>
      {collaboration.gif.unknown && ((!gifCreation.isOpen && !gifDeletion.isOpen) || collaboration.stale) && (
        <Button variant="neutral" disabled={collaboration.gif.pending} onClick={() => void collaboration.checkGif()}>Check GIF change status</Button>
      )}
      {collaboration.gif.error && ((!gifCreation.isOpen && !gifDeletion.isOpen) || collaboration.stale) && !collaboration.gif.unknown && !collaboration.historyUnavailable && (
        <p className="form-error" role="alert">{collaboration.gif.error}</p>
      )}
      {collaboration.divider.unknown && ((!dividerCreation.isOpen && !dividerDeletion.isOpen) || collaboration.stale) && (
        <Button variant="neutral" disabled={collaboration.divider.pending} onClick={() => void collaboration.checkDivider()}>Check Divider change status</Button>
      )}
      {collaboration.divider.error && ((!dividerCreation.isOpen && !dividerDeletion.isOpen) || collaboration.stale) && !collaboration.divider.unknown && !collaboration.historyUnavailable && (
        <p className="form-error" role="alert">{collaboration.divider.error}</p>
      )}
      {collaboration.header.unknown && ((!headerCreation.isOpen && !headerDeletion.isOpen) || collaboration.stale) && (
        <Button variant="neutral" disabled={collaboration.header.pending} onClick={() => void collaboration.checkHeader()}>Check Header change status</Button>
      )}
      {collaboration.header.error && ((!headerCreation.isOpen && !headerDeletion.isOpen) || collaboration.stale) && !collaboration.header.unknown && !collaboration.historyUnavailable && (
        <p className="form-error" role="alert">{collaboration.header.error}</p>
      )}
      {collaboration.callout.unknown && ((!calloutCreation.isOpen && !calloutDeletion.isOpen) || collaboration.stale) && (
        <Button variant="neutral" disabled={collaboration.callout.pending}
          onClick={() => void collaboration.checkCallout()}>Check callout insertion status</Button>
      )}
      {collaboration.callout.error && ((!calloutCreation.isOpen && !calloutDeletion.isOpen) || collaboration.stale) &&
        !collaboration.callout.unknown && !collaboration.historyUnavailable && (
          <p className="form-error" role="alert">{collaboration.callout.error}</p>
        )}
      {collaboration.step.unknown && (!stepCreation.isOpen || collaboration.stale) && (
        <Button variant="neutral" disabled={collaboration.step.pending}
          onClick={() => void collaboration.checkStep()}>Check Step insertion status</Button>
      )}
      {collaboration.sectionCreationProposal && !createSection && (
        <p className="content-note" role="status">
          {collaboration.sectionCreationProposal}
        </p>
      )}
      {collaboration.sectionCreation.unknown && !createSection && (
        <Button
          disabled={collaboration.sectionCreation.pending}
          onClick={() => void collaboration.checkSectionCreation()}
        >
          Check Section insertion status
        </Button>
      )}
      {collaboration.sectionCreation.error &&
        !createSection &&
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
      {collaboration.step.error && (!stepCreation.isOpen || collaboration.stale) &&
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
      {collaboration.historyUnavailable && (
        <div role="alert" className="form-error">
          <p>{collaboration.historyUnavailable}</p>
          <Button
            variant="neutral"
            disabled={moving}
            onClick={() => collaboration.skipHistory(historyDirection)}
          >
            Skip unavailable {historyDirection} action
          </Button>
        </div>
      )}
      {collaboration.move.unknown && !moveBlock && (
        <Button
          disabled={collaboration.move.pending}
          onClick={() => void collaboration.checkMove()}
        >
          Check move status
        </Button>
      )}
      {collaboration.text.unknown && (!textDeletion.isOpen || collaboration.stale) && (
        <Button
          disabled={collaboration.text.pending}
          onClick={() => void collaboration.checkText()}
        >
          Check Text change status
        </Button>
      )}
      {collaboration.text.error && (!textDeletion.isOpen || collaboration.stale) && !collaboration.historyUnavailable && (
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
      <div className="draft-editor-presence">
        <span>
          {collaboration.presence.length
            ? collaboration.presence
              .map(
                (person) =>
                  `${person.name}${person.field ? (person.field.startsWith("body:") ? " · editing a body" : " · editing a label") : " · here"}`,
              )
              .join("; ")
            : collaboration.connected && collaboration.synced
              ? "No other editors connected"
              : "Presence unavailable until connected"}
        </span>
        <div>
          <Button
            variant="neutral"
            disabled={
              moving ||
              !ready ||
              collaboration.stale ||
              !collaboration.undo ||
              Object.keys(proposals).length > 0
            }
            onClick={() => {
              setHistoryDirection("undo");
              void collaboration.runHistory("undo");
            }}
          >
            Undo
          </Button>
          <Button
            variant="neutral"
            disabled={
              moving ||
              !ready ||
              collaboration.stale ||
              !collaboration.redo ||
              Object.keys(proposals).length > 0
            }
            onClick={() => {
              setHistoryDirection("redo");
              void collaboration.runHistory("redo");
            }}
          >
            Redo
          </Button>
        </div>
        <small>
          Your Undo: {collaboration.undo}/100 grouped actions. Only your edits;
          held in this browser's memory.
        </small>
      </div>
      {!ready ? (
        <div className="workspace-card" aria-busy="true">
          <p>Waiting for the authorized shared Draft…</p>
          <div className="content-skeleton" />
        </div>
      ) : (
        <div className="draft-editor-layout">
          <Button
            className="draft-outline-toggle"
            variant="neutral"
            onClick={() => setOutlineOpen(true)}
          >
            Open Contents
          </Button>
          <aside className="workspace-card draft-outline-desktop">
            <h2>Contents</h2>
            {outline}
          </aside>
          <div className="workspace-card draft-editor-fields">
            <h2 id="draft-selected-heading" tabIndex={-1}>{active?.title}</h2>
            {documentDraft && active?.blockId && (
              <Button
                variant="neutral"
                disabled={
                  moving ||
                  collaboration.stale ||
                  collaboration.invalidLabels ||
                  Object.keys(proposals).length > 0 ||
                  !collaboration.connected ||
                  !collaboration.synced
                }
                onClick={() => {
                  collaboration.boundary();
                  collaboration.reviewMove();
                  setMoveBlock(active.blockId!);
                }}
              >
                Move this block
              </Button>
            )}
            {documentDraft &&
              !documentDraft.sections.some(
                (section) => section.blocks.length,
              ) &&
              blankSection && (
                <div className="document-first-text">
                  <EmptyStateIllustration kind="documents" />
                  <h3>Start writing your Document</h3>
                  <DocumentInsertionActions first disabled={insertionDisabled}
                    anchor={{ sectionId: blankSection.id, previousBlockId: null, nextBlockId: null }}
                    onText={addText} onGif={openGif} onDivider={openDivider} onHeader={openHeader} onStep={openStep} onCallout={openCallout} />
                </div>
              )}
            {active && documentDraft?.sections.some(section => section.blocks.some(block => block.id === active.id && block.type === "text")) && <Button variant="danger" disabled={insertionDisabled || textDeletion.preparing}
              onClick={() => { collaboration.boundary(); void textDeletion.open(active.id); }}>Delete Text</Button>}
            <DraftSelectedBlockPreview group={active} projectId={receipt.content.projectId}
              disabled={insertionDisabled}
              gifResetKey={`editor:${receipt.content.generation}:${active?.id}:${collaboration.stale}:${gifDeletion.isOpen}:${gifDeletion.preparing}`}
              onImageFailure={() => collaboration.retry()}
              onDeleteGif={() => { collaboration.boundary(); void gifDeletion.open(active!.id); }}
              onDeleteDivider={() => { collaboration.boundary(); void dividerDeletion.open(active!.id); }}
              onDeleteHeader={() => { collaboration.boundary(); void headerDeletion.open(active!.id); }} />
            {active?.calloutType && <Button variant="danger" disabled={insertionDisabled}
              onClick={() => { collaboration.boundary(); void calloutDeletion.open(active.id); }}>Delete {active.calloutType === "tip" ? "Tip" : "Alert"}</Button>}
            {body && <DraftSelectedBodyEditor
              body={body} blockId={active!.blockId!} calloutType={active?.calloutType}
              caretsEnabled={collaboration.connected && collaboration.synced && !collaboration.stale}
              disabled={collaboration.stale || moving} focusInitially={focusInserted === active!.blockId}
              onBoundary={collaboration.boundary}
              onUndo={() => {
                setHistoryDirection("undo");
                if (!Object.keys(proposals).length) void collaboration.runHistory("undo");
              }}
              onRedo={() => {
                setHistoryDirection("redo");
                if (!Object.keys(proposals).length) void collaboration.runHistory("redo");
              }}
              onFocus={focused => collaboration.focusBody(focused ? active!.blockId! : null)} />}
            {active && (
              <DraftScreenshotPanel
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
            {active?.anchor &&
              documentDraft &&
              documentDraft.sections.some(
                (section) => section.blocks.length,
              ) && (
                <DocumentInsertionActions anchor={active.anchor} disabled={insertionDisabled}
                  onText={addText} onGif={openGif} onDivider={openDivider} onHeader={openHeader} onStep={openStep} onCallout={openCallout} />
              )}
            {documentDraft?.sections.some(
              (section) => section.id === active?.id,
            ) && (
                <>
                  <Button
                    variant="neutral"
                    disabled={
                      moving ||
                      collaboration.stale ||
                      collaboration.invalidLabels ||
                      collaboration.pending > 0 ||
                      Object.keys(proposals).length > 0 ||
                      !collaboration.connected ||
                      !collaboration.synced ||
                      documentDraft.sections.length === 1
                    }
                    onClick={() => {
                      setSectionNotice("");
                      setMoveSection(active!.id);
                    }}
                  >
                    Move this Section
                  </Button>
                  {documentDraft.sections.length === 1 && (
                    <small>
                      This Document has one Section; there is no other position.
                    </small>
                  )}
                </>
              )}
            {documentDraft &&
              (active?.id === "draft" ||
                documentDraft.sections.some(
                  (section) => section.id === active?.id,
                )) && (
                <Button
                  variant="neutral"
                  disabled={
                    moving ||
                    collaboration.stale ||
                    collaboration.invalidLabels ||
                    collaboration.pending > 0 ||
                    Object.keys(proposals).length > 0 ||
                    !collaboration.connected ||
                    !collaboration.synced
                  }
                  onClick={() => {
                    setSectionNotice("");
                    createdSection.current = null;
                    setCreateSection({
                      afterSectionId:
                        active?.id === "draft" ? null : active!.id,
                    });
                  }}
                >
                  {active?.id === "draft"
                    ? "Add Section at end"
                    : "Add Section after this Section"}
                </Button>
              )}
            {active?.fields.map((field) => {
              const key = labelKey(field.path),
                id = `draft-label-${key.replaceAll(":", "-")}`;
              const value =
                proposals[key] ??
                collaboration.getLabelValue(field.path) ??
                field.value;
              const attributes = {
                disabled: collaboration.stale || moving,
                id,
                value,
                maxLength: field.maximum,
                "aria-invalid":
                  !!errors[key] ||
                  value.length > field.maximum ||
                  (!field.optional && !value.trim()),
                "aria-describedby": `${id}-help${errors[key] ? ` ${id}-error` : ""}`,
                onFocus: () => collaboration.focus(field.path),
                onBlur: () => collaboration.focus(null),
                onChange: (
                  event: React.ChangeEvent<
                    HTMLInputElement | HTMLTextAreaElement
                  >,
                ) => edit(field, event.target.value),
              };
              return (
                <div className="draft-label-field" key={key}>
                  <label htmlFor={id}>
                    {field.label}
                    {field.optional ? " (optional)" : ""}
                  </label>
                  {field.path.field === "title" ? (
                    <Input {...attributes} />
                  ) : (
                    <Textarea {...attributes} />
                  )}
                  <small id={`${id}-help`}>
                    {value.length}/{field.maximum} characters. Changes save
                    automatically.
                  </small>
                  {errors[key] && (
                    <p id={`${id}-error`} className="field-error" role="alert">
                      {errors[key]}
                    </p>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      )}
      {calloutCreation.dialog}
      {calloutDeletion.dialog}
      {textDeletion.dialog}
      {stepCreation.dialog}
      {headerCreation.dialog}
      {headerDeletion.dialog}
      {dividerCreation.dialog}
      {dividerDeletion.dialog}
      {gifCreation.dialog}
      {gifDeletion.dialog}
      {createSection && documentDraft && !collaboration.stale && (
        <DocumentSectionCreateDialog
          draft={documentDraft}
          afterSectionId={createSection.afterSectionId}
          state={collaboration.sectionCreation}
          onCreate={async (title, placement) => {
            const id = await collaboration.createSection(title, placement);
            createdSection.current = id;
            setSelected(id);
            setSectionNotice(
              `Section “${title}” added. Select its title or add Text to begin.`,
            );
          }}
          onCheck={() => void collaboration.checkSectionCreation()}
          onReview={collaboration.reviewSectionCreation}
          onClose={() => {
            collaboration.reviewSectionCreation();
            setCreateSection(null);
          }}
        />
      )}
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
            onMove={collaboration.moveBlock}
            onCheck={() => void collaboration.checkMove()}
            onReview={collaboration.reviewMove}
            onClose={() => {
              collaboration.reviewMove();
              setMoveBlock(null);
            }}
          />
        )}
      <Dialog open={outlineOpen} onOpenChange={setOutlineOpen}>
        <DialogContent>
          <DialogTitle>Draft Contents</DialogTitle>
          <DialogDescription>
            Choose a block or the Draft details.
          </DialogDescription>
          {outline}
        </DialogContent>
      </Dialog>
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
