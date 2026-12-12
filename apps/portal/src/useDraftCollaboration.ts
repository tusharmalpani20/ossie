import { editActionTitle } from "./demo-action-name";
import { draftConnectionFeedback, initialDraftConnectionFailure } from "./draft-connection-feedback";
import { confirmedDeletionFeedback } from "./draft-history-feedback";
import { StepScreenshotCaptureIdentities } from './step-screenshot-capture-identity';
import { runDraftSemanticHistory } from "./draft-semantic-history-dispatch";
import { DraftDemoScreenCropController } from "./draft-demo-screen-crop-controller";
import { createDraftDemoScreenCropActions } from "./draft-demo-screen-crop-actions";
import { createDraftSectionHistoryActions } from "./draft-section-history-actions";
import { DraftCaptureBatchController } from "./draft-capture-batch-controller";
import { DraftCaptureBatchIntake } from "./draft-capture-batch-intake";
import { createDraftDemoTextNoteSaveActions } from "./draft-demo-text-note-save-actions";
import type { DraftDemoTextNoteSaveController } from "./draft-demo-text-note-save-controller";
import { createDraftDemoTextNoteActions } from "./draft-demo-text-note-actions";
import type { DraftDemoTextNoteController } from "./draft-demo-text-note-controller";
import { getDemoBody } from "@ossie/shared";
import { createDraftDemoHighlightActions } from "./draft-demo-highlight-actions";
import { createDraftDemoHighlightSaveActions } from "./draft-demo-highlight-save-actions";
import type { DraftDemoHighlightController } from "./draft-demo-highlight-controller";
import type { DraftDemoHighlightSaveController } from "./draft-demo-highlight-save-controller";
import {createDraftDemoCtaSaveActions} from "./draft-demo-cta-save-actions";
import type {DraftDemoCtaSaveController} from "./draft-demo-cta-save-controller";
import {createDraftDemoSettingsControllers} from "./draft-demo-settings-controllers";
import { DraftDemoCtaController } from "./draft-demo-cta-controller";
import { createDraftDemoCtaActions } from "./draft-demo-cta-actions";
import { DraftDemoScreenReplacementController } from "./draft-demo-screen-replacement-controller";
import { createDraftCoverActions } from "./draft-cover-actions";
import { createDraftIconActions } from "./draft-icon-actions";
import { createDraftMetadataActions } from "./draft-metadata-actions";
import { createDraftDemoScreenReplacementActions } from "./draft-demo-screen-replacement-actions";
import { createDraftDemoGuideActions } from "./draft-demo-guide-actions";
import { DraftDemoGuideController } from "./draft-demo-guide-controller";
import { createDraftDemoGuideDestinationActions } from "./draft-demo-guide-destination-actions";
import type { DraftDemoGuideDestinationController } from "./draft-demo-guide-destination-controller";
import { createDraftGuideAppearanceActions } from "./draft-guide-appearance-actions";
import { createDraftGuidePointActions } from "./draft-guide-point-actions";
import { initialDraftCollaborationView as initial, type DraftCollaborationView as View, type DraftPresence as Presence } from "./draft-collaboration-view";
import { createDraftDemoChapterMoveActions } from "./draft-demo-chapter-move-actions";
import { DraftDemoChapterMoveController } from "./draft-demo-chapter-move-controller";
import { createDraftDemoScreenMoveActions } from "./draft-demo-screen-move-actions";
import { DraftDemoScreenMoveController } from "./draft-demo-screen-move-controller";
import { createDraftDemoScreenActions } from "./draft-demo-screen-actions";
import { createDraftDemoChapterActions } from "./draft-demo-chapter-actions";
import { DraftDemoChapterController } from "./draft-demo-chapter-controller";
import { DraftDemoScreenController } from "./draft-demo-screen-controller";
import { draftActionsUnresolved } from "./draft-actions-state";
import { generationOperationView } from "./draft-generation-operation-view";
import { createDraftInsertionControllers } from "./draft-insertion-controllers";
import { DraftGifController } from "./draft-gif-controller";
import { useEffect, useMemo, useRef, useState } from "react";
import type { HocuspocusProvider } from "@hocuspocus/provider";
import { LocalAwarenessProvider } from "./local-awareness-provider";
import { reconnectDraftProvider } from "./draft-reconnect";
import { useDraftPendingRecovery } from "./useDraftPendingRecovery";
import * as Y from "yjs";
import { ySyncPluginKey } from "@tiptap/y-tiptap";
import {
  ActorDraftUndo,
  CONTENT_DELETED_CLOSE_CODE,
  decodeDraft,
  getDraftLabel,
  getDocumentBody,
  type DocumentSectionPlacement,
  type DocumentBlockPlacement,
  type Draft,
  type DraftLabelPath,
} from "@ossie/shared";
import { api, ApiError } from "./api";
import {
  DraftSessionHistory,
  type HistoryDirection,
} from "./draft-session-history";
import { DraftModernSectionController } from "./draft-modern-section-controller";
import { DraftSectionController } from "./draft-section-controller";
import { invalidateDraftGeneration } from "./draft-generation-boundary";
import { DraftDividerController } from "./draft-divider-controller";
import { DraftHeaderController } from "./draft-header-controller";
import { DraftCalloutController } from "./draft-callout-controller";
import { DraftStepController } from "./draft-step-controller";
import { createDraftCreationActions } from "./draft-creation-actions";
import { createScreenshotAcceptance } from "./draft-screenshot-acceptance";
import { DraftRedactionController } from "./draft-redaction-controller";
import { DraftAttachmentController } from "./draft-attachment-controller";
import { DraftRemovalController } from "./draft-removal-controller";
import { DraftReplacementController } from "./draft-replacement-controller";
import { DraftAnnotationController } from "./draft-annotation-controller";
import { DraftTextController } from "./draft-text-controller";
import { DraftMoveController } from "./draft-move-controller";
import type { DocumentSectionMove, DocumentBlockMove } from "@ossie/shared";
import type { ContentReceipt } from "./content-types";

export function labelKey(path: DraftLabelPath) {
  return `${path.type}:${"id" in path ? path.id : ""}:${path.field}`;
}

/** The HTTP projection identifies the room; only the server sync initializes Yjs. */
export function useDraftCollaboration(
  receipt: ContentReceipt,
  onAccessLost: () => void,
  actorUserId: string,
) {
  const [view, setView] = useState<View>(initial);
  const reconnectScope = `${actorUserId}:${receipt.content.id}:${receipt.content.generation}`;
  const pendingRecovery = useDraftPendingRecovery(view.pending > 0 && view.connected && view.synced && !view.stale,
    reconnectScope);
  const customActionName = useRef<string | null>(null);
  const runtime = useRef<{
    content: Pick<ContentReceipt["content"], "id" | "projectId" | "generation">;
    doc: Y.Doc;
    stepScreenshotIdentities: StepScreenshotCaptureIdentities;
    provider: HocuspocusProvider;
    undo: ActorDraftUndo;
    history: DraftSessionHistory;
    captureBatches: DraftCaptureBatchController;
    captureBatchIntake: DraftCaptureBatchIntake;
    redactions: DraftRedactionController;
    attachments: DraftAttachmentController;
    removals: DraftRemovalController;
    replacements: DraftReplacementController;
    annotations: DraftAnnotationController;
    moves: DraftMoveController;
    texts: DraftTextController;
    steps: DraftStepController;
    demoScreens: DraftDemoScreenController;
    demoScreenReplacements: DraftDemoScreenReplacementController;
    demoScreenCrops: DraftDemoScreenCropController;
    demoChapters: DraftDemoChapterController;
    demoScreenMoves: DraftDemoScreenMoveController;
    demoChapterMoves: DraftDemoChapterMoveController;
    demoGuideDestinations: DraftDemoGuideDestinationController;
    demoGuides: DraftDemoGuideController;
    demoCtas: DraftDemoCtaController;
    demoCtaSaves: DraftDemoCtaSaveController;
    demoHighlights: DraftDemoHighlightController;
    demoTextNotes: DraftDemoTextNoteController;
    demoTextNoteSaves: DraftDemoTextNoteSaveController;
    demoHighlightSaves: DraftDemoHighlightSaveController;
    dividers: DraftDividerController;
    gifs: DraftGifController;
    headers: DraftHeaderController;
    callouts: DraftCalloutController;
    sectionMoves: DraftSectionController;
    sectionCreations: DraftModernSectionController;
    sectionCreationProposal: string;
    sectionProposal: string;
    denied: boolean;
    stale: boolean;
    check: () => Promise<void>;
    reconnect: () => Promise<void>;
    nativeSourceReady: () => boolean;
    nativeMetadataReady: () => boolean;
  } | null>(null);
  // Preserve room identity tokens across renders, including identical-byte room replacements.
  const cropActions = useMemo(() => createDraftDemoScreenCropActions(() => runtime.current), []);
  const coverActions = useMemo(() => createDraftCoverActions(() => runtime.current), []);
  const iconActions = useMemo(() => createDraftIconActions(() => runtime.current), []);
  const metadataActions = useMemo(() => createDraftMetadataActions(() => runtime.current), []);
  const access = useRef(onAccessLost);
  access.current = onAccessLost;
  useEffect(() => {
    let active = true,
      authoritySequence = 0;
    const doc = new Y.Doc();
    const stepScreenshotIdentities = new StepScreenshotCaptureIdentities(doc);
    const undo = new ActorDraftUndo(doc);
    undo.manager.addTrackedOrigin(ySyncPluginKey);
    let connected = false,
      synced = false,
      error = "";
    let lastReadableDraft: Draft | null = null;
    let initialized = false;
    let authorityConfirmed = false;
    let checkingAccess = false;
    let invalidLabels = false;
    const invalidMessage =
      "Some Draft content exceeds its limits or is incomplete. Correct the text below, then reconnect to save.";
    let provider: HocuspocusProvider;
    let redactions: DraftRedactionController;
    let attachments: DraftAttachmentController;
    let removals: DraftRemovalController;
    let replacements: DraftReplacementController;
    let annotations: DraftAnnotationController;
    let moves: DraftMoveController;
    let captureBatches: DraftCaptureBatchController;
    let captureBatchIntake: DraftCaptureBatchIntake;
    let texts: DraftTextController;
    let steps: DraftStepController;
    let demoScreens: DraftDemoScreenController;
    let demoScreenReplacements: DraftDemoScreenReplacementController;
    let demoScreenCrops: DraftDemoScreenCropController;
    let demoChapters: DraftDemoChapterController;
    let demoScreenMoves: DraftDemoScreenMoveController;
    let demoChapterMoves: DraftDemoChapterMoveController;
    let demoGuideDestinations: DraftDemoGuideDestinationController;
    let demoGuides: DraftDemoGuideController;
    let demoCtas: DraftDemoCtaController;
    let demoCtaSaves: DraftDemoCtaSaveController;
    let demoHighlights: DraftDemoHighlightController;
    let demoTextNotes: DraftDemoTextNoteController;
    let demoTextNoteSaves: DraftDemoTextNoteSaveController;
    let demoHighlightSaves: DraftDemoHighlightSaveController;
    let dividers: DraftDividerController;
    let gifs: DraftGifController;
    let headers: DraftHeaderController;
    let callouts: DraftCalloutController;
    let sectionMoves: DraftSectionController;
    let sectionCreations: DraftModernSectionController;
    const history = new DraftSessionHistory(undo, () => publish());
    setView(initial);
    const publish = () => {
      if (active && runtime.current?.stale && !runtime.current.denied) {
        setView(previous => ({
          ...previous,
          sourceReady: false,
          checkingAccess: false,
          captureBatch: generationOperationView(captureBatches, initial.captureBatch),
          captureBatchSource: { ...initial.captureBatchSource },
          demoScreen: generationOperationView(demoScreens, initial.demoScreen),
          demoScreenReplacement: generationOperationView(demoScreenReplacements, initial.demoScreenReplacement),
          demoScreenCrop: generationOperationView(demoScreenCrops, initial.demoScreenCrop),
          demoChapter: generationOperationView(demoChapters, initial.demoChapter),
          demoScreenMove: generationOperationView(demoScreenMoves, initial.demoScreenMove),
          demoChapterMove: generationOperationView(demoChapterMoves, initial.demoChapterMove),
          demoGuideDestination: generationOperationView(demoGuideDestinations, initial.demoGuideDestination),
          demoGuide: generationOperationView(demoGuides, initial.demoGuide),
          demoCta: generationOperationView(demoCtas, initial.demoCta),
          demoCtaSave: generationOperationView(demoCtaSaves, initial.demoCtaSave),
          demoHighlight: generationOperationView(demoHighlights, initial.demoHighlight),
          demoTextNote: generationOperationView(demoTextNotes, initial.demoTextNote),
          demoTextNoteSave: generationOperationView(demoTextNoteSaves, initial.demoTextNoteSave),
          demoHighlightSave: generationOperationView(demoHighlightSaves, initial.demoHighlightSave),
          step: steps ? { ...steps.view } : { ...initial.step },
          gif: gifs ? { ...gifs.view } : { ...initial.gif },
          divider: dividers ? { ...dividers.view } : { ...initial.divider },
          header: headers ? { ...headers.view } : { ...initial.header },
          callout: callouts ? { ...callouts.view } : { ...initial.callout },
          sectionCreation: generationOperationView(sectionCreations, initial.sectionCreation),
          text: generationOperationView(texts, initial.text),
          redaction: redactions ? { ...redactions.view } : { ...initial.redaction },
          attachment: attachments ? { ...attachments.view } : { ...initial.attachment },
          removal: removals ? { ...removals.view } : { ...initial.removal },
          replacement: replacements ? { ...replacements.view } : { ...initial.replacement },
          annotation: annotations ? { ...annotations.view } : { ...initial.annotation },
          historyBusy: history.busy, historyUnavailable: history.unavailable
        }));
        return;
      }
      if (
        !active ||
        !provider ||
        runtime.current?.denied ||
        runtime.current?.stale
      )
        return;
      let draft = lastReadableDraft;
      if (initialized) {
        try {
          draft = decodeDraft(Y.encodeStateAsUpdate(doc));
          lastReadableDraft = draft;
          invalidLabels = false;
          if (error === invalidMessage) error = "";
        } catch {
          invalidLabels = true;
          error = invalidMessage;
        }
      }
      const presence: Presence[] = [];
      for (const [clientId, state] of provider.awareness?.getStates() ?? []) {
        if (clientId === doc.clientID) continue;
        const user = state.user as { id?: unknown; name?: unknown } | undefined;
        if (typeof user?.id === "string" && typeof user.name === "string")
          presence.push({
            id: user.id,
            name: user.name,
            field: typeof state.field === "string" ? state.field : null,
          });
      }
      setView({
        draft,
        connected,
        synced,
        sourceReady: active && connected && synced && authorityConfirmed && !invalidLabels && !error,
        checkingAccess,
        pending: provider.unsyncedChanges,
        error,
        undo: history.undo.length,
        redo: history.redo.length,
        historyBusy: history.busy,
        historyUnavailable: history.unavailable,
        captureBatch: generationOperationView(captureBatches, initial.captureBatch),
        captureBatchSource: captureBatchIntake ? { ...captureBatchIntake.view } : { ...initial.captureBatchSource },
        redaction: redactions ? { ...redactions.view } : { ...initial.redaction },
        attachment: attachments ? { ...attachments.view } : { ...initial.attachment },
        removal: removals ? { ...removals.view } : { ...initial.removal },
        replacement: replacements ? { ...replacements.view } : { ...initial.replacement },
        annotation: annotations ? { ...annotations.view } : { ...initial.annotation },
        move: moves ? { ...moves.view } : { ...initial.move },
        text: texts ? { ...texts.view } : { ...initial.text },
        demoScreen: generationOperationView(demoScreens, initial.demoScreen),
          demoScreenReplacement: generationOperationView(demoScreenReplacements, initial.demoScreenReplacement),
          demoScreenCrop: generationOperationView(demoScreenCrops, initial.demoScreenCrop),
        demoChapter: generationOperationView(demoChapters, initial.demoChapter),
        demoScreenMove: generationOperationView(demoScreenMoves, initial.demoScreenMove),
        demoChapterMove: generationOperationView(demoChapterMoves, initial.demoChapterMove),
        demoGuideDestination: generationOperationView(demoGuideDestinations, initial.demoGuideDestination),
        demoGuide: generationOperationView(demoGuides, initial.demoGuide),
        demoCta: generationOperationView(demoCtas, initial.demoCta),
        demoCtaSave: generationOperationView(demoCtaSaves, initial.demoCtaSave),
          demoHighlight: generationOperationView(demoHighlights, initial.demoHighlight),
          demoTextNote: generationOperationView(demoTextNotes, initial.demoTextNote),
          demoTextNoteSave: generationOperationView(demoTextNoteSaves, initial.demoTextNoteSave),
          demoHighlightSave: generationOperationView(demoHighlightSaves, initial.demoHighlightSave),
        step: steps ? { ...steps.view } : { ...initial.step },
        gif: gifs ? { ...gifs.view } : { ...initial.gif },
        divider: dividers ? { ...dividers.view } : { ...initial.divider },
        header: headers ? { ...headers.view } : { ...initial.header },
        callout: callouts ? { ...callouts.view } : { ...initial.callout },
        sectionMove: sectionMoves
          ? { ...sectionMoves.view }
          : { ...initial.sectionMove },
        sectionProposal: runtime.current?.sectionProposal ?? "",
        sectionCreation: sectionCreations
          ? { ...sectionCreations.view }
          : { ...initial.sectionCreation },
        sectionCreationProposal: runtime.current?.sectionCreationProposal ?? "",
        presence,
        stale: false,
        invalidLabels,
      });
    };
    const deny = () => {
      if (!active || runtime.current?.denied) return;
      // Retire already-started reads before they can publish a generation change.
      authoritySequence++;
      checkingAccess = false;
      if (runtime.current) runtime.current.denied = true;
      captureBatchIntake?.destroy();
      captureBatches?.destroy();
      redactions?.destroy();
      attachments?.destroy();
      removals?.destroy();
      replacements?.destroy();
      annotations?.destroy();
      moves?.destroy();
      steps?.destroy();
      demoScreens?.destroy();
      demoScreenReplacements?.destroy();
      demoScreenCrops?.destroy();
      demoChapters?.destroy();
      demoScreenMoves?.destroy();
      demoChapterMoves?.destroy();
      demoGuideDestinations?.destroy();
      demoGuides?.destroy(); demoCtas?.destroy(); demoCtaSaves?.destroy(); demoHighlights?.destroy(); demoTextNotes?.destroy(); demoTextNoteSaves?.destroy(); demoHighlightSaves?.destroy();
      callouts?.destroy();
      headers?.destroy();
      dividers?.destroy();
      gifs?.destroy();
      texts?.destroy();
      sectionMoves?.destroy();
      sectionCreations?.destroy();
      provider.disconnect();
      setView(initial);
      access.current();
    };
    const check = async () => {
      if (!active || runtime.current?.denied) return;
      const sequence = ++authoritySequence;
      authorityConfirmed = false;
      checkingAccess = true;
      publish();
      try {
        const current = await api<ContentReceipt>(
          `/api/contents/${encodeURIComponent(receipt.content.id)}`,
        );
        if (!active || sequence !== authoritySequence) return;
        if (
          current.content.projectId !== receipt.content.projectId ||
          current.content.kind !== receipt.content.kind
        ) {
          deny();
        } else if (current.content.generation !== receipt.content.generation) {
          if (runtime.current) runtime.current.stale = true;
          captureBatchIntake?.destroy();
          const captureBatch = generationOperationView(captureBatches, initial.captureBatch, true);
          // An unresolved screenshot inverse retains its exact identity after Restore.
          // Its eventual receipt can confirm the old write without applying old bytes.
          if (!redactions?.view.pending && !redactions?.view.unknown) redactions?.destroy();
          if (!attachments?.view.pending && !attachments?.view.unknown) attachments?.destroy();
          if (!removals?.view.pending && !removals?.view.unknown) removals?.destroy();
          if (!replacements?.view.pending && !replacements?.view.unknown) replacements?.destroy();
          if (!annotations?.view.pending && !annotations?.view.unknown) annotations?.destroy();
          moves?.destroy();
          if (!gifs?.view.pending && !gifs?.view.unknown) gifs?.destroy();
          if (!dividers?.view.pending && !dividers?.view.unknown) dividers?.destroy();
          if (!headers?.view.pending && !headers?.view.unknown) headers?.destroy();
          if (!callouts?.view.pending && !callouts?.view.unknown) callouts?.destroy();
          if (!steps?.view.pending && !steps?.view.unknown) steps?.destroy();
          const demoScreenReplacement = generationOperationView(demoScreenReplacements, initial.demoScreenReplacement, true);
          const demoScreenCrop = generationOperationView(demoScreenCrops, initial.demoScreenCrop, true);
          const demoScreen = generationOperationView(demoScreens, initial.demoScreen, true);
          const demoChapter = generationOperationView(demoChapters, initial.demoChapter, true);
          const demoScreenMove = generationOperationView(demoScreenMoves, initial.demoScreenMove, true);
          const demoChapterMove = generationOperationView(demoChapterMoves, initial.demoChapterMove, true);
          const demoGuideDestination = generationOperationView(demoGuideDestinations, initial.demoGuideDestination, true);
          const demoGuide = generationOperationView(demoGuides, initial.demoGuide, true);
          const demoCta = generationOperationView(demoCtas, initial.demoCta, true);
          const demoCtaSave = generationOperationView(demoCtaSaves, initial.demoCtaSave, true);
          const demoHighlight = generationOperationView(demoHighlights, initial.demoHighlight, true);
          const demoTextNote = generationOperationView(demoTextNotes, initial.demoTextNote, true);
          const demoTextNoteSave = generationOperationView(demoTextNoteSaves, initial.demoTextNoteSave, true);
          const demoHighlightSave = generationOperationView(demoHighlightSaves, initial.demoHighlightSave, true);
          const text = generationOperationView(texts, initial.text, true);
          sectionMoves?.destroy();
          const sectionCreation = generationOperationView(sectionCreations, initial.sectionCreation, true);
          provider.disconnect();
          setView((previous) => ({
            ...previous,
            connected: false,
            sourceReady: false,
            checkingAccess: false,
            stale: true,
            presence: [],
            captureBatch, captureBatchSource: { ...initial.captureBatchSource },
            demoScreen,
            demoScreenReplacement,
            demoScreenCrop,
            demoChapter,
            demoScreenMove,
            demoChapterMove,
            demoGuideDestination,
            demoGuide, demoCta, demoCtaSave, demoHighlight, demoHighlightSave, demoTextNote, demoTextNoteSave,
            step: steps ? { ...steps.view } : { ...initial.step },
            gif: gifs ? { ...gifs.view } : { ...initial.gif },
            divider: dividers ? { ...dividers.view } : { ...initial.divider },
            header: headers ? { ...headers.view } : { ...initial.header },
            callout: callouts ? { ...callouts.view } : { ...initial.callout },
            redaction: redactions ? { ...redactions.view } : { ...initial.redaction },
            attachment: attachments ? { ...attachments.view } : { ...initial.attachment },
            removal: removals ? { ...removals.view } : { ...initial.removal },
            replacement: replacements ? { ...replacements.view } : { ...initial.replacement },
            annotation: annotations ? { ...annotations.view } : { ...initial.annotation },
            move: { ...initial.move },
            text,
            sectionMove: { ...initial.sectionMove },
            sectionProposal: "",
            sectionCreation,
            sectionCreationProposal: "",
            historyBusy: history.busy,
            error:
              "This Draft was replaced by a newer generation. Local proposals are retained here but cannot be applied to the new Draft. Discard them explicitly to reopen the current Draft.",
          }));
        } else {
          authorityConfirmed = true;
          if (connected && synced && !invalidLabels) {
            error = "";
            publish();
          }
        }
      } catch (failure) {
        if (!active || sequence !== authoritySequence) return;
        if (
          failure instanceof ApiError &&
          [401, 403, 404, 410].includes(failure.status)
        )
          deny();
        else {
          error =
            initialized ? "We couldn't confirm Draft access. Your local changes remain here. Retry connecting." : "We couldn't confirm Draft access. Retry connecting.";
          publish();
        }
      } finally {
        // Only the latest read in this live room owns its pending indicator.
        if (active && sequence === authoritySequence && !runtime.current?.denied) {
          checkingAccess = false;
          publish();
        }
      }
    };
    const url = new URL(
      `/api/collaboration/${encodeURIComponent(receipt.content.id)}/${receipt.content.generation}`,
      location.origin,
    );
    url.protocol = location.protocol === "https:" ? "wss:" : "ws:";
    provider = new LocalAwarenessProvider({
      url: url.href,
      name: `draft:${receipt.content.id}:${receipt.content.generation}`,
      document: doc,
      flushDelay: 500,
      onStatus: ({ status }) => {
        connected = status === "connected";
        if (!connected) {
          provider?.awareness?.setLocalStateField("cursor", null);
          synced = false;
          error = draftConnectionFeedback(status, initialized, !!provider?.hasUnsyncedChanges, error);
        }
        publish();
        if (connected && active && runtime.current?.doc === doc) void check();
      },
      onSynced: ({ state }) => {
        synced = state;
        if (state) {
          initialized = true;
          error = "";
        }
        publish();
      },
      onStateless: ({ payload }) => {
        try { captureBatchIntake?.notify(JSON.parse(payload)); } catch { /* Ignore unrelated or malformed stateless messages. */ }
      },
      onUnsyncedChanges: () => publish(),
      onAwarenessChange: () => publish(),
      onAuthenticationFailed: () => {
        connected = false;
        synced = false;
        error =
          "The connection could not be authorized. Checking current Draft access…";
        publish();
        void check();
      },
      onDisconnect: ({ event }) => {
        // A quick Restore can make the HTTP read succeed again. Retire this
        // deleted room immediately rather than revive its private editor state.
        if (event.code === CONTENT_DELETED_CLOSE_CODE) {
          deny();
          return;
        }
        provider?.awareness?.setLocalStateField("cursor", null);
        connected = false;
        synced = false;
        publish();
        void check();
      },
    });
    moves = new DraftMoveController(
      receipt.content.id,
      receipt.content.generation,
      doc,
      provider,
      publish,
      check,
      () =>
        active &&
        connected &&
        synced &&
        !invalidLabels &&
        !runtime.current?.denied &&
        !runtime.current?.stale,
    );
    sectionMoves = new DraftSectionController(
      receipt.content.id,
      receipt.content.generation,
      doc,
      provider,
      publish,
      check,
      () =>
        active &&
        connected &&
        synced &&
        !invalidLabels &&
        !runtime.current?.denied &&
        !runtime.current?.stale,
    );
    const screenshotAuthority = async () => {
      await check();
      if (active && !runtime.current?.denied && !runtime.current?.stale && !authorityConfirmed)
        throw new Error("Draft access could not be confirmed. Retry before reversing screenshot changes.");
    };
    const screenshotAllowed = () => active && connected && synced && !invalidLabels &&
      !runtime.current?.denied && !runtime.current?.stale;
    annotations = new DraftAnnotationController(
      receipt.content.id, receipt.content.generation, doc, provider, publish,
      screenshotAuthority, screenshotAllowed, () => moves.flush(), api, deny,
    );
    redactions = new DraftRedactionController(
      receipt.content.id, receipt.content.generation, doc, provider, publish,
      screenshotAuthority, screenshotAllowed, () => moves.flush(), api, deny,
    );
    attachments = new DraftAttachmentController(
      receipt.content.id, receipt.content.generation, doc, provider, publish,
      screenshotAuthority, screenshotAllowed, () => moves.flush(), api, deny,
    );
    removals = new DraftRemovalController(
      receipt.content.id, receipt.content.generation, doc, provider, publish,
      screenshotAuthority, screenshotAllowed, () => moves.flush(), api, deny,
    );
    replacements = new DraftReplacementController(
      receipt.content.id, receipt.content.generation, doc, provider, publish,
      screenshotAuthority, screenshotAllowed, () => moves.flush(), api, deny,
    );
    const olderGeneration = () => {
      if (!active || runtime.current?.doc !== doc || runtime.current.denied) return;
      captureBatchIntake?.destroy();
      invalidateDraftGeneration(runtime.current, setView);
      publish();
    };
    ({ texts, steps, headers, dividers, gifs, callouts, sectionCreations, demoScreens, demoScreenReplacements, demoScreenCrops, demoChapters, demoGuides, demoCtas, demoHighlights, demoTextNotes } = createDraftInsertionControllers(
      receipt.content.id, receipt.content.generation, doc, provider, publish,
      screenshotAuthority, screenshotAllowed, () => moves.flush(), deny,
      () => active && runtime.current?.doc === doc && !runtime.current.denied && !runtime.current.stale,
      olderGeneration,
    ));
    demoScreenMoves = new DraftDemoScreenMoveController(
      receipt.content.id, receipt.content.generation, doc, provider, publish,
      screenshotAuthority, screenshotAllowed, () => moves.flush(), api, deny,
      () => active && runtime.current?.doc === doc && !runtime.current.denied && !runtime.current.stale, olderGeneration,
    );
    demoChapterMoves = new DraftDemoChapterMoveController(
      receipt.content.id, receipt.content.generation, doc, provider, publish,
      screenshotAuthority, screenshotAllowed, () => moves.flush(), api, deny,
      () => active && runtime.current?.doc === doc && !runtime.current.denied && !runtime.current.stale, olderGeneration,
    );
    ({demoGuideDestinations,demoCtaSaves,demoHighlightSaves,demoTextNoteSaves}=createDraftDemoSettingsControllers(
      receipt.content.id, receipt.content.generation, doc, provider, publish,
      screenshotAuthority, screenshotAllowed, () => moves.flush(), deny,
      () => active && runtime.current?.doc === doc && !runtime.current.denied && !runtime.current.stale, olderGeneration,
    ));
    const roomCurrent = () => active && runtime.current?.doc === doc && !runtime.current.denied && !runtime.current.stale;
    captureBatches = new DraftCaptureBatchController(receipt.content.id, receipt.content.generation,
      doc, provider, publish, screenshotAuthority,
      () => screenshotAllowed() && !!runtime.current && !draftActionsUnresolved(runtime.current, ["captureBatches"]),
      () => moves.flush(), api, deny, roomCurrent, olderGeneration);
    captureBatchIntake = new DraftCaptureBatchIntake({ actorId: actorUserId, contentId: receipt.content.id,
      projectId: receipt.content.projectId, kind: receipt.content.kind, generation: receipt.content.generation,
      baselineRevision: receipt.content.revision }, history, publish, roomCurrent, api, deny, screenshotAuthority,
      id => [...history.undo, ...history.redo].some(entry => entry.type === "captureBatch" &&
        entry.batch.notice.operationId === id && entry.batch.source === null));
    runtime.current = {
      nativeSourceReady: () => active && connected && synced && authorityConfirmed && !invalidLabels && !error,
      nativeMetadataReady: () => active && connected && synced && authorityConfirmed && !invalidLabels && !error,
      content: receipt.content,
      doc,
      stepScreenshotIdentities,
      provider,
      undo,
      history, captureBatches, captureBatchIntake,
      redactions,
      attachments,
      removals,
      replacements,
      annotations,
      moves,
      texts,
      steps,
      demoScreens,
      demoScreenReplacements,
      demoScreenCrops,
      demoChapters,
      demoScreenMoves,
      demoChapterMoves,
      demoGuideDestinations,
      demoGuides, demoCtas, demoCtaSaves, demoHighlights, demoHighlightSaves, demoTextNotes, demoTextNoteSaves,
      callouts,
      headers,
      dividers,
      gifs,
      sectionMoves,
      sectionCreations,
      sectionCreationProposal: "",
      sectionProposal: "",
      denied: false,
      stale: false,
      check,
      reconnect: () => reconnectDraftProvider(provider, async () => { await check(); return authorityConfirmed; }, () =>
        active && runtime.current?.doc === doc && !runtime.current.denied && !runtime.current.stale,
      ),
    };
    provider.awareness?.setLocalState({ field: null, cursor: null });
    doc.on("update", publish);
    undo.manager.on("stack-item-added", publish);
    undo.manager.on("stack-item-popped", publish);
    const fresh = () => {
      if (document.visibilityState === "visible") void check();
    };
    window.addEventListener("focus", fresh);
    const timer = window.setInterval(fresh, 30000);
    return () => {
      active = false;
      authoritySequence++;
      window.removeEventListener("focus", fresh);
      clearInterval(timer);
      runtime.current = null;
      captureBatchIntake.destroy();
      captureBatches.destroy();
      redactions.destroy();
      attachments.destroy();
      removals.destroy();
      replacements.destroy();
      annotations.destroy();
      moves.destroy();
      steps.destroy();
      demoScreens.destroy();
      demoScreenReplacements.destroy();
      demoScreenCrops.destroy();
      demoChapters.destroy();
      demoScreenMoves.destroy();
      demoChapterMoves.destroy();
      demoGuideDestinations.destroy();
      demoGuides.destroy(); demoCtas.destroy(); demoCtaSaves.destroy(); demoHighlights.destroy(); demoTextNotes.destroy(); demoTextNoteSaves.destroy(); demoHighlightSaves.destroy();
      callouts.destroy();
      headers.destroy();
      dividers.destroy();
      gifs.destroy();
      texts.destroy();
      sectionMoves.destroy();
      sectionCreations.destroy();
      history.destroy();
      undo.destroy();
      provider.destroy();
      stepScreenshotIdentities.dispose();
      doc.destroy();
    };
  }, [receipt.content.id, receipt.content.generation, actorUserId]);
  const { submitSection, inverseSection } = createDraftSectionHistoryActions((current, field) => {
    if (runtime.current === current && !runtime.current.denied && !runtime.current.stale)
      setView(previous => ({ ...previous, [field]: "" }));
  });
  return {
    reconnectScope,
    pendingRecovery,
    ...view,
    getStepScreenshotCaptureIdentity(id: string) {
      const current = runtime.current;
      return current?.nativeSourceReady() && !current.denied && !current.stale ? current.stepScreenshotIdentities.get(id) : null;
    },
    currentDraft() {
      const current = runtime.current;
      if (!current || current.denied || current.stale) return null;
      return decodeDraft(Y.encodeStateAsUpdate(current.doc));
    },
    edit(path: DraftLabelPath, value: string) {
      const current = runtime.current;
      if (
        !current ||
        current.denied ||
        current.stale ||
        draftActionsUnresolved(current) ||
        current.history.busy ||
        !view.draft
      )
        return false;
      return (
        ((path.type === "guide" || path.type === "cta") && path.field === "title"
          ? editActionTitle(current.undo, path, value, customActionName)
          : current.undo.edit(path, value)) ||
        getDraftLabel(current.doc, path).toString() === value
      );
    },
    getLabelValue(path: DraftLabelPath): string | null {
      const current = runtime.current;
      if (!current || current.denied) return null;
      try {
        return getDraftLabel(current.doc, path).toString();
      } catch {
        return null;
      }
    },
    bodyBinding(blockId: string) {
      const current = runtime.current;
      if (!current || current.denied || !view.draft) return null;
      try {
        return {
          fragment: current.doc.getMap("draft").get("kind") === "demo" ? getDemoBody(current.doc, blockId) : getDocumentBody(current.doc, blockId),
          manager: current.undo.manager,
          awareness: current.provider.awareness,
        };
      } catch {
        return null;
      }
    },
    ...createDraftCreationActions(() => runtime.current),
    ...metadataActions,
    ...coverActions,
    ...iconActions,
    ...createDraftDemoScreenActions(() => runtime.current),
    ...createDraftDemoScreenReplacementActions(() => runtime.current),
    ...cropActions,
    ...createDraftDemoChapterActions(() => runtime.current),
    ...createDraftDemoScreenMoveActions(() => runtime.current),
    ...createDraftDemoChapterMoveActions(() => runtime.current),
    ...createDraftGuidePointActions(() => runtime.current),
    ...createDraftGuideAppearanceActions(() => runtime.current),
    ...createDraftDemoGuideDestinationActions(() => runtime.current),
    ...createDraftDemoGuideActions(() => runtime.current),
    ...createDraftDemoCtaActions(() => runtime.current),
    ...createDraftDemoCtaSaveActions(() => runtime.current),
    ...createDraftDemoHighlightActions(() => runtime.current),
    ...createDraftDemoTextNoteActions(() => runtime.current),
    ...createDraftDemoTextNoteSaveActions(() => runtime.current),
    ...createDraftDemoHighlightSaveActions(() => runtime.current),
    checkCaptureBatch: () => runtime.current?.captureBatches.check(),
    checkCaptureBatchSource: () => runtime.current?.captureBatchIntake.check(),
    dismissCaptureBatchError: () => runtime.current?.captureBatches.dismissError(),
    checkGif: () => runtime.current?.gifs.check(),
    reviewGif: () => runtime.current?.gifs.dismissError(),
    checkDivider: () => runtime.current?.dividers.check(),
    reviewDivider: () => runtime.current?.dividers.dismissError(),
    checkHeader: () => runtime.current?.headers.check(),
    reviewHeader: () => runtime.current?.headers.dismissError(),
    checkCallout: () => runtime.current?.callouts.check(),
    reviewCallout: () => runtime.current?.callouts.dismissError(),
    checkStep: () => runtime.current?.steps.check(),
    reviewStep: () => runtime.current?.steps.dismissError(),
    checkText: () => runtime.current?.texts.check(),
    dismissTextError: () => runtime.current?.texts.dismissError(),
    hasUnconfirmedChanges() {
      const current = runtime.current;
      return (
        !!current &&
        (current.provider.unsyncedChanges > 0 ||
          draftActionsUnresolved(current) ||
          current.history.busy)
      );
    },
    boundary() {
      runtime.current?.undo.stopCapturing();
      runtime.current?.provider.flushPendingUpdates();
    },
    focusBody(blockId: string | null) {
      if (!blockId)
        runtime.current?.provider?.awareness?.setLocalStateField(
          "cursor",
          null,
        );
      runtime.current?.undo.stopCapturing();
      runtime.current?.provider.flushPendingUpdates();
      runtime.current?.provider.awareness?.setLocalStateField(
        "field",
        blockId ? `body:${blockId}` : null,
      );
    },
    focus(path: DraftLabelPath | null) {
      customActionName.current = null;
      runtime.current?.provider?.awareness?.setLocalStateField("cursor", null);
      runtime.current?.undo.stopCapturing();
      runtime.current?.provider.flushPendingUpdates();
      runtime.current?.provider.awareness?.setLocalStateField(
        "field",
        path ? labelKey(path) : null,
      );
    },
    async moveBlock(proposal: DocumentBlockMove) {
      const current = runtime.current;
      if (
        !current ||
        current.denied ||
        current.stale ||
        draftActionsUnresolved(current, ["moves"]) ||
        current.history.busy
      )
        throw new Error("Resolve the current Draft action first.");
      current.undo.stopCapturing();
      const result = await current.moves.move(proposal);
      if (runtime.current === current && !current.denied && !current.stale)
        current.history.confirmMove(result);
    },
    async moveSection(proposal: DocumentSectionMove) {
      const current = runtime.current;
      if (
        !current ||
        current.denied ||
        current.stale ||
        current.history.busy ||
        draftActionsUnresolved(current)
      )
        throw new Error("Resolve the current Draft action first.");
      current.undo.stopCapturing();
      const result = await submitSection(current, proposal);
      if (runtime.current !== current || current.denied || current.stale)
        throw new Error("The Draft is unavailable.");
      current.history.confirmSectionMove(result);
      const draft = decodeDraft(Y.encodeStateAsUpdate(current.doc));
      if (draft.kind !== "document")
        throw new Error("The Document is unavailable.");
      return {
        title:
          draft.sections.find((section) => section.id === proposal.sectionId)
            ?.title ?? "Section",
        position:
          draft.sections.findIndex(
            (section) => section.id === proposal.sectionId,
          ) + 1,
        total: draft.sections.length,
      };
    },
    checkSectionCreation: () => runtime.current?.sectionCreations.check(),
    reviewSectionCreation: () =>
      runtime.current?.sectionCreations.dismissError(),
    checkSectionMove: () => runtime.current?.sectionMoves.check(),
    reviewSectionMove: () => runtime.current?.sectionMoves.dismissError(),
    checkRedaction: () => runtime.current?.redactions.check(),
    checkAttachment: () => runtime.current?.attachments.check(),
    checkRemoval: () => runtime.current?.removals.check(),
    checkReplacement: () => runtime.current?.replacements.check(),
    checkAnnotations: () => runtime.current?.annotations.check(),
    checkMove: () => runtime.current?.moves.check(),
    reviewMove: () => runtime.current?.moves.dismissError(),
    skipHistory(direction: HistoryDirection) {
      const current = runtime.current;
      if (!current || current.history.busy || !current.history.unavailable)
        return;
      current.history.skip(direction);
      current.captureBatches.dismissError();
      current.steps.dismissError();
      current.demoScreens.dismissError();
      current.demoScreenReplacements.dismissError();
      current.demoScreenCrops.dismissError();
      current.demoChapters.dismissError();
      current.demoScreenMoves.dismissError();
      current.demoChapterMoves.dismissError();
      current.demoGuideDestinations.dismissError();
      current.demoGuides.dismissError(); current.demoCtas.dismissError(); current.demoCtaSaves.dismissError(); current.demoHighlights.dismissError(); current.demoTextNotes.dismissError(); current.demoTextNoteSaves.dismissError(); current.demoHighlightSaves.dismissError();
      current.callouts.dismissError();
      current.headers.dismissError();
      current.dividers.dismissError();
      current.gifs.dismissError();
      current.redactions.dismissError();
      current.attachments.dismissError();
      current.removals.dismissError();
      current.replacements.dismissError();
      current.annotations.dismissError();
      current.moves.dismissError();
      current.texts.dismissError();
      current.sectionMoves.dismissError();
      current.sectionCreations.dismissError();
    },
    async runHistory(direction: HistoryDirection) {
      const current = runtime.current;
      if (
        !current ||
        current.denied ||
        current.stale ||
        draftActionsUnresolved(current)
      )
        return;
      const top = (direction === "undo" ? current.history.undo : current.history.redo).at(-1);
      if (top?.type === "captureBatch" && top.batch.source === null && current.captureBatchIntake.view.pending) return;
      try {
        current.undo.stopCapturing();
        current.provider.flushPendingUpdates();
        const completed = await runDraftSemanticHistory(current, direction,
          (entry, direction, latest) => submitSection(current, {
            sectionId: entry.sectionId,
            source: direction === "undo" ? entry.after : entry.before,
            destination: direction === "undo" ? entry.before : entry.after,
          }, latest),
          (entry, direction, latest) => inverseSection(current, entry, direction, latest),
        );
        current.provider.flushPendingUpdates();
        if (runtime.current === current && !current.denied && !current.stale)
          return confirmedDeletionFeedback(completed, direction, decodeDraft(Y.encodeStateAsUpdate(current.doc)));
      } catch (reason) {
        // A semantic conflict already has a persistent history message and Skip.
        if (
          runtime.current === current &&
          !current.denied &&
          !current.stale &&
          !current.history.unavailable
        )
          setView((previous) => ({
            ...previous,
            error:
              reason instanceof Error
                ? reason.message
                : "The action could not be applied.",
          }));
      }
    },
    async prepareAnnotations() {
      const current = runtime.current;
      if (!current || current.denied || current.stale)
        throw new Error("This Draft is unavailable.");
      if (draftActionsUnresolved(current) || current.history.busy)
        throw new Error("Resolve the current annotation action first.");
      await current.moves.flush();
      await current.check();
      if (
        runtime.current !== current ||
        current.denied ||
        current.stale ||
        !view.connected ||
        !current.provider.isSynced
      )
        throw new Error("Reconnect and save Draft changes before annotating.");
    },
    ...createScreenshotAcceptance(() => runtime.current, receipt.content),
    retry() {
      const current = runtime.current;
      if (current && !current.denied && !current.stale)
        void current.reconnect()
          .catch(() => {
            if (runtime.current !== current || current.denied || current.stale) return;
            setView((previous) => ({
              ...previous,
              error:
                previous.draft ? "Connection failed. Your local changes remain here. Retry connecting." : initialDraftConnectionFailure,
            }));
          });
    },
  };
}
