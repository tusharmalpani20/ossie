import { useEffect, useRef, useState } from "react";
import type {
  DemoRestoreReview,
  DemoRestoreStatus,
  DemoRestoreOutcome,
} from "@ossie/shared";
import { api, ApiError } from "./api";
import { beforeNavigateEvent } from "./navigation";
import { contentError, contentUnknown } from "./content-types";
import {
  clearRestoreIdentity,
  readRestoreIdentity,
  saveRestoreIdentity,
  type RestoreIdentity,
} from "./document-restore-recovery";
export type DemoRestorePhase =
  "idle" | "reviewing" | "ready" | "pending" | "unknown" | "success" | "failed";
export type DemoRestoreView = {
  phase: DemoRestorePhase;
  review: DemoRestoreReview | null;
  outcome: DemoRestoreStatus | null;
  error: string;
  checking: boolean;
  historyId: string | null;
};
const initial: DemoRestoreView = {
  phase: "idle",
  review: null,
  outcome: null,
  error: "",
  checking: false,
  historyId: null,
};
export function useDemoRestore({
  actorId,
  projectId,
  contentId,
  canRestore,
  onDenied,
}: {
  actorId: string;
  projectId: string;
  contentId: string;
  canRestore: boolean;
  onDenied: (failure: unknown) => Promise<void>;
}) {
  const [view, setView] = useState<DemoRestoreView>(initial);
  const live = useRef(view);
  live.current = view;
  const alive = useRef(false),
    sequence = useRef(0),
    identity = useRef<RestoreIdentity | null>(null),
    locked = useRef(false);
  const callbacks = useRef({ onDenied });
  callbacks.current = { onDenied };
  const scope = { actorId, projectId, contentId };
  const base = `/api/contents/${encodeURIComponent(contentId)}`;
  function publish(next: DemoRestoreView) {
    live.current = next;
    if (alive.current) setView(next);
  }
  function clearStored() {
    try {
      clearRestoreIdentity(sessionStorage, scope);
    } catch {}
  }
  function clear() {
    sequence.current++;
    locked.current = false;
    identity.current = null;
    clearStored();
    publish(initial);
  }
  const positive = (value: unknown) => typeof value === "number" && Number.isSafeInteger(value) && value > 0;
  const id = /^[0-7][0-9A-HJKMNP-TV-Z]{25}$/;
  function validContent(value: DemoRestoreStatus["content"]) {
    return (
      value && value.id === contentId &&
      value.projectId === projectId &&
      value.kind === "demo" && positive(value.generation) && positive(value.revision)
    );
  }
  async function denied(failure: unknown) {
    if (
      failure instanceof ApiError &&
      [401, 403, 404, 410].includes(failure.status)
    ) {
      clear();
      await callbacks.current.onDenied(failure);
      return true;
    }
    return false;
  }
  async function review(historyId: string) {
    if (locked.current || !alive.current || !canRestore) return;
    const request = ++sequence.current;
    publish({ ...initial, phase: "reviewing", historyId });
    try {
      const value = await api<DemoRestoreReview>(
        `${base}/history/${encodeURIComponent(historyId)}/restore-review`,
      );
      if (!alive.current || request !== sequence.current) return;
      if (
        !validContent(value.content) ||
        value.event.id !== historyId ||
        value.current.kind !== "demo" || value.current.schemaVersion !== 1 ||
        value.requested.kind !== "demo" || value.requested.schemaVersion !== 1 ||
        !positive(value.event.generation) || !positive(value.event.revision) ||
        value.event.generation > value.content.generation || value.event.revision > value.content.revision ||
        !Number.isSafeInteger(value.media.required) || value.media.required < 0 ||
        !Number.isSafeInteger(value.media.available) || value.media.available < 0 ||
        value.media.available > value.media.required || !Array.isArray(value.media.missing) ||
        value.media.missing.length + value.media.available !== value.media.required ||
        new Set(value.media.missing.map(item => item.assetId)).size !== value.media.missing.length ||
        value.media.missing.some(item => !id.test(item.assetId) || !Array.isArray(item.screenTitles) || item.screenTitles.some(title => typeof title !== "string"))
      )
        throw new Error("This restore comparison is unavailable.");
      publish({ ...initial, phase: "ready", historyId, review: value });
    } catch (failure) {
      if (!alive.current || request !== sequence.current) return;
      if (await denied(failure)) return;
      if (alive.current && request === sequence.current)
        publish({
          ...initial,
          phase: "failed",
          historyId,
          error: contentError(failure),
        });
    }
  }
  function accept(value: DemoRestoreStatus, pending: RestoreIdentity) {
    if (!validContent(value.content) || value.draft.kind !== "demo" || value.draft.schemaVersion !== 1 ||
        value.content.generation < pending.expectedGeneration || value.content.revision < pending.expectedRevision ||
        (value.operation !== null && (!value.operation || typeof value.operation !== "object")))
      throw new Error("The restore response could not be confirmed.");
    if (
      value.operation &&
      (value.operation.operationId !== pending.operationId ||
        value.operation.sourceHistoryId !== pending.historyId ||
        value.operation.previousGeneration !== pending.expectedGeneration ||
        value.operation.previousRevision !== pending.expectedRevision ||
        value.operation.generation !== pending.expectedGeneration + 1 ||
        value.operation.revision !== pending.expectedRevision + 1 ||
        !id.test(value.operation.historyId) ||
        typeof value.operation.createdAt !== "string" ||
        !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/.test(value.operation.createdAt) ||
        !Number.isFinite(Date.parse(value.operation.createdAt)) ||
        value.content.generation < value.operation.generation ||
        value.content.revision < value.operation.revision)
    )
      throw new Error("The restore receipt could not be confirmed.");
    identity.current = null;
    locked.current = false;
    clearStored();
    publish(
      value.operation
        ? {
            ...initial,
            phase: "success",
            historyId: pending.historyId,
            outcome: value,
          }
        : {
            ...initial,
            phase: "failed",
            historyId: pending.historyId,
            error:
              "The server confirmed this restore was not applied. Review the current Draft and confirm a new restore explicitly.",
          },
    );
  }
  async function check() {
    const pending = identity.current;
    if (!pending || !alive.current || live.current.checking) return;
    locked.current = true;
    const request = ++sequence.current;
    publish({ ...live.current, phase: "unknown", checking: true, error: "" });
    try {
      const guards = new URLSearchParams({
        historyId: pending.historyId,
        expectedGeneration: String(pending.expectedGeneration),
        expectedRevision: String(pending.expectedRevision),
      });
      const value = await api<DemoRestoreStatus>(
        `${base}/restore-operations/${pending.operationId}?${guards}`,
      );
      if (!alive.current || request !== sequence.current) return;
      accept(value, pending);
    } catch (failure) {
      if (!alive.current || request !== sequence.current) return;
      if (await denied(failure)) return;
      if (alive.current && request === sequence.current)
        publish({
          ...live.current,
          phase: "unknown",
          checking: false,
          error: contentError(failure),
        });
    }
  }
  async function submit() {
    const reviewed = live.current.review;
    if (
      locked.current ||
      !alive.current ||
      !canRestore ||
      live.current.phase !== "ready" ||
      !reviewed ||
      reviewed.media.missing.length ||
      reviewed.media.available !== reviewed.media.required
    )
      return;
    const pending: RestoreIdentity = {
      ...scope,
      historyId: reviewed.event.id,
      operationId: crypto.randomUUID(),
      expectedGeneration: reviewed.content.generation,
      expectedRevision: reviewed.content.revision,
    };
    try {
      saveRestoreIdentity(sessionStorage, pending);
    } catch (failure) {
      publish({ ...live.current, error: contentError(failure) });
      return;
    }
    identity.current = pending;
    locked.current = true;
    const request = ++sequence.current;
    publish({ ...live.current, phase: "pending", error: "" });
    try {
      const value = await api<DemoRestoreOutcome>(
        `${base}/restore-operations/${pending.operationId}`,
        {
          historyId: pending.historyId,
          expectedGeneration: pending.expectedGeneration,
          expectedRevision: pending.expectedRevision,
          confirmation: true,
        },
      );
      if (!alive.current || request !== sequence.current) return;
      if (!value.operation || typeof value.recovered !== "boolean")
        throw new Error("The restore result could not be confirmed.");
      accept(value, pending);
    } catch (failure) {
      if (!alive.current || request !== sequence.current) return;
      if (await denied(failure)) return;
      if (!alive.current || request !== sequence.current) return;
      if (contentUnknown(failure))
        publish({
          ...live.current,
          phase: "unknown",
          error: contentError(failure),
        });
      else {
        locked.current = false;
        identity.current = null;
        clearStored();
        publish({
          ...live.current,
          phase: "failed",
          error: `Restore was not applied. ${contentError(failure)}`,
        });
      }
    }
  }
  useEffect(() => {
    alive.current = true;
    sequence.current++;
    locked.current = false;
    identity.current = null;
    publish(initial);
    if (canRestore) {
      try {
        const stored = readRestoreIdentity(sessionStorage, scope);
        if (stored) {
          identity.current = stored;
          locked.current = true;
          publish({
            ...initial,
            phase: "unknown",
            historyId: stored.historyId,
          });
          void check();
        }
      } catch (failure) {
        publish({ ...initial, phase: "failed", error: contentError(failure) });
      }
    } else clearStored();
    const guard = (event: Event) => {
      if (locked.current) {
        event.preventDefault();
        publish({
          ...live.current,
          error: "Check the restore outcome before leaving or editing.",
        });
      }
    };
    const unload = (event: BeforeUnloadEvent) => {
      if (locked.current) {
        event.preventDefault();
        event.returnValue = "";
      }
    };
    window.addEventListener(beforeNavigateEvent, guard);
    window.addEventListener("beforeunload", unload);
    return () => {
      alive.current = false;
      sequence.current++;
      window.removeEventListener(beforeNavigateEvent, guard);
      window.removeEventListener("beforeunload", unload);
    };
  }, [actorId, projectId, contentId, canRestore]);
  return {
    view,
    review,
    submit,
    check,
    clear,
    close: () => {
      if (!locked.current) {
        sequence.current++;
        publish(initial);
      }
    },
    invalidate: () => {
      if (!alive.current || locked.current || !live.current.review) return;
      sequence.current++;
      publish({ ...live.current, phase: "failed", error: "The Working Draft changed. Review its current state before restoring." });
    },
    locked: locked.current,
    blocked: locked.current,
  };
}
