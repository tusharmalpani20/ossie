import { useEffect, useRef, useState } from "react";
import type { DemoDraft, Draft } from "@ossie/shared";
import { beforeNavigateEvent } from "./navigation";
import { contentError } from "./content-types";
import {
  DemoPublicationController,
  type DemoPublicationView,
} from "./demo-publication-controller";
import { DemoPublicationSource } from "./demo-publication-source";

export type DemoPublicationInputs = {
  /** Current authenticated actor; never inferred from Content creator/updater. */
  actorUserId: string;
  contentId: string;
  projectId: string;
  generation: number;
  draft: DemoDraft | null;
  connected: boolean;
  /** Browser network availability; receipt recovery does not require a live old-generation room. */
  online: boolean;
  /** Includes initial sync, save status, label validity and all unresolved editor proposals/actions. */
  savedSafe: () => boolean;
  currentDraft: () => Draft | null;
  canRead: boolean;
  onAccessLost: () => void;
};
const initial = (): DemoPublicationView => ({
  phase: "idle",
  review: null,
  operation: null,
  stale: false,
  publishDenied: false,
  accessDenied: false,
  error: "",
});
type Runtime = {
  actorUserId: string;
  contentId: string;
  projectId: string;
  source: DemoPublicationSource;
  controller: DemoPublicationController;
};

/** Explicit private review preparation; no background Publish, Draft merge or actor history writes. */
export function useDemoPublication(inputs: DemoPublicationInputs) {
  const callbacks = useRef(inputs);
  callbacks.current = inputs;
  const runtime = useRef<Runtime | null>(null);
  const preparation = useRef({ sequence: 0, active: false });
  const identity = `${inputs.actorUserId}:${inputs.contentId}:${inputs.projectId}`;
  const [state, setState] = useState<{ identity: string; view: DemoPublicationView }>(() => ({ identity, view: initial() }));
  const [preparing, setPreparing] = useState(false);
  const [preparationError, setPreparationError] = useState("");
  const canonical = inputs.draft ? JSON.stringify(inputs.draft) : null;
  const safe = inputs.online && inputs.connected && inputs.savedSafe();

  useEffect(() => {
    let alive = true,
      denied = false;
    const belongs = () =>
      callbacks.current.actorUserId === inputs.actorUserId &&
      callbacks.current.contentId === inputs.contentId &&
      callbacks.current.projectId === inputs.projectId;
    const notifyAccessLost = () => {
      if (!alive || denied || !belongs()) return;
      denied = true;
      callbacks.current.onAccessLost();
    };
    const source = new DemoPublicationSource(
      inputs.contentId,
      inputs.projectId,
      {
        generation: () => callbacks.current.generation,
        safe: () =>
          belongs() &&
          callbacks.current.online &&
          callbacks.current.connected &&
          callbacks.current.savedSafe(),
        canRead: () => belongs() && callbacks.current.canRead,
        currentDraft: () => callbacks.current.currentDraft(),
        onAccessLost: () => {
          controller.sourceChanged();
          notifyAccessLost();
        },
      },
    );
    const controller = new DemoPublicationController(
      inputs.contentId,
      inputs.projectId,
      {
        source: () => source.source(),
        actorId: () => belongs() ? callbacks.current.actorUserId : null,
        online: () => belongs() && callbacks.current.online,
        canPublish: () => source.canPublish(),
        canRead: () => belongs() && source.canRead(),
      },
      () => {
        if (!alive || !belongs()) return;
        setState({ identity, view: { ...controller.view } });
        if (controller.view.accessDenied) {
          source.loseAccess();
          notifyAccessLost();
        }
      },
    );
    const current: Runtime = {
      actorUserId: inputs.actorUserId,
      contentId: inputs.contentId,
      projectId: inputs.projectId,
      source,
      controller,
    };
    runtime.current = current;
    preparation.current.sequence++;
    preparation.current.active = false;
    setState({ identity, view: initial() });
    setPreparing(false);
    setPreparationError("");
    source.observe();
    const blocked = () =>
      preparation.current.active ||
      controller.view.phase === "pending" ||
      controller.view.phase === "unknown";
    const guard = (event: Event) => {
      if (belongs() && callbacks.current.canRead && blocked()) event.preventDefault();
    };
    const unload = (event: BeforeUnloadEvent) => {
      if (belongs() && callbacks.current.canRead && blocked()) {
        event.preventDefault();
        event.returnValue = "";
      }
    };
    window.addEventListener(beforeNavigateEvent, guard);
    window.addEventListener("beforeunload", unload);
    return () => {
      alive = false;
      preparation.current.sequence++;
      preparation.current.active = false;
      source.destroy();
      controller.destroy();
      if (runtime.current === current) runtime.current = null;
      window.removeEventListener(beforeNavigateEvent, guard);
      window.removeEventListener("beforeunload", unload);
    };
  }, [inputs.actorUserId, inputs.contentId, inputs.projectId, identity]);

  useEffect(() => {
    const current = runtime.current;
    if (
      !current ||
      current.actorUserId !== inputs.actorUserId ||
      current.contentId !== inputs.contentId ||
      current.projectId !== inputs.projectId
    )
      return;
    if (current.source.observe()) current.controller.sourceChanged();
    else if (!inputs.online || !inputs.connected || !inputs.canRead)
      current.controller.sourceChanged();
  }, [
    canonical,
    safe,
    inputs.online,
    inputs.connected,
    inputs.canRead,
    inputs.generation,
    inputs.actorUserId,
    inputs.contentId,
    inputs.projectId,
  ]);

  function currentRuntime(): Runtime | null {
    const current = runtime.current;
    return current &&
      current.actorUserId === callbacks.current.actorUserId &&
      current.contentId === callbacks.current.contentId &&
      current.projectId === callbacks.current.projectId
      ? current
      : null;
  }
  async function review() {
    const current = currentRuntime();
    if (
      !current ||
      preparation.current.active ||
      ["pending", "unknown", "reviewing"].includes(
        current.controller.view.phase,
      )
    )
      return null;
    const sequence = ++preparation.current.sequence;
    preparation.current.active = true;
    setPreparing(true);
    setPreparationError("");
    try {
      const source = await current.source.prepare();
      if (
        runtime.current !== current ||
        sequence !== preparation.current.sequence
      )
        return null;
      if (!source) {
        // Preparation also returns null when a live editor change cancels its
        // snapshot. Disposal/access loss stay silent; a current reader needs a next step.
        if (current.source.canRead()) {
          current.controller.sourceChanged();
          const latest = callbacks.current;
          setPreparationError(
            !latest.online || !latest.connected || !latest.savedSafe()
              ? "Save and reconnect before reviewing this Demo."
              : "The saved Demo changed. Review its current content.",
          );
        }
        return null;
      }
      return await current.controller.review();
    } catch (error) {
      if (
        runtime.current === current &&
        sequence === preparation.current.sequence
      ) {
        current.controller.sourceChanged();
        setPreparationError(contentError(error));
      }
      return null;
    } finally {
      if (
        runtime.current === current &&
        sequence === preparation.current.sequence
      ) {
        preparation.current.active = false;
        setPreparing(false);
      }
    }
  }
  // Gate old actor/scope state before effect cleanup can run. Generation remains
  // outside this identity so exact GET recovery survives retirement of its room.
  const owned = inputs.canRead && state.identity === identity && currentRuntime() !== null;
  const view = owned ? state.view : { ...initial(), accessDenied: !inputs.canRead };
  const isPreparing = owned && preparing;
  const displayed = isPreparing
    ? { ...view, phase: "reviewing" as const, error: "" }
    : owned && preparationError
      ? { ...view, phase: "failed" as const, error: preparationError }
      : view;
  return {
    view: displayed,
    preparing: isPreparing,
    blocked: isPreparing || view.phase === "pending" || view.phase === "unknown",
    review,
    publish: () =>
      preparation.current.active
        ? Promise.resolve(null)
        : (currentRuntime()?.controller.publish() ?? Promise.resolve(null)),
    check: () => currentRuntime()?.controller.check() ?? Promise.resolve(null),
    dismissError() {
      setPreparationError("");
      currentRuntime()?.controller.dismissError();
    },
  };
}
