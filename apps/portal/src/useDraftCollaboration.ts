import { useEffect, useRef, useState } from "react";
import { HocuspocusProvider } from "@hocuspocus/provider";
import * as Y from "yjs";
import { ySyncPluginKey } from "@tiptap/y-tiptap";
import {
  ActorDraftUndo,
  decodeDraft,
  getDraftLabel,
  getDocumentBody,
  documentSectionRecords,
  type DocumentSectionPlacement,
  type DocumentBlockPlacement,
  type Draft,
  type DraftLabelPath,
  type DocumentAnnotationStatus,
  type DocumentReplacementStatus,
  type DocumentRemovalStatus,
  type DocumentAttachmentStatus,
} from "@ossie/shared";
import { api, ApiError } from "./api";
import {
  DraftSessionHistory,
  type HistoryDirection,
  type SectionLifecycleHistory,
} from "./draft-session-history";
import { DraftSectionLifecycleController } from "./draft-section-lifecycle-controller";
import { DraftSectionController } from "./draft-section-controller";
import { DraftAttachmentController } from "./draft-attachment-controller";
import { DraftRemovalController } from "./draft-removal-controller";
import { DraftReplacementController } from "./draft-replacement-controller";
import { DraftAnnotationController } from "./draft-annotation-controller";
import { DraftTextController } from "./draft-text-controller";
import { DraftMoveController, type MoveView } from "./draft-move-controller";
import type { DocumentSectionMove, DocumentBlockMove } from "@ossie/shared";
import type { ContentReceipt } from "./content-types";

export function labelKey(path: DraftLabelPath) {
  return `${path.type}:${"id" in path ? path.id : ""}:${path.field}`;
}
type Presence = { id: string; name: string; field: string | null };
type View = {
  draft: Draft | null;
  connected: boolean;
  synced: boolean;
  pending: number;
  error: string;
  undo: number;
  redo: number;
  presence: Presence[];
  stale: boolean;
  invalidLabels: boolean;
  historyBusy: boolean;
  historyUnavailable: string;
  move: MoveView;
  text: MoveView;
  attachment: MoveView;
  removal: MoveView;
  replacement: MoveView;
  annotation: MoveView;
  sectionMove: MoveView;
  sectionCreation: MoveView;
  sectionCreationProposal: string;
  sectionProposal: string;
};
const initial: View = {
  draft: null,
  connected: false,
  synced: false,
  pending: 0,
  error: "",
  undo: 0,
  redo: 0,
  presence: [],
  stale: false,
  invalidLabels: false,
  historyBusy: false,
  historyUnavailable: "",
  move: { pending: false, unknown: false, conflict: false, error: "" },
  text: { pending: false, unknown: false, conflict: false, error: "" },
  attachment: { pending: false, unknown: false, conflict: false, error: "" },
  removal: { pending: false, unknown: false, conflict: false, error: "" },
  replacement: { pending: false, unknown: false, conflict: false, error: "" },
  annotation: { pending: false, unknown: false, conflict: false, error: "" },
  sectionMove: { pending: false, unknown: false, conflict: false, error: "" },
  sectionCreation: {
    pending: false,
    unknown: false,
    conflict: false,
    error: "",
  },
  sectionCreationProposal: "",
  sectionProposal: "",
};

/** The HTTP projection identifies the room; only the server sync initializes Yjs. */
export function useDraftCollaboration(
  receipt: ContentReceipt,
  onAccessLost: () => void,
) {
  const [view, setView] = useState<View>(initial);
  const runtime = useRef<{
    doc: Y.Doc;
    provider: HocuspocusProvider;
    undo: ActorDraftUndo;
    history: DraftSessionHistory;
    attachments: DraftAttachmentController;
    removals: DraftRemovalController;
    replacements: DraftReplacementController;
    annotations: DraftAnnotationController;
    moves: DraftMoveController;
    texts: DraftTextController;
    sectionMoves: DraftSectionController;
    sectionCreations: DraftSectionLifecycleController;
    sectionCreationProposal: string;
    sectionProposal: string;
    denied: boolean;
    stale: boolean;
    check: () => Promise<void>;
  } | null>(null);
  const access = useRef(onAccessLost);
  access.current = onAccessLost;
  useEffect(() => {
    let active = true,
      authoritySequence = 0;
    const doc = new Y.Doc();
    const undo = new ActorDraftUndo(doc);
    undo.manager.addTrackedOrigin(ySyncPluginKey);
    let connected = false,
      synced = false,
      error = "";
    let lastReadableDraft: Draft | null = null;
    let initialized = false;
    let authorityConfirmed = false;
    let invalidLabels = false;
    const invalidMessage =
      "Some Draft content exceeds its limits or is incomplete. Correct the text below, then reconnect to save.";
    let provider: HocuspocusProvider;
    let attachments: DraftAttachmentController;
    let removals: DraftRemovalController;
    let replacements: DraftReplacementController;
    let annotations: DraftAnnotationController;
    let moves: DraftMoveController;
    let texts: DraftTextController;
    let sectionMoves: DraftSectionController;
    let sectionCreations: DraftSectionLifecycleController;
    const history = new DraftSessionHistory(undo, () => publish());
    setView(initial);
    const publish = () => {
      if (active && runtime.current?.stale && !runtime.current.denied) {
        setView(previous => ({
          ...previous,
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
        pending: provider.unsyncedChanges,
        error,
        undo: history.undo.length,
        redo: history.redo.length,
        historyBusy: history.busy,
        historyUnavailable: history.unavailable,
        attachment: attachments ? { ...attachments.view } : { ...initial.attachment },
        removal: removals ? { ...removals.view } : { ...initial.removal },
        replacement: replacements ? { ...replacements.view } : { ...initial.replacement },
        annotation: annotations ? { ...annotations.view } : { ...initial.annotation },
        move: moves ? { ...moves.view } : { ...initial.move },
        text: texts ? { ...texts.view } : { ...initial.text },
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
      if (runtime.current) runtime.current.denied = true;
      attachments?.destroy();
      removals?.destroy();
      replacements?.destroy();
      annotations?.destroy();
      moves?.destroy();
      texts?.destroy();
      sectionMoves?.destroy();
      sectionCreations?.destroy();
      provider.disconnect();
      setView(initial);
      access.current();
    };
    const check = async () => {
      const sequence = ++authoritySequence;
      authorityConfirmed = false;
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
          // An unresolved screenshot inverse retains its exact identity after Restore.
          // Its eventual receipt can confirm the old write without applying old bytes.
          if (!attachments?.view.pending && !attachments?.view.unknown) attachments?.destroy();
          if (!removals?.view.pending && !removals?.view.unknown) removals?.destroy();
          if (!replacements?.view.pending && !replacements?.view.unknown) replacements?.destroy();
          if (!annotations?.view.pending && !annotations?.view.unknown) annotations?.destroy();
          moves?.destroy();
          texts?.destroy();
          sectionMoves?.destroy();
          sectionCreations?.destroy();
          provider.disconnect();
          setView((previous) => ({
            ...previous,
            connected: false,
            stale: true,
            presence: [],
            attachment: attachments ? { ...attachments.view } : { ...initial.attachment },
            removal: removals ? { ...removals.view } : { ...initial.removal },
            replacement: replacements ? { ...replacements.view } : { ...initial.replacement },
            annotation: annotations ? { ...annotations.view } : { ...initial.annotation },
            move: { ...initial.move },
            text: { ...initial.text },
            sectionMove: { ...initial.sectionMove },
            sectionProposal: "",
            sectionCreation: { ...initial.sectionCreation },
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
            "We couldn't confirm Draft access. Your local changes remain here. Retry connecting.";
          publish();
        }
      }
    };
    const url = new URL(
      `/api/collaboration/${encodeURIComponent(receipt.content.id)}/${receipt.content.generation}`,
      location.origin,
    );
    url.protocol = location.protocol === "https:" ? "wss:" : "ws:";
    provider = new HocuspocusProvider({
      url: url.href,
      name: `draft:${receipt.content.id}:${receipt.content.generation}`,
      document: doc,
      flushDelay: 500,
      onStatus: ({ status }) => {
        connected = status === "connected";
        if (!connected) {
          provider?.awareness?.setLocalStateField("cursor", null);
          synced = false;
          error =
            "Connection lost. Changes in this page need server confirmation.";
        }
        publish();
      },
      onSynced: ({ state }) => {
        synced = state;
        if (state) {
          initialized = true;
          error = "";
        }
        publish();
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
      onDisconnect: () => {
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
    texts = new DraftTextController(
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
    sectionCreations = new DraftSectionLifecycleController(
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
    runtime.current = {
      doc,
      provider,
      undo,
      history,
      attachments,
      removals,
      replacements,
      annotations,
      moves,
      texts,
      sectionMoves,
      sectionCreations,
      sectionCreationProposal: "",
      sectionProposal: "",
      denied: false,
      stale: false,
      check,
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
      attachments.destroy();
      removals.destroy();
      replacements.destroy();
      annotations.destroy();
      moves.destroy();
      texts.destroy();
      sectionMoves.destroy();
      sectionCreations.destroy();
      history.destroy();
      undo.destroy();
      provider.destroy();
      doc.destroy();
    };
  }, [receipt.content.id, receipt.content.generation]);
  async function submitSection(
    current: NonNullable<typeof runtime.current>,
    move: DocumentSectionMove,
    expectedMoveOperationId: string | null = null,
  ) {
    const draft = decodeDraft(Y.encodeStateAsUpdate(current.doc));
    if (draft.kind !== "document")
      throw new Error("Section moves require a Document.");
    const title = (id: string | null) =>
      draft.sections.find((section) => section.id === id)?.title ??
      "the reviewed Section";
    const gap =
      move.destination.previousSectionId === null
        ? "at the start"
        : `after “${title(move.destination.previousSectionId)}”`;
    current.sectionProposal = `Proposed move for Section “${title(move.sectionId)}”: ${gap}${move.destination.nextSectionId === null ? ", at the end" : `, before “${title(move.destination.nextSectionId)}”`}.`;
    try {
      return await current.sectionMoves.move(move, expectedMoveOperationId);
    } finally {
      current.sectionProposal = "";
      if (runtime.current === current && !current.denied && !current.stale)
        setView((previous) => ({ ...previous, sectionProposal: "" }));
    }
  }
  async function inverseSection(
    current: NonNullable<typeof runtime.current>,
    entry: SectionLifecycleHistory,
    direction: HistoryDirection,
    latest: string,
  ) {
    const records = documentSectionRecords(current.doc);
    const name = (id: string | null) =>
      records.find((section) => section.id === id)?.title ??
      "the reviewed Section";
    current.sectionCreationProposal = `Proposed ${direction === "undo" ? "removal" : "restoration"} of your inserted Section “${name(entry.sectionId)}” ${entry.placement.previousSectionId ? `after “${name(entry.placement.previousSectionId)}”` : "at the start"}${entry.placement.nextSectionId ? `, before “${name(entry.placement.nextSectionId)}”` : ", at the end"}.`;
    try {
      return await current.sectionCreations.inverse(entry, direction, latest);
    } finally {
      current.sectionCreationProposal = "";
      if (runtime.current === current && !current.denied && !current.stale)
        setView((previous) => ({ ...previous, sectionCreationProposal: "" }));
    }
  }
  return {
    ...view,
    edit(path: DraftLabelPath, value: string) {
      const current = runtime.current;
      if (
        !current ||
        current.denied ||
        current.stale ||
        current.attachments.view.pending ||
        current.attachments.view.unknown ||
        current.removals.view.pending ||
        current.removals.view.unknown ||
        current.replacements.view.pending ||
        current.replacements.view.unknown ||
        current.annotations.view.pending ||
        current.annotations.view.unknown ||
        current.moves.view.pending ||
        current.moves.view.unknown ||
        current.texts.view.pending ||
        current.texts.view.unknown ||
        current.sectionMoves.view.pending ||
        current.sectionMoves.view.unknown ||
        current.sectionCreations.view.pending ||
        current.sectionCreations.view.unknown ||
        current.history.busy ||
        !view.draft
      )
        return false;
      return (
        current.undo.edit(path, value) ||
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
          fragment: getDocumentBody(current.doc, blockId),
          manager: current.undo.manager,
          awareness: current.provider.awareness,
        };
      } catch {
        return null;
      }
    },
    async insertText(placement: DocumentBlockPlacement) {
      const current = runtime.current;
      if (
        !current ||
        current.denied ||
        current.stale ||
        current.history.busy ||
        current.attachments.view.pending ||
        current.attachments.view.unknown ||
        current.removals.view.pending ||
        current.removals.view.unknown ||
        current.replacements.view.pending ||
        current.replacements.view.unknown ||
        current.annotations.view.pending ||
        current.annotations.view.unknown ||
        current.moves.view.pending ||
        current.moves.view.unknown ||
        current.texts.view.pending ||
        current.texts.view.unknown ||
        current.sectionMoves.view.pending ||
        current.sectionMoves.view.unknown ||
        current.sectionCreations.view.pending ||
        current.sectionCreations.view.unknown ||
        !view.draft
      )
        throw new Error("Wait for the current Draft action to resolve.");
      current.undo.stopCapturing();
      const result = await current.texts.create(placement);
      if (runtime.current !== current || current.denied || current.stale)
        throw new Error("The Draft is unavailable.");
      current.history.confirmText(result);
      return result.blockId;
    },
    checkText: () => runtime.current?.texts.check(),
    dismissTextError: () => runtime.current?.texts.dismissError(),
    hasUnconfirmedChanges() {
      const current = runtime.current;
      return (
        !!current &&
        (current.provider.unsyncedChanges > 0 ||
          current.attachments.view.pending ||
          current.attachments.view.unknown ||
          current.removals.view.pending ||
          current.removals.view.unknown ||
          current.replacements.view.pending ||
          current.replacements.view.unknown ||
          current.annotations.view.pending ||
          current.annotations.view.unknown ||
          current.moves.view.pending ||
          current.moves.view.unknown ||
          current.texts.view.pending ||
          current.texts.view.unknown ||
          current.sectionMoves.view.pending ||
          current.sectionMoves.view.unknown ||
          current.sectionCreations.view.pending ||
          current.sectionCreations.view.unknown ||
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
        current.attachments.view.pending ||
        current.attachments.view.unknown ||
        current.removals.view.pending ||
        current.removals.view.unknown ||
        current.replacements.view.pending ||
        current.replacements.view.unknown ||
        current.annotations.view.pending ||
        current.annotations.view.unknown ||
        current.texts.view.pending ||
        current.texts.view.unknown ||
        current.sectionMoves.view.pending ||
        current.sectionMoves.view.unknown ||
        current.sectionCreations.view.pending ||
        current.sectionCreations.view.unknown ||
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
        current.attachments.view.pending ||
        current.attachments.view.unknown ||
        current.removals.view.pending ||
        current.removals.view.unknown ||
        current.replacements.view.pending ||
        current.replacements.view.unknown ||
        current.annotations.view.pending ||
        current.annotations.view.unknown ||
        current.moves.view.pending ||
        current.moves.view.unknown ||
        current.texts.view.pending ||
        current.texts.view.unknown ||
        current.sectionMoves.view.pending ||
        current.sectionMoves.view.unknown ||
        current.sectionCreations.view.pending ||
        current.sectionCreations.view.unknown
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
    async createSection(title: string, placement: DocumentSectionPlacement) {
      const current = runtime.current;
      if (
        !current ||
        current.denied ||
        current.stale ||
        current.history.busy ||
        [
          current.attachments,
          current.removals,
          current.replacements,
          current.annotations,
          current.moves,
          current.texts,
          current.sectionMoves,
          current.sectionCreations,
        ].some(
          (controller) => controller.view.pending || controller.view.unknown,
        )
      )
        throw new Error("Resolve the current Draft action first.");
      current.undo.stopCapturing();
      const result = await current.sectionCreations.create(title, placement);
      if (runtime.current !== current || current.denied || current.stale)
        throw new Error("The Draft is unavailable.");
      current.history.confirmSectionLifecycle(result);
      return result.sectionId;
    },
    checkSectionCreation: () => runtime.current?.sectionCreations.check(),
    reviewSectionCreation: () =>
      runtime.current?.sectionCreations.dismissError(),
    checkSectionMove: () => runtime.current?.sectionMoves.check(),
    reviewSectionMove: () => runtime.current?.sectionMoves.dismissError(),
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
        current.attachments.view.pending ||
        current.attachments.view.unknown ||
        current.removals.view.pending ||
        current.removals.view.unknown ||
        current.replacements.view.pending ||
        current.replacements.view.unknown ||
        current.annotations.view.pending ||
        current.annotations.view.unknown ||
        current.moves.view.pending ||
        current.moves.view.unknown ||
        current.texts.view.pending ||
        current.texts.view.unknown ||
        current.sectionMoves.view.pending ||
        current.sectionMoves.view.unknown ||
        current.sectionCreations.view.pending ||
        current.sectionCreations.view.unknown
      )
        return;
      try {
        current.undo.stopCapturing();
        current.provider.flushPendingUpdates();
        await current.history.run(
          direction,
          (entry, direction, latest) =>
            current.moves.move(
              {
                blockId: entry.blockId,
                source: direction === "undo" ? entry.after : entry.before,
                destination: direction === "undo" ? entry.before : entry.after,
              },
              latest,
            ),
          (entry, direction, latest) =>
            current.texts.inverse(entry, direction, latest),
          (entry, direction, latest) =>
            submitSection(
              current,
              {
                sectionId: entry.sectionId,
                source: direction === "undo" ? entry.after : entry.before,
                destination: direction === "undo" ? entry.before : entry.after,
              },
              latest,
            ),
          (entry, direction, latest) =>
            inverseSection(current, entry, direction, latest),
          (entry, direction, latest) => current.annotations.inverse(entry, direction, latest),
          (entry, direction, latest) => current.replacements.inverse(entry, direction, latest),
          (entry, direction, latest) => current.removals.inverse(entry, direction, latest),
          (entry, direction, latest) => current.attachments.inverse(entry, direction, latest),
        );
        current.provider.flushPendingUpdates();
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
      if (current.attachments.view.pending || current.attachments.view.unknown ||
        current.removals.view.pending || current.removals.view.unknown ||
        current.replacements.view.pending || current.replacements.view.unknown ||
        current.annotations.view.pending || current.annotations.view.unknown || current.history.busy)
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
    async acceptAnnotationState(value: DocumentAnnotationStatus) {
      const current = runtime.current;
      if (!current || current.denied) return;
      if (
        value.content.id !== receipt.content.id ||
        value.content.projectId !== receipt.content.projectId ||
        value.content.kind !== "document"
      )
        throw new Error("This annotation result is unavailable.");
      if (value.content.generation !== receipt.content.generation) {
        await current.check();
        return;
      }
      if (current.stale) return;
      const bytes = Uint8Array.from(atob(value.stateBase64), (character) =>
        character.charCodeAt(0),
      );
      Y.applyUpdate(current.doc, bytes, current.provider);
      if (value.operation) current.history.confirmAnnotation(value.operation);
    },
    async acceptReplacementState(value: DocumentReplacementStatus) {
      const current = runtime.current;
      if (!current || current.denied || current.stale) return;
      if (value.content.id !== receipt.content.id || value.content.projectId !== receipt.content.projectId ||
        value.content.kind !== "document") throw new Error("This screenshot replacement result is unavailable.");
      if (value.content.generation !== receipt.content.generation) {
        await current.check();
        return;
      }
      const bytes = Uint8Array.from(atob(value.stateBase64), character => character.charCodeAt(0));
      Y.applyUpdate(current.doc, bytes, current.provider);
      if (value.operation) current.history.confirmReplacement(value.operation);
    },
    async acceptRemovalState(value: DocumentRemovalStatus) {
      const current = runtime.current;
      if (!current || current.denied || current.stale) return;
      if (value.content.id !== receipt.content.id || value.content.projectId !== receipt.content.projectId ||
        value.content.kind !== "document") throw new Error("This screenshot removal result is unavailable.");
      if (value.content.generation !== receipt.content.generation) {
        await current.check();
        return;
      }
      const bytes = Uint8Array.from(atob(value.stateBase64), character => character.charCodeAt(0));
      Y.applyUpdate(current.doc, bytes, current.provider);
      if (value.operation) current.history.confirmRemoval(value.operation);
    },
    async acceptAttachmentState(value: DocumentAttachmentStatus) {
      const current = runtime.current;
      if (!current || current.denied || current.stale) return;
      if (value.content.id !== receipt.content.id || value.content.projectId !== receipt.content.projectId || value.content.kind !== "document")
        throw new Error("This screenshot attachment result is unavailable.");
      if (value.content.generation !== receipt.content.generation) { await current.check(); return; }
      const bytes = Uint8Array.from(atob(value.stateBase64), character => character.charCodeAt(0));
      Y.applyUpdate(current.doc, bytes, current.provider);
      if (value.operation) current.history.confirmAttachment(value.operation);
    },
    retry() {
      const current = runtime.current;
      if (current && !current.denied && !current.stale)
        void current
          .check()
          .then(() => {
            if (
              runtime.current === current &&
              !current.denied &&
              !current.stale
            )
              return current.provider.connect();
          })
          .catch(() => {
            if (runtime.current !== current) return;
            setView((previous) => ({
              ...previous,
              error:
                "Connection failed. Your local changes remain here. Retry connecting.",
            }));
          });
    },
  };
}
