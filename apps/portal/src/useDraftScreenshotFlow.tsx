import type { StepScreenshotCaptureAttachmentDestination } from "@ossie/shared";
import { useEffect, useRef, useState, type ReactNode, type RefObject } from "react";
import type { ContentReceipt } from "./content-types";
import type { Group } from "./draft-editor-fields";
import type { useDraftCollaboration } from "./useDraftCollaboration";
import { DocumentAnnotationWorkbench } from "./DocumentAnnotationWorkbench";
import { DocumentScreenshotReplacementDialog } from "./DocumentScreenshotReplacementDialog";
import { DocumentScreenshotRemovalDialog } from "./DocumentScreenshotRemovalDialog";
import { DocumentScreenshotAttachmentDialog } from "./DocumentScreenshotAttachmentDialog";
import { DocumentInlineRedaction } from "./DocumentInlineRedaction";
import { checkDocumentScreenshotScope } from "./document-screenshot-scope";
import { keepScreenshotReturnVisible } from "./screenshot-return-focus";
import type { DocumentScreenshotAction } from "./DocumentScreenshotActions";
import type { DocumentScreenshotTool } from "./DocumentScreenshotToolbar";

/** Screenshot workflows retain their own selected Step and focus handoff. */
export function useDraftScreenshotFlow({
  receipt,
  collaboration,
  onAccessLost,
  onNotice,
  onSelect,
  editorHeading,
}: {
  receipt: ContentReceipt;
  collaboration: ReturnType<typeof useDraftCollaboration>;
  onAccessLost: () => void;
  onNotice: (notice: string) => void;
  onSelect: (id: string) => void;
  editorHeading: RefObject<HTMLHeadingElement | null>;
}) {
  const [annotationStep, setAnnotationStep] = useState<{
    id: string;
    title: string;
    generation: number;
    tool: Exclude<DocumentScreenshotTool, "redact" | "crop">;
    initialCrop: boolean;
    markId?: string;
  } | null>(null);
  const [redactionStep, setRedactionStep] = useState<{ id: string; generation: number } | null>(null);
  const pendingRedaction = useRef<typeof redactionStep>(null);
  const inlineStep = redactionStep?.id ?? annotationStep?.id;
  const [returnMark, setReturnMark] = useState<{ stepId: string; id: string; pencil: boolean } | null>(null);
  const restoreInlineFocus = useRef<string | undefined>(undefined);
  useEffect(() => {
    if (inlineStep) restoreInlineFocus.current = inlineStep;
    else if (restoreInlineFocus.current) {
      const section = document.getElementById(`document-screenshot-${restoreInlineFocus.current}`);
      const mark = returnMark?.stepId === restoreInlineFocus.current
        ? section?.querySelector<SVGElement>(`[data-annotation-id="${CSS.escape(returnMark.id)}"]`) : null;
      const pencil = mark && section?.querySelector<HTMLButtonElement>("[data-edit-annotation]:not(:disabled)");
      const target = section?.querySelector<HTMLButtonElement>("[data-screenshot-tool]:not(:disabled)");
      restoreInlineFocus.current = undefined;
      if (mark) {
        const origin = returnMark?.pencil && pencil ? pencil : mark;
        origin.focus({ preventScroll: true });
        if (document.activeElement === origin) return;
        // A cropped image can still be hidden until its dimensions are known.
        if (pencil) { pencil.focus({ preventScroll: true }); return; }
      }
      (target ?? editorHeading.current)?.focus({ preventScroll: true });
    }
  }, [inlineStep, editorHeading, returnMark]);
  const [replacement, setReplacement] = useState<{
    id: string;
    title: string;
    assetId: string;
  } | null>(null);
  const replacementTrigger = useRef<HTMLButtonElement>(null);
  const removalTrigger = useRef<HTMLButtonElement>(null),
    screenshotHeading = useRef<HTMLHeadingElement>(null);
  const [removal, setRemoval] = useState<{ id: string; title: string } | null>(
    null,
  );
  const wasRemoving = useRef(false);
  useEffect(() => {
    if (removal) wasRemoving.current = true;
    else if (wasRemoving.current) {
      wasRemoving.current = false;
      const target = removalTrigger.current ?? screenshotHeading.current;
      target?.focus();
    }
  }, [removal]);
  const wasReplacing = useRef(false);
  useEffect(() => {
    if (replacement) wasReplacing.current = true;
    else if (wasReplacing.current) {
      wasReplacing.current = false;
      const target = replacementTrigger.current;
      target?.focus();
      if (target) return keepScreenshotReturnVisible(target);
    }
  }, [replacement]);
  const [attachment, setAttachment] = useState<{
    id: string;
    title: string;
    capture?: StepScreenshotCaptureAttachmentDestination;
    pastedImage?: File;
  } | null>(null);
  const attachmentTrigger = useRef<HTMLButtonElement>(null),
    wasAttaching = useRef(false);
  useEffect(() => {
    if (attachment) wasAttaching.current = true;
    else if (wasAttaching.current) {
      wasAttaching.current = false;
      (attachmentTrigger.current ?? screenshotHeading.current)?.focus();
    }
  }, [attachment]);
  const [isPreparing, setPreparing] = useState(false);
  const alive = useRef(false),
    preparing = useRef(false);
  useEffect(() => {
    alive.current = true;
    return () => { alive.current = false; };
  }, []);
  async function open(
    active: Group | undefined,
    unresolved: boolean,
    action: Exclude<DocumentScreenshotAction, "capture"> | "annotate" | "redact",
    { capture, current = () => true, tool = "select", markId, pastedImage }: {
      capture?: StepScreenshotCaptureAttachmentDestination;
      current?: () => boolean;
      tool?: DocumentScreenshotTool;
      markId?: string;
      pastedImage?: File;
    } = {},
  ) {
    if (
      !active || preparing.current || inlineStep || unresolved ||
      !collaboration.connected || !collaboration.synced ||
      (action === "attach" ? active.assetId !== null : !active.assetId)
      || !current() || capture && (!collaboration.sourceReady || collaboration.attachment.unknown || collaboration.attachment.pending)
    ) return false;
    const candidate = {
      id: active.id,
      title: active.fields[0]?.value ?? active.title,
      assetId: active.assetId,
    };
    const pencil = !!document.activeElement?.hasAttribute("data-edit-annotation");
    preparing.current = true; setPreparing(true);
    try {
      // Capture Return already checked the fixed saved receipt and original native
      // target. A second generic refresh drops sourceReady and retires that same
      // owned check. Ordinary Library/annotation openings still prepare normally.
      if (!capture) await collaboration.prepareAnnotations();
      if (!alive.current || !current()) return false;
      onSelect(candidate.id);
      setReturnMark(markId ? { stepId: candidate.id, id: markId, pencil } : null);
      if (action === "attach") setAttachment({ ...candidate, capture, pastedImage });
      else if (action === "annotate") setAnnotationStep({ ...candidate, generation: receipt.content.generation,
        tool: tool === "crop" || tool === "redact" ? "select" : tool, initialCrop: tool === "crop", markId });
      else if (action === "redact") beginRedaction(candidate.id, receipt.content.generation);
      else if (action === "replace" && candidate.assetId) setReplacement({ ...candidate, assetId: candidate.assetId });
      else setRemoval(candidate);
      collaboration.focus(null); return true;
    } catch (reason) {
      if (alive.current) onNotice(reason instanceof Error ? reason.message : "Reconnect before changing this screenshot.");
      return false;
    } finally { preparing.current = false; if (alive.current) setPreparing(false); }
  }
  function pasteImage(active: Group | undefined, disabled: boolean, file: File | null) {
    if (!file) return "Choose one PNG, JPEG, WebP or GIF image.";
    if (active?.assetId === undefined) return "Paste an image into a Step without a screenshot.";
    if (active.assetId) return "This Step already has an image. Use Replace screenshot to change it.";
    if (disabled || preparing.current || inlineStep || !collaboration.connected || !collaboration.synced)
      return "Wait for your changes to sync, then paste or drop the image again.";
    void open(active, false, "attach", { pastedImage: file });
  }
  function beginRedaction(id: string, generation: number) {
    const review = { id, generation };
    pendingRedaction.current = review;
    setAnnotationStep(null);
    setRedactionStep(review);
  }
  function closeRedaction() {
    pendingRedaction.current = null;
    setRedactionStep(null);
  }
  function denyRedaction() {
    if (!pendingRedaction.current) return;
    closeRedaction();
    onAccessLost();
  }
  let view: ReactNode = null, inlineView: ReactNode = null;
  if (removal)
    view = (
      <DocumentScreenshotRemovalDialog
        contentId={receipt.content.id}
        projectId={receipt.content.projectId}
        generation={receipt.content.generation}
        stepId={removal.id}
        stepTitle={removal.title}
        connected={
          collaboration.connected &&
          collaboration.synced &&
          !collaboration.invalidLabels &&
          collaboration.pending === 0
        }
        onDenied={() => {
          setRemoval(null);
          onAccessLost();
        }}
        onAccepted={collaboration.acceptRemovalState}
        onClose={() => setRemoval(null)}
        onDone={() => {
          setRemoval(null);
          onNotice("Screenshot removal confirmed.");
        }}
        onReconnect={collaboration.retry}
        finalFocus={() =>
          removalTrigger.current?.isConnected
            ? removalTrigger.current
            : screenshotHeading.current
        }
      />
    );
  else if (replacement)
    view = (
      <DocumentScreenshotReplacementDialog
        contentId={receipt.content.id}
        projectId={receipt.content.projectId}
        generation={receipt.content.generation}
        stepId={replacement.id}
        stepTitle={replacement.title}
        currentAssetId={replacement.assetId}
        connected={
          collaboration.connected &&
          collaboration.synced &&
          !collaboration.invalidLabels &&
          collaboration.pending === 0
        }
        onDenied={() => {
          setReplacement(null);
          onAccessLost();
        }}
        onAccepted={collaboration.acceptReplacementState}
        onClose={() => setReplacement(null)}
        onDone={() => {
          setReplacement(null);
          onNotice("Screenshot replacement confirmed.");
        }}
        onReconnect={collaboration.retry}
        finalFocus={() =>
          replacementTrigger.current?.isConnected
            ? replacementTrigger.current
            : screenshotHeading.current
        }
      />
    );
  if (redactionStep)
    inlineView = (
      <DocumentInlineRedaction
        contentId={receipt.content.id}
        projectId={receipt.content.projectId}
        generation={redactionStep.generation}
        stepId={redactionStep.id}
        connected={collaboration.connected && collaboration.synced && !collaboration.invalidLabels && collaboration.pending === 0}
        stale={collaboration.stale || receipt.content.generation !== redactionStep.generation}
        authority={async () => {
          const result = await checkDocumentScreenshotScope(receipt.content.id, receipt.content.projectId, redactionStep.generation);
          if (!alive.current || pendingRedaction.current !== redactionStep) return "denied";
          if (result === "denied") denyRedaction();
          if (result === "stale") collaboration.retry();
          return result;
        }}
        onDenied={denyRedaction}
        onAccepted={collaboration.acceptRedactionState}
        onClose={closeRedaction}
        onDone={() => {
          closeRedaction();
          onNotice("Redacted copy saved.");
        }}
        onReconnect={collaboration.retry}
      />
    );
  else if (annotationStep)
    inlineView = (
      <DocumentAnnotationWorkbench
        contentId={receipt.content.id}
        projectId={receipt.content.projectId}
        generation={annotationStep.generation}
        stepId={annotationStep.id}
        stepTitle={annotationStep.title}
        presence={collaboration.presence}
        connected={
          collaboration.connected &&
          collaboration.synced &&
          !collaboration.invalidLabels &&
          collaboration.pending === 0
        }
        stale={collaboration.stale || receipt.content.generation !== annotationStep.generation}
        inlineTool={annotationStep.tool}
        inlineSelectedId={annotationStep.markId}
        inlineInitialCrop={annotationStep.initialCrop}
        onInlineRedact={() => beginRedaction(annotationStep.id, annotationStep.generation)}
        onInlineToolChange={tool => setAnnotationStep(previous => previous ? { ...previous, tool } : previous)}
        onClose={() => setAnnotationStep(null)}
        onUnavailable={() => {
          setAnnotationStep(null);
          onAccessLost();
        }}
        onAccepted={collaboration.acceptAnnotationState}
        onRedactionAccepted={collaboration.acceptRedactionState}
        onReplacementAccepted={collaboration.acceptReplacementState}
        onSaved={(outcome) => {
          setAnnotationStep(null);
          onNotice(
            outcome.operation?.changed
              ? "Annotations saved."
              : "The saved annotations already match your review.",
          );
        }}
        onReconnect={collaboration.retry}
      />
    );
  if (attachment)
    view = (
      <DocumentScreenshotAttachmentDialog
        contentId={receipt.content.id}
        projectId={receipt.content.projectId}
        generation={receipt.content.generation}
        stepId={attachment.id}
        stepTitle={attachment.title}
        currentAssetId={null}
        initialCapture={attachment.capture}
        pastedImage={attachment.pastedImage}
        connected={
          collaboration.connected && collaboration.synced &&
          !collaboration.invalidLabels && collaboration.pending === 0
        }
        onDenied={() => {
          setAttachment(null);
          onAccessLost();
        }}
        onAccepted={collaboration.acceptAttachmentState}
        onClose={() => setAttachment(null)}
        onDone={() => {
          setAttachment(null);
          onNotice("Screenshot attachment confirmed.");
        }}
        onReconnect={collaboration.retry}
        finalFocus={() =>
          attachmentTrigger.current?.isConnected
            ? attachmentTrigger.current
            : screenshotHeading.current
        }
      />
    );
  return {
    view, inlineView, inlineStep, returnMark, redacting: !!redactionStep, open, pasteImage,
    openInline: (group: Group | undefined, unresolved: boolean, tool: DocumentScreenshotTool, markId?: string) =>
      open(group, unresolved, tool === "redact" ? "redact" : "annotate", { tool, markId }),
    openCaptured: (active: Group, unresolved: boolean, capture: StepScreenshotCaptureAttachmentDestination, current: () => boolean) => open(active, unresolved, "attach", { capture, current }), preparing: isPreparing, isPreparing: () => preparing.current, replacementTrigger,
    removalTrigger, attachmentTrigger, screenshotHeading,
  };
}
