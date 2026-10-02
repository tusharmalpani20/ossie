import { useEffect, useRef, useState } from "react";
import { HocuspocusProvider } from "@hocuspocus/provider";
import * as Y from "yjs";
import { ySyncPluginKey } from "@tiptap/y-tiptap";
import {
  ActorDraftUndo,
  decodeDraft,
  getDraftLabel,
  getDocumentBody,
  type DocumentBlockPlacement,
  type Draft,
  type DraftLabelPath,
} from "@ossie/shared";
import { api, ApiError } from "./api";
import {
  DraftSessionHistory,
  type HistoryDirection,
} from "./draft-session-history";
import { DraftTextController } from "./draft-text-controller";
import { DraftMoveController, type MoveView } from "./draft-move-controller";
import type { DocumentBlockMove } from "@ossie/shared";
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
    moves: DraftMoveController;
    texts: DraftTextController;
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
    let invalidLabels = false;
    const invalidMessage =
      "Some Draft content exceeds its limits or is incomplete. Correct the text below, then reconnect to save.";
    let provider: HocuspocusProvider;
    let moves: DraftMoveController;
    let texts: DraftTextController;
    const history = new DraftSessionHistory(undo, () => publish());
    setView(initial);
    const publish = () => {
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
        move: moves ? { ...moves.view } : { ...initial.move },
        text: texts ? { ...texts.view } : { ...initial.text },
        presence,
        stale: false,
        invalidLabels,
      });
    };
    const deny = () => {
      if (!active || runtime.current?.denied) return;
      if (runtime.current) runtime.current.denied = true;
      moves?.destroy();
      texts?.destroy();
      provider.disconnect();
      setView(initial);
      access.current();
    };
    const check = async () => {
      const sequence = ++authoritySequence;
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
          moves?.destroy();
          texts?.destroy();
          provider.disconnect();
          setView((previous) => ({
            ...previous,
            connected: false,
            stale: true,
            presence: [],
            move: { ...initial.move },
            text: { ...initial.text },
            historyBusy: false,
            error:
              "This Draft was replaced by a newer generation. Local proposals are retained here but cannot be applied to the new Draft. Discard them explicitly to reopen the current Draft.",
          }));
        } else if (connected && synced && !invalidLabels) {
          error = "";
          publish();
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
    runtime.current = {
      doc,
      provider,
      undo,
      history,
      moves,
      texts,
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
      moves.destroy();
      texts.destroy();
      history.destroy();
      undo.destroy();
      provider.destroy();
      doc.destroy();
    };
  }, [receipt.content.id, receipt.content.generation]);
  return {
    ...view,
    edit(path: DraftLabelPath, value: string) {
      const current = runtime.current;
      if (
        !current ||
        current.denied ||
        current.stale ||
        current.moves.view.pending ||
        current.moves.view.unknown ||
        current.texts.view.pending ||
        current.texts.view.unknown ||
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
        current.moves.view.pending ||
        current.moves.view.unknown ||
        current.texts.view.pending ||
        current.texts.view.unknown ||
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
          current.moves.view.pending ||
          current.moves.view.unknown ||
          current.texts.view.pending ||
          current.texts.view.unknown ||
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
        current.texts.view.pending ||
        current.texts.view.unknown ||
        current.history.busy
      )
        throw new Error("Resolve the current Draft action first.");
      current.undo.stopCapturing();
      const result = await current.moves.move(proposal);
      if (runtime.current === current && !current.denied && !current.stale)
        current.history.confirmMove(result);
    },
    checkMove: () => runtime.current?.moves.check(),
    reviewMove: () => runtime.current?.moves.dismissError(),
    skipHistory(direction: HistoryDirection) {
      const current = runtime.current;
      if (!current || current.history.busy || !current.history.unavailable)
        return;
      current.history.skip(direction);
      current.moves.dismissError();
      current.texts.dismissError();
    },
    async runHistory(direction: HistoryDirection) {
      const current = runtime.current;
      if (
        !current ||
        current.denied ||
        current.stale ||
        current.moves.view.pending ||
        current.moves.view.unknown ||
        current.texts.view.pending ||
        current.texts.view.unknown
      )
        return;
      try {
        current.undo.stopCapturing();
        current.provider.flushPendingUpdates();
        await current.history.run(
          direction,
          (entry, direction) =>
            current.moves.move(
              {
                blockId: entry.blockId,
                source: direction === "undo" ? entry.after : entry.before,
                destination: direction === "undo" ? entry.before : entry.after,
              },
              entry.operationId,
            ),
          (entry, direction, latest) =>
            current.texts.inverse(entry, direction, latest),
        );
        current.provider.flushPendingUpdates();
      } catch (reason) {
        if (runtime.current === current && !current.denied && !current.stale)
          setView((previous) => ({
            ...previous,
            error:
              reason instanceof Error
                ? reason.message
                : "The action could not be applied.",
          }));
      }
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
