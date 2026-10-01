import { useEffect, useRef, useState } from "react";
import { HocuspocusProvider } from "@hocuspocus/provider";
import * as Y from "yjs";
import {
  ActorDraftUndo,
  decodeDraft,
  getDraftLabel,
  type Draft,
  type DraftLabelPath,
} from "@ossie/shared";
import { api, ApiError } from "./api";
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
    let connected = false,
      synced = false,
      error = "";
    let lastReadableDraft: Draft | null = null;
    let invalidLabels = false;
    const invalidMessage =
      "Some merged labels exceed their limits or are incomplete. Correct the text below, then reconnect to save.";
    let provider: HocuspocusProvider;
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
      if (synced) {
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
        undo: undo.manager.undoStack.length,
        redo: undo.manager.redoStack.length,
        presence,
        stale: false,
        invalidLabels,
      });
    };
    const deny = () => {
      if (!active || runtime.current?.denied) return;
      if (runtime.current) runtime.current.denied = true;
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
          provider.disconnect();
          setView((previous) => ({
            ...previous,
            connected: false,
            stale: true,
            presence: [],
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
      onStatus: ({ status }) => {
        connected = status === "connected";
        if (!connected) {
          synced = false;
          error =
            "Connection lost. Changes in this page need server confirmation.";
        }
        publish();
      },
      onSynced: ({ state }) => {
        synced = state;
        if (state) error = "";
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
        connected = false;
        synced = false;
        publish();
        void check();
      },
    });
    runtime.current = {
      doc,
      provider,
      undo,
      denied: false,
      stale: false,
      check,
    };
    provider.awareness?.setLocalState({ field: null });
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
      undo.destroy();
      provider.destroy();
      doc.destroy();
    };
  }, [receipt.content.id, receipt.content.generation]);
  return {
    ...view,
    edit(path: DraftLabelPath, value: string) {
      const current = runtime.current;
      if (!current || current.denied || current.stale || !view.draft)
        return false;
      return current.undo.edit(path, value);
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
    focus(path: DraftLabelPath | null) {
      runtime.current?.undo.stopCapturing();
      runtime.current?.provider.awareness?.setLocalStateField(
        "field",
        path ? labelKey(path) : null,
      );
    },
    undoEdit: () => runtime.current?.undo.undo(),
    redoEdit: () => runtime.current?.undo.redo(),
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
